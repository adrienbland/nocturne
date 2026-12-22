import assert from "node:assert/strict";
import { test } from "node:test";
import { accuracy, backspace, backspaceWord, curve, finished, newRun, rightChars, type } from "../../web/src/components/learn/typing/engine.js";
import { canType, COLOURS, FINGERS, fingerOf, HOME, KEY, KEYS, strokesFor, WIDTH, zoneOf } from "../../web/src/components/learn/typing/keyboard.js";
import { currentLesson, freeText, learnedAt, LESSONS, lessonText, random, weaknesses, weakText } from "../../web/src/components/learn/typing/lessons.js";
import { LightSender, picture } from "../../web/src/components/learn/typing/lights.js";
import { SNIPPETS } from "../../web/src/components/learn/typing/snippets.js";
import { EN_SENTENCES, EN_WORDS, FR_SENTENCES, FR_WORDS } from "../../web/src/components/learn/typing/words.js";
import { openDatabase } from "../src/db/database.js";
import { badRun, metrics, saveRun, setFingers, typingOverview, typingSummary } from "../src/services/learn-typing.js";

test("finger map: every AZERTY key has one finger, rows are as wide as each other", () => {
  assert.equal(new Set(KEYS.map((k) => k.code)).size, KEYS.length);
  for (const k of KEYS) assert.ok(FINGERS.includes(k.finger), k.code);
  for (let r = 0; r < 5; r++) assert.equal(KEYS.filter((k) => k.row === r).reduce((n, k) => n + k.w, 0), r === 2 ? WIDTH - 1.25 : WIDTH, `row ${r}`); // Enter comes down on the third row
  for (const c of [
    ..."²&é\"'(-è_çà)=azertyuiop^$qsdfghjklmù*<wxcvbn,;:!",
    ..."1234567890°+AZERTYUIOP£QSDFGHJKLM%µ>WXCVBN?./§",
    ..."~#{[|`\\@]}€",
  ])
    if (c !== "^") assert.equal(strokesFor(c).length, 1, c);
  // Each hand keeps its side, each finger rests on its own key.
  const hand = (c: string) => fingerOf(c)![0];
  for (const c of "azertqsdfgwxcvb") assert.equal(hand(c), "l", c);
  for (const c of "yuiophjklmn") assert.equal(hand(c), "r", c);
  for (const f of FINGERS) assert.equal(f === "lt" ? "rt" : f, KEY.get(HOME[f])!.finger);
  assert.equal(new Set(FINGERS.filter((f) => f[1] !== "t").map((f) => COLOURS[f].screen)).size, 8);
  assert.equal(new Set(FINGERS.filter((f) => f[1] !== "t").map((f) => COLOURS[f].led)).size, 8);
});

test("strokes: opposite Shift, AltGr with the thumb, dead keys in two strokes", () => {
  assert.deepEqual(strokesFor("A"), [{ code: "KeyQ", finger: "lp", hold: "ShiftRight" }]);
  assert.deepEqual(strokesFor("P"), [{ code: "KeyP", finger: "rp", hold: "ShiftLeft" }]);
  assert.deepEqual(strokesFor("{"), [{ code: "Digit4", finger: "li", hold: "AltRight" }]);
  assert.deepEqual(strokesFor("ê").map((s) => s.code), ["BracketLeft", "KeyE"]);
  assert.deepEqual(strokesFor("ï")[0], { code: "BracketLeft", finger: "rp", hold: "ShiftLeft" });
  assert.deepEqual(strokesFor("^"), [{ code: "Digit9", finger: "rr", hold: "AltRight" }]);
  assert.deepEqual(strokesFor("œ"), []);
  assert.deepEqual(strokesFor("ñ"), []);
});

test("everything offered can be typed on this keyboard", () => {
  for (const w of [...FR_WORDS, ...EN_WORDS]) assert.ok(canType(w), w);
  for (const s of [...FR_SENTENCES, ...EN_SENTENCES, ...Object.values(SNIPPETS).flat()]) assert.ok(canType(s), s);
  assert.ok(Object.values(SNIPPETS).every((l) => l.length >= 4));
});

