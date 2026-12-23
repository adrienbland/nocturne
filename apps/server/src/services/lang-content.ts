import type { LangBlockText, LangGloss, LangSentence, LearnLevel } from "@nocturne/shared";
import type { Item } from "./lang-check.js";
import { DIALOGUES } from "./lang-dialogues.js";
import { DE_GRAMMAR } from "./lang-grammar-de.js";
import { EN_GRAMMAR } from "./lang-grammar-en.js";
import { ES_GRAMMAR } from "./lang-grammar-es.js";
import { PACKS } from "./lang-packs.js";
import { PLACEMENT } from "./lang-placement.js";
import { DE_TEXTS } from "./lang-texts-de.js";
import { EN_TEXTS } from "./lang-texts-en.js";
import { ES_TEXTS } from "./lang-texts-es.js";
import { VERBS } from "./lang-verbs.js";
import { GLOSSES } from "./lang-words.js";
import { starterDeck } from "./learn-languages.js";

/** Reads the written lessons, texts and dialogues. Everything is parsed once, when first asked for. */

export interface Lesson {
  id: string;
  level: LearnLevel;
  title: string;
  lead: string;
  body: LangBlockText[];
  items: Item[];
}
export interface Text {
  id: string;
  level: LearnLevel;
  title: string;
  french: string;
  paragraphs: { text: string; translation: string }[][];
  glosses: { words: string; term: string; translation: string }[];
  items: Item[];
}
export interface Dialogue {
  id: string;
  level: LearnLevel;
  title: string;
  scene: string;
  items: Item[];
}

