import { getPrefs } from "../../../lib/prefs";

/** Dates and figures are written in the language of the app, not in that of the browser. */
export const lng = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");

const made = new Map<string, Intl.DateTimeFormat>();
/** One formatter for each way of writing a date: making them is what costs. */
export const when = (at: Date | string, how: Intl.DateTimeFormatOptions) => {
  const k = lng() + JSON.stringify(how);
  let f = made.get(k);
  if (!f) made.set(k, (f = new Intl.DateTimeFormat(lng(), how)));
  return f.format(new Date(at));
};
