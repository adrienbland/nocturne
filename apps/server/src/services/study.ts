import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { awardXp } from "./rpg.service.js";
import { moodleState } from "./moodle.js";
import { localDate, localDateMinus } from "../lib/time.js";

/**
 * The study log: what was revised each day (cards reviewed, quizzes done), a daily goal, and the
 * streak of days it was met.
 */

export interface StudyGoal {
  cards: number;
  quizzes: number;
}
export interface StudyDay {
  date: string;
  cards: number;
  quizzes: number;
  questions: number;
  met: boolean;
}

const getState = <T>(db: Database.Database, key: string): T | null => {
  const v = moodleState.get(db, key);
  return v ? (JSON.parse(v) as T) : null;
};
const setState = (db: Database.Database, key: string, v: unknown) => moodleState.set(db, key, JSON.stringify(v));

const DEFAULT_GOAL: StudyGoal = { cards: 30, quizzes: 1 };
const GOAL_XP = 40;

export const getGoal = (db: Database.Database): StudyGoal => ({ ...DEFAULT_GOAL, ...(getState<StudyGoal>(db, "study.goal") ?? {}) });
export const setGoal = (db: Database.Database, g: StudyGoal) => setState(db, "study.goal", g);

export function logReview(db: Database.Database, cardId: string, source: string | null, grade: number, now = new Date()) {
  db.prepare("INSERT INTO card_reviews (id, card_id, source, grade, at, local_date) VALUES (?, ?, ?, ?, ?, ?)").run(
    randomUUID(),
    cardId,
    source,
    grade,
    now.toISOString(),
    localDate(now),
  );
  return checkGoal(db, now);
}

/** Once the day's goal is met: XP, once. */
export function checkGoal(db: Database.Database, now = new Date()) {
  const day = localDate(now);
  const d = studyDays(db, 1, now)[0]!;
  if (!d.met) return null;
  return awardXp(db, { stat: "arcana", deltaXp: GOAL_XP, source: "goal", label: "Objectif de révision du jour", ref: `study-goal:${day}` });
}

/** The last `n` days, oldest first. */
export function studyDays(db: Database.Database, n: number, now = new Date()): StudyDay[] {
  const goal = getGoal(db);
  const from = localDateMinus(n - 1, now);
  const cards = new Map(
    (db.prepare("SELECT local_date d, COUNT(*) n FROM card_reviews WHERE local_date >= ? GROUP BY local_date").all(from) as { d: string; n: number }[]).map(
      (r) => [r.d, r.n],
    ),
  );
  const quizzes = new Map(
    (
      db.prepare("SELECT local_date d, COUNT(*) n, SUM(total) q FROM quiz_attempts WHERE local_date >= ? GROUP BY local_date").all(from) as {
        d: string;
        n: number;
        q: number;
      }[]
    ).map((r) => [r.d, r]),
  );
  const out: StudyDay[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = localDateMinus(i, now);
    const c = cards.get(date) ?? 0;
    const q = quizzes.get(date);
    out.push({ date, cards: c, quizzes: q?.n ?? 0, questions: q?.q ?? 0, met: c >= goal.cards && (q?.n ?? 0) >= goal.quizzes });
  }
  return out;
}

export function studyStats(db: Database.Database, now = new Date()) {
  const days = studyDays(db, 182, now);
  const today = days[days.length - 1]!;
  // The streak: days met in a row, up to today (or yesterday while today is still open).
  let streak = 0;
  for (let i = days.length - (today.met ? 1 : 2); i >= 0 && days[i]!.met; i--) streak++;
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = d.met ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const week = days.slice(-7);
  return {
    goal: getGoal(db),
    today,
    streak,
    best,
    week: { cards: week.reduce((n, d) => n + d.cards, 0), quizzes: week.reduce((n, d) => n + d.quizzes, 0), met: week.filter((d) => d.met).length },
    days,
  };
}
