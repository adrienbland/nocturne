import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { extractWords, readTalk, talk } from "../src/services/learn-ai.js";
import { compareAnswer, compareOrder, diffLetters, distance } from "../src/services/learn-answer.js";
import { addDays, intervalFor, nextMemory, previewIntervals, retrievability, review, WEIGHTS } from "../src/services/learn-fsrs.js";
import { findGap, parseList } from "../src/services/learn-import.js";
import { Languages, starterDeck } from "../src/services/learn-languages.js";
import { planSession, requeue, shuffled, stepsFor, type Candidate } from "../src/services/learn-session.js";

const near = (a: number, b: number, e = 0.001) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

test("scheduler: the FSRS-6 curve and first answers", () => {
  assert.equal(WEIGHTS.length, 21);
  near(retrievability(0, 5), 1);
  near(retrievability(5, 5), 0.9);
  near(retrievability(37, 37), 0.9);
  assert.ok(retrievability(10, 5) < 0.9);
  assert.equal(intervalFor(12), 12);
  assert.equal(intervalFor(0.2), 1);
  assert.ok(intervalFor(10, 0.8) > 10);
  near(nextMemory(null, 0, 3).stability, 2.3065);
  near(nextMemory(null, 0, 1).difficulty, 6.4133);
  assert.ok(nextMemory(null, 0, 4).difficulty < nextMemory(null, 0, 3).difficulty);
});

test("scheduler: right answers lengthen, misses shorten, same-day answers barely move", () => {
  const m = { stability: 10, difficulty: 5 };
  const [again, hard, good, easy] = ([1, 2, 3, 4] as const).map((g) => nextMemory(m, 10, g));
  assert.ok(again!.stability < 10 && hard!.stability > 10 && good!.stability > hard!.stability && easy!.stability > good!.stability);
  assert.ok(again!.difficulty > 5 && easy!.difficulty < 5);
  // S × (1 + e^w8 (11−D) S^−w9 (e^(w10 (1−R)) − 1))
  near(good!.stability, 10 * (1 + Math.exp(1.8722) * 6 * 10 ** -0.1666 * (Math.exp(0.796 * 0.1) - 1)));
  // Remembering late teaches more than remembering early.
  assert.ok(nextMemory(m, 20, 3).stability > good!.stability);
  const same = nextMemory(m, 0, 3).stability;
  assert.ok(same >= 10 && same < good!.stability);

  let card = { stability: 0, difficulty: 0, dueOn: "2026-01-01", lastOn: null as string | null, reps: 0, lapses: 0 };
  const gaps: number[] = [];
  for (let i = 0; i < 4; i++) {
    const today = card.dueOn;
    card = review(card, 3, today);
    gaps.push((Date.parse(card.dueOn) - Date.parse(today)) / 86_400_000);
  }
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i]! > gaps[i - 1]!, gaps.join());
  const missed = review(card, 1, card.dueOn);
  assert.equal(missed.dueOn, addDays(card.dueOn, 1));
  assert.equal(missed.lapses, 1);
  assert.equal(review(missed, 1, missed.lastOn!).lapses, 1, "missed twice the same day is one lapse");
  const p = previewIntervals(card, card.dueOn);
  assert.ok(p[0] === 1 && p[1] < p[2] && p[2] < p[3]);
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
});

