import type {
  BudgetAccount,
  BudgetBankState,
  BudgetCalendarItem,
  BudgetCategory,
  BudgetDuplicate,
  BudgetEnvelopes,
  BudgetFlowMap,
  BudgetImport,
  BudgetInsights,
  BudgetLearning,
  BudgetMerchant,
  BudgetMonthAhead,
  BudgetOperationPage,
  BudgetOverview,
  BudgetReceipt,
  BudgetRecurring,
  BudgetReport,
  BudgetRule,
  BudgetSavings,
  BudgetSettings,
  BudgetSharing,
  BudgetSimulation,
  BudgetSorting,
  BudgetSubscriptions,
  BudgetTag,
  BudgetWhatIf,
  BudgetYear,
} from "@nocturne/shared";
import { dtf, nf } from "../../lib/intl";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { translate } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { toast } from "../../lib/menu";
import { getPrefs } from "../../lib/prefs";
import { todayLocal } from "../../lib/date";

const get = <T,>(path: string, staleTime = 15_000) => ({ queryKey: ["budget", path], queryFn: () => api<T>(`/api/budget${path}`), staleTime });
export const useOverview = () => useQuery(get<BudgetOverview | null>("/overview"));
export const useAccounts = () => useQuery(get<BudgetAccount[]>("/accounts"));
export const useCategories = () => useQuery(get<BudgetCategory[]>("/categories", 60_000));
export const useRules = () => useQuery(get<BudgetRule[]>("/rules"));
export const useLearning = () => useQuery(get<BudgetLearning>("/learning"));
export const useImports = () => useQuery(get<BudgetImport[]>("/imports"));
export const useSettings = () => useQuery(get<BudgetSettings>("/settings"));
export const useRecurring = () => useQuery(get<BudgetRecurring[]>("/recurring"));
export const useBank = () => useQuery(get<BudgetBankState>("/bank"));
export const useEnvelopes = (month: string) => useQuery({ ...get<BudgetEnvelopes>(`/envelopes?month=${month}`), placeholderData: keepPreviousData });
export const useOperations = (query: string) => useQuery({ ...get<BudgetOperationPage>(`/operations?${query}`), placeholderData: keepPreviousData });

export const useTags = () => useQuery(get<BudgetTag[]>("/tags"));
export const useMerchants = () => useQuery(get<BudgetMerchant[]>("/merchants"));
export const useSorting = () => useQuery(get<BudgetSorting>("/sorting"));
export const useSubscriptions = () => useQuery(get<BudgetSubscriptions>("/subscriptions"));
export const useSavings = () => useQuery(get<BudgetSavings>("/savings"));
export const useInsights = () => useQuery(get<BudgetInsights>("/insights", 60_000));
export const useFlow = (from: string, to: string) => useQuery({ ...get<BudgetFlowMap>(`/flow?from=${from}&to=${to}`, 60_000), placeholderData: keepPreviousData });
export const useYear = (year: number | null) => useQuery({ ...get<BudgetYear>(`/year${year ? `?year=${year}` : ""}`, 60_000), placeholderData: keepPreviousData });
export const useDuplicates = () => useQuery(get<BudgetDuplicate[]>("/duplicates"));
export const useReceipts = (id: string | undefined) => useQuery({ ...get<BudgetReceipt[]>(`/operations/${id}/receipts`), enabled: !!id });
export const useShared = () => useQuery(get<BudgetSharing>("/shared"));
export const useCalendar = (month: string) => useQuery({ ...get<BudgetCalendarItem[]>(`/calendar?month=${month}`), placeholderData: keepPreviousData });
export const useAhead = () => useQuery(get<BudgetMonthAhead[]>("/ahead"));
export const useReport = (query: string) => useQuery({ ...get<BudgetReport>(`/reports?${query}`), placeholderData: keepPreviousData });
export const useSimulation = (months: number, changes: BudgetWhatIf[]) =>
  useQuery({ queryKey: ["budget", "simulate", months, changes], queryFn: () => api<BudgetSimulation>("/api/budget/simulate", { method: "POST", body: { months, changes } }), placeholderData: keepPreviousData, staleTime: 15_000 });

/** The server says what went wrong in plain French; anything else gets the general sentence. */
export const errorText = (e: unknown) => (e instanceof ApiError && e.status < 500 && e.message ? e.message : e instanceof ApiError && e.status === 502 ? e.message : translate("common.error"));

