import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { awardXp, getRpgProfile, isValidStat } from "../services/rpg.service.js";

export function registerRpgRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/rpg", async () => getRpgProfile(db));

  app.get("/api/rpg/events", async (req) => {
    const limit = Math.min(100, Math.max(1, Number((req.query as { limit?: string }).limit ?? 25)));
    return db
      .prepare("SELECT id, stat, delta_xp, source, label, created_at FROM rpg_events ORDER BY created_at DESC LIMIT ?")
      .all(limit);
  });

  app.post("/api/rpg/award", async (req, reply) => {
    const body = (req.body ?? {}) as { stat?: string; deltaXp?: number; source?: string; label?: string };
    if (!body.stat || !isValidStat(body.stat) || typeof body.deltaXp !== "number" || !body.label) {
      return reply.code(400).send({ error: "Invalid stat, deltaXp, or label." });
    }
    return awardXp(db, {
      stat: body.stat,
      deltaXp: Math.trunc(body.deltaXp),
      source: body.source ?? "manual",
      label: body.label.trim(),
    });
  });
}
