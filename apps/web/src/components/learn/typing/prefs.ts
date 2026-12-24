import { useSyncExternalStore } from "react";
import type { BookId } from "./books";
import type { Finger } from "./keyboard";
import type { LightMode } from "./lights";
import type { Game } from "./plans";
import type { CodeLang } from "./snippets";

/** Typing choices of this device. */
export interface TypingPrefs {
  stopOnError: boolean;
  letters: boolean;
  hands: boolean;
  lights: LightMode;
  /** The lights answer mistakes, whole words and long rows of right strokes. */
  effects: boolean;
  textLang: "fr" | "en";
  textKind: "words" | "sentences" | "cards" | "own" | "books" | "numbers";
  book: BookId;
  /** The piece of each book reached. */
  bookAt: Partial<Record<BookId, number>>;
  /** The student's own text, pasted. */
  own: string;
  /** What "weak spots" works on: the measured ones, or one finger. */
  finger: Finger | "all" | "pairs";
  /** The pairs chosen on the map; empty: the slowest measured. */
  pairs: string[];
  game: Game;
  /** Rhythm: keys per minute. */
  tempo: number;
  sound: boolean;
  /** Guided session, in minutes. */
  minutes: 5 | 10 | 15;
  goal: Goal;
  code: CodeLang | "own";
  ownCode: string;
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
  effects: true,
  textLang: "fr",
  textKind: "sentences",
  book: "nautilus",
  bookAt: {},
  own: "",
  finger: "all",
  pairs: [],
  game: "perfect",
  tempo: 120,
  sound: true,
  minutes: 10,
  goal: "60s",
  code: "js",
  ownCode: "",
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
