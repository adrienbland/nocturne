import { useSyncExternalStore } from "react";

/** Per-device preferences, persisted in localStorage. */
export interface Prefs {
  lang: "fr" | "en";
  ambient: boolean;
  /** How alive the app is: 0 still, 1 answers what you do, 2 inhabited (components/realm/alive.ts). */
  life: 0 | 1 | 2;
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
  life: 2,
  sound: false,
  bloodmoon: false,
  focusMinutes: 25,
  breakMinutes: 5,
  notify: true,
};

let state: Prefs = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    // Ambiance switched off before it had levels: it stays off.
    return { ...defaults, ...(saved.ambient === false ? { life: 0 as const } : {}), ...saved };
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
