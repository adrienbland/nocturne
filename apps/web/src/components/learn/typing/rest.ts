/** The hands behind the figures: how long they have been at it, and what does them good. */

export const TIPS = ["wrists", "light", "height", "shoulders", "chair", "screen", "rest", "warm", "slow", "pain"] as const;
export type Tip = (typeof TIPS)[number];
/** One a day, the same all day long. */
export const tipOf = (now = new Date()): Tip => TIPS[Math.floor(now.getTime() / 86_400_000) % TIPS.length]!;

export const STRETCHES = ["open", "wrists", "shoulders", "eyes"] as const;
export const STRETCH_S = 10;

/** Four minutes without typing are a rest. */
const REST = 4 * 60_000;
/** After this long in a row, a pause is offered. */
export const LONG_MIN = 12;

export interface Stretch {
  from: number;
  to: number;
  accuracy: number[];
}
/** One more run: it goes on the same stretch unless the hands rested before it. */
export function practise(s: Stretch | null, now: number, ms: number, accuracy: number): Stretch {
  const begun = now - ms;
  return s && begun - s.to <= REST ? { from: s.from, to: now, accuracy: [...s.accuracy, accuracy] } : { from: begun, to: now, accuracy: [accuracy] };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/** What to say after a run, if anything: mistakes that climb say more than the clock. */
export function needsRest(s: Stretch | null): { why: "tired" | "long"; minutes: number } | null {
  if (!s) return null;
  const minutes = Math.round((s.to - s.from) / 60_000);
  if (s.accuracy.length >= 6 && minutes >= 5 && mean(s.accuracy.slice(-3)) < mean(s.accuracy.slice(0, 3)) - 3) return { why: "tired", minutes };
  return minutes >= LONG_MIN ? { why: "long", minutes } : null;
}

/** The stretch under way in this window. */
let current: Stretch | null = null;
export const ran = (ms: number, accuracy: number) => void (current = practise(current, Date.now(), ms, accuracy));
export const rested = () => void (current = null);
export const tiredness = () => needsRest(current);
