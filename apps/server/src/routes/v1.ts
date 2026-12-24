import type { FastifyReply, FastifyRequest } from "fastify";
import type { BudgetAccount, BudgetSummary, LabJobId, LabJobInput, SearchHit, ServerSummary } from "@nocturne/shared";
import { randomBytes, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { euroCents } from "../lib/euro-cents.js";
import { getState } from "../lib/state.js";
import { localDate } from "../lib/time.js";
import type { Automations } from "../services/automations.js";
import { EVENT_TYPE_RE, type EventLevel } from "../services/events.js";
import { modelsDoor } from "../services/lab-door.js";
import { JOBS } from "../services/lab-jobs.js";
import type { Shares } from "../services/shares.js";
import { seal } from "../services/seal.js";
import { studyStats } from "../services/study.js";
import { sha256 } from "./auth.js";
import type { LightLine } from "./lights.js";
import type { Hub } from "./module.js";
import { openapi } from "./v1-doc.js";

/**
 * /api/v1: the door for the phone and for other programs. One key each, with only the rights it
 * needs; a key is shown once, kept hashed, and can be removed alone.
 *   read      GET  /api/v1/summary, /api/v1/actions, /api/v1/events
 *   actions   POST /api/v1/actions/<id>      a quick action prepared in Automations
 *   capture   POST /api/v1/capture           { text, title? }
 *   events    POST /api/v1/events            { type, title, level?, data? }
 *   server    GET  /api/v1/containers, POST /api/v1/containers/<name> { action }
 *   budget    GET  /api/v1/budget, POST /api/v1/expenses { amount, label, account?, income? }
 *   search    GET  /api/v1/search?q=
 *   share     POST /api/v1/share             { text } or a file as the body; gives back a secret link
 *   lights    GET  /api/v1/lights            what the keyboard shows, as server-sent events (the relay of a PC)
 *   models    GET  /api/v1/models, POST /api/v1/models/jobs/<job>, POST /api/v1/models/suggestions/<id>, GET|POST /api/v1/models/small/<id>
 * The same list, readable by programs: GET /api/v1/openapi.json.
 */

export const SCOPES = ["read", "actions", "capture", "events", "server", "budget", "search", "share", "lights", "models"] as const;
export type Scope = (typeof SCOPES)[number];
/** First words of the events Nocturne publishes about itself. "build" and "release" stay open: other machines build too. */
const OWN_AREAS = new Set("app backup budget chaos container docker eco game git honeypot journal lab network note preview rule schedule service stack manual".split(" "));
interface KeyRow {
  id: string;
  name: string;
  scopes_json: string;
  created_at: string;
  last_used_at: string | null;
  last_ip: string | null;
}
const shape = (k: KeyRow) => ({ id: k.id, name: k.name, scopes: JSON.parse(k.scopes_json) as Scope[], createdAt: k.created_at, lastUsedAt: k.last_used_at, lastIp: k.last_ip });

export const euros = (n: number) => `${(n / 100).toFixed(2).replace(".", ",")} €`;

interface Tools {
  rules: Automations;
  doCapture(text: string, source: string, title?: string): Promise<{ path: string; title: string }>;
  inner<T>(url: string): Promise<T | null>;
  /** A write on another area's route: its answer, whatever the status. */
  innerPost(url: string, body: object): Promise<{ status: number; json: { error?: string } & Record<string, unknown> }>;
  shares: Shares;
  containers(): Promise<{ name: string; state: string; health: string | null; image: string }[]>;
  act(name: string, action: string): Promise<{ name: string; state: string }>;
  find(q: string): Promise<SearchHit[]>;
  line: LightLine;
}

export function registerV1(hub: Hub, { rules, doCapture, inner, innerPost, shares, containers, act, find, line }: Tools) {
  const { app, db, bus, needAdmin, audit } = hub;

  /* ── The keys ── */

  app.get("/api/server/keys", async () => (db.prepare("SELECT * FROM api_keys ORDER BY created_at").all() as KeyRow[]).map(shape));
  app.post<{ Body: { name: string; scopes: Scope[] } }>(
    "/api/server/keys",
    {
      schema: {
        body: {
          type: "object",
          required: ["name", "scopes"],
          additionalProperties: false,
          properties: { name: { type: "string", minLength: 1, maxLength: 60 }, scopes: { type: "array", minItems: 1, uniqueItems: true, items: { type: "string", enum: [...SCOPES] } } },
        },
      },
    },
    async (req, reply) => {
      if (needAdmin(req, reply)) return reply;
      const token = `nct_${randomBytes(30).toString("base64url")}`;
      const id = randomUUID();
      db.prepare("INSERT INTO api_keys (id, name, token_hash, scopes_json, created_at) VALUES (?, ?, ?, ?, ?)").run(
        id,
        req.body.name,
        sha256(token),
        JSON.stringify(req.body.scopes),
        new Date().toISOString(),
      );
      audit(req.ip, "key.add", `${req.body.name} (${req.body.scopes.join(", ")})`);
      return { ...shape(db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id) as KeyRow), token };
    },
  );
  app.delete<{ Params: { id: string } }>("/api/server/keys/:id", async (req, reply) => {
    if (needAdmin(req, reply)) return reply;
    const k = db.prepare("SELECT name FROM api_keys WHERE id = ?").get(req.params.id) as { name: string } | undefined;
    audit(req.ip, "key.remove", k?.name);
    const deleted = db.prepare("DELETE FROM api_keys WHERE id = ?").run(req.params.id).changes > 0;
    line.lights.drop(req.params.id);
    return { deleted };
  });

  /* ── The door ── */

  const misses = new Map<string, { n: number; since: number }>();
  const uses = new Map<string, { n: number; since: number }>();
  const over = (m: typeof misses, k: string, max: number, ms: number) => {
    const now = Date.now();
    if (m.size > 5000) m.clear();
    const f = m.get(k);
    if (!f || now - f.since > ms) return (m.set(k, { n: 1, since: now }), false);
    return ++f.n > max;
  };
  const enter = (req: FastifyRequest, reply: FastifyReply, scope: Scope): KeyRow | null => {
    const m = misses.get(req.ip);
    if (m && m.n > 20 && Date.now() - m.since < 15 * 60_000) return (reply.code(429).send({ error: "Too many attempts." }), null);
    const token = /^Bearer (nct_[\w-]{40})$/.exec(req.headers.authorization ?? "")?.[1];
    const k = token ? (db.prepare("SELECT * FROM api_keys WHERE token_hash = ?").get(sha256(token)) as KeyRow | undefined) : undefined;
    if (!k) {
      over(misses, req.ip, 20, 15 * 60_000);
      return (reply.code(401).send({ error: "Unknown key." }), null);
    }
    if (!(JSON.parse(k.scopes_json) as Scope[]).includes(scope)) return (reply.code(403).send({ error: `This key may not do that (${scope}).` }), null);
    if (over(uses, k.id, 120, 60_000)) return (reply.code(429).send({ error: "Too many requests." }), null);
    db.prepare("UPDATE api_keys SET last_used_at = ?, last_ip = ? WHERE id = ?").run(new Date().toISOString(), req.ip, k.id);
    return k;
  };

  const quick = () => rules.list().filter((r) => r.enabled && r.onType === "manual");

  const summary = async () => {
    const now = new Date();
    const next = db
      .prepare(
        "SELECT title, starts_at AS at, room FROM timetable WHERE starts_at > ? UNION ALL SELECT title, starts_at AS at, room FROM exams WHERE starts_at > ? ORDER BY at LIMIT 1",
      )
      .get(now.toISOString(), now.toISOString()) as { title: string; at: string; room: string | null } | undefined;
    const contracts = db.prepare("SELECT title FROM daily_contracts WHERE completed = 0 ORDER BY priority LIMIT 3").all() as { title: string }[];
    const deadline = db.prepare("SELECT title, due_at AS at FROM deadlines WHERE completed = 0 AND due_at > ? ORDER BY due_at LIMIT 1").get(now.toISOString()) as
      { title: string; at: string } | undefined;
    const cards = (db.prepare("SELECT COUNT(*) n FROM flashcards WHERE next_review_at <= ?").get(now.toISOString()) as { n: number }).n;
    const [budget, server] = await Promise.all([inner<BudgetSummary>("/api/budget/summary"), inner<ServerSummary>("/api/server/summary")]);
    return {
      date: localDate(now),
      at: now.toISOString(),
      next: next ?? null,
      deadline: deadline ?? null,
      contracts: contracts.map((c) => c.title),
      cards,
      streak: studyStats(db, now).streak,
      budget,
      server,
      actions: quick().map((r) => ({ id: r.id, name: r.name })),
    };
  };
  app.get("/api/v1/summary", async (req, reply) => (enter(req, reply, "read") ? summary() : reply));
  app.get("/api/v1/actions", async (req, reply) => {
    if (!enter(req, reply, "read")) return reply;
    return quick().map((r) => ({ id: r.id, name: r.name }));
  });
  app.post<{ Params: { id: string } }>("/api/v1/actions/:id", async (req, reply) => {
    const k = enter(req, reply, "actions");
    if (!k) return reply;
    // By name too, so a shortcut typed by hand stays readable.
    const r = quick().find((x) => x.id === req.params.id || x.name.toLowerCase() === req.params.id.toLowerCase());
    if (!r) return reply.code(404).send({ error: "No such quick action." });
    audit(req.ip, "rule.run", `${r.name} (${k.name})`);
    const out = await rules.press(r);
    return reply.code(out.ok ? 200 : 502).send({ ok: out.ok, message: `${r.name} : ${out.result}` });
  });
  app.post<{ Body: { text: string; title?: string } }>(
    "/api/v1/capture",
    {
      schema: { body: { type: "object", required: ["text"], properties: { text: { type: "string", minLength: 1, maxLength: 50_000, pattern: "\\S" }, title: { type: "string", maxLength: 120 } } } },
    },
    async (req, reply) => {
      const k = enter(req, reply, "capture");
      if (!k) return reply;
      try {
        const r = await doCapture(req.body.text, k.name, req.body.title);
        return { ok: true, message: `Note gardée : ${r.title}`, ...r };
      } catch (e) {
        return reply.code(502).send({ error: (e as Error).message });
      }
    },
  );
  app.post<{ Body: { type: string; title: string; level?: EventLevel; data?: Record<string, unknown> } }>(
    "/api/v1/events",
    {
      bodyLimit: 64_000,
      schema: {
        body: {
          type: "object",
          required: ["type", "title"],
          properties: {
            type: { type: "string", pattern: EVENT_TYPE_RE.source },
            title: { type: "string", minLength: 1, maxLength: 300 },
            level: { type: "string", enum: ["info", "success", "warn", "error"] },
            data: { type: "object" },
          },
        },
      },
    },
    async (req, reply) => {
      const k = enter(req, reply, "events");
      if (!k) return reply;
      // From outside: marked as such, so nobody takes it for Nocturne's own words. The words that
      // describe the machine stay Nocturne's: a key for events must not set off what they set off.
      if (OWN_AREAS.has(req.body.type.split(".")[0]!)) return reply.code(400).send({ error: `"${req.body.type.split(".")[0]}" is Nocturne's own. Pick another first word, such as "home" or "deploy".` });
      return { id: bus.publish({ type: req.body.type, title: req.body.title, level: req.body.level, data: req.body.data, source: `key:${k.name}`.slice(0, 80) }).id };
    },
  );

  app.get<{ Querystring: { since?: string; type?: string } }>("/api/v1/events", async (req, reply) => {
    if (!enter(req, reply, "read")) return reply;
    const since = Number(req.query.since ?? 0) || 0;
    // Newest first, without the raw data: a phone wants the sentence.
    return bus
      .list({ type: String(req.query.type ?? "").slice(0, 80), limit: 50 })
      .filter((e) => e.id > since)
      .map(({ id, at, type, level, title }) => ({ id, at, type, level, title }));
  });

  /* ── The server ── */

  app.get("/api/v1/containers", async (req, reply) => {
    if (!enter(req, reply, "server")) return reply;
    try {
      return (await containers()).map(({ name, state, health, image }) => ({ name, state, health, image }));
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });
  app.post<{ Params: { name: string }; Body: { action: string } }>(
    "/api/v1/containers/:name",
    {
      schema: {
        params: { type: "object", properties: { name: { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$" } } },
        body: { type: "object", required: ["action"], additionalProperties: false, properties: { action: { type: "string", enum: ["start", "stop", "restart"] } } },
      },
    },
    async (req, reply) => {
      const k = enter(req, reply, "server");
      if (!k) return reply;
      audit(req.ip, `container.${req.body.action}`, `${req.params.name} (${k.name})`);
      try {
        const c = await act(req.params.name, req.body.action);
        return { ok: true, message: `${c.name} : ${c.state === "running" ? "en marche" : "arrêté"}`, state: c.state };
      } catch (e) {
        return reply.code(502).send({ ok: false, error: (e as Error).message });
      }
    },
  );

  /* ── Money ── */

  const accounts = async () => ((await inner<BudgetAccount[]>("/api/budget/accounts")) ?? []).filter((a) => !a.archived);
  app.get("/api/v1/budget", async (req, reply) => {
    if (!enter(req, reply, "budget")) return reply;
    const [summary, list] = await Promise.all([inner<BudgetSummary>("/api/budget/summary"), accounts()]);
    return { summary, accounts: list.map((a) => ({ name: a.name, kind: a.kind, cents: a.balance })) };
  });
  interface Spend {
    amount: string;
    label: string;
    account?: string;
    income?: boolean;
    note?: string;
  }
  /** Writes it down and says what is left; throws a sentence with its status when it cannot. */
  const spend = async (b: Spend) => {
    const refuse = (status: number, message: string) => Object.assign(new Error(message), { status });
    const cents = euroCents(b.amount);
    if (!cents) throw refuse(400, `Montant illisible : « ${b.amount} ».`);
    const list = await accounts();
    const want = b.account?.trim().toLowerCase();
    // No name given: the first current account, the one paid from.
    const account = want ? list.find((a) => a.name.toLowerCase() === want) : list[0];
    if (!account) throw refuse(409, want ? `Pas de compte « ${b.account} ». Comptes : ${list.map((a) => a.name).join(", ") || "aucun"}.` : "Crée d'abord un compte dans Argent.");
    const label = b.label.trim();
    const r = await innerPost("/api/budget/operations", {
      accountId: account.id,
      date: localDate(),
      cents: b.income ? Math.abs(cents) : -Math.abs(cents),
      label,
      ...(b.note ? { note: b.note } : {}),
    });
    if (r.status !== 201) throw refuse(502, r.json.error ?? "Dépense refusée.");
    const left = (await inner<BudgetSummary>("/api/budget/summary"))?.remaining;
    return { id: r.json.id as string, message: `${euros(Math.abs(cents))} noté, ${label}.${left === undefined ? "" : ` Reste ${euros(left)}.`}` };
  };
  app.post<{ Body: Spend }>(
    "/api/v1/expenses",
    {
      schema: {
        body: {
          type: "object",
          required: ["amount", "label"],
          additionalProperties: false,
          properties: {
            amount: { type: "string", minLength: 1, maxLength: 20 },
            label: { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" },
            account: { type: "string", maxLength: 80 },
            income: { type: "boolean" },
            note: { type: "string", maxLength: 500 },
          },
        },
      },
    },
    async (req, reply) => {
      if (!enter(req, reply, "budget")) return reply;
      try {
        return reply.code(201).send({ ok: true, ...(await spend(req.body)) });
      } catch (e) {
        return reply.code((e as { status?: number }).status ?? 502).send({ error: (e as Error).message });
      }
    },
  );

  /* ── Searching, sharing ── */

  app.get<{ Querystring: { q?: string } }>("/api/v1/search", async (req, reply) => {
    if (!enter(req, reply, "search")) return reply;
    return find(String(req.query.q ?? "").slice(0, 100));
  });

  /** Encrypted here, as the browser does it: the key goes back in the link and is not kept. */
  void app.register(async (own) => {
    // The stream parser of the file explorer would win over "*" here.
    if (own.hasContentTypeParser("application/octet-stream")) own.removeContentTypeParser("application/octet-stream");
    own.addContentTypeParser("*", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    own.post<{ Querystring: { name?: string; hours?: string; max?: string }; Body: { text?: string } | Buffer | undefined }>(
      "/api/v1/share",
      {
        bodyLimit: 50 * 1024 * 1024,
        // The key is checked before the file is read.
        onRequest: async (req, reply) => {
          if (!enter(req, reply, "share")) return reply;
        },
      },
      async (req, reply) => {
        const q = req.query;
        const hours = Number(q.hours ?? 24);
        const max = q.max ? Number(q.max) : null;
        if (!(hours > 0 && hours <= 24 * 30) || (max !== null && !(Number.isInteger(max) && max > 0 && max <= 1000))) return reply.code(400).send({ error: "hours: 1 to 720; max: 1 to 1000." });
        const file = Buffer.isBuffer(req.body) || typeof req.body === "string" ? Buffer.from(req.body) : null;
        const text = file ? null : (req.body as { text?: unknown } | undefined)?.text;
        if (!file?.length && !(typeof text === "string" && text.trim())) return reply.code(400).send({ error: 'Send a file, or { "text": "…" }.' });
        const name = (q.name ?? "").slice(0, 200) || (file ? "Fichier" : "Texte");
        const s = seal(file ?? Buffer.from(text as string), { name, type: file ? String(req.headers["content-type"] ?? "application/octet-stream").slice(0, 100) : "text/plain" });
        const made = await shares.add(Readable.from([s.body]), { kind: file ? "file" : "text", label: name, meta: s.meta, hours, max });
        const link = `${req.protocol}://${req.host}/s/${made.id}#${s.key}`;
        return reply.code(201).send({ ok: true, link, message: link, expiresAt: made.expiresAt });
      },
    );
  });

  /* ── Keyboard lights ── */

  app.get("/api/v1/lights", (req, reply) => {
    const k = enter(req, reply, "lights");
    if (k) line.listen(req, reply, k.id, () => !!db.prepare("SELECT 1 FROM api_keys WHERE id = ?").get(k.id));
  });

  /* ── The models trained here ── */

  const models = modelsDoor(hub);
  const answer = async (reply: FastifyReply, work: () => unknown) => {
    try {
      return await work();
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (!status) throw e;
      return reply.code(status).send({ error: (e as Error).message });
    }
  };
  const words = { type: "string", minLength: 1, maxLength: 20_000 };

  app.get("/api/v1/models", async (req, reply) => {
    if (!enter(req, reply, "models")) return reply;
    return models.list();
  });

  app.post<{ Params: { job: LabJobId }; Body: LabJobInput[LabJobId] }>(
    "/api/v1/models/jobs/:job",
    {
      schema: {
        params: { type: "object", properties: { job: { type: "string", enum: [...JOBS] } } },
        body: { type: "object", properties: { text: words, prompt: words, diff: words, label: words, title: words, type: words, cents: { type: "integer" } } },
      },
    },
    async (req, reply) => {
      if (!enter(req, reply, "models")) return reply;
      return { suggestion: await models.ask(req.params.job, req.body) };
    },
  );

  app.post<{ Params: { id: string }; Body: { verdict: "kept" | "corrected" | "dismissed"; final?: string } }>(
    "/api/v1/models/suggestions/:id",
    {
      schema: {
        body: { type: "object", required: ["verdict"], additionalProperties: false, properties: { verdict: { type: "string", enum: ["kept", "corrected", "dismissed"] }, final: words } },
      },
    },
    async (req, reply) => {
      if (!enter(req, reply, "models")) return reply;
      return models.judge(req.params.id, req.body.verdict, req.body.final) ? { ok: true } : reply.code(404).send({ error: "Unknown suggestion." });
    },
  );

  app.get<{ Params: { id: string } }>("/api/v1/models/small/:id", async (req, reply) => {
    if (!enter(req, reply, "models")) return reply;
    return answer(reply, () => models.read(req.params.id));
  });

  app.post<{ Params: { id: string }; Body: { text: string } }>(
    "/api/v1/models/small/:id",
    { schema: { body: { type: "object", required: ["text"], additionalProperties: false, properties: { text: words } } } },
    async (req, reply) => {
      if (!enter(req, reply, "models")) return reply;
      return answer(reply, () => models.read(req.params.id, req.body.text));
    },
  );

  app.get("/api/v1/openapi.json", async (req) => openapi(`${req.protocol}://${req.host}`));
  /** For the bot: a text by secret link, from the address the app was last set up from. */
  const shareText = async (text: string, hours: number) => {
    const s = seal(Buffer.from(text), { name: "Texte", type: "text/plain" });
    const made = await shares.add(Readable.from([s.body]), { kind: "text", label: text.slice(0, 40), meta: s.meta, hours, max: null });
    return `${getState<string>(db, "discord.home", "")}/s/${made.id}#${s.key}`;
  };
  return { summary, spend, quick, accounts, shareText };
}
