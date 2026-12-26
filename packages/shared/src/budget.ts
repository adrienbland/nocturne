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
/**
 * Why a category was chosen. rule: a rule of the user; same: the user sorted this shop before; learned: it
 * looks like what the user sorted; shop: a shop Nocturne knows; word: a word of the label; registry: the public register of
 * companies; ai: the local
 * model of the server; lab: the model trained in the lab. `text`: the rule, the shop, the word or the reason.
 */
export interface BudgetWhy {
  kind: "rule" | "same" | "learned" | "shop" | "word" | "registry" | "ai" | "lab";
  text: string;
}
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
  why: BudgetWhy | null;
  /** The shop, when it is a known one: what its logo is asked by. */
  brand: string | null;
  /** A category proposed but not sure enough to be filled in. */
  proposal: { categoryId: string; confidence: number; why: BudgetWhy } | null;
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
  /** What Nocturne would choose, how sure it is and why. */
  proposal: string | null;
  confidence: number;
  why: BudgetWhy | null;
  brand: string | null;
  /** One label as the bank wrote it. */
  raw: string;
  /** Other categories that could fit, the likeliest first. */
  others: string[];
}
/** GET /api/budget/sorting: the doubtful ones, to settle one by one. */
export interface BudgetSorting {
  shops: BudgetMerchant[];
  /** Transfers that may go to a savings account. */
  transfers: BudgetSavingsDoubt[];
  /** Sorted without a doubt over the last 90 days, out of all of them. */
  sure: number;
  total: number;
  /** The local model: there or not, and how many shops wait for its opinion. */
  ai: { on: boolean; waiting: number; model: string };
  /** Unknown shops are looked up in the public register of companies. */
  registry: boolean;
}
/** What POST /merchants/sort did, to take it back. */
export interface BudgetSorted {
  changed: number;
  ids: string[];
  rule: string | null;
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
  /** Operations with a guessed category Nocturne is not sure of. */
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
  /** Still running, and known to stop that day: a loan, a purchase paid in several times. */
  endsOn: string | null;
  /** The same amount comes back each time, from someone who refunds it. */
  paidBack: boolean;
  /** The rent, an insurance, a loan: not something one subscribed to for pleasure. */
  bill: boolean;
  /** A payment came although it was cancelled. */
  chargedAfter: string | null;
  /** Days of notice before the next payment: null follows the settings, 0 is never. */
  remind: number | null;
  brand: string | null;
  /** What it is for (music, video, mobile, cloud…), when the shop is known. */
  service: string | null;
  /** Free until that day. */
  trialEnd: string | null;
  /** To cancel that many days before the renewal; null: not known. */
  notice: number | null;
  /** Bound until that day. */
  commitUntil: string | null;
  /** The last day it can be cancelled before the next payment. */
  cancelBy: string | null;
  usedOn: string | null;
  /** Nothing said about its use for months: worth asking. */
  unused: boolean;
  /** What was paid since the first payment known. */
  paid: number;
  since: string | null;
  /** early: proposed after one or two payments, because the shop only sells subscriptions. */
  early: boolean;
}
/** Two running subscriptions that do the same thing. */
export interface BudgetTwin {
  service: string;
  ids: string[];
  /** The cheapest one stopped. */
  yearCents: number;
}
/** GET /api/budget/subscriptions: the figures around the list. */
export interface BudgetSubscriptions {
  items: BudgetRecurring[];
  /** Confirmed ones that take money, per year, the rent and the bills apart. What someone refunds is left out. */
  year: number;
  bills: number;
  /** Net pay for an hour of work, from the salary and the weekly hours; null without a salary. */
  hourly: number | null;
  twins: BudgetTwin[];
  /** What left each month for subscriptions, the last twelve. */
  months: { month: string; cents: number }[];
}
export interface BudgetCalendarItem {
  id: string;
  label: string;
  date: string;
  cents: number;
  paid: boolean;
}
/** GET /api/budget/ahead: a month to come, or what is left of the current one. */
export interface BudgetMonthAhead {
  month: string;
  /** Still to come in and to go out on known dates, both positive. */
  income: number;
  regular: number;
  /** Everyday spending at the usual pace, and what it is made of, largest first. */
  everyday: number;
  habits: { categoryId: string | null; cents: number; /** From an envelope, not from the last weeks. */ envelope: boolean }[];
  /** Likely on the current accounts on the last day, and on the leanest one. */
  end: number;
  low: { date: string; cents: number };
  /** Every regular payment, those already made included for the current month. */
  items: BudgetCalendarItem[];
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
  | "loan"
  | "savings"
  | "rates"
  | "trial"
  | "cancel";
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
  /** Nine times out of ten the balance is between the two. */
  low: number;
  high: number;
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
  /** Hours of work in a week, to say a price in hours. */
  weekHours: number;
  /** Categories kept out of the everyday spending to come: somebody pays it back. */
  leftOut: string[];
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
  merchants: { key: string; label: string; brand: string | null; count: number; total: number; categoryId: string | null }[];
  /** All accounts together at the end of each month, whatever the account filter. */
  worth: { month: string; cents: number; savings: number }[];
  /** First month there is something to show. */
  first: string | null;
}

