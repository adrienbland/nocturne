import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { RpgChronicle, RpgEvent, RpgStat } from "@nocturne/shared";
import { awardXp, getRpgProfile } from "../services/rpg.service.js";
import { countStreak, localDateMinus } from "../lib/time.js";
import { statSchema, titleSchema } from "./schemas.js";

export function registerRpgRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/rpg", async () => getRpgProfile(db));

  /** The days of the essence, what it came from, and its records. Days without any are left out. */
  app.get<{ Querystring: { days?: number } }>(
    "/api/rpg/chronicle",
    { schema: { querystring: { type: "object", additionalProperties: false, properties: { days: { type: "integer", minimum: 7, maximum: 800, default: 400 } } } } },
    async (req): Promise<RpgChronicle> => {
      const DAY = "COALESCE(local_date, date(created_at, 'localtime'))";
      const by = db
        .prepare(`SELECT ${DAY} date, stat, SUM(delta_xp) n FROM rpg_events WHERE ${DAY} >= ? GROUP BY 1, 2 ORDER BY 1`)
        .all(localDateMinus((req.query.days ?? 400) - 1)) as { date: string; stat: RpgStat; n: number }[];
      const days = new Map<string, RpgChronicle["days"][number]>();
      for (const r of by) {
        const d = days.get(r.date) ?? { date: r.date, stats: {} };
        d.stats[r.stat] = r.n;
        days.set(r.date, d);
      }
      const best = db.prepare(`SELECT ${DAY} date, SUM(delta_xp) total FROM rpg_events GROUP BY 1 HAVING total > 0 ORDER BY total DESC, date DESC LIMIT 1`).get() as { date: string; total: number } | undefined;
      const kept = (db.prepare(`SELECT DISTINCT ${DAY} d FROM rpg_events WHERE delta_xp > 0 ORDER BY 1`).all() as { d: string }[]).map((r) => r.d);
      let longest = 0;
      for (let i = 0, run = 0; i < kept.length; i++) {
        run = i && Math.round((Date.parse(kept[i]!) - Date.parse(kept[i - 1]!)) / 86_400_000) === 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
      }
      const sources = db
        .prepare(
          `SELECT stat, source, label, COUNT(*) n, SUM(delta_xp) total FROM rpg_events WHERE ${DAY} >= ? GROUP BY stat, source, CASE WHEN source = 'focus' THEN '' ELSE label END
           HAVING total > 0 ORDER BY total DESC LIMIT 60`,
        )
        .all(localDateMinus(89)) as RpgChronicle["sources"];
      return { days: [...days.values()], best: best ?? null, longest, streak: countStreak(new Set(kept)), since: kept[0] ?? null, sources };
    },
  );

  app.get<{ Querystring: { limit?: number; date?: string } }>(
    "/api/rpg/events",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 200, default: 25 },
            // One day of it, whole.
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
          },
        },
      },
    },
    async (req): Promise<RpgEvent[]> => {
      const rows = db
        .prepare(
          `SELECT id, stat, delta_xp, source, label, COALESCE(local_date, date(created_at, 'localtime')) AS local_date, created_at
           FROM rpg_events WHERE ? IS NULL OR COALESCE(local_date, date(created_at, 'localtime')) = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`
        )
        .all(req.query.date ?? null, req.query.date ?? null, req.query.date ? 200 : (req.query.limit ?? 25)) as Array<{
        id: string;
        stat: RpgStat;
        delta_xp: number;
        source: string;
        label: string;
        local_date: string;
        created_at: string;
      }>;
      return rows.map((r) => ({
        id: r.id,
        stat: r.stat,
        deltaXp: r.delta_xp,
        source: r.source,
        label: r.label,
        localDate: r.local_date,
        createdAt: r.created_at,
      }));
    }
  );

  /** Manual award (e.g. sport session logged by hand). Bounded to keep the game honest. */
  app.post<{ Body: { stat: RpgStat; deltaXp: number; label: string; source?: string } }>(
    "/api/rpg/award",
    {
      schema: {
        body: {
          type: "object",
          required: ["stat", "deltaXp", "label"],
          additionalProperties: false,
          properties: {
            stat: statSchema,
            deltaXp: { type: "integer", minimum: -500, maximum: 500 },
            label: titleSchema,
            source: { type: "string", maxLength: 50 },
          },
        },
      },
    },
    async (req) => {
      const { stat, deltaXp, label, source = "manual" } = req.body;
      return awardXp(db, { stat, deltaXp, source, label: label.trim() });
    }
  );
}