const once = <T>(make: (code: string) => T) => {
  const kept = new Map<string, T>();
  return (code: string): T => {
    if (!kept.has(code)) kept.set(code, make(code));
    return kept.get(code)!;
  };
};
const split = (s: string) =>
  s
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
/** "# id|level|title|lead" and the lines under it. */
const sections = (source: string) =>
  source
    .trim()
    .split(/^# /m)
    .filter(Boolean)
    .map((s) => {
      const [head, ...lines] = s.split("\n");
      const [id, level, title, lead] = head!.split("|") as [string, LearnLevel, string, string];
      return { id, level, title, lead, lines };
    });

/** "I ___ here. (live)": the last brackets are the hint. */
const withHint = (s: string) => {
  const m = /^(.*\S)\s*\(([^()]*)\)$/.exec(s);
  return m && m[1]!.includes("___") ? { prompt: m[1]!, hint: m[2]! } : { prompt: s, hint: "" };
};
const filled = (prompt: string, answer: string) => prompt.replace("___", /^\((?:rien)\)$/i.test(answer) ? "" : answer).replace(/\s+/g, " ").trim();

const GRAMMAR: Record<string, string> = { en: EN_GRAMMAR, es: ES_GRAMMAR, de: DE_GRAMMAR };
export const lessons = once((code): Lesson[] =>
  sections(GRAMMAR[code] ?? "").map(({ lines, ...l }) => {
    const body: LangBlockText[] = [];
    const items: Item[] = [];
    for (const line of lines) {
      const mark = line[0];
      const rest = line.slice(1).trim();
      const cells = rest.split("|");
      const base = { key: `${code}.${l.id}.${rest.split("|")[0]}`, from: l.title };
      if (mark === ">") body.push({ p: rest });
      else if (mark === "+") {
        const last = body[body.length - 1];
        const row = cells.map((c) => c.trim());
        if (last && "table" in last) last.table.push(row);
        else body.push({ table: [row] });
      } else if (mark === "*") body.push({ example: cells[0]!, french: cells[1]! });
      else if (mark === "?") {
        const options = split(cells[1]!);
        items.push({ ...base, kind: "choice", ...withHint(cells[0]!), options, accept: [options[0]!], why: cells[2]! });
      } else if (mark === "_") {
        const all = split(cells[1]!);
        items.push({ ...base, kind: "gap", ...withHint(cells[0]!), accept: all.filter((a) => a[0] !== "!"), traps: all.filter((a) => a[0] === "!").map((a) => a.slice(1)), why: cells[2]! });
      } else if (mark === "~") items.push({ ...base, kind: "order", prompt: cells[2]!, accept: [cells[0]!, ...split(cells[1]!)] });
    }
    return { ...l, body, items };
  }),
);

const TEXTS: Record<string, string> = { en: EN_TEXTS, es: ES_TEXTS, de: DE_TEXTS };
export const texts = once((code): Text[] =>
  sections(TEXTS[code] ?? "").map(({ lines, lead, ...t }) => {
    const paragraphs: Text["paragraphs"] = [[]];
    const glosses: Text["glosses"] = [];
    const items: Item[] = [];
    for (const line of lines) {
      const cells = line.split("|").map((c) => c.trim());
      if (!line.trim()) paragraphs.push([]);
      else if (line.startsWith(": ")) glosses.push({ words: cells[0]!.slice(2), term: cells[1]!, translation: cells[2]! });
      else if (line.startsWith("? ")) {
        const options = split(cells[1]!);
        const prompt = cells[0]!.slice(2);
        items.push({ key: `${code}.${t.id}.${prompt}`, kind: "choice", prompt, options, accept: [options[0]!], why: cells[2]!, from: t.title });
      } else paragraphs[paragraphs.length - 1]!.push({ text: cells[0]!, translation: cells[1]! });
    }
    return { ...t, french: lead, paragraphs: paragraphs.filter((p) => p.length), glosses, items };
  }),
);

export const dialogues = once((code): Dialogue[] =>
  sections(DIALOGUES[code] ?? "").map(({ lines, lead, ...d }) => {
    const items: Item[] = [];
    let heard = ["", ""];
    for (const line of lines) {
      const cells = line.slice(1).trim().split("|");
      if (line[0] === "<") heard = cells;
      if (line[0] === ">") items.push({ key: `${code}.${d.id}.${cells[0]}`, kind: "say", prompt: cells[0]!, heard: heard[0]!, heardFrench: heard[1]!, accept: split(cells[1]!), from: d.title });
    }
    return { ...d, scene: lead, items };
  }),
);

/** Placement questions, level by level. */
export const placement = once((code): Item[] =>
  Object.entries(PLACEMENT[code] ?? {}).flatMap(([level, source]) =>
    source
      .trim()
      .split("\n")
      .map((line) => {
        const [prompt, options, translation] = line.split("|") as [string, string, string];
        return { key: `${code}.placement.${prompt}`, kind: "choice" as const, prompt, options: split(options), accept: [split(options)[0]!], translation, from: "", level };
      }),
  ),
);

export const packs = (code: string) => PACKS.filter((p) => p.code === code);
export const packWords = (id: string) => {
  const p = PACKS.find((x) => x.id === id);
  if (!p) return null;
  return p.words
    .trim()
    .split("\n")
    .map((line) => {
      const [term, translation, example, exampleTranslation] = line.split("|") as [string, string, string, string];
      return { term, translation, example: example.replace(/[{}]/g, ""), exampleTranslation, gap: /\{(.+?)\}/.exec(example)?.[1] ?? "", level: p.level };
    });
};

/** The verb form at one person, and the other forms of the verb, one letter away and yet wrong. */
export function verbItem(code: string, verbAt: number, tenseId: string, personAt: number): Item | null {
  const v = VERBS[code]?.[verbAt];
  const t = v?.tenses.find((x) => x.id === tenseId);
  const f = t?.forms[personAt];
  if (!v || !t || !f) return null;
  const accept = f.form.split("/");
  const own = new Set(accept);
  const traps = v.tenses.flatMap((x) => x.forms.flatMap((y) => y.form.split("/"))).filter((x) => !own.has(x));
  const persons = f.person.split(", ");
  return {
    key: `${code}.verb.${v.infinitive}.${t.id}.${personAt}`,
    kind: "gap",
    prompt: code === "en" ? `to ${v.infinitive} : ___` : `${f.person} ___`,
    hint: code === "en" ? `${t.name}, ${v.french}` : `${v.infinitive}, ${t.name.toLowerCase()} (${v.french})`,
    // The pronoun may be written too.
    accept: [...accept, ...persons.flatMap((p) => (p ? accept.map((a) => `${p} ${a}`) : []))],
    traps: [...new Set([...traps, v.infinitive])].filter((x) => !own.has(x)),
    from: "Conjugaison",
  };
}

/* ── Words under the finger ── */

const ARTICLE: Record<string, RegExp> = { en: /^(?:to|the|an?) /i, es: /^(?:el|la|los|las) /i, de: /^(?:der|die|das|sich) /i };
const low = (s: string) => s.toLowerCase().replace(/[’]/g, "'");

/** Every form known in a language: hand-written glosses first, then verbs, then the decks. */
const lexicon = once((code) => {
  const out = new Map<string, LangGloss>();
  const put = (form: string, g: LangGloss) => {
    const k = low(form);
    if (k && !out.has(k)) out.set(k, g);
  };
  for (const line of (GLOSSES[code] ?? "").trim().split("\n")) {
    const [forms, term, translation] = line.split("|") as [string, string?, string?];
    if (!forms || !term) continue;
    // "casa,casas|la casa|maison" or "ahora|maintenant"
    const list = forms.split(",");
    for (const f of list) put(f, translation === undefined ? { term: list[0]!, translation: term } : { term, translation });
  }
  for (const v of VERBS[code] ?? []) {
    const g = { term: code === "en" ? `to ${v.infinitive}` : v.infinitive, translation: v.french };
    put(v.infinitive, g);
    for (const t of v.tenses) if (t.id !== "perfecto" && t.id !== "perfekt") for (const f of t.forms) for (const x of f.form.split("/")) if (!x.includes(" ")) put(x, g);
    const participle = v.tenses.find((t) => t.id === "perfecto" || t.id === "perfekt")?.forms[0]?.form.split(" ").pop();
    if (participle) put(participle, g);
  }
  for (const w of [...starterDeck(code), ...packs(code).flatMap((p) => packWords(p.id)!)]) {
    const g = { term: w.term, translation: w.translation };
    const root = w.term.replace(/ \([^)]*\)/g, "").replace(ARTICLE[code] ?? /^$/, "");
    if (!root.includes(" ")) put(root, g);
    const gap = w.gap.replace(ARTICLE[code] ?? /^$/, "");
    if (!gap.includes(" ")) put(gap, g);
  }
  return out;
});

