import type { AnswerCheck, DiffPart } from "@nocturne/shared";

/** Compares what was typed with what was expected: tolerant to accents and small slips, and shows the difference. */

const ARTICLES: Record<string, RegExp> = {
  en: /^(?:to|the|an?)\s+/i,
  es: /^(?:el|la|los|las|una?|unos|unas)\s+/i,
  de: /^(?:der|die|das|den|dem|eine?|einen)\s+/i,
  it: /^(?:il|lo|la|gli|le|i|una?|uno)\s+|^l'/i,
  pt: /^(?:os?|as?|uma?)\s+/i,
  nl: /^(?:de|het|een)\s+/i,
};

const tidy = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»"]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[¿¡\s]+|[\s.!?…;,:]+$/g, "");
/** One character, without its accent or its capital. */
const fold = (c: string) =>
  c
    .toLowerCase()
    .replace("ß", "ss")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
export const normalise = (s: string) => fold(tidy(s)).replace(/œ/g, "oe").replace(/æ/g, "ae");

/** Edit distance where two swapped neighbours count for one. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  return d[a.length]![b.length]!;
}

/** Letter by letter, from the longest common run of letters. */
export function diffLetters(given: string, expected: string): DiffPart[] {
  const a = [...given];
  const b = [...expected];
  const l = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) l[i]![j] = fold(a[i]!) === fold(b[j]!) ? l[i + 1]![j + 1]! + 1 : Math.max(l[i + 1]![j]!, l[i]![j + 1]!);
  const out: DiffPart[] = [];
  const push = (text: string, op: DiffPart["op"]) => {
    const last = out[out.length - 1];
    if (last?.op === op) last.text += text;
    else out.push({ text, op });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && fold(a[i]!) === fold(b[j]!)) {
      push(b[j]!, a[i]!.toLowerCase() === b[j]!.toLowerCase() ? "same" : "accent");
      i++;
      j++;
    } else if (i < a.length && (j >= b.length || l[i + 1]![j]! >= l[i]![j + 1]!)) push(a[i++]!, "extra");
    else push(b[j++]!, "missing");
  }
  return out;
}

/** "le collègue ; le camarade", "el médico / la médica", "doux (au toucher)": every accepted answer. */
export function accepted(term: string): string[] {
  const parts = term.split(/\s*[;/]\s*/).filter(Boolean);
  const out = new Set<string>();
  for (const p of parts) {
    const bare = p.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (bare) out.add(bare);
    if (p.includes("(")) out.add(p.replace(/[()]/g, "").trim());
  }
  return out.size ? [...out] : [term];
}

const slips = (n: number) => (n < 4 ? 0 : n < 8 ? 1 : 2);

/**
 * @param isWord tells whether what was typed is another word being learnt: then it is a mistake, not a slip.
 */
export function compareAnswer(given: string, expected: string, code = "", isWord: (normalised: string) => boolean = () => false): AnswerCheck {
  const g = tidy(given);
  const article = ARTICLES[code];
  const strip = (s: string) => (article ? s.replace(article, "") : s);
  let best: { score: number; check: AnswerCheck } | null = null;
  for (const e of accepted(expected)) {
    const t = tidy(e);
    const [gn, tn] = [normalise(g), normalise(t)];
    const [gb, tb] = [normalise(strip(g)), normalise(strip(t))];
    let verdict: AnswerCheck["verdict"] = "wrong";
    let note: AnswerCheck["note"] = null;
    const d = distance(gb, tb);
    if (gn && gn === tn) {
      verdict = "exact";
      if (g.toLowerCase().replace(/ß/g, "ss") !== t.toLowerCase().replace(/ß/g, "ss")) note = "accent";
    } else if (gb && gb === tb) {
      // English "to", "a", "the" do not matter; elsewhere the article is part of the word.
      if (code === "en") verdict = "exact";
      else {
        verdict = "close";
        note = "article";
      }
    } else if (gb && d <= slips(tb.length) && !isWord(gn)) {
      verdict = "close";
      note = "typo";
    }
    const score = verdict === "exact" ? 0 : verdict === "close" ? 1 : 2 + d;
    if (!best || score < best.score)
      best = {
        score,
        check: { verdict, note, expected: e, diff: diffLetters(g, code === "en" && gb === tb ? strip(t) : t), grade: verdict === "exact" ? 3 : verdict === "close" ? 2 : 1 },
      };
  }
  // "to go" typed "go", or the reverse: nothing to show as different.
  if (best!.check.verdict === "exact" && !best!.check.note) best!.check.diff = [{ text: g, op: "same" }];
  return best!.check;
}

/** The words of a sentence put back in order. */
export function compareOrder(given: string, sentence: string): AnswerCheck {
  const ok = normalise(given) === normalise(sentence);
  return { verdict: ok ? "exact" : "wrong", note: null, expected: sentence, diff: [], grade: ok ? 3 : 1 };
}
