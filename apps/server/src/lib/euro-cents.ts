/** "4,50", "12 €", "1 234.5" → cents. Null when it is not one plain amount. */
export function euroCents(s: string): number | null {
  const m = /^([+-]?)(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(s.replace(/[\s\u00a0\u202f€]|eur(os?)?$/gi, ""));
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 100 + Number((m[3] ?? "").padEnd(2, "0"))) : null;
}
