import { setState } from "../lib/state.js";
import { DiscordBot, type BotTools, type Mode } from "../services/discord-bot.js";
import { CHANNELS } from "../services/discord-layout.js";
import { COLORS } from "../services/discord.js";
import type { Hub } from "./module.js";

/** The user's own Discord server: the key, the channels, what each one says. */
export function registerDiscordRoutes(hub: Hub, tools: BotTools) {
  const { app, db, connections, needAdmin, audit } = hub;
  const live = process.env.NODE_ENV === "production" || process.env.DISCORD_BOT_LIVE === "1";
  const bot = new DiscordBot(
    db,
    hub.bus,
    hub.discord,
    () => connections.get().bot,
    tools,
    (msg, e) => app.log.warn(e ? { err: String(e) } : {}, msg),
    live,
    process.env.DISCORD_API || undefined,
  );
  if (process.env.NODE_ENV !== "test") bot.start();
  hub.every(5, "discord", () => bot.tick());
  app.addHook("onClose", async () => bot.stop());

  app.get("/api/discord", async () => bot.state());
  app.put<{ Body: { token: string | null } }>(
    "/api/discord/token",
    { schema: { body: { type: "object", required: ["token"], additionalProperties: false, properties: { token: { type: ["string", "null"], maxLength: 200, pattern: "^[\\w-]{15,40}\\.[\\w-]{5,10}\\.[\\w-]{20,80}$" } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      connections.set({ bot: req.body.token });
      if (!req.body.token) bot.forget();
      else bot.start();
      audit(req.ip, "discord.token", req.body.token ? "set" : "removed");
      return bot.state();
    },
  );
  app.post<{ Body: { guild: string; home?: string } }>(
    "/api/discord/setup",
    { schema: { body: { type: "object", required: ["guild"], additionalProperties: false, properties: { guild: { type: "string", pattern: "^\\d{15,22}$" }, home: { type: "string", maxLength: 200, pattern: "^https?://" } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      if (req.body.home) setState(db, "discord.home", new URL(req.body.home).origin);
      audit(req.ip, "discord.setup", req.body.guild);
      try {
        await bot.setup(req.body.guild);
        return await bot.state();
      } catch (e) {
        const status = (e as { status?: number }).status;
        return reply.code(status === 409 ? 409 : 502).send({ error: status === 403 ? "Le bot n'a pas le droit de créer des salons : invite-le à nouveau avec le lien." : (e as Error).message });
      }
    },
  );
  app.put<{ Body: { modes: Record<string, Mode> } }>(
    "/api/discord/modes",
    { schema: { body: { type: "object", required: ["modes"], additionalProperties: false, properties: { modes: { type: "object", maxProperties: 40, additionalProperties: { type: "string", enum: ["on", "silent", "off"] } } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      bot.modes(req.body.modes);
      return bot.state();
    },
  );
  app.post<{ Body: { channel: string } }>(
    "/api/discord/test",
    { schema: { body: { type: "object", required: ["channel"], additionalProperties: false, properties: { channel: { type: "string", enum: CHANNELS.map((c) => c.key) } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      const ok = await bot.post(req.body.channel, { title: "Ce salon est bien relié.", color: COLORS.sage }, true);
      return ok ? { sent: true } : reply.code(502).send({ error: "Le message n'est pas parti." });
    },
  );
  return bot;
}
