import type Database from "better-sqlite3";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { GameHistory, GamePublic, GameRule, GameServer } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import { localDate } from "../lib/time.js";
import type { EventBus } from "./events.js";
import { FILES, readSettings } from "./game-files.js";
import { pingMinecraft } from "./minecraft.js";
import type { Ptero, PteroServer, PteroState, Signal } from "./ptero.js";
import { pingSteam } from "./steam.js";

/**
 * The game servers: who plays, what they use, and what Nocturne does with them by itself. A server
 * whose players cannot be counted is never stopped.
 */

export type { GameRule };
export interface GameSeen {
  players: number | null;
  max: number | null;
  names: string[];
  /** Since when nobody is there (ISO); null when someone plays or it is not known. */
  emptySince: string | null;
}
type Ping = (host: string, port: number) => Promise<{ online: number; max: number; names: string[] }>;
const KEEP_DAYS = 90;
const MINUTE = 60_000;
/** Between two starts asked by friends. */
const START_REST = 3 * MINUTE;

export class Games {
  seen = new Map<string, GameSeen>();
  /** The state at the last look: what changed is told. */
  private was = new Map<string, string>();
  /** Servers someone asked Nocturne to stop: their stop surprises nobody. */
  private asked = new Map<string, number>();
  busy = new Map<string, NonNullable<GameServer["busy"]>>();
  private friendAt = new Map<string, number>();
  private pal = new Map<string, { port: number; auth: string } | null>();
  private purged = "";
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private ptero: Ptero,
    private ping: Ping = pingMinecraft,
    private wait = (ms: number) => new Promise((r) => setTimeout(r, ms)),
    private steam: Ping = pingSteam,
    private f: typeof fetch = fetch,
  ) {}

  rules = () => getState<Record<string, GameRule>>(this.db, "games.rules", {});
  rule = (id: string): GameRule => this.rules()[id] ?? { autoStop: 0 };
  setRule(id: string, rule: GameRule) {
    setState(this.db, "games.rules", { ...this.rules(), [id]: rule });
  }

  /* ── Who plays ── */

  private hosts = (s: PteroServer) => [...new Set([!s.address || s.address.ip === "0.0.0.0" ? "host.docker.internal" : s.address.ip, "host.docker.internal"])];

  private async count(s: PteroServer) {
    if (!s.address) return null;
    const ports = s.ports?.length ? s.ports : [s.address.port];
    const tries: (() => Promise<{ online: number; max: number; names: string[] }>)[] = [];
    for (const h of this.hosts(s)) {
      if (s.kind === "palworld") tries.push(() => this.palworld(s, h));
      else if (s.kind === "minecraft") tries.push(() => this.ping(h, s.address!.port));
      else {
        for (const p of ports) tries.push(() => this.steam(h, p));
        if (!s.kind || s.kind === "other") tries.unshift(() => this.ping(h, s.address!.port));
      }
    }
    for (const t of tries) {
      try {
        const c = await t();
        // Minecraft may hide who is there.
        return { ...c, names: [...new Set(c.names.filter((n) => n && !/^anonymous player$/i.test(n)))].map((n) => n.slice(0, 40)) };
      } catch {
        /* next address */
      }
    }
    return null;
  }

  /** Palworld answers on its own web address, when its settings open it, with the admin password they hold. */
  private async palworld(s: PteroServer, host: string) {
    let to = this.pal.get(s.id);
    if (to === undefined) {
      const v = Object.fromEntries(readSettings("palworld", await this.ptero.read(s.id, FILES.palworld![0]!.path)).map((e) => [e.key, e.value]));
      to = v.RESTAPIEnabled === "True" && v.AdminPassword ? { port: Number(v.RESTAPIPort) || 8212, auth: Buffer.from(`admin:${v.AdminPassword}`).toString("base64") } : null;
      this.pal.set(s.id, to);
    }
    if (!to) throw new Error("closed");
    const get = async <T>(what: string) => {
      const r = await this.f(`http://${host}:${to.port}/v1/api/${what}`, { headers: { authorization: `Basic ${to.auth}`, accept: "application/json" }, signal: AbortSignal.timeout(3000) });
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as T;
    };
    const { players } = await get<{ players: { name: string }[] }>("players");
    const m = await get<{ maxplayernum?: number }>("metrics").catch(() => ({ maxplayernum: 0 }));
    return { online: players.length, max: m.maxplayernum ?? 0, names: players.map((p) => p.name) };
  }

  /* ── Doing ── */

  async power(id: string, signal: Signal) {
    if (this.busy.has(id)) throw Object.assign(new Error("Une copie du monde est en cours : attends qu'elle finisse."), { status: 409 });
    if (signal !== "start") this.asked.set(id, Date.now());
    await this.ptero.power(id, signal);
  }

  async stop(s: { id: string; name: string }, backup = false) {
    this.asked.set(s.id, Date.now());
    // Minecraft's own command; another game ignores it. The panel's "stop" saves too.
    await this.ptero.command(s.id, "save-all").catch(() => undefined);
    await this.wait(5000);
    if (backup) {
      // Asked before stopping; a refused copy is told, and does not keep the server running.
      await this.ptero.backup(s.id).catch((e: Error) => this.noCopy(s, e));
      await this.wait(3000);
    }
    await this.ptero.power(s.id, "stop");
  }
  private noCopy = (s: { id: string; name: string }, e: Error) =>
    this.bus.publish({ type: "game.backup_failed", level: "warn", title: `Pas de copie du monde de ${s.name} : ${e.message}`, data: { server: s.name, id: s.id } });

  /** Saves, copies the world, waits for the copy, then restarts. Without its copy it does not restart. */
  async restartWithCopy(s: { id: string; name: string }) {
    if (this.busy.has(s.id)) return;
    this.busy.set(s.id, "copying");
    try {
      const old = new Set((await this.ptero.backups(s.id)).items.map((b) => b.id));
      await this.ptero.command(s.id, "save-all").catch(() => undefined);
      await this.wait(5000);
      await this.ptero.backup(s.id, "Avant redémarrage");
      let made: boolean | null = null;
      for (let i = 0; i < 360 && made === null; i++) {
        await this.wait(5000);
        made = (await this.ptero.backups(s.id)).items.find((b) => !old.has(b.id))?.ok ?? null;
      }
      if (!made) throw new Error("la copie n'a pas abouti, le serveur n'a pas été redémarré");
      this.busy.set(s.id, "restarting");
      this.asked.set(s.id, Date.now());
      await this.ptero.power(s.id, "restart");
    } catch (e) {
      this.noCopy(s, e as Error);
    } finally {
      this.busy.delete(s.id);
    }
  }

  /* ── Every minute ── */

  async tick(now = new Date()) {
    if (!this.ptero.configured()) return;
    const rules = this.rules();
    for (const s of await this.ptero.servers()) {
      const st = await this.ptero.state(s.id).catch(() => null);
      const data = { server: s.name, id: s.id };
      const old = this.was.get(s.id);
      if (st) this.was.set(s.id, st.state);
      if (st?.state !== "running") {
        const here = this.seen.get(s.id);
        this.seen.delete(s.id);
        this.pal.delete(s.id);
        if (old === "running" && st?.state === "offline" && now.getTime() - (this.asked.get(s.id) ?? 0) > 10 * MINUTE)
          this.bus.publish({ type: "game.crashed", level: here?.players ? "warn" : "info", title: `${s.name} s'est arrêté sans passer par Nocturne.`, data });
        continue;
      }
      if (old !== undefined && old !== "running") this.bus.publish({ type: "game.started", title: `${s.name} est en ligne.`, data });
      const c = await this.count(s);
      const before = this.seen.get(s.id);
      const emptySince = c && c.online === 0 ? (before?.emptySince ?? now.toISOString()) : null;
      this.seen.set(s.id, { players: c?.online ?? null, max: c?.max ?? null, names: c?.names ?? [], emptySince });
      this.keep(s.id, st, c, now);
      if (c && before?.players === 0 && c.online > 0) this.bus.publish({ type: "game.joined", title: `${c.names.length ? c.names.join(", ") : "Quelqu'un"} ${c.names.length > 1 ? "jouent" : "joue"} sur ${s.name}.`, data: { ...data, players: c.online } });
      if (c?.online === 0 && before?.players) this.bus.publish({ type: "game.left", title: `Plus personne sur ${s.name}.`, data });
      const limit = rules[s.id]?.autoStop ?? 0;
      if (limit && emptySince && now.getTime() - Date.parse(emptySince) >= limit * MINUTE && !this.busy.has(s.id)) {
        await this.stop(s, rules[s.id]?.backup);
        this.seen.delete(s.id);
        this.bus.publish({ type: "game.stopped", title: `${s.name} s'est arrêté : personne depuis ${limit} min.`, data });
      }
    }
  }

  private keep(id: string, st: PteroState, c: { online: number; names: string[] } | null, now: Date) {
    const day = localDate(now);
    this.db
      .prepare("INSERT OR REPLACE INTO game_samples (server, at, cpu, mem, players) VALUES (?, ?, ?, ?, ?)")
      .run(id, Math.floor(now.getTime() / MINUTE), Math.round(st.cpu || 0), Math.round((st.memory || 0) / 1024), c?.online ?? null);
    if (c?.online) {
      const add = this.db.prepare("INSERT INTO game_play (server, day, name, minutes) VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET minutes = minutes + 1");
      for (const n of ["", ...c.names]) add.run(id, day, n);
    }
    if (this.purged === day) return;
    this.purged = day;
    this.db.prepare("DELETE FROM game_samples WHERE at < ?").run(Math.floor(now.getTime() / MINUTE) - KEEP_DAYS * 1440);
  }

  /** Its limit when it has one; what it took at most otherwise. */
  needs(s: Pick<PteroServer, "id" | "limits">): number | null {
    if (s.limits.memory) return s.limits.memory * 1_048_576;
    const m = (this.db.prepare("SELECT MAX(mem) m FROM game_samples WHERE server = ?").get(s.id) as { m: number | null }).m;
    return m ? m * 1024 : null;
  }

  history(id: string, hours: number, now = new Date()): GameHistory {
    const at = Math.floor(now.getTime() / MINUTE);
    // Never more than some two hundred points, whatever the length.
    const step = Math.max(1, Math.round((hours * 60) / 180));
    const rows = this.db
      .prepare("SELECT (at / @step) * @step t, AVG(cpu) cpu, MAX(mem) mem, MAX(players) players FROM game_samples WHERE server = @id AND at > @from GROUP BY at / @step ORDER BY t")
      .all({ id, step, from: at - hours * 60 }) as { t: number; cpu: number; mem: number; players: number | null }[];
    const day = (back: number) => localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12));
    const played = new Map((this.db.prepare("SELECT day, minutes FROM game_play WHERE server = ? AND name = '' AND day >= ?").all(id, day(29)) as { day: string; minutes: number }[]).map((r) => [r.day, r.minutes]));
    const week = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
    const first = (this.db.prepare("SELECT MIN(at) a FROM game_samples WHERE server = ?").get(id) as { a: number | null }).a ?? at;
    const weeks = Math.min(4, Math.max(1, Math.ceil((at - first) / (7 * 1440))));
    for (const r of this.db.prepare("SELECT at / 60 h, SUM(COALESCE(players, 0)) n FROM game_samples WHERE server = ? AND at > ? GROUP BY at / 60").all(id, at - 28 * 1440) as { h: number; n: number }[]) {
      const d = new Date(r.h * 60 * MINUTE);
      week[(d.getDay() + 6) % 7]![d.getHours()]! += r.n / 60 / weeks;
    }
    const top = this.db.prepare("SELECT players, at FROM game_samples WHERE server = ? AND players > 0 ORDER BY players DESC, at LIMIT 1").get(id) as { players: number; at: number } | undefined;
    return {
      samples: rows.map((r) => ({ at: new Date(r.t * MINUTE).toISOString(), cpu: Math.round(r.cpu), mem: r.mem * 1024, players: r.players })),
      days: Array.from({ length: 30 }, (_, i) => day(29 - i)).map((d) => ({ day: d, minutes: played.get(d) ?? 0 })),
      people: this.db.prepare("SELECT name, SUM(minutes) minutes, MAX(day) last FROM game_play WHERE server = ? AND name <> '' GROUP BY name ORDER BY minutes DESC, name LIMIT 20").all(id) as GameHistory["people"],
      week: week.map((d) => d.map((n) => Math.round(n * 100) / 100)),
      record: top ? { players: top.players, at: new Date(top.at * MINUTE).toISOString() } : null,
    };
  }

  /* ── The link for friends ── */

  private links = () => getState<Record<string, string>>(this.db, "games.links", {});
  /** Made from a word kept here and the server's own secret: the link itself is written nowhere. */
  link(id: string, secret: Buffer): string | null {
    const word = this.links()[id];
    return word ? `${id}${createHmac("sha256", secret).update(`game:${id}:${word}`).digest("base64url").slice(0, 24)}` : null;
  }
  share(id: string, on: boolean) {
    const { [id]: _old, ...rest } = this.links();
    setState(this.db, "games.links", on ? { ...rest, [id]: randomBytes(12).toString("base64url") } : rest);
  }
  linked(token: string, secret: Buffer): string | null {
    if (!/^[a-z0-9]{8}[\w-]{24}$/.test(token)) return null;
    const id = token.slice(0, 8);
    const good = this.link(id, secret);
    return good && timingSafeEqual(Buffer.from(good), Buffer.from(token)) ? id : null;
  }
  /** Why a friend cannot start it now. */
  refusal(s: Pick<PteroServer, "id" | "limits">, available: number | null, now = Date.now()): GamePublic["no"] {
    if (now - (this.friendAt.get(s.id) ?? 0) < START_REST) return "wait";
    const n = this.needs(s);
    return n !== null && available !== null && n > available ? "memory" : null;
  }
  async friendStart(s: { id: string; name: string }) {
    this.friendAt.set(s.id, Date.now());
    await this.power(s.id, "start").catch((e) => {
      this.friendAt.delete(s.id);
      throw e;
    });
    this.bus.publish({ type: "game.asked", title: `Un ami a lancé ${s.name} avec le lien.`, data: { server: s.name, id: s.id } });
  }
}
