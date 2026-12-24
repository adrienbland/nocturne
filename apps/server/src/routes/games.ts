import type { FastifyReply, FastifyRequest } from "fastify";
import type { GameFile, GameKind, GameLists, GamePublic, GameRule, GameServer, GamesState, GameTask } from "@nocturne/shared";
import WebSocket from "ws";
import { getState, setState } from "../lib/state.js";
import { COLORS } from "../services/discord.js";
import { FILES, forPage, isSecret, readSettings, writeSettings } from "../services/game-files.js";
import { Games } from "../services/games.js";
import { Ptero, type PteroServer, type PteroState, type Signal } from "../services/ptero.js";
import { secretKey } from "../services/sso.js";
import type { Hub } from "./module.js";

/** The game servers (Pterodactyl). Looking needs the session; everything that acts or shows a file needs the admin mode. */

const ID = { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9]{8}$" }, b: { type: "string", pattern: "^[\\w-]{8,64}$" }, s: { type: "integer", minimum: 1 } } } as const;
const LINE = { type: "string", minLength: 1, maxLength: 500, pattern: "^[^\\r\\n]+$" } as const;
/** What a click on a player sends to Minecraft. */
const PLAYER = { kick: "kick", ban: "ban", pardon: "pardon", op: "op", deop: "deop", allow: "whitelist add", disallow: "whitelist remove" } as const;
type P = { Params: { id: string } };

