import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { KeyStat, TypingBest, TypingDay, TypingGoals, TypingMode, TypingOverview, TypingProgress, TypingRun, TypingRunInput, TypingRunResult } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import { countStreak, daysBetween, localDate, localDateMinus } from "../lib/time.js";
import { awardXp } from "./rpg.service.js";

/** Typing: the runs, what each key costs, and the lessons passed. */

/** Slow and exact first: a lesson is passed on accuracy alone. */
export const PASS_ACCURACY = 95;
/** Below this, speed is noise: no record. */
export const RECORD_ACCURACY = 90;
export const TYPING_XP = 20;
export const TYPING_MODES: readonly TypingMode[] = ["course", "text", "code", "weak", "finger", "perfect", "survival", "ghost", "blind", "dictation", "rhythm", "climb", "memory", "pair", "numbers", "book"];
/** Three games are won by going far, not fast: their score is the number of right characters. */
const byLength = (mode: TypingMode) => mode === "perfect" || mode === "survival" || mode === "climb";
const SCORE = "CASE WHEN mode IN ('perfect', 'survival', 'climb') THEN ROUND(wpm * duration_ms / 12000.0) ELSE wpm END";

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Five characters make a word. Accuracy counts every stroke, corrected or not. */
export function metrics(r: Pick<TypingRunInput, "typed" | "correct" | "chars" | "durationMs" | "curve">) {
  const min = r.durationMs / 60_000;
  const mean = r.curve.length ? r.curve.reduce((a, b) => a + b, 0) / r.curve.length : 0;
  const sd = mean ? Math.sqrt(r.curve.reduce((a, b) => a + (b - mean) ** 2, 0) / r.curve.length) : 0;
  return {
    wpm: round1(r.chars / 5 / min),
    raw: round1(r.typed / 5 / min),
    accuracy: round1((100 * r.correct) / Math.max(1, r.typed)),
    consistency: mean ? Math.round(100 * Math.max(0, 1 - sd / mean)) : 0,
  };
}

interface Row {
  id: string;
  at: string;
  local_date: string;
  mode: TypingMode;
  lesson: string | null;
  lang: string | null;
  goal: string;
  wpm: number;
  raw: number;
  accuracy: number;
  consistency: number;
  duration_ms: number;
  curve_json: string;
  fingers: 0 | 1 | 2 | null;
}
const toRun = (r: Row): TypingRun => ({
  id: r.id,
  at: r.at,
  date: r.local_date,
  mode: r.mode,
  lesson: r.lesson,
  lang: r.lang,
  goal: r.goal,
  wpm: r.wpm,
  raw: r.raw,
  accuracy: r.accuracy,
  consistency: r.consistency,
  durationMs: r.duration_ms,
  curve: JSON.parse(r.curve_json) as number[],
  fingers: r.fingers,
});

/** What cannot be true of a run, or null. */
export function badRun(r: TypingRunInput): string | null {
  if (r.correct > r.typed || r.chars > r.correct) return "Les compteurs de frappe ne sont pas cohérents.";
  if (metrics(r).raw > 350) return "Vitesse impossible.";
  if (r.mode === "course" && !r.lesson) return "Il manque la leçon.";
  return null;
}

