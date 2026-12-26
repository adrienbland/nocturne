import type { BudgetPeriod } from "@nocturne/shared";
import { addDays, addMonth, dayOf, daysInMonth, monthOf } from "./budget-money.js";
import { daysBetween } from "../lib/time.js";

/** Finds what comes back regularly, and works out when it comes next. */

export interface Payment {
  id: string;
  date: string;
  cents: number;
  key: string;
  /** The shop's name when it sells subscriptions: its label may change from one month to the next. Takes the place of `key`. */
  group?: string | null;
  label: string;
  categoryId: string | null;
  /** The shop, when it is known, and what it sells. */
  brand?: string | null;
  service?: string | null;
  /** Bought in several times: how many payments in all. */
  parts?: number | null;
}
export interface Schedule {
  period: BudgetPeriod;
  /** A date it falls on, and the wanted day of the month (31 stays 31 after a February). */
  anchor: string;
  day: number;
}
export interface Detected extends Schedule {
  key: string;
  label: string;
  cents: number;
  anyAmount: boolean;
  categoryId: string | null;
  payments: Payment[];
}

/** `slack`: how many days early or late a payment still counts for its date. */
const PERIODS: Record<BudgetPeriod, { min: number; max: number; need: number; months: number; slack: number; perYear: number }> = {
  week: { min: 6, max: 8, need: 4, months: 0, slack: 2, perYear: 52 },
  month: { min: 25, max: 36, need: 3, months: 1, slack: 6, perYear: 12 },
  quarter: { min: 82, max: 100, need: 3, months: 3, slack: 10, perYear: 4 },
  year: { min: 350, max: 381, need: 2, months: 12, slack: 16, perYear: 1 },
};
export const slack = (p: BudgetPeriod) => PERIODS[p].slack;
export const perYear = (p: BudgetPeriod) => PERIODS[p].perYear;

/** The nth date after (or before) the anchor. Always counted from the anchor, so days never drift. */
export function occurrence(s: Schedule, n: number): string {
  if (s.period === "week") return addDays(s.anchor, 7 * n);
  return dayOf(addMonth(monthOf(s.anchor), n * PERIODS[s.period].months), s.day);
}
/** Every date from `from` to `to`, both included. */
export function occurrences(s: Schedule, from: string, to: string): string[] {
  const step = s.period === "week" ? 7 : PERIODS[s.period].months * 30.44;
  let n = Math.floor(daysBetween(s.anchor, from) / step) - 1;
  const out: string[] = [];
  for (let d = occurrence(s, n); d <= to; d = occurrence(s, ++n)) if (d >= from) out.push(d);
  return out;
}

/** "Paiement 4X", "3X 4X Oney": the number of payments. When it says two, the smaller: nothing is announced that may never come. */
export function partsOf(raw: string): number | null {
  const m = [...raw.matchAll(/(?:^|[^\w])(\d{1,2}) ?X(?![\w])/gi)].map((x) => Number(x[1])).filter((n) => n >= 2 && n <= 12);
  return m.length ? Math.min(...m) : null;
}
/**
 * What is still owed on purchases paid in several times: one payment a month, nearly the same amount.
 * One that is ten days late was settled early: nothing more is expected.
 */
export function installments(payments: Payment[], today: string): { label: string; date: string; cents: number; categoryId: string | null }[] {
  const plans: { of: number; paid: Payment[] }[] = [];
  for (const p of payments) {
    if (!p.parts || p.cents >= 0 || p.date > today) continue;
    const last = (x: (typeof plans)[number]) => x.paid[x.paid.length - 1]!;
    const gap = (x: (typeof plans)[number]) => Math.abs(last(x).cents - p.cents);
    const fits = plans
      .filter((x) => x.of === p.parts && x.paid.length < x.of && gap(x) <= Math.abs(p.cents) * 0.06 && daysBetween(last(x).date, p.date) >= 20 && daysBetween(last(x).date, p.date) <= 42)
      .sort((a, b) => gap(a) - gap(b))[0];
    if (fits) fits.paid.push(p);
    else plans.push({ of: p.parts, paid: [p] });
  }
  return plans.flatMap(({ of, paid }) => {
    const last = paid[paid.length - 1]!;
    const s: Schedule = { period: "month", anchor: last.date, day: Number(last.date.slice(8)) };
    if (daysBetween(occurrence(s, 1), today) > 10) return [];
    return Array.from({ length: of - paid.length }, (_, i) => ({ label: `${last.label} (${paid.length + i + 1}/${of})`, date: occurrence(s, i + 1), cents: last.cents, categoryId: last.categoryId }));
  });
}

