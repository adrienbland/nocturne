import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { DayBlock, DayBlockKind } from "@nocturne/shared";
import { localDate } from "../lib/time.js";
import { dateSchema, idParams, titleSchema } from "./schemas.js";

const COLS = "id, start_time, end_time, title, kind, weekday, block_date";
const timeSchema = { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" } as const;
const kindSchema = { type: "string", enum: ["school", "work", "focus", "personal"] } as const;
const weekdaySchema = { type: "integer", minimum: 0, maximum: 6 } as const;

interface BlockRow {
  id: string;
  start_time: string;
  end_time: string;
  title: string;
  kind: DayBlockKind;
  weekday: number | null;
  block_date: string | null;
}

const mapBlock = (r: BlockRow): DayBlock => ({
  id: r.id,
  start: r.start_time,
  end: r.end_time,
  title: r.title,
  kind: r.kind,
  weekday: r.weekday ?? undefined,
  date: r.block_date ?? undefined,
});

/** Calendar weekday (0 = Sunday) of a `YYYY-MM-DD`, NaN if it is not a real date. */
function weekdayOf(date: string): number {
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date) ? d.getUTCDay() : NaN;
}

/** One-off blocks of `date` + weekly blocks of its weekday, by start time. */
export function dayBlocks(db: Database.Database, date: string = localDate()): DayBlock[] {
  const rows = db
    .prepare(`SELECT ${COLS} FROM day_blocks WHERE block_date = ? OR weekday = ? ORDER BY start_time ASC, end_time ASC`)
    .all(date, weekdayOf(date)) as BlockRow[];
  return rows.map(mapBlock);
}

const getBlock = (db: Database.Database, id: string) => {
  const row = db.prepare(`SELECT ${COLS} FROM day_blocks WHERE id = ?`).get(id) as BlockRow | undefined;
  return row && mapBlock(row);
};

interface BlockBody {
  start?: string;
  end?: string;
  title?: string;
  kind?: DayBlockKind;
  weekday?: number;
  date?: string;
}

const blockProps = { start: timeSchema, end: timeSchema, title: titleSchema, kind: kindSchema, weekday: weekdaySchema, date: dateSchema };

/** Validation shared by create and update; returns an error message or null. */
function invalid(b: BlockBody): string | null {
  if (b.weekday !== undefined && b.date !== undefined) return "Give either weekday or date, not both.";
  if (b.date !== undefined && Number.isNaN(weekdayOf(b.date))) return "Invalid date.";
  if (b.start && b.end && b.end <= b.start) return "end must be after start.";
  return null;
}

export function registerDayRoutes(app: FastifyInstance, db: Database.Database) {
  app.get<{ Querystring: { date?: string } }>(
    "/api/day",
    { schema: { querystring: { type: "object", additionalProperties: false, properties: { date: dateSchema } } } },
    async (req, reply) => {
      const date = req.query.date ?? localDate();
      if (Number.isNaN(weekdayOf(date))) return reply.code(400).send({ error: "Invalid date." });
      return dayBlocks(db, date);
    }
  );

  app.post<{ Body: Required<Pick<BlockBody, "start" | "end" | "title" | "kind">> & BlockBody }>(
    "/api/day/blocks",
    {
      schema: {
        body: { type: "object", required: ["start", "end", "title", "kind"], additionalProperties: false, properties: blockProps },
      },
    },
    async (req, reply) => {
      const err = invalid(req.body);
      if (err) return reply.code(400).send({ error: err });
      const { start, end, title, kind, weekday } = req.body;
      const date = weekday === undefined ? (req.body.date ?? localDate()) : null;
      const id = randomUUID();
      db.prepare(
        `INSERT INTO day_blocks (id, start_time, end_time, title, kind, weekday, block_date) VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, start, end, title.trim(), kind, weekday ?? null, date);
      return reply.code(201).send(getBlock(db, id));
    }
  );

  app.patch<{ Params: { id: string }; Body: BlockBody }>(
    "/api/day/blocks/:id",
    { schema: { params: idParams, body: { type: "object", minProperties: 1, additionalProperties: false, properties: blockProps } } },
    async (req, reply) => {
      const current = getBlock(db, req.params.id);
      if (!current) return reply.code(404).send({ error: "Block not found." });
      const b = req.body;
      if (Object.values(b).every((v) => v === undefined)) return reply.code(400).send({ error: "Nothing to update." });
      // Setting a weekday turns the block weekly; setting a date turns it one-off.
      const next = {
        start: b.start ?? current.start,
        end: b.end ?? current.end,
        title: b.title?.trim() ?? current.title,
        kind: b.kind ?? current.kind,
        weekday: b.date !== undefined ? undefined : (b.weekday ?? current.weekday),
        date: b.weekday !== undefined ? undefined : (b.date ?? current.date),
      };
      const err = invalid(b) ?? invalid(next);
      if (err) return reply.code(400).send({ error: err });
      db.prepare(
        `UPDATE day_blocks SET start_time = ?, end_time = ?, title = ?, kind = ?, weekday = ?, block_date = ? WHERE id = ?`
      ).run(next.start, next.end, next.title, next.kind, next.weekday ?? null, next.date ?? null, current.id);
      return getBlock(db, current.id);
    }
  );

  app.delete<{ Params: { id: string } }>("/api/day/blocks/:id", { schema: { params: idParams } }, async (req, reply) => {
    const res = db.prepare("DELETE FROM day_blocks WHERE id = ?").run(req.params.id);
    if (res.changes === 0) return reply.code(404).send({ error: "Block not found." });
    return { deleted: true, id: req.params.id };
  });
}
