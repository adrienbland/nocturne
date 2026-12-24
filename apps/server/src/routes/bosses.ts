import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { BossFight, RpgStat } from "@nocturne/shared";
import { awardXp, revokeXp } from "../services/rpg.service.js";
import { idParams, statSchema, titleSchema } from "./schemas.js";

const HIT_XP = 30;
const DEFEAT_BONUS_XP = 150;

interface BossSubtask {
  id: string;
  title: string;
  damage: number;
  done: boolean;
}

/** What its steps are worth together; a boss without any keeps the figure it was given. */
const hpOf = (steps: BossSubtask[], none: number) => steps.reduce((n, s) => n + s.damage, 0) || none;

const ENRAGE_MS = 3 * 86_400_000;

interface BossRow {
  id: string;
  title: string;
  max_hp: number;
  current_hp: number;
  stat: RpgStat;
  due_at: string | null;
  defeated: number;
  subtasks_json: string;
}

function mapBoss(r: BossRow, now = Date.now()): BossFight {
  const defeated = Boolean(r.defeated);
  return {
    id: r.id,
    title: r.title,
    maxHp: r.max_hp,
    currentHp: r.current_hp,
    stat: r.stat,
    dueAt: r.due_at ?? undefined,
    defeated,
    // Not defeated and due within 3 days (or already past).
    enraged: !defeated && r.due_at !== null && Date.parse(r.due_at) - now <= ENRAGE_MS,
    subtasks: JSON.parse(r.subtasks_json || "[]") as BossSubtask[],
  };
}

/** All bosses (alive first, newest first), or only the alive ones. */
export function listBosses(db: Database.Database, aliveOnly = false): BossFight[] {
  const rows = db
    .prepare(
      `SELECT id, title, max_hp, current_hp, stat, due_at, defeated, subtasks_json FROM boss_fights
       ${aliveOnly ? "WHERE defeated = 0" : ""} ORDER BY defeated ASC, created_at DESC`,
    )
    .all() as BossRow[];
  return rows.map((r) => mapBoss(r));
}

const getBoss = (db: Database.Database, id: string) => {
  const row = db.prepare("SELECT id, title, max_hp, current_hp, stat, due_at, defeated, subtasks_json FROM boss_fights WHERE id = ?").get(id) as
    BossRow | undefined;
  return row && mapBoss(row);
};

type StepRow = { id: string; title: string; max_hp: number; stat: RpgStat; defeated: number; subtasks_json: string };

/** Ticks (or unticks) a step: the boss loses (or heals) its damage, XP follows. */
export function toggleBossStep(db: Database.Database, row: StepRow, subId: string, done?: boolean) {
  const subtasks = JSON.parse(row.subtasks_json) as BossSubtask[];
  const target = subtasks.find((s) => s.id === subId);
  if (!target) return null;
  target.done = done ?? !target.done;
  const totalDamage = subtasks.filter((s) => s.done).reduce((sum, s) => sum + s.damage, 0);
  const maxHp = hpOf(subtasks, row.max_hp);
  const currentHp = Math.max(0, maxHp - totalDamage);
  const defeated = currentHp === 0;

  const result = db.transaction(() => {
    db.prepare("UPDATE boss_fights SET max_hp = ?, current_hp = ?, defeated = ?, subtasks_json = ? WHERE id = ?").run(
      maxHp,
      currentHp,
      defeated ? 1 : 0,
      JSON.stringify(subtasks),
      row.id,
    );
    const hitRef = `boss:${row.id}:${subId}`;
    const defeatRef = `boss:${row.id}:defeat`;
    const hit = target.done ? awardXp(db, { stat: row.stat, deltaXp: HIT_XP, source: "boss_hit", label: target.title, ref: hitRef }) : revokeXp(db, hitRef);
    const bonus = defeated
      ? awardXp(db, { stat: row.stat, deltaXp: DEFEAT_BONUS_XP, source: "boss_defeated", label: row.title, ref: defeatRef })
      : revokeXp(db, defeatRef);
    // One change for whoever reads it: a level passed by the blow is not hidden by the bonus after it.
    return hit && bonus ? { ...bonus, deltaXp: hit.deltaXp + bonus.deltaXp, leveledUp: hit.leveledUp || bonus.leveledUp, previousRank: hit.previousRank } : (bonus ?? hit);
  })();

  return { id: row.id, currentHp, defeated, subtasks, rpg: result };
}

/** Ticks a step by its exact title ("Réviser Prosit 3"), once, on the bosses named (an exam's), or on every boss when none is given. */
export function strikeBossSteps(db: Database.Database, title: string, bosses?: string[]) {
  const rows = (db.prepare("SELECT id, title, max_hp, stat, defeated, subtasks_json FROM boss_fights WHERE defeated = 0").all() as StepRow[]).filter(
    (r) => !bosses || bosses.includes(r.title),
  );
  let n = 0;
  for (const row of rows) {
    const step = (JSON.parse(row.subtasks_json) as BossSubtask[]).find((s) => s.title === title && !s.done);
    if (step && toggleBossStep(db, row, step.id, true)) n++;
  }
  return n;
}

