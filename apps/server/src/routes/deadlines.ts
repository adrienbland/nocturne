import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { DeadlineItem, DeadlineUrgency, RpgStat } from "@nocturne/shared";
import { updateRow } from "../db/update.js";
import { localDate } from "../lib/time.js";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { categorySchema, idParams, noteSchema, titleSchema } from "./schemas.js";

const DEADLINE_XP = 40;
const CATEGORY_STAT: Record<DeadlineItem["category"], RpgStat> = {
  academic: "arcana",
  project: "forge",
  renewal: "dominion",
  personal: "vitality",
};
const COLS = "id, title, category, due_at, url, linked_note, completed, unit_id";

interface DeadlineRow {
  id: string;
  title: string;
  category: DeadlineItem["category"];
  due_at: string;
  url: string | null;
  linked_note: string | null;
  unit_id: string | null;
  completed: number;
}

export function computeUrgency(dueAt: string, now: number = Date.now()): DeadlineUrgency {
  const days = (new Date(dueAt).getTime() - now) / 86_400_000;
  if (days < 0) return "overdue";
  if (days < 3) return "critical";
  if (days <= 7) return "warning";
  return "safe";
}

const mapDeadline = (r: DeadlineRow): DeadlineItem => ({
  id: r.id,
  title: r.title,
  category: r.category,
  dueAt: r.due_at,
  urgency: computeUrgency(r.due_at),
  url: r.url ?? undefined,
  linkedNote: r.linked_note ?? undefined,
  unitId: r.unit_id ?? undefined,
  completed: Boolean(r.completed),
});

/** `where` is a trusted SQL fragment; values go through `params`. */
export function queryDeadlines(db: Database.Database, where = "1 = 1", params: unknown[] = [], limit = -1): DeadlineItem[] {
  const rows = db
    .prepare(`SELECT ${COLS} FROM deadlines WHERE ${where} ORDER BY completed ASC, due_at ASC LIMIT ?`)
    .all(...params, limit);
  return (rows as DeadlineRow[]).map(mapDeadline);
}

/** Home-screen view: the 8 next open deadlines + those completed today. */
export function upcomingDeadlines(db: Database.Database): DeadlineItem[] {
  return [
    ...queryDeadlines(db, "completed = 0", [], 8),
    ...queryDeadlines(db, "completed = 1 AND completed_local_date = ?", [localDate()]),
  ];
}

const isoOrNull = (s: string) => {
  const ts = Date.parse(s);
  return Number.isNaN(ts) ? null : new Date(ts).toISOString();
};

export function registerDeadlineRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/deadlines", async () => queryDeadlines(db));

  app.post<{ Body: { title: string; category: DeadlineItem["category"]; dueAt: string; url?: string; linkedNote?: string; unitId?: string } }>(
    "/api/deadlines",
    {
      schema: {
        body: {
          type: "object",
          required: ["title", "category", "dueAt"],
          additionalProperties: false,
          properties: {
            title: titleSchema,
            category: categorySchema,
            dueAt: { type: "string", maxLength: 40 },
            url: { type: "string", maxLength: 2000, pattern: "^https?://" },
            linkedNote: noteSchema,
            unitId: { type: "string", pattern: "^([a-z0-9-]{1,40})?$" },
          },
        },
      },
    },
    async (req, reply) => {
      const { title, category, dueAt, url, linkedNote, unitId } = req.body;
      const iso = isoOrNull(dueAt);
      if (!iso) return reply.code(400).send({ error: "dueAt must be an ISO date." });

      const id = randomUUID();
      db.prepare(
        `INSERT INTO deadlines (id, title, category, due_at, url, linked_note, unit_id) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, title.trim(), category, iso, url ?? null, linkedNote ?? null, unitId || null);

      return reply.code(201).send(queryDeadlines(db, "id = ?", [id])[0]);
    }
  );

  app.patch<{
    Params: { id: string };
    Body: { title?: string; category?: DeadlineItem["category"]; dueAt?: string; url?: string; linkedNote?: string; unitId?: string };
  }>(
    "/api/deadlines/:id",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          minProperties: 1,
          additionalProperties: false,
          properties: {
            title: titleSchema,
            category: categorySchema,
            dueAt: { type: "string", maxLength: 40 },
            // Empty string clears the url / note.
            url: { type: "string", maxLength: 2000, pattern: "^(https?://|$)" },
            linkedNote: noteSchema,
            unitId: { type: "string", pattern: "^([a-z0-9-]{1,40})?$" },
          },
        },
      },
    },
    async (req, reply) => {
      const { title, category, dueAt, url, linkedNote, unitId } = req.body;
      const iso = dueAt === undefined ? undefined : isoOrNull(dueAt);
      if (iso === null) return reply.code(400).send({ error: "dueAt must be an ISO date." });
      const changes = updateRow(db, "deadlines", req.params.id, {
        title: title?.trim(),
        category,
        due_at: iso,
        url: url === undefined ? undefined : url || null,
        linked_note: linkedNote === undefined ? undefined : linkedNote || null,
        unit_id: unitId === undefined ? undefined : unitId || null,
      });
      if (changes === null) return reply.code(400).send({ error: "Nothing to update." });
      if (changes === 0) return reply.code(404).send({ error: "Deadline not found." });
      return queryDeadlines(db, "id = ?", [req.params.id])[0];
    }
  );

  app.post<{ Params: { id: string } }>("/api/deadlines/:id/toggle", { schema: { params: idParams } }, async (req, reply) => {
    const { id } = req.params;
    const row = db.prepare("SELECT title, category, completed FROM deadlines WHERE id = ?").get(id) as
      | { title: string; category: DeadlineItem["category"]; completed: number }
      | undefined;
    if (!row) return reply.code(404).send({ error: "Deadline not found." });

    const completed = !row.completed;
    const ref = `deadline:${id}`;
    const rpg = db.transaction(() => {
      db.prepare("UPDATE deadlines SET completed = ?, completed_local_date = ? WHERE id = ?").run(
        completed ? 1 : 0,
        completed ? localDate() : null,
        id
      );
      return completed
        ? awardXp(db, { stat: CATEGORY_STAT[row.category], deltaXp: DEADLINE_XP, source: "deadline", label: row.title, ref })
        : revokeXp(db, ref);
    })();
    return { id, completed, rpg };
  });

  app.delete<{ Params: { id: string } }>("/api/deadlines/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM deadlines WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Deadline not found." });
    return { deleted: true, id: req.params.id };
  });
}
