import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { DaysLog, TodaySummary } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";
import { getRpgProfile } from "../services/rpg.service.js";
import { listBosses } from "./bosses.js";
import { listContracts } from "./contracts.js";
import { dayBlocks } from "./day.js";
import { upcomingDeadlines } from "./deadlines.js";
import { activeFocus, focusToday } from "./focus.js";
import { listHabits } from "./habits.js";

export function registerTodayRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/today", async (): Promise<TodaySummary> => {
    const date = localDate();
    const { minutesToday, sessionsToday } = focusToday(db);
    return {
      date,
      profile: getRpgProfile(db),
      contracts: listContracts(db),
      deadlines: upcomingDeadlines(db),
      bosses: listBosses(db, true),
      habits: listHabits(db),
      dayBlocks: dayBlocks(db, date),
      focus: { active: activeFocus(db), minutesToday, sessionsToday },
    };
  });

  /** The days before, to see what was kept over months. */
  app.get<{ Querystring: { days?: number } }>(
    "/api/today/days",
    { schema: { querystring: { type: "object", additionalProperties: false, properties: { days: { type: "integer", minimum: 7, maximum: 400, default: 182 } } } } },
    async (req): Promise<DaysLog> => {
      const from = localDateMinus((req.query.days ?? 182) - 1);
      const count = (sql: string) => Object.fromEntries((db.prepare(sql).all(from) as { day: string; n: number }[]).map((r) => [r.day, r.n]));
      const habits: Record<string, string[]> = {};
      for (const l of db
        .prepare("SELECT l.habit_id AS id, l.log_date AS day FROM habit_logs l JOIN habits h ON h.id = l.habit_id WHERE h.active = 1 AND l.log_date >= ? ORDER BY l.log_date")
        .all(from) as { id: string; day: string }[])
        (habits[l.id] ??= []).push(l.day);
      return {
        from,
        contracts: count("SELECT completed_local_date AS day, COUNT(*) AS n FROM daily_contracts WHERE completed = 1 AND completed_local_date >= ? GROUP BY day"),
        habits,
        focus: count("SELECT local_date AS day, SUM(minutes) AS n FROM focus_sessions WHERE status = 'completed' AND local_date >= ? GROUP BY day"),
      };
    }
  );
}
