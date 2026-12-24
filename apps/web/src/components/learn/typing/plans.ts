import type { KeyStat, TypingBest, TypingMode, TypingPhrases } from "@nocturne/shared";
import { byFinger } from "./advice";
import { BOOK_IDS, BOOKS, type BookId } from "./books";
import { canType, fingerOf, type Finger } from "./keyboard";
import { freeText, LESSONS, lessonText, random, weaknesses, weakText } from "./lessons";
import { SNIPPETS, type CodeLang } from "./snippets";
import { EN_SENTENCES, EN_WORDS, FR_SENTENCES, FR_WORDS } from "./words";

/** What one exercise is made of. The page, the games and the guided session all go through here. */

export const GAMES = ["perfect", "survival", "ghost", "blind", "dictation", "rhythm", "climb", "memory"] as const;
export type Game = (typeof GAMES)[number];
export type TextLang = "fr" | "en";
export type Spec =
  | { kind: "lesson"; index: number }
  | { kind: "text"; lang: TextLang; from: "words" | "sentences" | "cards"; goal: string }
  | { kind: "own"; text: string }
  | { kind: "ownCode"; text: string }
  | { kind: "book"; book: BookId; part: number }
  | { kind: "numbers"; lang: TextLang; goal: string }
  /** Two letters in a row: these ones, or the slowest measured. */
  | { kind: "pairs"; pairs?: string[]; lang: TextLang; goal: string }
  | { kind: "code"; lang: CodeLang }
  | { kind: "weak"; lang: TextLang; goal: string }
  | { kind: "finger"; finger: Finger; lang: TextLang; goal: string }
  | { kind: "game"; game: Game; lang: TextLang; tempo?: number };

export interface Plan {
  mode: TypingMode;
  goal: string;
  lang?: string;
  /** Index of the course lesson. */
  lesson?: number;
  text: string;
  code: boolean;
  seconds: number | null;
  limit?: (right: number) => number;
  /** Words per minute of the second caret. */
  pace?: number;
  /** Where a caret that speeds up is after so many ms: it ends the run when it catches up. */
  chase?: (ms: number) => number;
  beat?: number;
  masked?: boolean;
  blind?: boolean;
  perfect?: boolean;
  /** Dictation: what is said, and from which character on. */
  says?: { at: number; text: string }[];
  /** Memory: where each sentence begins; it goes out of sight once begun. */
  recall?: number[];
}
export interface Sources {
  phrases?: TypingPhrases;
  keys: KeyStat[];
  pairs: KeyStat[];
  bests: TypingBest[];
}

/** A pasted text, made typable: curly quotes, ligatures and long dashes as the keyboard has them, the rest left out. */
export function ownText(s: string, max = 2000): string {
  const plain = s
    .normalize("NFC")
    .replace(/[’‘]/g, "'")
    .replace(/[“«]\s?|\s?[”»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/œ/g, "oe")
    .replace(/Œ/g, "OE")
    .replace(/æ/g, "ae");
  const clean = [...plain].map((c) => (/\s/.test(c) ? " " : canType(c) ? c : "")).join("").replace(/ +/g, " ").trim();
  return clean.length <= max ? clean : clean.slice(0, clean.lastIndexOf(" ", max) || max);
}

/** Pasted code, made typable: lines and indentation stay, tabs become spaces. */
export function ownCode(s: string, max = 1500): string {
  const lines = s
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .split("\n")
    .map((l) => [...l].filter((c) => canType(c)).join("").trimEnd());
  // Indented as a block inside something else: brought back to the margin.
  const full = lines.filter((l) => l);
  const margin = full.length ? Math.min(...full.map((l) => l.length - l.trimStart().length)) : 0;
  let out = "";
  for (const l of lines) {
    if (out && out.length + l.length > max) break;
    out += `${l.slice(margin)}\n`;
  }
  return out.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "").slice(0, max * 2);
}

