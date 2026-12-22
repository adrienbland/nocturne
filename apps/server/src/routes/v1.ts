import type { FastifyReply, FastifyRequest } from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import { localDate } from "../lib/time.js";
import type { Automations } from "../services/automations.js";
import { EVENT_TYPE_RE, type EventLevel } from "../services/events.js";
import { studyStats } from "../services/study.js";
import { sha256 } from "./auth.js";
import type { Hub } from "./module.js";

/**
 * /api/v1: the door for the phone and for other programs. One key each, with only the rights it
 * needs; a key is shown once, kept hashed, and can be removed alone.
 *   read      GET  /api/v1/summary, /api/v1/actions
 *   actions   POST /api/v1/actions/<id>      a quick action prepared in Automations
 *   capture   POST /api/v1/capture           { text, title? }
 *   events    POST /api/v1/events            { type, title, level?, data? }
 */

export const SCOPES = ["read", "actions", "capture", "events"] as const;
export type Scope = (typeof SCOPES)[number];
interface KeyRow {
  id: string;
  name: string;
  scopes_json: string;
  created_at: string;
  last_used_at: string | null;
  last_ip: string | null;
}
const shape = (k: KeyRow) => ({ id: k.id, name: k.name, scopes: JSON.parse(k.scopes_json) as Scope[], createdAt: k.created_at, lastUsedAt: k.last_used_at, lastIp: k.last_ip });

interface Tools {
  rules: Automations;
  doCapture(text: string, source: string, title?: string): Promise<{ path: string; title: string }>;
  inner<T>(url: string): Promise<T | null>;
}

export function registerV1(hub: Hub, { rules, doCapture, inner }: Tools) {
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
    return { deleted: db.prepare("DELETE FROM api_keys WHERE id = ?").run(req.params.id).changes > 0 };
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

  app.get("/api/v1/summary", async (req, reply) => {
    if (!enter(req, reply, "read")) return reply;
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
    const [budget, server] = await Promise.all([inner("/api/budget/summary"), inner("/api/server/summary")]);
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
  });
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
      // From outside: marked as such, so nobody takes it for Nocturne's own words.
      return { id: bus.publish({ type: req.body.type, title: req.body.title, level: req.body.level, data: req.body.data, source: `key:${k.name}`.slice(0, 80) }).id };
    },
  );
}
