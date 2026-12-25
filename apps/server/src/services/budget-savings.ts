import type { BudgetSavings, BudgetSavingsAccount, BudgetSavingsDoubt, BudgetSavingsKind } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { Budget, BudgetError } from "./budget.js";
import { addDays, addMonth, dayOf, euros, monthOf, norm } from "./budget-money.js";
import { interest, KINDS, PRODUCTS, products, rateOn, rates, RATES_CHECKED, RATES_UNTIL } from "./budget-rates.js";

/**
 * Savings accounts that no bank link shows (the law only opens payment accounts): their balance is given
 * once, then the transfers seen on the other accounts move it. What is not certain waits for a yes.
 */

interface Row {
  account_id: string;
  product: BudgetSavingsKind;
  opened_on: string | null;
  percent: number | null;
  follow: number;
  match: string;
  known_cents: number | null;
  known_date: string | null;
}
interface Move {
  id: string;
  account_id: string;
  date: string;
  cents: number;
  label: string;
  raw: string;
  search: string;
  saving: number;
}

/** How a bank names each product in a transfer. */
const NAMES: Record<BudgetSavingsKind, RegExp> = {
  livret_a: /\b(LIVRET A|LIV A|LVA|LIVRET BLEU|LIVRETA)\b/,
  ldds: /\b(LDDS|LDD|LIVRET (DE )?DEVELOPPEMENT|CODEVI|LIVRET DD)\b/,
  lep: /\b(LEP|EPARGNE POPULAIRE)\b/,
  livret_jeune: /\b(LIVRET JEUNES?|LIV JEUNES?)\b/,
  cel: /\b(CEL|COMPTE EPARGNE LOGEMENT)\b/,
  pel: /\b(PEL|PLAN EPARGNE LOGEMENT)\b/,
  pea: /\b(PEA|PLAN EPARGNE (EN )?ACTIONS?)\b/,
  other: /(?!)/,
};
const ANY = /\b(LIVRET|LIVRETS|EPARGNE|EPARGNES|LIV)\b/;
/** Interest, insurance or fees that speak of savings are not a transfer. */
const NOT = /\b(INTERETS?|ASSURANCE|COTISATION|FRAIS|SALARIALE|ACHAT|PAIEMENT|CARTE)\b/;
/** The monthly payment of a card with deferred debit, seen on the current account. */
const CARD = /\b(DEBIT DIFFERE|PRELEVEMENT CARTES?|ENCOURS CARTES?|CARTES? DIFFEREE?S?|REGLEMENT CARTES?)\b/;

export class Savings {
  constructor(
    private db: Database.Database,
    private budget: Budget,
  ) {
    budget.follow = () => this.follow();
    budget.savingsNews = () => this.news();
  }

  private rows(): Row[] {
    return this.db.prepare("SELECT s.* FROM budget_savings s JOIN budget_accounts a ON a.id = s.account_id WHERE a.archived = 0 ORDER BY a.created_at").all() as Row[];
  }
  /** Read by the bank itself: nothing to write in its place. */
  private linked(accountId: string) {
    return !!this.db.prepare("SELECT 1 FROM budget_bank_accounts WHERE account_id = ?").get(accountId);
  }
  /** The last day a file covered: what came before is known from it. */
  private covered(accountId: string): string {
    return (this.db.prepare("SELECT MAX(o.date) AS d FROM budget_import_ops m JOIN budget_ops o ON o.id = m.op_id JOIN budget_imports i ON i.id = m.import_id WHERE i.account_id = ? AND o.deleted_at IS NULL").get(accountId) as { d: string | null }).d ?? "";
  }

