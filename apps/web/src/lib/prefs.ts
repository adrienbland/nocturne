import { useSyncExternalStore } from "react";

/** Per-device preferences, persisted in localStorage. */
export interface Prefs {
  lang: "fr" | "en";
  ambient: boolean;
  sound: boolean;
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
  sound: false,
  bloodmoon: false,
  focusMinutes: 25,
  breakMinutes: 5,
  notify: true,
};

let state: Prefs = (() => {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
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
}
apply();

export function setPrefs(patch: Partial<Prefs>) {
  state = { ...state, ...patch };
  localStorage.setItem(KEY, JSON.stringify(state));
  apply();
  listeners.forEach((l) => l());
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
