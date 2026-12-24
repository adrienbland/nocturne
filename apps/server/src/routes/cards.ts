import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { localDate } from "../lib/time.js";
import { revokeXp } from "../services/rpg.service.js";
import { studyDays } from "../services/study.js";

/**
 * The student's own hand on the cards: write one, correct it, put it to sleep, take back the last
 * answer, see what is coming. And the notebook of mistakes the quizzes fill.
 */

/** A card asleep is due far away: no count of cards due sees it. */
const NEVER = "9999-12-31T00:00:00.000Z";
/** Answered right this many times in a row, a question leaves the notebook. */
export const LEARNT_AFTER = 2;

interface CardRow {
  id: string;
  source_note: string;
  front: string;
  back: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
}
export type Before = Pick<CardRow, "ease_factor" | "interval_days" | "repetitions" | "next_review_at">;

/** What each card was before its last answer, so that a slip of the finger can be taken back. */
const before = new Map<string, Before & { day: string }>();
export function remember(row: Before & { id: string }) {
  before.delete(row.id);
  before.set(row.id, { ease_factor: row.ease_factor, interval_days: row.interval_days, repetitions: row.repetitions, next_review_at: row.next_review_at, day: new Date().toISOString().slice(0, 10) });
  if (before.size > 200) before.delete(before.keys().next().value!);
}

