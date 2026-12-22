import type { FastifyReply } from "fastify";
import type { Container, Honeypot, Job, KeyboardLights, ListeningPort, Power, ServerSummary, StacksState, Traffic } from "@nocturne/shared";
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { INNER, innerToken } from "../lib/inner.js";
import { getState, setState } from "../lib/state.js";
import { localDate } from "../lib/time.js";
import { AgentError } from "../services/agent.js";
import { type Actions, Automations, fill, okPattern, RULE_ACTIONS, type RuleInput } from "../services/automations.js";
import { BRIEFING_DEFAULT, type BriefingSettings, dayText, type Episode, news, rss, write } from "../services/briefing.js";
import { capture, CAPTURE_DEFAULT } from "../services/capture.js";
import { DISCORD_CHANNELS, type DiscordChannel } from "../services/connections.js";
import { COLORS } from "../services/discord.js";
import { Eco, type EcoSettings } from "../services/eco.js";
import { Games } from "../services/games.js";
import { Ptero, type Signal } from "../services/ptero.js";
import { search } from "../services/search.js";
import { SHARE_MAX, Shares } from "../services/shares.js";
import type { Hub } from "./module.js";
import { registerV1 } from "./v1.js";

/**
 * The server area. Seeing the state needs the session; changing the machine, and reading logs
 * (which may hold secrets), needs the admin mode and is written to the audit log.
 */

