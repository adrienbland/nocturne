import assert from "node:assert/strict";
import { test } from "node:test";
import type { LangRun } from "@nocturne/shared";
import { openDatabase } from "../src/db/database.js";
import { levelOdds, nextUp, placementStep, planDay, type PlanFacts } from "../src/services/lang-plan.js";
import { clozes, MISTAKE_DAYS, ownParagraphs, Practice } from "../src/services/lang-practice.js";
import { Waiting } from "../src/services/lang-wait.js";
import { addDays } from "../src/services/learn-fsrs.js";
import { Languages } from "../src/services/learn-languages.js";

const D = "2026-03-02";
function setup(code = "en") {
  const db = openDatabase(":memory:");
  const langs = new Languages(db);
  const l = langs.create({ code, name: "Essai", level: "B1", minutes: 10, newPerDay: 5 });
  const p = new Practice(db, langs);
  /** The right answers are only on the server. */
  const accept = (run: LangRun) => (JSON.parse((db.prepare("SELECT items_json j FROM lang_runs WHERE id = ?").get(run.id) as { j: string }).j) as { accept: string[] }[])[run.position]!.accept[0]!;
  const finish = (run: LangRun, wrong: (n: number) => boolean = () => false) => {
    let r = run;
    let rpg = null;
    for (let n = 0; !r.finished; n++) {
      const a = p.answer(r.id, { position: r.position, answer: wrong(n) ? "zzz" : accept(r) });
      r = a.run;
      rpg = a.rpg;
    }
    return { run: r, rpg };
  };
  const xp = () => (db.prepare("SELECT COUNT(*) n FROM rpg_events WHERE source = 'learn'").get() as { n: number }).n;
  return { db, langs, l, p, accept, finish, xp };
}

test("exercises: a miss is asked again, does not count twice, and ends in the mistakes", () => {
  const { p, l, finish, accept } = setup();
  const lesson = p.lessons(l.id)[0]!;
  let r = p.start(l.id, { kind: "grammar", ref: lesson.id, today: D });
  assert.equal(r.total, lesson.exercises);
  assert.ok(r.item && !("accept" in r.item) && !JSON.stringify(r).includes('"why"'), "the page never holds the answer beforehand");
  const bad = p.answer(r.id, { position: 0, answer: "zzz" });
  assert.equal(bad.check!.right, false);
  assert.equal(bad.run.total, lesson.exercises + 1);
  assert.throws(() => p.answer(r.id, { position: 0, answer: "x" }), /déjà/);
  r = finish(bad.run).run;
  assert.equal(r.right, lesson.exercises - 1);
  assert.equal(r.scored, lesson.exercises);
  assert.equal(r.missed.length, 1);
  assert.equal(p.lessons(l.id)[0]!.best, (lesson.exercises - 1) / lesson.exercises);
  const m = p.mistakes(l.id, D);
  assert.deepEqual([m.due, m.mistakes.length, m.mistakes[0]!.due], [0, 1, addDays(D, 1)]);
  assert.equal(accept(p.start(l.id, { kind: "mistakes", today: D })), m.mistakes[0]!.expected);
});

test("exercises: 'I was right' puts the answer right and forgets the mistake", () => {
  const { p, l, db } = setup();
  let r = p.start(l.id, { kind: "verbs", count: 3, today: D });
  assert.throws(() => p.override(r.id), /Rien/);
  r = p.answer(r.id, { position: 0, answer: "zzz" }).run;
  assert.equal(r.total, 4);
  r = p.override(r.id);
  assert.deepEqual([r.total, r.right], [3, 1]);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM lang_mistakes").get() as { n: number }).n, 0);
  assert.throws(() => p.override(r.id), /Rien/);
});

test("experience: once a day and a language, whatever was practised", () => {
  const { p, l, langs, finish, xp } = setup();
  assert.equal(finish(p.start(l.id, { kind: "dictation", count: 2, today: D })).rpg!.deltaXp, 30);
  assert.equal(langs.get(l.id, D).doneToday, true);
  finish(p.start(l.id, { kind: "verbs", count: 2, today: D }));
  p.talkDone(l.id, { title: "Au café", turns: 5, clean: 3, seconds: 200 }, D);
  assert.throws(() => p.talkDone(l.id, { title: "", turns: 3, clean: 3, seconds: 10 }, D), /Quatre/);
  let s = langs.start(l.id, { minutes: 5, today: D });
  while (s.step) s = langs.answer(s.id, { position: s.position, grade: 3 }).session;
  assert.equal(xp(), 1);
  finish(p.start(l.id, { kind: "verbs", count: 2, today: addDays(D, 1) }));
  assert.equal(xp(), 2);
});

