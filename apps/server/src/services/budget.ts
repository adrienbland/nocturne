import type {
  BudgetAccount,
  BudgetAccountKind,
  BudgetAttention,
  BudgetCategory,
  BudgetCalendarItem,
  BudgetCategorySource,
  BudgetDuplicate,
  BudgetEnvelopes,
  BudgetFlow,
  BudgetGoal,
  BudgetImport,
  BudgetLearning,
  BudgetMerchant,
  BudgetMonthAhead,
  BudgetOperation,
  BudgetOperationPage,
  BudgetOverview,
  BudgetPeriod,
  BudgetReceipt,
  BudgetSorted,
  BudgetSubscriptions,
  BudgetRecurring,
  BudgetRule,
  BudgetScenario,
  BudgetSettings,
  BudgetSimulation,
  BudgetSplit,
  BudgetSummary,
  BudgetTag,
  BudgetWhatIf,
  BudgetWhy,
} from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import { updateRow } from "../db/update.js";
import { daysBetween, localDate } from "../lib/time.js";
import type { EventBus } from "./events.js";
import { cleanLabel, labelKey, type RawRow } from "./budget-import.js";
import { Categoriser, DEFAULT_CATEGORIES, FILL, LIKELY, SURE, type Example, type Guess } from "./budget-learn.js";
import { brandOf, merchantNamed, merchantOf, shopName, wordOf } from "./budget-merchants.js";
import { addDays, addMonth, centsText, dayOf, daysInMonth, euros, monthOf, norm } from "./budget-money.js";
import { duplicates, sharedBalances, unusual } from "./budget-insights.js";
import { carryOver, forecast, leftToday, nextPayday, payday, reachedIn, remaining, withChanges, type Due } from "./budget-plan.js";
import { detect, expected, follow, installments, occurrence, partsOf, perYear, priceRise, settle, slack, type Payment, type Schedule } from "./budget-recurring.js";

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
  why: string;
  mirror: number;
  kind: "normal" | "adjust";
  origin: "manual" | "import";
  transfer_id: string | null;
  is_split: number;
  other_id?: string | null;
  other_account?: string | null;
  receipts?: number;
  shared_id?: string | null;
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
  ended_on: string | null;
  remind_days: number | null;
  trial_end: string | null;
  notice_days: number | null;
  commit_until: string | null;
  used_on: string | null;
  settled_until: string | null;
}
interface Rec {
  dto: BudgetRecurring;
  schedule: Schedule;
  payments: { id: string; date: string }[];
  /** No occurrence before this day (typed by hand). */
  from: string;
  /** None from this day on (cancelled). */
  until: string | null;
  /** Already paid up to this day, the user says. */
  settled: string;
}
export interface OpFilter {
  q?: string;
  account?: string;
  /** An id, or "none". */
  category?: string;
  month?: string;
  /** Both days included. */
  from?: string;
  to?: string;
  /** Whatever the sign. */
  min?: number;
  max?: number;
  way?: "in" | "out";
  tag?: string;
  status?: "guess" | "transfer" | "receipt" | "note" | "shared";
  sort?: "date" | "amount";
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
  tags?: string[];
}
type SavedSettings = Omit<BudgetSettings, "detectedPayday">;
type Changed = { state: "new" | "known" | "manual"; op: string | null; categoryId: string | null };
export interface Ingested {
  import: BudgetImport;
  transfers: number;
  categorised: number;
  rows: Changed[];
}
export interface IngestOptions {
  balance?: { cents: number; date: string } | null;
  setOpening?: boolean;
  dry?: boolean;
}

