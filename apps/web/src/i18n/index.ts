import { usePrefs, getPrefs } from "../lib/prefs";
import { en as baseEn } from "./en";
import { fr as baseFr } from "./fr";
import * as shell from "./modules/shell";
import * as budget from "./modules/budget";
import * as forge from "./modules/forge";
import * as server from "./modules/server";
import * as docker from "./modules/docker";
import * as discord from "./modules/discord";
import * as watch from "./modules/watch";
import * as learn from "./modules/learn";
import * as lang from "./modules/lang";
import * as lab from "./modules/lab";

/** Each area keeps its own words in modules/ (French first, English checked against it). */
const fr = { ...baseFr, ...shell.fr, ...budget.fr, ...forge.fr, ...server.fr, ...docker.fr, ...learn.fr, ...lang.fr, ...watch.fr, ...discord.fr, ...lab.fr };
export type MessageKey = keyof typeof fr;
const en: Record<MessageKey, string> = { ...baseEn, ...shell.en, ...budget.en, ...forge.en, ...server.en, ...docker.en, ...learn.en, ...lang.en, ...watch.en, ...discord.en, ...lab.en };
const dicts = { fr, en };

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