test("answers: accents, slips and articles are tolerated and shown", () => {
  const v = (g: string, e: string, code = "es") => {
    const c = compareAnswer(g, e, code);
    return `${c.verdict}/${c.note}`;
  };
  assert.equal(v("mañana", "mañana"), "exact/null");
  assert.equal(v("  Manana. ", "mañana"), "exact/accent");
  assert.equal(v("la mesa", "la mesa"), "exact/null");
  assert.equal(v("mesa", "la mesa"), "close/article");
  assert.equal(v("el mesa", "la mesa"), "close/article");
  assert.equal(v("der Strasse", "die Straße", "de"), "close/article");
  assert.equal(v("die Strasse", "die Straße", "de"), "exact/null");
  assert.equal(v("achieve", "to achieve", "en"), "exact/null");
  assert.equal(v("to acheive", "to achieve", "en"), "close/typo");
  assert.equal(v("dog", "cat", "en"), "wrong/null");
  assert.equal(v("cut", "cat", "en"), "wrong/null");
  assert.equal(v("", "to achieve", "en"), "wrong/null");
  assert.equal(v("colleague", "coworker / colleague", "en"), "exact/null");
  assert.equal(v("to address", "to address (an issue)", "en"), "exact/null");
  assert.equal(compareAnswer("strength", "strengths", "en", (w) => w === "strength").verdict, "wrong", "another word of the deck is not a slip");
  assert.equal(distance("recieve", "receive"), 1);
  assert.deepEqual(diffLetters("acheve", "achieve"), [
    { text: "ach", op: "same" },
    { text: "i", op: "missing" },
    { text: "eve", op: "same" },
  ]);
  assert.deepEqual(diffLetters("nino", "niño").map((d) => d.op), ["same", "accent", "same"]);
  assert.equal(compareOrder("we ship on friday", "We ship on Friday.").verdict, "exact");
  assert.equal(compareOrder("ship we on friday", "We ship on Friday.").verdict, "wrong");
});

test("import: CSV, TSV, semicolons, Anki's export", () => {
  assert.deepEqual(parseList("apple,pomme\nto run,courir\n").words, [
    { term: "apple", translation: "pomme" },
    { term: "to run", translation: "courir" },
  ]);
  assert.deepEqual(parseList('"hello, you";"salut ""toi""";"Hello, you!\nHow are you?"').words, [{ term: "hello, you", translation: 'salut "toi"', example: "Hello, you! How are you?" }]);
  const anki = parseList(
    '#separator:tab\n#html:true\n#notetype column:1\n#tags column:5\nBasic\t<b>der Hund</b>\tle chien\tDer Hund&nbsp;schläft.[sound:x.mp3]\ta1\nBasic\tleer\t\t\t\nBasic\tdie Katze\tle chat\t\t\n',
  );
  assert.deepEqual(anki, {
    words: [
      { term: "der Hund", translation: "le chien", example: "Der Hund schläft." },
      { term: "die Katze", translation: "le chat" },
    ],
    skipped: 1,
  });
  assert.equal(parseList("word;translation\nred;rouge").words.length, 1);
  assert.deepEqual(parseList("the cat - le chat\nthe dog - le chien").words[1], { term: "the dog", translation: "le chien" });
  assert.equal(findGap("to look into", "She looked at me."), "");
  assert.equal(findGap("to improve", "It improved a lot."), "improved");
  assert.equal(findGap("la mesa", "Una mesa grande."), "mesa");
  assert.equal(findGap("art", "The start."), "");
});

test("starter decks: enough cards, complete, no doubles, the gap is in the example", () => {
  for (const [code, min] of [["en", 250], ["es", 120], ["de", 120]] as const) {
    const deck = starterDeck(code);
    assert.ok(deck.length >= min, `${code}: ${deck.length}`);
    assert.equal(new Set(deck.map((w) => w.term.toLowerCase())).size, deck.length);
    for (const w of deck) {
      assert.ok(w.term && w.translation && w.example && w.exampleTranslation && w.gap, JSON.stringify(w));
      assert.ok(w.example!.includes(w.gap), w.term);
      assert.ok(!/[{}|]/.test(`${w.example}${w.exampleTranslation}`), w.term);
    }
  }
  // Nouns carry their article: a German capital in the middle of a card is a noun.
  for (const w of starterDeck("de")) if (/^[A-ZÄÖÜ]/.test(w.term) && w.term !== "Entschuldigung") assert.fail(w.term);
  assert.deepEqual(starterDeck("it"), []);
});

const cand = (id: string, o: Partial<Candidate> = {}): Candidate => ({ wordId: id, direction: "recognise", recall: 0.8, hasGap: true, exampleWords: 6, ...o });

