import type { BudgetProduct, BudgetRate, BudgetSavingsKind } from "@nocturne/shared";
import { addDays, addMonth } from "./budget-money.js";

/**
 * French savings accounts: official rates with their dates, ceilings, tax, and the rule of the fortnight.
 * Checked on RATES_CHECKED on service-public.gouv.fr and in the orders of the Journal officiel. The rates
 * of the Livret A family can change on 1 February and 1 August: RATES_UNTIL is the day the current ones end.
 */
export const RATES_CHECKED = "2026-12-24";
export const RATES_UNTIL = "2027-01-31";

const TABLE: Partial<Record<BudgetSavingsKind, [string, number][]>> = {
  livret_a: [["2023-02-01", 3], ["2025-02-01", 2.4], ["2025-08-01", 1.7], ["2026-02-01", 1.5], ["2026-08-01", 1.7]],
  lep: [["2023-02-01", 6.1], ["2023-08-01", 6], ["2024-02-01", 5], ["2024-08-01", 4], ["2025-02-01", 3.5], ["2025-08-01", 2.7], ["2026-02-01", 2.5]],
  cel: [["2023-02-01", 2], ["2025-02-01", 1.5], ["2025-08-01", 1.25], ["2026-02-01", 1], ["2026-08-01", 1.25]],
  // By opening date: a plan keeps the rate of its first day.
  pel: [["2016-08-01", 1], ["2023-01-01", 2], ["2024-01-01", 2.25], ["2025-01-01", 1.75], ["2026-01-01", 2]],
};
TABLE.ldds = TABLE.livret_a;
// At least the rate of the Livret A: each bank may give more.
TABLE.livret_jeune = TABLE.livret_a;

const page = (id: string) => `https://www.service-public.gouv.fr/particuliers/vosdroits/${id}`;
/** Ceilings in cents. Tax: flat rate on the interest, income tax and social levies together. */
export const PRODUCTS: Record<BudgetSavingsKind, { tax: number; ceiling: number | null; source: string }> = {
  livret_a: { tax: 0, ceiling: 2_295_000, source: page("F2365") },
  ldds: { tax: 0, ceiling: 1_200_000, source: page("F2368") },
  lep: { tax: 0, ceiling: 1_000_000, source: page("F2367") },
  livret_jeune: { tax: 0, ceiling: 160_000, source: page("F2904") },
  cel: { tax: 30, ceiling: 1_530_000, source: page("F16136") },
  pel: { tax: 30, ceiling: 6_120_000, source: page("F16140") },
  pea: { tax: 0, ceiling: 15_000_000, source: page("F2385") },
  other: { tax: 31.4, ceiling: null, source: page("F2329") },
};
export const KINDS = Object.keys(PRODUCTS) as BudgetSavingsKind[];

/** The official table with the user's own lines over it, oldest first. */
export function rates(own: { kind: BudgetSavingsKind; from: string; percent: number }[]): BudgetRate[] {
  const out = new Map<string, BudgetRate>();
  for (const kind of KINDS) for (const [from, percent] of TABLE[kind] ?? []) out.set(`${kind} ${from}`, { kind, from, percent, own: false });
  for (const r of own) out.set(`${r.kind} ${r.from}`, { ...r, own: true });
  return [...out.values()].sort((a, b) => (a.kind === b.kind ? (a.from < b.from ? -1 : 1) : KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind)));
}
/** Percent on that day; before the first known one, the first one. Null when the product has no rate. */
export function rateOn(table: BudgetRate[], kind: BudgetSavingsKind, date: string): BudgetRate | null {
  const mine = table.filter((r) => r.kind === kind);
  return mine.filter((r) => r.from <= date).pop() ?? mine[0] ?? null;
}
export const products = (table: BudgetRate[], today: string): BudgetProduct[] => KINDS.map((kind) => ({ kind, percent: rateOn(table, kind, today)?.percent ?? null, ...PRODUCTS[kind] }));

export interface Fortnight {
  from: string;
  to: string;
}
/** The 24 fortnights of a year: 1st to 15th, 16th to the end of the month. */
export function fortnights(year: number): Fortnight[] {
  return Array.from({ length: 12 }, (_, m) => `${year}-${String(m + 1).padStart(2, "0")}`).flatMap((m) => [
    { from: `${m}-01`, to: `${m}-15` },
    { from: `${m}-16`, to: addDays(`${addMonth(m, 1)}-01`, -1) },
  ]);
}
/**
 * Interest of a year, by the rule of the fortnight: money paid in counts from the next 1st or 16th, money
 * taken out stops counting at the end of the fortnight before. Each of the 24 is worth 1/24 of the rate.
 * `earned`: fortnights already over; `year`: all of them, nothing else moving. Cents, before tax.
 */
export function interest(i: { year: number; today: string; since: string; start: number; moves: { date: string; cents: number }[]; percent: (date: string) => number }): { earned: number; year: number } {
  let earned = 0;
  let year = 0;
  for (const f of fortnights(i.year)) {
    if (f.from < i.since) continue;
    const balance = i.start + i.moves.reduce((n, m) => n + (m.cents > 0 ? (m.date < f.from ? m.cents : 0) : m.date <= f.to ? m.cents : 0), 0);
    const gain = (Math.max(0, balance) * i.percent(f.from)) / 100 / 24;
    year += gain;
    if (f.to < i.today) earned += gain;
  }
  return { earned: Math.round(earned), year: Math.round(year) };
}
