/** Money: every amount is an integer number of cents, every date a local day (YYYY-MM-DD), every month YYYY-MM. */

export type BudgetAccountKind = "current" | "savings" | "cash" | "credit";
export interface BudgetAccount {
  id: string;
  name: string;
  kind: BudgetAccountKind;
  openingCents: number;
  openingDate: string;
  archived: boolean;
  balance: number;
  operations: number;
  lastDate: string | null;
  /** What the bank last said (file or sync), to compare with the computed balance on that day. */
  bankBalance: { cents: number; date: string; computed: number } | null;
}

export type BudgetFlow = "expense" | "income" | "transfer";
export interface BudgetCategory {
  id: string;
  group: string;
  name: string;
  kind: BudgetFlow;
}
export interface BudgetSplit {
  categoryId: string | null;
  cents: number;
  note: string;
}
export type BudgetCategorySource = "user" | "rule" | "guess";
export interface BudgetOperation {
  id: string;
  accountId: string;
  date: string;
  cents: number;
  label: string;
  rawLabel: string;
  note: string;
  categoryId: string | null;
  source: BudgetCategorySource | null;
  confidence: number | null;
  /** A category proposed but not sure enough to be filled in. */
  proposal: { categoryId: string; confidence: number } | null;
  adjustment: boolean;
  manual: boolean;
  /** The other half when it is a transfer between own accounts. */
  transfer: { operationId: string; accountId: string } | null;
  splits: BudgetSplit[];
  tags: string[];
  /** How many receipts are attached. */
  receipts: number;
  /** The shared expense or repayment it belongs to. */
  sharedId: string | null;
}
export interface BudgetReceipt {
  id: string;
  name: string;
  mime: string;
  size: number;
}
export interface BudgetTag {
  tag: string;
  count: number;
}
/** Operations of one shop still to sort, handled in one go. */
export interface BudgetMerchant {
  key: string;
  label: string;
  count: number;
  total: number;
  lastDate: string;
  /** What Nocturne would choose. */
  proposal: string | null;
}
export interface BudgetDuplicate {
  /** again: brought twice, by two files or by hand. twice: the bank itself shows it twice the same day. */
  kind: "again" | "twice";
  a: BudgetOperation;
  b: BudgetOperation;
}
export interface BudgetOperationPage {
  items: BudgetOperation[];
  total: number;
  page: number;
  pages: number;
  /** Of everything the filters match, transfers between own accounts left out. */
  inCents: number;
  outCents: number;
}
export interface BudgetRule {
  id: string;
  contains: string;
  categoryId: string;
}
export interface BudgetLearning {
  examples: number;
  categories: number;
  /** Share of the user's own labels found again when hidden from it, null under 20 examples. */
  accuracy: number | null;
  /** Operations with a guessed category still to confirm. */
  toConfirm: number;
  uncategorised: number;
  threshold: number;
}

// ── Import ──
export type BudgetFileKind = "csv" | "ofx" | "qif";
/** Column numbers from 0; the first line of data is headerRow + 1. */
export interface BudgetMapping {
  headerRow: number;
  date: number;
  labels: number[];
  /** One signed column, or debit and credit apart. */
  amount: number | null;
  debit: number | null;
  credit: number | null;
}
export interface BudgetPreviewRow {
  date: string;
  cents: number;
  label: string;
  rawLabel: string;
  /** new, known (already imported), manual (matches an operation typed by hand). */
  state: "new" | "known" | "manual";
  categoryId: string | null;
}
export interface BudgetPreview {
  kind: BudgetFileKind;
  /** CSV only. */
  columns: string[];
  sample: string[][];
  mapping: BudgetMapping | null;
  /** OFX files may hold several accounts. */
  statements: string[];
  statement: number;
  counts: { new: number; known: number; manual: number };
  from: string | null;
  to: string | null;
  rows: BudgetPreviewRow[];
  /** Lines that could not be read, with their number in the file. */
  skipped: { line: number; text: string }[];
  balance: { cents: number; date: string } | null;
  /** No import yet in this account: the opening balance can still be set from the current one. */
  first: boolean;
}
export interface BudgetImport {
  id: string;
  accountId: string;
  at: string;
  source: BudgetFileKind | "bank";
  filename: string;
  added: number;
  known: number;
}
export interface BudgetImportResult {
  import: BudgetImport;
  transfers: number;
  categorised: number;
}