test("session plan: fragile first, exercises alternate, one direction a day, new words practised", () => {
  const due = [cand("a", { recall: 0.9 }), cand("b", { recall: 0.5 }), cand("b", { direction: "produce", recall: 0.6 }), cand("c", { direction: "produce", recall: 0.7 })];
  const fresh = ["n1", "n2", "n3"].map((id) => cand(id));
  const plan = planSession(due, fresh, 5, { listening: true });
  assert.equal(plan.filter((s) => s.wordId === "b").length, 1);
  assert.ok(plan.findIndex((s) => s.wordId === "b") < plan.findIndex((s) => s.wordId === "a"));
  for (const id of ["n1", "n2", "n3"]) {
    const [first, second, ...more] = plan.map((s, i) => ({ ...s, i })).filter((s) => s.wordId === id);
    assert.ok(first!.isNew && first!.kind === "flashcard" && second!.practice && second!.i > first!.i && !more.length);
  }
  const many = planSession(Array.from({ length: 300 }, (_, i) => cand(`d${i}`, { direction: i % 2 ? "produce" : "recognise", recall: i / 300 })), fresh, 10, { listening: true });
  assert.equal(many.length, stepsFor(10));
  assert.deepEqual(new Set(many.map((s) => s.kind)), new Set(["flashcard", "listening", "type", "cloze", "order"]));
  assert.ok(many.some((s) => s.isNew), "reviews never crowd out new words altogether");
  assert.ok(planSession(due, fresh, 5).every((s) => s.kind !== "listening"), "no voice, no listening");
  assert.ok(planSession([cand("x", { direction: "produce", hasGap: false, exampleWords: 0 })], [], 5).every((s) => s.kind === "type"));
  assert.deepEqual(planSession([], [], 10), []);
});

test("a missed step comes back later, twice at most; shuffled words are never in order", () => {
  let steps = planSession(Array.from({ length: 10 }, (_, i) => cand(`d${i}`)), [], 5);
  const n = steps.length;
  steps = requeue(steps, 0);
  assert.equal(steps.length, n + 1);
  assert.ok(steps[5]!.again && steps[5]!.wordId === steps[0]!.wordId);
  steps = requeue(requeue(steps, 5), 5);
  assert.equal(steps.length, n + 2);
  for (let i = 0; i < 50; i++) assert.notEqual(shuffled("one two three").join(" "), "one two three");
  assert.deepEqual(shuffled("a b").join(" "), "b a");
});

test("a whole session: resumes, repeats misses, pays once, introduces the other direction later", () => {
  const db = openDatabase(":memory:");
  const langs = new Languages(db);
  const l = langs.create({ code: "es", name: "Espagnol", level: "A1", minutes: 5, newPerDay: 4 });
  assert.equal(l.fresh, 4);
  const day = "2026-03-02";
  let s = langs.start(l.id, { today: day });
  assert.equal(s.total, 8);
  const missedWord = s.step!.word.id;
  assert.ok(s.step!.isNew);
  s = langs.answer(s.id, { position: 0, grade: 1 }).session;
  assert.equal(s.total, 9);
  assert.throws(() => langs.answer(s.id, { position: 0, grade: 3 }), /déjà/);
  assert.equal(langs.start(l.id, { today: day }).id, s.id, "left and found again");
  assert.equal(langs.getSession(s.id).position, 1);
  let rpg = null;
  let practised = 0;
  while (s.step) {
    if (s.step.kind === "cloze") assert.equal(langs.check(s.id, s.position, s.step.word.gap).verdict, "exact");
    if (s.step.kind === "order") assert.equal(langs.check(s.id, s.position, s.step.word.example).verdict, "exact");
    if (s.step.practice) practised++;
    const r = langs.answer(s.id, { position: s.position, grade: 3 });
    s = r.session;
    rpg = r.rpg;
  }
  assert.ok(s.finished && practised === 4);
  assert.equal(s.answered, 9);
  assert.deepEqual(s.missed.map((w) => w.id), [missedWord]);
  assert.equal(rpg!.deltaXp, 30);
  assert.equal(langs.get(l.id, day).doneToday, true);
  assert.equal(langs.get(l.id, day).fresh, 0, "the day's new words are used up");
  assert.throws(() => langs.start(l.id, { today: day }), /Rien à revoir/);
  // More on demand, without a second payment.
  let extra = langs.start(l.id, { today: day, extra: 3 });
  let pay = null;
  while (extra.step) ({ session: extra, rpg: pay } = langs.answer(extra.id, { position: extra.position, grade: 3 }));
  assert.equal(pay, null);

  // Two days later the first words are due; once recognised, they are asked the other way.
  const later = addDays(day, 3);
  assert.ok(langs.get(l.id, later).due > 0);
  let t = langs.start(l.id, { today: later, listening: true });
  while (t.step) t = langs.answer(t.id, { position: t.position, grade: 3 }).session;
  const produce = db.prepare("SELECT COUNT(*) n, MIN(due_on) d FROM learn_cards WHERE direction = 'produce'").get() as { n: number; d: string };
  assert.ok(produce.n > 0);
  assert.equal(produce.d, addDays(later, 1));
  // Practice is not a review; the course flashcards are not touched.
  const reviews = db.prepare("SELECT COUNT(*) n FROM learn_reviews WHERE local_date = ?").get(day) as { n: number };
  assert.equal(reviews.n, 9 - 4 + 3);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM card_reviews").get() as { n: number }).n, 0);
  const p = langs.progress(l.id, new Date(`${later}T12:00:00`));
  assert.equal(p.practised, 2);
  assert.equal(p.retention, 1);
  assert.equal(p.forecast.length, 14);
  assert.equal(p.days.length, 182);
});

