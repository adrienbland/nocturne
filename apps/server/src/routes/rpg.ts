import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { RpgEvent, RpgStat } from "@nocturne/shared";
import { awardXp, getRpgProfile } from "../services/rpg.service.js";
import { statSchema, titleSchema } from "./schemas.js";

export function registerRpgRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/rpg", async () => getRpgProfile(db));

  app.get<{ Querystring: { limit?: number } }>(
    "/api/rpg/events",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { limit: { type: "integer", minimum: 1, maximum: 100, default: 25 } },
        },
      },
    },
    async (req): Promise<RpgEvent[]> => {
      const rows = db
        .prepare(
          `SELECT id, stat, delta_xp, source, label, COALESCE(local_date, date(created_at, 'localtime')) AS local_date, created_at
           FROM rpg_events ORDER BY created_at DESC, rowid DESC LIMIT ?`
        )
        .all(req.query.limit ?? 25) as Array<{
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
