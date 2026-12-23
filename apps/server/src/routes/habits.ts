import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { HabitItem, RpgStat } from "@nocturne/shared";
import { updateRow } from "../db/update.js";
import { countStreak, localDate, localDateMinus } from "../lib/time.js";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { idParams, statSchema, titleSchema } from "./schemas.js";

const HABIT_XP = 15;

/** SQLite writes its instants in UTC, without saying so. */
const dayOf = (at: string) => localDate(new Date(/[zZ]$/.test(at) ? at : `${at.replace(" ", "T")}Z`));

/** Active habits with their last-7-days log and current streak. */
export function listHabits(db: Database.Database): HabitItem[] {
  const habits = db
    .prepare("SELECT id, name, stat, created_at FROM habits WHERE active = 1 ORDER BY created_at ASC")
    .all() as Array<{ id: string; name: string; stat: RpgStat; created_at: string }>;
  const logs = db
    .prepare("SELECT l.habit_id, l.log_date FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.active = 1 ORDER BY l.log_date ASC")
    .all() as Array<{ habit_id: string; log_date: string }>;
  const weekStart = localDateMinus(6);
  return habits.map(({ created_at, ...h }) => {
    const dates = logs.filter((l) => l.habit_id === h.id).map((l) => l.log_date);
    return { ...h, completedDates: dates.filter((d) => d >= weekStart), streak: countStreak(new Set(dates)), createdOn: dayOf(created_at) };
  });
}

export function registerHabitRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/habits", async () => listHabits(db));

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
      return reply.code(201).send({ id, name: name.trim(), stat, completedDates: [], streak: 0, createdOn: localDate() });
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
        const rpg = awardXp(db, { stat: habit.stat, deltaXp: HABIT_XP, source: "habit", label: habit.name, ref });
        return { id, date: logDate, completed: true, rpg };
      })();
    }
  );

  app.patch<{ Params: { id: string }; Body: { name?: string; stat?: RpgStat } }>(
    "/api/habits/:id",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          minProperties: 1,
          additionalProperties: false,
          properties: { name: titleSchema, stat: statSchema },
        },
      },
    },
    async (req, reply) => {
      const changes = updateRow(db, "habits", req.params.id, { name: req.body.name?.trim(), stat: req.body.stat });
      if (changes === null) return reply.code(400).send({ error: "Nothing to update." });
      if (changes === 0) return reply.code(404).send({ error: "Habit not found." });
      return listHabits(db).find((h) => h.id === req.params.id) ?? reply.code(404).send({ error: "Habit is archived." });
    }
  );

  /** Archives the habit (its logs and XP history are kept). */
  app.delete<{ Params: { id: string } }>("/api/habits/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("UPDATE habits SET active = 0 WHERE id = ? AND active = 1").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Habit not found." });
    return { archived: true, id: req.params.id };
  });
}