test("leeches leave the sessions and come back on demand; a deleted word is passed over", () => {
  const db = openDatabase(":memory:");
  const langs = new Languages(db);
  const l = langs.create({ code: "it", name: "Italien", level: "A1", minutes: 5, newPerDay: 5 });
  langs.add(l.id, [{ term: "il gatto", translation: "le chat", example: "Il gatto dorme." }, { term: "Il Gatto", translation: "doublon" }, { term: "la casa", translation: "la maison" }], "manual");
  assert.equal(langs.get(l.id).words, 2);
  const [w] = langs.words(l.id, { q: "gatto" }).words;
  assert.equal(w!.gap, "Il gatto");
  langs.removeWord(langs.words(l.id, { q: "casa" }).words[0]!.id);
  let day = "2026-01-01";
  for (let i = 0; i < 8 && !langs.get(l.id, day).leeches; i++) {
    let s = langs.start(l.id, { today: day });
    while (s.step) s = langs.answer(s.id, { position: s.position, grade: 1 }).session;
    day = addDays(day, 1);
  }
  assert.equal(langs.get(l.id, day).leeches, 1);
  assert.equal(langs.get(l.id, day).due, 0);
  assert.throws(() => langs.start(l.id, { today: day }), /Rien/);
  langs.updateWord(w!.id, { example: "Il mio gatto è nero.", resume: true });
  assert.equal(langs.get(l.id).due, 1);
  assert.equal(langs.words(l.id).words[0]!.gap, "gatto");
  const s = langs.start(l.id);
  langs.removeWord(w!.id);
  assert.equal(langs.getSession(s.id).step, null);
  langs.remove(l.id);
  assert.equal(langs.list().length, 0);
});

test("chat answers: checked field by field, asked again once, invented mistakes dropped", async () => {
  let n = 0;
  const words = await extractWords(
    async () => ({ model: "m", text: n++ ? '```json\n{"words":[{"term":"to ship","translation":"livrer","seen":"SHIPPED","exampleTranslation":"Nous avons livré."},{"term":"x"},{"term":"To ship","translation":"bis"},7]}\n```' : "sorry" }),
    "Anglais",
    "B1",
    "It works. We shipped\nit! Then we slept.",
    [],
  );
  assert.equal(n, 2);
  assert.deepEqual(words, [{ term: "to ship", translation: "livrer", example: "We shipped", exampleTranslation: "Nous avons livré." }]);
  await assert.rejects(talk(async () => ({ model: "m", text: "{}" }), "Anglais", "B1", "un café", []));
  const r = readTalk(
    {
      reply: "Nice! What did you do next?",
      corrections: [
        { wrong: "I have went", right: "I went", why: "passé simple", meaning: "je suis allé" },
        { wrong: "yesterday.", right: "Yesterday", why: "majuscule" },
        { wrong: "he don't", right: "he doesn't", why: "jamais dit" },
      ],
    },
    "I have went to the office yesterday",
  );
  assert.deepEqual(r!.corrections.map((c) => c.right), ["I went"]);
});