  // ── Following ──
  /** Movements of the other accounts that look like savings and have no other half. */
  private open(): Move[] {
    return (
      this.db
        .prepare(
          `SELECT o.id, o.account_id, o.date, o.amount_cents AS cents, o.label, CASE o.raw_label WHEN '' THEN o.label ELSE o.raw_label END AS raw, o.search, COALESCE(o.category_id = 'saving', 0) AS saving
             FROM budget_ops o JOIN budget_accounts a ON a.id = o.account_id
            WHERE a.kind = 'current' AND o.deleted_at IS NULL AND o.transfer_id IS NULL AND o.no_transfer = 0 AND o.is_split = 0 AND o.kind = 'normal'
              AND (o.category_id = 'saving' OR ((o.cat_source IS NOT 'user' OR o.category_id = 'moves') AND (instr(o.search, 'LIV') OR instr(o.search, 'EPARGNE') OR instr(o.search, 'LDD') OR instr(o.search, 'LEP') OR instr(o.search, 'PEL') OR instr(o.search, 'CEL') OR instr(o.search, 'PEA') OR instr(o.search, 'CODEVI') OR instr(o.search, 'CART') OR instr(o.search, 'DIFFERE') OR EXISTS (SELECT 1 FROM budget_savings s WHERE s.match != '' AND instr(o.search, s.match)))))
            ORDER BY o.date`,
        )
        .all() as Move[]
    );
  }
  /** Which account a movement goes to: certain, or the ones it may be. */
  private aim(m: Move, rows: Row[]): { sure: string | null; maybe: string[] } {
    const own = rows.filter((r) => r.match && ` ${m.search} `.includes(` ${r.match} `));
    if (own.length === 1) return { sure: own[0]!.account_id, maybe: [] };
    if (NOT.test(m.search) && !m.saving) return { sure: null, maybe: [] };
    const named = rows.filter((r) => NAMES[r.product].test(m.search));
    if (named.length === 1) return { sure: named[0]!.account_id, maybe: [] };
    if (named.length) return { sure: null, maybe: named.map((r) => r.account_id) };
    // It names a product the user has not added: not one of these.
    if (KINDS.some((k) => NAMES[k].test(m.search))) return { sure: null, maybe: [] };
    if (!m.saving && !ANY.test(m.search)) return { sure: null, maybe: [] };
    // "VIREMENT EPARGNE", and a single place it can go.
    if (rows.length === 1 && /\b(LIVRET|EPARGNE)\b/.test(m.search)) return { sure: rows[0]!.account_id, maybe: [] };
    return { sure: null, maybe: rows.map((r) => r.account_id) };
  }
  private active() {
    return this.rows().filter((r) => r.follow && !this.linked(r.account_id));
  }
  /** Writes the other half of what is certain. Returns how many moved. */
  follow(): number {
    const rows = this.active();
    const cards = (this.db.prepare("SELECT id FROM budget_accounts WHERE kind = 'credit' AND archived = 0").all() as { id: string }[]).map((c) => c.id);
    if (!rows.length && !cards.length) return 0;
    const covered = new Map(rows.map((r) => [r.account_id, this.covered(r.account_id)]));
    const touched = new Set<string>();
    let n = 0;
    for (const m of this.open()) {
      // One card with deferred debit: what it cost is paid here, once a month.
      const to = m.cents < 0 && cards.length === 1 && CARD.test(m.search) ? cards[0]! : (this.aim(m, rows).sure ?? null);
      if (!to || m.date <= (covered.get(to) ?? "")) continue;
      this.budget.mirror(m.id, to);
      touched.add(to);
      n++;
    }
    for (const id of touched) this.anchor(id);
    return n;
  }
  /** The balance given by the user holds on its day, whatever was found before it. */
  private anchor(accountId: string) {
    const r = this.db.prepare("SELECT known_cents AS cents, known_date AS date FROM budget_savings WHERE account_id = ?").get(accountId) as { cents: number | null; date: string | null } | undefined;
    if (!r?.date || r.cents === null) return;
    const first = (this.db.prepare("SELECT MIN(date) AS d FROM budget_ops WHERE account_id = ? AND deleted_at IS NULL").get(accountId) as { d: string | null }).d;
    this.db.prepare("UPDATE budget_accounts SET opening_date = ?, opening_cents = 0 WHERE id = ?").run(first && first < r.date ? first : r.date, accountId);
    this.db.prepare("UPDATE budget_accounts SET opening_cents = ? WHERE id = ?").run(r.cents - this.budget.balanceAt(accountId, r.date), accountId);
    this.budget.touch();
  }
  doubts(): BudgetSavingsDoubt[] {
    const rows = this.active();
    if (!rows.length) return [];
    const from = addDays(this.budget.today(), -400);
    return this.open()
      .filter((m) => m.date >= from)
      .flatMap((m) => {
        const { maybe } = this.aim(m, rows);
        const accounts = maybe.filter((a) => m.date > this.covered(a));
        return accounts.length ? [{ id: m.id, date: m.date, cents: m.cents, label: m.label, raw: m.raw, accounts }] : [];
      })
      .reverse()
      .slice(0, 60);
  }
  /** The answer to a doubt: this account, or not a transfer to one's savings. */
  settle(opId: string, accountId: string | null) {
    const o = this.budget.operation(opId);
    if (o.transfer) throw new BudgetError("C'est déjà un virement entre tes comptes.", 409);
    if (accountId === null) {
      this.db.prepare("UPDATE budget_ops SET no_transfer = 1 WHERE id = ?").run(opId);
      this.budget.touch();
      return;
    }
    if (!this.rows().some((r) => r.account_id === accountId)) throw new BudgetError("Ce livret n'existe pas.", 404);
    this.db.transaction(() => (this.budget.mirror(opId, accountId), this.anchor(accountId)))();
  }

