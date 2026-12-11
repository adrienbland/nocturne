import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { DeadlineItem, DeadlineUrgency } from "@nocturne/shared";
import { idParams, noteSchema, titleSchema } from "./schemas.js";

export function computeUrgency(dueAt: string, now: number = Date.now()): DeadlineUrgency {
  const days = (new Date(dueAt).getTime() - now) / 86_400_000;
  if (days < 0) return "overdue";
  if (days < 3) return "critical";
  if (days <= 7) return "warning";
  return "safe";
}

export function registerDeadlineRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/deadlines", async () => {
    const rows = db
      .prepare(
        `SELECT id, title, category, due_at, url, linked_note, completed
         FROM deadlines ORDER BY completed ASC, due_at ASC`
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      dueAt: r.due_at,
      urgency: computeUrgency(String(r.due_at)),
      url: r.url ?? undefined,
      linkedNote: r.linked_note ?? undefined,
      completed: Boolean(r.completed),
    }));
  });

  app.post<{ Body: { title: string; category: DeadlineItem["category"]; dueAt: string; url?: string; linkedNote?: string } }>(
    "/api/deadlines",
    {
      schema: {
        body: {
          type: "object",
          required: ["title", "category", "dueAt"],
          additionalProperties: false,
          properties: {
            title: titleSchema,
            category: { type: "string", enum: ["academic", "project", "renewal", "personal"] },
            dueAt: { type: "string", maxLength: 40 },
            url: { type: "string", maxLength: 2000, pattern: "^https?://" },
            linkedNote: noteSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const { title, category, dueAt, url, linkedNote } = req.body;
      const ts = Date.parse(dueAt);
      if (Number.isNaN(ts)) return reply.code(400).send({ error: "dueAt must be an ISO date." });
      const iso = new Date(ts).toISOString();

      const id = randomUUID();
      db.prepare(
        `INSERT INTO deadlines (id, title, category, due_at, url, linked_note) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, title.trim(), category, iso, url ?? null, linkedNote ?? null);

      return reply.code(201).send({ id, title: title.trim(), category, dueAt: iso, urgency: computeUrgency(iso), url, linkedNote, completed: false });
    }
  );

  app.post<{ Params: { id: string } }>("/api/deadlines/:id/toggle", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("UPDATE deadlines SET completed = 1 - completed WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Deadline not found." });
    const row = db.prepare("SELECT completed FROM deadlines WHERE id = ?").get(req.params.id) as { completed: number };
    return { id: req.params.id, completed: Boolean(row.completed) };
  });

  app.delete<{ Params: { id: string } }>("/api/deadlines/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM deadlines WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Deadline not found." });
    return { deleted: true, id: req.params.id };
  });
}