// ── Envelopes ──
export interface BudgetEnvelope {
  categoryId: string;
  amount: number;
  /** Left over (or overspent) from the months before, 0 without carry-over. */
  carried: number;
  /** Received from other envelopes this month, or given to them. */
  moved: number;
  spent: number;
  left: number;
  carry: boolean;
}
export interface BudgetGoal {
  id: string;
  name: string;
  target: number;
  date: string | null;
  /** Follows this account's balance; otherwise the saved amount is typed. */
  accountId: string | null;
  saved: number;
  /** To put aside each month to be there in time; null without a date or once reached. */
  perMonth: number | null;
  /** What the user means to put aside each month, and the month it gets there. */
  monthly: number | null;
  reach: string | null;
}
export interface BudgetMove {
  id: string;
  from: string;
  to: string;
  cents: number;
}
export interface BudgetEnvelopes {
  month: string;
  items: BudgetEnvelope[];
  /** Spent this month in categories without an envelope. */
  outside: { categoryId: string | null; spent: number; average: number }[];
  income: number;
  goals: BudgetGoal[];
  moves: BudgetMove[];
}

// ── Recurring ──
export type BudgetPeriod = "week" | "month" | "quarter" | "year";
export interface BudgetRecurring {
  /** "auto:…" while only detected. */
  id: string;
  label: string;
  match: string;
  cents: number;
  anyAmount: boolean;
  period: BudgetPeriod;
  anchor: string;
  day: number;
  categoryId: string | null;
  status: "detected" | "confirmed" | "ignored";
  manual: boolean;
  nextDate: string | null;
  /** The expected date has passed and nothing came. */
  late: boolean;
  lastDate: string | null;
  yearCents: number;
  history: { date: string; cents: number }[];
  rise: { from: number; to: number; date: string } | null;
  /** Cancelled: nothing is expected from that day. */
  endedOn: string | null;
  /** A payment came although it was cancelled. */
  chargedAfter: string | null;
  /** Days of notice before the next payment: null follows the settings, 0 is never. */
  remind: number | null;
}
export interface BudgetCalendarItem {
  id: string;
  label: string;
  date: string;
  cents: number;
  paid: boolean;
}

// ── Overview ──
export type BudgetAttentionKind =
  | "uncategorised"
  | "guesses"
  | "envelope"
  | "low"
  | "negative"
  | "suggested"
  | "rise"
  | "late"
  | "mismatch"
  | "bank_expiring"
  | "bank_error"
  | "stale"
  | "envelope_low"
  | "renewal"
  | "unusual"
  | "charged"
  | "duplicates"
  | "loan";
export interface BudgetAttention {
  kind: BudgetAttentionKind;
  /** One French sentence, ready to show. */
  title: string;
  level: "info" | "warn";
  href: string;
}
/** GET /api/budget/summary: null when there is no account yet. */
export interface BudgetSummary {
  /** What can still be spent before the next payday. May be negative. */
  remaining: number;
  /** Current accounts, today. */
  balance: number;
  nextPayday: string;
  daysLeft: number;
  /** remaining / daysLeft, never negative. */
  perDay: number;
  /** What today can still take without eating into the days after. May be negative. */
  today: number;
  attention: BudgetAttention[];
}
export interface BudgetRemaining {
  balance: number;
  /** Operations already entered with a date between tomorrow and payday, signed. */
  planned: number;
  /** Confirmed subscriptions still to come whose category has no envelope. */
  subscriptions: { label: string; date: string; cents: number }[];
  /** Subscriptions still to come that their envelope already covers. */
  covered: { label: string; date: string; cents: number }[];
  envelopes: { categoryId: string; month: string; cents: number; partial: boolean }[];
  subscriptionsTotal: number;
  envelopesTotal: number;
  remaining: number;
}
export interface BudgetForecastDay {
  date: string;
  /** Only what is known: subscriptions, salary, operations already dated. */
  certain: number;
  /** With the usual spending on top. */
  likely: number;
  events: { label: string; cents: number }[];
}
export interface BudgetOverview {
  summary: BudgetSummary;
  detail: BudgetRemaining;
  forecast: BudgetForecastDay[];
  categories: { categoryId: string | null; spent: number; average: number }[];
  months: { month: string; income: number; spent: number }[];
  accounts: { id: string; name: string; kind: BudgetAccountKind; balance: number }[];
  salary: { label: string; cents: number; date: string } | null;
}
export interface BudgetSettings {
  /** Day of the month, 31 for the last one; null: found from the salary. */
  payday: number | null;
  weekend: "none" | "before" | "after";
  /** Warn under this balance; null: never. */
  lowBalance: number | null;
  /** Say when an envelope goes over, and when it is nearly empty (percent spent; null: not before). */
  alertEnvelope: boolean;
  envelopeWarn: number | null;
  alertRise: boolean;
  alertUnusual: boolean;
  /** Notice before a yearly or quarterly payment; null: never. */
  renewalDays: number | null;
  /** Remind when nothing came for that long; null: never. */
  staleDays: number | null;
  /** The day found from the salary, when there is one. */
  detectedPayday: number | null;
}

