import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import type { AppConfig } from "../config.js";
import { type ConnectionStore, DISCORD_CHANNELS, type DiscordChannel, isDiscordWebhook } from "../services/connections.js";
import { COLORS, type Discord } from "../services/discord.js";
import { audit, isAdmin } from "./auth.js";

/** Settings' connections (Discord, Pterodactyl), the game servers' deck, and the app portals. */

export interface Portal {
  id: string;
  name: string;
  url: string;
  category: string;
  /** Checked from the server (an internal address is fine): online and latency. */
  healthUrl?: string;
  description?: string;
}

const getState = <T>(db: Database.Database, key: string): T | null => {
  const r = db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined;
  return r ? (JSON.parse(r.value) as T) : null;
};
const setState = (db: Database.Database, key: string, v: unknown) =>
  db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, JSON.stringify(v));

export function registerOpsRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, store: ConnectionStore, discord: Discord) {
  const needAdmin = (req: FastifyRequest, reply: FastifyReply) => {
    if (isAdmin(db, config, req)) return false;
    reply.code(403).send({ error: "Open the admin mode first.", needsAdmin: true });
    return true;
  };

  /* ── Connections ── */

  app.get("/api/connections", async () => store.status());

  app.put<{ Body: { discord?: Partial<Record<DiscordChannel, string | null>>; pterodactyl?: { url?: string | null; key?: string | null } } }>(
    "/api/connections",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            discord: {
              type: "object",
              additionalProperties: false,
              properties: Object.fromEntries(DISCORD_CHANNELS.map((c) => [c, { type: ["string", "null"], maxLength: 300 }])),
            },
            pterodactyl: {
              type: "object",
              additionalProperties: false,
              properties: { url: { type: ["string", "null"], maxLength: 300 }, key: { type: ["string", "null"], maxLength: 200 } },
            },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return;
      for (const v of Object.values(req.body.discord ?? {}))
        if (v && !isDiscordWebhook(v)) return reply.code(400).send({ error: "Not a Discord webhook address." });
      const u = req.body.pterodactyl?.url;
      if (u && !/^https?:\/\/[^\s/]+/.test(u)) return reply.code(400).send({ error: "Not an address." });
      store.set({ ...req.body, pterodactyl: req.body.pterodactyl && { ...req.body.pterodactyl, url: u ? u.replace(/\/+$/, "") : u } });
      audit(
        db,
        req.ip,
        "connections.set",
        Object.keys(req.body.discord ?? {})
          .concat(req.body.pterodactyl ? ["pterodactyl"] : [])
          .join(","),
      );
      return store.status();
    },
  );

  app.post<{ Body: { channel: DiscordChannel } }>(
    "/api/connections/discord-test",
    { schema: { body: { type: "object", required: ["channel"], properties: { channel: { type: "string", enum: [...DISCORD_CHANNELS] } } } } },
    async (req, reply) => {
      try {
        const sent = await discord.send(req.body.channel, {
          title: "Nocturne est connecté",
          description: `Canal « ${req.body.channel} » prêt.`,
          color: COLORS.sage,
        });
        return sent ? { sent: true } : reply.code(400).send({ error: "No webhook for this channel." });
      } catch (e) {
        return reply.code(502).send({ error: String(e) });
      }
    },
  );

  /* ── Pterodactyl (client API, the key of your panel account) ── */

  const ptero = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const p = store.get().pterodactyl;
    if (!p.url || !p.key) throw Object.assign(new Error("Pterodactyl is not connected."), { status: 503 });
    const r = await fetch(`${p.url}/api/client${path}`, {
      ...init,
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.key}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status === 204) return {} as T;
    const data = (await r.json().catch(() => ({}))) as T & { errors?: { detail?: string }[] };
    if (!r.ok)
      throw Object.assign(new Error(data.errors?.[0]?.detail ?? `Pterodactyl ${r.status}`), { status: r.status === 401 || r.status === 403 ? 400 : 502 });
    return data;
  };
  const pfail = (reply: FastifyReply, e: unknown) => reply.code((e as { status?: number }).status ?? 502).send({ error: (e as Error).message });

  app.get("/api/ptero/servers", async (_req, reply) => {
    try {
      const list = await ptero<{
        data: { attributes: { identifier: string; name: string; description: string; limits: { memory: number; disk: number; cpu: number }; node: string } }[];
      }>("?per_page=50");
      const servers = await Promise.all(
        list.data.map(async ({ attributes: a }) => {
          const res = await ptero<{
            attributes: { current_state: string; resources: { cpu_absolute: number; memory_bytes: number; disk_bytes: number; uptime: number } };
          }>(`/servers/${a.identifier}/resources`).catch(() => null);
          return {
            id: a.identifier,
            name: a.name,
            description: a.description,
            limits: a.limits,
            state: res?.attributes.current_state ?? "unknown",
            cpu: res?.attributes.resources.cpu_absolute ?? null,
            memory: res?.attributes.resources.memory_bytes ?? null,
            disk: res?.attributes.resources.disk_bytes ?? null,
            uptime: res?.attributes.resources.uptime ?? null,
          };
        }),
      );
      return { servers };
    } catch (e) {
      return pfail(reply, e);
    }
  });

  app.post<{ Params: { id: string }; Body: { signal: "start" | "stop" | "restart" | "kill" } }>(
    "/api/ptero/:id/power",
    { schema: { body: { type: "object", required: ["signal"], properties: { signal: { type: "string", enum: ["start", "stop", "restart", "kill"] } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return;
      if (!/^[a-z0-9]{8}$/.test(req.params.id)) return reply.code(400).send({ error: "Bad server." });
      audit(db, req.ip, `ptero.${req.body.signal}`, req.params.id);
      try {
        await ptero(`/servers/${req.params.id}/power`, { method: "POST", body: JSON.stringify({ signal: req.body.signal }) });
        discord.send("homelab", { title: `Serveur de jeu : ${req.body.signal}`, description: req.params.id, color: COLORS.ivory }).catch(() => undefined);
        return { sent: true };
      } catch (e) {
        return pfail(reply, e);
      }
    },
  );

  app.post<{ Params: { id: string }; Body: { command: string } }>(
    "/api/ptero/:id/command",
    { schema: { body: { type: "object", required: ["command"], properties: { command: { type: "string", minLength: 1, maxLength: 500 } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return;
      if (!/^[a-z0-9]{8}$/.test(req.params.id)) return reply.code(400).send({ error: "Bad server." });
      audit(db, req.ip, "ptero.command", `${req.params.id} ${req.body.command}`);
      try {
        await ptero(`/servers/${req.params.id}/command`, { method: "POST", body: JSON.stringify({ command: req.body.command }) });
        return { sent: true };
      } catch (e) {
        return pfail(reply, e);
      }
    },
  );

  /** The live console: the panel's websocket, opened by the server, relayed to the page. */
  app.get<{ Params: { id: string } }>("/api/ptero/:id/console", { websocket: true }, async (socket, req) => {
    if (!isAdmin(db, config, req) || !/^[a-z0-9]{8}$/.test(req.params.id)) return socket.close(4403, "admin");
    try {
      const creds = await ptero<{ data: { token: string; socket: string } }>(`/servers/${req.params.id}/websocket`);
      const panel = store.get().pterodactyl.url!;
      const up = new WebSocket(creds.data.socket, { origin: panel });
      up.on("open", () => up.send(JSON.stringify({ event: "auth", args: [creds.data.token] })));
      up.on("message", async (raw) => {
        const m = JSON.parse(raw.toString()) as { event: string; args?: string[] };
        if (m.event === "auth success") up.send(JSON.stringify({ event: "send logs", args: [null] }));
        else if (m.event === "console output" || m.event === "install output") socket.send(JSON.stringify({ line: m.args?.[0] ?? "" }));
        else if (m.event === "status") socket.send(JSON.stringify({ state: m.args?.[0] }));
        else if (m.event === "stats") socket.send(JSON.stringify({ stats: JSON.parse(m.args?.[0] ?? "{}") }));
        else if (m.event === "token expiring") {
          const again = await ptero<{ data: { token: string } }>(`/servers/${req.params.id}/websocket`).catch(() => null);
          if (again) up.send(JSON.stringify({ event: "auth", args: [again.data.token] }));
        }
      });
      up.on("close", () => socket.close());
      up.on("error", (e) => (socket.send(JSON.stringify({ line: `Console injoignable : ${String(e.message)}` })), socket.close()));
      socket.on("close", () => up.close());
    } catch (e) {
      socket.send(JSON.stringify({ line: (e as Error).message }));
      socket.close();
    }
  });

  /* ── Portals: your apps, checked from the server ── */

  const portals = () => getState<Portal[]>(db, "portals") ?? [];
  app.get("/api/portals", async () => {
    const list = portals();
    const status = await Promise.all(
      list.map(async (p) => {
        const url = p.healthUrl || (/^https?:/.test(p.url) ? p.url : null);
        if (!url) return { id: p.id, online: null, ms: null };
        const t = Date.now();
        try {
          const r = await fetch(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(4000) });
          return { id: p.id, online: r.status < 500, ms: Date.now() - t };
        } catch {
          return { id: p.id, online: false, ms: null };
        }
      }),
    );
    return list.map((p) => ({ ...p, ...status.find((s) => s.id === p.id) }));
  });
  const PORTAL = {
    type: "object",
    required: ["name", "url"],
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 80 },
      url: { type: "string", minLength: 3, maxLength: 500, pattern: "^(https?|rustdesk|vnc|ssh)://" },
      category: { type: "string", maxLength: 40 },
      healthUrl: { type: "string", maxLength: 500, pattern: "^(https?://.*)?$" },
      description: { type: "string", maxLength: 200 },
    },
  } as const;
  app.post<{ Body: Omit<Portal, "id"> }>("/api/portals", { schema: { body: PORTAL } }, async (req) => {
    const p: Portal = { id: randomUUID(), ...req.body, category: req.body.category || "Apps" };
    setState(db, "portals", [...portals(), p]);
    return p;
  });
  app.put<{ Params: { id: string }; Body: Omit<Portal, "id"> }>("/api/portals/:id", { schema: { body: PORTAL } }, async (req, reply) => {
    const list = portals();
    const i = list.findIndex((p) => p.id === req.params.id);
    if (i < 0) return reply.code(404).send({ error: "Not found." });
    list[i] = { ...list[i]!, ...req.body };
    setState(db, "portals", list);
    return list[i];
  });
  app.delete<{ Params: { id: string } }>("/api/portals/:id", async (req) => {
    setState(
      db,
      "portals",
      portals().filter((p) => p.id !== req.params.id),
    );
    return { deleted: true };
  });
}
