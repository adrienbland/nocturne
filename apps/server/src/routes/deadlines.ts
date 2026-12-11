import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { DeadlineUrgency } from "@nocturne/shared";

function computeUrgency(dueAt: string): DeadlineUrgency {
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const days = diffMs / (1000 * 60 * 60 * 24);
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

  app.post("/api/deadlines", async (req, reply) => {
    const body = (req.body ?? {}) as {
      title?: string;
      category?: string;
      dueAt?: string;
      url?: string;
      linkedNote?: string;
    };
    const validCategories = ["academic", "project", "renewal", "personal"];
    if (!body.title?.trim() || !body.dueAt || !validCategories.includes(body.category ?? "")) {
      return reply.code(400).send({ error: "Valid title, category, and ISO dueAt required." });
    }

    const id = randomUUID();
    db.prepare(
      `INSERT INTO deadlines (id, title, category, due_at, url, linked_note)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, body.title.trim(), body.category, body.dueAt, body.url ?? null, body.linkedNote ?? null);

    return reply.code(201).send({
      id,
      title: body.title.trim(),
      category: body.category,
      dueAt: body.dueAt,
      urgency: computeUrgency(body.dueAt),
      completed: false,
    });
  });

  app.delete("/api/deadlines/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const res = db.prepare("DELETE FROM deadlines WHERE id = ?").run(id);
    if (res.changes === 0) return reply.code(404).send({ error: "Deadline not found." });
    return { deleted: true, id };
  });
}