/** Plain endings to take off, longest first, and what to put instead. */
const ENDINGS: Record<string, [RegExp, string][]> = {
  en: [[/ies$/, "y"], [/ied$/, "y"], [/(.)\1ing$/, "$1"], [/(.)\1ed$/, "$1"], [/ing$/, ""], [/ing$/, "e"], [/ed$/, ""], [/ed$/, "e"], [/es$/, ""], [/s$/, ""], [/ly$/, ""], [/'s$/, ""]],
  es: [[/ces$/, "z"], [/es$/, ""], [/s$/, ""], [/as?$/, "o"], [/mente$/, "o"], [/mente$/, "a"], [/mente$/, ""]],
  de: [[/en$/, ""], [/er$/, ""], [/es$/, ""], [/em$/, ""], [/e$/, ""], [/n$/, ""], [/s$/, ""], [/t$/, "en"]],
};

/** What a word means, from what the app knows; `own` holds the user's cards. */
export function lookup(code: string, word: string, own?: Map<string, LangGloss>): LangGloss | null {
  const k = low(word);
  const at = (x: string) => own?.get(x) ?? lexicon(code).get(x);
  const found = at(k);
  if (found) return found;
  for (const [end, by] of ENDINGS[code] ?? []) {
    const root = k.replace(end, by);
    if (root !== k && root.length > 2 && at(root)) return at(root)!;
  }
  return null;
}
export const ownWords = (code: string, words: { term: string; translation: string; gap: string }[]) => {
  const out = new Map<string, LangGloss>();
  for (const w of words) for (const f of [w.term.replace(ARTICLE[code] ?? /^$/, ""), w.gap]) if (f && !f.includes(" ")) out.set(low(f), { term: w.term, translation: w.translation });
  return out;
};

const PIECE = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*|[^\p{L}\p{M}]+/gu;
const isWord = (s: string) => /^[\p{L}\p{M}]/u.test(s);

/** Cuts a sentence in words, each one tied to its meaning. `glosses` grows as words are met. */
export function annotate(code: string, sentence: { text: string; translation: string }, glosses: LangGloss[], phrases: Text["glosses"], own?: Map<string, LangGloss>): LangSentence {
  const pieces: LangSentence["pieces"] = (sentence.text.match(PIECE) ?? []).map((t) => (isWord(t) ? { t, g: null } : { t }));
  const index = (g: LangGloss) => {
    const at = glosses.findIndex((x) => x.term === g.term && x.translation === g.translation);
    return at >= 0 ? at : glosses.push(g) - 1;
  };
  const at = pieces.flatMap((p, i) => (p.g === null ? [i] : []));
  // Set phrases first, the longest ones; side by side, then apart ("ruft … an").
  for (const p of [...phrases].sort((a, b) => b.words.length - a.words.length)) {
    const want = low(p.words).split(/\s+/);
    const hit = (ids: number[]) => ids.forEach((i) => (pieces[i]!.g = index({ term: p.term, translation: p.translation })));
    let seen = false;
    for (let i = 0; i + want.length <= at.length; i++) {
      const ids = at.slice(i, i + want.length);
      if (ids.every((id, k) => pieces[id]!.g === null && low(pieces[id]!.t) === want[k])) (hit(ids), (seen = true));
    }
    if (seen || want.length < 2) continue;
    const ids: number[] = [];
    for (const id of at) if (ids.length < want.length && pieces[id]!.g === null && low(pieces[id]!.t) === want[ids.length]) ids.push(id);
    if (ids.length === want.length) hit(ids);
  }
  for (const i of at) {
    if (pieces[i]!.g !== null) continue;
    const g = lookup(code, pieces[i]!.t, own);
    if (g) pieces[i]!.g = index(g);
  }
  return { pieces, text: sentence.text, translation: sentence.translation };
}

/** Sentences short enough to be dictated: no figures, no quotes, nothing that is read in two ways. */
export const dictable = (s: string) => {
  const n = s.split(/\s+/).length;
  return n >= 4 && n <= 14 && s.length <= 100 && !/[\d“”„«»"—;:/()]/.test(s);
};
export { filled };
