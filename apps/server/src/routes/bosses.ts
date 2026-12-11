import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { awardXp, isValidStat } from "../services/rpg.service.js";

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

  app.post("/api/bosses", async (req, reply) => {
    const body = (req.body ?? {}) as {
      title?: string;
      stat?: string;
      dueAt?: string;
      subtasks?: Array<{ title: string; damage?: number }>;
    };
    const stat = body.stat ?? "forge";
    if (!body.title?.trim() || !isValidStat(stat)) {
      return reply.code(400).send({ error: "Valid title and stat required." });
    }

    const subtasks: BossSubtask[] = (body.subtasks ?? []).map((s) => ({
      id: randomUUID(),
      title: s.title.trim(),
      damage: Math.max(1, Number(s.damage ?? 25)),
      done: false,
    }));
    const maxHp = subtasks.reduce((acc, s) => acc + s.damage, 0) || 100;
    const id = randomUUID();

    db.prepare(
      `INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, due_at, subtasks_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, body.title.trim(), maxHp, maxHp, stat, body.dueAt ?? null, JSON.stringify(subtasks));

    return reply.code(201).send({ id, title: body.title.trim(), maxHp, currentHp: maxHp, stat, defeated: false, subtasks });
  });

  app.post("/api/bosses/:id/subtasks/:subId/toggle", async (req, reply) => {
    const { id, subId } = req.params as { id: string; subId: string };
    const row = db
      .prepare("SELECT id, title, max_hp, stat, defeated, subtasks_json FROM boss_fights WHERE id = ?")
      .get(id) as
      | { id: string; title: string; max_hp: number; stat: string; defeated: number; subtasks_json: string }
      | undefined;

    if (!row) return reply.code(404).send({ error: "Boss fight not found." });

    const subtasks = JSON.parse(row.subtasks_json) as BossSubtask[];
    const target = subtasks.find((s) => s.id === subId);
    if (!target) return reply.code(404).send({ error: "Subtask not found." });

    target.done = !target.done;
    const totalDamage = subtasks.filter((s) => s.done).reduce((sum, s) => sum + s.damage, 0);
    const currentHp = Math.max(0, row.max_hp - totalDamage);
    const defeated = currentHp === 0 ? 1 : 0;

    db.prepare("UPDATE boss_fights SET current_hp = ?, defeated = ?, subtasks_json = ? WHERE id = ?").run(
      currentHp,
      defeated,
      JSON.stringify(subtasks),
      id
    );

    let rpg = null;
    if (target.done && isValidStat(row.stat)) {
      const bonus = defeated === 1 && row.defeated === 0 ? 150 : 0;
      rpg = awardXp(db, {
        stat: row.stat,
        deltaXp: 30 + bonus,
        source: bonus > 0 ? "boss_defeated" : "boss_hit",
        label: bonus > 0 ? `Defeated Boss: ${row.title}` : `Boss strike: ${target.title}`,
      });
    }

    return { id, currentHp, defeated: Boolean(defeated), subtasks, rpg };
  });
}