const iso = (s: string) => (s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
const box = (r: CardRow) => (r.next_review_at >= "9999" ? "asleep" : r.repetitions === 0 ? "fresh" : r.interval_days < 7 ? "learning" : r.interval_days < 30 ? "known" : "solid");
const shown = (r: CardRow) => ({ id: r.id, unitId: r.source_note, front: r.front, back: r.back, repetitions: r.repetitions, intervalDays: r.interval_days, due: iso(r.next_review_at), box: box(r) });

const text = (max: number) => ({ type: "string", minLength: 1, maxLength: max, pattern: "\\S" }) as const;
const UNIT = { type: "string", pattern: "^(b\\d{1,2}-u\\d{1,2}|nogroup-u\\d{1,2}|exam:[\\w-]{1,60})$" } as const;

export function registerCardRoutes(app: FastifyInstance, db: Database.Database) {
  const get = (id: string) => db.prepare("SELECT * FROM flashcards WHERE id = ? AND source_note IS NOT NULL").get(id) as CardRow | undefined;

  app.get<{ Querystring: { unit?: string } }>("/api/cards", async (req) => {
    const rows = db
      .prepare(`SELECT * FROM flashcards WHERE source_note IS NOT NULL ${req.query.unit ? "AND source_note = ?" : ""} ORDER BY source_note, rowid LIMIT 3000`)
      .all(...(req.query.unit ? [req.query.unit] : [])) as CardRow[];
    return { cards: rows.map(shown) };
  });

  app.post<{ Body: { unitId: string; front: string; back: string } }>(
    "/api/cards",
    { schema: { body: { type: "object", required: ["unitId", "front", "back"], additionalProperties: false, properties: { unitId: UNIT, front: text(400), back: text(2000) } } } },
    async (req, reply) => {
      const id = randomUUID();
      const { unitId, front, back } = req.body;
      db.prepare("INSERT INTO flashcards (id, source_note, front, back, next_review_at) VALUES (?, ?, ?, ?, ?)").run(id, unitId, front.trim(), back.trim(), new Date().toISOString());
      return reply.code(201).send(shown(get(id)!));
    },
  );

  app.patch<{ Params: { id: string }; Body: { front?: string; back?: string; asleep?: boolean } }>(
    "/api/cards/:id",
    { schema: { body: { type: "object", minProperties: 1, additionalProperties: false, properties: { front: text(400), back: text(2000), asleep: { type: "boolean" } } } } },
    async (req, reply) => {
      const r = get(req.params.id);
      if (!r) return reply.code(404).send({ error: "Card not found." });
      const { front, back, asleep } = req.body;
      const now = new Date().toISOString();
      const due = asleep === undefined || asleep === (box(r) === "asleep") ? r.next_review_at : asleep ? NEVER : now;
      db.prepare("UPDATE flashcards SET front = ?, back = ?, next_review_at = ? WHERE id = ?").run(front?.trim() ?? r.front, back?.trim() ?? r.back, due, r.id);
      return shown(get(r.id)!);
    },
  );

  app.delete<{ Params: { id: string } }>("/api/cards/:id", async (req, reply) => {
    const r = get(req.params.id);
    if (!r) return reply.code(404).send({ error: "Card not found." });
    db.prepare("DELETE FROM flashcards WHERE id = ?").run(r.id);
    return reply.code(204).send();
  });

  /** The last answer given to a card is taken back: its dates, its line in the log, its XP. */
  app.post<{ Params: { id: string } }>("/api/cards/:id/undo", async (req, reply) => {
    const b = before.get(req.params.id);
    const r = get(req.params.id);
    if (!b || !r) return reply.code(409).send({ error: "Nothing to take back." });
    before.delete(r.id);
    return db.transaction(() => {
      db.prepare("UPDATE flashcards SET ease_factor = ?, interval_days = ?, repetitions = ?, next_review_at = ? WHERE id = ?").run(b.ease_factor, b.interval_days, b.repetitions, b.next_review_at, r.id);
      db.prepare("DELETE FROM card_reviews WHERE id = (SELECT id FROM card_reviews WHERE card_id = ? ORDER BY at DESC, rowid DESC LIMIT 1)").run(r.id);
      // The XP of a card is paid once a day: it goes only when no answer of the day is left.
      const left = (db.prepare("SELECT COUNT(*) n FROM card_reviews WHERE card_id = ? AND substr(at, 1, 10) = ? AND grade >= 3").get(r.id, b.day) as { n: number }).n;
      // Below the day's goal again: its reward waits too.
      if (!studyDays(db, 1)[0]!.met) revokeXp(db, `study-goal:${localDate(new Date())}`);
      return { card: shown(get(r.id)!), rpg: left ? null : revokeXp(db, `card:${r.id}:${b.day}`) };
    })();
  });

  /** The boxes, from the card never seen to the one known for a month; and the next two weeks. */
  app.get("/api/study/ahead", async () => {
    const boxes = { fresh: 0, learning: 0, known: 0, solid: 0, asleep: 0 };
    const now = new Date();
    const today = localDate(now);
    const days = Array.from({ length: 14 }, (_, i) => ({ date: localDate(new Date(now.getTime() + i * 86_400_000)), due: 0 }));
    for (const r of db.prepare("SELECT * FROM flashcards WHERE source_note IS NOT NULL").all() as CardRow[]) {
      const b = box(r);
      boxes[b]++;
      if (b === "asleep" || b === "fresh") continue;
      const on = localDate(new Date(iso(r.next_review_at)));
      const d = on <= today ? days[0] : days.find((x) => x.date === on);
      if (d) d.due++;
    }
    return { boxes, days };
  });

  /* ── The notebook of mistakes ── */
  app.get<{ Querystring: { unit?: string } }>("/api/quiz/misses", async (req) => {
    const rows = db
      .prepare(`SELECT * FROM quiz_misses ${req.query.unit ? "WHERE unit_id = ?" : ""} ORDER BY misses DESC, last_at DESC LIMIT 300`)
      .all(...(req.query.unit ? [req.query.unit] : [])) as { id: string; unit_id: string; question: string; misses: number; right_in_row: number; last_at: string }[];
    return { items: rows.map((r) => ({ id: r.id, unitId: r.unit_id, question: JSON.parse(r.question) as unknown, misses: r.misses, rightInRow: r.right_in_row, lastAt: r.last_at })) };
  });

  app.post<{ Body: { results: { unitId: string; question: { question: string } & Record<string, unknown>; ok: boolean }[] } }>(
    "/api/quiz/misses",
    {
      bodyLimit: 1_000_000,
      schema: {
        body: {
          type: "object",
          required: ["results"],
          additionalProperties: false,
          properties: {
            results: {
              type: "array",
              maxItems: 120,
              items: {
                type: "object",
                required: ["unitId", "question", "ok"],
                additionalProperties: false,
                properties: {
                  unitId: UNIT,
                  ok: { type: "boolean" },
                  question: { type: "object", required: ["type", "question", "answer"], properties: { type: { enum: ["qcm", "vf", "open", "multi", "match"] }, question: text(4000), answer: { type: "string", maxLength: 8000 } } },
                },
              },
            },
          },
        },
      },
    },
    async (req) => {
      const at = new Date().toISOString();
      const find = db.prepare("SELECT id, right_in_row n FROM quiz_misses WHERE unit_id = ? AND text = ?");
      const add = db.prepare(
        `INSERT INTO quiz_misses (id, unit_id, text, question, last_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (unit_id, text) DO UPDATE SET misses = misses + 1, right_in_row = 0, question = excluded.question, last_at = excluded.last_at`,
      );
      let kept = 0;
      let learnt = 0;
      db.transaction(() => {
        for (const r of req.body.results) {
          const key = r.question.question.trim();
          if (!r.ok) (add.run(randomUUID(), r.unitId, key, JSON.stringify(r.question), at), kept++);
          else {
            const row = find.get(r.unitId, key) as { id: string; n: number } | undefined;
            if (!row) continue;
            if (row.n + 1 >= LEARNT_AFTER) (db.prepare("DELETE FROM quiz_misses WHERE id = ?").run(row.id), learnt++);
            else db.prepare("UPDATE quiz_misses SET right_in_row = right_in_row + 1, last_at = ? WHERE id = ?").run(at, row.id);
          }
        }
      })();
      return { kept, learnt, left: (db.prepare("SELECT COUNT(*) n FROM quiz_misses").get() as { n: number }).n };
    },
  );

  app.delete<{ Params: { id: string } }>("/api/quiz/misses/:id", async (req, reply) => {
    db.prepare("DELETE FROM quiz_misses WHERE id = ?").run(req.params.id);
    return reply.code(204).send();
  });
}
