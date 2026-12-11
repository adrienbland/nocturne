import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { RpgStat } from "@nocturne/shared";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { statSchema, titleSchema } from "./schemas.js";

const HIT_XP = 30;
const DEFEAT_BONUS_XP = 150;

interface BossSubtask {
  id: string;
  title: string;
  damage: number;
  done: boolean;
}

export function registerBossRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/bosses", async () => {
    const rows = db
      .prepare(
        `SELECT id, title, max_hp, current_hp, stat, due_at, defeated, subtasks_json
         FROM boss_fights ORDER BY defeated ASC, created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      maxHp: r.max_hp,
      currentHp: r.current_hp,
      stat: r.stat,
      dueAt: r.due_at ?? undefined,
      defeated: Boolean(r.defeated),
      subtasks: JSON.parse(String(r.subtasks_json ?? "[]")) as BossSubtask[],
    }));
  });

  app.post<{
    Body: { title: string; stat?: RpgStat; dueAt?: string; subtasks?: Array<{ title: string; damage?: number }> };
  }>(
    "/api/bosses",
    {
      schema: {
        body: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: {
            title: titleSchema,
            stat: { ...statSchema, default: "forge" },
            dueAt: { type: "string", maxLength: 40 },
            subtasks: {
              type: "array",
              maxItems: 50,
              items: {
                type: "object",
                required: ["title"],
                additionalProperties: false,
                properties: { title: titleSchema, damage: { type: "integer", minimum: 1, maximum: 1000, default: 25 } },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { title, stat = "forge", dueAt, subtasks: raw = [] } = req.body;
      if (dueAt && Number.isNaN(Date.parse(dueAt))) return reply.code(400).send({ error: "dueAt must be an ISO date." });

      const subtasks: BossSubtask[] = raw.map((s) => ({ id: randomUUID(), title: s.title.trim(), damage: s.damage ?? 25, done: false }));
      const maxHp = subtasks.reduce((acc, s) => acc + s.damage, 0) || 100;
      const id = randomUUID();

      db.prepare(
        `INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, due_at, subtasks_json) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, title.trim(), maxHp, maxHp, stat, dueAt ?? null, JSON.stringify(subtasks));

      return reply.code(201).send({ id, title: title.trim(), maxHp, currentHp: maxHp, stat, dueAt, defeated: false, subtasks });
    }
  );

  app.post<{ Params: { id: string; subId: string } }>(
    "/api/bosses/:id/subtasks/:subId/toggle",
    {
      schema: {
        params: {
          type: "object",
          required: ["id", "subId"],
          properties: { id: { type: "string", maxLength: 64 }, subId: { type: "string", maxLength: 64 } },
        },
      },
    },
    async (req, reply) => {
      const { id, subId } = req.params;
      const row = db.prepare("SELECT id, title, max_hp, stat, defeated, subtasks_json FROM boss_fights WHERE id = ?").get(id) as
        | { id: string; title: string; max_hp: number; stat: RpgStat; defeated: number; subtasks_json: string }
        | undefined;
      if (!row) return reply.code(404).send({ error: "Boss fight not found." });

      const subtasks = JSON.parse(row.subtasks_json) as BossSubtask[];
      const target = subtasks.find((s) => s.id === subId);
      if (!target) return reply.code(404).send({ error: "Subtask not found." });

      target.done = !target.done;
      const totalDamage = subtasks.filter((s) => s.done).reduce((sum, s) => sum + s.damage, 0);
      const currentHp = Math.max(0, row.max_hp - totalDamage);
      const defeated = currentHp === 0;

      const result = db.transaction(() => {
        db.prepare("UPDATE boss_fights SET current_hp = ?, defeated = ?, subtasks_json = ? WHERE id = ?").run(
          currentHp,
          defeated ? 1 : 0,
          JSON.stringify(subtasks),
          id
        );
        const hitRef = `boss:${id}:${subId}`;
        const defeatRef = `boss:${id}:defeat`;
        const hit = target.done
          ? awardXp(db, { stat: row.stat, deltaXp: HIT_XP, source: "boss_hit", label: `Boss strike: ${target.title}`, ref: hitRef })
          : revokeXp(db, hitRef);
        const bonus = defeated
          ? awardXp(db, { stat: row.stat, deltaXp: DEFEAT_BONUS_XP, source: "boss_defeated", label: `Defeated Boss: ${row.title}`, ref: defeatRef })
          : revokeXp(db, defeatRef);
        return bonus ?? hit;
      })();

      return { id, currentHp, defeated, subtasks, rpg: result };
    }
  );
}
