import type { LearnGrade } from "@nocturne/shared";
import { daysBetween } from "../lib/time.js";

/**
 * FSRS-6 (Free Spaced Repetition Scheduler) with its published default weights.
 * https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm
 * Stability: days after which nine answers in ten are still right. Difficulty: 1 to 10.
 */
export const WEIGHTS = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658,
  0.1542,
] as const;
const w = WEIGHTS;
const DECAY = -w[20];
const FACTOR = 0.9 ** (1 / DECAY) - 1;
export const TARGET_RETENTION = 0.9;
export const MAX_INTERVAL = 730;
/** Forgotten this many times: the card needs rewriting, not repeating. */
export const LEECH_LAPSES = 6;
/** A word is known when its memory holds this many days. */
export const KNOWN_DAYS = 21;

export interface Memory {
  stability: number;
  difficulty: number;
}
export interface CardState extends Memory {
  dueOn: string;
  lastOn: string | null;
  reps: number;
  lapses: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const initialDifficulty = (g: number) => w[4] - Math.exp(w[5] * (g - 1)) + 1;

/** Chance of remembering after `days` days. */
export const retrievability = (days: number, stability: number) => (stability > 0 ? (1 + (FACTOR * Math.max(0, days)) / stability) ** DECAY : 0);

/** Days until the chance of remembering falls to `retention`. */
export const intervalFor = (stability: number, retention = TARGET_RETENTION) =>
  clamp(Math.round((stability / FACTOR) * (retention ** (1 / DECAY) - 1)), 1, MAX_INTERVAL);

/** The memory after an answer. `m` is null the first time. */
export function nextMemory(m: Memory | null, elapsedDays: number, g: LearnGrade): Memory {
  if (!m) return { stability: w[g - 1]!, difficulty: clamp(initialDifficulty(g), 1, 10) };
  const { stability: s, difficulty: d } = m;
  let stability: number;
  if (elapsedDays < 1) {
    // Same day: a small step, never down after a right answer.
    const inc = Math.exp(w[17] * (g - 3 + w[18])) * s ** -w[19];
    stability = s * (g >= 2 ? Math.max(1, inc) : inc);
  } else {
    const r = retrievability(elapsedDays, s);
    stability =
      g === 1
        ? Math.min(s, w[11] * d ** -w[12] * ((s + 1) ** w[13] - 1) * Math.exp(w[14] * (1 - r)))
        : s * (1 + Math.exp(w[8]) * (11 - d) * s ** -w[9] * (Math.exp(w[10] * (1 - r)) - 1) * (g === 2 ? w[15] : 1) * (g === 4 ? w[16] : 1));
  }
  const damped = d + (-w[6] * (g - 3) * (10 - d)) / 9;
  return { stability: clamp(stability, 0.01, 36500), difficulty: clamp(w[7] * initialDifficulty(4) + (1 - w[7]) * damped, 1, 10) };
}

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The card after an answer given on `today`. */
export function review(card: CardState, g: LearnGrade, today: string): CardState & { elapsed: number } {
  const elapsed = card.lastOn ? Math.max(0, daysBetween(card.lastOn, today)) : 0;
  const m = nextMemory(card.reps ? card : null, elapsed, g);
  return {
    ...m,
    dueOn: addDays(today, g === 1 ? 1 : intervalFor(m.stability)),
    lastOn: today,
    reps: card.reps + 1,
    lapses: card.lapses + (g === 1 && card.reps > 0 && elapsed >= 1 ? 1 : 0),
    elapsed,
  };
}

/** Days before the next review for each grade, shown on the four buttons. */
export function previewIntervals(card: CardState, today: string): [number, number, number, number] {
  return ([1, 2, 3, 4] as const).map((g) => daysBetween(today, review(card, g, today).dueOn)) as [number, number, number, number];
}
