import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { arcadePack, arcadeState, GATES, keepRun, wordsOf } from "../src/services/arcade.js";

const day = (n: number, h = 12) => new Date(2026, 4, n, h);

test("records: one per gate and per difficulty, the first at equal score, and the pace to race against", () => {
  const db = openDatabase(":memory:");
  assert.deepEqual(arcadeState(db, day(1)).gates.map((g) => [g.id, g.best, g.plays]), GATES.map((g) => [g, null, 0]));
  assert.equal(keepRun(db, { gate: "blade", score: 0 }, day(1)).record, false);
  const first = keepRun(db, { gate: "blade", score: 900, pace: [100, 400] }, day(1));
  assert.deepEqual([first.record, first.before], [true, 0]);
  assert.equal(keepRun(db, { gate: "blade", score: 900, pace: [1] }, day(2)).record, false);
  const red = keepRun(db, { gate: "blade", score: 300, red: true }, day(2));
  assert.deepEqual([red.record, red.before], [true, null]);
  const g = red.state.gates.find((x) => x.id === "blade")!;
  assert.deepEqual([g.best!.score, g.best!.pace, g.redBest!.score, g.plays], [900, [100, 400], 300, 4]);
  assert.deepEqual(g.last.map((l) => l.score), [0, 900, 900, 300]);
});

test("the gate of the day: best of the day, days in a row, a game that passes midnight", () => {
  const db = openDatabase(":memory:");
  for (const n of [1, 2]) keepRun(db, { gate: "knight", score: n * 100, day: `2026-05-0${n}` }, day(n));
  assert.equal(arcadeState(db, day(3)).daily.streak, 2);
  assert.equal(arcadeState(db, day(3)).daily.score, null);
  keepRun(db, { gate: "slips", score: 50, day: "2026-05-03" }, day(4, 0));
  keepRun(db, { gate: "slips", score: 70, day: "2026-05-04" }, day(4));
  // A day long gone, or to come, cannot be played.
  keepRun(db, { gate: "slips", score: 9, day: "2026-04-20" }, day(4));
  keepRun(db, { gate: "slips", score: 9, day: "2026-05-05" }, day(4));
  const s = arcadeState(db, day(4)).daily;
  assert.deepEqual([s.score, s.streak], [70, 4]);
  assert.deepEqual(s.days.slice(-4).map((d) => d.score), [100, 200, 50, 70]);
  assert.equal(s.days.length, 14);
});

test("old runs go, records and days stay", () => {
  const db = openDatabase(":memory:");
  keepRun(db, { gate: "hammer", score: 5000 }, day(1));
  keepRun(db, { gate: "hammer", score: 10, day: "2026-05-01" }, day(1));
  for (let i = 0; i < 420; i++) keepRun(db, { gate: "hammer", score: 20 }, day(2));
  const g = arcadeState(db, day(2)).gates.find((x) => x.id === "hammer")!;
  assert.equal(g.best!.score, 5000);
  assert.equal(g.plays, 402);
  assert.equal(arcadeState(db, day(2)).daily.days.at(-2)!.score, 10);
});

test("words: letters only, once each, accents kept, small words left out", () => {
  assert.deepEqual(wordsOf(["Déploiement (définition dans le SI)", "Get-ADUser, PowerShell", "définition", "API REST avec cache"]), ["déploiement", "définition", "rest", "cache"]);
});

test("the pack: words, commits of the week, operations sorted by hand and without their amount", () => {
  const db = openDatabase(":memory:");
  assert.deepEqual(arcadePack(db, day(8)), { words: [], commits: [], slips: [] });
  db.prepare("INSERT INTO flashcards (id, source_note, front, back) VALUES (?, 'b1-u1', 'Pipeline', 'x')").run(randomUUID());
  const ev = db.prepare("INSERT INTO hub_events (at, type, source, title, level, data_json) VALUES (?, 'git.commit', 'forge', 't', 'info', ?)");
  ev.run(day(1, 1).toISOString(), JSON.stringify({ repo: "old", subject: "x" }));
  ev.run(day(5).toISOString(), JSON.stringify({ repo: "castle", subject: "A door" }));
  db.prepare("INSERT INTO budget_accounts (id, name, kind, opening_date, created_at) VALUES ('a', 'A', 'current', '2026-01-01', '2026-01-01')").run();
  db.prepare("INSERT OR IGNORE INTO budget_categories (id, grp, name, kind) VALUES ('g', 'Daily', 'Food', 'expense')").run();
  const op = db.prepare("INSERT INTO budget_ops (id, account_id, date, amount_cents, label, category_id, cat_source, created_at) VALUES (?, 'a', '2026-05-01', ?, ?, 'g', ?, '2026-05-01')");
  op.run("1", -500, "Bakery", "user");
  op.run("2", -900, "Bakery", "rule");
  op.run("3", -500, "Unsure", "guess");
  op.run("4", 500, "Pay", "user");
  assert.deepEqual(arcadePack(db, day(8)), { words: ["pipeline"], commits: [{ repo: "castle", subject: "A door", at: day(5).toISOString() }], slips: [{ label: "Bakery", group: "Daily" }] });
});

test("the routes: a run is checked, kept, and gives no essence", async () => {
  const db = openDatabase(":memory:");
  const app = await buildApp({ ...loadConfig({ AUTH_DISABLED: "true", NODE_ENV: "test" }), dataDir: tmpdir() }, db, { logger: false });
  const post = (payload: object) => app.inject({ method: "POST", url: "/api/arcade/runs", payload });
  assert.equal((await post({ gate: "casino", score: 1 })).statusCode, 400);
  assert.equal((await post({ gate: "blade", score: -1 })).statusCode, 400);
  assert.equal((await post({ gate: "blade", score: 12.5 })).statusCode, 400);
  const r = await post({ gate: "blade", score: 1200, pace: [1, 2] });
  assert.equal(r.statusCode, 201);
  assert.equal(r.json().record, true);
  assert.equal((await app.inject({ url: "/api/arcade" })).json().gates.find((g: { id: string }) => g.id === "blade").best.score, 1200);
  assert.deepEqual(Object.keys((await app.inject({ url: "/api/arcade/pack" })).json()), ["words", "commits", "slips"]);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM rpg_events").get() as { n: number }).n, 0);
  await app.close();
});