  // ── The accounts ──
  save(accountId: string | null, b: { name?: string; kind?: BudgetSavingsKind; cents?: number; date?: string; openedOn?: string | null; percent?: number | null; follow?: boolean; match?: string }): string {
    const today = this.budget.today();
    if (b.date && b.date > today) throw new BudgetError("Cette date n'est pas encore passée.");
    if (b.openedOn && b.openedOn > today) throw new BudgetError("Cette date n'est pas encore passée.");
    const known = accountId ? (this.db.prepare("SELECT * FROM budget_savings WHERE account_id = ?").get(accountId) as Row | undefined) : undefined;
    const kind = b.kind ?? known?.product;
    if (!kind) throw new BudgetError("Choisis le type de livret.");
    const id = this.db.transaction(() => {
      const account = accountId ? this.budget.account(accountId) : this.budget.createAccount({ name: b.name!, kind: "savings", openingCents: b.cents ?? 0, openingDate: b.date ?? today });
      if (accountId && b.name) this.budget.updateAccount(accountId, { name: b.name });
      if (accountId && account.kind !== "savings") throw new BudgetError("Ce compte n'est pas un livret.");
      this.db
        .prepare(
          `INSERT INTO budget_savings (account_id, product, opened_on, percent, follow, match, known_cents, known_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (account_id) DO UPDATE SET product = excluded.product, opened_on = excluded.opened_on, percent = excluded.percent, follow = excluded.follow, match = excluded.match`,
        )
        .run(
          account.id,
          kind,
          b.openedOn === undefined ? (known?.opened_on ?? null) : b.openedOn,
          b.percent === undefined ? (known?.percent ?? null) : b.percent,
          Number(b.follow ?? (known ? !!known.follow : true)),
          b.match === undefined ? (known?.match ?? "") : norm(b.match),
          // An account that already lives keeps its history: only a new one is worked out from its balance.
          accountId ? null : (b.cents ?? 0),
          accountId ? null : (b.date ?? today),
        );
      return account.id;
    })();
    this.budget.touch();
    this.budget.detectTransfers();
    this.follow();
    return id;
  }
  setRate(kind: BudgetSavingsKind, from: string, percent: number | null) {
    if (percent === null) this.db.prepare("DELETE FROM budget_rates WHERE product = ? AND from_date = ?").run(kind, from);
    else this.db.prepare("INSERT OR REPLACE INTO budget_rates (product, from_date, percent) VALUES (?, ?, ?)").run(kind, from, percent);
    this.budget.touch();
  }
  private table() {
    return rates(this.db.prepare("SELECT product AS kind, from_date AS \"from\", percent FROM budget_rates").all() as { kind: BudgetSavingsKind; from: string; percent: number }[]);
  }
  private earn(r: Row, year: number, table = this.table()) {
    const today = this.budget.today();
    const a = this.budget.account(r.account_id);
    const first = `${year}-01-01`;
    const opened = r.opened_on ?? "";
    // Before the first balance known, it is taken as it was then.
    const rough = a.openingDate > first && !(opened >= first);
    const moves = this.db
      .prepare("SELECT date, amount_cents AS cents FROM budget_ops WHERE account_id = ? AND deleted_at IS NULL AND date >= ? AND date >= ? AND date <= ? AND mirror != 2")
      .all(r.account_id, a.openingDate, first, `${year}-12-31`) as { date: string; cents: number }[];
    const start = a.openingDate >= first ? a.openingCents : this.budget.balanceAt(r.account_id, addDays(first, -1));
    const percent = (d: string) => r.percent ?? rateOn(table, r.product, r.product === "pel" && r.opened_on ? r.opened_on : d)?.percent ?? 0;
    const got = interest({ year, today, since: opened >= first ? opened : first, start, moves, percent });
    const keep = 1 - PRODUCTS[r.product].tax / 100;
    return { earned: Math.round(got.earned * keep), year: Math.round(got.year * keep), rough };
  }
  state(): BudgetSavings {
    const today = this.budget.today();
    const table = this.table();
    const rows = new Map(this.rows().map((r) => [r.account_id, r]));
    const month = monthOf(today);
    const accounts = this.budget
      .accounts()
      .filter((a) => a.kind === "savings" && !a.archived)
      .map((a): BudgetSavingsAccount => {
        const r = rows.get(a.id);
        const kind = r?.product ?? null;
        const ceiling = kind ? PRODUCTS[kind].ceiling : null;
        const percent = !r ? null : (r.percent ?? (r.product === "pea" ? null : (rateOn(table, r.product, r.product === "pel" && r.opened_on ? r.opened_on : today)?.percent ?? null)));
        const earn = r ? this.earn(r, Number(today.slice(0, 4)), table) : null;
        const last = this.db.prepare("SELECT date, amount_cents AS cents FROM budget_ops WHERE account_id = ? AND deleted_at IS NULL AND kind = 'normal' AND date <= ? ORDER BY date DESC, rowid DESC LIMIT 1").get(a.id, today) as { date: string; cents: number } | undefined;
        const put = (this.db.prepare("SELECT COALESCE(SUM(amount_cents), 0) AS n FROM budget_ops WHERE account_id = ? AND deleted_at IS NULL AND transfer_id IS NOT NULL AND date > ? AND date <= ?").get(a.id, addDays(today, -365), today) as { n: number }).n;
        return {
          accountId: a.id,
          name: a.name,
          kind,
          balance: a.balance,
          source: this.linked(a.id) ? "bank" : this.covered(a.id) > addDays(today, -60) ? "file" : r?.follow ? "follow" : "manual",
          follow: !!r?.follow,
          match: r?.match ?? "",
          openedOn: r?.opened_on ?? null,
          percent,
          ownPercent: r?.percent != null,
          net: percent === null || !kind ? null : Math.round(percent * (1 - PRODUCTS[kind].tax / 100) * 1000) / 1000,
          ceiling,
          room: ceiling === null ? null : Math.max(0, ceiling - a.balance),
          earned: earn?.earned ?? 0,
          expected: earn?.year ?? 0,
          rough: earn?.rough ?? false,
          put,
          last: last ?? null,
          history: Array.from({ length: 12 }, (_, i) => addMonth(month, i - 11)).map((m) => ({ month: m, cents: this.budget.balanceAt(a.id, dayOf(m, 31) < today ? dayOf(m, 31) : today) })),
        };
      });
    const sum = (k: "balance" | "earned" | "expected") => accounts.reduce((n, a) => n + a[k], 0);
    return { accounts, doubts: this.doubts(), products: products(table, today), rates: table, ratesUntil: RATES_UNTIL, ratesChecked: RATES_CHECKED, total: sum("balance"), earned: sum("earned"), expected: sum("expected"), monthly: this.budget.meanSpent() };
  }