test("lessons: never a letter not learnt yet, always the new ones, real words when possible", () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  const all = LESSONS.flatMap((l) => [...l.keys]);
  assert.equal(new Set(all).size, all.length, "a key is taught once");
  LESSONS.forEach((l, i) => {
    const may = learnedAt(i);
    for (let seed = 1; seed <= 25; seed++) {
      const text = lessonText(i, seed);
      for (const c of text) assert.ok(may.has(c), `${l.id}: "${c}" in ${text}`);
      for (const c of l.keys) assert.ok(text.includes(c), `${l.id} (${seed}) lacks ${c}: ${text}`);
      assert.ok(text.length >= 120 && text.length <= 330, `${l.id}: ${text.length}`);
      assert.ok(!/ {2}|^ | $/.test(text), l.id);
    }
    if (l.kind === "words" && l.part !== "bottom") {
      const words = lessonText(i, 7).split(" ").filter((w) => FR_WORDS.includes(w));
      assert.ok(words.length >= 8, `${l.id}: ${words.length} words`);
    }
  });
  assert.equal(lessonText(6, 42), lessonText(6, 42));
  assert.notEqual(lessonText(6, 42), lessonText(6, 43));
  assert.equal(currentLesson(new Set()), 0);
  assert.equal(currentLesson(new Set(["fj", "dk"])), 2);
});

test("weak spots: missed and slow keys come back more often", () => {
  const stat = (key: string, hits: number, misses: number, ms: number) => ({ key, hits, misses, ms: ms * hits, timed: hits });
  const keys = [stat("e", 100, 1, 200), stat("a", 100, 1, 210), stat("p", 40, 20, 220), stat("v", 40, 0, 800), stat("z", 1, 2, 900)];
  const w = weaknesses(keys);
  assert.deepEqual(w.slice(0, 2).map((x) => x.key).sort(), ["p", "v"]);
  assert.ok(!w.some((x) => x.key === "z"), "too few strokes to tell");
  const share = (text: string) => [...text].filter((c) => c === "p" || c === "v").length / text.length;
  const weak = weakText(keys, [], FR_WORDS, 200, random(3));
  assert.equal(weak.split(" ").length, 200);
  assert.ok(share(weak) > 2 * share(freeText(FR_WORDS, null, 200, random(3))));
  assert.equal(weakText([], [], FR_WORDS, 20, random(1)).split(" ").length, 20);
});

test("engine: figures, corrections, stop on error, word deletion", () => {
  const run = newRun("le chat");
  let t = 0;
  for (const c of "lx") type(run, c, (t += 200));
  assert.equal(accuracy(run), 50);
  backspace(run);
  for (const c of "e chat") type(run, c, (t += 200));
  assert.ok(finished(run));
  assert.equal(run.strokes, 8);
  assert.equal(run.right, 7);
  assert.equal(rightChars(run), 7);
  assert.deepEqual(run.keys.get("e"), { key: "e", hits: 1, misses: 1, ms: 0, timed: 0 });
  assert.equal(run.keys.get("h")!.ms, 200);
  assert.ok(run.pairs.has("ch") && !run.pairs.has("e "));
  assert.equal(type(run, "x", t), false);
  assert.equal(run.strokes, 8, "nothing counts after the end");

  const w = newRun("un deux trois");
  for (const c of "un deux ") type(w, c, 1);
  backspaceWord(w);
  assert.equal(w.typed.join(""), "un ");

  const s = newRun("ab");
  assert.equal(type(s, "x", 0, { stopOnError: true }), false);
  assert.equal(s.typed.length, 0);
  assert.ok(s.blocked);
  type(s, "a", 10, { stopOnError: true });
  assert.ok(!s.blocked && s.typed.length === 1);
});

test("engine: code indentation comes and goes by itself", () => {
  const run = newRun("a:\n    b");
  for (const c of "a:\n") type(run, c, 1, { autoIndent: true });
  assert.equal(run.typed.length, 7);
  assert.equal(rightChars(run), 3);
  backspace(run, { autoIndent: true });
  assert.equal(run.typed.join(""), "a:");
  for (const c of "\nb") type(run, c, 1, { autoIndent: true });
  assert.ok(finished(run));
  backspace(run, { autoIndent: true });
  assert.equal(run.typed.length, 7, "a letter goes alone");
});

test("curve: one point a second, in words per minute", () => {
  const c = curve(Array.from({ length: 50 }, (_, i) => i * 100), 5000);
  assert.deepEqual(c, [120, 120, 120, 120, 120]);
});