test("mistakes: come back after 1, 3, 7 and 16 days, then leave; a new miss starts again", () => {
  const { p, l, finish } = setup("de");
  finish(p.start(l.id, { kind: "grammar", ref: p.lessons(l.id)[2]!.id, today: D }), (n) => n === 0);
  let day = D;
  for (const [i, gap] of MISTAKE_DAYS.entries()) {
    day = addDays(day, gap);
    assert.equal(p.mistakes(l.id, addDays(day, -1)).due, 0);
    const m = p.mistakes(l.id, day);
    assert.deepEqual([m.due, m.mistakes[0]!.step], [1, i]);
    if (i === 1) {
      // Missed again: from the start.
      finish(p.start(l.id, { kind: "mistakes", today: day }), (n) => n === 0);
      assert.deepEqual([p.mistakes(l.id, day).mistakes[0]!.step, p.mistakes(l.id, day).mistakes[0]!.times], [0, 2]);
      break;
    }
    finish(p.start(l.id, { kind: "mistakes", today: day }));
  }
  for (const gap of MISTAKE_DAYS) finish(p.start(l.id, { kind: "mistakes", today: (day = addDays(day, gap)) }));
  assert.equal(p.mistakes(l.id, day).mistakes.length, 0);
  assert.throws(() => p.start(l.id, { kind: "mistakes", today: day }), /Aucune/);
});

test("placement: finds the level of a student, in ten to sixteen questions", () => {
  const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
  for (const code of ["en", "es", "de"])
    for (const level of LEVELS) {
      const { p, l, db } = setup(code);
      let r = p.start(l.id, { kind: "placement", today: D });
      while (!r.finished) {
        const items = JSON.parse((db.prepare("SELECT items_json j FROM lang_runs WHERE id = ?").get(r.id) as { j: string }).j) as { accept: string[]; level: string }[];
        const q = items[r.position]!;
        const a = p.answer(r.id, { position: r.position, answer: LEVELS.indexOf(q.level) <= LEVELS.indexOf(level) ? q.accept[0]! : "" });
        assert.equal(a.check, null);
        r = a.run;
      }
      assert.equal(r.level, level, code);
      assert.ok(r.scored >= 10 && r.scored <= 16);
      assert.equal(p.overview(l.id).placed!.level, level);
    }
  const odds = levelOdds([{ level: "A1", right: false }]);
  assert.ok(odds[0]! > odds[4]!);
  assert.ok("found" in placementStep([], {}));
  const it = setup("it");
  assert.throws(() => it.p.start(it.l.id, { kind: "placement" }), /Pas de test/);
});

test("plan: cards for half of the time, then mistakes, a lesson, and the rest in turn", () => {
  const f: PlanFacts = { cardSteps: 200, mistakes: 3, lesson: { id: "g", title: "G" }, text: { id: "t", title: "T" }, dictation: true, verbs: true, turn: 0 };
  const kinds = (m: number, x: Partial<PlanFacts> = {}) => planDay(m, { ...f, ...x }).map((b) => b.kind);
  assert.deepEqual(kinds(5), ["cards", "mistakes"]);
  assert.deepEqual(kinds(15), ["cards", "mistakes", "grammar"]);
  assert.deepEqual(kinds(20).slice(0, 4), ["cards", "mistakes", "grammar", "reading"]);
  assert.equal(kinds(20, { turn: 1 })[3], "dictation");
  assert.deepEqual(kinds(30, { cardSteps: 0, mistakes: 0 }), ["grammar", "reading", "dictation", "verbs"]);
  assert.deepEqual(kinds(10, { lesson: null, text: null, dictation: false, verbs: false, mistakes: 0 }), ["cards"]);
  assert.deepEqual(planDay(10, { ...f, cardSteps: 0, lesson: null, text: null, dictation: false, verbs: false, mistakes: 0 }), []);
  for (const m of [5, 10, 15, 20, 30]) for (let turn = 0; turn < 4; turn++) assert.ok(Math.abs(planDay(m, { ...f, turn }).reduce((n, b) => n + b.minutes, 0) - m) <= 2, `${m} min`);
  const all = [{ id: "a", level: "A1" as const }, { id: "b", level: "B1" as const }, { id: "c", level: "B2" as const }];
  assert.equal(nextUp(all, "B1", () => null)!.id, "b");
  assert.equal(nextUp(all, "B1", (id) => (id === "b" ? { ok: true, at: "2" } : null))!.id, "a");
  assert.equal(nextUp(all, "B1", (id) => ({ ok: true, at: id === "c" ? "1" : "2" }))!.id, "c");
});

