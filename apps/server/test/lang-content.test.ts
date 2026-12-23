import assert from "node:assert/strict";
import { test } from "node:test";
import type { LangGloss } from "@nocturne/shared";
import { checkItem, type Item } from "../src/services/lang-check.js";
import { annotate, dialogues, dictable, filled, lessons, lookup, ownWords, packs, packWords, placement, texts, verbItem } from "../src/services/lang-content.js";
import { VERBS } from "../src/services/lang-verbs.js";
import { normalise } from "../src/services/learn-answer.js";

const CODES = ["en", "es", "de"];
const bag = (s: string) =>
  normalise(s.replace(/[.,!?¿¡]/g, ""))
    .split(" ")
    .sort()
    .join(" ");

test("content: every exercise has a right answer, and only its own", () => {
  const keys = new Set<string>();
  const check = (i: Item) => {
    assert.ok(!keys.has(i.key), `twice: ${i.key}`);
    keys.add(i.key);
    assert.ok(i.prompt && i.accept.length && i.accept.every(Boolean), i.key);
    for (const a of i.accept) assert.ok(checkItem(i, a).right, `${i.key}: ${a}`);
    if (i.kind === "choice") {
      assert.ok(i.options!.length >= 3 && new Set(i.options).size === i.options!.length, i.key);
      assert.equal(i.options![0], i.accept[0]);
      for (const o of i.options!.slice(1)) assert.ok(!checkItem(i, o).right, `${i.key}: ${o}`);
    }
    if (i.kind === "gap") {
      assert.equal(i.prompt.split("___").length, 2, i.key);
      for (const t of i.traps ?? []) assert.ok(!checkItem(i, t).right, `${i.key}: ${t} should be wrong`);
    }
    if (i.kind === "order") for (const a of i.accept) assert.equal(bag(a), bag(i.accept[0]!), i.key);
  };
  for (const code of CODES) {
    for (const l of lessons(code)) {
      assert.ok(l.title && l.lead && l.body.length >= 3 && l.items.length >= 6, l.id);
      assert.ok(l.body.some((b) => "example" in b), l.id);
      for (const b of l.body) if ("table" in b) assert.equal(new Set(b.table.map((r) => r.length)).size, 1, `${l.id}: uneven table`);
      l.items.forEach(check);
    }
    for (const t of texts(code)) {
      assert.ok(t.items.length >= 3, t.id);
      for (const s of t.paragraphs.flat()) assert.ok(s.text && s.translation, `${t.id}: ${s.text}`);
      t.items.forEach(check);
    }
    for (const d of dialogues(code)) {
      assert.ok(d.items.length >= 4 && d.scene, d.id);
      for (const i of d.items) assert.ok(i.heard && i.heardFrench, i.key);
      d.items.forEach(check);
    }
    const p = placement(code);
    assert.deepEqual([...new Set(p.map((i) => i.level))], ["A1", "A2", "B1", "B2", "C1"]);
    p.forEach(check);
    for (const level of ["A1", "A2", "B1", "B2"]) {
      assert.ok(texts(code).filter((t) => t.level === level).length >= 3, `${code} ${level}: texts`);
      assert.ok(lessons(code).filter((t) => t.level === level).length >= 3, `${code} ${level}: lessons`);
      assert.ok(texts(code).filter((t) => t.level === level).flatMap((t) => t.paragraphs.flat()).filter((s) => dictable(s.text)).length >= 6, `${code} ${level}: dictations`);
    }
  }
  assert.deepEqual([lessons("it"), texts("it"), placement("it"), packs("it")], [[], [], [], []]);
});