// ── What if ──
export type BudgetWhatIf =
  | { kind: "once"; label: string; cents: number; date: string }
  | { kind: "monthly"; label: string; cents: number; date: string; until?: string }
  | { kind: "salary"; cents: number; date: string }
  | { kind: "stop"; recurringId: string; date: string };
export interface BudgetScenario {
  days: BudgetForecastDay[];
  /** The likely balance at the end of each month, the current one first. */
  months: { month: string; cents: number }[];
  low: { date: string; cents: number };
  remaining: number;
  perDay: number;
}
export interface BudgetSimulation {
  nextPayday: string;
  salary: number | null;
  base: BudgetScenario;
  changed: BudgetScenario | null;
}

// ── Reports ──
export interface BudgetReportRow {
  categoryId: string | null;
  total: number;
  previous: number;
  /** One figure per month of the period. */
  months: number[];
}
export interface BudgetReport {
  from: string;
  to: string;
  /** The period it is compared with; `partial`: cut at the same day, since the current one is not over. */
  previous: { from: string; to: string };
  partial: boolean;
  months: { month: string; income: number; spent: number }[];
  income: number;
  spent: number;
  previousIncome: number;
  previousSpent: number;
  /** Share of the income that was not spent, null without income. */
  savingsRate: number | null;
  previousRate: number | null;
  spending: BudgetReportRow[];
  incomes: BudgetReportRow[];
  merchants: { key: string; label: string; count: number; total: number; categoryId: string | null }[];
  /** All accounts together at the end of each month, whatever the account filter. */
  worth: { month: string; cents: number; savings: number }[];
  /** First month there is something to show. */
  first: string | null;
}

// ── Shared expenses ──
export interface BudgetPerson {
  id: string;
  name: string;
  archived: boolean;
  /** Positive: owes me. */
  balance: number;
  entries: number;
}
export interface BudgetShared {
  id: string;
  kind: "expense" | "loan" | "settlement";
  date: string;
  label: string;
  total: number;
  /** "me" or a person's id. */
  payer: string;
  parts: { person: string; cents: number }[];
  dueDate: string | null;
  operationId: string | null;
}
export interface BudgetSharing {
  people: BudgetPerson[];
  entries: BudgetShared[];
  owedToMe: number;
  owedByMe: number;
}

// ── Bank ──
export interface BudgetBankAccount {
  hash: string;
  name: string;
  ibanEnd: string;
  currency: string;
  accountId: string | null;
}
export interface BudgetBankSession {
  id: string;
  bank: string;
  validUntil: string;
  daysLeft: number;
  status: "ok" | "expired";
  lastSyncAt: string | null;
  lastError: string | null;
  accounts: BudgetBankAccount[];
}
export interface BudgetBankState {
  configured: boolean;
  /** The application's id, to recognise it; the key never leaves the server. */
  appId: string | null;
  sessions: BudgetBankSession[];
}
export interface BudgetInstitution {
  name: string;
  country: string;
  logo: string | null;
  beta: boolean;
}
