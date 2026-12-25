import { usePrefs, getPrefs, setPrefs } from "../lib/prefs";
import { one } from "./one";
import type { MessageKey } from "./words";

export type { MessageKey };

type Dict = Record<MessageKey, string>;
export const gather = (parts: Record<string, Record<string, string>>) => Object.assign({}, ...Object.values(parts)) as Dict;

// "?fr" makes a copy of each file where only the French is used: the English stays out of this one.
const dicts: { fr: Dict; en?: Dict } = { fr: gather(import.meta.glob(["./fr.ts", "./modules/*.ts", "!./modules/simulations.ts"], { eager: true, import: "fr", query: "?fr" })) };

/** English comes on demand, before the first drawing; French until it is there. */
export async function readLanguage() {
  if (getPrefs().lang === "fr" || dicts.en) return false;
  dicts.en = (await import("./english")).en;
  return true;
}
addEventListener("nocturne:prefs", () => void readLanguage().then((came) => came && setPrefs({})));

function format(s: string, vars: Record<string, string | number> | undefined, lang: "fr" | "en"): string {
  if (!vars) return s;
  const [first, ...parts] = s.split(/\{(\w+)\}/);
  let out = first!;
  for (let i = 0; i < parts.length; i += 2) {
    const v = String(vars[parts[i]!] ?? `{${parts[i]}}`);
    // "15 déc." at the end of a sentence already has its full stop.
    const rest = v.endsWith(".") && /^\.(?!\.)/.test(parts[i + 1]!) ? parts[i + 1]!.slice(1) : parts[i + 1]!;
    out += v + (v === "1" || (v === "0" && lang === "fr") ? one(rest, lang) : rest);
  }
  return out;
}

/** Non-reactive translate (for code outside components). */
export function translate(key: MessageKey, vars?: Record<string, string | number>): string {
  const { lang } = getPrefs();
  return format((dicts[lang] ?? dicts.fr)[key], vars, lang);
}

/** Reactive hook: re-renders when the language changes. */
export function useT() {
  const { lang } = usePrefs();
  return (key: MessageKey, vars?: Record<string, string | number>) => format((dicts[lang] ?? dicts.fr)[key], vars, lang);
}
