import { getPrefs } from "./prefs";

/** Local YYYY-MM-DD (device timezone). */
export function todayLocal(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");

export function fmtWeekday(d: Date): string {
  return new Intl.DateTimeFormat(locale(), { weekday: "long" }).format(d);
}
export function fmtDayMonth(d: Date): string {
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long" }).format(d);
}
export function fmtShortDate(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short" }).format(new Date(iso));
}
export function fmtDateTime(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
/** Whole days from now until iso (negative when past). */
export function daysUntil(iso: string, now = Date.now()): number {
  return Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
}
export function relativeDays(days: number): string {
  return new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }).format(days, "day");
}
/** "mm:ss" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