test("guided session: starts, is found again, skips, ends with a summary", () => {
  const { p, l, langs, finish, db } = setup();
  const now = new Date();
  assert.deepEqual(p.overview(l.id).plans.map((x) => x.minutes), [5, 10, 15, 20, 30]);
  p.startDay(l.id, 5);
  let d = p.startDay(l.id, 20);
  assert.equal(d.minutes, 20, "another length while nothing is begun");
  assert.equal((db.prepare("SELECT COUNT(*) n FROM lang_days").get() as { n: number }).n, 1);
  assert.equal(d.blocks[0]!.kind, "cards");
  const first = p.block(d.id, 0, {});
  assert.equal(p.block(d.id, 0, {}).session!.id, first.session!.id);
  assert.equal(p.startDay(l.id, 5).id, d.id, "begun: it goes on");
  let s = first.session!;
  while (s.step) s = langs.answer(s.id, { position: s.position, grade: s.position === 0 ? 1 : 3 }).session;
  d = p.day(d.id);
  assert.equal(d.blocks[0]!.state, "done");
  assert.throws(() => p.block(d.id, 0, {}), /déjà/);
  assert.throws(() => p.block(d.id, 9, {}), /introuvable/);
  p.block(d.id, 1, { skip: true });
  for (let i = 2; i < d.blocks.length; i++) finish(p.block(d.id, i, {}).run!, (n) => n === 0);
  const sum = p.summary(d.id);
  assert.ok(sum.day.finished && sum.minutesSpent >= 1 && sum.total > sum.right);
  assert.equal(sum.day.blocks[1]!.state, "skipped");
  assert.ok(sum.words.length === 1 && sum.missed.length >= 1);
  const o = p.overview(l.id, now);
  assert.ok(o.day!.finished && o.streak === 1 && o.week.practised === 1 && o.week.minutes > 0);
  assert.deepEqual(o.goal, { days: 5, minutes: 50 });
  p.setGoal(l.id, { days: 3, minutes: 60 });
  assert.deepEqual(p.progress(l.id).goal, { days: 3, minutes: 60 });
  assert.ok(p.progress(l.id).skills.length >= 2);
  assert.notEqual(p.startDay(l.id, 5).id, d.id, "a second one the same day");
});

test("one's own texts: sentences, missing words, known cards", () => {
  const { p, l, langs, finish } = setup();
  langs.add(l.id, [{ term: "a zorble", translation: "un machin" }], "manual");
  const body = "The old gardener repaired the broken fence before breakfast. His neighbour watched from the kitchen window with interest.\nLater the zorble rolled slowly down the narrow garden path. Everybody laughed about that story during dinner.";
  const t = p.addText(l.id, "", body);
  assert.equal(t.title, "The old gardener repaired the broken");
  const full = p.text(l.id, t.id);
  assert.equal(full.paragraphs.length, 2);
  assert.equal(full.questions, 4);
  const z = full.paragraphs[1]![0]!.pieces.find((x) => x.t === "zorble")!;
  assert.equal(full.glosses[z.g!]!.translation, "un machin");
  assert.equal(finish(p.start(l.id, { kind: "reading", ref: t.id })).run.right, 4);
  assert.equal(p.texts(l.id)[0]!.best, 1);
  p.removeText(l.id, t.id);
  assert.throws(() => p.text(l.id, t.id), /introuvable/);
  assert.deepEqual(clozes("en", "x", "x", [{ text: "Too short." }]), []);
  assert.deepEqual(ownParagraphs("Hi. “Yes.” No…\n\nEnd").map((x) => x.length), [3, 1]);
});

test("languages without lessons still have cards, dictation and mistakes", () => {
  const { p, l, langs } = setup("it");
  assert.deepEqual(p.overview(l.id).content, { texts: 0, lessons: 0, verbs: 0, packs: 0, dialogues: 0, placement: false });
  assert.throws(() => p.startDay(l.id, 10), /Rien/);
  assert.throws(() => p.start(l.id, { kind: "dictation" }), /exemple/);
  langs.add(l.id, [{ term: "la casa", translation: "la maison", example: "La mia casa è molto piccola.", exampleTranslation: "Ma maison est très petite." }], "manual");
  assert.equal(p.start(l.id, { kind: "dictation" }).item!.heard, "La mia casa è molto piccola.");
  assert.deepEqual(p.startDay(l.id, 10).blocks.map((b) => b.kind), ["cards", "dictation"]);
});

test("packs: added once, first in line", () => {
  const { p, l, langs } = setup();
  const pack = p.packs(l.id)[0]!;
  const r = p.addPack(l.id, pack.id);
  assert.equal(r.added + r.duplicates, pack.words);
  assert.equal(p.packs(l.id)[0]!.have, pack.words);
  assert.equal(p.addPack(l.id, pack.id).added, 0);
  assert.equal(langs.start(l.id, { today: D }).step!.word.source, "import");
  assert.throws(() => p.addPack(l.id, "es-vida"), /introuvable/);
});

test("model: too slow is said in time, and its answer is kept for the next try", async () => {
  const w = new Waiting(30);
  let calls = 0;
  let done!: (s: string) => void;
  const run = () => (calls++, new Promise<string>((r) => (done = r)));
  await assert.rejects(w.ask("k", run), /réessaie/);
  done("hello");
  assert.equal(await w.ask("k", run), "hello");
  assert.equal(calls, 1);
  await assert.rejects(w.ask("bad", () => Promise.reject(new Error("down"))), /down/);
  assert.equal(await w.ask("bad", async () => "up"), "up");
});