test("content: packs keep the word in its example, verbs have all their persons", () => {
  for (const code of CODES) {
    assert.ok(packs(code).length >= 2);
    for (const p of packs(code)) {
      const words = packWords(p.id)!;
      assert.ok(words.length >= 15, p.id);
      assert.equal(new Set(words.map((w) => w.term.toLowerCase())).size, words.length, p.id);
      for (const w of words) assert.ok(w.term && w.translation && w.exampleTranslation && w.gap && w.example.includes(w.gap), `${p.id}: ${w.term}`);
    }
    const seen = new Set<string>();
    VERBS[code]!.forEach((v, at) => {
      assert.ok(!seen.has(v.infinitive), v.infinitive);
      seen.add(v.infinitive);
      for (const t of v.tenses) {
        assert.equal(t.forms.length, { en: 1, es: 6, de: t.forms.length === 6 ? 6 : 4 }[code], `${v.infinitive} ${t.id}`);
        t.forms.forEach((f, i) => {
          const item = verbItem(code, at, t.id, i)!;
          for (const a of f.form.split("/")) assert.ok(checkItem(item, a).right, `${v.infinitive}: ${a}`);
          for (const x of item.traps!) assert.ok(!checkItem(item, x).right, `${v.infinitive}: ${x}`);
        });
      }
    });
  }
  assert.equal(packWords("nope"), null);
  assert.equal(filled("I like ___ dogs.", "(rien)"), "I like dogs.");
});

test("content: nearly every word of the texts has a meaning", () => {
  for (const code of CODES)
    for (const t of texts(code)) {
      const glosses: LangGloss[] = [];
      const pieces = t.paragraphs.flat().flatMap((s) => annotate(code, s, glosses, t.glosses).pieces);
      assert.equal(t.paragraphs.flat().map((s) => s.text).join(""), pieces.map((p) => p.t).join(""));
      const unknown = pieces.filter((p) => p.g === null && p.t[0] === p.t[0]!.toLowerCase()).map((p) => p.t);
      assert.ok(unknown.length <= 1, `${code} ${t.id}: ${unknown.join(", ")}`);
      for (const p of pieces) if (typeof p.g === "number") assert.ok(glosses[p.g]!.translation);
    }
});

test("content: set phrases, plural forms and one's own cards", () => {
  const glosses: LangGloss[] = [];
  const s = annotate("en", { text: "She gave it up.", translation: "" }, glosses, [{ words: "gave up", term: "to give up", translation: "abandonner" }]);
  assert.deepEqual(s.pieces.filter((p) => p.g !== undefined && p.g !== null && glosses[p.g]!.term === "to give up").map((p) => p.t), ["gave", "up"]);
  assert.equal(lookup("en", "zorbles"), null);
  const own = ownWords("en", [{ term: "a zorble", translation: "un machin", gap: "" }]);
  assert.equal(lookup("en", "Zorbles", own)?.translation, "un machin");
});

test("answers: accents, slips, contractions, grammar mistakes", () => {
  const gap = (accept: string[], traps: string[] = []): Item => ({ key: "k", kind: "gap", prompt: "___", accept, traps, from: "" });
  const v = (i: Item, g: string) => ((c) => `${c.right}/${c.note}`)(checkItem(i, g));
  assert.equal(v(gap(["habló"]), "hablo"), "true/accent");
  assert.equal(v(gap(["habló"], ["hablo"]), "hablo"), "false/null");
  assert.equal(v(gap(["does not work"]), "doesn't work"), "true/null");
  assert.equal(v(gap(["He is"]), "  he IS. "), "true/null");
  assert.equal(v(gap(["thought"]), "thuoght"), "true/typo");
  assert.equal(v(gap(["remembered"]), "rememberd"), "false/null", "the ending is the grammar");
  assert.equal(v(gap(["remembered"]), "rememmbered"), "true/typo");
  assert.equal(v(gap(["weiß"]), "weiss"), "true/null");
  assert.equal(v(gap(["is"]), ""), "false/null");
  const order: Item = { key: "k", kind: "order", prompt: "", accept: ["Where do you live?"], from: "" };
  assert.ok(checkItem(order, "where do you live").right);
  assert.ok(!checkItem(order, "Where you do live").right);
});

test("dictation: shows what was missed, and forgives one word in eight", () => {
  const d = (s: string): Item => ({ key: "k", kind: "dictation", prompt: "", heard: s, accept: [s], from: "" });
  const s = "The train leaves at nine every morning.";
  assert.deepEqual(checkItem(d(s), "the train leaves at nine every morning").diff, []);
  const one = checkItem(d(s), "The train leave at nine every morning");
  assert.ok(one.right && one.note === "typo");
  assert.ok(one.diff.some((p) => p.op !== "same"));
  assert.ok(!checkItem(d(s), "The train at nine morning").right);
  assert.ok(!checkItem(d(s), "").right);
  const missing = checkItem(d("El café está frío hoy"), "El cafe esta frio hoy");
  assert.ok(missing.right && missing.note === "accent");
});
