import type { LabPair, LabRival } from "@nocturne/shared";

/**
 * The exam of the models: the same held-out questions for everyone, and two rivals that learn
 * nothing (the most frequent answer, the nearest example). When they win, the page says so.
 */

export type Metric = "exact" | "close";
export const EXAM = 40; // the same number as in lab/finetune.py

const flat = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[«»"'’.!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const words = (s: string) => flat(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Labels are right or wrong; sentences are compared by the words they share. */
export function metricOf(rows: LabPair[]): Metric {
  const kinds = new Set(rows.map((r) => flat(r.answer)));
  return rows.length >= 8 && kinds.size <= Math.max(2, Math.min(80, rows.length * 0.5)) && rows.every((r) => r.answer.length <= 60 && !r.answer.includes("\n")) ? "exact" : "close";
}

/** 1 when right; for sentences, the share of words in common (F1). */
export function mark(metric: Metric, said: string, expected: string): number {
  if (flat(said) === flat(expected)) return 1;
  if (metric === "exact") return 0;
  const a = words(said);
  const b = words(expected);
  if (!a.length || !b.length) return 0;
  const left = new Map<string, number>();
  for (const w of b) left.set(w, (left.get(w) ?? 0) + 1);
  let hit = 0;
  for (const w of a) {
    const n = left.get(w) ?? 0;
    if (n > 0) (hit++, left.set(w, n - 1));
  }
  return hit ? Math.round(((2 * hit) / (a.length + b.length)) * 1000) / 1000 : 0;
}
export const average = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);

export function mostFrequent(rows: LabPair[]): string {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.answer, (n.get(r.answer) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** The answer of the example that looks most like the question: rare words count more, numbers (dates, amounts) much less. */
export function nearest(rows: LabPair[]): (prompt: string) => string {
  const bags = rows.map((r) => new Set(words(r.prompt)));
  const df = new Map<string, number>();
  for (const b of bags) for (const w of b) df.set(w, (df.get(w) ?? 0) + 1);
  const weigh = (w: string) => Math.log(1 + rows.length / (df.get(w) ?? 0.5)) * (/^\d+$/.test(w) ? 0.2 : 1);
  const size = bags.map((b) => Math.sqrt([...b].reduce((s, w) => s + weigh(w) ** 2, 0)) || 1);
  const fallback = mostFrequent(rows);
  return (prompt) => {
    const q = new Set(words(prompt));
    let best = -1;
    let top = 0;
    bags.forEach((b, i) => {
      let s = 0;
      for (const w of q) if (b.has(w)) s += weigh(w) ** 2;
      if (s / size[i]! > top) ((top = s / size[i]!), (best = i));
    });
    return best >= 0 ? rows[best]!.answer : fallback;
  };
}

export interface ExamRow extends LabPair {
  said: Partial<Record<LabRival, string>>;
}
/** The paper as it is when the training starts: the questions, and what the two simple rivals answer. */
export function paper(train: LabPair[], test: LabPair[]): { metric: Metric; rows: ExamRow[] } {
  const frequent = mostFrequent(train);
  const near = nearest(train);
  return { metric: metricOf([...train, ...test]), rows: test.slice(0, EXAM).map((r) => ({ ...r, said: { frequent, nearest: near(r.prompt) } })) };
}

/** What a big model that was not trained needs to have a fair chance: the possible answers, or a few examples. */
export function brief(system: string, metric: Metric, train: LabPair[]): string {
  const base = system || "Réponds à la question.";
  if (metric === "exact") {
    const all = [...new Set(train.map((r) => r.answer))].slice(0, 80);
    return `${base}\nRéponds par une seule de ces réponses, sans rien ajouter : ${all.join(" ; ")}.`;
  }
  const some = [...train].sort((a, b) => a.prompt.length - b.prompt.length).slice(0, Math.max(4, Math.floor(train.length / 2))).filter((_, i, l) => i % Math.max(1, Math.floor(l.length / 4)) === 0).slice(0, 4);
  return `${base}\nExemples :\n${some.map((r) => `Question : ${r.prompt.slice(0, 500)}\nRéponse : ${r.answer.slice(0, 300)}`).join("\n\n")}`;
}
