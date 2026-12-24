import type { BudgetForecastDay, BudgetRemaining, BudgetWhatIf } from "@nocturne/shared";
import { daysBetween } from "../lib/time.js";
import { addDays, addMonth, dayOf, daysInMonth, monthOf, share, weekday } from "./budget-money.js";

/** The sums behind the overview: next payday, what is left until then, the days ahead. Pure functions. */

export type Weekend = "none" | "before" | "after";
export function payday(month: string, day: number, weekend: Weekend): string {
  const d = dayOf(month, day);
  const w = weekday(d);
  if (weekend === "none" || (w !== 0 && w !== 6)) return d;
  if (weekend === "before") return addDays(d, w === 6 ? -1 : -2);
  return addDays(d, w === 6 ? 2 : 1);
}
/**
 * The next payday after today. `paid(date)` says whether the salary meant for that day has already
 * come (null: no known salary): one that came early is skipped, one a few days late is still awaited.
 */
export function nextPayday(today: string, day: number, weekend: Weekend, paid: (date: string) => boolean | null = () => null): string {
  for (let i = -1; ; i++) {
    const d = payday(addMonth(monthOf(today), i), day, weekend);
    if (d <= today) {
      if (daysBetween(d, today) <= 3 && paid(d) === false) return today;
    } else if (!(daysBetween(today, d) <= 6 && paid(d))) return d;
  }
}

export interface Envelope {
  categoryId: string;
  amount: number;
  carry: boolean;
}
/**
 * What an envelope holds at the start of each month and what is left of it. `amount(m)` is null while
 * the envelope does not exist. Carry-over takes the balance as it is, overspending included.
 */
export function carryOver(months: string[], amount: (m: string) => number | null, spent: (m: string) => number, carry: boolean, moved: (m: string) => number = () => 0) {
  let left = 0;
  return months.map((month) => {
    const a = amount(month);
    const carried = carry && a !== null ? left : 0;
    const s = spent(month);
    const mv = a === null ? 0 : moved(month);
    left = a === null ? 0 : a + carried + mv - s;
    return { month, amount: a ?? 0, carried, moved: mv, spent: s, left };
  });
}

export interface Due {
  /** The subscription it comes from. */
  id?: string;
  label: string;
  date: string;
  /** Signed: negative to pay. */
  cents: number;
  categoryId: string | null;
}
export interface RemainingInput {
  today: string;
  payday: string;
  balance: number;
  /** Operations already entered for days to come. */
  planned: { date: string; cents: number }[];
  /** Confirmed subscriptions still to come, late ones included (at their original date). */
  due: Due[];
  /** What is left in each envelope this month, and its amount for a later month. */
  left: { categoryId: string; cents: number }[];
  later: (month: string) => { categoryId: string; amount: number; spent: number }[];
}
/**
 * Current accounts − subscriptions to come − what envelopes still hold, until the day before payday.
 *
 * A subscription whose category has an envelope is paid from that envelope: the envelope counts for
 * whichever is larger, what it still holds or what those subscriptions will take. It is never added twice.
 * Months: this month's envelopes count in full, unless payday comes in the first half of the month, where
 * the new salary will pay for the rest: then, as for the month payday falls in, by the share of days before it.
 */
export function remaining(i: RemainingInput): BudgetRemaining {
  const before = (d: string) => d < i.payday || (i.payday === i.today && d <= i.today);
  const due = i.due.filter((d) => before(d.date) && d.cents < 0);
  const out: BudgetRemaining = {
    balance: i.balance,
    planned: i.planned.filter((p) => before(p.date)).reduce((n, p) => n + p.cents, 0),
    subscriptions: [],
    covered: [],
    envelopes: [],
    subscriptionsTotal: 0,
    envelopesTotal: 0,
    remaining: 0,
  };
  const now = monthOf(i.today);
  const last = monthOf(i.payday);
  const used = new Set<Due>();
  for (let m = now; m <= last; m = addMonth(m, 1)) {
    const total = daysInMonth(m);
    const until = m === last ? Number(i.payday.slice(8)) - 1 : total;
    const rows =
      m === now
        ? i.left.map((e) => {
            const from = Number(i.today.slice(8));
            const partial = m === last && until < 15;
            return { categoryId: e.categoryId, partial, cents: partial ? Math.round((Math.max(0, e.cents) * Math.max(0, until - from + 1)) / (total - from + 1)) : e.cents };
          })
        : i.later(m).map((e) => ({ categoryId: e.categoryId, partial: until < total, cents: Math.round((e.amount * until) / total) - e.spent }));
    for (const e of rows) {
      // A late subscription belongs to this month.
      const subs = due.filter((d) => d.categoryId === e.categoryId && (monthOf(d.date) === m || (m === now && d.date < i.today)));
      subs.forEach((d) => used.add(d));
      const cents = Math.max(0, e.cents, -subs.reduce((n, d) => n + d.cents, 0));
      if (cents) out.envelopes.push({ categoryId: e.categoryId, month: m, cents, partial: e.partial });
    }
  }
  const line = (d: Due) => ({ label: d.label, date: d.date, cents: d.cents });
  for (const d of due) (used.has(d) ? out.covered : out.subscriptions).push(line(d));
  out.subscriptionsTotal = -out.subscriptions.reduce((n, d) => n + d.cents, 0);
  out.envelopesTotal = out.envelopes.reduce((n, e) => n + e.cents, 0);
  out.remaining = out.balance + out.planned - out.subscriptionsTotal - out.envelopesTotal;
  return out;
}