/** The expected dates, each with the payment that settled it (the closest one, used once). */
export function settle(s: Schedule, payments: { id: string; date: string }[], from: string, to: string) {
  const free = new Set(payments);
  const max = slack(s.period);
  return occurrences(s, from, to).map((date) => {
    let best: { id: string; date: string } | null = null;
    for (const p of free) {
      const gap = Math.abs(daysBetween(p.date, date));
      if (gap <= max && (!best || gap < Math.abs(daysBetween(best.date, date)))) best = p;
    }
    if (best) free.delete(best);
    return { date, paid: best };
  });
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
/** The day of the month it aims for: a month-end one counts as the 31st, a weekend delay is outvoted. */
export function usualDay(dates: string[]): number {
  if (dates.every((d) => Number(d.slice(8)) >= daysInMonth(monthOf(d)) - 1)) return 31;
  const count = new Map<number, number>();
  for (const d of dates) count.set(Number(d.slice(8)), (count.get(Number(d.slice(8))) ?? 0) + 1);
  const [day, n] = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  return n > 1 ? day : median(dates.map((d) => Number(d.slice(8))));
}

function regular(ps: Payment[]): BudgetPeriod | null {
  const last = ps.slice(-12);
  const gaps = last.slice(1).map((p, i) => daysBetween(last[i]!.date, p.date));
  for (const [name, p] of Object.entries(PERIODS) as [BudgetPeriod, (typeof PERIODS)[BudgetPeriod]][]) {
    if (last.length < p.need) continue;
    const good = gaps.filter((g) => g >= p.min && g <= p.max).length;
    // One payment missed now and then is still a subscription.
    const missed = gaps.filter((g) => g >= 2 * p.min && g <= 2 * p.max).length;
    if (good >= p.need - 1 && good + missed === gaps.length && missed <= gaps.length / 5) return name;
  }
  return null;
}
const spread = (ps: Payment[]) => {
  const xs = ps.slice(-12).map((p) => Math.abs(p.cents));
  const mid = median(xs);
  return Math.max(...xs.map((x) => Math.abs(x - mid))) / mid;
};

/** The next amount: the last one when the price is steady or has just changed, else the mean of the last three (energy bills). */
export function expected(ps: { cents: number }[]): number {
  const [c, b, a] = ps.slice(-3).reverse().map((p) => p.cents);
  const alike = (x: number, y: number) => Math.abs(x - y) <= Math.abs(y) * 0.02;
  return a === undefined || b === undefined || alike(b, c!) || alike(a, b) ? c! : Math.round((a + b + c!) / 3);
}

/** Two subscriptions of one merchant (2,99 and 9,99 at the same shop) are told apart by their amounts. */
function clusters(ps: Payment[]): Payment[][] {
  const out: Payment[][] = [];
  for (const p of [...ps].sort((a, b) => Math.abs(a.cents) - Math.abs(b.cents))) {
    const c = out[out.length - 1];
    if (c && Math.abs(p.cents) <= Math.abs(c[c.length - 1]!.cents) * 1.2) c.push(p);
    else out.push([p]);
  }
  return out.map((c) => c.sort((a, b) => (a.date < b.date ? -1 : 1)));
}

/**
 * One subscription picked out of everything a shop sold at that price: from the latest payment,
 * back one period at a time. Only for who sells subscriptions: a daily coffee has such a line too.
 */
function chain(ps: Payment[]): Payment[] {
  const { min, max } = PERIODS.month;
  let best: Payment[] = [];
  for (const end of ps.slice(-4)) {
    const line = [end];
    for (;;) {
      const next = line[0]!;
      const before = ps.filter((p) => daysBetween(p.date, next.date) >= min && daysBetween(p.date, next.date) <= max).sort((a, b) => Math.abs(daysBetween(a.date, next.date) - 30.4) - Math.abs(daysBetween(b.date, next.date) - 30.4))[0];
      if (!before) break;
      line.unshift(before);
    }
    if (line.length > best.length) best = line;
  }
  return best;
}
/** The payments of one subscription among those of its shop: one for each date, the closest price first. Followed backwards, so a price that crept up is not lost. */
export function follow(s: Schedule, ps: Payment[], cents: number): Payment[] {
  if (!ps.length) return [];
  const free = new Set(ps);
  const out: Payment[] = [];
  let ref = cents;
  for (const date of occurrences(s, addDays(ps[0]!.date, -slack(s.period)), addDays(ps[ps.length - 1]!.date, slack(s.period))).reverse()) {
    const near = [...free].filter((p) => Math.abs(daysBetween(p.date, date)) <= slack(s.period) && Math.abs(p.cents - ref) <= Math.max(200, Math.abs(ref) * 0.25));
    const p = near.sort((a, b) => Math.abs(a.cents - ref) - Math.abs(b.cents - ref) || Math.abs(daysBetween(a.date, date)) - Math.abs(daysBetween(b.date, date)))[0];
    if (!p) continue;
    free.delete(p);
    out.unshift(p);
    ref = p.cents;
  }
  return out;
}

/** `payments` sorted by date, transfers left out. Only what is still running today is returned. */
export function detect(payments: Payment[], today: string): Detected[] {
  const groups = new Map<string, Payment[]>();
  for (const p of payments) {
    if (!p.key || p.date > today) continue;
    const k = `${p.cents < 0 ? "-" : "+"}${p.group ?? p.key}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const out: Detected[] = [];
  const keep = (ps: Payment[], anyAmount: boolean): boolean => {
    const period = regular(ps);
    if (!period) return false;
    // Groceries every Saturday are a habit, not a subscription: amounts must hold, the more so when frequent.
    // Picked out of a shop's other payments, two alike prove little: the price itself must repeat.
    const limit = period === "week" ? 0.05 : !anyAmount ? (period === "month" ? 0.15 : 0.02) : period === "year" ? 0.3 : ps[0]!.cents > 0 ? 0.5 : 0.4;
    if (spread(ps) > limit) return false;
    const last = ps[ps.length - 1]!;
    if (daysBetween(last.date, today) > PERIODS[period].max + PERIODS[period].slack) return true; // ended
    const day = period === "week" ? Number(last.date.slice(8)) : usualDay(ps.slice(-12).map((p) => p.date));
    // The month the last payment was meant for: one drawn on the 1st for the 31st belongs to the month before.
    let anchor = last.date;
    if (period !== "week") {
      const near = [-1, 0, 1].map((n) => dayOf(addMonth(monthOf(last.date), n), day));
      anchor = near.sort((a, b) => Math.abs(daysBetween(a, last.date)) - Math.abs(daysBetween(b, last.date)))[0]!;
    }
    out.push({
      key: last.group ?? last.key,
      label: last.label,
      cents: expected(ps),
      anyAmount,
      categoryId: [...ps].reverse().find((p) => p.categoryId)?.categoryId ?? null,
      period,
      anchor,
      day,
      payments: ps,
    });
    return true;
  };
  for (const ps of groups.values()) {
    if (keep(ps, true)) continue;
    let rest = ps;
    if (ps[0]!.group)
      for (const cents of new Set(ps.map((p) => p.cents))) {
        const line = chain(ps.filter((p) => p.cents === cents));
        if (keep(line, false)) rest = rest.filter((p) => !line.includes(p));
      }
    for (const c of clusters(rest)) keep(c, false);
  }
  return out.sort((a, b) => Math.abs(b.cents) * perYear(b.period) - Math.abs(a.cents) * perYear(a.period));
}

/** A steady price that went up: the last two payments before were equal, this one is over 1 % and 10 c more. */
export function priceRise(payments: { id: string; date: string; cents: number }[]): { from: number; to: number; date: string; opId: string } | null {
  for (let i = payments.length - 1; i >= Math.max(2, payments.length - 4); i--) {
    const [a, b, c] = [payments[i - 2]!, payments[i - 1]!, payments[i]!];
    if (a.cents === b.cents && c.cents < 0 && b.cents - c.cents >= Math.max(10, Math.abs(b.cents) / 100)) return { from: Math.abs(b.cents), to: Math.abs(c.cents), date: c.date, opId: c.id };
  }
  return null;
}
