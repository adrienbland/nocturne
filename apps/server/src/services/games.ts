import type Database from "better-sqlite3";
import { getState, setState } from "../lib/state.js";
import type { EventBus } from "./events.js";
import { pingMinecraft } from "./minecraft.js";
import type { Ptero, PteroServer } from "./ptero.js";

/**
 * Game servers that stop by themselves: when nobody has played for a while, the world is saved
 * and the server stopped. A server whose players cannot be counted is never stopped.
 */

export interface GameRule {
  /** Minutes without anybody before it stops; 0: never. */
  autoStop: number;
  /** Keep a copy of the world each time it stops by itself. */
  backup?: boolean;
}
export interface GameSeen {
  players: number | null;
  max: number | null;
  names: string[];
  /** Since when nobody is there (ISO); null when someone plays or it is not known. */
  emptySince: string | null;
}
type Ping = typeof pingMinecraft;

export class Games {
  seen = new Map<string, GameSeen>();
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private ptero: Ptero,
    private ping: Ping = pingMinecraft,
    private wait = (ms: number) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  rules = () => getState<Record<string, GameRule>>(this.db, "games.rules", {});
  setRule(id: string, rule: GameRule) {
    setState(this.db, "games.rules", { ...this.rules(), [id]: rule });
  }

  private async count(s: PteroServer) {
    if (!s.address) return null;
    const hosts = [...new Set([s.address.ip === "0.0.0.0" ? "host.docker.internal" : s.address.ip, "host.docker.internal"])];
    for (const h of hosts) {
      try {
        return await this.ping(h, s.address.port);
      } catch {
        /* next address */
      }
    }
    return null;
  }

  async stop(s: { id: string; name: string }, backup = false) {
    // Minecraft's own command; another game ignores it. The panel's "stop" saves too.
    await this.ptero.command(s.id, "save-all").catch(() => undefined);
    await this.wait(5000);
    if (backup) {
      // Asked before stopping; a refused copy is told, and does not keep the server running.
      await this.ptero.backup(s.id).catch((e: Error) => this.bus.publish({ type: "game.backup_failed", level: "warn", title: `Pas de copie du monde de ${s.name} : ${e.message}`, data: { server: s.name, id: s.id } }));
      await this.wait(3000);
    }
    await this.ptero.power(s.id, "stop");
  }

  async tick(now = new Date()) {
    if (!this.ptero.configured()) return;
    const rules = this.rules();
    for (const s of await this.ptero.servers()) {
      const st = await this.ptero.state(s.id).catch(() => null);
      if (st?.state !== "running") {
        this.seen.delete(s.id);
        continue;
      }
      const c = await this.count(s);
      const before = this.seen.get(s.id);
      const emptySince = c && c.online === 0 ? (before?.emptySince ?? now.toISOString()) : null;
      this.seen.set(s.id, { players: c?.online ?? null, max: c?.max ?? null, names: c?.names ?? [], emptySince });
      if (c && before?.players === 0 && c.online > 0) this.bus.publish({ type: "game.joined", title: `Quelqu'un joue sur ${s.name}.`, data: { server: s.name, id: s.id, players: c.online } });
      const limit = rules[s.id]?.autoStop ?? 0;
      if (limit && emptySince && now.getTime() - Date.parse(emptySince) >= limit * 60_000) {
        await this.stop(s, rules[s.id]?.backup);
        this.seen.delete(s.id);
        this.bus.publish({ type: "game.stopped", title: `${s.name} s'est arrêté : personne depuis ${limit} min.`, data: { server: s.name, id: s.id } });
      }
    }
  }
}