test("lights: the picture follows the mode, zones get one colour each", () => {
  const per = { perKey: true };
  assert.equal(picture("fingers", per, null, new Set()).keys.KeyF, COLOURS.li.led);
  const guide = picture("guide", per, strokesFor("A")[0]!, new Set());
  assert.equal(guide.keys.KeyQ, COLOURS.lp.led);
  assert.equal(guide.keys.ShiftRight, COLOURS.rp.led);
  assert.notEqual(guide.keys.KeyF, COLOURS.li.led);
  assert.deepEqual(Object.keys(picture("progress", per, null, new Set(["KeyF", "KeyJ"])).keys).sort(), ["KeyF", "KeyJ"]);
  const z = picture("guide", { perKey: false }, strokesFor("p")[0]!, new Set());
  for (const k of KEYS.filter((k) => k.code !== "Fn")) assert.equal(z.keys[k.code] === COLOURS.rp.led, zoneOf(k.code) === zoneOf("KeyP"));
  for (const c of Object.values(guide.keys)) assert.match(c, /^#[0-9a-f]{6}$/);
});

test("lights: latest picture only, spaced out, given back on failure", async () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const sent: string[] = [];
  let restored = 0;
  let failed = 0;
  const s = new LightSender({ put: async (b) => (sent.push(b), wait(5)), restore: () => restored++, failed: () => failed++ }, 40);
  for (let i = 0; i < 50; i++) s.show({ keys: { KeyA: `#0000${String(i).padStart(2, "0")}` }, base: "#000000" });
  await wait(20);
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /#000049/);
  s.show({ keys: {}, base: "#111111" });
  s.show({ keys: {}, base: "#222222" });
  await wait(80);
  assert.equal(sent.length, 2);
  assert.match(sent[1]!, /#222222/);
  s.rest();
  assert.equal(restored, 1);
  s.stop();
  s.show({ keys: {}, base: "#333333" });
  await wait(60);
  assert.equal(sent.length, 2);

  const bad = new LightSender({ put: async () => Promise.reject(new Error("down")), restore: () => restored++, failed: () => failed++ }, 1);
  bad.show({ keys: {}, base: "#000000" });
  await wait(20);
  assert.equal(failed, 1);
  assert.equal(restored, 2);
});

const input = (o: object = {}) => ({
  mode: "text" as const,
  lang: "fr",
  goal: "60s",
  typed: 220,
  correct: 210,
  chars: 200,
  durationMs: 60_000,
  curve: [40, 44, 40, 44],
  keys: [{ key: "e", hits: 20, misses: 2, ms: 4000, timed: 18 }],
  pairs: [{ key: "es", hits: 5, misses: 0, ms: 900, timed: 5 }],
  ...o,
});

test("statistics: speed, accuracy, consistency, impossible runs", () => {
  assert.deepEqual(metrics(input()), { wpm: 40, raw: 44, accuracy: 95.5, consistency: 95 });
  assert.equal(badRun(input()), null);
  assert.ok(badRun(input({ correct: 230 })));
  assert.ok(badRun(input({ durationMs: 2000 })));
  assert.ok(badRun(input({ mode: "course" })));
});

test("runs: records, lessons, XP once a day, key statistics added up", () => {
  const db = openDatabase(":memory:");
  const day1 = new Date("2026-03-02T10:00:00");
  const day2 = new Date("2026-03-03T10:00:00");
  const a = saveRun(db, input(), day1);
  assert.equal(a.previousBest, null);
  assert.equal(a.record, false, "a first run is not a record");
  assert.equal(a.rpg?.deltaXp, 20);
  const b = saveRun(db, input({ chars: 205 }), day1);
  assert.equal(b.record, true);
  assert.equal(b.previousBest, 40);
  assert.equal(b.rpg, null);
  assert.equal(saveRun(db, input({ goal: "30s", durationMs: 30_000, chars: 90 }), day2).record, false);
  // Fast but wrong is no record.
  assert.equal(saveRun(db, input({ typed: 400, correct: 300, chars: 300 }), day2).record, false);

  const l = saveRun(db, input({ mode: "course", lesson: "fj", lang: undefined, goal: "lesson", typed: 100, correct: 94, chars: 94 }), day2);
  assert.equal(l.passed, false);
  assert.equal(saveRun(db, input({ mode: "course", lesson: "fj", lang: undefined, goal: "lesson", typed: 100, correct: 95, chars: 95 }), day2).passed, true);
  assert.equal(saveRun(db, input({ mode: "course", lesson: "fj", lang: undefined, goal: "lesson", typed: 100, correct: 99, chars: 99 }), day2).passed, false);

  assert.equal(setFingers(db, a.run.id, 2)!.fingers, 2);
  assert.equal(setFingers(db, b.run.id, 1)!.fingers, 1);
  assert.equal(setFingers(db, "nope", 1), null);

  const o = typingOverview(db, day2);
  assert.deepEqual(o.lessons, [{ id: "fj", passed: true, runs: 3, bestAccuracy: 99, bestWpm: 19.8 }]);
  assert.equal(o.streak, 2);
  assert.equal(o.today.runs, 5);
  assert.equal(o.days.length, 2);
  assert.equal(o.keys.find((k) => k.key === "e")!.hits, 140);
  assert.equal(o.pairs[0]!.key, "es");
  assert.equal(o.bests.find((x) => x.goal === "60s")!.wpm, 41);
  assert.deepEqual(o.fingers, { answered: 2, kept: 0.75 });
  const s = typingSummary(db, day2);
  assert.equal(s.bestWpm, 41);
  assert.equal(s.runsToday, 5);
});