// ── Where the money goes ──
/** Money from left to right: incomes, then what it became. */
export interface BudgetFlowMap {
  from: string;
  to: string;
  incomes: { id: string | null; cents: number }[];
  groups: { group: string; cents: number; categories: { id: string | null; cents: number }[] }[];
  /** Put on savings accounts, less what was taken back. */
  saved: number;
  /** Not spent and not put aside: it stayed on the account. Negative: taken from it. */
  left: number;
}
/** One thing that changed, with the shop that explains it. */
export interface BudgetChange {
  categoryId: string | null;
  now: number;
  before: number;
  shop: { label: string; brand: string | null; now: number; before: number; times: number; timesBefore: number } | null;
}
export interface BudgetInsights {
  month: string;
  /** The month under way is compared with the same days of the others. */
  day: number;
  /** Spent since the 1st, day by day: this month (up to today), the one before, and the usual one. */
  pace: { now: number[]; before: number[]; usual: number[] };
  changes: BudgetChange[];
  /** Per month: bills and subscriptions, the rest, put aside. */
  living: { month: string; fixed: number; variable: number; income: number; saved: number }[];
  /** Spent each day, the last twelve months; days without spending are left out. */
  days: { date: string; cents: number; top: string }[];
}
export interface BudgetYear {
  year: number;
  years: number[];
  /** The year is not over. */
  partial: boolean;
  income: number;
  spent: number;
  saved: number;
  previous: { income: number; spent: number; saved: number } | null;
  months: { month: string; income: number; spent: number }[];
  operations: number;
  quietDays: number;
  days: number;
  topDay: { date: string; cents: number; labels: string[] } | null;
  biggest: { label: string; brand: string | null; date: string; cents: number } | null;
  /** Most visited, and most paid. */
  often: { label: string; brand: string | null; count: number; cents: number }[];
  most: { label: string; brand: string | null; count: number; cents: number }[];
  subscriptions: number;
  interest: number;
  worth: { from: number; to: number };
  groups: { group: string; cents: number; previous: number }[];
  firsts: { label: string; brand: string | null; date: string }[];
}

// ── Savings ──
export type BudgetSavingsKind = "livret_a" | "ldds" | "lep" | "livret_jeune" | "cel" | "pel" | "pea" | "other";
export interface BudgetSavingsAccount {
  accountId: string;
  name: string;
  /** null: a savings account that was not described yet. */
  kind: BudgetSavingsKind | null;
  balance: number;
  /** Where its balance comes from: the bank, an imported file, the transfers seen on the other accounts, or typed. */
  source: "bank" | "file" | "follow" | "manual";
  follow: boolean;
  match: string;
  openedOn: string | null;
  /** Per year, in percent, before tax; null when there is none (PEA). */
  percent: number | null;
  /** Typed by the user rather than the official one. */
  ownPercent: boolean;
  /** After tax. */
  net: number | null;
  ceiling: number | null;
  /** What can still be paid in. */
  room: number | null;
  /** Earned since 1 January, and expected on 31 December, net of tax. */
  earned: number;
  expected: number;
  /** The balance at the start of the year is not known: it was taken as the first one known. */
  rough: boolean;
  /** Net of what went out, over twelve months, and the last movement. */
  put: number;
  last: { date: string; cents: number } | null;
  history: { month: string; cents: number }[];
}
export interface BudgetSavingsDoubt {
  id: string;
  date: string;
  cents: number;
  label: string;
  raw: string;
  /** The accounts it could be, the likeliest first. */
  accounts: string[];
}
export interface BudgetRate {
  kind: BudgetSavingsKind;
  from: string;
  percent: number;
  own: boolean;
}
/** The facts about a product, to compare them. */
export interface BudgetProduct {
  kind: BudgetSavingsKind;
  percent: number | null;
  /** Part of the interest taken by tax, in percent. */
  tax: number;
  ceiling: number | null;
  /** The official page. */
  source: string;
}
export interface BudgetSavings {
  accounts: BudgetSavingsAccount[];
  doubts: BudgetSavingsDoubt[];
  products: BudgetProduct[];
  rates: BudgetRate[];
  /** The official rates are known up to that day, checked on that one. */
  ratesUntil: string;
  ratesChecked: string;
  total: number;
  earned: number;
  expected: number;
  /** Mean spending of a month: how many months the savings would last. */
  monthly: number;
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
  /** What the bank says it is: CACC, CARD, SVGS… */
  kind: string;
}
export interface BudgetBankSession {
  id: string;
  bank: string;
  validUntil: string;
  daysLeft: number;
  status: "ok" | "expired";
  lastSyncAt: string | null;
  lastError: string | null;
  lastAdded: number;
  /** Automatic readings left today (banks allow four), and when the next one is. */
  readsLeft: number;
  nextSyncAt: string | null;
  accounts: BudgetBankAccount[];
}
/** What Enable Banking says of the application the user created, step by step. */
export interface BudgetBankApp {
  name: string;
  production: boolean;
  /** Its return address is the one of this page. */
  redirectOk: boolean;
  redirects: string[];
  /** Accounts were linked in Enable Banking: it can be used. */
  active: boolean;
}
export interface BudgetBankSetup {
  /** The public half of the key, to give to Enable Banking; null before it is made. */
  certificate: string | null;
  appId: string | null;
  app: BudgetBankApp | null;
  checkedAt: string | null;
}
export interface BudgetBankState {
  configured: boolean;
  /** The application's id, to recognise it; the key never leaves the server. */
  appId: string | null;
  sessions: BudgetBankSession[];
  setup: BudgetBankSetup;
}
export interface BudgetInstitution {
  name: string;
  country: string;
  logo: string | null;
  beta: boolean;
  /** For a bank made of regional ones: its name, and the departments of this one. */
  group: string | null;
  departments: string[];
  /** Days before the access must be renewed. */
  days: number;
}
