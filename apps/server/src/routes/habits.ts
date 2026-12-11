import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { RpgStat } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { idParams, statSchema, titleSchema } from "./schemas.js";

const HABIT_XP = 15;

export function registerHabitRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/habits", async () => {
    const habits = db
      .prepare("SELECT id, name, stat FROM habits WHERE active = 1 ORDER BY created_at ASC")
      .all() as Array<{ id: string; name: string; stat: string }>;
    const logs = db
      .prepare("SELECT habit_id, log_date FROM habit_logs WHERE log_date >= ?")
      .all(localDateMinus(6)) as Array<{ habit_id: string; log_date: string }>;

    return habits.map((h) => ({
      ...h,
      completedDates: logs.filter((l) => l.habit_id === h.id).map((l) => l.log_date),
    }));
  });

  app.post<{ Body: { name: string; stat?: RpgStat } }>(
    "/api/habits",
    {
      schema: {
        body: {
          type: "object",
          required: ["name"],
          additionalProperties: false,
          properties: { name: titleSchema, stat: { ...statSchema, default: "vitality" } },
        },
      },
    },
    async (req, reply) => {
      const { name, stat = "vitality" } = req.body;
      const id = randomUUID();
      db.prepare("INSERT INTO habits (id, name, stat) VALUES (?, ?, ?)").run(id, name.trim(), stat);
      return reply.code(201).send({ id, name: name.trim(), stat, completedDates: [] });
    }
  );

  app.post<{ Params: { id: string }; Body: { date?: string } | undefined }>(
    "/api/habits/:id/log",
    {
      schema: {
        params: idParams,
        body: {
          type: ["object", "null"],
          additionalProperties: false,
          properties: { date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } },
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const logDate = req.body?.date ?? localDate();
      if (logDate > localDate()) return reply.code(400).send({ error: "Cannot log a habit in the future." });

      const habit = db.prepare("SELECT id, name, stat FROM habits WHERE id = ?").get(id) as
        | { id: string; name: string; stat: RpgStat }
        | undefined;
      if (!habit) return reply.code(404).send({ error: "Habit not found." });

      const ref = `habit:${id}:${logDate}`;
      return db.transaction(() => {
        const removed = db.prepare("DELETE FROM habit_logs WHERE habit_id = ? AND log_date = ?").run(id, logDate);
        if (removed.changes > 0) {
          return { id, date: logDate, completed: false, rpg: revokeXp(db, ref) };
        }
        db.prepare("INSERT INTO habit_logs (habit_id, log_date) VALUES (?, ?)").run(id, logDate);
        const rpg = awardXp(db, { stat: habit.stat, deltaXp: HABIT_XP, source: "habit", label: `Habit: ${habit.name}`, ref });
        return { id, date: logDate, completed: true, rpg };
      })();
    }
  );
}