const NAME = { type: "string", pattern: "^[\\w.-]{1,128}$" } as const;
const TIME = { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" } as const;

export function registerServerRoutes(hub: Hub) {
  const { app, db, agent, bus, needAdmin, audit } = hub;
  const ptero = new Ptero(hub.connections);
  const games = new Games(db, bus, ptero);
  const eco = new Eco(db, bus, agent);
  const shares = new Shares(db, hub.dataDir);

  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof AgentError) return reply.code(e.status >= 500 ? 502 : e.status).send({ error: e.message });
    const status = (e as { status?: number }).status;
    return reply.code(status ?? 502).send({ error: status ? (e as Error).message : "The server agent is not answering." });
  };
  /** Runs a call to the agent and turns its failures into answers. */
  const via = async <T>(reply: FastifyReply, run: (a: NonNullable<typeof agent>) => Promise<T>) => {
    if (!agent) return reply.code(503).send({ error: "No server agent configured.", noAgent: true });
    try {
      return await run(agent);
    } catch (e) {
      return fail(reply, e);
    }
  };

  /* ── Containers ── */

  const containers = () => agent!.get<Container[]>("/docker/containers");
  const VERB: Record<string, string> = { start: "démarré", stop: "arrêté", restart: "redémarré", pause: "mis en pause", unpause: "relancé" };
  const act = async (name: string, action: string) => {
    const c = await agent!.post<Container>("/docker/action", { name, action });
    known.set(name, `${c.state}|${c.health ?? ""}`);
    bus.publish({ type: `container.${action}`, title: `${name} ${VERB[action] ?? action}.`, data: { name, action } });
    return c;
  };

  app.get("/api/server/containers", (_req, reply) => via(reply, containers));
  app.get("/api/server/containers/stats", (_req, reply) => via(reply, (a) => a.get("/docker/stats")));
  app.get<{ Params: { name: string }; Querystring: { tail?: string } }>(
    "/api/server/containers/:name/logs",
    { schema: { params: { type: "object", properties: { name: NAME } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      return via(reply, (a) => a.get("/docker/logs", { name: req.params.name, tail: req.query.tail }));
    },
  );
  app.post<{ Params: { name: string }; Body: { action: string } }>(
    "/api/server/containers/:name",
    {
      schema: {
        params: { type: "object", properties: { name: NAME } },
        body: { type: "object", required: ["action"], additionalProperties: false, properties: { action: { type: "string", enum: ["start", "stop", "restart", "pause", "unpause"] } } },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, `container.${req.body.action}`, req.params.name);
      return via(reply, () => act(req.params.name, req.body.action));
    },
  );
  /** A real crash on a container made for it, and how long it takes to come back. */
  app.post<{ Params: { name: string } }>("/api/server/containers/:name/crash", { schema: { params: { type: "object", properties: { name: NAME } } } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "container.crash", req.params.name);
    return via(reply, async (a) => {
      const r = await a.post<{ recovered: boolean; ms: number | null; policy: string }>("/docker/crash", { name: req.params.name });
      bus.publish({
        type: r.recovered ? "chaos.recovered" : "chaos.down",
        level: r.recovered ? "success" : "error",
        title: r.recovered ? `${req.params.name} est revenu en ${(r.ms! / 1000).toFixed(1)} s après une panne provoquée.` : `${req.params.name} ne s'est pas relevé de la panne provoquée.`,
        data: { name: req.params.name, ...r },
      });
      return r;
    });
  });
  app.get("/api/server/docker-disk", (_req, reply) => via(reply, (a) => a.get("/docker/disk")));
  app.post<{ Body: { what: "cache" | "images" } }>(
    "/api/server/docker-disk",
    { schema: { body: { type: "object", required: ["what"], additionalProperties: false, properties: { what: { type: "string", enum: ["cache", "images"] } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "docker.prune", req.body.what);
      return via(reply, (a) => a.post("/docker/prune", req.body));
    },
  );

  /* ── Services described in Git ── */

  const autoSync = () => getState(db, "stacks.auto", false);
  app.get("/api/server/stacks", (_req, reply) => via(reply, async (a) => ({ ...(await a.get<StacksState>("/docker/stacks")), auto: autoSync() })));
  app.put<{ Body: { auto: boolean } }>(
    "/api/server/stacks",
    { schema: { body: { type: "object", required: ["auto"], additionalProperties: false, properties: { auto: { type: "boolean" } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "stacks.auto", String(req.body.auto));
      setState(db, "stacks.auto", req.body.auto);
      return { auto: req.body.auto };
    },
  );
  const stackAction = async (name: string | undefined, action: string) => {
    const r = await agent!.post("/docker/stack", { name, action });
    bus.publish({ type: `stack.${action}`, title: `Service ${name ?? "(tous)"} : ${{ enable: "lancement", disable: "arrêt", update: "mise à jour", sync: "synchronisation" }[action] ?? action}.`, data: { name, action } });
    return r;
  };
  app.post<{ Body: { name?: string; action: "enable" | "disable" | "update" | "sync" } }>(
    "/api/server/stacks",
    {
      schema: {
        body: {
          type: "object",
          required: ["action"],
          additionalProperties: false,
          properties: { name: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,40}$" }, action: { type: "string", enum: ["enable", "disable", "update", "sync"] } },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, `stack.${req.body.action}`, req.body.name);
      return via(reply, () => stackAction(req.body.name, req.body.action));
    },
  );
  app.get("/api/server/jobs", (_req, reply) => via(reply, (a) => a.get<Job[]>("/docker/jobs")));
  app.get<{ Params: { id: string } }>("/api/server/jobs/:id", (req, reply) => via(reply, (a) => a.get<Job>("/docker/job", { id: req.params.id })));

  /* ── Network ── */

  app.get("/api/server/network", (_req, reply) => via(reply, async (a) => ({ ports: await a.get<ListeningPort[]>("/net/listening") })));
  app.get("/api/server/network/traffic", (_req, reply) => via(reply, (a) => a.get<{ traffic: Traffic | null }>("/net/traffic")));
  app.get("/api/server/network/honeypot", (_req, reply) => via(reply, (a) => a.get<{ honeypot: Honeypot | null }>("/net/honeypot")));

  /* ── Power and the quiet mode ── */

  const ecoView = async () => ({ power: await agent!.get<Power>("/power").catch(() => null), settings: eco.settings(), state: eco.state() });
  app.get("/api/server/eco", (_req, reply) => via(reply, ecoView));
  app.put<{ Body: EcoSettings }>(
    "/api/server/eco",
    {
      schema: {
        body: {
          type: "object",
          required: ["night", "heat", "containers"],
          additionalProperties: false,
          properties: {
            night: { type: "object", required: ["on", "from", "to"], additionalProperties: false, properties: { on: { type: "boolean" }, from: TIME, to: TIME } },
            heat: { type: "object", required: ["on", "above"], additionalProperties: false, properties: { on: { type: "boolean" }, above: { type: "integer", minimum: 60, maximum: 100 } } },
            containers: { type: "array", maxItems: 60, items: NAME },
          },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "eco.settings");
      eco.save(req.body);
      return via(reply, ecoView);
    },
  );
  app.post<{ Body: { do: "sleep" | "wake" } }>(
    "/api/server/eco",
    { schema: { body: { type: "object", required: ["do"], additionalProperties: false, properties: { do: { type: "string", enum: ["sleep", "wake"] } } } } },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, `eco.${req.body.do}`);
      return via(reply, async () => {
        await (req.body.do === "sleep" ? eco.sleep("manual") : eco.wake(true));
        return ecoView();
      });
    },
  );
  app.post<{ Body: { limit?: number; profile?: string } }>(
    "/api/server/power",
    {
      schema: {
        body: { type: "object", minProperties: 1, additionalProperties: false, properties: { limit: { type: "integer", minimum: 50, maximum: 100 }, profile: { type: "string", pattern: "^[a-z-]{1,40}$" } } },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "power.set", JSON.stringify(req.body));
      return via(reply, (a) => a.post<Power>("/power", req.body));
    },
  );

  /* ── Game servers that stop by themselves ── */

  app.get("/api/server/games", async () => ({ rules: games.rules(), seen: Object.fromEntries(games.seen) }));
  app.put<{ Params: { id: string }; Body: { autoStop: number } }>(
    "/api/server/games/:id",
    {
      schema: {
        params: { type: "object", properties: { id: { type: "string", pattern: "^[a-z0-9]{8}$" } } },
        body: { type: "object", required: ["autoStop"], additionalProperties: false, properties: { autoStop: { type: "integer", minimum: 0, maximum: 1440 } } },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      audit(req.ip, "game.autostop", `${req.params.id} ${req.body.autoStop}`);
      games.setRule(req.params.id, { autoStop: req.body.autoStop });
      return games.rules();
    },
  );

  /* ── Events ── */

  app.get<{ Querystring: { type?: string; before?: string } }>("/api/server/events", async (req) =>
    bus.list({ type: req.query.type?.slice(0, 80), before: Number(req.query.before) || undefined, limit: 60 }),
  );

  /* ── Automations ── */

  const captureTo = () => ({ ...CAPTURE_DEFAULT, ...getState<Partial<typeof CAPTURE_DEFAULT>>(db, "capture.to", {}) });
  const doCapture = async (text: string, source: string, title?: string) => {
    if (!agent) throw Object.assign(new Error("No server agent configured."), { status: 503 });
    const r = await capture(agent, { text, title, source, ...captureTo() });
    bus.publish({ type: "note.captured", title: `Note gardée : ${r.title}`, data: r });
    return r;
  };
  const need = (v: string | undefined, what: string) => {
    if (!v) throw new Error(`Il manque : ${what}.`);
    return v;
  };
  const host = () => {
    if (!agent) throw new Error("L'agent du serveur ne répond pas.");
  };
  const actions: Actions = {
    notify: async (p, e) => {
      const ch = (DISCORD_CHANNELS as readonly string[]).includes(p.channel ?? "") ? (p.channel as DiscordChannel) : "homelab";
      const sent = await hub.discord.send(ch, { title: fill(p.message || "{title}", e).slice(0, 250), color: e.level === "error" ? COLORS.crimson : e.level === "warn" ? COLORS.ember : COLORS.ivory });
      if (!sent) throw new Error("aucun salon Discord n'est relié");
      return "Message envoyé.";
    },
    container: async (p) => {
      host();
      const c = await act(need(p.name, "le conteneur"), need(p.do, "l'action"));
      return `${c.name} ${VERB[p.do!]}.`;
    },
    stack: async (p) => {
      host();
      await stackAction(need(p.name, "le service"), need(p.do, "l'action"));
    },
    game: async (p) => {
      await ptero.power(need(p.id, "le serveur de jeu"), need(p.do, "l'action") as Signal);
      return p.do === "start" ? "Le serveur démarre." : "Demande envoyée.";
    },
    eco: async (p) => {
      host();
      const st = await (p.do === "wake" ? eco.wake(true) : eco.sleep("manual"));
      return p.do === "wake" ? "Tout est reparti." : `${st.paused.length} en pause.`;
    },
    webhook: async (p, e) => {
      const r = await fetch(need(p.url, "l'adresse"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: e.type, title: e.title, level: e.level, at: e.at, data: e.data }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error(`l'adresse a répondu ${r.status}`);
      return `Envoyé (${r.status}).`;
    },
    capture: async (p, e) => `Note « ${(await doCapture(fill(need(p.text, "le texte"), e), "automatisation")).title} ».`,
  };
  const rules = new Automations(db, bus, actions);
  const RULE = {
    type: "object",
    required: ["name", "enabled", "onType", "action", "params", "cooldownS"],
    additionalProperties: false,
    properties: {
      name: { type: "string", minLength: 1, maxLength: 80 },
      enabled: { type: "boolean" },
      onType: { type: "string", minLength: 1, maxLength: 120 },
      contains: { type: ["string", "null"], maxLength: 120 },
      action: { type: "string", enum: [...RULE_ACTIONS] },
      params: { type: "object", maxProperties: 8, additionalProperties: { type: "string", maxLength: 1000 } },
      cooldownS: { type: "integer", minimum: 0, maximum: 604_800 },
    },
  } as const;
  const bad = (r: RuleInput) => {
    if (!okPattern(r.onType)) return "Ce type d'événement n'existe pas.";
    if (r.action === "webhook" && !/^https?:\/\/[^\s]+$/.test(r.params.url ?? "")) return "L'adresse doit commencer par http.";
    if (r.action === "container" && !VERB[r.params.do ?? ""]) return "Choisis ce que le conteneur doit faire.";
    if (r.action === "stack" && !["enable", "disable", "update"].includes(r.params.do ?? "")) return "Choisis ce que le service doit faire.";
    if (r.action === "game" && (!/^[a-z0-9]{8}$/.test(r.params.id ?? "") || !["start", "stop", "restart"].includes(r.params.do ?? ""))) return "Choisis un serveur de jeu et une action.";
    return null;
  };
  /** An action that changes the machine never answers a storm of events: one run per minute at most. */
  const calm = (r: RuleInput): RuleInput => ({ ...r, cooldownS: r.onType !== "manual" && ["container", "stack", "game", "eco"].includes(r.action) ? Math.max(60, r.cooldownS) : r.cooldownS });

  app.get("/api/server/rules", async () => rules.list());
  app.post<{ Body: RuleInput }>("/api/server/rules", { schema: { body: RULE } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    const err = bad(req.body);
    if (err) return reply.code(400).send({ error: err });
    audit(req.ip, "rule.add", req.body.name);
    return rules.save(null, calm(req.body));
  });
  app.put<{ Params: { id: string }; Body: RuleInput }>("/api/server/rules/:id", { schema: { body: RULE } }, async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    const err = bad(req.body);
    if (err) return reply.code(400).send({ error: err });
    if (!rules.get(req.params.id)) return reply.code(404).send({ error: "Not found." });
    audit(req.ip, "rule.set", req.body.name);
    return rules.save(req.params.id, calm(req.body));
  });
  app.delete<{ Params: { id: string } }>("/api/server/rules/:id", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "rule.remove", rules.get(req.params.id)?.name);
    return { deleted: rules.remove(req.params.id) };
  });
  app.post<{ Params: { id: string } }>("/api/server/rules/:id/run", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    const r = rules.get(req.params.id);
    if (!r) return reply.code(404).send({ error: "Not found." });
    audit(req.ip, "rule.run", r.name);
    return rules.press(r);
  });

  /* ── Notes caught on the way, search ── */

  app.get("/api/capture", async () => captureTo());
  app.put<{ Body: { root: string; folder: string } }>(
    "/api/capture",
    {
      schema: {
        body: {
          type: "object",
          required: ["root", "folder"],
          additionalProperties: false,
          properties: { root: { type: "string", minLength: 1, maxLength: 60 }, folder: { type: "string", minLength: 1, maxLength: 200, pattern: "^(?!.*\\.\\.)[^\\\\:*?\"<>|]+$" } },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      setState(db, "capture.to", { root: req.body.root, folder: req.body.folder.replace(/^\/+|\/+$/g, "") });
      return captureTo();
    },
  );
  app.post<{ Body: { text: string; title?: string } }>(
    "/api/capture",
    {
      schema: {
        body: { type: "object", required: ["text"], additionalProperties: false, properties: { text: { type: "string", minLength: 1, maxLength: 50_000, pattern: "\\S" }, title: { type: "string", maxLength: 120 } } },
      },
    },
    async (req, reply) => via(reply, () => doCapture(req.body.text, "Nocturne", req.body.title)),
  );
  app.get<{ Querystring: { q?: string } }>("/api/search", async (req) => search(db, agent, (req.query.q ?? "").slice(0, 100)));

  /* ── Sharing by secret link ── */

  app.get("/api/shares", async () => shares.list().filter((x) => shares.get(x.id)));
  app.post<{ Querystring: { kind?: string; label?: string; meta?: string; hours?: string; max?: string } }>("/api/shares", { bodyLimit: SHARE_MAX }, async (req, reply) => {
    const q = req.query;
    const hours = Number(q.hours ?? 24);
    const max = q.max ? Number(q.max) : null;
    if ((q.kind !== "file" && q.kind !== "text") || !q.meta || q.meta.length > 2000 || !(hours > 0 && hours <= 24 * 30) || (max !== null && !(Number.isInteger(max) && max > 0 && max <= 1000)))
      return reply.code(400).send({ error: "Bad share." });
    if (!req.body || typeof (req.body as Readable).pipe !== "function") return reply.code(415).send({ error: "Bytes expected." });
    if (Number(req.headers["content-length"] ?? 0) > SHARE_MAX) return reply.code(413).send({ error: "Too big." });
    return shares.add(req.body as Readable, { kind: q.kind, label: (q.label ?? "").slice(0, 200) || "Sans nom", meta: q.meta, hours, max });
  });
  app.delete<{ Params: { id: string } }>("/api/shares/:id", async (req) => (await shares.remove(req.params.id), { deleted: true }));
  app.get<{ Params: { id: string } }>("/api/public/shares/:id", async (req, reply) => {
    const s = shares.get(req.params.id);
    if (!s) return reply.code(404).send({ error: "Not found." });
    return { kind: s.kind, meta: s.meta, size: s.size, expiresAt: s.expiresAt, left: s.maxDownloads === null ? null : s.maxDownloads - s.downloads };
  });
  app.post<{ Params: { id: string } }>("/api/public/shares/:id", async (req, reply) => {
    const s = shares.get(req.params.id);
    if (!s || !shares.take(s.id)) return reply.code(404).send({ error: "Not found." });
    reply.header("content-type", "application/octet-stream").header("cache-control", "no-store").header("content-length", s.size);
    return reply.send(createReadStream(shares.path(s.id)));
  });

  /* ── The spoken briefing ── */

  const dir = join(hub.dataDir, "briefing");
  const bset = () => ({ ...BRIEFING_DEFAULT, ...getState<Partial<BriefingSettings>>(db, "briefing.settings", {}) });
  const episodes = () => getState<Episode[]>(db, "briefing.episodes", []);
  const feedToken = () => {
    let t = getState<string | null>(db, "briefing.token", null);
    if (!t) setState(db, "briefing.token", (t = randomBytes(24).toString("base64url")));
    return t;
  };
  let making: Promise<Episode> | null = null;
  const make = async (): Promise<Episode> => {
    if (!agent) throw Object.assign(new Error("No server agent configured."), { status: 503 });
    const now = new Date();
    const budget = await inner<{ remaining: number; daysLeft: number }>("/api/budget/summary");
    const text = await write(await dayText(db, agent, budget, now), await news(bset().feeds), hub.chat);
    const mp3 = Buffer.from((await agent.post<{ mp3: string }>("/voice/speak", { text })).mp3, "base64");
    mkdirSync(dir, { recursive: true });
    const e: Episode = { date: localDate(now), text, size: mp3.length, at: now.toISOString() };
    await writeFile(join(dir, `${e.date}.mp3`), mp3);
    const all = [e, ...episodes().filter((x) => x.date !== e.date)];
    for (const old of all.slice(30)) await rm(join(dir, `${old.date}.mp3`), { force: true });
    setState(db, "briefing.episodes", all.slice(0, 30));
    bus.publish({ type: "briefing.ready", title: "Le briefing du jour est prêt.", data: { date: e.date } });
    return e;
  };
  const makeOnce = () => (making ??= make().finally(() => (making = null)));

  app.get("/api/briefing", async () => ({
    settings: bset(),
    episodes: episodes(),
    making: !!making,
    voice: agent ? await agent.get<{ ready: boolean; installing: boolean; error: string | null }>("/voice").catch(() => null) : null,
    feed: `/api/public/podcast/${feedToken()}/feed.xml`,
  }));
  app.put<{ Body: BriefingSettings }>(
    "/api/briefing",
    {
      schema: {
        body: {
          type: "object",
          required: ["on", "at", "feeds"],
          additionalProperties: false,
          properties: {
            on: { type: "boolean" },
            at: TIME,
            feeds: {
              type: "array",
              maxItems: 8,
              items: {
                type: "object",
                required: ["name", "url"],
                additionalProperties: false,
                properties: { name: { type: "string", minLength: 1, maxLength: 60 }, url: { type: "string", maxLength: 500, pattern: "^https?://\\S+$" } },
              },
            },
          },
        },
      },
    },
    async (req) => (setState(db, "briefing.settings", req.body), bset()),
  );
  app.post("/api/briefing", (_req, reply) => via(reply, makeOnce));
  app.post("/api/briefing/voice", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    audit(req.ip, "voice.install");
    return via(reply, (a) => a.post("/voice/install", {}));
  });
  const sendMp3 = async (reply: FastifyReply, date: string, range?: string) => {
    const f = join(dir, `${date}.mp3`);
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !existsSync(f)) return reply.code(404).send({ error: "Not found." });
    const b = await readFile(f);
    reply.header("content-type", "audio/mpeg").header("accept-ranges", "bytes");
    // iPhones refuse to play a sound whose parts cannot be asked for.
    const m = /^bytes=(\d+)-(\d*)$/.exec(range ?? "");
    if (!m || +m[1]! >= b.length) return reply.send(b);
    const end = Math.min(b.length - 1, m[2] ? +m[2] : b.length - 1);
    return reply.code(206).header("content-range", `bytes ${m[1]}-${end}/${b.length}`).send(b.subarray(+m[1]!, end + 1));
  };
  app.get<{ Params: { date: string } }>("/api/briefing/:date.mp3", (req, reply) => sendMp3(reply, req.params.date, req.headers.range));
  app.get<{ Params: { token: string; file: string } }>("/api/public/podcast/:token/:file", async (req, reply) => {
    if (req.params.token !== feedToken()) return reply.code(404).send({ error: "Not found." });
    if (req.params.file === "feed.xml") {
      const base = `${hub.config.appOrigin || `${req.protocol}://${req.host}`}/api/public/podcast/${req.params.token}`;
      return reply.header("content-type", "application/rss+xml; charset=utf-8").send(rss(base, episodes()));
    }
    return sendMp3(reply, req.params.file.replace(/\.mp3$/, ""), req.headers.range);
  });

  /* ── The laptop's keyboard lights ── */

  const HEX = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } as const;
  const none: KeyboardLights = { available: false, perKey: false, zones: 0, kind: null, chosen: false, reason: "no-agent" };
  app.get("/api/keyboard", async () => (agent ? agent.get<KeyboardLights>("/keyboard").catch(() => none) : none));
  app.put<{ Body: { keys: Record<string, string>; base: string } }>(
    "/api/keyboard/lights",
    {
      schema: {
        body: { type: "object", required: ["keys", "base"], additionalProperties: false, properties: { base: HEX, keys: { type: "object", maxProperties: 120, additionalProperties: HEX } } },
      },
    },
    (req, reply) => via(reply, (a) => a.post("/keyboard/lights", req.body)),
  );
  app.delete("/api/keyboard/lights", (_req, reply) => via(reply, (a) => a.post("/keyboard/restore", {})));
  const KIND = {
    schema: { body: { type: "object", required: ["kind"], additionalProperties: false, properties: { kind: { type: "string", enum: ["keys", "zones", "zones-basic"] } } } },
  } as const;
  app.post<{ Body: { kind: string } }>("/api/keyboard/test", KIND, (req, reply) => via(reply, (a) => a.post("/keyboard/test", req.body)));
  app.post<{ Body: { kind: string } }>("/api/keyboard/kind", KIND, (req, reply) => via(reply, (a) => a.post("/keyboard/kind", req.body)));

  /* ── Watching ── */

  /** name → "state|health" at the last look; filled in silence the first time. */
  const known = new Map<string, string>();
  let first = true;
  const watch = async () => {
    if (!agent) return;
    const list = await containers();
    for (const c of list) {
      const now = `${c.state}|${c.health ?? ""}`;
      const before = known.get(c.name);
      known.set(c.name, now);
      if (first || before === now || c.owner === "game") continue;
      const data = { name: c.name, state: c.state, exitCode: c.exitCode };
      const was = before?.split("|")[0];
      if (c.state === "exited" && was === "running")
        bus.publish({ type: "container.stopped", level: c.exitCode ? "error" : "info", title: `${c.name} s'est arrêté${c.exitCode ? ` (code ${c.exitCode})` : ""}.`, data });
      else if (c.state === "restarting" && was !== "restarting") bus.publish({ type: "container.looping", level: "error", title: `${c.name} redémarre en boucle.`, data });
      else if (c.health === "unhealthy" && !before?.endsWith("|unhealthy")) bus.publish({ type: "container.unhealthy", level: "warn", title: `${c.name} ne répond plus correctement.`, data });
      else if (c.health === "healthy" && before?.endsWith("|unhealthy")) bus.publish({ type: "container.healthy", level: "success", title: `${c.name} va mieux.`, data });
      else if (c.state === "running" && was && was !== "running" && was !== "paused") bus.publish({ type: "container.started", title: `${c.name} a démarré.`, data });
    }
    const names = new Set(list.map((c) => c.name));
    for (const n of known.keys()) if (!names.has(n)) known.delete(n);
    first = false;
  };
  /** New lines of the sensor and the honeypot since the last look. */
  const watchNet = async () => {
    if (!agent) return;
    const seen = getState(db, "net.seen", { alert: "", pot: "" });
    const [{ traffic }, { honeypot }] = await Promise.all([agent.get<{ traffic: Traffic | null }>("/net/traffic"), agent.get<{ honeypot: Honeypot | null }>("/net/honeypot")]);
    const next = { ...seen };
    // Only what the rules rate as serious: the rest stays on the page.
    for (const a of (traffic?.alerts ?? []).filter((a) => a.severity === 1).sort((a, b) => a.at.localeCompare(b.at)))
      if (a.at > next.alert) {
        if (seen.alert) bus.publish({ type: "network.alert", level: "warn", title: `Alerte réseau : ${a.title}`, data: { from: a.from, to: a.to } });
        next.alert = a.at;
      }
    for (const s of (honeypot?.sessions ?? []).filter((s) => s.inside).sort((a, b) => a.at.localeCompare(b.at)))
      if (s.at > next.pot) {
        if (seen.pot) bus.publish({ type: "honeypot.visit", level: "warn", title: `Quelqu'un est entré dans le pot de miel depuis ${s.ip}.`, data: { ip: s.ip, commands: s.commands.length } });
        next.pot = s.at;
      }
    const start = new Date().toISOString();
    setState(db, "net.seen", { alert: next.alert || start, pot: next.pot || start });
  };
  hub.every(1, "containers", watch);
  hub.every(5, "network", watchNet);
  hub.every(1, "eco", () => eco.tick());
  hub.every(1, "games", () => games.tick());
  hub.every(10, "shares", () => shares.clean());
  hub.every(5, "stacks", async () => {
    if (!agent || !autoSync()) return;
    const jobs = await agent.get<Job[]>("/docker/jobs");
    if (jobs.some((j) => j.state === "running" || j.state === "waiting")) return;
    const r = await agent.post<{ jobs: Job[] }>("/docker/stack", { action: "sync" });
    if (r.jobs.length) bus.publish({ type: "stack.sync", title: `Remis en accord avec Git : ${r.jobs.map((j) => j.title).join(", ")}.` });
  });
  hub.every(1, "briefing", async () => {
    const s = bset();
    const now = new Date();
    const at = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    if (!s.on || at < s.at || episodes()[0]?.date === localDate(now)) return;
    // One failure is retried after half an hour, not every minute.
    const tried = getState(db, "briefing.tried", "");
    if (tried && Date.now() - Date.parse(tried) < 30 * 60_000) return;
    setState(db, "briefing.tried", now.toISOString());
    await makeOnce();
  });

  /* ── In short: the home page and the phone ── */

  const summary = async (): Promise<ServerSummary> => {
    const [m, list] = await Promise.all([
      agent!.get<{ cpu: { use: number | null; temp: number | null }; mem: { total: number; free: number; available: number | null }; disks: { label: string; size: number; used: number }[] }>("/metrics"),
      containers(),
    ]);
    const mine = list.filter((c) => c.owner !== "game");
    const since = new Date(Date.now() - 86_400_000).toISOString();
    return {
      cpu: m.cpu.use,
      mem: 1 - (m.mem.available ?? m.mem.free) / m.mem.total,
      temp: m.cpu.temp,
      containers: {
        running: mine.filter((c) => c.state === "running").length,
        stopped: mine.filter((c) => c.state === "exited" && c.exitCode !== 0).length,
        unhealthy: mine.filter((c) => c.health === "unhealthy" || c.state === "restarting").length,
      },
      disks: m.disks.filter((d) => d.size).map((d) => ({ label: d.label, use: d.used / d.size })),
      alerts: (db.prepare("SELECT COUNT(*) n FROM hub_events WHERE at >= ? AND level IN ('warn', 'error')").get(since) as { n: number }).n,
    };
  };
  let cached: { at: number; v: Promise<ServerSummary> } | null = null;
  const quick = () => {
    if (!cached || Date.now() - cached.at > 15_000) {
      cached = { at: Date.now(), v: summary() };
      cached.v.catch(() => (cached = null));
    }
    return cached.v;
  };
  app.get("/api/server/summary", (_req, reply) => via(reply, quick));

  registerV1(hub, { rules, doCapture, inner });
  /** Another area's own summary, read through its route: null when it fails. */
  async function inner<T>(url: string): Promise<T | null> {
    const r = await app.inject({ method: "GET", url, headers: { [INNER]: innerToken } }).catch(() => null);
    return r?.statusCode === 200 ? (r.json() as T) : null;
  }
}
