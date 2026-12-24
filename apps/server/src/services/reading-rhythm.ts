import type { ReadingRhythm } from "@nocturne/shared";
import { daysBetween } from "../lib/time.js";

/** What the past releases of a series say of the next one. Days are local, "YYYY-MM-DD". */

const plus = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)]!;

/** The days something new came out: a chapter further than all those before it. */
export function newDays(releases: { to: number; day: string }[]): { day: string; to: number }[] {
  const out: { day: string; to: number }[] = [];
  let top = -1;
  for (const r of [...releases].sort((a, b) => a.day.localeCompare(b.day) || a.to - b.to)) {
    if (r.to <= top) continue;
    top = r.to;
    // Several the same day are one arrival.
    if (out.at(-1)?.day === r.day) out.at(-1)!.to = r.to;
    else out.push({ day: r.day, to: r.to });
  }
  return out;
}

export function rhythm(releases: { to: number; day: string }[], today: string): ReadingRhythm | null {
  const days = newDays(releases).slice(-13);
  if (days.length < 4) return null;
  const gaps = days.slice(1).map((d, i) => daysBetween(days[i]!.day, d.day));
  // A season's rest is not part of the pace.
  const usual = middle(gaps);
  const kept = gaps.filter((g) => g <= Math.max(usual * 2.6, usual + 5));
  const every = Math.max(1, Math.round((kept.reduce((a, b) => a + b, 0) / kept.length) * 10) / 10);
  const last = days.at(-1)!.day;
  const since = daysBetween(last, today);

  // Most of the recent ones on one day of the week (or the day after, for those that slip past midnight).
  const recent = days.slice(-8);
  const count = Array.from({ length: 7 }, (_, w) => recent.filter((d) => weekdayOf(d.day) === w).length);
  const top = count.indexOf(Math.max(...count));
  const weekly = every >= 5.5 && every <= 31;
  const weekday = weekly && count[top]! / recent.length >= 0.5 ? top : null;

  const near = kept.filter((g) => Math.abs(g - usual) <= Math.max(1, usual * 0.2)).length;
  const sure = Math.round((near / gaps.length) * 100) / 100;
  const asleep = since > Math.max(every * 4, 28);
  let next: string | null = null;
  if (!asleep && sure >= 0.3) {
    next = plus(last, Math.max(1, Math.round(usual)));
    if (weekday !== null) {
      // The nearest such day to the one expected.
      const off = ((weekday - weekdayOf(next) + 10) % 7) - 3;
      next = plus(next, off);
      if (next <= last) next = plus(next, 7);
    }
    // Late: it can come any day, today first.
    if (next < today) next = today;
  }
  return { every, weekday, next, sure, asleep };
}
