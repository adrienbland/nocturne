/**
 * Local calendar helpers. Days are computed in the server's timezone
 * (set `TZ`, e.g. `TZ=Europe/Paris`), never in UTC, so a habit logged
 * at 00:30 counts for the right day.
 */
const dayFormatter = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });

/** `YYYY-MM-DD` in the server's local timezone. */
export function localDate(date: Date = new Date()): string {
  return dayFormatter().format(date);
}

/** Local date `days` days before `from` (DST-safe: steps by calendar day at noon). */
export function localDateMinus(days: number, from: Date = new Date()): string {
  const noon = new Date(`${localDate(from)}T12:00:00`);
  noon.setDate(noon.getDate() - days);
  return localDate(noon);
}

/** Whole local days from `from` to `to` (both `YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Consecutive local days present in `days`, ending today (or yesterday if today is absent). */
export function countStreak(days: Set<string>, now: Date = new Date()): number {
  let offset = days.has(localDate(now)) ? 0 : 1;
  let streak = 0;
  while (days.has(localDateMinus(offset, now))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}