/** The pairs to work on: slow or missed, letters only; the commonest of the language while nothing is measured. */
export function slowPairs(pairs: KeyStat[], lang: TextLang, n = 6): string[] {
  const own = weaknesses(pairs.filter((p) => /^\p{Ll}{2}$/u.test(p.key) && canType(p.key)), 4)
    .slice(0, n)
    .map((p) => p.key);
  const usual = lang === "en" ? ["th", "he", "in", "er", "an", "re"] : ["es", "le", "en", "on", "re", "qu"];
  return [...new Set([...own, ...usual])].slice(0, n);
}
/** A pair alone, then in words that hold it, one pair after the other. */
export function pairText(pairs: string[], words: readonly string[], count: number, rnd: () => number): string {
  const out: string[] = [];
  const banks = pairs.map((p) => words.filter((w) => w.length > 2 && w.includes(p) && canType(w)));
  for (let i = 0; out.length < count; i = (i + 1) % pairs.length) {
    const [p, bank] = [pairs[i]!, banks[i]!];
    out.push(p + p);
    const left = [...bank];
    for (let k = 0; k < 5; k++) out.push(left.length ? left.splice(Math.floor(rnd() * left.length), 1)[0]! : p);
  }
  return out.slice(0, count).join(" ");
}

/** Digits as they are met: dates, prices, hours, versions, sums. */
export function numberText(lang: TextLang, count: number, rnd: () => number): string {
  const n = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const two = (x: number) => String(x).padStart(2, "0");
  const fr = lang === "fr";
  const months = fr ? ["janvier", "mars", "avril", "mai", "juin", "juillet", "septembre", "octobre"] : ["January", "March", "April", "May", "June", "July", "September", "October"];
  const kinds = [
    () => (fr ? `le ${n(2, 31)} ${months[n(0, 7)]} ${n(1789, 2030)}` : `${months[n(0, 7)]} ${n(1, 31)}, ${n(1789, 2030)}`),
    () => (fr ? `${n(1, 99)},${two(n(0, 99))} €` : `$${n(1, 99)}.${two(n(0, 99))}`),
    () => (fr ? `${n(7, 23)} h ${two(n(1, 59))}` : `${n(1, 12)}:${two(n(0, 59))} pm`),
    () => `${two(n(1, 28))}/${two(n(1, 12))}/${n(1990, 2030)}`,
    () => `v${n(1, 24)}.${n(0, 19)}.${n(0, 9)}`,
    () => `${n(2, 99)} + ${n(2, 99)} = ${n(100, 198)}`,
    () => (fr ? `${n(5, 95)} %` : `${n(5, 95)}%`),
    () => `${n(12, 980)} ${fr ? ["pages", "km", "lignes", "grammes"][n(0, 3)] : ["pages", "miles", "lines", "grams"][n(0, 3)]}`,
    () => `(${n(1, 9)}, ${n(1, 9)})`,
  ];
  const out: string[] = [];
  let [words, last] = [0, -1];
  while (words < count) {
    let k = n(0, kinds.length - 1);
    if (k === last) k = (k + 1) % kinds.length;
    last = k;
    const s = kinds[k]!();
    out.push(s);
    words += s.split(" ").length;
  }
  return out.join(fr ? " ; " : "; ");
}

/** Climb: it starts at 60 % of the record and gains as much again every minute; twelve characters ahead to begin with. */
export const LEAD = 12;
export function climb(record: number) {
  const v = Math.max(9, record * 0.6) / 12_000; // characters per ms
  const a = v / 60_000;
  return {
    /** Characters it has covered after so many ms. */
    chase: (ms: number) => v * ms + (a * ms * ms) / 2 - LEAD,
    /** When it reaches the caret of someone with so many right characters. */
    limit: (right: number) => (-v + Math.sqrt(v * v + 2 * a * (right + LEAD))) / a,
  };
}

/** Words that keep one finger busy: the more of its letters, the likelier. */
export function fingerText(finger: Finger, words: readonly string[], count: number, rnd: () => number): string {
  const scored = words
    .filter((w) => w.length > 1 && canType(w))
    .map((w) => {
      const n = [...w].filter((c) => fingerOf(c) === finger).length;
      return { w, s: n ? (n / Math.sqrt(w.length)) ** 2 : 0 };
    })
    .filter((x) => x.s > 0);
  const total = scored.reduce((a, x) => a + x.s, 0);
  const out: string[] = [];
  for (let guard = 0; out.length < count && guard < count * 20 && scored.length; guard++) {
    let r = rnd() * total;
    const w = scored.find((x) => (r -= x.s) <= 0)?.w ?? scored.at(-1)!.w;
    if (!out.slice(-3).includes(w)) out.push(w);
  }
  return out.join(" ");
}

