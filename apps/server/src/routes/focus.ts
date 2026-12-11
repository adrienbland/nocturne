import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { FocusSession, RpgStat } from "@nocturne/shared";
import { localDate } from "../lib/time.js";
import { awardXp } from "../services/rpg.service.js";
import { idParams, statSchema } from "./schemas.js";

/** A session may be completed up to 15 s before its end (client/server clock drift). */
const EARLY_GRACE_MS = 15_000;
/** A running session forgotten for more than 12 h past its end is abandoned. */
const STALE_MS = 12 * 3_600_000;
const COLS = "id, minutes, stat, contract_id, started_at, ends_at, status";

interface FocusRow {
  id: string;
  minutes: number;
  stat: RpgStat;
  contract_id: string | null;
  started_at: string;
  ends_at: string;
  status: FocusSession["status"];
}

const mapSession = (r: FocusRow): FocusSession => ({
  id: r.id,
  minutes: r.minutes,
  stat: r.stat,
  contractId: r.contract_id ?? undefined,
  startedAt: r.started_at,
  endsAt: r.ends_at,
  status: r.status,
});

const getSession = (db: Database.Database, id: string) => {
  const row = db.prepare(`SELECT ${COLS} FROM focus_sessions WHERE id = ?`).get(id) as FocusRow | undefined;
  return row && mapSession(row);
};

/** The running session, after abandoning stale ones. */
export function activeFocus(db: Database.Database, now = Date.now()): FocusSession | null {
  db.prepare("UPDATE focus_sessions SET status = 'cancelled' WHERE status = 'running' AND ends_at < ?").run(
    new Date(now - STALE_MS).toISOString()
  );
  const row = db.prepare(`SELECT ${COLS} FROM focus_sessions WHERE status = 'running' LIMIT 1`).get() as FocusRow | undefined;
  return row ? mapSession(row) : null;
}

/** Completed sessions of the local day. */
export function focusToday(db: Database.Database) {
  const sessions = (
    db
      .prepare(`SELECT ${COLS} FROM focus_sessions WHERE status = 'completed' AND local_date = ? ORDER BY started_at ASC`)
      .all(localDate()) as FocusRow[]
  ).map(mapSession);
  return { minutesToday: sessions.reduce((sum, s) => sum + s.minutes, 0), sessionsToday: sessions.length, sessions };
}

export function registerFocusRoutes(app: FastifyInstance, db: Database.Database) {
  app.post<{ Body: { minutes: number; contractId?: string; stat?: RpgStat } }>(
    "/api/focus/start",
    {
      schema: {
        body: {
          type: "object",
          required: ["minutes"],
          additionalProperties: false,
          properties: {
            minutes: { type: "integer", minimum: 5, maximum: 90 },
            contractId: { type: "string", minLength: 1, maxLength: 64 },
            stat: statSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const { minutes, contractId } = req.body;
      let stat = req.body.stat;
      if (contractId) {
        const c = db.prepare("SELECT stat FROM daily_contracts WHERE id = ?").get(contractId) as { stat: RpgStat } | undefined;
        if (!c) return reply.code(404).send({ error: "Contract not found." });
        stat = c.stat;
      }
      if (!stat) return reply.code(400).send({ error: "stat is required without a contractId." });

      const result = db.transaction(() => {
        const running = activeFocus(db);
        if (running) return { running };
        const id = randomUUID();
        const now = Date.now();
        db.prepare(
          `INSERT INTO focus_sessions (id, minutes, stat, contract_id, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)`
        ).run(id, minutes, stat, contractId ?? null, new Date(now).toISOString(), new Date(now + minutes * 60_000).toISOString());
        return { created: getSession(db, id) };
      })();
      if (result.running) return reply.code(409).send({ error: "A focus session is already running.", session: result.running });
      return reply.code(201).send(result.created);
    }
  );

  app.get("/api/focus/active", async () => activeFocus(db));

  app.get("/api/focus/today", async () => focusToday(db));

  app.post<{ Params: { id: string } }>("/api/focus/:id/complete", { schema: { params: idParams } }, async (req, reply) => {
    const { id } = req.params;
    const s = getSession(db, id);
    if (!s) return reply.code(404).send({ error: "Focus session not found." });
    if (s.status !== "running") return reply.code(409).send({ error: `Session is ${s.status}.`, session: s });
    if (Date.now() < Date.parse(s.endsAt) - EARLY_GRACE_MS) {
      return reply.code(409).send({ error: "The hourglass is not empty yet.", session: s });
    }

    const contract = s.contractId
      ? (db.prepare("SELECT title FROM daily_contracts WHERE id = ?").get(s.contractId) as { title: string } | undefined)
      : undefined;
    const rpg = db.transaction(() => {
      db.prepare("UPDATE focus_sessions SET status = 'completed', local_date = ? WHERE id = ?").run(localDate(), id);
      const label = contract?.title ?? "";
      return awardXp(db, { stat: s.stat, deltaXp: s.minutes, source: "focus", label, ref: `focus:${id}` });
    })();
    return { session: getSession(db, id), rpg };
  });

  app.post<{ Params: { id: string } }>("/api/focus/:id/cancel", { schema: { params: idParams } }, async (req, reply) => {
    const s = getSession(db, req.params.id);
    if (!s) return reply.code(404).send({ error: "Focus session not found." });
    if (s.status !== "running") return reply.code(409).send({ error: `Session is ${s.status}.`, session: s });
    db.prepare("UPDATE focus_sessions SET status = 'cancelled' WHERE id = ?").run(s.id);
    return { ...s, status: "cancelled" };
  });
}
