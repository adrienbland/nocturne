import { ping } from "../services/uptime.js";
import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import type { AppConfig } from "../config.js";
import { type ConnectionStore, DISCORD_CHANNELS, type DiscordChannel, isDiscordWebhook } from "../services/connections.js";
import { COLORS, type Discord } from "../services/discord.js";
import { getState, setState } from "../lib/state.js";
import { audit, isAdmin } from "./auth.js";

/** Settings' connections (Discord, Pterodactyl) and the app portals. */

export interface Portal {
  id: string;
  name: string;
  url: string;
  category: string;
  /** Checked from the server (an internal address is fine): online and latency. */
  healthUrl?: string;
  description?: string;
}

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

  /* ── Portals: your apps, checked from the server ── */

  const portals = () => getState<Portal[]>(db, "portals", []);
  app.get("/api/portals", async () => {
    const list = portals();
    const status = await Promise.all(list.map(async (p) => ({ id: p.id, ...(await ping(p)) })));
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
  app.post<{ Body: Omit<Portal, "id"> }>("/api/portals", { schema: { body: PORTAL } }, async (req, reply) => {
    // The server visits these addresses, and may photograph them.
    if (needAdmin(req, reply)) return reply;
    audit(db, req.ip, "portal.add", req.body.url);
    const p: Portal = { id: randomUUID(), ...req.body, category: req.body.category || "Apps" };
    setState(db, "portals", [...portals(), p]);
    return p;
  });
  app.put<{ Params: { id: string }; Body: Omit<Portal, "id"> }>("/api/portals/:id", { schema: { body: PORTAL } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(db, req.ip, "portal.edit", req.body.url);
    const list = portals();
    const i = list.findIndex((p) => p.id === req.params.id);
    if (i < 0) return reply.code(404).send({ error: "Not found." });
    list[i] = { ...list[i]!, ...req.body };
    setState(db, "portals", list);
    return list[i];
  });
  app.delete<{ Params: { id: string } }>("/api/portals/:id", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(db, req.ip, "portal.remove", req.params.id);
    setState(
      db,
      "portals",
      portals().filter((p) => p.id !== req.params.id),
    );
    return { deleted: true };
  });
}