/** As it is heard: no capital, no punctuation. */
export const spoken = (s: string) => s.toLowerCase().replace(/[^\p{L}\d'\- ]+/gu, " ").replace(/ - /g, " ").replace(/ +/g, " ").trim();

/** Survival: 12 seconds to begin with, then each right key brings some, a little less every time. */
export const survival = (right: number) => {
  let ms = 12_000;
  for (let i = 0; i < right; i++) ms += 12_000 / (12 + i / 10);
  return ms;
};

const wordsIn = (goal: string) => (goal.endsWith("w") ? parseInt(goal) : Math.ceil(parseInt(goal) * 3.2));
const secondsIn = (goal: string) => (goal.endsWith("s") ? parseInt(goal) : null);

/** The speed to beat: one's own record on a text, or a gentle start. */
export const ghostPace = (bests: TypingBest[], lang: TextLang) => Math.max(15, ...bests.filter((b) => b.lang === lang && (b.mode === "text" || b.mode === "ghost") && b.goal !== "15s").map((b) => b.wpm));

export function makePlan(spec: Spec, seed: number, src: Sources): Plan {
  const rnd = random(seed);
  const base = { code: false, seconds: null };
  if (spec.kind === "lesson") return { ...base, mode: "course", goal: "lesson", lesson: spec.index, text: lessonText(spec.index, seed) };
  if (spec.kind === "own") return { ...base, mode: "text", goal: "own", text: ownText(spec.text) };
  if (spec.kind === "ownCode") return { ...base, mode: "code", goal: "own", code: true, text: ownCode(spec.text) };
  if (spec.kind === "book") {
    const b = BOOKS[spec.book];
    return { ...base, mode: "book", goal: spec.book, lang: b.lang, text: b.parts[spec.part % b.parts.length]! };
  }
  if (spec.kind === "code") return { ...base, mode: "code", goal: "snippet", lang: spec.lang, code: true, text: SNIPPETS[spec.lang][seed % SNIPPETS[spec.lang].length]! };

  const bank = spec.lang === "en" ? EN_WORDS : FR_WORDS;
  const sentences = [...(spec.lang === "en" ? EN_SENTENCES : FR_SENTENCES), ...(src.phrases?.[spec.lang] ?? [])].filter(canType);
  if (spec.kind === "weak") return { ...base, mode: "weak", goal: spec.goal, lang: spec.lang, seconds: secondsIn(spec.goal), text: weakText(src.keys, src.pairs, bank, wordsIn(spec.goal), rnd) };
  if (spec.kind === "pairs") return { ...base, mode: "pair", goal: spec.goal, lang: spec.lang, seconds: secondsIn(spec.goal), text: pairText(spec.pairs?.length ? spec.pairs : slowPairs(src.pairs, spec.lang), bank, wordsIn(spec.goal), rnd) };
  if (spec.kind === "numbers") return { ...base, mode: "numbers", goal: spec.goal, lang: spec.lang, seconds: secondsIn(spec.goal), text: numberText(spec.lang, wordsIn(spec.goal), rnd) };
  if (spec.kind === "finger") return { ...base, mode: "finger", goal: `${spec.finger}-${spec.goal}`, lang: spec.lang, seconds: secondsIn(spec.goal), text: fingerText(spec.finger, bank, wordsIn(spec.goal), rnd) };
  if (spec.kind === "text") {
    const cards = spec.from === "cards" ? (src.phrases?.cards ?? []).filter(canType) : [];
    const from = spec.from === "words" ? null : cards.length ? cards : sentences;
    return { ...base, mode: "text", goal: spec.goal, lang: spec.from === "cards" ? "fr" : spec.lang, seconds: secondsIn(spec.goal), text: freeText(bank, from, wordsIn(spec.goal), rnd) };
  }

  const g = { ...base, mode: spec.game, goal: spec.game, lang: spec.lang };
  switch (spec.game) {
    case "perfect":
      return { ...g, perfect: true, text: freeText(bank, sentences, 300, rnd) };
    case "survival":
      return { ...g, limit: survival, text: freeText(bank, null, 500, rnd) };
    case "climb":
      return { ...g, ...climb(ghostPace(src.bests, spec.lang)), text: freeText(bank, sentences, 500, rnd) };
    case "memory": {
      const left = sentences.filter((s) => s.length > 14 && s.length < 60);
      const recall: number[] = [];
      let text = "";
      while (recall.length < 5 && left.length) {
        if (text) text += " ";
        recall.push([...text].length);
        text += left.splice(Math.floor(rnd() * left.length), 1)[0]!;
      }
      return { ...g, recall, text };
    }
    case "ghost":
      return { ...g, pace: ghostPace(src.bests, spec.lang), text: freeText(bank, sentences, 50, rnd) };
    case "blind":
      return { ...g, blind: true, text: freeText(bank, sentences, 40, rnd) };
    case "rhythm": {
      const tempo = spec.tempo ?? 120;
      return { ...g, goal: `rhythm-${tempo}`, beat: 60_000 / tempo, seconds: 60, text: freeText(bank, null, Math.ceil(tempo / 3), rnd) };
    }
    case "dictation": {
      const left = sentences.map(spoken).filter((s) => s.length > 12 && s.length < 70 && canType(s));
      const says: { at: number; text: string }[] = [];
      let text = "";
      while (says.length < 4 && left.length) {
        const s = left.splice(Math.floor(rnd() * left.length), 1)[0]!;
        if (text) text += " ";
        says.push({ at: [...text].length, text: s });
        text += s;
      }
      return { ...g, masked: true, says, text };
    }
  }
}

/** Share of the strokes that fell on the beat, within a fifth of it either way. */
export function onBeat(times: number[], beat: number): number {
  if (!times.length) return 0;
  const hit = times.filter((t) => Math.min(t % beat, beat - (t % beat)) <= beat * 0.2).length;
  return Math.round((100 * hit) / times.length);
}

/* ── Guided session ── */

export type Step = "review" | "lesson" | "weak" | "finger" | "sentences" | "code" | "english" | "rhythm" | "dictation" | "survival" | "perfect" | "pairs" | "book" | "climb";
/** All the letters are taught from this lesson on: real sentences make sense. */
export const LETTERS_KNOWN = LESSONS.findIndex((l) => l.id === "eacute");

/** A session of 5, 10 or 15 minutes: keys while they are being learnt, then everything they are for. */
export function sessionSteps(minutes: 5 | 10 | 15, current: number, voice: boolean): Step[] {
  if (current < LETTERS_KNOWN) {
    const all: Step[] = ["review", "lesson", "lesson", "lesson", "review", "lesson", "lesson", "review", "lesson", "lesson"];
    return all.slice(current === 0 ? 1 : 0, minutes === 5 ? 4 : minutes === 10 ? 7 : 10);
  }
  if (minutes === 5) return ["weak", "finger", "sentences", "perfect"];
  if (minutes === 10) return ["lesson", "weak", "pairs", "sentences", "code", "rhythm", "perfect"];
  return ["lesson", "weak", "finger", "pairs", "rhythm", "sentences", "code", "book", voice ? "dictation" : "english", "climb", "perfect"];
}

/** The finger that misses most; the left little finger as long as nothing is measured. */
export function weakestFinger(keys: KeyStat[]): Finger {
  const f = byFinger(keys)
    .filter((x) => x.strokes >= 20 && x.finger[1] !== "t")
    .sort((a, b) => b.misses / b.strokes - a.misses / a.strokes)[0];
  return f?.finger ?? "lp";
}

/** What a step is today, from the lessons and the figures as they stand when it begins. */
export function stepSpec(step: Step, o: { current: number; passed: number; keys: KeyStat[]; code: CodeLang; tempo: number; seed: number }): Spec {
  switch (step) {
    case "lesson":
      return o.passed >= LESSONS.length ? { kind: "weak", lang: "fr", goal: "50w" } : { kind: "lesson", index: o.current };
    case "review":
      return { kind: "lesson", index: o.current === 0 ? 0 : o.current - 1 - (o.seed % Math.min(3, o.current)) };
    case "weak":
      return { kind: "weak", lang: "fr", goal: "25w" };
    case "finger":
      return { kind: "finger", finger: weakestFinger(o.keys), lang: "fr", goal: "25w" };
    case "pairs":
      return { kind: "pairs", lang: "fr", goal: "25w" };
    case "book": {
      const books = BOOK_IDS.filter((b) => BOOKS[b].lang === "fr");
      const b = books[o.seed % books.length]!;
      return { kind: "book", book: b, part: Math.floor(o.seed / 7) % BOOKS[b].parts.length };
    }
    case "sentences":
      return { kind: "text", lang: "fr", from: "sentences", goal: "60s" };
    case "english":
      return { kind: "text", lang: "en", from: "sentences", goal: "60s" };
    case "code":
      return { kind: "code", lang: o.code };
    default:
      return { kind: "game", game: step, lang: "fr", tempo: o.tempo };
  }
}