/** A change in the money area: refreshes it (and the home page), says so when it fails. */
export function useBudgetAction<V, R>(fn: (v: V) => Promise<R>, done?: (r: R, v: V) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      void qc.invalidateQueries({ queryKey: ["budget"] });
      done?.(r, v);
    },
    onError: (e) => toast(errorText(e), { tone: "err" }),
  });
}
export const send = <R = unknown,>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown) => api<R>(`/api/budget${path}`, { method, body });

/** Deletes, and offers to undo. */
export function useDelete(done?: () => void) {
  const undo = useBudgetAction((ids: string[]) => send("POST", "/operations/restore", { ids }));
  return useBudgetAction(
    (ids: string[]) => send<{ ids: string[] }>("POST", "/operations/delete", { ids }),
    ({ ids }) => {
      done?.();
      toast(ids.length > 1 ? translate("budget.deletedN", { n: ids.length }) : translate("budget.deleted1"), { action: { label: translate("budget.undo"), run: () => undo.mutate(ids) } });
    },
  );
}

// ── Amounts and dates ──
export const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
const formats = new Map<string, Intl.NumberFormat>();
function format(digits: 0 | 2, sign: boolean) {
  const k = `${locale()}${digits}${sign}`;
  let f = formats.get(k);
  if (!f) formats.set(k, (f = nf(locale(), { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: (sign ? "exceptZero" : "negative") as "exceptZero" })));
  return f;
}
/** "1 234,56 €"; `round` leaves the cents out, `sign` shows the plus. */
export const euro = (cents: number, o: { round?: boolean; sign?: boolean } = {}) => format(o.round ? 0 : 2, !!o.sign).format(cents / 100);
/** Whole units and cents apart, for the big figures. */
export function euroParts(cents: number) {
  const p = format(2, false).formatToParts(Math.abs(cents) / 100);
  const of = (...t: string[]) => p.filter((x) => t.includes(x.type)).map((x) => x.value).join("");
  return { sign: cents < 0 ? "−" : "", units: of("integer", "group"), cents: of("decimal", "fraction") };
}
/** What someone types ("12,5", "1 200") as cents, without going through a float. Null when it is not an amount. */
export function typedCents(s: string): number | null {
  const m = /^([+-]?)(\d{1,9})(?:[.,](\d{0,2}))?$/.exec(s.replace(/[\s\u00a0\u202f€]/g, "").replace("−", "-"));
  if (!m) return null;
  const n = Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] === "-" ? -n : n;
}
export const centsInput = (cents: number) => `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)}${Math.abs(cents) % 100 ? `,${String(Math.abs(cents) % 100).padStart(2, "0")}` : ""}`;

const at = (d: string) => new Date(`${d.length === 7 ? `${d}-01` : d}T00:00:00Z`);
const first = (s: string) => (locale() === "fr-FR" ? s.replace(/^1 /, "1er ") : s);
export const fmtDay = (d: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) => first(dtf(locale(), { ...o, timeZone: "UTC" }).format(at(d)));
export const fmtDayShort = (d: string) => fmtDay(d, { day: "numeric", month: "short" });
export const fmtDayFull = (d: string) => fmtDay(d, { weekday: "long", day: "numeric", month: "long", ...(d.slice(0, 4) === todayLocal().slice(0, 4) ? {} : { year: "numeric" }) });
/** The two ends of a period, with the year once it matters. */
export const fmtSpan = (d: string) => fmtDay(d, { day: "numeric", month: "long", year: "numeric" });
export const fmtMonth = (m: string) => fmtDay(m, { month: "long", ...(m.slice(0, 4) === todayLocal().slice(0, 4) ? {} : { year: "numeric" }) });
export const thisMonth = () => todayLocal().slice(0, 7);
export function addMonth(m: string, n: number) {
  const i = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}
/** What a regular payment comes to in a month, whatever its period. */
export const aMonth = (r: { yearCents: number }) => Math.round(Math.abs(r.yearCents) / 12);
/** The last day of a month. */
export const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
/** "1,7 %": a rate, with the decimals it has. */
export const fmtRate = (percent: number) => `${nf(locale(), { maximumFractionDigits: 2 }).format(percent)}${locale() === "fr-FR" ? "\u00a0" : ""}%`;
export const fmtPercent = (share: number) => nf(locale(), { style: "percent", maximumFractionDigits: 0 }).format(share);
/** The operations behind a figure. */
export const operationsLink = (f: Record<string, string | null | undefined>) => `/budget/operations?${new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => !!e[1]))}`;
export const linkClass = "link relative before:absolute before:-inset-x-1 before:-inset-y-2.5";
