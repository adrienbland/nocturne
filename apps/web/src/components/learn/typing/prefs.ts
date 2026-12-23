import { useSyncExternalStore } from "react";
import type { LightMode } from "./lights";
import type { CodeLang } from "./snippets";

/** Typing choices of this device. */
export interface TypingPrefs {
  stopOnError: boolean;
  letters: boolean;
  hands: boolean;
  lights: LightMode;
  textLang: "fr" | "en";
  textKind: "words" | "sentences" | "cards";
  goal: Goal;
  code: CodeLang;
}
export type Goal = "15s" | "30s" | "60s" | "120s" | "25w" | "50w" | "100w";
export const GOALS: Goal[] = ["15s", "30s", "60s", "120s", "25w", "50w", "100w"];

const KEY = "nocturne.typing";
/** No mouse, no trackpad: a phone or a tablet, most likely without a keyboard. */
export const touchOnly = () => typeof matchMedia === "function" && !matchMedia("(any-pointer: fine)").matches;

let state: TypingPrefs = {
  stopOnError: false,
  letters: true,
  hands: true,
  lights: touchOnly() ? "off" : "fingers",
  textLang: "fr",
  textKind: "sentences",
  goal: "60s",
  code: "js",
};
try {
  state = { ...state, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<TypingPrefs>) };
} catch {
  /* unreadable: defaults */
}
const listeners = new Set<() => void>();
export function setTyping(p: Partial<TypingPrefs>) {
  state = { ...state, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private window: kept for this visit */
  }
  listeners.forEach((l) => l());
}
export const useTypingPrefs = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
