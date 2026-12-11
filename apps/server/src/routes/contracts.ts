import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { awardXp, isValidStat } from "../services/rpg.service.js";

export function registerContractRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/contracts", async () => {
    const rows = db
      .prepare(
        `SELECT id, priority, title, stat, completed, linked_note, created_at, completed_at
         FROM daily_contracts ORDER BY priority ASC, created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      priority: r.priority,
      title: r.title,
      stat: r.stat,
      completed: Boolean(r.completed),
      linkedNote: r.linked_note ?? undefined,
      createdAt: r.created_at,
      completedAt: r.completed_at ?? undefined,
    }));
  });

  app.post("/api/contracts", async (req, reply) => {
    const body = (req.body ?? {}) as {
      priority?: number;
      title?: string;
      stat?: string;
      linkedNote?: string;
    };
    const priority = Number(body.priority ?? 3);
    const stat = body.stat ?? "arcana";
    if (!body.title?.trim() || priority < 1 || priority > 5 || !isValidStat(stat)) {
      return reply.code(400).send({ error: "Valid title, priority (1-5), and stat required." });
    }

    const id = randomUUID();
    db.prepare(
      `INSERT INTO daily_contracts (id, priority, title, stat, linked_note)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, priority, body.title.trim(), stat, body.linkedNote ?? null);

    return reply.code(201).send({ id, priority, title: body.title.trim(), stat, completed: false });
  });

  app.post("/api/contracts/:id/toggle", async (req, reply) => {
    const { id } = req.params as { id: string };
    const row = db
      .prepare("SELECT id, title, stat, completed FROM daily_contracts WHERE id = ?")
      .get(id) as { id: string; title: string; stat: string; completed: number } | undefined;

    if (!row) return reply.code(404).send({ error: "Contract not found." });

    const nextCompleted = row.completed ? 0 : 1;
    db.prepare(
      `UPDATE daily_contracts
       SET completed = ?, completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END
       WHERE id = ?`
    ).run(nextCompleted, nextCompleted, id);

    let rpg = null;
    if (nextCompleted === 1 && isValidStat(row.stat)) {
      rpg = awardXp(db, {
        stat: row.stat,
        deltaXp: 25,
        source: "contract",
        label: `Completed contract: ${row.title}`,
      });
    }

    return { id, completed: Boolean(nextCompleted), rpg };
  });

  app.delete("/api/contracts/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const res = db.prepare("DELETE FROM daily_contracts WHERE id = ?").run(id);
    if (res.changes === 0) return reply.code(404).send({ error: "Contract not found." });
    return { deleted: true, id };
  });
}
