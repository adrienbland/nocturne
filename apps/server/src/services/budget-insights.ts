import type Database from "better-sqlite3";
import { addDays } from "./budget-money.js";
import { labelKey } from "./budget-import.js";

/** What stands out in the operations: payments that look doubled, spending out of the ordinary, who owes whom. */

export interface Pair {
  a: string;
  b: string;
  da: string;
  db: string;
  cents: number;
  la: string;
  lb: string;
  /** One import held both: the bank itself says there are two. */
  together: number;
}
/**
 * again: not in a same file, up to three days apart, with a word of the label in common (or the same day by hand).
 * twice: the bank shows it twice the same day, same label, 5 € or more, in the last two months; worth a look, no more.
 */
export function duplicates(pairs: Pair[], today: string): { a: string; b: string; kind: "again" | "twice" }[] {
  const used = new Set<string>();
  const out: { a: string; b: string; kind: "again" | "twice" }[] = [];
  const recent = addDays(today, -60);
  for (const p of pairs) {
    if (used.has(p.a) || used.has(p.b)) continue;
    const [x, y] = [labelKey(p.la), labelKey(p.lb)];
    const words = new Set(x.split(" ").filter((w) => w.length > 2));
    const alike = x === y || y.split(" ").some((w) => words.has(w));
    const kind = p.together ? (p.da === p.db && x === y && Math.abs(p.cents) >= 500 && p.da >= recent ? "twice" : null) : alike ? "again" : null;
    if (!kind) continue;
    used.add(p.a).add(p.b);
    out.push({ a: p.a, b: p.b, kind });
  }
  return out;
}

export interface Spending {
  id: string;
  date: string;
  categoryId: string | null;
  /** Negative. */
  cents: number;
  label: string;
}
/**
 * Since `since`: 50 € or more, over three times the usual amount of its category and more than anything
 * seen there in the six months before. With fewer than eight payments to compare, nothing is said. A shop
 * one goes to often is compared with itself: a full trolley is not unusual because bread costs little.
 */
export function unusual(rows: Spending[], since: string): (Spending & { usual: number })[] {
  const past = new Map<string | null, number[]>();
  const shops = new Map<string, number[]>();
  for (const r of rows) if (r.date <= since) shops.set(r.label, [...(shops.get(r.label) ?? []), -r.cents]);
  for (const r of rows) if (r.date <= since) past.set(r.categoryId, [...(past.get(r.categoryId) ?? []), -r.cents]);
  return rows.flatMap((r) => {
    const shop = shops.get(r.label) ?? [];
    const seen = shop.length >= 4 ? shop : past.get(r.categoryId);
    if (r.date <= since || -r.cents < 5000 || !seen || seen.length < (seen === shop ? 4 : 8)) return [];
    const sorted = [...seen].sort((a, b) => a - b);
    const usual = sorted[Math.floor(sorted.length / 2)]!;
    return -r.cents > usual * 3 && -r.cents > sorted[sorted.length - 1]! ? [{ ...r, usual }] : [];
  });
}

/** `total` in equal parts, to the cent: the first ones take the cent too many. */
export function equalParts(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => base + (i < total - base * n ? 1 : 0));
}

/** Person → what they owe me (negative: what I owe them). What friends owe one another is their business. */
export function sharedBalances(db: Database.Database): Map<string, number> {
  const rows = db
    .prepare(
      `SELECT p.person AS who, SUM(p.cents) AS n FROM budget_shared s JOIN budget_shared_parts p ON p.shared_id = s.id WHERE s.payer = 'me' AND p.person != 'me' GROUP BY p.person
       UNION ALL SELECT s.payer, -SUM(p.cents) FROM budget_shared s JOIN budget_shared_parts p ON p.shared_id = s.id WHERE s.payer != 'me' AND p.person = 'me' GROUP BY s.payer`,
    )
    .all() as { who: string; n: number }[];
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.who, (out.get(r.who) ?? 0) + r.n);
  return out;
}
