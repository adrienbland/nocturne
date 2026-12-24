import assert from "node:assert/strict";
import { test } from "node:test";
import { accuracy, backspace, backspaceWord, curve, finished, newRun, rightChars, type } from "../../web/src/components/learn/typing/engine.js";
import { canType, COLOURS, FINGERS, fingerOf, HOME, KEY, KEYS, strokesFor, WIDTH, zoneOf } from "../../web/src/components/learn/typing/keyboard.js";
import { currentLesson, freeText, learnedAt, LESSONS, lessonText, random, weaknesses, weakText } from "../../web/src/components/learn/typing/lessons.js";
import { frame } from "../src/services/lights.js";
import { colourOf } from "../../web/src/components/lights/render.js";
import { effectOf, milestone, picture } from "../../web/src/components/learn/typing/lights.js";
import { book, BOOK_IDS, BOOKS } from "../../web/src/components/learn/typing/books.js";
import { needsRest, practise, type Stretch } from "../../web/src/components/learn/typing/rest.js";
import { fingersBefore, fingerWeeks, pairMap, reach } from "../../web/src/components/learn/typing/progress.js";
import { climb, fingerText, GAMES, LETTERS_KNOWN, makePlan, numberText, onBeat, ownCode, ownText, pairText, sessionSteps, slowPairs, spoken, stepSpec, survival, weakestFinger } from "../../web/src/components/learn/typing/plans.js";
import { SNIPPETS } from "../../web/src/components/learn/typing/snippets.js";
import { EN_SENTENCES, EN_WORDS, FR_SENTENCES, FR_WORDS } from "../../web/src/components/learn/typing/words.js";
import { openDatabase } from "../src/db/database.js";
import { badRun, longestStreak, metrics, saveRun, setFingers, setTypingGoals, typingOverview, typingProgress, typingSummary } from "../src/services/learn-typing.js";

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

test("lights: what answers a stroke", () => {
  const h = { ok: true, code: "KeyF", want: "KeyF", word: false, combo: 3 };
  assert.equal(effectOf(h), null);
  const red = effectOf({ ...h, ok: false, want: "KeyG", combo: 0 }) as { flash: { keys: string[] } };
  assert.ok(red.flash.keys.includes("KeyF") && !red.flash.keys.includes("KeyG"));
  assert.deepEqual((effectOf({ ...h, word: true }) as typeof red).flash.keys, ["Space"]);
  assert.equal((effectOf({ ...h, combo: 50, word: true }) as unknown as { wave: { from: string } }).wave.from, "KeyF");
  assert.deepEqual([19, 20, 50, 99, 100, 150, 200].filter(milestone), [20, 50, 100, 200]);
});

