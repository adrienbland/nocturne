/** The small sums the drawings need, in cents. No clock and no screen in here: test/budget-vault.test.ts checks them. */

export const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/**
 * An envelope against the calendar. `mark`: the share that should be left tonight if it were spent evenly;
 * `perDay`: what each day left can take, today included. Null for a month that is not under way.
 */
export function pace(left: number, month: string, today: string): { mark: number; days: number; perDay: number } | null {
  if (today.slice(0, 7) !== month) return null;
  const all = daysIn(month);
  const day = Number(today.slice(8, 10));
  const days = all - day + 1;
  return { mark: 1 - day / all, days, perDay: Math.max(0, Math.floor(left / days)) };
}

/** What a purchase today does to the days before the pay. `gone`: how many of those days it eats at the usual share. */
export function afford(remaining: number, daysLeft: number, price: number) {
  const days = Math.max(1, daysLeft);
  const before = Math.floor(Math.max(0, remaining) / days);
  const after = remaining - price;
  return { left: after, before, after: Math.floor(Math.max(0, after) / days), gone: before > 0 ? price / before : null, ok: after >= 0 };
}

/**
 * Savings left to grow: the same amount put in at the end of each month, the interest of the year added on
 * its last month, as French regulated accounts do. `ceiling` stops the deposits, never the interest.
 */
export function grow(cents: number, monthly: number, percent: number, months: number, ceiling: number | null = null): { cents: number; put: number; interest: number }[] {
  let held = cents;
  let put = 0;
  let interest = 0;
  let waiting = 0;
  const out = [{ cents, put, interest }];
  for (let i = 1; i <= months; i++) {
    waiting += (held * percent) / 1200;
    const room = ceiling === null ? monthly : Math.max(0, Math.min(monthly, ceiling - held));
    held += room;
    put += room;
    if (i % 12 === 0) {
      const paid = Math.floor(waiting);
      held += paid;
      interest += paid;
      waiting -= paid;
    }
    out.push({ cents: held + (i % 12 ? Math.floor(waiting) : 0), put, interest: interest + (i % 12 ? Math.floor(waiting) : 0) });
  }
  return out;
}

/** Yearly cost of a few subscriptions taken off the wall. */
export const relief = (items: { id: string; yearCents: number; paidBack?: boolean }[], off: ReadonlySet<string>) => items.reduce((n, r) => n + (off.has(r.id) && !r.paidBack ? Math.max(0, -r.yearCents) : 0), 0);

/** Widths for things whose amounts go from 1 to 100 and must all stay readable: the square root, between two bounds. */
export const breadth = (cents: number, most: number, low: number, high: number) => Math.round(low + (high - low) * Math.sqrt(Math.min(1, Math.max(0, cents) / Math.max(1, most))));

/** Savings in bars of a round sum: how many are whole or begun, how many the ceiling allows, what one is worth. */
export function bars(balance: number, ceiling: number | null): { worth: number; full: number; total: number } {
  const all = Math.max(balance, ceiling ?? 0, 1);
  const worth = [5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000].find((w) => all / w <= 24) ?? Math.ceil(all / 24 / 1_000_000) * 1_000_000;
  const full = Math.max(0, balance) / worth;
  return { worth, full, total: Math.max(1, Math.ceil(all / worth)) };
}

/** How many months of the usual spending a sum pays, tenths kept. */
export const months = (total: number, monthly: number) => (monthly > 0 ? Math.floor((Math.max(0, total) / monthly) * 10) / 10 : 0);
