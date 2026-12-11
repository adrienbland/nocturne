import { usePrefs, getPrefs } from "../lib/prefs";
import { en } from "./en";
import { fr, type MessageKey } from "./fr";

export type { MessageKey };
const dicts = { fr, en } as const;

function format(s: string, vars?: Record<string, string | number>): string {
  return vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : s;
}

/** Non-reactive translate (for code outside components). */
export function translate(key: MessageKey, vars?: Record<string, string | number>): string {
  return format(dicts[getPrefs().lang][key], vars);
}

/** Reactive hook: re-renders when the language changes. */
export function useT() {
  const { lang } = usePrefs();
  return (key: MessageKey, vars?: Record<string, string | number>) => format(dicts[lang][key], vars);
}
