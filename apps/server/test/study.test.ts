import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { logReview, setGoal, studyStats } from "../src/services/study.js";
import { localDate, localDateMinus } from "../src/lib/time.js";

test("study log: the daily goal, its XP once, and the streak of days it was met", () => {
  const db = openDatabase(":memory:");
  setGoal(db, { cards: 2, quizzes: 1 });
  const now = new Date();
  const quiz = (day: string) =>
    db
      .prepare("INSERT INTO quiz_attempts (id, unit_id, at, score, total, local_date) VALUES (?, 'b1-u1', ?, 8, 10, ?)")
      .run(`q${day}`, `${day}T10:00:00Z`, day);
  // Yesterday and the day before: met. Today: not yet.
  for (const back of [1, 2]) {
    const day = localDateMinus(back, now);
    const at = new Date(`${day}T12:00:00`);
    logReview(db, "c1", "b1-u1", 4, at);
    logReview(db, "c2", "b1-u1", 4, at);
    quiz(day);
  }
  let s = studyStats(db, now);
  assert.equal(s.streak, 2, "today still open: counted up to yesterday");
  assert.equal(s.today.met, false);
  logReview(db, "c1", "b1-u1", 3, now);
  quiz(localDate(now));
  assert.equal(logReview(db, "c2", "b1-u1", 3, now)?.deltaXp, 40, "goal met: XP");
  assert.equal(logReview(db, "c3", "b1-u1", 3, now), null, "the goal's XP is paid once a day");
  s = studyStats(db, now);
  assert.equal(s.streak, 3);
  assert.equal(s.best, 3);
  assert.equal(s.today.cards, 3);
});
