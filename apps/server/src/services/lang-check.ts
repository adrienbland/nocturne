import type { DiffPart, LangCheck, LangItemKind } from "@nocturne/shared";
import { diffLetters, distance, normalise } from "./learn-answer.js";

/** A question with its answers, as it is kept on the server. */
export interface Item {
  /** The same question asked twice has the same key: that is how a mistake comes back. */
  key: string;
  kind: LangItemKind;
  prompt: string;
  hint?: string;
  options?: string[];
  /** Right answers, the best one first. */
  accept: string[];
  /** One letter away from right, and yet a real mistake ("hablo" for "habló"). */
  traps?: string[];
  why?: string;
  translation?: string;
  heard?: string;
  heardFrench?: string;
  /** Where it comes from: the lesson, the text. */
  from: string;
  level?: string;
}

const flat = (s: string) => s.normalize("NFC").replace(/[’‘`´]/g, "'").replace(/[“”„«»"¿¡]/g, "").replace(/\s+/g, " ").trim();
const words = (s: string) =>
  flat(s)
    .split(" ")
    .map((w) => w.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""))
    .filter(Boolean);
/** "don't" and "do not" are the same answer. */
const long = (s: string) =>
  flat(s)
    .replace(/\bwon't\b/gi, "will not")
    .replace(/\bcan't\b|\bcannot\b/gi, "can not")
    .replace(/n't\b/gi, " not")
    .replace(/'ll\b/gi, " will")
    .replace(/'ve\b/gi, " have")
    .replace(/'re\b/gi, " are")
    .replace(/\bI'm\b/gi, "I am");
/** What is compared: no accent, no capital, no punctuation, no contraction. */
const bare = (s: string) => normalise(words(long(s)).join(" "));
/** The same, with its accents. */
const spelled = (s: string) => words(long(s)).join(" ").toLowerCase().replace(/ß/g, "ss");

/** A slip of the finger, not of grammar: one letter, in a long enough word, neither its first one nor its ending. */
const slip = (given: string, right: string) => right.length >= 6 && distance(given, right) === 1 && given[0] === right[0] && given.slice(-2) === right.slice(-2);

type Verdict = Pick<LangCheck, "right" | "note" | "expected" | "diff">;

function checkWritten(given: string, item: Item): Verdict {
  const g = spelled(given);
  const trapped = item.traps?.some((t) => spelled(t) === g) ?? false;
  let best: (Verdict & { score: number }) | null = null;
  for (const expected of item.accept) {
    const [a, b] = [bare(given), bare(expected)];
    const same = a === b && !!a;
    const accents = same && g !== spelled(expected);
    const typo = !same && !!a && slip(a, b);
    const right = !trapped && (same || typo);
    const score = right ? (accents ? 1 : typo ? 2 : 0) : 10 + distance(a, b);
    if (!best || score < best.score) best = { score, right, note: right ? (accents ? "accent" : typo ? "typo" : null) : null, expected, diff: score && a ? diffLetters(flat(given), expected) : [] };
  }
  const { score: _, ...v } = best!;
  return v;
}

/** Word by word: what was heard and well written, misspelt, forgotten or added. */
export function diffWords(given: string, sentence: string): { diff: DiffPart[]; wrong: number; total: number; accents: boolean } {
  const a = words(given);
  const b = words(sentence);
  const near = (x: string, y: string) => {
    const [p, q] = [normalise(x), normalise(y)];
    if (p === q) return 0;
    return distance(p, q) <= Math.max(1, Math.floor(q.length / 3)) && q.length > 2 ? 0.6 : 1.2;
  };
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j - 1]! + near(a[i - 1]!, b[j - 1]!), d[i - 1]![j]! + 1, d[i]![j - 1]! + 1);
  const parts: DiffPart[][] = [];
  let [i, j, wrong, accents] = [a.length, b.length, 0, false];
  while (i || j) {
    if (i && j && Math.abs(d[i]![j]! - d[i - 1]![j - 1]! - near(a[i - 1]!, b[j - 1]!)) < 1e-9) {
      const [x, y] = [a[--i]!, b[--j]!];
      if (normalise(x) === normalise(y)) {
        const plain = x.toLowerCase().replace(/ß/g, "ss") === y.toLowerCase().replace(/ß/g, "ss");
        if (!plain) accents = true;
        parts.unshift([{ text: y, op: plain ? "same" : "accent" }]);
      } else {
        wrong++;
        parts.unshift(near(x, y) < 1 ? diffLetters(x, y) : [{ text: x, op: "extra" }, { text: " ", op: "same" }, { text: y, op: "missing" }]);
      }
    } else if (i && Math.abs(d[i]![j]! - d[i - 1]![j]! - 1) < 1e-9) {
      wrong++;
      parts.unshift([{ text: a[--i]!, op: "extra" }]);
    } else {
      wrong++;
      parts.unshift([{ text: b[--j]!, op: "missing" }]);
    }
  }
  return { diff: parts.flatMap((p, k) => (k ? [{ text: " ", op: "same" as const }, ...p] : p)), wrong, total: b.length, accents };
}

function checkDictation(given: string, item: Item): Verdict {
  const expected = item.accept[0]!;
  if (bare(given) === bare(expected)) {
    const accents = spelled(given) !== spelled(expected);
    return { right: true, note: accents ? "accent" : null, expected, diff: accents ? diffWords(given, expected).diff : [] };
  }
  const r = diffWords(given, expected);
  // One word in eight may be wrong: a dictation is about hearing the sentence.
  const right = r.total >= 5 && r.wrong <= Math.max(1, Math.floor(r.total / 8));
  return { right, note: right ? "typo" : null, expected, diff: given.trim() ? r.diff : [] };
}

export function checkItem(item: Item, given: string): LangCheck {
  const rest = { given: given.trim(), others: item.accept.slice(1), why: item.why ?? "", translation: item.translation ?? "" };
  const expected = item.accept[0]!;
  const plain = (right: boolean) => ({ right, note: null, expected, diff: [] });
  if (item.kind === "choice") return { ...plain(flat(given) === flat(expected)), ...rest };
  if (item.kind === "dictation") return { ...checkDictation(given, item), ...rest };
  if (item.kind === "order") return { ...plain(!!given.trim() && item.accept.some((a) => bare(a) === bare(given))), ...rest };
  if (item.kind === "say") return { ...plain(true), ...rest, others: [] };
  const v = checkWritten(given, item);
  return { ...v, ...rest, others: item.accept.filter((a) => a !== v.expected) };
}
