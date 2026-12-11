import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { TodaySummary } from "@nocturne/shared";
import { localDate } from "../lib/time.js";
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
}
