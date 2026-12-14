import type { ExamItem, ExamKind } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { updateRow } from "../db/update.js";
import { parseConvocation } from "../services/convocation.js";
import { idParams } from "./schemas.js";

const KINDS: ExamKind[] = ["exam", "cctl", "oral", "project", "other"];
const STEP_DAMAGE = 30;

interface ExamRow {
  id: string;
  title: string;
  kind: ExamKind;
  starts_at: string;
  duration_min: number | null;
  room: string | null;
  notes: string | null;
  group_num: number | null;
  boss_id: string | null;
  b_cur: number | null;
  b_max: number | null;
  b_def: number | null;
}

export function listExams(db: Database.Database, where = "1 = 1", params: unknown[] = []): ExamItem[] {
  const rows = db
    .prepare(
      `SELECT e.*, b.current_hp AS b_cur, b.max_hp AS b_max, b.defeated AS b_def
       FROM exams e LEFT JOIN boss_fights b ON b.id = e.boss_id WHERE ${where} ORDER BY e.starts_at ASC`
    )
    .all(...params) as ExamRow[];
  const units = db.prepare("SELECT unit_id FROM exam_units WHERE exam_id = ? ORDER BY unit_id");
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    kind: r.kind,
    startsAt: r.starts_at,
    durationMin: r.duration_min,
    room: r.room,
    notes: r.notes,
    group: r.group_num,
    unitIds: (units.all(r.id) as { unit_id: string }[]).map((u) => u.unit_id),
    bossId: r.b_max === null ? null : r.boss_id,
    boss: r.b_max === null ? null : { currentHp: r.b_cur!, maxHp: r.b_max, defeated: Boolean(r.b_def) },
  }));
}

const unitIdSchema = { type: "string", pattern: "^[a-z0-9-]{1,40}$" } as const;
const examFields = {
  title: { type: "string", minLength: 1, maxLength: 160 },
  kind: { type: "string", enum: KINDS },
  startsAt: { type: "string", maxLength: 40 },
  durationMin: { type: ["integer", "null"], minimum: 1, maximum: 24 * 60 },
  room: { type: ["string", "null"], maxLength: 60 },
  notes: { type: ["string", "null"], maxLength: 4000 },
  group: { type: ["integer", "null"], minimum: 0, maximum: 99 },
  unitIds: { type: "array", maxItems: 40, items: unitIdSchema },
} as const;

export type ExamBody = {
  title: string;
  kind?: ExamKind;
  startsAt: string;
  durationMin?: number | null;
  room?: string | null;
  notes?: string | null;
  group?: number | null;
  unitIds?: string[];
  /** Creates a revision boss due at the exam, one step per entry. */
  bossSteps?: string[];
};

function setUnits(db: Database.Database, examId: string, unitIds: string[]) {
  db.prepare("DELETE FROM exam_units WHERE exam_id = ?").run(examId);
  const ins = db.prepare("INSERT OR IGNORE INTO exam_units (exam_id, unit_id) VALUES (?, ?)");
  for (const u of unitIds) ins.run(examId, u);
}

/** Creates an exam (and its revision boss when steps are given). startsAt must be a valid date. */
export function createExam(db: Database.Database, b: ExamBody): ExamItem {
  const id = randomUUID();
  const startsAt = new Date(b.startsAt).toISOString();
  db.transaction(() => {
    let bossId: string | null = null;
    if (b.bossSteps?.length) {
      bossId = randomUUID();
      const subtasks = b.bossSteps.map((title) => ({ id: randomUUID(), title: title.trim(), damage: STEP_DAMAGE, done: false }));
      const hp = subtasks.length * STEP_DAMAGE;
      db.prepare("INSERT INTO boss_fights (id, title, max_hp, current_hp, stat, due_at, subtasks_json) VALUES (?, ?, ?, ?, 'arcana', ?, ?)").run(
        bossId,
        b.title.trim(),
        hp,
        hp,
        startsAt,
        JSON.stringify(subtasks)
      );
    }
    db.prepare(
      "INSERT INTO exams (id, title, kind, starts_at, duration_min, room, notes, group_num, boss_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(id, b.title.trim(), b.kind ?? "exam", startsAt, b.durationMin ?? null, b.room?.trim() || null, b.notes?.trim() || null, b.group ?? null, bossId);
    setUnits(db, id, b.unitIds ?? []);
  })();
  return listExams(db, "e.id = ?", [id])[0]!;
}

export function registerExamRoutes(app: FastifyInstance, db: Database.Database) {

  app.get("/api/exams", async () => listExams(db));

  app.post<{ Body: { text: string } }>(
    "/api/exams/parse",
    { schema: { body: { type: "object", required: ["text"], additionalProperties: false, properties: { text: { type: "string", maxLength: 50_000 } } } } },
    async (req) => parseConvocation(req.body.text)
  );

  app.post<{ Body: ExamBody }>(
    "/api/exams",
    {
      schema: {
        body: {
          type: "object",
          required: ["title", "startsAt"],
          additionalProperties: false,
          properties: { ...examFields, bossSteps: { type: "array", maxItems: 50, items: { type: "string", minLength: 1, maxLength: 160 } } },
        },
      },
    },
    async (req, reply) => {
      const b = req.body;
      if (Number.isNaN(Date.parse(b.startsAt))) return reply.code(400).send({ error: "startsAt must be an ISO date." });
      return reply.code(201).send(createExam(db, b));
    }
  );

  app.patch<{ Params: { id: string }; Body: Partial<Omit<ExamBody, "bossSteps">> }>(
    "/api/exams/:id",
    { schema: { params: idParams, body: { type: "object", minProperties: 1, additionalProperties: false, properties: examFields } } },
    async (req, reply) => {
      const b = req.body;
      if (b.startsAt !== undefined && Number.isNaN(Date.parse(b.startsAt))) return reply.code(400).send({ error: "startsAt must be an ISO date." });
      const exists = db.prepare("SELECT boss_id FROM exams WHERE id = ?").get(req.params.id) as { boss_id: string | null } | undefined;
      if (!exists) return reply.code(404).send({ error: "Exam not found." });
      const startsAt = b.startsAt === undefined ? undefined : new Date(b.startsAt).toISOString();
      db.transaction(() => {
        updateRow(db, "exams", req.params.id, {
          title: b.title?.trim(),
          kind: b.kind,
          starts_at: startsAt,
          duration_min: b.durationMin,
          room: b.room === undefined ? undefined : b.room?.trim() || null,
          notes: b.notes === undefined ? undefined : b.notes?.trim() || null,
          group_num: b.group,
        });
        if (b.unitIds) setUnits(db, req.params.id, b.unitIds);
        // The revision boss follows the exam date.
        if (startsAt && exists.boss_id) db.prepare("UPDATE boss_fights SET due_at = ? WHERE id = ?").run(startsAt, exists.boss_id);
      })();
      return listExams(db, "e.id = ?", [req.params.id])[0];
    }
  );

  app.delete<{ Params: { id: string } }>("/api/exams/:id", { schema: { params: idParams } }, async (req, reply) => {
    const r = db.prepare("DELETE FROM exams WHERE id = ?").run(req.params.id);
    return r.changes ? { ok: true } : reply.code(404).send({ error: "Exam not found." });
  });
}
