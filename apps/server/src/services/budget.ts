import type {
  BudgetAccount,
  BudgetAccountKind,
  BudgetAttention,
  BudgetCategory,
  BudgetCategorySource,
  BudgetEnvelopes,
  BudgetFlow,
  BudgetGoal,
  BudgetImport,
  BudgetLearning,
  BudgetOperation,
  BudgetOperationPage,
  BudgetOverview,
  BudgetPeriod,
  BudgetRecurring,
  BudgetRule,
  BudgetSettings,
  BudgetSplit,
  BudgetSummary,
} from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { updateRow } from "../db/update.js";
import { daysBetween, localDate } from "../lib/time.js";
import type { EventBus } from "./events.js";
import { cleanLabel, labelKey, type RawRow } from "./budget-import.js";
import { Categoriser, DEFAULT_CATEGORIES, hint, LIKELY, SURE, type Example, type Guess } from "./budget-learn.js";
import { addDays, addMonth, centsText, euros, monthOf, norm } from "./budget-money.js";
import { carryOver, forecast, nextPayday, payday, remaining, type Due } from "./budget-plan.js";
import { detect, expected, occurrence, perYear, priceRise, settle, slack, type Payment, type Schedule } from "./budget-recurring.js";

/** The money area's data: every read and write goes through here. Amounts in cents, dates as local days. */

export class BudgetError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
type Source = BudgetImport["source"];
interface OpRow {
  id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  label: string;
  raw_label: string;
  note: string;
  category_id: string | null;
  cat_source: BudgetCategorySource | null;
  confidence: number | null;
  kind: "normal" | "adjust";
  origin: "manual" | "import";
  transfer_id: string | null;
  is_split: number;
  other_id?: string | null;
  other_account?: string | null;
}
interface RecRow {
  id: string;
  label: string;
  match: string;
  amount_cents: number;
  any_amount: number;
  set_on: string;
  period: BudgetPeriod;
  anchor: string;
  day: number;
  category_id: string | null;
  status: "confirmed" | "ignored";
  manual: number;
}
interface Rec {
  dto: BudgetRecurring;
  schedule: Schedule;
  payments: { id: string; date: string }[];
  /** No occurrence before this day (typed by hand). */
  from: string;
}
export interface OpFilter {
  q?: string;
  account?: string;
  /** An id, or "none". */
  category?: string;
  month?: string;
  status?: "guess" | "transfer";
  page?: number;
  limit?: number;
}
export interface OpPatch {
  accountId?: string;
  date?: string;
  cents?: number;
  label?: string;
  note?: string;
  categoryId?: string | null;
  splits?: BudgetSplit[];
}
interface SavedSettings {
  payday: number | null;
  weekend: BudgetSettings["weekend"];
  lowBalance: number | null;
}

const SETTINGS_KEY = "budget.settings";
const DEFAULTS: SavedSettings = { payday: null, weekend: "before", lowBalance: 10_000 };
const TRANSFER_WORDS = /\b(VIR|VIREMENT|VRT|TRANSFERT|EPARGNE|LIVRET|RETRAIT|DAB|VERSEMENT|ALIMENTATION|REMISE|RECHARGE|TOP UP)\b/;
const sha = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 32);
const marks = (n: number) => Array(n).fill("?").join(",");
const CHUNK = 500;
/** SQLite limits the number of parameters: long lists go in slices. */
function chunks<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK));
  return out;
}
const keys = new Map<string, string>();
/** labelKey, remembered: the same labels come back all the time. */
function keyOf(raw: string) {
  let k = keys.get(raw);
  if (k === undefined) {
    if (keys.size > 20_000) keys.clear();
    keys.set(raw, (k = labelKey(raw)));
  }
  return k;
}

export class Budget {
  private memo = new Map<string, unknown>();
  constructor(
    private db: Database.Database,
    private bus: EventBus | null = null,
    private now: () => Date = () => new Date(),
  ) {
    const seeded = db.prepare("SELECT 1 FROM app_state WHERE key = 'budget.seeded'").get();
    if (!seeded)
      db.transaction(() => {
        const ins = db.prepare("INSERT OR IGNORE INTO budget_categories (id, grp, name, kind, sort) VALUES (?, ?, ?, ?, ?)");
        DEFAULT_CATEGORIES.forEach((c, i) => ins.run(c.id, c.grp, c.name, c.kind, i));
        db.prepare("INSERT INTO app_state (key, value) VALUES ('budget.seeded', '1')").run();
      })();
  }

  private day = { minute: -1, date: "" };
  /** Asked for every row of an import: worked out once a minute. */
  today() {
    const now = this.now();
    const minute = Math.floor(now.getTime() / 60_000);
    if (minute !== this.day.minute) this.day = { minute, date: localDate(now) };
    return this.day.date;
  }
  /** Everything computed is remembered until something changes, or the day does. */
  private cached<T>(name: string, make: () => T): T {
    const k = `${this.today()} ${name}`;
    if (!this.memo.has(k)) this.memo.set(k, make());
    return this.memo.get(k) as T;
  }
  private touch() {
    this.memo.clear();
  }
  private write<T>(fn: () => T): T {
    try {
      return this.db.transaction(fn)();
    } finally {
      this.touch();
    }
  }

