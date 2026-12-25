import { getPrefs } from "./prefs";
import { dtf, rtf } from "./intl";

/** Local YYYY-MM-DD (device timezone). */
export function todayLocal(d: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");

export function fmtWeekday(d: Date): string {
  return dtf(locale(), { weekday: "long" }).format(d);
}
export function fmtDayMonth(d: Date): string {
  return dtf(locale(), { day: "numeric", month: "long" }).format(d);
}
export function fmtShortDate(iso: string): string {
  return dtf(locale(), { day: "numeric", month: "short" }).format(new Date(iso));
}
export function fmtDateTime(iso: string): string {
  return dtf(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
/** Days on the calendar from today until iso (negative when past): tomorrow is 1, whatever the hour. */
export function daysUntil(iso: string, now = Date.now()): number {
  return Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
}
export function relativeDays(days: number): string {
  return rtf(locale(), { numeric: "auto" }).format(days, "day");
}
/** "mm:ss" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** "à l'instant", "il y a 3 h", "hier", "il y a 4 j", then "8 déc." (with the year when it differs). */
export function fmtAgo(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const diff = (now - d.getTime()) / 1000;
  const rel = rtf(locale(), { numeric: "auto", style: "short" });
  if (diff < 60) return rel.format(0, "second");
  if (diff < 3600) return rel.format(-Math.round(diff / 60), "minute");
  if (diff < 86_400) return rel.format(-Math.round(diff / 3600), "hour");
  if (diff < 7 * 86_400) return rel.format(-Math.round(diff / 86_400), "day");
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return dtf(locale(), { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(d);
}