export function registerBossRoutes(app: FastifyInstance, db: Database.Database) {
  app.get("/api/bosses", async () => listBosses(db));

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
      const maxHp = hpOf(subtasks, 100);
      const id = randomUUID();

      db.prepare(`INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, due_at, subtasks_json) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
        id,
        title.trim(),
        maxHp,
        maxHp,
        stat,
        dueAt ? new Date(dueAt).toISOString() : null,
        JSON.stringify(subtasks),
      );

      return reply.code(201).send(getBoss(db, id));
    },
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
        { id: string; title: string; max_hp: number; stat: RpgStat; defeated: number; subtasks_json: string } | undefined;
      if (!row) return reply.code(404).send({ error: "Boss fight not found." });

      const r = toggleBossStep(db, row, subId);
      if (!r) return reply.code(404).send({ error: "Subtask not found." });
      return r;
    },
  );

  /** Its name, its attribute, its date (null takes it away), the order of its steps. */
  app.patch<{ Params: { id: string }; Body: { title?: string; stat?: RpgStat; dueAt?: string | null; order?: string[] } }>(
    "/api/bosses/:id",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            title: titleSchema,
            stat: statSchema,
            dueAt: { anyOf: [{ type: "null" }, { type: "string", maxLength: 40 }] },
            order: { type: "array", maxItems: 200, items: { type: "string", maxLength: 64 } },
          },
        },
      },
    },
    async (req, reply) => {
      const boss = getBoss(db, req.params.id);
      if (!boss) return reply.code(404).send({ error: "Boss fight not found." });
      const { title, stat, dueAt, order } = req.body;
      if (dueAt && Number.isNaN(Date.parse(dueAt))) return reply.code(400).send({ error: "dueAt must be an ISO date." });
      const place = new Map(order?.map((id, i) => [id, i]));
      const steps = order ? [...boss.subtasks].sort((a, b) => (place.get(a.id) ?? 999) - (place.get(b.id) ?? 999)) : boss.subtasks;
      db.prepare("UPDATE boss_fights SET title = ?, stat = ?, due_at = ?, subtasks_json = ? WHERE id = ?").run(
        title?.trim() || boss.title,
        stat ?? boss.stat,
        dueAt === undefined ? (boss.dueAt ?? null) : dueAt && new Date(dueAt).toISOString(),
        JSON.stringify(steps),
        boss.id,
      );
      return getBoss(db, boss.id);
    },
  );

  /** A step still to do is renamed, weighed again, or taken away: the life of the boss follows. One already done keeps what it paid. */
  const change = (id: string, subId: string, edit: (s: BossSubtask) => BossSubtask | null) => {
    const boss = getBoss(db, id);
    const step = boss?.subtasks.find((s) => s.id === subId);
    if (!boss || !step) return 404;
    if (step.done) return 409;
    const steps = boss.subtasks.flatMap((s) => (s.id === subId ? (edit(s) ?? []) : s));
    const left = hpOf(steps.filter((s) => !s.done), 0);
    // The last step standing cannot vanish: that would be a victory nobody won.
    if (steps.length && !left) return 409;
    db.prepare("UPDATE boss_fights SET max_hp = ?, current_hp = ?, subtasks_json = ? WHERE id = ?").run(hpOf(steps, 100), steps.length ? left : 100, JSON.stringify(steps), id);
    return getBoss(db, id)!;
  };
  const stepParams = { type: "object", required: ["id", "subId"], properties: { id: { type: "string", maxLength: 64 }, subId: { type: "string", maxLength: 64 } } } as const;
  const say = { 404: "Subtask not found.", 409: "This step can no longer be changed." } as const;
  app.patch<{ Params: { id: string; subId: string }; Body: { title?: string; damage?: number } }>(
    "/api/bosses/:id/subtasks/:subId",
    { schema: { params: stepParams, body: { type: "object", additionalProperties: false, minProperties: 1, properties: { title: titleSchema, damage: { type: "integer", minimum: 1, maximum: 1000 } } } } },
    async (req, reply) => {
      const r = change(req.params.id, req.params.subId, (s) => ({ ...s, title: req.body.title?.trim() || s.title, damage: req.body.damage ?? s.damage }));
      return typeof r === "number" ? reply.code(r).send({ error: say[r as 404] }) : r;
    },
  );
  app.delete<{ Params: { id: string; subId: string } }>("/api/bosses/:id/subtasks/:subId", { schema: { params: stepParams } }, async (req, reply) => {
    const r = change(req.params.id, req.params.subId, () => null);
    return typeof r === "number" ? reply.code(r).send({ error: say[r as 404] }) : r;
  });

  app.delete<{ Params: { id: string } }>("/api/bosses/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM boss_fights WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Boss fight not found." });
    return { deleted: true, id: req.params.id };
  });

  /** Adds a subtask: the boss heals by its damage; a defeated boss revives and its defeat bonus is revoked. */
  app.post<{ Params: { id: string }; Body: { title: string; damage?: number } }>(
    "/api/bosses/:id/subtasks",
    {
      schema: {
        params: idParams,
        body: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: { title: titleSchema, damage: { type: "integer", minimum: 1, maximum: 1000, default: 25 } },
        },
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      const boss = getBoss(db, id);
      if (!boss) return reply.code(404).send({ error: "Boss fight not found." });
      const sub: BossSubtask = { id: randomUUID(), title: req.body.title.trim(), damage: req.body.damage ?? 25, done: false };

      const rpg = db.transaction(() => {
        const steps = [...boss.subtasks, sub];
        db.prepare("UPDATE boss_fights SET max_hp = ?, current_hp = ?, defeated = 0, subtasks_json = ? WHERE id = ?").run(
          hpOf(steps, 0),
          hpOf(steps.filter((s) => !s.done), 0),
          JSON.stringify(steps),
          id,
        );
        return boss.defeated ? revokeXp(db, `boss:${id}:defeat`) : null;
      })();
      return reply.code(201).send({ ...getBoss(db, id), rpg });
    },
  );
}
