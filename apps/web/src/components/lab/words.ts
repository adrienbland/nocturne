import { usePrefs } from "../../lib/prefs";
import { one } from "../../i18n/one";
import { en, fr, type SimWord } from "../../i18n/modules/simulations";

/** The words of the simulations travel with their page, not with the whole app. */
const DICT = { fr, en } as const;
export type Vars = Record<string, string | number>;
function format(s: string, vars: Vars | undefined, lang: "fr" | "en") {
  if (!vars) return s;
  const [first, ...parts] = s.split(/\{(\w+)\}/);
  let out = first!;
  for (let i = 0; i < parts.length; i += 2) {
    const v = String(vars[parts[i]!] ?? "");
    const rest = parts[i + 1]!;
    out += v + (v === "1" || (v === "0" && lang === "fr") ? one(rest, lang) : rest);
  }
  return out;
}
/** `w` for a known word, `any` for one whose name is made on the way (empty when there is none). */
export function useW() {
  const { lang } = usePrefs();
  const d = DICT[lang] as Record<string, string>;
  return {
    lang,
    w: (k: SimWord, vars?: Vars) => format(d[k]!, vars, lang),
    any: (k: string, vars?: Vars) => (d[k] === undefined ? "" : format(d[k]!, vars, lang)),
  };
}
