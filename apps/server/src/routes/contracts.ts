import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { RpgStat } from "@nocturne/shared";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { idParams, noteSchema, statSchema, titleSchema } from "./schemas.js";

const CONTRACT_XP = 25;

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

  app.post<{ Body: { title: string; priority?: number; stat?: RpgStat; linkedNote?: string } }>(
    "/api/contracts",
    {
      schema: {
        body: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: {
            title: titleSchema,
            priority: { type: "integer", minimum: 1, maximum: 5, default: 3 },
            stat: { ...statSchema, default: "arcana" },
            linkedNote: noteSchema,
          },
        },
      },
    },
    async (req, reply) => {
      const { title, priority = 3, stat = "arcana", linkedNote } = req.body;
      const id = randomUUID();
      db.prepare(
        `INSERT INTO daily_contracts (id, priority, title, stat, linked_note) VALUES (?, ?, ?, ?, ?)`
      ).run(id, priority, title.trim(), stat, linkedNote ?? null);
      return reply.code(201).send({ id, priority, title: title.trim(), stat, completed: false });
    }
  );

  app.post<{ Params: { id: string } }>("/api/contracts/:id/toggle", { schema: { params: idParams } }, async (req, reply) => {
    const { id } = req.params;
    const row = db.prepare("SELECT id, title, stat, completed FROM daily_contracts WHERE id = ?").get(id) as
      | { id: string; title: string; stat: RpgStat; completed: number }
      | undefined;
    if (!row) return reply.code(404).send({ error: "Contract not found." });

    const nextCompleted = row.completed ? 0 : 1;
    const ref = `contract:${id}`;
    const rpg = db.transaction(() => {
      db.prepare(
        `UPDATE daily_contracts
         SET completed = ?, completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END
         WHERE id = ?`
      ).run(nextCompleted, nextCompleted, id);
      return nextCompleted
        ? awardXp(db, { stat: row.stat, deltaXp: CONTRACT_XP, source: "contract", label: `Completed contract: ${row.title}`, ref })
        : revokeXp(db, ref);
    })();

    return { id, completed: Boolean(nextCompleted), rpg };
  });

  app.delete<{ Params: { id: string } }>("/api/contracts/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM daily_contracts WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Contract not found." });
    return { deleted: true, id: req.params.id };
  });
}
