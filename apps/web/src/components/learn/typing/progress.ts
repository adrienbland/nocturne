import type { KeyStat, TypingProgress, TypingWeek } from "@nocturne/shared";
import { fingerOf, type Finger } from "./keyboard";

/** What the weeks say, without the page. */

const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T12:00:00`);
export const iso = (ms: number) => new Date(ms).toLocaleDateString("sv");
export const mondayOf = (now: number) => {
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d.getTime());
};

export type Reach = { state: "done" | "few" | "flat" } | { state: "on"; date: string; gain: number };
/** When a speed will be reached if the last weeks go on: a straight line through at most eight of them. */
export function reach(weeks: TypingWeek[], goal: number): Reach {
  const w = weeks.filter((x) => x.wpm !== null).slice(-8);
  const last = w.at(-1);
  if (last && last.wpm! >= goal) return { state: "done" };
  if (w.length < 3) return { state: "few" };
  const x = w.map((k) => (at(k.week) - at(w[0]!.week)) / (7 * DAY));
  const y = w.map((k) => k.wpm!);
  const mean = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
  const [mx, my] = [mean(x), mean(y)];
  const gain = x.reduce((s, v, i) => s + (v - mx) * (y[i]! - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const now = my + gain * (x.at(-1)! - mx);
  const left = (goal - now) / gain;
  // Two years ahead is no forecast.
  if (gain < 0.15 || left > 104) return { state: "flat" };
  return { state: "on", date: iso(at(last!.week) + Math.max(1, left) * 7 * DAY), gain: Math.round(gain * 10) / 10 };
}

export interface FingerWeek {
  week: string;
  ms: number | null;
  misses: number;
}
/** One finger week by week; a week with too few strokes says nothing. */
export function fingerWeeks(keys: TypingProgress["keys"], finger: Finger, min = 30): FingerWeek[] {
  const m = new Map<string, { n: number; misses: number; ms: number; timed: number }>();
  for (const [week, key, hits, misses, ms, timed] of keys) {
    if (fingerOf(key) !== finger) continue;
    const s = m.get(week) ?? { n: 0, misses: 0, ms: 0, timed: 0 };
    m.set(week, { n: s.n + hits + misses, misses: s.misses + misses, ms: s.ms + ms, timed: s.timed + timed });
  }
  return [...m].filter(([, s]) => s.n >= min).map(([week, s]) => ({ week, ms: s.timed ? s.ms / s.timed : null, misses: (100 * s.misses) / s.n }));
}
/** Mean time of each finger between four and eight weeks ago: what this month is held against. */
export function fingersBefore(keys: TypingProgress["keys"], now: number): Map<Finger, number> {
  const [from, to] = [mondayOf(now - 56 * DAY), mondayOf(now - 28 * DAY)];
  const m = new Map<Finger, { ms: number; timed: number }>();
  for (const [week, key, , , ms, timed] of keys) {
    const f = fingerOf(key);
    if (!f || week < from || week >= to) continue;
    const s = m.get(f) ?? { ms: 0, timed: 0 };
    m.set(f, { ms: s.ms + ms, timed: s.timed + timed });
  }
  return new Map([...m].filter(([, s]) => s.timed >= 30).map(([f, s]) => [f, s.ms / s.timed]));
}

export interface Pair {
  key: string;
  n: number;
  ms: number | null;
  misses: number;
}
/** Pairs of small letters, and the letters they are made of, in order. */
export function pairMap(stats: KeyStat[]): { pairs: Map<string, Pair>; letters: string[]; median: number } {
  const pairs = new Map<string, Pair>();
  const used = new Set("abcdefghijklmnopqrstuvwxyz");
  for (const s of stats) {
    if (!/^\p{Ll}{2}$/u.test(s.key)) continue;
    const n = s.hits + s.misses;
    pairs.set(s.key, { key: s.key, n, ms: s.timed >= 3 ? s.ms / s.timed : null, misses: s.misses / n });
    if (n >= 3) for (const c of s.key) used.add(c);
  }
  const times = [...pairs.values()].flatMap((p) => (p.ms === null ? [] : [p.ms])).sort((a, b) => a - b);
  return { pairs, letters: [...used].sort((a, b) => a.localeCompare(b, "fr")), median: times[Math.floor(times.length / 2)] ?? 0 };
}