export interface ForecastInput {
  today: string;
  days: number;
  balance: number;
  planned: { date: string; cents: number; label: string }[];
  /** Subscriptions and salary, late ones included. */
  due: Due[];
  left: { categoryId: string; cents: number }[];
  later: (month: string) => { categoryId: string; amount: number; spent: number }[];
  /** Usual spending per 90 days in the categories without an envelope. */
  usual90: number;
  /** Standard deviation of a day's spending. */
  noise?: number;
}
/** The balance at the end of each day to come, today first. */
export function forecast(i: ForecastInput): BudgetForecastDay[] {
  const now = monthOf(i.today);
  const total = daysInMonth(now);
  const day0 = Number(i.today.slice(8));
  // What envelopes will still see go out in a month, subscriptions apart (they have their own date).
  const free = new Map<string, number>();
  const monthly = (m: string) => {
    if (!free.has(m)) {
      const rows = m === now ? i.left : i.later(m).map((e) => ({ categoryId: e.categoryId, cents: e.amount - e.spent }));
      free.set(
        m,
        rows.reduce((n, e) => {
          const subs = i.due.filter((d) => d.categoryId === e.categoryId && d.cents < 0 && (monthOf(d.date) === m || (m === now && d.date < i.today)));
          return n + Math.max(0, e.cents + subs.reduce((a, d) => a + d.cents, 0));
        }, 0),
      );
    }
    return free.get(m)!;
  };
  let certain = i.balance;
  let drift = 0;
  const out: BudgetForecastDay[] = [];
  for (let k = 0; k <= i.days; k++) {
    const date = addDays(i.today, k);
    const m = monthOf(date);
    // What is due today or late is expected tomorrow: today's balance is what the bank says.
    const events = [...i.due.filter((d) => (k === 1 ? d.date <= date : k > 1 && d.date === date)), ...i.planned.filter((p) => k > 0 && p.date === date)];
    certain += events.reduce((n, e) => n + e.cents, 0);
    if (k > 0) {
      const n = m === now ? total - day0 : daysInMonth(m);
      drift += share(monthly(m), n, m === now ? k : Number(date.slice(8))) + share(i.usual90, 90, k);
    }
    // Days add up like a random walk; spending nothing at all is the best that can happen.
    const width = Math.round(1.645 * (i.noise ?? 0) * Math.sqrt(k));
    const likely = certain - drift;
    out.push({ date, certain, likely, low: likely - width, high: Math.max(likely, Math.min(certain, likely + width)), events: events.map((e) => ({ label: e.label, cents: e.cents })) });
  }
  return out;
}

/**
 * "What if": the payments to come once the changes are applied. A purchase or a new monthly amount is
 * added at its dates; a new salary replaces the known one from its day on; a stopped subscription goes.
 */
export function withChanges(due: Due[], changes: BudgetWhatIf[], salaryId: string | null, to: string): Due[] {
  let out = [...due];
  for (const c of changes) {
    if (c.kind === "salary") out = out.map((d) => (salaryId && d.id === salaryId && d.date >= c.date ? { ...d, cents: Math.abs(c.cents) } : d));
    else if (c.kind === "stop") out = out.filter((d) => d.id !== c.recurringId || d.date < c.date);
    else if (c.kind === "once") {
      if (c.date <= to) out.push({ label: c.label, date: c.date, cents: c.cents, categoryId: null });
    } else {
      const day = Number(c.date.slice(8));
      for (let m = monthOf(c.date); dayOf(m, day) <= to && (!c.until || dayOf(m, day) <= c.until); m = addMonth(m, 1)) out.push({ label: c.label, date: dayOf(m, day), cents: c.cents, categoryId: null });
    }
  }
  return out;
}

/**
 * What can still be spent today without eating into the days after: the share of the day, worked out on
 * what there was this morning, less what today already took.
 */
export function leftToday(remaining: number, daysLeft: number, spentToday: number): number {
  return Math.floor((remaining + spentToday) / Math.max(1, daysLeft)) - spentToday;
}
/** The month a goal is reached, putting `monthly` aside from this month on. */
export function reachedIn(left: number, monthly: number, month: string): string | null {
  return left <= 0 || monthly <= 0 ? null : addMonth(month, Math.ceil(left / monthly) - 1);
}