test("lights: the screen draws what the laptop shows", () => {
  const p = picture("fingers", { perKey: true }, null, new Set());
  for (const e of [{ flash: { color: "#ff0000", ms: 200, keys: ["KeyA"] } }, { wave: { color: "#ffffff", ms: 900, from: "KeyF" } }, { wave: { color: "#ffb400", ms: 900 } }])
    for (const at of [0, 60, 300, 700]) {
      const there = frame(p, e, at);
      for (const k of KEYS.filter((k) => k.code !== "Fn")) assert.equal(colourOf(k.code, p, e, at), there.keys[k.code] ?? there.base, `${k.code} ${at}`);
    }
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

const SRC = { keys: [], pairs: [], bests: [] };

test("games: every one gives a text that can be typed, in both languages", () => {
  for (const game of GAMES)
    for (const lang of ["fr", "en"] as const)
      for (let seed = 1; seed < 20; seed++) {
        const p = makePlan({ kind: "game", game, lang }, seed, SRC);
        assert.ok(canType(p.text) && p.text.length > 60 && !/ {2}/.test(p.text), `${game} ${lang}`);
        for (const s of p.says ?? []) assert.equal([...p.text].slice(s.at, s.at + s.text.length).join(""), s.text);
      }
  assert.equal(makePlan({ kind: "game", game: "dictation", lang: "fr" }, 3, SRC).says!.length, 4);
  assert.equal(spoken("Qu'est-ce que c'est ? Rien - ou presque."), "qu'est-ce que c'est rien ou presque");
  // The ghost runs at one's record on a real length, never at a sprint of 15 seconds.
  const best = (goal: string, wpm: number) => ({ mode: "text" as const, lang: "fr", goal, wpm, score: wpm, accuracy: 95, date: "2026-01-01" });
  assert.equal(makePlan({ kind: "game", game: "ghost", lang: "fr" }, 1, { ...SRC, bests: [best("15s", 60), best("60s", 41)] }).pace, 41);
});

test("survival gives less and less time; the beat is counted either side", () => {
  assert.equal(survival(0), 12_000);
  assert.ok(survival(1) - survival(0) > survival(201) - survival(200));
  assert.equal(onBeat([0, 510, 990, 1250], 500), 75);
  assert.equal(onBeat([], 500), 0);
});

test("one finger: its letters come up more than in ordinary words", () => {
  const share = (s: string, f: string) => [...s].filter((c) => fingerOf(c) === f).length / s.length;
  const plain = freeText(FR_WORDS, null, 300, random(1));
  for (const f of FINGERS.filter((x) => x[1] !== "t")) {
    const text = fingerText(f, FR_WORDS, 60, random(4));
    assert.equal(text.split(" ").length, 60, f);
    assert.ok(share(text, f) > share(plain, f) * 1.2, f);
  }
});

test("one's own text: made typable, cut at a word", () => {
  assert.equal(ownText("L’œuvre…\n\n  “oui” – 你好 non"), 'L\'oeuvre... "oui" - non');
  const long = ownText("mot ".repeat(2000));
  assert.ok(long.length <= 2000 && long.endsWith("mot"));
});

test("session: lessons until the letters are known, then a bit of everything", () => {
  for (const m of [5, 10, 15] as const) {
    assert.ok(sessionSteps(m, 3, true).every((s) => s === "lesson" || s === "review"));
    assert.equal(sessionSteps(m, 0, true)[0], "lesson");
    assert.ok(sessionSteps(m, LETTERS_KNOWN, true).includes("sentences"));
  }
  assert.ok(!sessionSteps(15, LETTERS_KNOWN, false).includes("dictation"));
  const o = { keys: [], code: "js" as const, tempo: 120 };
  for (let current = 0; current < LESSONS.length; current++)
    for (let seed = 0; seed < 5; seed++) {
      const r = stepSpec("review", { ...o, current, passed: current, seed });
      assert.ok(r.kind === "lesson" && r.index >= 0 && (current === 0 || r.index < current));
    }
  assert.equal(stepSpec("lesson", { ...o, current: LESSONS.length - 1, passed: LESSONS.length, seed: 1 }).kind, "weak");
  assert.equal(weakestFinger([{ key: "e", hits: 30, misses: 9, ms: 0, timed: 0 }, { key: "j", hits: 50, misses: 1, ms: 0, timed: 0 }]), "lm");
});

test("the records of the games won by length count characters", () => {
  const db = openDatabase(":memory:");
  const run = (chars: number, durationMs: number) => saveRun(db, { mode: "perfect", goal: "perfect", lang: "fr", typed: chars + 1, correct: chars, chars, durationMs, curve: [], keys: [], pairs: [] });
  assert.equal(run(80, 20_000).previousBest, null);
  // Faster but shorter: no record.
  assert.equal(run(40, 5_000).record, false);
  const r = run(120, 60_000);
  assert.equal(r.previousBest, 80);
  assert.equal(r.record, true);
  assert.equal(typingOverview(db).bests[0]!.score, 120);
  assert.equal(typingSummary(db).bestWpm, null);
});

test("books: every passage can be typed as it is", () => {
  for (const id of BOOK_IDS)
    BOOKS[id].parts.forEach((text, part) => {
      assert.ok(canType(text) && !/ {2}| \n|\n /.test(text) && text.length > 60, `${id} ${part}`);
      const p = makePlan({ kind: "book", book: id, part }, 1, SRC);
      assert.equal(p.text, text);
      assert.match(p.goal, /^[a-z0-9-]{1,40}$/);
    });
  assert.equal(book("nope"), undefined);
});

test("one's own code: lines and indentation kept, margin and tabs removed", () => {
  assert.equal(ownCode("\n\t\tif (a) {\r\n\t\t\treturn “x”;  \r\n\t\t}\n\n\n\n\t\tb();\n"), 'if (a) {\n    return "x";\n}\n\nb();');
  assert.equal(ownCode(""), "");
  assert.ok(ownCode("let a = 1;\n".repeat(1000)).length <= 1500);
});

test("pairs: the slow ones first, then the usual ones; every word holds its pair", () => {
  const k = (key: string, ms: number, misses = 0) => ({ key, hits: 20, misses, ms: ms * 20, timed: 20 });
  const stats = [k("es", 100), k("le", 110), k("qu", 400), k("ou", 120), k("Ab", 900), k("e.", 900)];
  assert.equal(slowPairs(stats, "fr")[0], "qu");
  assert.ok(!slowPairs(stats, "fr").includes("Ab"));
  assert.deepEqual(slowPairs([], "en", 2), ["th", "he"]);
  const words = pairText(["qu", "es"], FR_WORDS, 12, random(3)).split(" ");
  assert.equal(words[0], "ququ");
  assert.ok(words.slice(0, 6).every((w) => w.includes("qu")) && words.slice(6).every((w) => w.includes("es")));
  const m = pairMap(stats);
  assert.equal(m.median, 120);
  assert.equal(m.pairs.size, 4);
});

test("numbers can be typed, in both languages", () => {
  for (const lang of ["fr", "en"] as const) for (let s = 0; s < 30; s++) assert.ok(canType(numberText(lang, 40, random(s))));
});

test("climb: the caret behind speeds up, and catches up when it says", () => {
  const c = climb(50);
  for (const right of [0, 40, 200, 900]) assert.ok(Math.abs(c.chase(c.limit(right)) - right) < 0.01, String(right));
  assert.ok(c.chase(0) < 0 && c.limit(0) > 3000);
  // At the record's speed one lasts more than a minute, at half of it much less.
  const lasts = (wpm: number) => {
    let ms = 0;
    while (c.chase(ms) < (wpm * 5 * ms) / 60_000) ms += 100;
    return ms;
  };
  assert.ok(lasts(50) > 60_000 && lasts(25) < 30_000);
});

test("memory: each sentence starts where it says", () => {
  const p = makePlan({ kind: "game", game: "memory", lang: "fr" }, 5, SRC);
  assert.equal(p.recall!.length, 5);
  for (const at of p.recall!) assert.ok(at === 0 || (p.text[at - 1] === " " && /\p{Lu}/u.test(p.text[at]!)));
});

test("rest: offered after a long stretch or when mistakes climb, never after a break", () => {
  let s: Stretch | null = null;
  let now = 0;
  const run = (acc: number, pause = 5_000) => ((now += pause + 60_000), (s = practise(s, now, 60_000, acc)));
  for (const a of [97, 98, 97]) run(a);
  assert.equal(needsRest(s), null);
  for (const a of [92, 91, 92]) run(a);
  assert.equal(needsRest(s)!.why, "tired");
  run(95, 10 * 60_000);
  assert.equal(needsRest(s), null);
  for (let i = 0; i < 12; i++) run(96);
  assert.equal(needsRest(s)!.why, "long");
});

test("reach: a straight line, or a plain word when there is none", () => {
  const w = (i: number, wpm: number | null) => ({ week: `2026-0${i < 4 ? 6 : 7}-${String(i < 4 ? 1 + i * 7 : (i - 4) * 7 + 6).padStart(2, "0")}`, runs: 1, minutes: 10, wpm, accuracy: 95 });
  assert.equal(reach([w(0, 30), w(1, 31)], 50).state, "few");
  assert.equal(reach([w(0, 50)], 50).state, "done");
  assert.equal(reach([w(0, 30), w(1, 30), w(2, 30)], 50).state, "flat");
  const r = reach([w(0, 30), w(1, 32), w(2, null), w(3, 36)], 40);
  // Two words more a week, four to go: two weeks after 22 June.
  assert.deepEqual(r, { state: "on", date: "2026-07-06", gain: 2 });
});

test("progress: weeks from Monday, real texts for the speed, fingers held against the month before", () => {
  const db = openDatabase(":memory:");
  const now = new Date("2026-07-01T12:00:00"); // a Wednesday
  const run = (day: string, mode: "text" | "weak", chars: number, ms = 100) =>
    saveRun(db, { mode, goal: "60s", lang: "fr", typed: chars, correct: chars, chars, durationMs: 60_000, curve: [], keys: [{ key: "e", hits: 40, misses: 2, ms: 40 * ms, timed: 40 }], pairs: [] }, new Date(`${day}T12:00:00`));
  run("2025-01-01", "text", 100);
  run("2026-05-17", "text", 150, 200); // a Sunday
  run("2026-05-18", "text", 200, 200); // the Monday after
  run("2026-06-29", "weak", 50);
  run("2026-07-01", "weak", 60);
  const p = typingProgress(db, now);
  assert.deepEqual(p.weeks.map((w) => [w.week, w.runs, w.wpm]), [["2026-05-11", 1, 30], ["2026-05-18", 1, 40], ["2026-06-29", 2, null]]);
  assert.equal(p.total.runs, 5);
  assert.equal(p.total.chars, 560);
  assert.equal(p.total.since, "2025-01-01");
  assert.equal(p.days.length, 4);
  assert.deepEqual(fingerWeeks(p.keys, "lm").map((w) => Math.round(w.ms!)), [200, 200, 100]);
  assert.equal(fingersBefore(p.keys, now.getTime()).get("lm"), 200);
  assert.equal(longestStreak(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-05"]), 3);
  assert.equal(longestStreak([]), 0);
  assert.deepEqual(setTypingGoals(db, { wpm: 60 }), { minutes: 10, wpm: 60 });
  assert.deepEqual(typingOverview(db, now).goals, { minutes: 10, wpm: 60 });
});
