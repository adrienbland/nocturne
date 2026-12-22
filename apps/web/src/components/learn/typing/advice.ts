import type { Finger } from "./keyboard";
import { strokesFor } from "./keyboard";
import type { Stat } from "./lessons";

export interface FingerStat {
  finger: Finger;
  strokes: number;
  misses: number;
  /** Mean latency in ms, null without a timed stroke. */
  latency: number | null;
}
/** Adds up the keys of each finger. Space goes to the thumbs. */
export function byFinger(keys: Stat[]): FingerStat[] {
  const m = new Map<Finger, { strokes: number; misses: number; ms: number; timed: number }>();
  for (const k of keys) {
    const f = strokesFor(k.key).at(-1)?.finger;
    if (!f) continue;
    const s = m.get(f) ?? { strokes: 0, misses: 0, ms: 0, timed: 0 };
    s.strokes += k.hits + k.misses;
    s.misses += k.misses;
    s.ms += k.ms;
    s.timed += k.timed;
    m.set(f, s);
  }
  return [...m].map(([finger, s]) => ({ finger, strokes: s.strokes, misses: s.misses, latency: s.timed ? s.ms / s.timed : null }));
}

export type Advice = { key: "slow" | "home" | "finger" | "faster" | "steady"; finger?: Finger };
/** What to do next. The student's own answer about the fingers weighs more than the speed. */
export function advise(accuracy: number, kept: 0 | 1 | 2 | null, keys: Stat[]): Advice {
  if (kept === 0) return { key: "home" };
  if (accuracy < 92) return { key: "slow" };
  const weak = byFinger(keys)
    .filter((f) => f.strokes >= 8 && f.misses >= 2)
    .sort((a, b) => b.misses / b.strokes - a.misses / a.strokes)[0];
  if (weak && (kept === 1 || weak.misses / weak.strokes > 0.08)) return { key: "finger", finger: weak.finger };
  if (kept === 1) return { key: "slow" };
  return { key: accuracy >= 97 ? "faster" : "steady" };
}