  /** On the first days of January, the interest of the year that ended is written on the accounts no bank reads. */
  credit(): number {
    const year = Number(this.budget.today().slice(0, 4)) - 1;
    let n = 0;
    for (const r of this.active()) {
      if (r.product === "pea" || r.product === "other") continue;
      // Known since before the end of that year, and not covered by a file that would show it.
      if (this.budget.account(r.account_id).openingDate > `${year}-12-31` || (r.known_date ?? "") > `${year}-12-31` || this.covered(r.account_id) > `${year}-12-31`) continue;
      if (!this.db.prepare("INSERT OR IGNORE INTO budget_alerts (key, at) VALUES (?, ?)").run(`interest:${r.account_id}:${year}`, `${year + 5}-01-01`).changes) continue;
      const { year: cents } = this.earn(r, year);
      if (cents > 0) (this.budget.creditInterest(r.account_id, `${year}-12-31`, cents, `Intérêts ${year} (calculés)`), n++);
    }
    return n;
  }
  private news() {
    const out: { kind: "savings" | "rates"; title: string }[] = [];
    const doubts = this.doubts();
    if (doubts.length) out.push({ kind: "savings", title: doubts.length > 1 ? `${doubts.length} virements vers un livret à confirmer.` : `Un virement de ${euros(Math.abs(doubts[0]!.cents))} vers un livret à confirmer.` });
    const today = this.budget.today();
    if (today > RATES_UNTIL && this.rows().some((r) => r.percent === null && PRODUCTS[r.product].tax === 0 && r.product !== "pea") && !this.table().some((r) => r.own && r.from > RATES_UNTIL)) out.push({ kind: "rates", title: "Les taux des livrets ont pu changer : vérifie-les." });
    return out;
  }
}
