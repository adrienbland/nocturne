import type { BudgetChange, BudgetFlowMap, BudgetInsights, BudgetYear } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { Budget } from "./budget.js";
import { addDays, addMonth, dayOf, daysInMonth, monthOf } from "./budget-money.js";
import { daysBetween } from "../lib/time.js";
import { brandOf } from "./budget-merchants.js";
import { labelKey } from "./budget-import.js";

/** What the figures tell: where the money goes, what changed and why, a year in one page. Own transfers and corrections are left out. */

interface Line {
  id: string;
  date: string;
  c: string | null;
  n: number;
  label: string;
  raw: string;
  pos: number;
  flow: "income" | "expense";
}
type Shop = { label: string; brand: string | null; cents: number; count: number };

export class BudgetStory {
  constructor(
    private db: Database.Database,
    private budget: Budget,
  ) {}

  private lines(from: string, to: string): Line[] {
    return this.db
      .prepare(
        `SELECT o.id, l.date, l.category_id AS c, l.amount_cents AS n, o.label, CASE o.raw_label WHEN '' THEN o.label ELSE o.raw_label END AS raw, l.pos, l.flow
           FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id WHERE l.neutral = 0 AND l.date >= ? AND l.date <= ? ORDER BY l.date, o.rowid`,
      )
      .all(from, to) as Line[];
  }
  /** Put on the savings accounts from the others, less what came back. */
  private saved(from: string, to: string): number {
    return (
      this.db
        .prepare(
          `SELECT COALESCE(SUM(o.amount_cents), 0) AS n FROM budget_ops o JOIN budget_accounts a ON a.id = o.account_id
             JOIN budget_ops t ON t.transfer_id = o.transfer_id AND t.id != o.id JOIN budget_accounts z ON z.id = t.account_id
            WHERE a.kind = 'savings' AND z.kind != 'savings' AND o.deleted_at IS NULL AND o.date >= ? AND o.date <= ?`,
        )
        .get(from, to) as { n: number }
    ).n;
  }
  /** Transfers sorted as savings whose other half is on no account; own transfers and money lent to friends are not savings. */
  private away(from: string, to: string): number {
    return (this.db.prepare("SELECT COALESCE(-SUM(l.amount_cents), 0) AS n FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id JOIN budget_categories c ON c.id = l.category_id WHERE c.kind = 'transfer' AND c.id NOT IN ('moves', 'advances') AND o.transfer_id IS NULL AND l.date >= ? AND l.date <= ?").get(from, to) as { n: number }).n;
  }

  flow(from: string, to: string): BudgetFlowMap {
    const group = new Map(this.budget.categories().map((c) => [c.id, c.group]));
    const incomes = new Map<string | null, number>();
    const spent = new Map<string | null, number>();
    for (const l of this.lines(from, to)) {
      const m = l.flow === "income" ? incomes : spent;
      m.set(l.c, (m.get(l.c) ?? 0) + (l.flow === "income" ? l.n : -l.n));
    }
    const groups = new Map<string, { id: string | null; cents: number }[]>();
    for (const [id, cents] of spent) {
      if (cents <= 0) continue; // More was refunded than spent: nothing left that way.
      const g = id ? (group.get(id) ?? "") : "";
      groups.set(g, [...(groups.get(g) ?? []), { id, cents }]);
    }
    const saved = this.saved(from, to) + this.away(from, to);
    const back = [...spent].filter(([, n]) => n < 0).map(([id, n]) => ({ id, cents: -n }));
    const inc = [...[...incomes].filter(([, n]) => n > 0).map(([id, cents]) => ({ id, cents })), ...back].sort((a, b) => b.cents - a.cents);
    const out = [...groups].map(([g, categories]) => ({ group: g, cents: categories.reduce((n, c) => n + c.cents, 0), categories: categories.sort((a, b) => b.cents - a.cents) })).sort((a, b) => b.cents - a.cents);
    const total = (l: { cents: number }[]) => l.reduce((n, x) => n + x.cents, 0);
    return { from, to, incomes: inc, groups: out, saved, left: total(inc) - total(out) - saved };
  }

