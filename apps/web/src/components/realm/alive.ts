import { useSyncExternalStore } from "react";
import { getPrefs, setPrefs } from "../../lib/prefs";
import { reducedMotion } from "../../lib/transition";

/**
 * How alive the app is, on this device ("Ambiance" in the settings):
 *   0 nothing moves by itself; the plain feedback stays (the seal, the essence gained)
 *   1 what answers an action: spells, blows to a boss, a new rank
 *   2 the inhabitants too: the familiar, the vine and its snake, the visitors
 * Less motion asked by the system counts as 0, whatever the setting.
 */
export type Life = 0 | 1 | 2;

/* Typing: everything that moves by itself waits until the hands have left the keyboard. */
let lastKey = 0;
const FIELD = "input, textarea, select, [contenteditable=true], .cm-editor, .xterm";
if (typeof document !== "undefined")
  document.addEventListener("keydown", (e) => (e.target as Element | null)?.closest?.(FIELD) && (lastKey = performance.now()), { capture: true, passive: true });
/** Somebody is writing, or was a moment ago. */
export const typing = () => performance.now() - lastKey < 2500 && lastKey > 0;

export const life = (): Life => (typeof matchMedia === "function" && reducedMotion() ? 0 : getPrefs().life);
export const setLife = (l: Life) => setPrefs({ life: l, ambient: l > 0 });

const listen = (l: () => void) => {
  const m = matchMedia("(prefers-reduced-motion: reduce)");
  m.addEventListener("change", l);
  window.addEventListener("nocturne:prefs", l);
  return () => (m.removeEventListener("change", l), window.removeEventListener("nocturne:prefs", l));
};
/** Reactive: what may move now. */
export const useLife = (): Life => useSyncExternalStore(listen, life);

/** True the first time it is asked with this key today, on this device (a visit a day, not one a page). */
export function onceToday(key: string, now = new Date()): boolean {
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  const k = `nocturne.once.${key}`;
  if (localStorage.getItem(k) === day) return false;
  localStorage.setItem(k, day);
  return true;
}