const SETTINGS_KEY = "budget.settings";
const DEFAULTS: SavedSettings = { payday: null, weekend: "before", lowBalance: 10_000, alertEnvelope: true, envelopeWarn: 85, alertRise: true, alertUnusual: true, renewalDays: 7, staleDays: 21, weekHours: 35, leftOut: [] };
/** Services one pays by subscription: a single payment is enough to propose it. */
const SUBSCRIPTIONS = new Set(["music", "video", "books", "news", "cloud", "ai", "vpn", "passwords", "languages", "gym", "sports-app", "cinema", "mobile", "internet", "energy", "insurance", "health-insurance", "home-insurance", "creative", "office", "gaming", "dating", "donation", "courses"]);
/** Two of these do the same job; two video services do not show the same films. */
const TWINS = new Set(["music", "cloud", "ai", "vpn", "passwords", "gym", "office", "languages", "health-insurance", "mobile", "internet"]);
/** What is paid once a year for good, and what only looks like it. */
const YEARLY = new Set(["insurance", "home-insurance", "taxes", "studies", "bank-fees"]);
const OCCASIONS = new Set(["travel", "transit", "shopping", "groceries", "restaurants", "leisure", "gifts"]);
/** Bills: they have to be paid, they are not a choice of the month. */
export const BILLS = new Set(["rent", "energy", "home-insurance", "insurance", "taxes", "bank-fees", "transit", "car", "studies", "loans"]);
/** The bills that are not a habit when they come once. */
const FEES = new Set(["home-insurance", "insurance", "taxes", "bank-fees", "studies", "loans"]);
/** Where asking "do you still use it?" makes sense. */
const OPTIONAL = new Set(["streaming", "software", "sport", "games", "leisure"]);
const TRANSFER_WORDS = /\b(DEBIT DIFFERE|PRELEVEMENT CARTE|ENCOURS CARTE|VIR|VIREMENT|VRT|TRANSFERT|EPARGNE|LIVRET|RETRAIT|DAB|VERSEMENT|ALIMENTATION|REMISE|RECHARGE|TOP UP)\b/;
/** A category Nocturne would give, how sure it is, and why. */
type Judged = Guess & { why: BudgetWhy };
const why = (kind: BudgetWhy["kind"], text: string): BudgetWhy => ({ kind, text: text.slice(0, 160) });
const whyText = (w: BudgetWhy | null) => (w ? `${w.kind}|${w.text}` : "");
const readWhy = (s: string): BudgetWhy | null => (s.includes("|") ? { kind: s.slice(0, s.indexOf("|")) as BudgetWhy["kind"], text: s.slice(s.indexOf("|") + 1) } : null);
/** One shop, in one direction: what is sorted together. */
export const shopKey = (raw: string, cents: number) => `${cents < 0 ? "-" : "+"}${labelKey(raw)}`;
const sha = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 32);
const marks = (n: number) => Array(n).fill("?").join(",");
const CHUNK = 500;
/** Rows between two breaths of an import, and how long a slice may hold the server. */
const STEP = 10;
const SLICE_MS = 15;
/** SQLite limits the number of parameters: long lists go in slices. */
function chunks<T>(xs: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK));
  return out;
}
export const MAX_TAGS = 10;
/** "#Vacances " and "vacances" are one tag. */
const cleanTag = (t: string) => t.trim().replace(/^#+/, "").replace(/\s+/g, " ").slice(0, 30);

export class Budget {
  private memo = new Map<string, unknown>();
  /** Someone else to ask when the budget has no idea (the trained model of the lab). */
  ideas: { of(raw: string, cents: number): Guess | null; chosen(raw: string, cents: number, categoryId: string): void } | null = null;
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
  /** After a change made beside (shared expenses). */
  touch() {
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
    const tags = new Map<string, string[]>();
    for (const ids of chunks(rows.map((r) => r.id)))
      for (const t of this.db.prepare(`SELECT op_id, tag FROM budget_op_tags WHERE op_id IN (${marks(ids.length)}) ORDER BY key`).all(...ids) as { op_id: string; tag: string }[]) tags.set(t.op_id, [...(tags.get(t.op_id) ?? []), t.tag]);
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
      why: r.category_id && r.cat_source !== "user" ? readWhy(r.why) : null,
      brand: brandOf(r.raw_label || r.label, r.amount_cents),
      proposal: r.category_id || r.transfer_id || r.is_split || r.kind === "adjust" ? null : this.guess(r.raw_label || r.label, r.amount_cents),
      adjustment: r.kind === "adjust",
      manual: r.origin === "manual",
      transfer: r.other_id ? { operationId: r.other_id, accountId: r.other_account! } : null,
      splits: splits.get(r.id) ?? [],
      tags: tags.get(r.id) ?? [],
      receipts: r.receipts ?? 0,
      sharedId: r.shared_id ?? null,
    }));
  }
  private static SELECT_OP = `SELECT o.*, t.id AS other_id, t.account_id AS other_account, (SELECT COUNT(*) FROM budget_receipts r WHERE r.op_id = o.id) AS receipts,
    (SELECT s.id FROM budget_shared s WHERE s.op_id = o.id) AS shared_id FROM budget_ops o
    LEFT JOIN budget_ops t ON o.transfer_id IS NOT NULL AND t.transfer_id = o.transfer_id AND t.id != o.id AND t.deleted_at IS NULL`;
  operation(id: string): BudgetOperation {
    const r = this.db.prepare(`${Budget.SELECT_OP} WHERE o.id = ? AND o.deleted_at IS NULL`).get(id) as OpRow | undefined;
    if (!r) throw new BudgetError("Cette opération n'existe pas.", 404);
    return this.toDto([r])[0]!;
  }
  /** The SQL of the filters, on `o`. */
  private where(f: OpFilter): { sql: string; args: unknown[] } {
    const where = ["o.deleted_at IS NULL"];
    const args: unknown[] = [];
    const and = (sql: string, ...a: unknown[]) => (where.push(sql), args.push(...a));
    // "12,50" looks for an amount, anything else for words.
    const q = (f.q ?? "").trim();
    if (/^-?\d+[.,]\d{2}$/.test(q)) and("abs(o.amount_cents) = ?", Math.round(Math.abs(Number(q.replace(",", "."))) * 100));
    else for (const w of norm(q).split(" ").filter(Boolean)) and("(instr(o.search, ?) > 0 OR EXISTS (SELECT 1 FROM budget_op_tags t WHERE t.op_id = o.id AND instr(t.key, ?) > 0))", w, w);
    if (f.account) and("o.account_id = ?", f.account);
    if (f.month) and("o.date >= ? AND o.date < ?", `${f.month}-01`, `${addMonth(f.month, 1)}-01`);
    if (f.from) and("o.date >= ?", f.from);
    if (f.to) and("o.date <= ?", f.to);
    if (f.min !== undefined) and("abs(o.amount_cents) >= ?", f.min);
    if (f.max !== undefined) and("abs(o.amount_cents) <= ?", f.max);
    if (f.way) and(f.way === "in" ? "o.amount_cents > 0" : "o.amount_cents < 0");
    if (f.tag) and("EXISTS (SELECT 1 FROM budget_op_tags t WHERE t.op_id = o.id AND t.key = ?)", norm(f.tag));
    if (f.category === "none")
      and("((o.category_id IS NULL AND o.is_split = 0 AND o.transfer_id IS NULL AND o.kind = 'normal') OR (o.is_split = 1 AND EXISTS (SELECT 1 FROM budget_splits s WHERE s.op_id = o.id AND s.category_id IS NULL)))");
    else if (f.category) and("(o.category_id = ? OR EXISTS (SELECT 1 FROM budget_splits s WHERE s.op_id = o.id AND s.category_id = ?))", f.category, f.category);
    if (f.status === "guess") and(`o.cat_source = 'guess' AND o.category_id IS NOT NULL AND o.confidence < ${SURE}`);
    if (f.status === "transfer") and("o.transfer_id IS NOT NULL");
    if (f.status === "note") and("o.note != ''");
    if (f.status === "receipt") and("EXISTS (SELECT 1 FROM budget_receipts r WHERE r.op_id = o.id)");
    if (f.status === "shared") and("EXISTS (SELECT 1 FROM budget_shared s WHERE s.op_id = o.id)");
    return { sql: where.join(" AND "), args };
  }
  operations(f: OpFilter = {}): BudgetOperationPage {
    const { sql: w, args } = this.where(f);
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
    const order = f.sort === "amount" ? "abs(o.amount_cents) DESC, o.date DESC, o.rowid DESC" : "o.date DESC, o.rowid DESC";
    const rows = this.db.prepare(`${Budget.SELECT_OP} WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit) as OpRow[];
    return { items: this.toDto(rows), total, page, pages, inCents: sums.i, outCents: sums.o };
  }
  /** Every operation the filters match, to act on all of them at once. */
  operationIds(f: OpFilter): string[] {
    const { sql, args } = this.where(f);
    return (this.db.prepare(`SELECT o.id FROM budget_ops o WHERE ${sql} ORDER BY o.date DESC LIMIT 5000`).all(...args) as { id: string }[]).map((r) => r.id);
  }
  createOperation(b: { accountId: string; date: string; cents: number; label: string; note?: string; categoryId?: string | null; splits?: BudgetSplit[]; tags?: string[] }): BudgetOperation {
    this.accountRow(b.accountId);
    this.checkCategory(b.categoryId);
    if (!b.cents) throw new BudgetError("Le montant ne peut pas être nul.");
    const id = this.write(() => {
      const id = this.insertOp({ ...b, label: b.label.trim(), note: b.note?.trim() });
      if (b.splits?.length) this.setSplits(id, b.cents, b.splits);
      else if (!b.categoryId) this.categorise([id]);
      if (b.tags?.length) this.setTags(id, b.tags);
      return id;
    });
    if (!b.categoryId && !b.splits?.length) this.follow?.();
    return this.operation(id);
  }
  // Tags, receipts and changes on several operations.
  private setTags(id: string, tags: string[]) {
    this.db.prepare("DELETE FROM budget_op_tags WHERE op_id = ?").run(id);
    this.addTags([id], tags);
  }
  private addTags(ids: string[], tags: string[]) {
    const ins = this.prepared("INSERT OR IGNORE INTO budget_op_tags (op_id, key, tag) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM budget_op_tags WHERE op_id = ?) < ?");
    const known = new Map(this.tags().map((t) => [norm(t.tag), t.tag]));
    for (const t of tags.map(cleanTag)) {
      const key = norm(t);
      // Written as the first time, whatever the case typed now.
      if (key) for (const id of ids) ins.run(id, key, known.get(key) ?? t, id, MAX_TAGS);
    }
  }
  tags(): BudgetTag[] {
    return this.db.prepare("SELECT MIN(t.tag) AS tag, COUNT(*) AS count FROM budget_op_tags t JOIN budget_ops o ON o.id = t.op_id WHERE o.deleted_at IS NULL GROUP BY t.key ORDER BY count DESC, t.key LIMIT 200").all() as BudgetTag[];
  }
  /** Category (what the user chose is replaced too), tags added or removed, note: on a selection. */
  bulkEdit(ids: string[], b: { categoryId?: string | null; addTags?: string[]; removeTags?: string[]; note?: string }): number {
    this.checkCategory(b.categoryId);
    return this.write(() => {
      const live = chunks(ids).flatMap((p) => this.db.prepare(`SELECT id, label, raw_label FROM budget_ops WHERE deleted_at IS NULL AND id IN (${marks(p.length)})`).all(...p) as { id: string; label: string; raw_label: string }[]);
      const all = live.map((o) => o.id);
      let n = all.length;
      if (b.categoryId !== undefined) n = this.setCategory(all, b.categoryId, "user");
      if (b.addTags?.length) this.addTags(all, b.addTags);
      for (const t of b.removeTags ?? []) for (const p of chunks(all)) this.db.prepare(`DELETE FROM budget_op_tags WHERE key = ? AND op_id IN (${marks(p.length)})`).run(norm(t), ...p);
      if (b.note !== undefined) {
        const note = b.note.trim();
        for (const o of live) this.prepared("UPDATE budget_ops SET note = ?, search = ? WHERE id = ?").run(note, norm(`${o.label} ${o.raw_label} ${note}`), o.id);
      }
      return n;
    });
  }
  receipts(opId: string): BudgetReceipt[] {
    this.opRow(opId);
    return this.db.prepare("SELECT id, name, mime, size FROM budget_receipts WHERE op_id = ? ORDER BY created_at, rowid").all(opId) as BudgetReceipt[];
  }
  addReceipt(opId: string, name: string, data: Buffer): BudgetReceipt[] {
    this.opRow(opId);
    const mime = receiptType(data);
    if (!mime) throw new BudgetError("Un justificatif est une image (JPEG, PNG, WebP) ou un PDF.");
    if (data.length > RECEIPT_BYTES) throw new BudgetError("Ce justificatif est trop gros (4 Mo au plus).", 413);
    if (this.receipts(opId).length >= 5) throw new BudgetError("Cinq justificatifs au plus par opération.");
    this.write(() => this.db.prepare("INSERT INTO budget_receipts (id, op_id, name, mime, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(randomUUID(), opId, name.trim().slice(0, 120) || "Justificatif", mime, data.length, data, this.now().toISOString()));
    return this.receipts(opId);
  }
  receipt(id: string): BudgetReceipt & { data: Buffer } {
    const r = this.db.prepare("SELECT id, name, mime, size, data FROM budget_receipts WHERE id = ?").get(id) as (BudgetReceipt & { data: Buffer }) | undefined;
    if (!r) throw new BudgetError("Ce justificatif n'existe pas.", 404);
    return r;
  }
  deleteReceipt(id: string) {
    if (!this.write(() => this.db.prepare("DELETE FROM budget_receipts WHERE id = ?").run(id).changes)) throw new BudgetError("Ce justificatif n'existe pas.", 404);
  }
  /** Pairs that look like the same payment, over the last year. */
  duplicates(): BudgetDuplicate[] {
    const rows = this.cached("duplicates", () => {
      const from = addDays(this.today(), -365);
      const pairs = this.db
        .prepare(
          `SELECT a.id AS a, b.id AS b, a.date AS da, b.date AS db, a.amount_cents AS cents, CASE a.raw_label WHEN '' THEN a.label ELSE a.raw_label END AS la, CASE b.raw_label WHEN '' THEN b.label ELSE b.raw_label END AS lb,
                  EXISTS (SELECT 1 FROM budget_import_ops x JOIN budget_import_ops y ON y.import_id = x.import_id WHERE x.op_id = a.id AND y.op_id = b.id) AS together
             FROM budget_ops a JOIN budget_ops b ON b.account_id = a.account_id AND b.amount_cents = a.amount_cents AND b.id != a.id AND (b.date > a.date OR (b.date = a.date AND b.rowid > a.rowid)) AND b.date <= date(a.date, '+3 days')
            WHERE a.date >= ? AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND a.kind = 'normal' AND b.kind = 'normal' AND a.transfer_id IS NULL AND b.transfer_id IS NULL
              AND NOT EXISTS (SELECT 1 FROM budget_not_duplicates n WHERE n.a = min(a.id, b.id) AND n.b = max(a.id, b.id))
            ORDER BY a.date DESC LIMIT 2000`,
        )
        .all(from) as Parameters<typeof duplicates>[0];
      return duplicates(pairs, this.today());
    });
    return rows.slice(0, 50).map((d) => ({ kind: d.kind, a: this.operation(d.a), b: this.operation(d.b) }));
  }
  notDuplicate(a: string, b: string) {
    this.opRow(a), this.opRow(b);
    this.write(() => this.db.prepare("INSERT OR IGNORE INTO budget_not_duplicates (a, b) VALUES (?, ?)").run(...[a, b].sort()));
  }
  /** What is still to sort, shop by shop: the most frequent first. */
  merchants(): BudgetMerchant[] {
    return this.cached("merchants", () => {
      const groups = new Map<string, BudgetMerchant & { cents: number }>();
      for (const o of this.toSort()) {
        const key = shopKey(o.raw, o.cents);
        const g = groups.get(key) ?? { key, label: o.label, count: 0, total: 0, lastDate: o.date, proposal: null, confidence: 0, why: null, brand: brandOf(o.raw, o.cents), raw: o.raw, others: [], cents: o.cents };
        groups.set(key, g);
        g.count++;
        g.total += o.cents;
        if (o.category_id && !g.proposal) Object.assign(g, { proposal: o.category_id, confidence: o.confidence ?? 0, why: readWhy(o.why) });
      }
      return [...groups.values()]
        .sort((a, b) => b.count - a.count || Math.abs(b.total) - Math.abs(a.total))
        .slice(0, 100)
        .map(({ cents, ...g }) => {
          const all = this.candidates(g.raw, cents);
          const best = g.proposal ? null : all.find((c) => c.confidence >= LIKELY);
          return { ...g, ...(best ? { proposal: best.categoryId, confidence: best.confidence, why: best.why } : {}), others: this.others(g.raw, cents, all, g.proposal ?? best?.categoryId ?? null) };
        });
    });
  }
  /** Three more categories to choose from: own transfers for a transfer, other opinions, then the ones used most in that direction. */
  private others(raw: string, cents: number, all: Judged[], not: string | null): string[] {
    const kinds = this.kinds();
    const fits = (id: string) => (cents > 0 ? kinds.get(id) === "income" : kinds.get(id) === "expense");
    const learned = this.model().ranked(raw, cents, fits);
    return [...new Set([...(/^(VIR|VIREMENT|VRT)\b/.test(norm(raw)) ? ["moves"] : []), ...all.map((c) => c.categoryId), ...learned, ...this.usual().filter(fits)])].filter((id) => id !== not && kinds.has(id)).slice(0, 3);
  }
  /** Categories by how often they come back. */
  private usual(): string[] {
    return this.cached("usual", () => {
      const n = new Map(this.categories().map((c) => [c.id, 0]));
      // Before anything is said, what was recognised tells the habits; a choice of the user weighs far more.
      const seen = this.db.prepare("SELECT category_id AS c, COUNT(*) AS n FROM budget_ops WHERE deleted_at IS NULL AND category_id IS NOT NULL AND date > ? GROUP BY category_id").all(addDays(this.today(), -365)) as { c: string; n: number }[];
      for (const x of seen) if (n.has(x.c)) n.set(x.c, x.n);
      for (const e of this.examples()) n.set(e.categoryId, (n.get(e.categoryId) ?? 0) + 20);
      return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    });
  }
  /** No category yet, or one it is not sure of. */
  private toSort(all = false) {
    return this.db
      .prepare(`SELECT id, date, amount_cents AS cents, label, search, CASE raw_label WHEN '' THEN label ELSE raw_label END AS raw, category_id, confidence, why FROM budget_ops WHERE deleted_at IS NULL AND transfer_id IS NULL AND is_split = 0 AND kind = 'normal' AND (category_id IS NULL OR (cat_source = 'guess'${all ? "" : ` AND confidence < ${SURE}`})) ORDER BY date DESC, rowid DESC`)
      .all() as { id: string; date: string; cents: number; label: string; search: string; raw: string; category_id: string | null; confidence: number | null; why: string }[];
  }
  /** Shops nobody could name, for the local model: the raw label, and what identifies it. */
  unknown(): { key: string; raw: string; cents: number }[] {
    const asked = this.asked();
    const out = new Map<string, { key: string; raw: string; cents: number }>();
    for (const o of this.toSort()) {
      const key = shopKey(o.raw, o.cents);
      // A guess that already has a reason is worth more than the opinion of a small model.
      if (!asked.has(key) && !out.has(key) && !this.candidates(o.raw, o.cents).some((c) => c.confidence >= LIKELY && c.why.kind !== "ai")) out.set(key, { key, raw: o.raw, cents: o.cents });
    }
    return [...out.values()];
  }
  /** Shops to look up in the register: paid by card, not settled, not asked yet. */
  unlisted(): { key: string; raw: string }[] {
    const asked = this.asked("registry");
    const out = new Map<string, { key: string; raw: string }>();
    for (const o of this.toSort()) {
      const key = shopKey(o.raw, o.cents);
      if (o.cents < 0 && /\b(CARTE|CB)\b/.test(norm(o.raw)) && !/\b(RETRAIT|DAB|GAB|DISTRIBUTEUR|VIR|VIREMENT)\b/.test(norm(o.raw)) && !asked.has(key)) out.set(key, { key, raw: o.raw });
    }
    return [...out.values()];
  }
  /** Of the last 90 days: how many were sorted without a doubt. */
  sortedShare(): { sure: number; total: number } {
    return this.cached("share", () =>
      this.db
        .prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(transfer_id IS NOT NULL OR is_split = 1 OR (category_id IS NOT NULL AND (cat_source != 'guess' OR confidence >= ${SURE}))), 0) AS sure FROM budget_ops WHERE deleted_at IS NULL AND kind = 'normal' AND date > ?`)
        .get(addDays(this.today(), -90)) as { sure: number; total: number },
    );
  }
  /** One answer for a shop: its operations are sorted, and a rule sorts the next ones when its name allows it. */
  sortMerchant(key: string, categoryId: string): BudgetSorted {
    this.checkCategory(categoryId);
    return this.write(() => {
      const mine = this.toSort(true).filter((o) => shopKey(o.raw, o.cents) === key);
      const words = key.slice(1);
      const kind = this.kinds().get(categoryId);
      let rule: string | null = null;
      // A refund says little about the shop: rules follow the payments, and the regular incomes.
      if ((key.startsWith("-") || kind === "income") && words.length >= 4 && mine.length && mine.every((o) => ` ${o.search} `.includes(` ${words} `)) && !this.rules().some((r) => r.contains === words))
        this.db.prepare("INSERT INTO budget_rules (id, contains, category_id, created_at) VALUES (?, ?, ?, ?)").run((rule = randomUUID()), words, categoryId, this.now().toISOString());
      const ids = mine.map((o) => o.id);
      return { changed: this.setCategory(ids, categoryId, "user"), ids, rule };
    });
  }
  /** The answer was a slip: the rule goes, and the operations are judged again. */
  unsortMerchant(ids: string[], rule: string | null) {
    const n = this.write(() => {
      if (rule) this.db.prepare("DELETE FROM budget_rules WHERE id = ?").run(rule);
      return this.setCategory(ids, null, "user");
    });
    this.write(() => this.categorise(ids));
    return n;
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
    let spread = false;
    if (o.is_split && cents !== o.amount_cents && !b.splits && b.categoryId === undefined) throw new BudgetError("Cette opération est répartie : donne aussi les nouvelles parts.");
    this.write(() => {
      const label = b.label?.trim() ?? o.label;
      const note = b.note?.trim() ?? o.note;
      updateRow(this.db, "budget_ops", id, { account_id: b.accountId, date: b.date, amount_cents: b.cents, label, note, search: norm(`${label} ${o.raw_label} ${note}`) });
      if (b.splits) this.setSplits(id, cents, b.splits);
      if (b.categoryId !== undefined && !b.splits?.length) {
        if (o.is_split) this.setSplits(id, cents, []);
        this.setCategory([id], b.categoryId, "user");
        spread = b.categoryId !== null;
      }
      if (b.cents !== undefined && b.cents !== o.amount_cents && this.db.prepare("SELECT 1 FROM budget_shared WHERE op_id = ?").get(id)) throw new BudgetError("Cette opération est partagée : change d'abord le partage.", 409);
      if (b.tags) this.setTags(id, b.tags);
      if (o.transfer_id && b.cents) this.db.prepare("UPDATE budget_ops SET amount_cents = ? WHERE transfer_id = ? AND id != ? AND deleted_at IS NULL").run(-b.cents, o.transfer_id, id);
    });
    if (spread) this.spread([id]);
    return this.operation(id);
  }
  private setCategory(ids: string[], categoryId: string | null, source: BudgetCategorySource, confidence: number | null = null, reason: BudgetWhy | null = null) {
    let n = 0;
    if (this.ideas && categoryId && source === "user")
      for (const part of chunks(ids))
        for (const o of this.prepared(`SELECT CASE raw_label WHEN '' THEN label ELSE raw_label END AS raw, amount_cents AS cents FROM budget_ops WHERE id IN (${marks(part.length)})`).all(...part) as { raw: string; cents: number }[])
          this.ideas.chosen(o.raw, o.cents, categoryId);
    for (const part of chunks(ids))
      n += this.prepared(`UPDATE budget_ops SET category_id = ?, cat_source = ?, confidence = ?, why = ? WHERE id IN (${marks(part.length)}) AND deleted_at IS NULL AND +transfer_id IS NULL AND is_split = 0`)
        .run(categoryId, categoryId && source, confidence, whyText(reason), ...part).changes;
    return n;
  }
  bulkCategory(ids: string[], categoryId: string | null) {
    this.checkCategory(categoryId);
    const n = this.write(() => this.setCategory(ids, categoryId, "user"));
    this.spread(ids);
    return n;
  }
  /** A correction teaches: what Nocturne had guessed for the same shops follows, unless the user's own choices disagree. */
  private spread(ids: string[]) {
    const keys = new Set(chunks(ids).flatMap((p) => (this.db.prepare(`SELECT CASE raw_label WHEN '' THEN label ELSE raw_label END AS raw, amount_cents AS cents FROM budget_ops WHERE id IN (${marks(p.length)})`).all(...p) as { raw: string; cents: number }[]).map((o) => shopKey(o.raw, o.cents))));
    if (!keys.size) return;
    this.write(() => {
      const own = this.own();
      for (const o of this.toSort(true)) {
        const key = shopKey(o.raw, o.cents);
        const mine = keys.has(key) ? own.get(key) : undefined;
        if (mine && mine.id !== o.category_id) this.setCategory([o.id], mine.id, "guess", 0.95, why("same", o.label));
      }
    });
  }
  /** Guessed categories that are right: they become the user's own, and teach the categoriser. */
  confirm(ids: string[] | "all") {
    return this.write(() => {
      const sql = "UPDATE budget_ops SET cat_source = 'user', confidence = NULL, why = '' WHERE cat_source = 'guess' AND category_id IS NOT NULL AND deleted_at IS NULL";
      return ids === "all" ? this.db.prepare(`${sql} AND confidence < ${SURE}`).run().changes : chunks(ids).reduce((n, p) => n + this.db.prepare(`${sql} AND id IN (${marks(p.length)})`).run(...p).changes, 0);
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
    if (o.mirror) throw new BudgetError("Sépare-les depuis l'autre compte : celle-ci a été écrite pour suivre la première.", 409);
    this.write(() => {
      // What had been written on the savings account only to follow it goes.
      this.db.prepare("DELETE FROM budget_ops WHERE transfer_id = ? AND id != ? AND mirror = 1").run(o.transfer_id, id);
      this.db.prepare("UPDATE budget_ops SET transfer_id = NULL, no_transfer = 1 WHERE transfer_id = ?").run(o.transfer_id);
    });
    return this.operation(id);
  }
  /** Called when operations came in: the savings accounts follow (budget-savings.ts). Returns how many moved. */
  follow: (() => number) | null = null;
  /** The other half of a transfer seen on one side only, written on an account no bank reads. */
  mirror(id: string, accountId: string) {
    const o = this.opRow(id);
    if (o.transfer_id || o.account_id === accountId) return;
    this.write(() => {
      const other = this.insertOp({ accountId, date: o.date, cents: -o.amount_cents, label: o.label });
      this.db.prepare("UPDATE budget_ops SET mirror = 1 WHERE id = ?").run(other);
      this.pair(id, other);
    });
  }
  /** Interest worked out on 31 December, until the bank's own line replaces it. */
  creditInterest(accountId: string, date: string, cents: number, label: string) {
    this.write(() => {
      const id = this.insertOp({ accountId, date, cents, label, categoryId: this.kinds().has("other-income") ? "other-income" : null, source: "rule" });
      this.db.prepare("UPDATE budget_ops SET mirror = 2 WHERE id = ?").run(id);
    });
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
  /** Operations of that exact amount in the last 90 days, to tie a repayment to. */
  withAmount(cents: number): BudgetOperation[] {
    return this.toDto(this.db.prepare(`${Budget.SELECT_OP} WHERE o.amount_cents = ? AND o.date >= ? AND o.deleted_at IS NULL AND o.transfer_id IS NULL AND o.kind = 'normal' AND NOT EXISTS (SELECT 1 FROM budget_shared s WHERE s.op_id = o.id) ORDER BY o.date DESC LIMIT 5`).all(cents, addDays(this.today(), -90)) as OpRow[]);
  }
  /**
   * Opposite amounts in two own accounts, at most 4 days apart, where at least one label speaks of a
   * transfer. The closest pair first, each operation once; what the user has labelled is left alone.
   */
  detectTransfers(): number {
    return this.write(() => {
      const ok = (t: string) => `${t}.deleted_at IS NULL AND ${t}.transfer_id IS NULL AND ${t}.no_transfer = 0 AND ${t}.is_split = 0 AND ${t}.kind = 'normal' AND (${t}.cat_source IS NOT 'user' OR ${t}.category_id IN ('saving', 'moves'))`;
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
  /** Rules and model as they are now, for a long run. */
  private classifier() {
    const rules = this.rules();
    const regular = this.db.prepare("SELECT label, match, amount_cents AS cents, category_id AS id FROM budget_recurring WHERE manual = 1 AND status = 'confirmed' AND (ended_on IS NULL OR ended_on > ?) AND category_id IS NOT NULL AND match != ''").all(this.today()) as { label: string; match: string; cents: number; id: string }[];
    const known = { model: this.model(), own: this.own(), asked: this.asked(), listed: this.asked("registry"), kinds: this.kinds() };
    return (search: string, raw: string, cents: number): { id: string; source: "rule" | "guess"; confidence: number | null; why: BudgetWhy } | null => {
      // Added by hand, with its words and its amount: more precise than any rule on the words alone.
      const words = labelKey(raw).split(" ");
      const r = regular.find((r) => r.cents < 0 === cents < 0 && Math.abs(cents - r.cents) <= Math.abs(r.cents) * 0.25 && r.match.split(" ").every((w) => words.includes(w)));
      if (r) return { id: r.id, source: "rule", confidence: null, why: why("rule", r.label) };
      const rule = this.ruleFor(search, rules);
      if (rule) return { id: rule.categoryId, source: "rule", confidence: null, why: why("rule", rule.contains) };
      const g = this.candidates(raw, cents, known)[0];
      return g && g.confidence >= FILL ? { id: g.categoryId, source: "guess", confidence: g.confidence, why: g.why } : null;
    };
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
        changed = this.setCategory(rows.filter((r) => this.ruleFor(r.search, rules)?.id === rule.id).map((r) => r.id), b.categoryId, "rule", null, why("rule", contains));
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
  private kinds() {
    return this.cached("kinds", () => new Map(this.categories().map((c) => [c.id, c.kind])));
  }
  /** What the user always chose for a shop. */
  private own() {
    return this.cached("own", () => {
      const seen = new Map<string, Map<string, number>>();
      for (const e of this.examples()) {
        const k = shopKey(e.raw, e.cents);
        const m = seen.get(k) ?? new Map<string, number>();
        seen.set(k, m.set(e.categoryId, (m.get(e.categoryId) ?? 0) + 1));
      }
      const out = new Map<string, { id: string }>();
      for (const [k, m] of seen) {
        const [first, second] = [...m].sort((a, b) => b[1] - a[1]);
        // Chosen four times out of five at least: the odd one was an exception.
        if (!second || first![1] >= 4 * [...m.values()].slice(1).reduce((a, b) => a + b, 0)) out.set(k, { id: first![0] });
      }
      return out;
    });
  }
  /** What the local model, or the register, said of each shop; null when it had no idea. */
  private asked(who: "ai" | "registry" = "ai") {
    return this.cached(`asked.${who}`, () => new Map((this.db.prepare(`SELECT key, category_id AS id, confidence, reason FROM budget_${who}`).all() as { key: string; id: string | null; confidence: number; reason: string }[]).map((r) => [r.key, r])));
  }
  /** Everyone's opinion on a label, the surest first: the user's own choices, what was learned, known shops, words, the register, the local model. */
  private candidates(raw: string, cents: number, k = { model: this.model(), own: this.own(), asked: this.asked(), listed: this.asked("registry"), kinds: this.kinds() }): Judged[] {
    const out: Judged[] = [];
    // Money coming in may be a refund in any category; money going out is never income.
    const ok = (id: string) => k.kinds.has(id) && (cents > 0 || k.kinds.get(id) !== "income");
    const add = (categoryId: string, confidence: number, w: BudgetWhy) => ok(categoryId) && out.push({ categoryId, confidence, why: w });
    const key = shopKey(raw, cents);
    const own = k.own.get(key);
    if (own) add(own.id, 0.95, why("same", shopName(raw, cents)));
    const g = k.model.guess(raw, cents, ok);
    if (g) add(g.categoryId, g.confidence, why("learned", cleanLabel(raw)));
    const m = merchantOf(raw, cents);
    if (m) add(m.category, m.weak ? 0.62 : m.mixed ? 0.7 : 0.93, why("shop", m.name));
    const w = wordOf(raw, cents);
    if (w) add(w.categoryId, w.sure ? 0.92 : 0.75, why("word", w.word));
    const listed = k.listed.get(key);
    if (listed?.id) add(listed.id, listed.confidence, why("registry", listed.reason));
    const ai = k.asked.get(key);
    if (ai?.id) add(ai.id, ai.confidence, why("ai", ai.reason));
    return out.sort((a, b) => b.confidence - a.confidence);
  }
  /** The best one for a label without a category, worth a click at least. */
  private guess(raw: string, cents: number): Judged | null {
    const g = this.candidates(raw, cents)[0];
    if (g && g.confidence >= LIKELY) return g;
    // Only ever a proposal, never a category written on its own.
    const idea = this.ideas?.of(raw, cents);
    return idea ? { ...idea, why: why("lab", "") } : null;
  }
  /** The answers of the local model, or of the register, kept: what they settle is filled in at once. */
  answer(answers: { key: string; categoryId: string | null; confidence: number; reason: string }[], who: "ai" | "registry" = "ai"): number {
    this.write(() => {
      const put = this.db.prepare(`INSERT OR REPLACE INTO budget_${who} (key, category_id, confidence, reason, at) VALUES (?, ?, ?, ?, ?)`);
      for (const a of answers) put.run(a.key, a.categoryId, a.confidence, a.reason.slice(0, 160), this.now().toISOString());
    });
    return this.write(() => this.categorise(this.toSort().map((o) => o.id), undefined, true));
  }
  /** Rules first, then what was learned, then common names. Only what has no category yet. Returns how many were filled. */
  // The "+" keep SQLite on the ids: it would rather walk everything that has no category, at each call.
  private categorise(ids: string[], classify = this.classifier(), again = false): number {
    let n = 0;
    for (const part of chunks(ids))
      for (const o of this.db
        .prepare(`SELECT * FROM budget_ops WHERE id IN (${marks(part.length)}) AND (+category_id IS NULL ${again ? `OR (+cat_source = 'guess' AND confidence < ${SURE})` : ""}) AND +transfer_id IS NULL AND is_split = 0 AND kind = 'normal' AND deleted_at IS NULL`)
        .all(...part) as (OpRow & { search: string })[]) {
        const c = classify(o.search, o.raw_label || o.label, o.amount_cents);
        if (c && (c.confidence === null || c.confidence > (o.category_id ? (o.confidence ?? 0) : 0))) n += this.setCategory([o.id], c.id, c.source, c.confidence, c.why);
      }
    return n;
  }
  /** Learns again from the user's labels and goes over everything not settled, earlier guesses included. */
  relearn(): { filled: number; transfers: number } {
    this.touch();
    const transfers = this.detectTransfers() + (this.follow?.() ?? 0);
    const filled = this.write(() => {
      this.db.prepare("UPDATE budget_ops SET category_id = NULL, cat_source = NULL, confidence = NULL, why = '' WHERE cat_source = 'guess'").run();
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
        toConfirm: n(`cat_source = 'guess' AND category_id IS NOT NULL AND confidence < ${SURE}`),
        uncategorised: n("category_id IS NULL AND is_split = 0 AND transfer_id IS NULL AND kind = 'normal'"),
        threshold: SURE,
      };
    });
  }

  /** Once per version of the known shops: older operations get their clean names, and what was never settled is judged again. */
  upgrade(version: string) {
    if ((this.db.prepare("SELECT value FROM app_state WHERE key = 'budget.tidy'").get() as { value: string } | undefined)?.value === version) return;
    this.write(() => {
      const put = this.db.prepare("UPDATE budget_ops SET label = ?, search = ? WHERE id = ?");
      for (const o of this.db.prepare("SELECT id, label, raw_label AS raw, note, amount_cents AS cents FROM budget_ops WHERE raw_label != '' AND deleted_at IS NULL").all() as { id: string; label: string; raw: string; note: string; cents: number }[]) {
        const name = shopName(o.raw, o.cents);
        // Only a name nobody changed by hand.
        if (o.label !== name && o.label === cleanLabel(o.raw)) put.run(name, norm(`${name} ${o.raw} ${o.note}`), o.id);
      }
      this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('budget.tidy', ?)").run(version);
    });
    this.relearn();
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
  private *match(accountId: string, source: Source, rows: RawRow[]) {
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
    for (const [i, o] of out.entries()) {
      if (i % STEP === 0) yield;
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
      const w = new Set(labelKey(a).split(" ").filter((x) => x.length > 2));
      return labelKey(b).split(" ").some((x) => w.has(x));
    };
    // Same day first for every row, then two days around: banks don't all date a payment alike.
    for (const days of [0, 2])
      for (const [i, o] of out.entries()) {
        if (i % STEP === 0) yield;
        const c = o.op ? undefined : around(o.row, days).find((c) => c.keys && !c.same && alike(o.row.raw, c.raw_label));
        if (c) take(o, c.id, "known");
      }
    for (const [i, o] of out.entries()) {
      if (i % STEP === 0) yield;
      if (o.op) continue;
      const c = around(o.row, 3).find((c) => c.origin === "manual" && !c.keys && !c.deleted_at);
      if (c) take(o, c.id, "manual");
    }
    return out;
  }

  /** Adds what is new, in one go. `dry`: nothing is written, only what would happen (the preview). */
  ingest(accountId: string, source: Source, filename: string, rows: RawRow[], opts: IngestOptions = {}): Ingested {
    return this.write(() => {
      const steps = this.ingesting(accountId, source, filename, rows, opts, () => undefined);
      for (;;) {
        const r = steps.next();
        if (r.done) return r.value;
      }
    });
  }
  private line: Promise<unknown> = Promise.resolve();
  /**
   * The same in slices of a few milliseconds, so the server keeps answering while thousands of lines come
   * in. Each slice is its own transaction; when one fails, what the import brought is taken back. One at a time.
   */
  ingestSlowly(accountId: string, source: Source, filename: string, rows: RawRow[], opts: IngestOptions = {}): Promise<Ingested> {
    const run = async () => {
      let id: string | null = null;
      const steps = this.ingesting(accountId, source, filename, rows, opts, (x) => (id = x));
      try {
        for (;;) {
          const r = this.db.transaction(() => {
            const end = performance.now() + SLICE_MS;
            let r = steps.next();
            while (!r.done && performance.now() < end) r = steps.next();
            return r;
          })();
          if (r.done) return r.value;
          await new Promise((ok) => setImmediate(ok));
        }
      } catch (e) {
        if (id && this.db.prepare("SELECT 1 FROM budget_imports WHERE id = ?").get(id)) this.undoImport(id);
        throw e;
      } finally {
        this.touch();
      }
    };
    const mine = this.line.then(run);
    this.line = mine.catch(() => undefined);
    return mine;
  }
  private *ingesting(accountId: string, source: Source, filename: string, rows: RawRow[], opts: IngestOptions, started: (id: string) => void): Generator<undefined, Ingested, undefined> {
    const account = this.accountRow(accountId);
    const first = this.isFirstImport(accountId);
    const found = yield* this.match(accountId, source, rows);
    const classify = this.classifier();
    const id = randomUUID();
    const cat = this.db.prepare("SELECT category_id FROM budget_ops WHERE id = ?");
    const categoryOf = (op: string) => (cat.get(op) as { category_id: string | null } | undefined)?.category_id ?? null;
    const known = found.filter((f) => f.state !== "new").length;
    const result = (transfers: number, categorised: number, out: Changed[]): Ingested => ({
      import: { id, accountId, at: this.now().toISOString(), source, filename, added: found.length - known, known },
      transfers,
      categorised,
      rows: out,
    });
    if (opts.dry) {
      const out: Changed[] = [];
      for (const [i, f] of found.entries()) {
        if (i % STEP === 0) yield;
        const c = f.op ? null : classify(norm(`${cleanLabel(f.row.raw)} ${f.row.raw}`), f.row.raw, f.row.cents);
        out.push({ state: f.state, op: f.op, categoryId: f.op ? categoryOf(f.op) : (c?.id ?? null) });
      }
      return result(0, 0, out);
    }
    this.db.prepare("INSERT INTO budget_imports (id, account_id, at, source, filename) VALUES (?, ?, ?, ?, ?)").run(id, accountId, this.now().toISOString(), source, filename.slice(0, 200));
    started(id);
    const key = this.db.prepare("INSERT OR IGNORE INTO budget_op_keys (account_id, key, op_id) VALUES (?, ?, ?)");
    const member = this.db.prepare("INSERT OR IGNORE INTO budget_import_ops (import_id, op_id) VALUES (?, ?)");
    const fresh: string[] = [];
    // Oldest first, so the list keeps the order of the day whatever the file's.
    const order = found.length > 1 && found[0]!.row.date > found[found.length - 1]!.row.date ? [...found].reverse() : found;
    for (const [i, f] of order.entries()) {
      if (i % STEP === 0) yield;
      if (f.state === "new") fresh.push((f.op = this.insertOp({ accountId, date: f.row.date, cents: f.row.cents, label: shopName(f.row.raw, f.row.cents), raw: f.row.raw, origin: "import" })));
      else if (f.state === "manual") this.db.prepare("UPDATE budget_ops SET raw_label = ?, search = search || ' ' || ?, mirror = 0 WHERE id = ?").run(f.row.raw, norm(f.row.raw), f.op);
      if (f.state === "new" && f.row.cents > 0 && /\bINTERETS?\b/.test(norm(f.row.raw))) this.db.prepare("DELETE FROM budget_ops WHERE account_id = ? AND mirror = 2 AND date BETWEEN ? AND ?").run(accountId, addDays(f.row.date, -40), addDays(f.row.date, 40));
      for (const k of f.keys) key.run(accountId, k, f.op);
      member.run(id, f.op);
    }
    this.db.prepare("UPDATE budget_imports SET added = ?, known = ? WHERE id = ?").run(fresh.length, known, id);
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
    yield;
    const transfers = this.detectTransfers() + (this.follow?.() ?? 0);
    let categorised = 0;
    for (let i = 0; i < fresh.length; i += STEP) {
      yield;
      categorised += this.categorise(fresh.slice(i, i + STEP), classify);
    }
    yield;
    return result(transfers, categorised, found.map((f) => ({ state: f.state, op: f.op, categoryId: categoryOf(f.op!) })));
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
        if (o.transfer_id) {
          this.db.prepare("DELETE FROM budget_ops WHERE transfer_id = ? AND id != ? AND mirror = 1").run(o.transfer_id, o.id);
          this.db.prepare("UPDATE budget_ops SET transfer_id = NULL WHERE transfer_id = ?").run(o.transfer_id);
        }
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
  /** "category month" → received less given. */
  private moved() {
    return this.cached("moved", () => {
      const out = new Map<string, number>();
      for (const r of this.db.prepare("SELECT to_id AS c, month, amount_cents AS n FROM budget_envelope_moves UNION ALL SELECT from_id, month, -amount_cents FROM budget_envelope_moves").all() as { c: string; month: string; n: number }[])
        out.set(`${r.c} ${r.month}`, (out.get(`${r.c} ${r.month}`) ?? 0) + r.n);
      return out;
    });
  }
  /** Takes from what one envelope still holds this month to feed another. */
  moveEnvelope(month: string, from: string, to: string, cents: number) {
    if (from === to) throw new BudgetError("Choisis deux enveloppes différentes.");
    if (cents <= 0) throw new BudgetError("Le montant doit être positif.");
    const items = this.envelopesOf(month);
    const [a, b] = [from, to].map((id) => items.find((e) => e.categoryId === id));
    if (!a || !b) throw new BudgetError("Cette enveloppe n'existe pas ce mois-ci.", 404);
    if (cents > a.left) throw new BudgetError(`« ${this.categoryName(from)} » n'a plus que ${euros(Math.max(0, a.left))}.`);
    this.write(() => this.db.prepare("INSERT INTO budget_envelope_moves (id, month, from_id, to_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(randomUUID(), month, from, to, cents, this.now().toISOString()));
  }
  undoMove(id: string) {
    if (!this.write(() => this.db.prepare("DELETE FROM budget_envelope_moves WHERE id = ?").run(id).changes)) throw new BudgetError("Ce mouvement n'existe pas.", 404);
  }
  /** Several amounts in one go: the month planned at once. */
  planMonth(month: string, amounts: { categoryId: string; amount: number | null }[], only = false) {
    this.write(() => amounts.forEach((a) => this.setEnvelope(a.categoryId, { month, amount: a.amount, only })));
  }
  private envelopesOf(month: string) {
    const carries = new Set((this.db.prepare("SELECT category_id AS c FROM budget_envelopes WHERE carry = 1").all() as { c: string }[]).map((r) => r.c));
    return this.categories().flatMap((c) => {
      if (this.amountIn(c.id, month) === null) return [];
      const months: string[] = [];
      for (let m = this.amounts().get(c.id)![0]!.month; m <= month; m = addMonth(m, 1)) months.push(m);
      const carry = carries.has(c.id);
      const now = carryOver(months, (m) => this.amountIn(c.id, m), (m) => this.spent().get(c.id)?.get(m) ?? 0, carry, (m) => this.moved().get(`${c.id} ${m}`) ?? 0).pop()!;
      return [{ categoryId: c.id, amount: now.amount, carried: now.carried, moved: now.moved, spent: now.spent, left: now.left, carry }];
    });
  }
  /** Mean spending of the last full months, six at most. */
  meanSpent(): number {
    const months = this.monthly(addMonth(monthOf(this.today()), -1), 6).filter((m) => m.month >= (this.firstMonth() ?? "9999"));
    return months.length ? Math.round(months.reduce((n, m) => n + m.spent, 0) / months.length) : 0;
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
    return { month, items, outside, income: this.incomeOf(month), goals: this.goals(), moves: this.db.prepare("SELECT id, from_id AS \"from\", to_id AS \"to\", amount_cents AS cents FROM budget_envelope_moves WHERE month = ? ORDER BY created_at DESC, rowid DESC").all(month) as BudgetEnvelopes["moves"] };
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
    const rows = this.db.prepare("SELECT * FROM budget_goals ORDER BY target_date IS NULL, target_date, created_at").all() as { id: string; name: string; target_cents: number; target_date: string | null; account_id: string | null; saved_cents: number; monthly_cents: number | null }[];
    const pots = new Map<string, number>();
    const now = monthOf(this.today());
    return rows.map((g, i) => {
      let saved = g.saved_cents;
      if (g.account_id) {
        // Several goals on one account: the most pressing is served first, the last one gets the rest.
        const pot = pots.get(g.account_id) ?? this.balanceAt(g.account_id, this.today());
        const last = !rows.slice(i + 1).some((x) => x.account_id === g.account_id);
        saved = last ? pot : Math.max(0, Math.min(g.target_cents, pot));
        pots.set(g.account_id, pot - saved);
      }
      const left = g.target_cents - saved;
      const [y, m] = (g.target_date ?? "").split("-").map(Number);
      // This month still counts, and so does the month of the date.
      const months = g.target_date ? Math.max(1, y! * 12 + m! - (Number(now.slice(0, 4)) * 12 + Number(now.slice(5))) + 1) : 0;
      return { id: g.id, name: g.name, target: g.target_cents, date: g.target_date, accountId: g.account_id, saved, perMonth: left > 0 && months ? Math.ceil(left / months) : null, monthly: g.monthly_cents, reach: g.monthly_cents ? reachedIn(left, g.monthly_cents, now) : null };
    });
  }
  saveGoal(id: string | null, b: { name?: string; target?: number; date?: string | null; accountId?: string | null; saved?: number; monthly?: number | null }): BudgetGoal {
    if (b.accountId) this.accountRow(b.accountId);
    const goal = id ?? randomUUID();
    this.write(() => {
      if (!id) this.db.prepare("INSERT INTO budget_goals (id, name, target_cents, created_at) VALUES (?, ?, ?, ?)").run(goal, b.name!.trim(), b.target!, this.now().toISOString());
      updateRow(this.db, "budget_goals", goal, { name: b.name?.trim(), target_cents: b.target, target_date: b.date, account_id: b.accountId, saved_cents: b.saved, monthly_cents: b.monthly });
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
          .all() as (Omit<Payment, "key" | "brand" | "service"> & { raw: string })[]
      ).map(({ raw, ...p }) => {
        const brand = brandOf(raw, p.cents);
        const service = brand && (merchantOf(raw, p.cents)?.service ?? null);
        return { ...p, key: labelKey(raw), group: brand && service ? norm(brand) : null, brand, service, parts: partsOf(raw) };
      }),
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
        let mine: Payment[] = [];
        // Backwards from today's price, so a price that crept up over the years is followed.
        let ref = r.amount_cents;
        for (let i = all.length - 1; i >= 0; i--) {
          const p = all[i]!;
          if (claimed.has(p.id) || p.cents < 0 !== r.amount_cents < 0) continue;
          if (r.manual ? !words.length || !words.every((w) => p.key.split(" ").includes(w)) : p.key !== r.match && p.group !== r.match) continue;
          // Bought from the same shop, but another day of the month or another price: not this one. Sorted out below.
          if (p.group === r.match && !r.manual && !r.any_amount) {
            mine.unshift(p);
            continue;
          }
          if (!r.any_amount && Math.abs(p.cents - ref) > Math.max(200, Math.abs(ref) * 0.25)) continue;
          mine.unshift(p);
          ref = p.cents;
        }
        if (!r.any_amount && !r.manual && mine.some((p) => p.group === r.match)) mine = follow({ period: r.period, anchor: r.anchor, day: r.day }, mine, r.amount_cents);
        for (const p of mine) claimed.add(p.id);
        const past = mine.filter((p) => p.date <= today);
        const cents = past.length && past[past.length - 1]!.date > r.set_on ? expected(past) : r.amount_cents;
        const schedule = { period: r.period, anchor: r.anchor, day: r.day };
        return this.rec({ id: r.id, label: r.label, match: r.match, cents, anyAmount: !!r.any_amount, categoryId: r.category_id, status: r.status, manual: !!r.manual, endedOn: r.ended_on, remind: r.remind_days, trialEnd: r.trial_end, notice: r.notice_days, commitUntil: r.commit_until, usedOn: r.used_on, early: false }, schedule, mine, r.manual ? r.anchor : "", r.settled_until ?? "");
      });
      const none = { endedOn: null, remind: null, trialEnd: null, notice: null, commitUntil: null, usedOn: null, early: false };
      const found = new Set<string>();
      // A purchase paid in several times comes back for a few months: it is no subscription.
      for (const d of detect(all.filter((p) => !p.parts), today)) {
        if (d.categoryId === "cash") continue; // Taking out 60 € four times a year is a habit, not a subscription.
        // Presents each December and the train each July neither: a shop that sells no subscription, once a year.
        const last = d.payments[d.payments.length - 1]!;
        if (d.period === "year" && !last.service && (last.brand || OCCASIONS.has(d.categoryId ?? "")) && !YEARLY.has(d.categoryId ?? "")) continue;
        if (d.payments.filter((p) => claimed.has(p.id)).length * 2 >= d.payments.length) continue;
        d.payments.forEach((p) => found.add(p.id));
        const id = autoId(d.cents, d.key, d.anyAmount);
        out.push(this.rec({ id, label: d.label, match: d.key, cents: d.cents, anyAmount: d.anyAmount, categoryId: d.categoryId, status: "detected", manual: false, ...none }, { period: d.period, anchor: d.anchor, day: d.day }, d.payments, ""));
      }
      // Paid once or twice to someone who only sells subscriptions: no need to wait for the third month.
      const groups = new Map<string, Payment[]>();
      for (const p of all) if (p.cents < 0 && p.date <= today && p.brand && p.service && SUBSCRIPTIONS.has(p.service)) groups.set(p.group ?? p.key, [...(groups.get(p.group ?? p.key) ?? []), p]);
      for (const [key, ps] of groups) {
        const last = ps[ps.length - 1]!;
        const yearly = ps.length === 1 && -last.cents >= 4000 && OPTIONAL.has(last.categoryId ?? "") && last.service !== "gym";
        // A yearly one is told all year long: it is before it renews that it is worth knowing.
        if (ps.length > 2 || ps.some((p) => claimed.has(p.id) || found.has(p.id)) || daysBetween(last.date, today) > (yearly ? 380 : 40)) continue;
        const gap = ps[1] ? daysBetween(ps[0]!.date, last.date) : 30;
        if (gap < 25 || gap > 36) continue;
        const trial = ps.length === 1 && -last.cents <= 100;
        const period: BudgetPeriod = yearly ? "year" : "month";
        out.push(this.rec({ id: autoId(last.cents, key, true), label: last.label, match: key, cents: last.cents, anyAmount: true, categoryId: last.categoryId, status: "detected", manual: false, ...none, trialEnd: trial ? addDays(last.date, 30) : null, early: true }, { period, anchor: last.date, day: Number(last.date.slice(8)) }, ps, ""));
      }
      // A parent who sends the price of the phone each month: same amount, same category, the other way.
      const on = out.filter((r) => r.dto.status === "confirmed" && !r.dto.endedOn);
      const back = on.filter((r) => r.dto.cents > 0);
      for (const r of on.filter((r) => r.dto.cents < 0)) {
        const i = back.findIndex((x) => x.dto.cents === -r.dto.cents && x.dto.period === r.dto.period && x.dto.categoryId === r.dto.categoryId);
        if (i >= 0) (back.splice(i, 1), (r.dto.paidBack = true));
      }
      return out;
    });
  }
  private rec(b: Pick<BudgetRecurring, "id" | "label" | "match" | "cents" | "anyAmount" | "categoryId" | "status" | "manual" | "endedOn" | "remind" | "trialEnd" | "notice" | "commitUntil" | "usedOn" | "early">, schedule: Schedule, payments: Payment[], from: string, settled = ""): Rec {
    const today = this.today();
    const rec: Rec = { schedule, payments, from, until: b.endedOn, settled, dto: null as never };
    // An end that is still ahead: it runs until then.
    const endsOn = b.endedOn && b.endedOn > today ? b.endedOn : null;
    if (endsOn) b = { ...b, endedOn: null };
    const next = this.dueDates(rec, occurrenceEnd(schedule, today))[0] ?? null;
    const past = payments.filter((p) => p.date <= today);
    const rise = priceRise(past);
    const shop = payments[payments.length - 1];
    const brand = shop?.brand ?? merchantNamed(b.label)?.name ?? null;
    const since = past[0]?.date ?? null;
    const trial = b.trialEnd && b.trialEnd >= today ? addDays(b.trialEnd, -1) : null;
    const asked = b.usedOn ?? since;
    rec.dto = {
      ...b,
      endsOn,
      paidBack: false,
      bill: BILLS.has(b.categoryId ?? ""),
      period: schedule.period,
      anchor: schedule.anchor,
      day: schedule.day,
      brand,
      service: (brand && merchantNamed(brand)?.service) || null,
      cancelBy: b.endedOn ? null : (trial ?? (next && b.notice ? addDays(next, -b.notice) : null)),
      unused: b.status === "confirmed" && b.cents < 0 && !b.endedOn && OPTIONAL.has(b.categoryId ?? "") && !!asked && daysBetween(asked, today) > 180,
      paid: -past.reduce((n, p) => n + p.cents, 0),
      since,
      nextDate: next,
      late: next !== null && next < today,
      lastDate: past[past.length - 1]?.date ?? null,
      yearCents: b.cents * perYear(schedule.period),
      history: past.slice(-12).map((p) => ({ date: p.date, cents: p.cents })),
      rise: rise && !b.endedOn && daysBetween(rise.date, today) <= 90 ? { from: rise.from, to: rise.to, date: rise.date } : null,
      // A payment under way when it was cancelled is no surprise: three days of grace.
      chargedAfter: b.endedOn ? (past.filter((p) => p.date > addDays(b.endedOn!, 3)).pop()?.date ?? null) : null,
    };
    return rec;
  }
  /** Expected and not paid yet, from the few days a payment may be late to `to`. */
  private dueDates(r: Rec, to: string): string[] {
    const start = addDays(this.today(), -slack(r.schedule.period));
    return settle(r.schedule, r.payments, r.from > start ? r.from : start, to)
      .filter((o) => !o.paid && o.date > r.settled && (!r.until || o.date < r.until))
      .map((o) => o.date);
  }
  recurring(): BudgetRecurring[] {
    return this.recs()
      .map((r) => r.dto)
      .sort((a, b) => ((a.nextDate ?? "9999") < (b.nextDate ?? "9999") ? -1 : 1));
  }
  /** The operations that belong to a running or past subscription. `chosen`: bills left out. */
  recurringPayments(chosen = false): string[] {
    return this.recs()
      .filter((r) => r.dto.status !== "ignored" && r.dto.cents < 0 && !(chosen && BILLS.has(r.dto.categoryId ?? "")))
      .flatMap((r) => r.payments.map((p) => p.id));
  }
  /** The list, and what it amounts to. */
  subscriptions(): BudgetSubscriptions {
    const items = this.recurring();
    const on = items.filter((r) => r.status === "confirmed" && r.cents < 0 && !r.endedOn);
    const sum = (l: BudgetRecurring[]) => -l.reduce((n, r) => n + (r.paidBack ? 0 : r.yearCents), 0);
    const bill = (r: BudgetRecurring) => r.bill;
    const same = new Map<string, BudgetRecurring[]>();
    for (const r of on) {
      // The same shop twice, or two shops for the same thing. A store sells many things.
      const k = r.service && TWINS.has(r.service) ? r.service : r.brand && r.service !== "store" && !bill(r) ? r.brand : null;
      if (k) same.set(k, [...(same.get(k) ?? []), r]);
    }
    const month = monthOf(this.today());
    const paid = new Map<string, number>();
    const free = new Set(on.concat(items.filter((r) => r.status === "confirmed" && r.endedOn)).filter((r) => !bill(r) && !r.paidBack).map((r) => r.id));
    const cents = new Map(this.payments().map((p) => [p.id, p.cents]));
    for (const r of this.recs()) if (free.has(r.dto.id)) for (const p of r.payments) paid.set(monthOf(p.date), (paid.get(monthOf(p.date)) ?? 0) - (cents.get(p.id) ?? 0));
    return {
      items,
      year: sum(on.filter((r) => !bill(r))),
      bills: sum(on.filter(bill)),
      hourly: this.hourly(),
      twins: [...same].filter(([, l]) => l.length > 1).map(([service, l]) => ({ service, ids: l.map((r) => r.id), yearCents: Math.min(...l.map((r) => -r.yearCents)) })),
      months: Array.from({ length: 12 }, (_, i) => addMonth(month, i - 11)).map((m) => ({ month: m, cents: Math.max(0, paid.get(m) ?? 0) })),
    };
  }
  /** Net pay for one hour. */
  hourly(): number | null {
    const pay = this.salary()?.dto.cents;
    return pay ? Math.round(pay / ((this.savedSettings().weekHours * 52) / 12)) : null;
  }
  private salary(): Rec | null {
    return (
      this.recs()
        .filter((r) => r.dto.cents > 0 && r.dto.period === "month" && r.dto.status !== "ignored" && !r.until)
        .sort((a, b) => b.dto.cents - a.dto.cents)[0] ?? null
    );
  }
  /** Regular payments and income of a month, paid or still to come. */
  calendar(month: string): BudgetCalendarItem[] {
    const [from, to] = [`${month}-01`, dayOf(month, 31)];
    const amounts = new Map(this.payments().map((p) => [p.id, p.cents]));
    return this.recs()
      .filter((r) => r.dto.status === "confirmed")
      .flatMap((r) =>
        settle(r.schedule, r.payments, from, to)
          // Before the first payment known, or after the end: it did not exist.
          .filter((o) => o.paid || ((!r.until || o.date < r.until) && o.date >= (r.from || r.payments[0]?.date || "")))
          .map((o) => ({ id: r.dto.id, label: r.dto.label, date: o.paid?.date ?? o.date, cents: o.paid ? amounts.get(o.paid.id)! : r.dto.cents, paid: !!o.paid || o.date <= r.settled })),
      )
      .filter((i) => monthOf(i.date) === month)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.cents - b.cents));
  }
  /** Keeps a detected one (confirmed or ignored), or adds one by hand. */
  saveRecurring(
    id: string | null,
    b: { label?: string; cents?: number; period?: BudgetPeriod; date?: string; categoryId?: string | null; status?: "confirmed" | "ignored"; endedOn?: string | null; remind?: number | null; trialEnd?: string | null; notice?: number | null; commitUntil?: string | null; used?: boolean; settled?: string | null },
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
          ended_on: b.endedOn,
          remind_days: b.remind,
          trial_end: b.trialEnd,
          notice_days: b.notice,
          commit_until: b.commitUntil,
          used_on: b.used ? today : undefined,
          settled_until: b.settled,
        });
        return;
      }
      const d = known?.dto;
      kept = randomUUID();
      const anchor = b.date ?? d!.anchor;
      const label = (b.label ?? d!.label).trim();
      this.db
        .prepare("INSERT INTO budget_recurring (id, label, match, amount_cents, any_amount, set_on, period, anchor, day, category_id, status, manual, created_at, ended_on, remind_days, trial_end, notice_days, commit_until, used_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(kept, label, d?.match ?? labelKey(label), b.cents ?? d!.cents, Number(d?.anyAmount ?? false), b.cents !== undefined || !d?.lastDate ? today : d.lastDate, b.period ?? d!.period, anchor, b.date ? Number(b.date.slice(8)) : d!.day, b.categoryId === undefined ? (d?.categoryId ?? null) : b.categoryId, b.status ?? "confirmed", Number(!d), this.now().toISOString(), b.endedOn ?? null, b.remind ?? null, b.trialEnd === undefined ? (d?.trialEnd ?? null) : b.trialEnd, b.notice ?? null, b.commitUntil ?? null, today);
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
  /** What the days ahead are made of, `days` of them. */
  private ahead(days: number) {
    const today = this.today();
    const horizon = addDays(today, days);
    const current = this.accounts().filter((a) => !a.archived && a.kind === "current");
    const planned = current.length
      ? (this.db
          .prepare(`SELECT date, amount_cents AS cents, label FROM budget_ops WHERE deleted_at IS NULL AND date > ? AND date <= ? AND account_id IN (${marks(current.length)}) ORDER BY date`)
          .all(today, horizon, ...current.map((a) => a.id)) as { date: string; cents: number; label: string }[])
      : [];
    // What is left of the purchases paid in several times; the bank is late more often than they are.
    for (const p of installments(this.payments(), today)) if (p.date <= horizon) planned.push({ date: p.date > today ? p.date : addDays(today, 1), cents: p.cents, label: p.label });
    planned.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const salary = this.salary();
    const dues = (r: Rec): Due[] => this.dueDates(r, horizon).map((date) => ({ id: r.dto.id, label: r.dto.label, date, cents: r.dto.cents, categoryId: r.dto.categoryId }));
    const confirmed = this.recs().filter((r) => r.dto.status === "confirmed");
    const due = [...new Set([...confirmed, ...(salary ? [salary] : [])])].flatMap(dues).sort((a, b) => (a.date < b.date ? -1 : 1));
    return {
      today,
      horizon,
      balance: current.reduce((n, a) => n + a.balance, 0),
      planned,
      due,
      salary,
      left: this.envelopesOf(monthOf(today)).map((e) => ({ categoryId: e.categoryId, cents: e.left })),
      later: (m: string) => this.envelopesOf(m).map((e) => ({ categoryId: e.categoryId, amount: e.amount + e.moved, spent: e.spent })),
      usual90: this.usual90(confirmed),
      noise: this.noise(confirmed),
    };
  }
  /** Spent today on what neither an envelope nor a subscription covers. */
  private spentToday(): number {
    const today = this.today();
    const skip = new Set(this.recs().filter((r) => r.dto.status === "confirmed").flatMap((r) => r.payments.map((p) => p.id)));
    const env = new Set(this.envelopesOf(monthOf(today)).map((e) => e.categoryId));
    const rows = this.db
      .prepare("SELECT l.op_id AS id, l.category_id AS c, l.amount_cents AS n FROM budget_lines l JOIN budget_accounts a ON a.id = l.account_id WHERE a.kind = 'current' AND l.neutral = 0 AND l.flow = 'expense' AND l.date = ?")
      .all(today) as { id: string; c: string | null; n: number }[];
    return Math.max(0, -rows.filter((r) => !skip.has(r.id) && !(r.c && env.has(r.c))).reduce((n, r) => n + r.n, 0));
  }
  overview(): BudgetOverview | null {
    return this.cached("overview", () => {
      const accounts = this.accounts().filter((a) => !a.archived);
      if (!accounts.length) return null;
      const a = this.ahead(62);
      const { today, balance, salary } = a;
      const month = monthOf(today);
      const payday = this.payday();
      const detail = remaining({ ...a, payday });
      const daysLeft = Math.max(0, daysBetween(today, payday));
      const spentIds = [null, ...this.categories().filter((c) => c.kind === "expense").map((c) => c.id)];
      const summary: BudgetSummary = {
        remaining: detail.remaining,
        balance,
        nextPayday: payday,
        daysLeft,
        perDay: Math.max(0, Math.floor(detail.remaining / Math.max(1, daysLeft))),
        today: leftToday(detail.remaining, daysLeft, this.spentToday()),
        attention: [],
      };
      const pay = salary && this.dueDates(salary, addDays(a.horizon, 40))[0];
      const o: BudgetOverview = {
        summary,
        detail,
        forecast: forecast({ ...a, days: 60 }),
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
  /** This month and the eleven next ones, each with what is expected in it and what should be left at its end. */
  monthsAhead(): BudgetMonthAhead[] {
    return this.cached("monthsAhead", () => {
      const now = monthOf(this.today());
      const days = daysBetween(this.today(), dayOf(addMonth(now, 11), 31));
      const a = this.ahead(Math.max(days, 62));
      const line = forecast({ ...a, days });
      let start = a.balance;
      const usual = this.habits();
      return Array.from({ length: 12 }, (_, i) => {
        const month = addMonth(now, i);
        const mine = line.filter((d) => monthOf(d.date) === month);
        // A late one is expected any day now: it belongs to this month.
        const within = (d: string) => monthOf(d) === month || (!i && d < a.today);
        const due = a.due.filter((d) => within(d.date));
        const planned = a.planned.filter((d) => within(d.date));
        const all = [...due, ...planned];
        const income = all.reduce((n, d) => n + Math.max(0, d.cents), 0);
        const regular = all.reduce((n, d) => n + Math.max(0, -d.cents), 0);
        // On the last day, what is due today only shows on the line tomorrow.
        const end = mine.length > 1 || i ? mine[mine.length - 1]!.likely : start + income - regular;
        const low = mine.reduce((x, d) => (d.likely < x.likely ? d : x));
        const everyday = start + income - regular - end;
        const out: BudgetMonthAhead = {
          month,
          income,
          regular,
          everyday,
          habits: usual.map((u) => ({ categoryId: u.categoryId, cents: Math.round(u.share * everyday), envelope: u.envelope })).filter((u) => u.cents >= 100),
          end,
          low: low.likely <= end ? { date: low.date, cents: low.likely } : { date: dayOf(month, 31), cents: end },
          items: [
            ...(i ? [] : this.calendar(month).filter((x) => x.paid)),
            ...due.map((d) => ({ id: d.id ?? "", label: d.label, date: d.date, cents: d.cents, paid: false })),
            ...planned.map((d) => ({ id: "", label: d.label, date: d.date, cents: d.cents, paid: false })),
          ].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.cents - y.cents)),
        };
        start = end;
        return out;
      });
    });
  }
  /** The months ahead as they are, and with the changes one is thinking about. Nothing is kept. */
  simulate(months: number, changes: BudgetWhatIf[]): BudgetSimulation {
    const today = this.today();
    const end = dayOf(addMonth(monthOf(today), months - 1), 31);
    const a = this.ahead(Math.max(daysBetween(today, end), 62));
    const payday = this.payday();
    const scenario = (due: Due[]): BudgetScenario => {
      const days = forecast({ ...a, due, days: daysBetween(today, end) });
      const low = days.reduce((x, d) => (d.likely < x.likely ? d : x));
      const left = remaining({ ...a, due, payday }).remaining;
      return {
        days,
        months: days.filter((d) => d.date === dayOf(monthOf(d.date), 31)).map((d) => ({ month: monthOf(d.date), cents: d.likely })),
        low: { date: low.date, cents: low.likely },
        remaining: left,
        perDay: Math.max(0, Math.floor(left / Math.max(1, daysBetween(today, payday)))),
      };
    };
    return { nextPayday: payday, salary: a.salary?.dto.cents ?? null, base: scenario(a.due), changed: changes.length ? scenario(withChanges(a.due, changes, a.salary?.dto.id ?? null, a.horizon)) : null };
  }
  /** The spending of the last 90 days that no subscription explains, without the exceptional purchases: a phone or a sofa does not come back every month. */
  private everyday(confirmed: Rec[]) {
    const today = this.today();
    const first = (this.db.prepare("SELECT MIN(date) AS d FROM budget_ops WHERE deleted_at IS NULL").get() as { d: string | null }).d;
    const days = first ? Math.min(90, daysBetween(first, today)) : 0;
    const all = this.payments();
    // Neither a subscription, nor a purchase paid in several times: those have their own dates.
    const skip = new Set([...confirmed.flatMap((r) => r.payments.map((p) => p.id)), ...all.filter((p) => p.parts).map((p) => p.id)]);
    const out = new Set(this.savedSettings().leftOut);
    const rows = (
      this.db
        .prepare("SELECT l.op_id AS id, l.date, l.category_id AS category, -l.amount_cents AS cents FROM budget_lines l JOIN budget_accounts a ON a.id = l.account_id WHERE a.kind = 'current' AND l.neutral = 0 AND l.flow = 'expense' AND l.date > ? AND l.date <= ?")
        .all(addDays(today, -Math.max(days, 1)), today) as { id: string; date: string; category: string | null; cents: number }[]
    ).filter((r) => !skip.has(r.id) && !out.has(r.category ?? ""));
    const weeks = Array<number>(Math.floor(days / 7)).fill(0);
    if (weeks.length < 4) return { days, rows };
    for (const r of rows) {
      const k = Math.floor(daysBetween(r.date, today) / 7);
      if (k < weeks.length) weeks[k]! += r.cents;
    }
    const usual = weeks.sort((a, b) => a - b)[Math.floor(weeks.length / 2)]!;
    const back = new Set(this.recs().flatMap((r) => r.payments.map((p) => p.id)));
    // Enrolment, the fee of a loan: a bill paid once does not come back next month. Fuel and tickets are no such bills.
    const times = new Map<string, number>();
    const who = new Map(all.map((p) => [p.id, `${p.key} ${p.categoryId}`]));
    for (const k of who.values()) times.set(k, (times.get(k) ?? 0) + 1);
    const once = (r: { id: string; category: string | null }) => FEES.has(r.category ?? "") && times.get(who.get(r.id) ?? "") === 1;
    // One purchase dearer than a whole usual week. Never a bill, nor what comes back by itself.
    return { days, rows: rows.filter((r) => back.has(r.id) || (!once(r) && (r.cents <= Math.max(10_000, usual) || BILLS.has(r.category ?? "")))) };
  }
  /** What everyday spending is made of, in shares: the envelopes at their amount, the rest at its usual pace. */
  private habits(): { categoryId: string | null; share: number; envelope: boolean }[] {
    const { days, rows } = this.everyday(this.recs().filter((r) => r.dto.status === "confirmed"));
    const by = new Map<string | null, number>(this.envelopesOf(monthOf(this.today())).map((e) => [e.categoryId, e.amount]));
    const env = new Set(by.keys());
    if (days >= 14) for (const r of rows) if (!env.has(r.category)) by.set(r.category, (by.get(r.category) ?? 0) + (r.cents * 30) / days);
    const list = [...by].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    const total = list.reduce((n, [, c]) => n + c, 0);
    return list.map(([categoryId, n]) => ({ categoryId, share: n / total, envelope: env.has(categoryId) }));
  }
  /** That spending outside envelopes, brought to 90 days. */
  private usual90(confirmed: Rec[]): number {
    const { days, rows } = this.everyday(confirmed);
    if (days < 14) return 0;
    const env = new Set(this.envelopesOf(monthOf(this.today())).map((e) => e.categoryId));
    const total = rows.filter((r) => !(r.category && env.has(r.category))).reduce((n, r) => n + r.cents, 0);
    return Math.max(0, Math.round((total * 90) / days));
  }
  /** How much a day's spending varies, subscriptions apart: the width of the forecast. */
  private noise(confirmed: Rec[]): number {
    const { days, rows } = this.everyday(confirmed);
    if (days < 14) return 0;
    const by = new Map<string, number>();
    for (const r of rows) by.set(r.date, (by.get(r.date) ?? 0) + r.cents);
    const xs = [...by.values(), ...Array<number>(Math.max(0, days - by.size)).fill(0)];
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return Math.sqrt(xs.reduce((n, x) => n + (x - mean) ** 2, 0) / xs.length);
  }
  /** Yearly and quarterly payments (and those the user asked about) close enough to be told. */
  private renewals() {
    const days = this.savedSettings().renewalDays;
    const today = this.today();
    return this.recurring().flatMap((r) => {
      if (r.status !== "confirmed" || r.cents > 0 || r.endedOn || !r.nextDate || r.nextDate < today) return [];
      const notice = r.remind ?? (r.period === "year" || r.period === "quarter" ? days : null);
      const left = daysBetween(today, r.nextDate);
      if (!notice || left > notice) return [];
      return [{ ...r, left, title: `${r.label} se renouvelle ${left === 0 ? "aujourd'hui" : left === 1 ? "demain" : `dans ${left} jours`} : ${euros(-r.cents)}.` }];
    });
  }
  /** The last days to cancel, or before a trial starts to cost. */
  private deadlines() {
    const today = this.today();
    return this.recurring().flatMap((r) => {
      if (r.status !== "confirmed" || r.cents > 0 || !r.cancelBy || r.cancelBy < today) return [];
      const left = daysBetween(today, r.cancelBy);
      const trial = !!r.trialEnd && r.trialEnd >= today;
      if (left > (trial ? 3 : 14)) return [];
      const day = left === 0 ? "aujourd'hui" : left === 1 ? "demain" : `dans ${left} jours`;
      return [{ ...r, left, trial, title: trial ? `L'essai de ${r.label} devient payant ${day === "aujourd'hui" ? "demain" : `dans ${left + 1} jours`}.` : `Dernier jour ${day} pour résilier ${r.label} avant l'échéance.` }];
    });
  }
  /** Much more than usual in its category, in the last week. */
  private unusual() {
    return this.cached("unusual", () => {
      const today = this.today();
      const skip = new Set(this.recs().filter((r) => r.dto.status !== "ignored").flatMap((r) => r.payments.map((p) => p.id)));
      const rows = this.db
        .prepare("SELECT o.id, o.date, l.category_id AS categoryId, l.amount_cents AS cents, o.label FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id WHERE l.neutral = 0 AND l.flow = 'expense' AND l.amount_cents < 0 AND o.date > ? AND o.date <= ?")
        .all(addDays(today, -187), today) as Parameters<typeof unusual>[0];
      return unusual(rows.filter((r) => !skip.has(r.id)), addDays(today, -7));
    });
  }
  private loans() {
    return this.db.prepare("SELECT s.id, s.label, s.due_date AS due, s.payer, p.person FROM budget_shared s JOIN budget_shared_parts p ON p.shared_id = s.id WHERE s.kind = 'loan' AND s.due_date IS NOT NULL AND s.due_date <= ?").all(this.today()) as { id: string; label: string; due: string; payer: string; person: string }[];
  }
  /** Loans past their date whose person still owes something (or is still owed). */
  private lateLoans() {
    const owed = sharedBalances(this.db);
    const names = new Map((this.db.prepare("SELECT id, name FROM budget_people").all() as { id: string; name: string }[]).map((p) => [p.id, p.name]));
    return this.loans().flatMap((l) => {
      const mine = l.payer === "me";
      const who = mine ? l.person : l.payer;
      const n = owed.get(who) ?? 0;
      if (mine ? n <= 0 : n >= 0) return [];
      return [{ id: l.id, title: mine ? `${names.get(who)} devait te rembourser « ${l.label} ». Reste ${euros(n)}.` : `Tu devais rembourser « ${l.label} » à ${names.get(who)}. Reste ${euros(-n)}.` }];
    });
  }
  /** Days since anything came in, by file, by bank or by hand. */
  private age(): number {
    const r = this.db
      .prepare("SELECT MAX(at) AS at FROM (SELECT MAX(at) AS at FROM budget_imports UNION ALL SELECT MAX(created_at) FROM budget_ops WHERE origin = 'manual' AND deleted_at IS NULL UNION ALL SELECT MAX(last_sync_at) FROM budget_bank_sessions)")
      .get() as { at: string | null };
    return r.at ? daysBetween(localDate(new Date(r.at)), this.today()) : 0;
  }
  /** What the savings accounts have to say (budget-savings.ts). */
  savingsNews: (() => { kind: "savings" | "rates"; title: string }[]) | null = null;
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
    for (const b of this.bankWarnings()) add(b.expired ? "bank_error" : "bank_expiring", "warn", b.title, "/budget/bank");
    for (const e of this.envelopesOf(monthOf(today))) if (e.left < 0) add("envelope", "warn", `L'enveloppe « ${this.categoryName(e.categoryId)} » est dépassée de ${euros(-e.left)}.`, "/budget/envelopes");
    for (const e of this.nearlyEmpty()) add("envelope_low", "info", e.title, "/budget/envelopes");
    for (const u of this.unusual()) add("unusual", "warn", this.unusualTitle(u), `/budget/operations?category=${u.categoryId ?? "none"}&from=${u.date}&to=${u.date}`);
    for (const l of this.lateLoans()) add("loan", "warn", l.title, "/budget/shared");
    const recs = this.recurring();
    for (const r of recs) {
      if (r.status !== "confirmed") continue;
      if (r.chargedAfter && daysBetween(r.chargedAfter, today) <= 60) add("charged", "warn", `${r.label} est arrêté, mais a encore prélevé le ${day(r.chargedAfter)}.`, "/budget/recurring");
      if (r.rise) add("rise", "warn", `${r.label} est passé de ${euros(r.rise.from)} à ${euros(r.rise.to)}.`, "/budget/recurring");
      if (r.late && r.cents < 0) add("late", "info", `${r.label} était attendu le ${day(r.nextDate!)}.`, "/budget/recurring");
    }
    for (const r of this.renewals()) add("renewal", "info", r.title, "/budget/recurring");
    for (const r of this.deadlines()) add(r.trial ? "trial" : "cancel", "warn", r.title, "/budget/recurring");
    for (const m of this.savingsNews?.() ?? []) add(m.kind, "info", m.title, "/budget/savings");
    for (const a of accounts)
      if (a.bankBalance && a.bankBalance.cents !== a.bankBalance.computed)
        add("mismatch", "warn", `${a.name} : ${euros(Math.abs(a.bankBalance.cents - a.bankBalance.computed))} d'écart avec la banque au ${day(a.bankBalance.date)}.`, "/budget/accounts");
    const l = this.learning();
    if (l.uncategorised) add("uncategorised", "info", `${l.uncategorised} opération${s(l.uncategorised)} sans catégorie.`, "/budget/sort");
    if (l.toConfirm) add("guesses", "info", `${l.toConfirm} catégorie${s(l.toConfirm)} à confirmer.`, "/budget/sort");
    const found = recs.filter((r) => r.status === "detected" && r.cents < 0).length;
    if (found) add("suggested", "info", `${found} abonnement${s(found)} repéré${s(found)} à confirmer.`, "/budget/recurring");
    const twice = this.duplicates().length;
    if (twice) add("duplicates", "info", twice > 1 ? `${twice} opérations semblent en double.` : "Une opération semble en double.", "/budget/operations?review=duplicates");
    const age = this.age();
    const { staleDays } = this.savedSettings();
    if (staleDays && age >= staleDays) add("stale", "info", `Rien de nouveau depuis ${age} jours : les chiffres datent.`, "/budget/accounts");
    return out;
  }
  summary(): BudgetSummary | null {
    return this.overview()?.summary ?? null;
  }

  // ── Alerts ──
  private nearlyEmpty() {
    const warn = this.savedSettings().envelopeWarn;
    const month = monthOf(this.today());
    if (warn === null) return [];
    // On the last two days an envelope is meant to be nearly empty.
    if (Number(this.today().slice(8)) > daysInMonth(month) - 2) return [];
    return this.envelopesOf(month).flatMap((e) => {
      const total = e.amount + e.carried + e.moved;
      const share = total > 0 ? Math.floor((e.spent * 100) / total) : 0;
      // Spent in one payment, as planned (a rent): nothing to say.
      if (e.left <= 0 || share < warn) return [];
      return [{ ...e, share, title: `L'enveloppe « ${this.categoryName(e.categoryId)} » est presque vide : reste ${euros(e.left)}.` }];
    });
  }
  private unusualTitle = (u: { label: string; cents: number; usual: number }) => `Dépense inhabituelle : ${euros(-u.cents)} chez ${u.label}, contre ${euros(u.usual)} d'ordinaire.`;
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
    const set = this.savedSettings();
    const say = (key: string, type: string, title: string, data: Record<string, unknown>, level: "warn" | "info" = "warn") => this.once(key) && this.bus!.publish({ type: `budget.${type}`, level, title, data });
    if (set.alertEnvelope) {
      for (const e of this.envelopesOf(month)) {
        const name = this.categoryName(e.categoryId);
        if (e.left < 0) say(`envelope:${e.categoryId}:${month}`, "envelope_exceeded", `L'enveloppe « ${name} » est dépassée de ${euros(-e.left)}.`, { category: name, month, amount: e.amount, spent: e.spent, left: e.left });
      }
      for (const e of this.nearlyEmpty()) say(`envelope-low:${e.categoryId}:${month}`, "envelope_low", e.title, { category: this.categoryName(e.categoryId), month, left: e.left, percent: e.share }, "info");
    }
    const low = this.lowAccount();
    if (low) say(`low:${today}`, "low_balance", `${low.name} est à ${euros(low.balance)}.`, { account: low.name, balance: low.balance, threshold: set.lowBalance });
    for (const b of this.bankWarnings()) say(`bank:${b.id}:${b.expired ? "expired" : "soon"}`, "bank_expiring", b.title, { bank: b.bank, daysLeft: Math.max(0, b.left) });
    for (const r of this.recurring()) {
      if (r.status !== "confirmed") continue;
      if (set.alertRise && r.rise) say(`rise:${r.id}:${r.rise.date}`, "price_rise", `${r.label} est passé de ${euros(r.rise.from)} à ${euros(r.rise.to)}.`, { label: r.label, ...r.rise });
      if (r.chargedAfter && daysBetween(r.chargedAfter, today) <= 60) say(`charged:${r.id}:${r.chargedAfter}`, "charged_after_end", `${r.label} est arrêté, mais a encore prélevé.`, { label: r.label, date: r.chargedAfter });
    }
    for (const r of this.deadlines()) say(`cancel:${r.id}:${r.cancelBy}`, "cancel_soon", r.title, { label: r.label, date: r.cancelBy, daysLeft: r.left });
    for (const r of this.renewals()) say(`renewal:${r.id}:${r.nextDate}`, "renewal", r.title, { label: r.label, date: r.nextDate, cents: -r.cents, daysLeft: r.left }, "info");
    if (set.alertUnusual) for (const u of this.unusual()) say(`unusual:${u.id}`, "unusual_spending", this.unusualTitle(u), { label: u.label, cents: -u.cents, usual: u.usual, date: u.date });
    for (const l of this.lateLoans()) say(`loan:${l.id}`, "loan_due", l.title, {});
    const age = this.age();
    // Again every week as long as nothing comes.
    if (set.staleDays && age >= set.staleDays && this.accounts().some((a) => a.operations)) say(`stale:${addDays(today, -age)}:${Math.floor((age - set.staleDays) / 7)}`, "stale", `Budget : rien de nouveau depuis ${age} jours. Pense à importer un relevé.`, { days: age }, "info");
  }
  /** Operations typed by hand and deleted a month ago are gone for good; imported ones stay known. */
  purge() {
    this.db.prepare("DELETE FROM budget_ops WHERE deleted_at < ? AND id NOT IN (SELECT op_id FROM budget_op_keys)").run(new Date(this.now().getTime() - 30 * 86_400_000).toISOString());
    this.db.prepare("DELETE FROM budget_alerts WHERE at < ?").run(new Date(this.now().getTime() - 400 * 86_400_000).toISOString());
  }

  // ── Export ──
  exportRows(f: OpFilter = {}) {
    const { sql, args } = this.where(f);
    return this.db
      .prepare(
        `SELECT o.id, o.date, a.name AS account, o.label, o.raw_label AS rawLabel, l.amount_cents AS cents, c.grp AS "group", c.name AS category, o.cat_source AS source, o.note, o.transfer_id IS NOT NULL AS transfer, o.kind = 'adjust' AS adjustment,
                (SELECT group_concat(tag, ', ') FROM budget_op_tags t WHERE t.op_id = o.id) AS tags
           FROM budget_lines l JOIN budget_ops o ON o.id = l.op_id JOIN budget_accounts a ON a.id = o.account_id LEFT JOIN budget_categories c ON c.id = l.category_id
          WHERE ${sql} ORDER BY o.date, o.rowid, l.pos`,
      )
      .all(...args) as { id: string; date: string; account: string; label: string; rawLabel: string; cents: number; group: string | null; category: string | null; source: string | null; note: string; transfer: number; adjustment: number; tags: string | null }[];
  }
  /** One line per part of a split operation, so amounts add up to the balances. */
  exportCsv(f: OpFilter = {}): string {
    // A cell starting like a formula would run in a spreadsheet: the quote keeps it text.
    const cell = (s: string) => `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    const head = "Date;Compte;Libellé;Libellé de la banque;Montant;Groupe;Catégorie;Note;Virement interne;Ajustement;Étiquettes;Identifiant";
    const lines = this.exportRows(f).map((r) =>
      [r.date.split("-").reverse().join("/"), cell(r.account), cell(r.label), cell(r.rawLabel), centsText(r.cents), cell(r.group ?? ""), cell(r.category ?? ""), cell(r.note), r.transfer ? "oui" : "", r.adjustment ? "oui" : "", cell(r.tags ?? ""), r.id].join(";"),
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
      envelopeMoves: this.db.prepare("SELECT month, from_id AS \"from\", to_id AS \"to\", amount_cents AS cents FROM budget_envelope_moves ORDER BY month").all(),
      goals: this.goals(),
      people: this.db.prepare("SELECT id, name FROM budget_people").all(),
      shared: this.db.prepare("SELECT s.id, s.kind, s.date, s.label, s.total_cents AS total, s.payer, s.due_date AS dueDate, s.op_id AS operationId, (SELECT json_group_object(person, cents) FROM budget_shared_parts p WHERE p.shared_id = s.id) AS parts FROM budget_shared s ORDER BY s.date").all(),
      recurring: this.recurring().filter((r) => r.status !== "detected"),
      settings: this.savedSettings(),
    };
  }
}

const autoId = (cents: number, key: string, any: boolean) => `auto:${sha(`${cents < 0 ? "-" : "+"}${key}|${any ? "" : Math.round(Math.log(Math.abs(cents)) / Math.log(1.2))}`).slice(0, 16)}`;
export const RECEIPT_BYTES = 4_000_000;
/** What the bytes say, never the name: only these are ever shown in the page. */
export function receiptType(b: Buffer): string | null {
  if (b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/** Far enough to hold the next two dates. */
function occurrenceEnd(s: Schedule, today: string): string {
  const far = addDays(today, s.period === "year" ? 760 : s.period === "quarter" ? 200 : 75);
  const first = occurrence(s, 0);
  return first > far ? first : far;
}
