import type { BudgetReport, BudgetReportRow } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { Budget } from "./budget.js";
import { labelKey } from "./budget-import.js";
import { brandOf } from "./budget-merchants.js";
import { addMonth, dayOf, monthOf } from "./budget-money.js";

/** Looking back: a period, month by month, against another one. Transfers between own accounts and corrections are left out. */

export interface ReportQuery {
  /** Months, both included. */
  from: string;
  to: string;
  /** The same length just before, or the same months a year before. */
  compare: "before" | "year";
  account?: string;
}
export const monthsBetween = (a: string, b: string) => Number(b.slice(0, 4)) * 12 + Number(b.slice(5, 7)) - Number(a.slice(0, 4)) * 12 - Number(a.slice(5, 7)) + 1;
/** Share kept of the income, 4 decimals; null without income. */
export const savingsRate = (income: number, spent: number) => (income > 0 ? Math.round(((income - spent) / income) * 10_000) / 10_000 : null);

/** A period still running is compared with the same days of the other one, not with whole months. */
export function periods(q: Pick<ReportQuery, "from" | "to" | "compare">, today: string) {
  const n = monthsBetween(q.from, q.to);
  const back = q.compare === "year" ? 12 : n;
  const now = monthOf(today);
  const partial = q.to >= now && q.from <= now && today !== dayOf(now, 31);
  const end = q.to >= now ? today : dayOf(q.to, 31);
  const last = addMonth(partial ? now : q.to, -back);
  return {
    count: n,
    from: `${q.from}-01`,
    to: end,
    partial,
    previous: { from: `${addMonth(q.from, -back)}-01`, to: dayOf(last, partial ? Number(today.slice(8)) : 31) },
  };
}

export class BudgetReports {
  constructor(
    private db: Database.Database,
    private budget: Budget,
  ) {}

  report(q: ReportQuery): BudgetReport {
    const p = periods(q, this.budget.today());
    const months = Array.from({ length: p.count }, (_, i) => addMonth(q.from, i));
    const at = new Map(months.map((m, i) => [m, i]));
    const byAccount = q.account ? "AND account_id = ?" : "";
    const args = q.account ? [q.account] : [];
    type Sum = { c: string | null; f: "income" | "expense"; m: string; n: number };
    const sums = (from: string, to: string) =>
      this.db
        .prepare(`SELECT category_id AS c, flow AS f, substr(date, 1, 7) AS m, SUM(amount_cents) AS n FROM budget_lines WHERE neutral = 0 AND date >= ? AND date <= ? ${byAccount} GROUP BY 1, 2, 3`)
        .all(from, to, ...args) as Sum[];

    const rows = { income: new Map<string | null, BudgetReportRow>(), expense: new Map<string | null, BudgetReportRow>() };
    const row = (f: "income" | "expense", c: string | null) => {
      let r = rows[f].get(c);
      if (!r) rows[f].set(c, (r = { categoryId: c, total: 0, previous: 0, months: months.map(() => 0) }));
      return r;
    };
    // Spending is shown as a positive amount, refunds deducted.
    const signed = (s: Sum) => (s.f === "expense" ? -s.n : s.n);
    for (const s of sums(p.from, p.to)) {
      const r = row(s.f, s.c);
      r.total += signed(s);
      r.months[at.get(s.m)!]! += signed(s);
    }
    for (const s of sums(p.previous.from, p.previous.to)) row(s.f, s.c).previous += signed(s);
    const sorted = (m: Map<string | null, BudgetReportRow>) => [...m.values()].filter((r) => r.total || r.previous).sort((a, b) => b.total - a.total || b.previous - a.previous);
    const spending = sorted(rows.expense);
    const incomes = sorted(rows.income);
    const total = (l: BudgetReportRow[], k: "total" | "previous") => l.reduce((n, r) => n + r[k], 0);
    const [income, spent, previousIncome, previousSpent] = [total(incomes, "total"), total(spending, "total"), total(incomes, "previous"), total(spending, "previous")];
    return {
      from: p.from,
      to: p.to,
      previous: p.previous,
      partial: p.partial,
      months: months.map((month, i) => ({ month, income: incomes.reduce((n, r) => n + r.months[i]!, 0), spent: spending.reduce((n, r) => n + r.months[i]!, 0) })),
      income,
      spent,
      previousIncome,
      previousSpent,
      savingsRate: savingsRate(income, spent),
      previousRate: savingsRate(previousIncome, previousSpent),
      spending,
      incomes,
      merchants: this.merchants(p.from, p.to, q.account),
      worth: this.worth(months),
      first: (this.db.prepare("SELECT substr(MIN(date), 1, 7) AS m FROM budget_ops WHERE deleted_at IS NULL").get() as { m: string | null }).m,
    };
  }

  /** Where the most money went, one line per shop whatever the date or card number in the label. */
  private merchants(from: string, to: string, account?: string): BudgetReport["merchants"] {
    const rows = this.db
      .prepare(
        `SELECT o.label, CASE o.raw_label WHEN '' THEN o.label ELSE o.raw_label END AS raw, l.category_id AS c, l.amount_cents AS n, l.pos
           FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id WHERE l.neutral = 0 AND l.flow = 'expense' AND l.date >= ? AND l.date <= ? ${account ? "AND l.account_id = ?" : ""} ORDER BY l.date DESC`,
      )
      .all(from, to, ...(account ? [account] : [])) as { label: string; raw: string; c: string | null; n: number; pos: number }[];
    const out = new Map<string, BudgetReport["merchants"][number]>();
    for (const r of rows) {
      const key = labelKey(r.raw);
      const m = out.get(key) ?? { key, label: r.label, brand: brandOf(r.raw, r.n), count: 0, total: 0, categoryId: r.c };
      out.set(key, m);
      if (r.pos === 0) m.count++;
      m.total -= r.n;
      m.categoryId ??= r.c;
    }
    return [...out.values()].filter((m) => m.total > 0).sort((a, b) => b.total - a.total).slice(0, 15);
  }

  /**
   * Everything one owns, at the end of each month (today for the one under way). Before an account's
   * opening day its opening balance is used: nothing better is known, and it makes no false gain.
   */
  private worth(months: string[]): BudgetReport["worth"] {
    const today = this.budget.today();
    const accounts = this.db.prepare("SELECT id, kind, opening_date AS d FROM budget_accounts").all() as { id: string; kind: string; d: string }[];
    const first = accounts.map((a) => a.d).sort()[0];
    if (!first) return [];
    return months
      .filter((m) => m <= monthOf(today) && m >= monthOf(first))
      .map((month) => {
        const day = dayOf(month, 31) > today ? today : dayOf(month, 31);
        let cents = 0;
        let savings = 0;
        for (const a of accounts) {
          const b = this.budget.balanceAt(a.id, day);
          cents += b;
          if (a.kind === "savings") savings += b;
        }
        return { month, cents, savings };
      });
  }
}
