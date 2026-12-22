import type { LearnDirection, LearnExercise } from "@nocturne/shared";

/** What a daily session is made of. Pure: the cards come from learn-languages.ts. */

export interface PlannedStep {
  wordId: string;
  direction: LearnDirection;
  kind: LearnExercise;
  isNew?: boolean;
  practice?: boolean;
  again?: boolean;
}
export interface Candidate {
  wordId: string;
  direction: LearnDirection;
  /** Chance of still remembering it, 0 to 1. */
  recall: number;
  /** The example holds the word (a gap can be made). */
  hasGap: boolean;
  /** Words in the example; 0 when it has no translation to order them by. */
  exampleWords: number;
}

/** About a quarter of a minute a step. */
export const stepsFor = (minutes: number) => Math.max(8, Math.round(minutes * 4));
const canOrder = (c: Candidate) => c.exampleWords >= 4 && c.exampleWords <= 10;
/** A miss comes back this many steps later, twice at most. */
const AGAIN_AFTER = 4;
const MAX_AGAIN = 2;

/**
 * Reviews first (the most fragile ones), new words spread between them, each new word practised
 * once more later on. The exercises alternate; one word is never asked both ways the same day.
 */
export function planSession(due: Candidate[], fresh: Candidate[], minutes: number, o: { listening?: boolean } = {}): PlannedStep[] {
  const room = stepsFor(minutes);
  const seen = new Set<string>();
  const reviews: Candidate[] = [];
  for (const c of [...due].sort((a, b) => a.recall - b.recall)) {
    if (seen.has(c.wordId)) continue;
    seen.add(c.wordId);
    reviews.push(c);
  }
  const news = fresh.filter((c) => !seen.has(c.wordId));
  // A new word takes two steps. When reviews alone would fill the session, a fifth is kept for new words.
  const newRoom = Math.max(Math.floor(room / 5), room - reviews.length);
  const nNew = Math.min(news.length, Math.max(0, Math.floor(newRoom / 2)));
  const kept = reviews.slice(0, room - nNew * 2);

  let r = 0;
  let p = 0;
  const steps: PlannedStep[] = kept.map((c) => {
    if (c.direction === "recognise") return { wordId: c.wordId, direction: c.direction, kind: o.listening && r++ % 2 === 1 ? "listening" : "flashcard" };
    const kinds: LearnExercise[] = ["type", ...(c.hasGap ? (["cloze"] as const) : []), ...(canOrder(c) ? (["order"] as const) : [])];
    return { wordId: c.wordId, direction: c.direction, kind: kinds[p++ % kinds.length]! };
  });
  // New words at regular places, their practice at least three steps further.
  const total = steps.length + nNew;
  news.slice(0, nNew).forEach((c, i) => {
    steps.splice(Math.min(steps.length, Math.floor(((i + 0.5) * total) / nNew)), 0, { wordId: c.wordId, direction: "recognise", kind: "flashcard", isNew: true });
  });
  news.slice(0, nNew).forEach((c, i) => {
    const kinds: LearnExercise[] = [...(c.hasGap ? (["cloze"] as const) : []), ...(canOrder(c) ? (["order"] as const) : []), "type", ...(o.listening ? (["listening"] as const) : [])];
    const at = steps.findIndex((s) => s.wordId === c.wordId && s.isNew) + 4;
    steps.splice(Math.min(steps.length, at), 0, { wordId: c.wordId, direction: "recognise", kind: kinds[i % kinds.length]!, practice: true });
  });
  return steps;
}

/** The rest of the session after the step at `position` was missed: it comes back a little later. */
export function requeue(steps: PlannedStep[], position: number): PlannedStep[] {
  const s = steps[position]!;
  const times = steps.filter((x) => x.again && x.wordId === s.wordId && x.direction === s.direction).length;
  if (times >= MAX_AGAIN) return steps;
  const out = [...steps];
  out.splice(Math.min(steps.length, position + 1 + AGAIN_AFTER), 0, { ...s, isNew: false, again: true });
  return out;
}

/** The words of a sentence, never in the right order. `rnd` gives 0 to 1. */
export function shuffled(sentence: string, rnd: () => number = Math.random): string[] {
  const words = sentence.split(/\s+/).filter(Boolean);
  if (new Set(words).size < 2) return words;
  const out = [...words];
  do {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    if (out.join(" ") === words.join(" ")) out.push(out.shift()!);
  } while (out.join(" ") === words.join(" "));
  return out;
}
