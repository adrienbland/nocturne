/** Integer cents and calendar days. No float ever holds an amount; days are plain YYYY-MM-DD strings. */

/**
 * "1 234,56", "1.234,56 €", "-12", "+3,5", "12,00-", "(4,20)" → cents; null when it is not an amount.
 * The last separator is the decimal one, unless it groups thousands: "12.345" and "1,234,567" are
 * groups, "0,250" and "1234.500" are not.
 */
export function parseCents(raw: string): number | null {
  let s = raw.replace(/[\s\u00a0\u202f'’]/g, "").replace(/€|EUR/gi, "").replace(/[−–]/g, "-");
  let neg = false;
  if (/^\(.*\)$/.test(s)) ((neg = true), (s = s.slice(1, -1)));
  if (s.endsWith("-")) ((neg = true), (s = s.slice(0, -1)));
  if (/^[+-]/.test(s)) ((neg = neg || s[0] === "-"), (s = s.slice(1)));
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(s)) return null;
  const m = /^[1-9]\d{0,2}([.,])\d{3}(\1\d{3})*$/.test(s) ? null : /^(.*)[.,](\d*)$/.exec(s);
  // OFX writes "12.500000": digits past the cents are dropped only when they are zeros.
  if (m && m[2]!.length > 2 && !/^\d\d0*$/.test(m[2]!)) return null;
  const units = (m ? m[1]! : s).replace(/[.,]/g, "") || "0";
  const cents = Number(units) * 100 + (m ? Number(m[2]!.slice(0, 2).padEnd(2, "0")) : 0);
  if (!Number.isSafeInteger(cents)) return null;
  return neg && cents ? -cents : cents;
}

/** 123456 → "1234,56" (exports, titles). */
export function centsText(cents: number, sep = ","): string {
  const a = Math.abs(cents);
  return `${cents < 0 ? "-" : ""}${Math.floor(a / 100)}${sep}${String(a % 100).padStart(2, "0")}`;
}
/** "1 234,56 €" for sentences. */
export function euros(cents: number): string {
  const [u, c] = centsText(Math.abs(cents)).split(",");
  return `${cents < 0 ? "-" : ""}${u!.replace(/\B(?=(\d{3})+$)/g, "\u202f")}${c === "00" ? "" : `,${c}`}\u00a0€`;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const daysInMonth = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** The day of that month, or its last one: the 31st of February is the 28th (or 29th). */
export const dayOf = (month: string, day: number) => `${month}-${pad(Math.min(day, daysInMonth(month)))}`;
export const monthOf = (date: string) => date.slice(0, 7);
export function addMonth(month: string, n: number): string {
  const i = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(i / 12)).padStart(4, "0")}-${pad((i % 12) + 1)}`;
}
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 is Sunday. */
export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
export function isDay(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < "1970" || date > "2200") return false;
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8));
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(date.slice(0, 7));
}
/** `total` shared over `n` days without losing a cent: what falls on day `i` (from 1). */
export const share = (total: number, n: number, i: number) => Math.round((total * i) / n) - Math.round((total * (i - 1)) / n);

/** Upper case, no accents, only letters and digits: how labels are compared. */
export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