  // ── Accounts ──
  private accountRow(id: string) {
    const a = this.db.prepare("SELECT * FROM budget_accounts WHERE id = ?").get(id) as
      | { id: string; name: string; kind: BudgetAccountKind; opening_cents: number; opening_date: string; archived: number; import_map_json: string | null; bank_balance_cents: number | null; bank_balance_date: string | null }
      | undefined;
    if (!a) throw new BudgetError("Ce compte n'existe pas.", 404);
    return a;
  }
  /** At the end of that day. Operations before the opening day are already in the opening balance. */
  balanceAt(id: string, date: string): number {
    const r = this.db
      .prepare(
        `SELECT a.opening_cents + COALESCE((SELECT SUM(o.amount_cents) FROM budget_ops o WHERE o.account_id = a.id AND o.deleted_at IS NULL AND o.date >= a.opening_date AND o.date <= ?), 0) AS b
           FROM budget_accounts a WHERE a.id = ?`,
      )
      .get(date, id) as { b: number } | undefined;
    return r?.b ?? 0;
  }
  accounts(): BudgetAccount[] {
    return this.cached("accounts", () => {
      const rows = this.db
        .prepare(
          `SELECT a.*, (SELECT COUNT(*) FROM budget_ops o WHERE o.account_id = a.id AND o.deleted_at IS NULL) AS n,
                  (SELECT MAX(date) FROM budget_ops o WHERE o.account_id = a.id AND o.deleted_at IS NULL) AS last
             FROM budget_accounts a ORDER BY a.archived, CASE a.kind WHEN 'current' THEN 0 WHEN 'credit' THEN 1 WHEN 'savings' THEN 2 ELSE 3 END, a.created_at`,
        )
        .all() as (ReturnType<Budget["accountRow"]> & { n: number; last: string | null })[];
      return rows.map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        openingCents: a.opening_cents,
        openingDate: a.opening_date,
        archived: !!a.archived,
        balance: this.balanceAt(a.id, this.today()),
        operations: a.n,
        lastDate: a.last,
        bankBalance: a.bank_balance_date === null ? null : { cents: a.bank_balance_cents!, date: a.bank_balance_date, computed: this.balanceAt(a.id, a.bank_balance_date) },
      }));
    });
  }
  account(id: string): BudgetAccount {
    this.accountRow(id);
    return this.accounts().find((a) => a.id === id)!;
  }
  createAccount(b: { name: string; kind: BudgetAccountKind; openingCents?: number; openingDate?: string }): BudgetAccount {
    const id = randomUUID();
    this.write(() =>
      this.db
        .prepare("INSERT INTO budget_accounts (id, name, kind, opening_cents, opening_date, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .run(id, b.name.trim(), b.kind, b.openingCents ?? 0, b.openingDate ?? this.today(), this.now().toISOString()),
    );
    return this.account(id);
  }
  updateAccount(id: string, b: { name?: string; kind?: BudgetAccountKind; openingCents?: number; openingDate?: string; archived?: boolean }): BudgetAccount {
    this.accountRow(id);
    this.write(() =>
      updateRow(this.db, "budget_accounts", id, {
        name: b.name?.trim(),
        kind: b.kind,
        opening_cents: b.openingCents,
        opening_date: b.openingDate,
        archived: b.archived === undefined ? undefined : Number(b.archived),
      }),
    );
    return this.account(id);
  }
  /** Only an account without operations goes away; the others are archived. */
  deleteAccount(id: string) {
    if (this.account(id).operations) throw new BudgetError("Ce compte contient des opérations : archive-le plutôt.", 409);
    this.write(() => {
      this.db.prepare("DELETE FROM budget_ops WHERE account_id = ?").run(id);
      this.db.prepare("DELETE FROM budget_imports WHERE account_id = ?").run(id);
      this.db.prepare("DELETE FROM budget_accounts WHERE id = ?").run(id);
    });
  }
  /** The real balance is this one: an adjustment covers the difference. Null when there is none. */
  reconcile(id: string, cents: number, date = this.today()): BudgetOperation | null {
    const a = this.accountRow(id);
    if (date < a.opening_date) throw new BudgetError("Cette date est avant l'ouverture du compte.");
    if (date > this.today()) throw new BudgetError("Cette date n'est pas encore passée.");
    const gap = cents - this.balanceAt(id, date);
    const op = this.write(() => {
      this.db.prepare("UPDATE budget_accounts SET bank_balance_cents = ?, bank_balance_date = ? WHERE id = ?").run(cents, date, id);
      return gap ? this.insertOp({ accountId: id, date, cents: gap, label: "Ajustement du solde", kind: "adjust" }) : null;
    });
    return op ? this.operation(op) : null;
  }

  // ── Operations ──
  private statements = new Map<string, Database.Statement>();
  /** For what runs once per row: compiled the first time only. */
  private prepared(sql: string) {
    let q = this.statements.get(sql);
    if (!q) this.statements.set(sql, (q = this.db.prepare(sql)));
    return q;
  }
  private insertOp(o: { accountId: string; date: string; cents: number; label: string; raw?: string; note?: string; categoryId?: string | null; source?: BudgetCategorySource | null; kind?: "adjust"; origin?: "import"; transferId?: string }): string {
    const id = randomUUID();
    this.prepared(
        `INSERT INTO budget_ops (id, account_id, date, amount_cents, label, raw_label, note, search, category_id, cat_source, kind, origin, transfer_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, o.accountId, o.date, o.cents, o.label, o.raw ?? "", o.note ?? "", norm(`${o.label} ${o.raw ?? ""} ${o.note ?? ""}`), o.categoryId ?? null, o.categoryId ? (o.source ?? "user") : null, o.kind ?? "normal", o.origin ?? "manual", o.transferId ?? null, this.now().toISOString());
    return id;
  }
  private opRow(id: string): OpRow {
    const r = this.db.prepare("SELECT * FROM budget_ops WHERE id = ? AND deleted_at IS NULL").get(id) as OpRow | undefined;
    if (!r) throw new BudgetError("Cette opération n'existe pas.", 404);
    return r;
  }
  private checkCategory(id: string | null | undefined) {
    if (id && !this.db.prepare("SELECT 1 FROM budget_categories WHERE id = ?").get(id)) throw new BudgetError("Cette catégorie n'existe pas.");
  }
  private toDto(rows: OpRow[]): BudgetOperation[] {
    const splits = new Map<string, BudgetSplit[]>();
    for (const ids of chunks(rows.filter((r) => r.is_split).map((r) => r.id)))
      for (const s of this.db.prepare(`SELECT * FROM budget_splits WHERE op_id IN (${marks(ids.length)}) ORDER BY pos`).all(...ids) as { op_id: string; category_id: string | null; amount_cents: number; note: string }[])
        splits.set(s.op_id, [...(splits.get(s.op_id) ?? []), { categoryId: s.category_id, cents: s.amount_cents, note: s.note }]);
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      date: r.date,
      cents: r.amount_cents,
      label: r.label,
      rawLabel: r.raw_label,
      note: r.note,
      categoryId: r.category_id,
      source: r.category_id ? r.cat_source : null,
      confidence: r.category_id && r.cat_source === "guess" ? r.confidence : null,
      proposal: r.category_id || r.transfer_id || r.is_split || r.kind === "adjust" ? null : this.guess(r.raw_label || r.label, r.amount_cents, LIKELY),
      adjustment: r.kind === "adjust",
      manual: r.origin === "manual",
      transfer: r.other_id ? { operationId: r.other_id, accountId: r.other_account! } : null,
      splits: splits.get(r.id) ?? [],
    }));
  }
  private static SELECT_OP = `SELECT o.*, t.id AS other_id, t.account_id AS other_account FROM budget_ops o
    LEFT JOIN budget_ops t ON o.transfer_id IS NOT NULL AND t.transfer_id = o.transfer_id AND t.id != o.id AND t.deleted_at IS NULL`;
  operation(id: string): BudgetOperation {
    const r = this.db.prepare(`${Budget.SELECT_OP} WHERE o.id = ? AND o.deleted_at IS NULL`).get(id) as OpRow | undefined;
    if (!r) throw new BudgetError("Cette opération n'existe pas.", 404);
    return this.toDto([r])[0]!;
  }
  operations(f: OpFilter = {}): BudgetOperationPage {
    const where = ["o.deleted_at IS NULL"];
    const args: unknown[] = [];
    for (const w of norm(f.q ?? "").split(" ").filter(Boolean)) (where.push("instr(o.search, ?) > 0"), args.push(w));
    // "12,50" also finds an amount.
    const amount = /^-?\d+([.,]\d{2})$/.test((f.q ?? "").trim()) ? Math.round(Math.abs(Number(f.q!.trim().replace(",", "."))) * 100) : null;
    if (amount !== null) (where.splice(1), args.splice(0), where.push("abs(o.amount_cents) = ?"), args.push(amount));
    if (f.account) (where.push("o.account_id = ?"), args.push(f.account));
    if (f.month) (where.push("o.date >= ? AND o.date < ?"), args.push(`${f.month}-01`, `${addMonth(f.month, 1)}-01`));
    if (f.category === "none")
      where.push("((o.category_id IS NULL AND o.is_split = 0 AND o.transfer_id IS NULL AND o.kind = 'normal') OR (o.is_split = 1 AND EXISTS (SELECT 1 FROM budget_splits s WHERE s.op_id = o.id AND s.category_id IS NULL)))");
    else if (f.category) (where.push("(o.category_id = ? OR EXISTS (SELECT 1 FROM budget_splits s WHERE s.op_id = o.id AND s.category_id = ?))"), args.push(f.category, f.category));
    if (f.status === "guess") where.push("o.cat_source = 'guess' AND o.category_id IS NOT NULL");
    if (f.status === "transfer") where.push("o.transfer_id IS NOT NULL");
    const w = where.join(" AND ");
    const total = (this.db.prepare(`SELECT COUNT(*) AS n FROM budget_ops o WHERE ${w}`).get(...args) as { n: number }).n;
    const part = f.category === "none" ? "AND l.category_id IS NULL" : f.category ? "AND l.category_id = ?" : "";
    const sums = this.db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN l.amount_cents > 0 THEN l.amount_cents END), 0) AS i, COALESCE(SUM(CASE WHEN l.amount_cents < 0 THEN l.amount_cents END), 0) AS o
           FROM budget_lines l WHERE l.neutral = 0 AND l.op_id IN (SELECT o.id FROM budget_ops o WHERE ${w}) ${part}`,
      )
      .get(...args, ...(part.includes("?") ? [f.category] : [])) as { i: number; o: number };
    const limit = Math.min(200, Math.max(1, f.limit ?? 50));
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(pages, Math.max(1, f.page ?? 1));
    const rows = this.db.prepare(`${Budget.SELECT_OP} WHERE ${w} ORDER BY o.date DESC, o.rowid DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit) as OpRow[];
    return { items: this.toDto(rows), total, page, pages, inCents: sums.i, outCents: sums.o };
  }
  createOperation(b: { accountId: string; date: string; cents: number; label: string; note?: string; categoryId?: string | null; splits?: BudgetSplit[] }): BudgetOperation {
    this.accountRow(b.accountId);
    this.checkCategory(b.categoryId);
    if (!b.cents) throw new BudgetError("Le montant ne peut pas être nul.");
    const id = this.write(() => {
      const id = this.insertOp({ ...b, label: b.label.trim(), note: b.note?.trim() });
      if (b.splits?.length) this.setSplits(id, b.cents, b.splits);
      else if (!b.categoryId) this.categorise([id]);
      return id;
    });
    return this.operation(id);
  }
  private setSplits(id: string, cents: number, splits: BudgetSplit[]) {
    this.db.prepare("DELETE FROM budget_splits WHERE op_id = ?").run(id);
    if (splits.length) {
      if (splits.length < 2) throw new BudgetError("Il faut au moins deux parts.");
      if (splits.some((s) => !s.cents)) throw new BudgetError("Une part est vide.");
      if (splits.reduce((n, s) => n + s.cents, 0) !== cents) throw new BudgetError("Le total des parts ne correspond pas au montant.");
      const ins = this.db.prepare("INSERT INTO budget_splits (op_id, pos, category_id, amount_cents, note) VALUES (?, ?, ?, ?, ?)");
      splits.forEach((s, i) => (this.checkCategory(s.categoryId), ins.run(id, i, s.categoryId, s.cents, s.note.trim())));
      this.db.prepare("UPDATE budget_ops SET is_split = 1, category_id = NULL, cat_source = NULL, confidence = NULL WHERE id = ?").run(id);
    } else this.db.prepare("UPDATE budget_ops SET is_split = 0 WHERE id = ?").run(id);
  }
  updateOperation(id: string, b: OpPatch): BudgetOperation {
    const o = this.opRow(id);
    this.checkCategory(b.categoryId);
    if (b.cents === 0) throw new BudgetError("Le montant ne peut pas être nul.");
    if (o.transfer_id && (b.categoryId || b.splits?.length)) throw new BudgetError("C'est un virement entre tes comptes : sépare-le d'abord.", 409);
    if (b.accountId && b.accountId !== o.account_id) {
      this.accountRow(b.accountId);
      if (this.db.prepare("SELECT 1 FROM budget_op_keys WHERE op_id = ?").get(id)) throw new BudgetError("Une opération importée reste dans son compte.", 409);
    }
    const cents = b.cents ?? o.amount_cents;
    if (o.is_split && cents !== o.amount_cents && !b.splits && b.categoryId === undefined) throw new BudgetError("Cette opération est répartie : donne aussi les nouvelles parts.");
    this.write(() => {
      const label = b.label?.trim() ?? o.label;
      const note = b.note?.trim() ?? o.note;
      updateRow(this.db, "budget_ops", id, { account_id: b.accountId, date: b.date, amount_cents: b.cents, label, note, search: norm(`${label} ${o.raw_label} ${note}`) });
      if (b.splits) this.setSplits(id, cents, b.splits);
      if (b.categoryId !== undefined && !b.splits?.length) {
        if (o.is_split) this.setSplits(id, cents, []);
        this.setCategory([id], b.categoryId, "user");
      }
      if (o.transfer_id && b.cents) this.db.prepare("UPDATE budget_ops SET amount_cents = ? WHERE transfer_id = ? AND id != ? AND deleted_at IS NULL").run(-b.cents, o.transfer_id, id);
    });
    return this.operation(id);
  }
  private setCategory(ids: string[], categoryId: string | null, source: BudgetCategorySource, confidence: number | null = null) {
    let n = 0;
    for (const part of chunks(ids))
      n += this.prepared(`UPDATE budget_ops SET category_id = ?, cat_source = ?, confidence = ? WHERE id IN (${marks(part.length)}) AND deleted_at IS NULL AND transfer_id IS NULL AND is_split = 0`)
        .run(categoryId, categoryId && source, confidence, ...part).changes;
    return n;
  }
  bulkCategory(ids: string[], categoryId: string | null) {
    this.checkCategory(categoryId);
    return this.write(() => this.setCategory(ids, categoryId, "user"));
  }
  /** Guessed categories that are right: they become the user's own, and teach the categoriser. */
  confirm(ids: string[] | "all") {
    return this.write(() => {
      const sql = "UPDATE budget_ops SET cat_source = 'user', confidence = NULL WHERE cat_source = 'guess' AND category_id IS NOT NULL AND deleted_at IS NULL";
      return ids === "all" ? this.db.prepare(sql).run().changes : chunks(ids).reduce((n, p) => n + this.db.prepare(`${sql} AND id IN (${marks(p.length)})`).run(...p).changes, 0);
    });
  }
  /** Both halves of a transfer go together. Returns what was removed, for the undo. */
  deleteOperations(ids: string[]): string[] {
    return this.write(() => {
      const all = new Set<string>();
      for (const p of chunks(ids))
        for (const r of this.db
          .prepare(
            `SELECT id FROM budget_ops WHERE deleted_at IS NULL AND (id IN (${marks(p.length)}) OR transfer_id IN (SELECT transfer_id FROM budget_ops WHERE transfer_id IS NOT NULL AND id IN (${marks(p.length)})))`,
          )
          .all(...p, ...p) as { id: string }[])
          all.add(r.id);
      const at = this.now().toISOString();
      for (const id of all) this.db.prepare("UPDATE budget_ops SET deleted_at = ? WHERE id = ?").run(at, id);
      return [...all];
    });
  }
  restoreOperations(ids: string[]) {
    return this.write(() => chunks(ids).reduce((n, p) => n + this.db.prepare(`UPDATE budget_ops SET deleted_at = NULL WHERE deleted_at IS NOT NULL AND id IN (${marks(p.length)})`).run(...p).changes, 0));
  }

  // ── Transfers ──
  createTransfer(b: { from: string; to: string; cents: number; date: string; label?: string }): BudgetOperation {
    if (b.from === b.to) throw new BudgetError("Choisis deux comptes différents.");
    if (b.cents <= 0) throw new BudgetError("Le montant doit être positif.");
    const [a, z] = [this.accountRow(b.from), this.accountRow(b.to)];
    const id = this.write(() => {
      const transferId = randomUUID();
      const out = this.insertOp({ accountId: b.from, date: b.date, cents: -b.cents, label: b.label?.trim() || `Vers ${z.name}`, transferId });
      this.insertOp({ accountId: b.to, date: b.date, cents: b.cents, label: b.label?.trim() || `Depuis ${a.name}`, transferId });
      return out;
    });
    return this.operation(id);
  }
  linkTransfer(a: string, b: string): BudgetOperation {
    const [x, y] = [this.opRow(a), this.opRow(b)];
    if (x.account_id === y.account_id) throw new BudgetError("Les deux opérations sont dans le même compte.");
    if (x.amount_cents !== -y.amount_cents) throw new BudgetError("Les deux montants ne se compensent pas.");
    if (x.transfer_id || y.transfer_id) throw new BudgetError("L'une des deux est déjà un virement interne.", 409);
    this.write(() => this.pair(a, b));
    return this.operation(a);
  }
  private pair(a: string, b: string) {
    this.db.prepare("DELETE FROM budget_splits WHERE op_id IN (?, ?)").run(a, b);
    this.db.prepare("UPDATE budget_ops SET transfer_id = ?, no_transfer = 0, category_id = NULL, cat_source = NULL, confidence = NULL, is_split = 0 WHERE id IN (?, ?)").run(randomUUID(), a, b);
  }
  /** Not a transfer after all: the pair is separated for good (detection leaves it alone). */
  unlinkTransfer(id: string): BudgetOperation {
    const o = this.opRow(id);
    if (!o.transfer_id) throw new BudgetError("Ce n'est pas un virement interne.");
    this.write(() => this.db.prepare("UPDATE budget_ops SET transfer_id = NULL, no_transfer = 1 WHERE transfer_id = ?").run(o.transfer_id));
    return this.operation(id);
  }
  /** What could be the other half: opposite amount, another account, ten days around. */
  transferCandidates(id: string): BudgetOperation[] {
    const o = this.opRow(id);
    const rows = this.db
      .prepare(
        `SELECT * FROM budget_ops WHERE amount_cents = ? AND account_id != ? AND date BETWEEN ? AND ? AND transfer_id IS NULL AND kind = 'normal' AND deleted_at IS NULL
          ORDER BY abs(julianday(date) - julianday(?)) LIMIT 10`,
      )
      .all(-o.amount_cents, o.account_id, addDays(o.date, -10), addDays(o.date, 10), o.date) as OpRow[];
    return this.toDto(rows);
  }
  /**
   * Opposite amounts in two own accounts, at most 4 days apart, where at least one label speaks of a
   * transfer. The closest pair first, each operation once; what the user has labelled is left alone.
   */
  detectTransfers(): number {
    return this.write(() => {
      const ok = (t: string) => `${t}.deleted_at IS NULL AND ${t}.transfer_id IS NULL AND ${t}.no_transfer = 0 AND ${t}.is_split = 0 AND ${t}.kind = 'normal' AND (${t}.cat_source IS NOT 'user' OR ${t}.category_id = 'saving')`;
      const pairs = this.db
        .prepare(
          `SELECT a.id AS a, b.id AS b, a.search || ' ' || b.search AS s FROM budget_ops a
             JOIN budget_ops b ON b.amount_cents = -a.amount_cents AND b.account_id != a.account_id AND b.date BETWEEN date(a.date, '-4 days') AND date(a.date, '+4 days')
            WHERE a.amount_cents < 0 AND ${ok("a")} AND ${ok("b")} ORDER BY abs(julianday(a.date) - julianday(b.date)), a.date, a.rowid, b.rowid`,
        )
        .all() as { a: string; b: string; s: string }[];
      const used = new Set<string>();
      let n = 0;
      for (const p of pairs) {
        if (used.has(p.a) || used.has(p.b) || !TRANSFER_WORDS.test(p.s)) continue;
        used.add(p.a).add(p.b);
        this.pair(p.a, p.b);
        n++;
      }
      return n;
    });
  }

  // ── Categories, rules, learning ──
  categories(): BudgetCategory[] {
    return this.cached("categories", () =>
      (this.db.prepare("SELECT * FROM budget_categories ORDER BY CASE kind WHEN 'expense' THEN 0 WHEN 'income' THEN 1 ELSE 2 END, sort, name").all() as { id: string; grp: string; name: string; kind: BudgetFlow }[]).map(
        ({ grp, id, name, kind }) => ({ id, group: grp, name, kind }),
      ),
    );
  }
  private categoryName(id: string) {
    return this.categories().find((c) => c.id === id)?.name ?? "";
  }
  createCategory(b: { group: string; name: string; kind: BudgetFlow }): BudgetCategory {
    const id = randomUUID();
    this.write(() => {
      // Next to the others of its group.
      const at = this.db.prepare("SELECT MAX(sort) AS g FROM budget_categories WHERE grp = ?").get(b.group.trim()) as { g: number | null };
      const end = this.db.prepare("SELECT COALESCE(MAX(sort), 0) + 1 AS e FROM budget_categories").get() as { e: number };
      this.db.prepare("INSERT INTO budget_categories (id, grp, name, kind, sort) VALUES (?, ?, ?, ?, ?)").run(id, b.group.trim(), b.name.trim(), b.kind, at.g ?? end.e);
    });
    return this.categories().find((c) => c.id === id)!;
  }
  updateCategory(id: string, b: { group?: string; name?: string; kind?: BudgetFlow }): BudgetCategory {
    this.checkCategory(id);
    this.write(() => updateRow(this.db, "budget_categories", id, { grp: b.group?.trim(), name: b.name?.trim(), kind: b.kind }));
    const c = this.categories().find((c) => c.id === id);
    if (!c) throw new BudgetError("Cette catégorie n'existe pas.", 404);
    return c;
  }
  /** Its operations move to `into`, or become uncategorised. */
  deleteCategory(id: string, into: string | null = null) {
    this.checkCategory(into);
    if (into === id) throw new BudgetError("Choisis une autre catégorie.");
    this.write(() => {
      if (into) for (const t of ["budget_ops", "budget_splits", "budget_rules", "budget_recurring"]) this.db.prepare(`UPDATE ${t} SET category_id = ? WHERE category_id = ?`).run(into, id);
      else this.db.prepare("UPDATE budget_ops SET cat_source = NULL, confidence = NULL WHERE category_id = ?").run(id);
      if (!this.db.prepare("DELETE FROM budget_categories WHERE id = ?").run(id).changes) throw new BudgetError("Cette catégorie n'existe pas.", 404);
    });
  }
  rules(): BudgetRule[] {
    return (this.db.prepare("SELECT * FROM budget_rules ORDER BY contains").all() as { id: string; contains: string; category_id: string }[]).map((r) => ({ id: r.id, contains: r.contains, categoryId: r.category_id }));
  }
  private ruleFor(search: string, rules = this.rules()): BudgetRule | undefined {
    // The most precise one wins: "UBER EATS" before "UBER".
    return rules.filter((r) => ` ${search} `.includes(` ${r.contains} `) || (r.contains.length >= 4 && search.includes(r.contains))).sort((a, b) => b.contains.length - a.contains.length)[0];
  }
  /** `past`: also relabel what is there, except what the user labelled by hand. */
  saveRule(b: { contains: string; categoryId: string; past?: boolean }): { rule: BudgetRule; changed: number } {
    this.checkCategory(b.categoryId);
    const contains = norm(b.contains);
    if (contains.length < 2) throw new BudgetError("Donne au moins deux lettres ou chiffres.");
    return this.write(() => {
      this.db
        .prepare("INSERT INTO budget_rules (id, contains, category_id, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (contains) DO UPDATE SET category_id = excluded.category_id")
        .run(randomUUID(), contains, b.categoryId, this.now().toISOString());
      const rules = this.rules();
      const rule = rules.find((r) => r.contains === contains)!;
      let changed = 0;
      if (b.past) {
        const rows = this.db
          .prepare("SELECT id, search FROM budget_ops WHERE deleted_at IS NULL AND transfer_id IS NULL AND is_split = 0 AND kind = 'normal' AND cat_source IS NOT 'user' AND category_id IS NOT ? AND instr(search, ?) > 0")
          .all(b.categoryId, contains) as { id: string; search: string }[];
        changed = this.setCategory(rows.filter((r) => this.ruleFor(r.search, rules)?.id === rule.id).map((r) => r.id), b.categoryId, "rule");
      }
      return { rule, changed };
    });
  }
  deleteRule(id: string) {
    if (!this.write(() => this.db.prepare("DELETE FROM budget_rules WHERE id = ?").run(id).changes)) throw new BudgetError("Cette règle n'existe pas.", 404);
  }
  private examples(): Example[] {
    return this.db
      .prepare("SELECT CASE raw_label WHEN '' THEN label ELSE raw_label END AS raw, amount_cents AS cents, category_id AS categoryId FROM budget_ops WHERE cat_source = 'user' AND category_id IS NOT NULL AND transfer_id IS NULL AND deleted_at IS NULL AND is_split = 0 AND kind = 'normal' ORDER BY date DESC, rowid DESC LIMIT 5000")
      .all() as Example[];
  }
  /** Always trained on the labels of the moment: what changes them forgets the model. */
  private model() {
    return this.cached("model", () => new Categoriser(this.examples()));
  }
  private guess(raw: string, cents: number, min: number): Guess | null {
    const kinds = this.cached("kinds", () => new Map(this.categories().map((c) => [c.id, c.kind])));
    // Money coming in may be a refund in any category; money going out is never income.
    const g = this.model().guess(raw, cents, (id) => cents > 0 || kinds.get(id) !== "income");
    if (g && g.confidence >= min) return g;
    const h = hint(raw, cents);
    return h && kinds.has(h.categoryId) && (!g || g.confidence < h.confidence) && (min < SURE || !g) ? h : null;
  }
  /** Rules first, then what was learned, then common names. Only what has no category yet. Returns how many were filled. */
  private categorise(ids: string[]): number {
    const rules = this.rules();
    let n = 0;
    for (const part of chunks(ids))
      for (const o of this.db
        .prepare(`SELECT * FROM budget_ops WHERE id IN (${marks(part.length)}) AND category_id IS NULL AND transfer_id IS NULL AND is_split = 0 AND kind = 'normal' AND deleted_at IS NULL`)
        .all(...part) as (OpRow & { search: string })[]) {
        const rule = this.ruleFor(o.search, rules);
        const g = rule ? null : this.guess(o.raw_label || o.label, o.amount_cents, SURE);
        if (rule) n += this.setCategory([o.id], rule.categoryId, "rule");
        else if (g) n += this.setCategory([o.id], g.categoryId, "guess", g.confidence);
      }
    return n;
  }
  /** Learns again from the user's labels and goes over everything not settled, earlier guesses included. */
  relearn(): { filled: number; transfers: number } {
    this.touch();
    const transfers = this.detectTransfers();
    const filled = this.write(() => {
      this.db.prepare("UPDATE budget_ops SET category_id = NULL, cat_source = NULL, confidence = NULL WHERE cat_source = 'guess'").run();
      return this.categorise((this.db.prepare("SELECT id FROM budget_ops WHERE category_id IS NULL AND deleted_at IS NULL").all() as { id: string }[]).map((r) => r.id));
    });
    return { filled, transfers };
  }
  learning(): BudgetLearning {
    return this.cached("learning", () => {
      const ex = this.examples();
      const n = (sql: string) => (this.db.prepare(`SELECT COUNT(*) AS n FROM budget_ops WHERE deleted_at IS NULL AND ${sql}`).get() as { n: number }).n;
      return {
        examples: ex.length,
        categories: new Set(ex.map((e) => e.categoryId)).size,
        accuracy: Categoriser.accuracy(ex),
        toConfirm: n("cat_source = 'guess' AND category_id IS NOT NULL"),
        uncategorised: n("category_id IS NULL AND is_split = 0 AND transfer_id IS NULL AND kind = 'normal'"),
        threshold: SURE,
      };
    });
  }

  // ── Import ──
  imports(): BudgetImport[] {
    return (this.db.prepare("SELECT * FROM budget_imports ORDER BY at DESC, rowid DESC LIMIT 100").all() as { id: string; account_id: string; at: string; source: Source; filename: string; added: number; known: number }[]).map((i) => ({
      id: i.id,
      accountId: i.account_id,
      at: i.at,
      source: i.source,
      filename: i.filename,
      added: i.added,
      known: i.known,
    }));
  }
  isFirstImport(accountId: string) {
    return !this.db.prepare("SELECT 1 FROM budget_imports WHERE account_id = ?").get(accountId);
  }
  mappingOf(accountId: string): unknown {
    const m = this.accountRow(accountId).import_map_json;
    return m ? JSON.parse(m) : null;
  }
  rememberMapping(accountId: string, value: unknown) {
    this.write(() => this.db.prepare("UPDATE budget_accounts SET import_map_json = ? WHERE id = ?").run(JSON.stringify(value), accountId));
  }

  /**
   * Finds, for each row, the operation it already is. In order: the bank's identifier; else the same
   * day, amount and label, the nth of the file being the nth of the account (two identical coffees stay
   * two); else the same payment brought by another kind of file; else one typed by hand a few days around.
   */
  private match(accountId: string, source: Source, rows: RawRow[]) {
    const get = this.db.prepare("SELECT op_id FROM budget_op_keys WHERE account_id = ? AND key = ?");
    const at = (k: string) => (get.get(accountId, k) as { op_id: string } | undefined)?.op_id;
    const out = rows.map((r) => ({ row: r, op: null as string | null, state: "new" as "new" | "known" | "manual", keys: [] as string[] }));
    const used = new Set<string>();
    const take = (o: (typeof out)[number], op: string, state: "known" | "manual") => ((o.op = op), (o.state = state), used.add(op));
    const seen = new Map<string, number>();
    const nth = (k: string) => (seen.set(k, (seen.get(k) ?? 0) + 1), seen.get(k)!);
    for (const o of out) {
      if (!o.row.bankId) continue;
      // Some banks give one identifier twice: the amount and the count tell them apart.
      const id = `i:${sha(o.row.bankId)}:${o.row.cents}`;
      o.keys.push(`${id}:${nth(id)}`);
      const op = at(o.keys[0]!);
      if (op && !used.has(op)) take(o, op, "known");
    }
    const taken = new Map<string, number>();
    for (const o of out) {
      if (o.op) continue;
      const h = `h:${sha(`${o.row.date}|${o.row.cents}|${norm(o.row.raw)}`)}`;
      let n = (taken.get(h) ?? 0) + 1;
      for (let op = at(`${h}:${n}`); op; op = at(`${h}:${++n}`))
        if (!used.has(op)) {
          take(o, op, "known");
          break;
        }
      taken.set(h, n);
      if (!o.op) o.keys.push(`${h}:${n}`);
    }
    const near = this.db.prepare(
      `SELECT o.id, o.date, o.raw_label, o.origin, o.deleted_at,
              (SELECT COUNT(*) FROM budget_op_keys k WHERE k.op_id = o.id) AS keys,
              (SELECT COUNT(*) FROM budget_import_ops m JOIN budget_imports i ON i.id = m.import_id WHERE m.op_id = o.id AND i.source = ?) AS same
         FROM budget_ops o WHERE o.account_id = ? AND o.amount_cents = ? AND o.kind = 'normal' AND o.date BETWEEN ? AND ?
        ORDER BY abs(julianday(o.date) - julianday(?)), o.rowid`,
    );
    type Near = { id: string; raw_label: string; origin: string; deleted_at: string | null; keys: number; same: number };
    const around = (r: RawRow, days: number) => (near.all(source, accountId, r.cents, addDays(r.date, -days), addDays(r.date, days), r.date) as Near[]).filter((o) => !used.has(o.id));
    const alike = (a: string, b: string) => {
      const w = new Set(keyOf(a).split(" ").filter((x) => x.length > 2));
      return keyOf(b).split(" ").some((x) => w.has(x));
    };
    // Same day first for every row, then two days around: banks don't all date a payment alike.
    for (const days of [0, 2])
      for (const o of out) {
        const c = o.op ? undefined : around(o.row, days).find((c) => c.keys && !c.same && alike(o.row.raw, c.raw_label));
        if (c) take(o, c.id, "known");
      }
    for (const o of out) {
      if (o.op) continue;
      const c = around(o.row, 3).find((c) => c.origin === "manual" && !c.keys && !c.deleted_at);
      if (c) take(o, c.id, "manual");
    }
    return out;
  }

  /** Adds what is new. `dry`: same work, nothing kept (the preview). */
  ingest(
    accountId: string,
    source: Source,
    filename: string,
    rows: RawRow[],
    opts: { balance?: { cents: number; date: string } | null; setOpening?: boolean; dry?: boolean } = {},
  ) {
    const account = this.accountRow(accountId);
    const first = this.isFirstImport(accountId);
    const undo = Symbol("dry run");
    let result!: { import: BudgetImport; transfers: number; categorised: number; rows: { state: "new" | "known" | "manual"; op: string; categoryId: string | null }[] };
    const run = () => {
      const found = this.match(accountId, source, rows);
      const id = randomUUID();
      this.db.prepare("INSERT INTO budget_imports (id, account_id, at, source, filename) VALUES (?, ?, ?, ?, ?)").run(id, accountId, this.now().toISOString(), source, filename.slice(0, 200));
      const key = this.db.prepare("INSERT OR IGNORE INTO budget_op_keys (account_id, key, op_id) VALUES (?, ?, ?)");
      const member = this.db.prepare("INSERT OR IGNORE INTO budget_import_ops (import_id, op_id) VALUES (?, ?)");
      const fresh: string[] = [];
      // Oldest first, so the list keeps the order of the day whatever the file's.
      const order = found.length > 1 && found[0]!.row.date > found[found.length - 1]!.row.date ? [...found].reverse() : found;
      for (const f of order) {
        if (f.state === "new") fresh.push((f.op = this.insertOp({ accountId, date: f.row.date, cents: f.row.cents, label: cleanLabel(f.row.raw), raw: f.row.raw, origin: "import" })));
        else if (f.state === "manual")
          this.db.prepare("UPDATE budget_ops SET raw_label = ?, search = search || ' ' || ? WHERE id = ?").run(f.row.raw, norm(f.row.raw), f.op);
        for (const k of f.keys) key.run(accountId, k, f.op);
        member.run(id, f.op);
      }
      const added = fresh.length;
      const known = found.length - added;
      this.db.prepare("UPDATE budget_imports SET added = ?, known = ? WHERE id = ?").run(added, known, id);
      if (opts.balance) {
        if (first && opts.setOpening) {
          const r = this.db.prepare("SELECT MIN(date) AS d FROM budget_ops WHERE account_id = ? AND deleted_at IS NULL").get(accountId) as { d: string | null };
          const from = r.d && r.d < opts.balance.date ? r.d : opts.balance.date;
          this.db.prepare("UPDATE budget_imports SET prev_opening_cents = ?, prev_opening_date = ? WHERE id = ?").run(account.opening_cents, account.opening_date, id);
          this.db.prepare("UPDATE budget_accounts SET opening_date = ?, opening_cents = 0 WHERE id = ?").run(from, accountId);
          this.db.prepare("UPDATE budget_accounts SET opening_cents = ? WHERE id = ?").run(opts.balance.cents - this.balanceAt(accountId, opts.balance.date), accountId);
        }
        if (!account.bank_balance_date || opts.balance.date >= account.bank_balance_date)
          this.db.prepare("UPDATE budget_accounts SET bank_balance_cents = ?, bank_balance_date = ? WHERE id = ?").run(opts.balance.cents, opts.balance.date, accountId);
      }
      const transfers = this.detectTransfers();
      const categorised = this.categorise(fresh);
      const cat = this.db.prepare("SELECT category_id FROM budget_ops WHERE id = ?");
      result = {
        import: { id, accountId, at: this.now().toISOString(), source, filename, added, known },
        transfers,
        categorised,
        rows: found.map((f) => ({ state: f.state, op: f.op!, categoryId: (cat.get(f.op) as { category_id: string | null }).category_id })),
      };
      if (opts.dry) throw undo;
    };
    try {
      this.write(run);
    } catch (e) {
      if (e !== undo) throw e;
    }
    return result;
  }
  /** Removes what this import alone brought; what another one also held, or was typed by hand, stays. */
  undoImport(id: string): number {
    const imp = this.db.prepare("SELECT * FROM budget_imports WHERE id = ?").get(id) as { account_id: string; prev_opening_date: string | null; prev_opening_cents: number | null } | undefined;
    if (!imp) throw new BudgetError("Cet import n'existe pas.", 404);
    return this.write(() => {
      const only = this.db
        .prepare(
          `SELECT o.id, o.origin, o.transfer_id FROM budget_import_ops m JOIN budget_ops o ON o.id = m.op_id
            WHERE m.import_id = ? AND NOT EXISTS (SELECT 1 FROM budget_import_ops x WHERE x.op_id = o.id AND x.import_id != m.import_id)`,
        )
        .all(id) as { id: string; origin: string; transfer_id: string | null }[];
      let n = 0;
      for (const o of only) {
        this.db.prepare("DELETE FROM budget_op_keys WHERE op_id = ?").run(o.id);
        if (o.origin === "manual") {
          this.db.prepare("UPDATE budget_ops SET raw_label = '' WHERE id = ?").run(o.id);
          continue;
        }
        if (o.transfer_id) this.db.prepare("UPDATE budget_ops SET transfer_id = NULL WHERE transfer_id = ?").run(o.transfer_id);
        this.db.prepare("DELETE FROM budget_ops WHERE id = ?").run(o.id);
        n++;
      }
      this.db.prepare("DELETE FROM budget_imports WHERE id = ?").run(id);
      this.db.prepare("UPDATE budget_bank_accounts SET synced_to = NULL WHERE account_id = ?").run(imp.account_id);
      if (this.isFirstImport(imp.account_id)) this.db.prepare("UPDATE budget_accounts SET bank_balance_cents = NULL, bank_balance_date = NULL WHERE id = ?").run(imp.account_id);
      if (imp.prev_opening_date) this.db.prepare("UPDATE budget_accounts SET opening_cents = ?, opening_date = ? WHERE id = ?").run(imp.prev_opening_cents, imp.prev_opening_date, imp.account_id);
      return n;
    });
  }

  // ── Envelopes ──
  /** category → month → cents spent (refunds deducted), transfers and corrections left out. */
  private spent() {
    return this.cached("spent", () => {
      const out = new Map<string | null, Map<string, number>>();
      for (const r of this.db
        .prepare("SELECT category_id AS c, substr(date, 1, 7) AS m, -SUM(amount_cents) AS n FROM budget_lines WHERE neutral = 0 AND flow = 'expense' GROUP BY 1, 2")
        .all() as { c: string | null; m: string; n: number }[]) {
        const months = out.get(r.c) ?? new Map<string, number>();
        out.set(r.c, months.set(r.m, r.n));
      }
      return out;
    });
  }
  private amounts() {
    return this.cached("amounts", () => {
      const out = new Map<string, { month: string; cents: number | null }[]>();
      for (const r of this.db.prepare("SELECT category_id AS c, month, amount_cents AS cents FROM budget_envelope_amounts ORDER BY month").all() as { c: string; month: string; cents: number | null }[])
        out.set(r.c, [...(out.get(r.c) ?? []), { month: r.month, cents: r.cents }]);
      return out;
    });
  }
  private amountIn(categoryId: string, month: string): number | null {
    return (this.amounts().get(categoryId) ?? []).filter((a) => a.month <= month).pop()?.cents ?? null;
  }
  private envelopesOf(month: string) {
    const carries = new Set((this.db.prepare("SELECT category_id AS c FROM budget_envelopes WHERE carry = 1").all() as { c: string }[]).map((r) => r.c));
    return this.categories().flatMap((c) => {
      if (this.amountIn(c.id, month) === null) return [];
      const months: string[] = [];
      for (let m = this.amounts().get(c.id)![0]!.month; m <= month; m = addMonth(m, 1)) months.push(m);
      const carry = carries.has(c.id);
      const now = carryOver(months, (m) => this.amountIn(c.id, m), (m) => this.spent().get(c.id)?.get(m) ?? 0, carry).pop()!;
      return [{ categoryId: c.id, amount: now.amount, carried: now.carried, spent: now.spent, left: now.left, carry }];
    });
  }
  private firstMonth() {
    return this.cached("firstMonth", () => (this.db.prepare("SELECT substr(MIN(date), 1, 7) AS m FROM budget_ops WHERE deleted_at IS NULL").get() as { m: string | null }).m);
  }
  /** Mean of the three full months before, or of those that exist. */
  private average(categoryId: string | null, month: string): number {
    const months = [1, 2, 3].map((n) => addMonth(month, -n)).filter((m) => m >= (this.firstMonth() ?? "9999"));
    if (!months.length) return 0;
    return Math.round(months.reduce((n, m) => n + (this.spent().get(categoryId)?.get(m) ?? 0), 0) / months.length);
  }
  envelopes(month = monthOf(this.today())): BudgetEnvelopes {
    const items = this.envelopesOf(month);
    const has = new Set<string | null>(items.map((i) => i.categoryId));
    const outside = [null, ...this.categories().filter((c) => c.kind === "expense").map((c) => c.id)]
      .filter((id) => !has.has(id))
      .map((id) => ({ categoryId: id, spent: this.spent().get(id)?.get(month) ?? 0, average: this.average(id, month) }))
      .filter((o) => o.spent || o.average)
      .sort((a, b) => Math.max(b.spent, b.average) - Math.max(a.spent, a.average));
    return { month, items, outside, income: this.incomeOf(month), goals: this.goals() };
  }
  /** A month not over yet is still waiting for its pay: the last full month says what to expect. */
  private incomeOf(month: string): number {
    const now = monthOf(this.today());
    const real = this.monthly(month, 1)[0]!.income;
    return month < now ? real : Math.max(real, this.monthly(addMonth(now, -1), 1)[0]!.income);
  }
  /** `only`: this month alone, the next ones keep what they had. null removes the envelope from then on. */
  setEnvelope(categoryId: string, b: { month: string; amount?: number | null; carry?: boolean; only?: boolean }) {
    this.checkCategory(categoryId);
    if (this.categories().find((c) => c.id === categoryId)?.kind !== "expense") throw new BudgetError("Une enveloppe se met sur une catégorie de dépense.");
    this.write(() => {
      const put = this.db.prepare("INSERT OR REPLACE INTO budget_envelope_amounts (category_id, month, amount_cents) VALUES (?, ?, ?)");
      if (b.amount !== undefined) {
        const next = addMonth(b.month, 1);
        const has = this.db.prepare("SELECT 1 FROM budget_envelope_amounts WHERE category_id = ? AND month = ?").get(categoryId, next);
        if (b.only && !has) put.run(categoryId, next, this.amountIn(categoryId, b.month));
        put.run(categoryId, b.month, b.amount);
        // From this month on: amounts planned later give way.
        if (!b.only) this.db.prepare("DELETE FROM budget_envelope_amounts WHERE category_id = ? AND month > ?").run(categoryId, b.month);
      }
      if (b.carry !== undefined)
        this.db.prepare("INSERT INTO budget_envelopes (category_id, carry) VALUES (?, ?) ON CONFLICT (category_id) DO UPDATE SET carry = excluded.carry").run(categoryId, Number(b.carry));
    });
  }
  /** This month takes the amounts of the month before, envelope by envelope. */
  copyMonth(month: string): number {
    const before = addMonth(month, -1);
    return this.write(() => {
      let n = 0;
      for (const [id] of this.amounts()) {
        const a = this.amountIn(id, before);
        if (a === this.amountIn(id, month)) continue;
        this.db.prepare("INSERT OR REPLACE INTO budget_envelope_amounts (category_id, month, amount_cents) VALUES (?, ?, ?)").run(id, month, a);
        n++;
      }
      return n;
    });
  }
  goals(): BudgetGoal[] {
    const rows = this.db.prepare("SELECT * FROM budget_goals ORDER BY target_date IS NULL, target_date, created_at").all() as { id: string; name: string; target_cents: number; target_date: string | null; account_id: string | null; saved_cents: number }[];
    const now = monthOf(this.today());
    return rows.map((g) => {
      const saved = g.account_id ? this.balanceAt(g.account_id, this.today()) : g.saved_cents;
      const left = g.target_cents - saved;
      const [y, m] = (g.target_date ?? "").split("-").map(Number);
      // This month still counts, and so does the month of the date.
      const months = g.target_date ? Math.max(1, y! * 12 + m! - (Number(now.slice(0, 4)) * 12 + Number(now.slice(5))) + 1) : 0;
      return { id: g.id, name: g.name, target: g.target_cents, date: g.target_date, accountId: g.account_id, saved, perMonth: left > 0 && months ? Math.ceil(left / months) : null };
    });
  }
  saveGoal(id: string | null, b: { name?: string; target?: number; date?: string | null; accountId?: string | null; saved?: number }): BudgetGoal {
    if (b.accountId) this.accountRow(b.accountId);
    const goal = id ?? randomUUID();
    this.write(() => {
      if (!id) this.db.prepare("INSERT INTO budget_goals (id, name, target_cents, created_at) VALUES (?, ?, ?, ?)").run(goal, b.name!.trim(), b.target!, this.now().toISOString());
      updateRow(this.db, "budget_goals", goal, { name: b.name?.trim(), target_cents: b.target, target_date: b.date, account_id: b.accountId, saved_cents: b.saved });
    });
    const g = this.goals().find((g) => g.id === goal);
    if (!g) throw new BudgetError("Cet objectif n'existe pas.", 404);
    return g;
  }
  deleteGoal(id: string) {
    if (!this.write(() => this.db.prepare("DELETE FROM budget_goals WHERE id = ?").run(id).changes)) throw new BudgetError("Cet objectif n'existe pas.", 404);
  }

  // ── Recurring ──
  private payments(): Payment[] {
    return this.cached("payments", () =>
      (
        this.db
          .prepare(
            `SELECT o.id, o.date, o.amount_cents AS cents, CASE o.raw_label WHEN '' THEN o.label ELSE o.raw_label END AS raw, o.label, o.category_id AS categoryId
               FROM budget_ops o LEFT JOIN budget_categories c ON c.id = o.category_id
              WHERE o.deleted_at IS NULL AND o.transfer_id IS NULL AND o.kind = 'normal' ORDER BY o.date, o.rowid`,
          )
          .all() as (Omit<Payment, "key"> & { raw: string })[]
      ).map(({ raw, ...p }) => ({ ...p, key: keyOf(raw) })),
    );
  }
  private recs(): Rec[] {
    return this.cached("recs", () => {
      const today = this.today();
      const all = this.payments();
      const saved = this.db.prepare("SELECT * FROM budget_recurring ORDER BY created_at").all() as RecRow[];
      const claimed = new Set<string>();
      const out: Rec[] = saved.map((r) => {
        const words = r.match.split(" ").filter(Boolean);
        const mine: Payment[] = [];
        // Backwards from today's price, so a price that crept up over the years is followed.
        let ref = r.amount_cents;
        for (let i = all.length - 1; i >= 0; i--) {
          const p = all[i]!;
          if (claimed.has(p.id) || p.cents < 0 !== r.amount_cents < 0) continue;
          if (r.manual ? !words.length || !words.every((w) => p.key.split(" ").includes(w)) : p.key !== r.match) continue;
          if (!r.any_amount && Math.abs(p.cents - ref) > Math.max(200, Math.abs(ref) * 0.25)) continue;
          mine.unshift(p);
          claimed.add(p.id);
          ref = p.cents;
        }
        const past = mine.filter((p) => p.date <= today);
        const cents = past.length && past[past.length - 1]!.date > r.set_on ? expected(past) : r.amount_cents;
        const schedule = { period: r.period, anchor: r.anchor, day: r.day };
        return this.rec({ id: r.id, label: r.label, match: r.match, cents, anyAmount: !!r.any_amount, categoryId: r.category_id, status: r.status, manual: !!r.manual }, schedule, mine, r.manual ? r.anchor : "");
      });
      for (const d of detect(all, today)) {
        if (d.payments.filter((p) => claimed.has(p.id)).length * 2 >= d.payments.length) continue;
        const id = `auto:${sha(`${d.cents < 0 ? "-" : "+"}${d.key}|${d.anyAmount ? "" : Math.round(Math.log(Math.abs(d.cents)) / Math.log(1.2))}`).slice(0, 16)}`;
        out.push(this.rec({ id, label: d.label, match: d.key, cents: d.cents, anyAmount: d.anyAmount, categoryId: d.categoryId, status: "detected", manual: false }, { period: d.period, anchor: d.anchor, day: d.day }, d.payments, ""));
      }
      return out;
    });
  }
  private rec(b: Pick<BudgetRecurring, "id" | "label" | "match" | "cents" | "anyAmount" | "categoryId" | "status" | "manual">, schedule: Schedule, payments: Payment[], from: string): Rec {
    const rec: Rec = { schedule, payments, from, dto: null as never };
    const today = this.today();
    const next = this.dueDates(rec, occurrenceEnd(schedule, today))[0] ?? null;
    const past = payments.filter((p) => p.date <= today);
    const rise = priceRise(past);
    rec.dto = {
      ...b,
      period: schedule.period,
      anchor: schedule.anchor,
      day: schedule.day,
      nextDate: next,
      late: next !== null && next < today,
      lastDate: past[past.length - 1]?.date ?? null,
      yearCents: b.cents * perYear(schedule.period),
      history: past.slice(-12).map((p) => ({ date: p.date, cents: p.cents })),
      rise: rise && daysBetween(rise.date, today) <= 90 ? { from: rise.from, to: rise.to, date: rise.date } : null,
    };
    return rec;
  }
  /** Expected and not paid yet, from the few days a payment may be late to `to`. */
  private dueDates(r: Rec, to: string): string[] {
    const start = addDays(this.today(), -slack(r.schedule.period));
    return settle(r.schedule, r.payments, r.from > start ? r.from : start, to)
      .filter((o) => !o.paid)
      .map((o) => o.date);
  }
  recurring(): BudgetRecurring[] {
    return this.recs()
      .map((r) => r.dto)
      .sort((a, b) => ((a.nextDate ?? "9999") < (b.nextDate ?? "9999") ? -1 : 1));
  }
  private salary(): Rec | null {
    return (
      this.recs()
        .filter((r) => r.dto.cents > 0 && r.dto.period === "month" && r.dto.status !== "ignored")
        .sort((a, b) => b.dto.cents - a.dto.cents)[0] ?? null
    );
  }
  /** Keeps a detected one (confirmed or ignored), or adds one by hand. */
  saveRecurring(
    id: string | null,
    b: { label?: string; cents?: number; period?: BudgetPeriod; date?: string; categoryId?: string | null; status?: "confirmed" | "ignored" },
  ): BudgetRecurring {
    this.checkCategory(b.categoryId);
    const today = this.today();
    let kept = id;
    this.write(() => {
      const known = id ? this.recs().find((r) => r.dto.id === id) : undefined;
      if (id && !known) throw new BudgetError("Cet abonnement n'existe pas.", 404);
      if (known && known.dto.status !== "detected") {
        updateRow(this.db, "budget_recurring", id!, {
          label: b.label?.trim(),
          amount_cents: b.cents,
          // A typed amount holds until the next payment.
          set_on: b.cents === undefined ? undefined : today,
          period: b.period,
          anchor: b.date,
          day: b.date ? Number(b.date.slice(8)) : undefined,
          category_id: b.categoryId,
          status: b.status,
        });
        return;
      }
      const d = known?.dto;
      kept = randomUUID();
      const anchor = b.date ?? d!.anchor;
      const label = (b.label ?? d!.label).trim();
      this.db
        .prepare("INSERT INTO budget_recurring (id, label, match, amount_cents, any_amount, set_on, period, anchor, day, category_id, status, manual, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(kept, label, d?.match ?? labelKey(label), b.cents ?? d!.cents, Number(d?.anyAmount ?? false), b.cents !== undefined || !d?.lastDate ? today : d.lastDate, b.period ?? d!.period, anchor, b.date ? Number(b.date.slice(8)) : d!.day, b.categoryId === undefined ? (d?.categoryId ?? null) : b.categoryId, b.status ?? "confirmed", Number(!d), this.now().toISOString());
    });
    return this.recs().find((r) => r.dto.id === kept)!.dto;
  }
  deleteRecurring(id: string) {
    if (!this.write(() => this.db.prepare("DELETE FROM budget_recurring WHERE id = ?").run(id).changes)) throw new BudgetError("Cet abonnement n'existe pas.", 404);
  }

  // ── Overview ──
  private savedSettings(): SavedSettings {
    const r = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(SETTINGS_KEY) as { value: string } | undefined;
    return { ...DEFAULTS, ...(r ? (JSON.parse(r.value) as Partial<SavedSettings>) : {}) };
  }
  settings(): BudgetSettings {
    return { ...this.savedSettings(), detectedPayday: this.salary()?.dto.day ?? null };
  }
  saveSettings(b: Partial<SavedSettings>): BudgetSettings {
    this.write(() => this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(SETTINGS_KEY, JSON.stringify({ ...this.savedSettings(), ...b })));
    return this.settings();
  }
  private payday(): string {
    const s = this.savedSettings();
    const salary = this.salary();
    const today = this.today();
    const day = s.payday ?? salary?.dto.day ?? 31;
    const came = (d: string) => salary!.payments.some((p) => p.date <= today && Math.abs(daysBetween(p.date, d)) <= 6);
    // The salary only helps when it really comes around that day.
    const follows = salary && [1, 2, 3].some((n) => came(payday(addMonth(monthOf(today), -n), day, s.weekend)));
    return nextPayday(today, day, s.weekend, (d) => (follows ? came(d) : null));
  }
  private monthly(until: string, count: number) {
    const rows = this.db
      .prepare("SELECT substr(date, 1, 7) AS m, SUM(CASE flow WHEN 'income' THEN amount_cents ELSE 0 END) AS i, -SUM(CASE flow WHEN 'expense' THEN amount_cents ELSE 0 END) AS s FROM budget_lines WHERE neutral = 0 AND date >= ? GROUP BY 1")
      .all(`${addMonth(until, 1 - count)}-01`) as { m: string; i: number; s: number }[];
    return Array.from({ length: count }, (_, k) => {
      const month = addMonth(until, k + 1 - count);
      const r = rows.find((r) => r.m === month);
      return { month, income: r?.i ?? 0, spent: r?.s ?? 0 };
    });
  }
  overview(): BudgetOverview | null {
    return this.cached("overview", () => {
      const accounts = this.accounts().filter((a) => !a.archived);
      if (!accounts.length) return null;
      const today = this.today();
      const month = monthOf(today);
      const payday = this.payday();
      const current = accounts.filter((a) => a.kind === "current");
      const balance = current.reduce((n, a) => n + a.balance, 0);
      const planned = current.length
        ? (this.db
            .prepare(`SELECT date, amount_cents AS cents, label FROM budget_ops WHERE deleted_at IS NULL AND date > ? AND date <= ? AND account_id IN (${marks(current.length)}) ORDER BY date`)
            .all(today, addDays(today, 62), ...current.map((a) => a.id)) as { date: string; cents: number; label: string }[])
        : [];
      const salary = this.salary();
      const horizon = addDays(today, 62);
      const due = (r: Rec): Due[] => this.dueDates(r, horizon).map((date) => ({ label: r.dto.label, date, cents: r.dto.cents, categoryId: r.dto.categoryId }));
      const confirmed = this.recs().filter((r) => r.dto.status === "confirmed");
      const bills = confirmed.filter((r) => r.dto.cents < 0).flatMap(due).sort((a, b) => (a.date < b.date ? -1 : 1));
      const incomes = [...new Set([...confirmed.filter((r) => r.dto.cents > 0), ...(salary ? [salary] : [])])].flatMap(due);
      const left = this.envelopesOf(month).map((e) => ({ categoryId: e.categoryId, cents: e.left }));
      const later = (m: string) => this.envelopesOf(m).map((e) => ({ categoryId: e.categoryId, amount: e.amount, spent: e.spent }));
      const detail = remaining({ today, payday, balance, planned, due: bills, left, later });
      const daysLeft = Math.max(0, daysBetween(today, payday));
      const days = forecast({ today, days: 60, balance, planned, due: [...bills, ...incomes], left, later, usual90: this.usual90(confirmed) });
      const spentIds = [null, ...this.categories().filter((c) => c.kind === "expense").map((c) => c.id)];
      const summary: BudgetSummary = {
        remaining: detail.remaining,
        balance,
        nextPayday: payday,
        daysLeft,
        perDay: Math.max(0, Math.floor(detail.remaining / Math.max(1, daysLeft))),
        attention: [],
      };
      const pay = salary && this.dueDates(salary, addDays(horizon, 40))[0];
      const o: BudgetOverview = {
        summary,
        detail,
        forecast: days,
        categories: spentIds
          .map((id) => ({ categoryId: id, spent: this.spent().get(id)?.get(month) ?? 0, average: this.average(id, month) }))
          .filter((c) => c.spent || c.average)
          .sort((a, b) => b.spent - a.spent || b.average - a.average),
        months: this.monthly(month, 12),
        accounts: accounts.map(({ id, name, kind, balance }) => ({ id, name, kind, balance })),
        salary: salary && pay ? { label: salary.dto.label, cents: salary.dto.cents, date: pay } : null,
      };
      summary.attention = this.attention(o, accounts);
      return o;
    });
  }
  /** Spending of the last 90 days outside envelopes and confirmed subscriptions, brought to 90 days. */
  private usual90(confirmed: Rec[]): number {
    const today = this.today();
    const first = (this.db.prepare("SELECT MIN(date) AS d FROM budget_ops WHERE deleted_at IS NULL").get() as { d: string | null }).d;
    const days = first ? Math.min(90, daysBetween(first, today)) : 0;
    if (days < 14) return 0;
    const skip = new Set(confirmed.flatMap((r) => r.payments.map((p) => p.id)));
    const env = new Set(this.envelopesOf(monthOf(today)).map((e) => e.categoryId));
    const rows = this.db
      .prepare("SELECT l.op_id, l.category_id, l.amount_cents FROM budget_lines l JOIN budget_accounts a ON a.id = l.account_id WHERE a.kind = 'current' AND l.neutral = 0 AND l.flow = 'expense' AND l.date > ? AND l.date <= ?")
      .all(addDays(today, -days), today) as { op_id: string; category_id: string | null; amount_cents: number }[];
    const total = -rows.filter((r) => !skip.has(r.op_id) && !(r.category_id && env.has(r.category_id))).reduce((n, r) => n + r.amount_cents, 0);
    return Math.max(0, Math.round((total * 90) / days));
  }
  private attention(o: BudgetOverview, accounts: BudgetAccount[]): BudgetAttention[] {
    const out: BudgetAttention[] = [];
    const add = (kind: BudgetAttention["kind"], level: BudgetAttention["level"], title: string, href: string) => out.push({ kind, level, title, href });
    const s = (n: number) => (n > 1 ? "s" : "");
    const today = this.today();
    const day = (d: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`)).replace(/^1 /, "1er ");
    const zero = o.forecast.find((d) => d.certain < 0);
    if (zero) add("negative", "warn", zero.date === today ? "Le solde des comptes courants est négatif." : `Le solde passerait sous zéro le ${day(zero.date)}.`, "/budget");
    const low = this.lowAccount();
    if (low && !(zero?.date === today)) add("low", "warn", `${low.name} est à ${euros(low.balance)}.`, "/budget/accounts");
    for (const b of this.bankWarnings()) add(b.expired ? "bank_error" : "bank_expiring", "warn", b.title, "/budget/accounts#bank");
    for (const e of this.envelopesOf(monthOf(today))) if (e.left < 0) add("envelope", "warn", `L'enveloppe « ${this.categoryName(e.categoryId)} » est dépassée de ${euros(-e.left)}.`, "/budget/envelopes");
    const recs = this.recurring();
    for (const r of recs) {
      if (r.status !== "confirmed") continue;
      if (r.rise) add("rise", "warn", `${r.label} est passé de ${euros(r.rise.from)} à ${euros(r.rise.to)}.`, "/budget/recurring");
      if (r.late && r.cents < 0) add("late", "info", `${r.label} était attendu le ${day(r.nextDate!)}.`, "/budget/recurring");
    }
    for (const a of accounts)
      if (a.bankBalance && a.bankBalance.cents !== a.bankBalance.computed)
        add("mismatch", "warn", `${a.name} : ${euros(Math.abs(a.bankBalance.cents - a.bankBalance.computed))} d'écart avec la banque au ${day(a.bankBalance.date)}.`, "/budget/accounts");
    const l = this.learning();
    if (l.uncategorised) add("uncategorised", "info", `${l.uncategorised} opération${s(l.uncategorised)} sans catégorie.`, "/budget/operations?category=none");
    if (l.toConfirm) add("guesses", "info", `${l.toConfirm} catégorie${s(l.toConfirm)} devinée${s(l.toConfirm)} à confirmer.`, "/budget/operations?status=guess");
    const found = recs.filter((r) => r.status === "detected" && r.cents < 0).length;
    if (found) add("suggested", "info", `${found} abonnement${s(found)} repéré${s(found)} à confirmer.`, "/budget/recurring");
    const last = this.db.prepare("SELECT MAX(at) AS at FROM budget_imports").get() as { at: string | null };
    const age = last.at ? daysBetween(localDate(new Date(last.at)), today) : 0;
    if (age > 21) add("stale", "info", `Dernier import il y a ${age} jours.`, "/budget/accounts");
    return out;
  }
  summary(): BudgetSummary | null {
    return this.overview()?.summary ?? null;
  }

  // ── Alerts ──
  private lowAccount() {
    const min = this.savedSettings().lowBalance;
    if (min === null) return null;
    return (
      this.accounts()
        .filter((a) => a.kind === "current" && !a.archived && a.operations > 0 && a.balance < min)
        .sort((a, b) => a.balance - b.balance)[0] ?? null
    );
  }
  bankWarnings() {
    const rows = this.db.prepare("SELECT id, bank, valid_until, status FROM budget_bank_sessions").all() as { id: string; bank: string; valid_until: string; status: string }[];
    return rows.flatMap((r) => {
      const left = daysBetween(this.today(), localDate(new Date(r.valid_until)));
      const expired = r.status === "expired" || Date.parse(r.valid_until) <= this.now().getTime();
      if (!expired && left > 10) return [];
      return [{ id: r.id, bank: r.bank, left, expired, title: expired ? `L'accès à ${r.bank} a expiré : reconnecte la banque.` : left < 1 ? `L'accès à ${r.bank} expire aujourd'hui.` : `L'accès à ${r.bank} expire dans ${left} jour${left > 1 ? "s" : ""}.` }];
    });
  }
  private once(key: string): boolean {
    return this.db.prepare("INSERT OR IGNORE INTO budget_alerts (key, at) VALUES (?, ?)").run(key, this.now().toISOString()).changes > 0;
  }
  /** Publishes what just became true; each fact once. Called after every change and every hour. */
  checkAlerts() {
    if (!this.bus) return;
    const today = this.today();
    const month = monthOf(today);
    for (const e of this.envelopesOf(month))
      if (e.left < 0 && this.once(`envelope:${e.categoryId}:${month}`)) {
        const name = this.categoryName(e.categoryId);
        this.bus.publish({ type: "budget.envelope_exceeded", level: "warn", title: `L'enveloppe « ${name} » est dépassée de ${euros(-e.left)}.`, data: { category: name, month, amount: e.amount, spent: e.spent, left: e.left } });
      }
    const low = this.lowAccount();
    if (low && this.once(`low:${today}`)) this.bus.publish({ type: "budget.low_balance", level: "warn", title: `${low.name} est à ${euros(low.balance)}.`, data: { account: low.name, balance: low.balance, threshold: this.savedSettings().lowBalance } });
    for (const b of this.bankWarnings())
      if (this.once(`bank:${b.id}:${b.expired ? "expired" : "soon"}`)) this.bus.publish({ type: "budget.bank_expiring", level: "warn", title: b.title, data: { bank: b.bank, daysLeft: Math.max(0, b.left) } });
    for (const r of this.recurring())
      if (r.status === "confirmed" && r.rise && this.once(`rise:${r.id}:${r.rise.date}`))
        this.bus.publish({ type: "budget.price_rise", level: "warn", title: `${r.label} est passé de ${euros(r.rise.from)} à ${euros(r.rise.to)}.`, data: { label: r.label, ...r.rise } });
  }
  /** Operations typed by hand and deleted a month ago are gone for good; imported ones stay known. */
  purge() {
    this.db.prepare("DELETE FROM budget_ops WHERE deleted_at < ? AND id NOT IN (SELECT op_id FROM budget_op_keys)").run(new Date(this.now().getTime() - 30 * 86_400_000).toISOString());
    this.db.prepare("DELETE FROM budget_alerts WHERE at < ?").run(new Date(this.now().getTime() - 400 * 86_400_000).toISOString());
  }

  // ── Export ──
  exportRows() {
    return this.db
      .prepare(
        `SELECT o.id, o.date, a.name AS account, o.label, o.raw_label AS rawLabel, l.amount_cents AS cents, c.grp AS "group", c.name AS category, o.cat_source AS source, o.note, o.transfer_id IS NOT NULL AS transfer, o.kind = 'adjust' AS adjustment
           FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id JOIN budget_accounts a ON a.id = o.account_id LEFT JOIN budget_categories c ON c.id = l.category_id
          ORDER BY o.date, o.rowid, l.pos`,
      )
      .all() as { id: string; date: string; account: string; label: string; rawLabel: string; cents: number; group: string | null; category: string | null; source: string | null; note: string; transfer: number; adjustment: number }[];
  }
  /** One line per part of a split operation, so amounts add up to the balances. */
  exportCsv(): string {
    // A cell starting like a formula would run in a spreadsheet: the quote keeps it text.
    const cell = (s: string) => `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    const head = "Date;Compte;Libellé;Libellé de la banque;Montant;Groupe;Catégorie;Note;Virement interne;Ajustement;Identifiant";
    const lines = this.exportRows().map((r) =>
      [r.date.split("-").reverse().join("/"), cell(r.account), cell(r.label), cell(r.rawLabel), centsText(r.cents), cell(r.group ?? ""), cell(r.category ?? ""), cell(r.note), r.transfer ? "oui" : "", r.adjustment ? "oui" : "", r.id].join(";"),
    );
    return `\ufeff${[head, ...lines].join("\r\n")}\r\n`;
  }
  exportJson() {
    const ops = this.db.prepare(`${Budget.SELECT_OP} WHERE o.deleted_at IS NULL ORDER BY o.date, o.rowid`).all() as OpRow[];
    return {
      exportedAt: this.now().toISOString(),
      accounts: this.accounts(),
      categories: this.categories(),
      rules: this.rules(),
      operations: this.toDto(ops).map(({ proposal: _p, ...o }) => o),
      envelopes: this.db.prepare("SELECT category_id AS categoryId, month, amount_cents AS cents FROM budget_envelope_amounts ORDER BY month").all(),
      goals: this.goals(),
      recurring: this.recurring().filter((r) => r.status !== "detected"),
      settings: this.savedSettings(),
    };
  }
}

/** Far enough to hold the next two dates. */
function occurrenceEnd(s: Schedule, today: string): string {
  const far = addDays(today, s.period === "year" ? 760 : s.period === "quarter" ? 200 : 75);
  const first = occurrence(s, 0);
  return first > far ? first : far;
}
