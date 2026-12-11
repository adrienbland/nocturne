import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { awardXp, isValidStat } from "../services/rpg.service.js";

export function registerHabitRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/habits", async () => {
    const habits = db
      .prepare("SELECT id, name, stat, active FROM habits WHERE active = 1 ORDER BY created_at ASC")
      .all() as Array<{ id: string; name: string; stat: string; active: number }>;

    const logs = db
      .prepare("SELECT habit_id, log_date FROM habit_logs WHERE log_date >= date('now', '-6 days')")
      .all() as Array<{ habit_id: string; log_date: string }>;

    return habits.map((h) => ({
      id: h.id,
      name: h.name,
      stat: h.stat,
      completedDates: logs.filter((l) => l.habit_id === h.id).map((l) => l.log_date),
    }));
  });

  app.post("/api/habits", async (req, reply) => {
    const body = (req.body ?? {}) as { name?: string; stat?: string };
    const stat = body.stat ?? "vitality";
    if (!body.name?.trim() || !isValidStat(stat)) {
      return reply.code(400).send({ error: "Valid name and stat required." });
    }
    const id = randomUUID();
    db.prepare("INSERT INTO habits (id, name, stat) VALUES (?, ?, ?)").run(id, body.name.trim(), stat);
    return reply.code(201).send({ id, name: body.name.trim(), stat, completedDates: [] });
  });

  app.post("/api/habits/:id/log", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { date?: string };
    const logDate = body.date ?? new Date().toISOString().slice(0, 10);

    const habit = db.prepare("SELECT id, name, stat FROM habits WHERE id = ?").get(id) as
      | { id: string; name: string; stat: string }
      | undefined;
    if (!habit) return reply.code(404).send({ error: "Habit not found." });

    const existing = db
      .prepare("SELECT 1 FROM habit_logs WHERE habit_id = ? AND log_date = ?")
      .get(id, logDate);

    if (existing) {
      db.prepare("DELETE FROM habit_logs WHERE habit_id = ? AND log_date = ?").run(id, logDate);
      return { id, date: logDate, completed: false };
    }

    db.prepare("INSERT INTO habit_logs (habit_id, log_date) VALUES (?, ?)").run(id, logDate);
    const rpg = isValidStat(habit.stat)
      ? awardXp(db, { stat: habit.stat, deltaXp: 15, source: "habit", label: `Habit: ${habit.name}` })
      : null;

    return { id, date: logDate, completed: true, rpg };
  });
}