  insights(): BudgetInsights {
    const today = this.budget.today();
    const month = monthOf(today);
    const day = Number(today.slice(8));
    const lines = this.lines(`${addMonth(month, -12)}-01`, today);
    const spent = lines.filter((l) => l.flow === "expense");
    const by = new Map<string, Line[]>();
    for (const l of spent) by.set(monthOf(l.date), [...(by.get(monthOf(l.date)) ?? []), l]);
    const curve = (m: string) => {
      const out = Array<number>(daysInMonth(m)).fill(0);
      for (const l of by.get(m) ?? []) out[Number(l.date.slice(8)) - 1]! -= l.n;
      for (let i = 1; i < out.length; i++) out[i]! += out[i - 1]!;
      return out;
    };
    const past = [1, 2, 3].map((n) => addMonth(month, -n)).filter((m) => by.has(m)).map(curve);
    const usual = past.length ? Array.from({ length: daysInMonth(month) }, (_, i) => Math.round(past.reduce((n, c) => n + c[Math.min(i, c.length - 1)]!, 0) / past.length)) : [];

    const recurring = new Set(this.budget.recurringPayments());
    const living = Array.from({ length: 12 }, (_, i) => addMonth(month, i - 11)).map((m) => {
      let fixed = 0;
      let all = 0;
      for (const l of by.get(m) ?? []) {
        all -= l.n;
        if (recurring.has(l.id) || (l.c && FIXED.has(l.c))) fixed -= l.n;
      }
      const income = lines.filter((l) => l.flow === "income" && monthOf(l.date) === m).reduce((n, l) => n + l.n, 0);
      return { month: m, fixed, variable: all - fixed, income, saved: this.saved(`${m}-01`, dayOf(m, 31)) + this.away(`${m}-01`, dayOf(m, 31)) };
    });
    const days = new Map<string, { cents: number; top: string; most: number }>();
    for (const l of spent) {
      if (l.date <= addDays(today, -366)) continue;
      const d = days.get(l.date) ?? { cents: 0, top: "", most: 0 };
      days.set(l.date, d);
      d.cents -= l.n;
      if (-l.n > d.most) ((d.most = -l.n), (d.top = l.label));
    }
    return {
      month,
      day,
      pace: { now: curve(month).slice(0, day), before: by.has(addMonth(month, -1)) ? curve(addMonth(month, -1)) : [], usual },
      // In the first days, the month before says more than three coffees.
      changes: day < 8 ? this.changes(spent, addMonth(month, -1), 31) : this.changes(spent, month, day),
      living: living.filter((l, i) => l.fixed || l.variable || l.income || living.slice(0, i).some((x) => x.income || x.variable)),
      days: [...days].filter(([, d]) => d.cents > 0).map(([date, d]) => ({ date, cents: d.cents, top: d.top })),
    };
  }
  /** The categories that moved most against the mean of the three months before, over the same days, and the shop behind each. */
  private changes(spent: Line[], month: string, day: number): BudgetChange[] {
    const inside = (m: string) => spent.filter((l) => monthOf(l.date) === m && Number(l.date.slice(8)) <= day);
    const before = [1, 2, 3].map((n) => addMonth(month, -n)).filter((m) => spent.some((l) => monthOf(l.date) === m)).map(inside);
    if (!before.length) return [];
    const now = inside(month);
    const k = before.length;
    const cat = new Map<string | null, { now: number; before: number }>();
    const shops = new Map<string, { c: string | null; label: string; brand: string | null; now: number; before: number; times: number; timesBefore: number }>();
    const add = (l: Line, which: "now" | "before") => {
      const share = which === "now" ? 1 : 1 / k;
      const c = cat.get(l.c) ?? { now: 0, before: 0 };
      cat.set(l.c, c);
      c[which] -= l.n * share;
      const key = `${l.c}|${brandOf(l.raw, l.n) ?? labelKey(l.raw)}`;
      const s = shops.get(key) ?? { c: l.c, label: l.label, brand: brandOf(l.raw, l.n), now: 0, before: 0, times: 0, timesBefore: 0 };
      shops.set(key, s);
      s[which] -= l.n * share;
      s[which === "now" ? "times" : "timesBefore"] += share;
    };
    now.forEach((l) => add(l, "now"));
    before.flat().forEach((l) => add(l, "before"));
    return [...cat]
      .map(([categoryId, c]) => {
        const up = c.now > c.before;
        const best = [...shops.values()].filter((s) => s.c === categoryId && s.now > s.before === up).sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
        return {
          categoryId,
          now: Math.round(c.now),
          before: Math.round(c.before),
          shop: best && Math.abs(best.now - best.before) >= Math.abs(c.now - c.before) * 0.3 ? { label: best.label, brand: best.brand, now: Math.round(best.now), before: Math.round(best.before), times: best.times, timesBefore: Math.round(best.timesBefore) } : null,
        };
      })
      .filter((c) => Math.abs(c.now - c.before) >= Math.max(1500, Math.abs(c.before) * 0.15))
      .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))
      .slice(0, 5);
  }

  year(wanted?: number): BudgetYear {
    const today = this.budget.today();
    const now = Number(today.slice(0, 4));
    const start = (this.db.prepare("SELECT MIN(date) AS d FROM budget_ops WHERE deleted_at IS NULL").get() as { d: string | null }).d ?? today;
    const first = Number(start.slice(0, 4));
    const years = Array.from({ length: Math.max(1, now - first + 1) }, (_, i) => now - i);
    // In January there is nothing to look back on yet: the year before is.
    const year = wanted && years.includes(wanted) ? wanted : years.includes(now - 1) && today.slice(5) < "02-01" ? now - 1 : now;
    const [from, end] = [`${year}-01-01`, `${year}-12-31`];
    const to = end > today ? today : end;
    const lines = this.lines(from, to);
    const totals = (ls: Line[]) => ({ income: ls.filter((l) => l.flow === "income").reduce((n, l) => n + l.n, 0), spent: -ls.filter((l) => l.flow === "expense").reduce((n, l) => n + l.n, 0) });
    const spent = lines.filter((l) => l.flow === "expense");
    const back = `${year - 1}${to.slice(4)}`;
    // A year followed from the summer on is not one to compare with.
    const old = start < `${year - 1}-02-01` ? this.lines(`${year - 1}-01-01`, back) : [];
    const group = new Map(this.budget.categories().map((c) => [c.id, c.group]));
    const groups = new Map<string, { cents: number; previous: number }>();
    const add = (l: Line, k: "cents" | "previous") => {
      const g = l.c ? (group.get(l.c) ?? "") : "";
      const x = groups.get(g) ?? { cents: 0, previous: 0 };
      groups.set(g, x);
      x[k] -= l.n;
    };
    spent.forEach((l) => add(l, "cents"));
    old.filter((l) => l.flow === "expense").forEach((l) => add(l, "previous"));
    const shops = new Map<string, Shop & { date: string }>();
    const days = new Map<string, { cents: number; ls: Line[] }>();
    for (const l of spent) {
      const key = brandOf(l.raw, l.n) ?? labelKey(l.raw);
      const s = shops.get(key) ?? { label: l.label, brand: brandOf(l.raw, l.n), cents: 0, count: 0, date: l.date };
      shops.set(key, s);
      s.cents -= l.n;
      if (l.pos === 0 && l.n < 0) s.count++;
      const d = days.get(l.date) ?? { cents: 0, ls: [] };
      days.set(l.date, d);
      d.cents -= l.n;
      d.ls.push(l);
    }
    const known = new Set((this.db.prepare("SELECT CASE raw_label WHEN '' THEN label ELSE raw_label END AS raw, amount_cents AS n FROM budget_ops WHERE deleted_at IS NULL AND date < ?").all(from) as { raw: string; n: number }[]).map((o) => brandOf(o.raw, o.n) ?? labelKey(o.raw)));
    const list = [...shops.values()].filter((s) => s.cents > 0);
    // The rent would win every time: only what was chosen counts for the peaks.
    const chosen = new Map<string, Line[]>();
    for (const l of spent) if (!FIXED.has(l.c ?? "")) chosen.set(l.date, [...(chosen.get(l.date) ?? []), l]);
    const top = [...chosen].map(([date, ls]) => ({ date, ls, cents: -ls.reduce((n, l) => n + l.n, 0) })).sort((a, b) => b.cents - a.cents)[0];
    const big = [...chosen.values()].flat().filter((l) => l.n < 0).sort((a, b) => a.n - b.n)[0];
    const out = ({ label, brand, count, cents }: Shop) => ({ label, brand, count, cents });
    const rec = new Set(this.budget.recurringPayments(true));
    const length = daysBetween(first === year ? (lines[0]?.date ?? from) : from, to) + 1;
    return {
      year,
      years,
      partial: to < end,
      ...totals(lines),
      saved: this.saved(from, to) + this.away(from, to),
      previous: old.length ? { ...totals(old), saved: this.saved(`${year - 1}-01-01`, back) + this.away(`${year - 1}-01-01`, back) } : null,
      months: Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).map((month) => ({ month, ...totals(lines.filter((l) => monthOf(l.date) === month)) })),
      operations: new Set(lines.map((l) => l.id)).size,
      quietDays: Math.max(0, length - [...days.values()].filter((d) => d.ls.some((l) => l.n < 0)).length),
      days: length,
      topDay: top && top.cents > 0 ? { date: top.date, cents: top.cents, labels: [...new Set(top.ls.sort((a, b) => a.n - b.n).map((l) => l.label))].slice(0, 3) } : null,
      biggest: big ? { label: big.label, brand: brandOf(big.raw, big.n), date: big.date, cents: -big.n } : null,
      often: [...list].sort((a, b) => b.count - a.count).slice(0, 5).map(out),
      most: [...list].sort((a, b) => b.cents - a.cents).slice(0, 5).map(out),
      subscriptions: -spent.filter((l) => rec.has(l.id)).reduce((n, l) => n + l.n, 0),
      interest: lines.filter((l) => l.flow === "income" && /\bINTERETS?\b/i.test(l.raw.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))).reduce((n, l) => n + l.n, 0),
      worth: this.worth(from, to),
      groups: [...groups].map(([g, v]) => ({ group: g, ...v })).filter((g) => g.cents > 0 || g.previous > 0).sort((a, b) => b.cents - a.cents),
      // Met for the first time that year, and seen again since.
      firsts: known.size ? [...shops].filter(([k, s]) => !known.has(k) && s.count >= 3).map(([, s]) => ({ label: s.label, brand: s.brand, date: s.date })).slice(0, 6) : [],
    };
  }
  private worth(from: string, to: string) {
    const ids = this.db.prepare("SELECT id FROM budget_accounts").all() as { id: string }[];
    const at = (d: string) => ids.reduce((n, a) => n + this.budget.balanceAt(a.id, d), 0);
    return { from: at(addDays(from, -1)), to: at(to) };
  }
}
/** Has to be paid each month whatever one does. */
const FIXED = new Set(["rent", "energy", "home-insurance", "phone", "insurance", "taxes", "bank-fees"]);