export function registerGameRoutes(hub: Hub) {
  const { app, db, bus, needAdmin, audit, agent } = hub;
  const ptero = new Ptero(hub.connections);
  const games = new Games(db, bus, ptero);
  const secret = () => secretKey(hub.dataDir);

  const run = async <T>(reply: FastifyReply, f: () => Promise<T>) => {
    try {
      return await f();
    } catch (e) {
      const status = (e as { status?: number }).status;
      return reply.code(status ?? 502).send({ error: status || e instanceof Error ? (e as Error).message : "Pterodactyl is not answering." });
    }
  };
  /** An action: admin only, written down. */
  const act = async <T>(req: FastifyRequest, reply: FastifyReply, what: string, detail: string, f: () => Promise<T>) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, what, detail);
    return run(reply, async () => (await f()) ?? { ok: true });
  };
  const one = async (id: string): Promise<PteroServer> => {
    const s = (await servers()).find((x) => x.id === id);
    if (!s) throw Object.assign(new Error("Ce serveur de jeu n'existe plus."), { status: 404 });
    return s;
  };

  /* ── What several pages ask at once is asked to the panel once ── */

  const kept = new Map<string, { at: number; v: Promise<unknown> }>();
  const once = <T>(key: string, ms: number, f: () => Promise<T>): Promise<T> => {
    const k = kept.get(key);
    if (k && Date.now() - k.at < ms) return k.v as Promise<T>;
    const v = f();
    kept.set(key, { at: Date.now(), v });
    v.catch(() => kept.delete(key));
    return v;
  };
  const servers = () => once("servers", 20_000, () => ptero.servers());
  const state = (id: string) => once(`state:${id}`, 2500, () => ptero.state(id));
  const memory = () =>
    once("memory", 5000, async () => {
      const m = (await agent!.get<{ mem: { total: number; free: number; available: number | null } }>("/metrics")).mem;
      return { total: m.total, available: m.available ?? m.free };
    }).catch(() => null);
  const host = () => (agent ? memory() : Promise.resolve(null));
  const publicHost = () => getState<string | null>(db, "games.host", null);
  const address = (s: PteroServer) => {
    const h = publicHost() ?? (s.address?.ip === "0.0.0.0" ? null : s.address?.ip);
    if (!s.address || !h) return s.address ? `:${s.address.port}` : null;
    // Minecraft finds its usual port by itself.
    return s.kind === "minecraft" && s.address.port === 25565 ? h : `${h}:${s.address.port}`;
  };
  const shape = (s: PteroServer, st: PteroState | null): GameServer => {
    const seen = games.seen.get(s.id);
    const on = st?.state === "running";
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      kind: s.kind,
      state: st?.state ?? "unknown",
      uptime: st?.uptime ?? null,
      cpu: st?.cpu ?? null,
      memory: st?.memory ?? null,
      disk: st?.disk ?? null,
      limits: s.limits,
      address: address(s),
      players: on ? (seen?.players ?? null) : null,
      max: on ? (seen?.max ?? null) : null,
      names: on ? (seen?.names ?? []) : [],
      emptySince: on ? (seen?.emptySince ?? null) : null,
      rule: games.rule(s.id),
      busy: games.busy.get(s.id) ?? null,
      needs: games.needs(s),
      link: games.link(s.id, secret()),
    };
  };

  app.get("/api/server/games", async (_req, reply) =>
    run(reply, async (): Promise<GamesState> => {
      const list = await servers();
      const [states, h] = await Promise.all([Promise.all(list.map((s) => state(s.id).catch(() => null))), host()]);
      return { servers: list.map((s, i) => shape(s, states[i]!)), host: h, publicHost: publicHost() };
    }),
  );
  app.put<{ Body: { publicHost: string | null } }>(
    "/api/server/games",
    { schema: { body: { type: "object", required: ["publicHost"], additionalProperties: false, properties: { publicHost: { type: ["string", "null"], maxLength: 200, pattern: "^[\\w.:-]*$" } } } } },
    async (req, reply) => act(req, reply, "game.host", req.body.publicHost ?? "", async () => setState(db, "games.host", req.body.publicHost || null)),
  );
  app.put<P & { Body: GameRule }>(
    "/api/server/games/:id",
    {
      schema: {
        params: ID,
        body: { type: "object", required: ["autoStop"], additionalProperties: false, properties: { autoStop: { type: "integer", minimum: 0, maximum: 1440 }, backup: { type: "boolean" }, copyRestart: { type: "boolean" } } },
      },
    },
    async (req, reply) =>
      act(req, reply, "game.rule", `${req.params.id} ${JSON.stringify(req.body)}`, async () => {
        games.setRule(req.params.id, { ...games.rule(req.params.id), ...req.body });
        return games.rule(req.params.id);
      }),
  );
  app.get<P & { Querystring: { hours?: string } }>("/api/server/games/:id/history", { schema: { params: ID } }, async (req) => games.history(req.params.id, [3, 24, 168, 720].find((h) => h === Number(req.query.hours)) ?? 24));

  /* ── On, off, commands ── */

  app.post<P & { Body: { signal: Signal; copy?: boolean } }>(
    "/api/server/games/:id/power",
    { schema: { params: ID, body: { type: "object", required: ["signal"], additionalProperties: false, properties: { signal: { type: "string", enum: ["start", "stop", "restart", "kill"] }, copy: { type: "boolean" } } } } },
    async (req, reply) =>
      act(req, reply, `ptero.${req.body.signal}`, req.params.id, async () => {
        const s = await one(req.params.id);
        // The copy takes minutes: the page follows it, nobody waits for the answer.
        if (req.body.signal === "restart" && req.body.copy) void games.restartWithCopy(s);
        else await games.power(s.id, req.body.signal);
        kept.delete(`state:${s.id}`);
        hub.discord.send("homelab", { title: `Serveur de jeu : ${req.body.signal}`, description: s.name, color: COLORS.ivory }).catch(() => undefined);
      }),
  );
  app.post<P & { Body: { command: string } }>(
    "/api/ptero/:id/command",
    { schema: { params: ID, body: { type: "object", required: ["command"], properties: { command: LINE } } } },
    async (req, reply) => act(req, reply, "ptero.command", `${req.params.id} ${req.body.command}`, () => ptero.command(req.params.id, req.body.command)),
  );
  /** The names alone, for the automations' menu. */
  app.get("/api/ptero/servers", async (_req, reply) => run(reply, async () => ({ servers: (await servers()).map(({ id, name }) => ({ id, name })) })));

  /** The live console: the panel's websocket, opened by the server, relayed to the page. */
  app.get<P>("/api/ptero/:id/console", { websocket: true }, async (socket, req) => {
    if (!hub.isAdmin(req) || !/^[a-z0-9]{8}$/.test(req.params.id)) return socket.close(4403, "admin");
    const say = (o: object) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(o));
    try {
      const creds = await ptero.socket(req.params.id);
      // The page may have left while the panel answered.
      if (socket.readyState !== WebSocket.OPEN) return;
      const up = new WebSocket(creds.socket, { origin: ptero.origin(), handshakeTimeout: 10_000 });
      let greeted = false;
      up.on("open", () => up.send(JSON.stringify({ event: "auth", args: [creds.token] })));
      up.on("message", async (raw) => {
        const m = JSON.parse(raw.toString()) as { event: string; args?: string[] };
        if (m.event === "auth success") {
          // Said again at each new token; the past lines are only wanted once.
          if (!greeted) for (const event of ["send logs", "send stats"]) up.send(JSON.stringify({ event, args: [null] }));
          greeted = true;
          say({ ready: true });
        } else if (m.event === "console output" || m.event === "install output" || m.event === "daemon message") say({ line: m.args?.[0] ?? "" });
        else if (m.event === "status") say({ state: m.args?.[0] });
        else if (m.event === "stats") say({ stats: JSON.parse(m.args?.[0] ?? "{}") });
        else if (m.event === "jwt error" || m.event === "daemon error") say({ line: m.args?.[0] ?? m.event });
        else if (m.event === "token expiring") {
          const again = await ptero.socket(req.params.id).catch(() => null);
          if (again && up.readyState === WebSocket.OPEN) up.send(JSON.stringify({ event: "auth", args: [again.token] }));
        }
      });
      up.on("close", () => socket.close());
      up.on("error", (e) => (say({ line: `Console injoignable : ${String(e.message)}` }), socket.close()));
      socket.on("close", () => up.close());
    } catch (e) {
      say({ line: (e as Error).message });
      socket.close();
    }
  });

  /* ── Copies of the world ── */

  type B = { Params: { id: string; b: string } };
  app.get<P>("/api/server/games/:id/backups", { schema: { params: ID } }, async (req, reply) => run(reply, () => ptero.backups(req.params.id)));
  app.post<P & { Body: { name?: string } | null }>(
    "/api/server/games/:id/backups",
    { schema: { params: ID, body: { type: ["object", "null"], additionalProperties: false, properties: { name: { type: "string", maxLength: 100 } } } } },
    async (req, reply) =>
      act(req, reply, "game.backup", req.params.id, async () => {
        await ptero.command(req.params.id, "save-all").catch(() => undefined);
        await ptero.backup(req.params.id, req.body?.name);
      }),
  );
  app.delete<B>("/api/server/games/:id/backups/:b", { schema: { params: ID } }, async (req, reply) => act(req, reply, "game.backup_remove", `${req.params.id} ${req.params.b}`, () => ptero.removeBackup(req.params.id, req.params.b)));
  app.post<B>("/api/server/games/:id/backups/:b/lock", { schema: { params: ID } }, async (req, reply) => act(req, reply, "game.backup_lock", `${req.params.id} ${req.params.b}`, () => ptero.lockBackup(req.params.id, req.params.b)));
  app.post<B>("/api/server/games/:id/backups/:b/restore", { schema: { params: ID } }, async (req, reply) =>
    act(req, reply, "game.restore", `${req.params.id} ${req.params.b}`, async () => {
      if ((await ptero.state(req.params.id)).state !== "offline") throw Object.assign(new Error("Arrête d'abord le serveur."), { status: 409 });
      await ptero.restoreBackup(req.params.id, req.params.b);
    }),
  );
  /** A signed address of the panel, good for a few minutes. */
  app.post<B>("/api/server/games/:id/backups/:b/link", { schema: { params: ID } }, async (req, reply) => act(req, reply, "game.backup_get", `${req.params.id} ${req.params.b}`, async () => ({ url: await ptero.backupUrl(req.params.id, req.params.b) })));

  /* ── Settings files ── */

  app.get<P>("/api/server/games/:id/settings", { schema: { params: ID } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    return run(reply, async () => {
      const files: GameFile[] = [];
      for (const k of FILES[(await one(req.params.id)).kind] ?? []) {
        const text = await ptero.read(req.params.id, k.path).catch(() => null);
        if (text !== null) files.push(forPage(k, text));
      }
      return { files };
    });
  });
  app.put<P & { Body: { path: string; changes: { section: string; key: string; value: string }[] } }>(
    "/api/server/games/:id/settings",
    {
      schema: {
        params: ID,
        body: {
          type: "object",
          required: ["path", "changes"],
          additionalProperties: false,
          properties: {
            path: { type: "string", maxLength: 200 },
            changes: {
              type: "array",
              minItems: 1,
              maxItems: 200,
              items: {
                type: "object",
                required: ["section", "key", "value"],
                additionalProperties: false,
                properties: { section: { type: "string", maxLength: 200, pattern: "^[^\\r\\n\\]]*$" }, key: { type: "string", pattern: "^[\\w.:\\[\\]-]{1,100}$" }, value: { type: "string", maxLength: 1000, pattern: "^[^\\r\\n]*$" } },
              },
            },
          },
        },
      },
    },
    async (req, reply) =>
      act(req, reply, "game.settings", `${req.params.id} ${req.body.path} ${req.body.changes.map((c) => (isSecret(c.key) ? c.key : `${c.key}=${c.value}`)).join(", ")}`.slice(0, 500), async () => {
        const s = await one(req.params.id);
        const k = FILES[s.kind]?.find((f) => f.path === req.body.path);
        if (!k) throw Object.assign(new Error("Fichier inconnu."), { status: 404 });
        if (k.stopFirst && (await ptero.state(s.id)).state !== "offline") throw Object.assign(new Error("Arrête d'abord le serveur : ce jeu réécrit ce fichier en s'arrêtant."), { status: 409 });
        const before = await ptero.read(s.id, k.path);
        const after = writeSettings(k.format, before, req.body.changes);
        // Read again as the game would: nothing else may have moved.
        if (readSettings(k.format, after).length < readSettings(k.format, before).length) throw new Error("Le fichier n'a pas pu être changé proprement : rien n'a été écrit.");
        await ptero.write(s.id, `${k.path}.nocturne`, before);
        await ptero.write(s.id, k.path, after);
        return forPage(k, after);
      }),
  );

  /* ── Minecraft's players ── */

  app.get<P>("/api/server/games/:id/players", { schema: { params: ID } }, async (req, reply) =>
    run(reply, async (): Promise<GameLists> => {
      const names = async (file: string) => {
        try {
          return (JSON.parse(await ptero.read(req.params.id, `/${file}`)) as { name?: string }[]).flatMap((x) => (x.name ? [x.name] : []));
        } catch {
          return [];
        }
      };
      const [ops, whitelist, banned, props] = await Promise.all([names("ops.json"), names("whitelist.json"), names("banned-players.json"), ptero.read(req.params.id, "/server.properties").catch(() => "")]);
      return { ops, whitelist, banned, whitelistOn: /^\s*white-list\s*=\s*true/m.test(props) };
    }),
  );
  app.post<P & { Body: { do: keyof typeof PLAYER; name: string } }>(
    "/api/server/games/:id/players",
    { schema: { params: ID, body: { type: "object", required: ["do", "name"], additionalProperties: false, properties: { do: { type: "string", enum: Object.keys(PLAYER) }, name: { type: "string", pattern: "^[A-Za-z0-9_.]{1,20}$" } } } } },
    async (req, reply) => act(req, reply, `game.${req.body.do}`, `${req.params.id} ${req.body.name}`, () => ptero.command(req.params.id, `${PLAYER[req.body.do]} ${req.body.name}`)),
  );

  /* ── Hours ── */

  type S = { Params: { id: string; s: number } };
  app.get<P>("/api/server/games/:id/schedules", { schema: { params: ID } }, async (req, reply) => run(reply, () => ptero.schedules(req.params.id)));
  app.post<P & { Body: { name: string; at: string; days: string; task: GameTask; command?: string; copy?: boolean } }>(
    "/api/server/games/:id/schedules",
    {
      schema: {
        params: ID,
        body: {
          type: "object",
          required: ["name", "at", "days", "task"],
          additionalProperties: false,
          properties: {
            name: { type: "string", minLength: 1, maxLength: 100 },
            at: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
            days: { type: "string", pattern: "^[1-7]{1,7}$" },
            task: { type: "string", enum: ["restart", "stop", "start", "backup", "command"] },
            command: LINE,
            copy: { type: "boolean" },
          },
        },
      },
    },
    async (req, reply) => {
      if (req.body.task === "command" && !req.body.command) return reply.code(400).send({ error: "Écris la commande." });
      return act(req, reply, "game.schedule", `${req.params.id} ${req.body.task} ${req.body.at}`, () => ptero.addSchedule(req.params.id, req.body));
    },
  );
  app.put<S & { Body: { active: boolean } }>(
    "/api/server/games/:id/schedules/:s",
    { schema: { params: ID, body: { type: "object", required: ["active"], additionalProperties: false, properties: { active: { type: "boolean" } } } } },
    async (req, reply) => act(req, reply, "game.schedule", `${req.params.id} ${req.params.s} ${req.body.active}`, () => ptero.toggleSchedule(req.params.id, req.params.s, req.body.active)),
  );
  app.delete<S>("/api/server/games/:id/schedules/:s", { schema: { params: ID } }, async (req, reply) => act(req, reply, "game.schedule_remove", `${req.params.id} ${req.params.s}`, () => ptero.removeSchedule(req.params.id, req.params.s)));

  /* ── The link for friends: see, and start ── */

  app.put<P & { Body: { on: boolean } }>(
    "/api/server/games/:id/link",
    { schema: { params: ID, body: { type: "object", required: ["on"], additionalProperties: false, properties: { on: { type: "boolean" } } } } },
    async (req, reply) =>
      act(req, reply, "game.link", `${req.params.id} ${req.body.on}`, async () => {
        games.share(req.params.id, req.body.on);
        return { link: games.link(req.params.id, secret()) };
      }),
  );
  /** At most sixty questions a minute from one address: enough for a page left open, not for guessing. */
  const asked = new Map<string, number>();
  let window = 0;
  const tooMany = (ip: string) => {
    const now = Math.floor(Date.now() / 60_000);
    if (now !== window) (asked.clear(), (window = now));
    const n = (asked.get(ip) ?? 0) + 1;
    asked.set(ip, n);
    return n > 60;
  };
  const friend = async (token: string) => {
    const id = games.linked(token, secret());
    if (!id) throw Object.assign(new Error("Not found."), { status: 404 });
    const s = await one(id);
    const [st, h] = await Promise.all([state(id).catch(() => null), host()]);
    const g = shape(s, st);
    const pub: GamePublic = { name: g.name, kind: g.kind as GameKind, state: g.busy ? "stopping" : g.state, players: g.players, max: g.max, address: g.address, no: g.state === "offline" ? games.refusal(s, h?.available ?? null) : null };
    return { s, pub };
  };
  app.get<{ Params: { token: string } }>("/api/public/play/:token", async (req, reply) => {
    if (tooMany(req.ip)) return reply.code(429).send({ error: "Too many requests." });
    return run(reply, async () => (await friend(req.params.token)).pub);
  });
  app.post<{ Params: { token: string } }>("/api/public/play/:token", async (req, reply) => {
    if (tooMany(req.ip)) return reply.code(429).send({ error: "Too many requests." });
    return run(reply, async () => {
      const { s, pub } = await friend(req.params.token);
      if (pub.state !== "offline" || pub.no) return pub;
      audit(req.ip, "game.friend_start", s.id);
      await games.friendStart(s);
      kept.delete(`state:${s.id}`);
      return { ...pub, state: "starting" };
    });
  });

  hub.every(1, "games", () => games.tick());
  return { ptero, games };
}
