import { getPrefs } from "../../../lib/prefs";

/** Dates and figures are written in the language of the app, not in that of the browser. */
export const lng = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
