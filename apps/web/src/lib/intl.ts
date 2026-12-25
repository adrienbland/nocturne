/** Formatters are slow to make and quick to use: one of each is kept. */
const kept = new Map<string, unknown>();
const once = <T,>(kind: string, make: () => T, args: unknown): T => {
  const k = kind + JSON.stringify(args);
  let f = kept.get(k) as T | undefined;
  if (!f) kept.set(k, (f = make()));
  return f;
};
export const dtf = (locale?: string, o?: Intl.DateTimeFormatOptions) => once("d", () => new Intl.DateTimeFormat(locale, o), [locale, o]);
export const nf = (locale?: string, o?: Intl.NumberFormatOptions) => once("n", () => new Intl.NumberFormat(locale, o), [locale, o]);
export const rtf = (locale?: string, o?: Intl.RelativeTimeFormatOptions) => once("r", () => new Intl.RelativeTimeFormat(locale, o), [locale, o]);

/**
 * `d.toLocaleDateString(lang, { … })` makes a formatter at each call: a page of dates spent a third of
 * its time there. Same words, from the kept formatters; anything unusual still goes to the browser's own.
 */
export function keepFormatters() {
  const wrap = <T extends Date | number>(proto: object, name: string, fits: (v: T, o: Record<string, unknown>) => boolean, say: (v: T, l: string | undefined, o: object) => string) => {
    const own = (proto as Record<string, (...a: unknown[]) => string>)[name]!;
    Object.defineProperty(proto, name, {
      configurable: true,
      writable: true,
      value(this: T, l?: unknown, o?: Record<string, unknown>) {
        return o && (l === undefined || typeof l === "string") && fits(this, o) ? say(this, l as string | undefined, o) : own.call(this, l, o);
      },
    });
  };
  const day = (o: Record<string, unknown>) => !!(o.weekday || o.year || o.month || o.day);
  const hour = (o: Record<string, unknown>) => !!(o.hour || o.minute || o.second);
  const real = (d: Date) => !Number.isNaN(d.getTime());
  const date = (d: Date, l: string | undefined, o: object) => dtf(l, o).format(d);
  wrap<Date>(Date.prototype, "toLocaleDateString", (d, o) => day(o) && !o.timeStyle && real(d), date);
  wrap<Date>(Date.prototype, "toLocaleTimeString", (d, o) => hour(o) && !o.dateStyle && real(d), date);
  wrap<Date>(Date.prototype, "toLocaleString", (d, o) => (day(o) || hour(o)) && real(d), date);
  wrap<number>(Number.prototype, "toLocaleString", () => true, (n, l, o) => nf(l, o).format(Number(n)));
}