export function saveRun(db: Database.Database, r: TypingRunInput, now = new Date()): TypingRunResult {
  const m = metrics(r);
  const date = localDate(now);
  const id = randomUUID();
  return db.transaction(() => {
    const previousBest = (
      db
        .prepare(`SELECT MAX(${SCORE}) b FROM typing_runs WHERE mode = ? AND goal = ? AND lang IS ? AND lesson IS ? AND accuracy >= ?`)
        .get(r.mode, r.goal, r.lang ?? null, r.lesson ?? null, RECORD_ACCURACY) as { b: number | null }
    ).b;
    db.prepare(
      `INSERT INTO typing_runs (id, at, local_date, mode, lesson, lang, goal, wpm, raw, accuracy, consistency, duration_ms, curve_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, now.toISOString(), date, r.mode, r.lesson ?? null, r.lang ?? null, r.goal, m.wpm, m.raw, m.accuracy, m.consistency, r.durationMs, JSON.stringify(r.curve.map(Math.round)));
    const add = db.prepare(
      `INSERT INTO typing_keys (local_date, kind, key, hits, misses, ms, timed) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (local_date, kind, key) DO UPDATE SET hits = hits + excluded.hits, misses = misses + excluded.misses, ms = ms + excluded.ms, timed = timed + excluded.timed`,
    );
    for (const [kind, list] of [["key", r.keys], ["pair", r.pairs]] as const) for (const k of list) add.run(date, kind, k.key, k.hits, k.misses, Math.round(k.ms), k.timed);
    let passed = false;
    if (r.mode === "course" && r.lesson) {
      const before = db.prepare("SELECT passed_at FROM typing_lessons WHERE lesson = ?").get(r.lesson) as { passed_at: string | null } | undefined;
      const ok = m.accuracy >= PASS_ACCURACY;
      passed = ok && !before?.passed_at;
      db.prepare(
        `INSERT INTO typing_lessons (lesson, runs, best_accuracy, best_wpm, passed_at) VALUES (?, 1, ?, ?, ?)
         ON CONFLICT (lesson) DO UPDATE SET runs = runs + 1, best_accuracy = MAX(best_accuracy, excluded.best_accuracy),
           best_wpm = MAX(best_wpm, excluded.best_wpm), passed_at = COALESCE(passed_at, excluded.passed_at)`,
      ).run(r.lesson, m.accuracy, m.wpm, ok ? now.toISOString() : null);
    }
    const rpg = awardXp(db, { stat: "vitality", deltaXp: TYPING_XP, source: "typing", label: "Entraînement de frappe du jour", ref: `typing:${date}` });
    const run = toRun(db.prepare("SELECT * FROM typing_runs WHERE id = ?").get(id) as Row);
    const score = byLength(r.mode) ? r.chars : m.wpm;
    return { run, previousBest, record: previousBest !== null && m.accuracy >= RECORD_ACCURACY && score > previousBest, passed, rpg };
  })();
}

export function setFingers(db: Database.Database, id: string, fingers: 0 | 1 | 2): TypingRun | null {
  db.prepare("UPDATE typing_runs SET fingers = ? WHERE id = ?").run(fingers, id);
  const r = db.prepare("SELECT * FROM typing_runs WHERE id = ?").get(id) as Row | undefined;
  return r ? toRun(r) : null;
}

const NO_GOALS: TypingGoals = { minutes: 10, wpm: 0 };
export const typingGoals = (db: Database.Database) => ({ ...NO_GOALS, ...getState<Partial<TypingGoals>>(db, "typing.goals", {}) });
export function setTypingGoals(db: Database.Database, g: Partial<TypingGoals>): TypingGoals {
  const next = { ...typingGoals(db), ...g };
  setState(db, "typing.goals", next);
  return next;
}

/** The longest row of days one after the other; `days` sorted. */
export function longestStreak(days: string[]): number {
  let [best, row] = [0, 0];
  days.forEach((d, i) => {
    row = i && daysBetween(days[i - 1]!, d) === 1 ? row + 1 : 1;
    best = Math.max(best, row);
  });
  return best;
}

/** Drills are slow on purpose: progress is read on texts typed for themselves. */
const REAL = "mode IN ('text', 'book', 'ghost', 'survival', 'climb')";
/** Monday of the week a day is in. */
const MONDAY = "date(local_date, '-6 days', 'weekday 1')";

/** Twenty-six weeks, for the curves: speed and accuracy, minutes, and what each key cost. */
export function typingProgress(db: Database.Database, now = new Date()): TypingProgress {
  const from = (db.prepare("SELECT date(?, '-6 days', 'weekday 1') d").get(localDateMinus(25 * 7, now)) as { d: string }).d;
  const weeks = db
    .prepare(
      `SELECT ${MONDAY} week, COUNT(*) runs, SUM(duration_ms) / 60000.0 minutes,
         SUM(CASE WHEN ${REAL} THEN wpm * duration_ms END) / SUM(CASE WHEN ${REAL} THEN duration_ms END) wpm,
         SUM(CASE WHEN ${REAL} THEN accuracy * duration_ms END) / SUM(CASE WHEN ${REAL} THEN duration_ms END) accuracy
       FROM typing_runs WHERE local_date >= ? GROUP BY week ORDER BY week`,
    )
    .all(from) as TypingProgress["weeks"];
  const r = (x: number | null) => (x === null ? null : round1(x));
  const total = db.prepare("SELECT COUNT(*) runs, COALESCE(SUM(duration_ms), 0) / 60000.0 minutes, COALESCE(SUM(wpm * duration_ms / 12000.0), 0) chars, MIN(local_date) since FROM typing_runs").get() as TypingProgress["total"];
  return {
    weeks: weeks.map((w) => ({ ...w, minutes: round1(w.minutes), wpm: r(w.wpm), accuracy: r(w.accuracy) })),
    keys: db
      .prepare(`SELECT ${MONDAY}, key, SUM(hits), SUM(misses), SUM(ms), SUM(timed) FROM typing_keys WHERE kind = 'key' AND local_date >= ? GROUP BY 1, key ORDER BY 1`)
      .raw()
      .all(from) as TypingProgress["keys"],
    days: db.prepare("SELECT local_date date, ROUND(SUM(duration_ms) / 60000.0, 1) minutes FROM typing_runs WHERE local_date >= ? GROUP BY local_date ORDER BY local_date").all(from) as TypingProgress["days"],
    total: { ...total, minutes: Math.round(total.minutes), chars: Math.round(total.chars) },
  };
}

export function typingOverview(db: Database.Database, now = new Date()): TypingOverview {
  const today = localDate(now);
  const keyStats = (kind: "key" | "pair") =>
    db
      .prepare(
        `SELECT key, SUM(hits) hits, SUM(misses) misses, SUM(ms) ms, SUM(timed) timed FROM typing_keys
         WHERE kind = ? AND local_date >= ? GROUP BY key ORDER BY SUM(hits) + SUM(misses) DESC LIMIT 400`,
      )
      .all(kind, localDateMinus(29, now)) as KeyStat[];
  const days = db
    .prepare(
      `SELECT local_date date, COUNT(*) runs, SUM(duration_ms) / 60000.0 minutes, SUM(wpm * duration_ms) / SUM(duration_ms) wpm,
         SUM(accuracy * duration_ms) / SUM(duration_ms) accuracy FROM typing_runs WHERE local_date >= ? GROUP BY local_date ORDER BY local_date`,
    )
    .all(localDateMinus(89, now)) as TypingDay[];
  const all = new Set((db.prepare("SELECT DISTINCT local_date d FROM typing_runs ORDER BY 1").all() as { d: string }[]).map((r) => r.d));
  const last = days.find((d) => d.date === today);
  const f = db
    .prepare("SELECT COUNT(*) n, COALESCE(SUM(fingers), 0) s FROM typing_runs WHERE fingers IS NOT NULL AND local_date >= ?")
    .get(localDateMinus(13, now)) as { n: number; s: number };
  return {
    lessons: (
      db.prepare("SELECT * FROM typing_lessons").all() as { lesson: string; runs: number; best_accuracy: number; best_wpm: number; passed_at: string | null }[]
    ).map((l) => ({ id: l.lesson, passed: !!l.passed_at, runs: l.runs, bestAccuracy: l.best_accuracy, bestWpm: l.best_wpm })),
    today: { runs: last?.runs ?? 0, minutes: round1(last?.minutes ?? 0) },
    streak: countStreak(all, now),
    bestStreak: longestStreak([...all]),
    goals: typingGoals(db),
    days: days.map((d) => ({ ...d, minutes: round1(d.minutes), wpm: round1(d.wpm), accuracy: round1(d.accuracy) })),
    // SQLite gives the other columns of the line that holds the maximum.
    bests: db
      .prepare(
        `SELECT mode, lang, goal, wpm, MAX(${SCORE}) score, accuracy, local_date date FROM typing_runs WHERE mode <> 'course' AND accuracy >= ? GROUP BY mode, lang, goal ORDER BY mode, score DESC`,
      )
      .all(RECORD_ACCURACY) as TypingBest[],
    keys: keyStats("key"),
    pairs: keyStats("pair"),
    recent: (db.prepare("SELECT * FROM typing_runs ORDER BY at DESC LIMIT 20").all() as Row[]).map(toRun),
    fingers: { answered: f.n, kept: f.n ? f.s / (2 * f.n) : 0 },
  };
}

/** For the home page: course drills only count while there is nothing else. */
export function typingSummary(db: Database.Database, now = new Date()) {
  const real = db.prepare("SELECT 1 FROM typing_runs WHERE mode <> 'course' LIMIT 1").get() ? "mode <> 'course'" : "1";
  // A few keys without a mistake say nothing of the speed.
  const best = db.prepare(`SELECT MAX(wpm) v FROM typing_runs WHERE ${real} AND mode NOT IN ('perfect', 'numbers') AND accuracy >= ?`).get(RECORD_ACCURACY) as { v: number | null };
  const avg = db.prepare(`SELECT AVG(wpm) v FROM typing_runs WHERE ${real} AND local_date >= ?`).get(localDateMinus(6, now)) as { v: number | null };
  const runs = db.prepare("SELECT COUNT(*) n FROM typing_runs WHERE local_date = ?").get(localDate(now)) as { n: number };
  return { bestWpm: best.v, avgWpm7d: avg.v === null ? null : round1(avg.v), runsToday: runs.n };
}
