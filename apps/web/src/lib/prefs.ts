import type { ThemeId } from "@nocturne/shared";
import { useSyncExternalStore } from "react";
import { paint, THEME_IDS } from "./themes";

/** Per-device preferences, persisted in localStorage. */
export interface Prefs {
  lang: "fr" | "en";
  ambient: boolean;
  /** How alive the app is: 0 still, 1 answers what you do, 2 inhabited (components/realm/alive.ts). */
  life: 0 | 1 | 2;
  sound: boolean;
  /** The colours of the app on this device (lib/themes.ts). */
  theme: ThemeId;
  /** The moon is red: follows the theme, not to be set. */
  bloodmoon: boolean;
  focusMinutes: number;
  breakMinutes: number;
  /** Reminders (exams, deadlines, timer, new notices) as system notifications. */
  notify: boolean;
}

const KEY = "nocturne.prefs";
const defaults: Prefs = {
  lang: typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("fr") ? "fr" : "en",
  ambient: true,
  life: 2,
  sound: false,
  theme: "nocturne",
  bloodmoon: false,
  focusMinutes: 25,
  breakMinutes: 5,
  notify: true,
};

let state: Prefs = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    // Ambiance switched off before it had levels: it stays off.
    const all: Prefs = { ...defaults, ...(saved.ambient === false ? { life: 0 as const } : {}), ...saved };
    // A red moon from before the themes becomes the theme.
    const theme = saved.theme && THEME_IDS.includes(saved.theme) ? saved.theme : saved.bloodmoon ? "bloodmoon" : "nocturne";
    return { ...all, theme, bloodmoon: theme === "bloodmoon" };
  } catch {
    return defaults;
  }
})();
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  root.lang = state.lang;
  root.dataset.ambient = state.ambient ? "on" : "off";
  root.dataset.bloodmoon = state.bloodmoon ? "on" : "off";
  paint(state.theme);
}
apply();

export function setPrefs(patch: Partial<Prefs>) {
  state = { ...state, ...patch };
  state.bloodmoon = state.theme === "bloodmoon";
  localStorage.setItem(KEY, JSON.stringify(state));
  apply();
  listeners.forEach((l) => l());
  window.dispatchEvent(new Event("nocturne:prefs"));
}

export function getPrefs(): Prefs {
  return state;
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state
  );
}
