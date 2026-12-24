import type { LightEffect } from "@nocturne/shared";
import { COLOURS, HOME, KEYS, zoneOf, type Finger, type Stroke } from "./keyboard";

/** The lights of the real keyboard: what to show under the text, and what answers a stroke. */

export type LightMode = "fingers" | "guide" | "progress" | "off";
export interface KeyboardInfo {
  available: boolean;
  perKey: boolean;
  zones: number;
  /** Confirmed by the user, not guessed. */
  chosen?: boolean;
  reason?: string;
}
export interface Picture {
  keys: Record<string, string>;
  base: string;
}

const dim = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;
const led = (f: Finger) => COLOURS[f].led;
const OFF = "#000000";
const real = KEYS.filter((k) => k.code !== "Fn");
const holder: Record<NonNullable<Stroke["hold"]>, Finger> = { ShiftLeft: "lp", ShiftRight: "rp", AltRight: "rt" };

/** @param learned codes of the keys met in the course. */
export function picture(mode: Exclude<LightMode, "off">, info: Pick<KeyboardInfo, "perKey">, next: Stroke | null, learned: ReadonlySet<string>): Picture {
  if (!info.perKey) return zones(mode, next, learned);
  const keys: Record<string, string> = {};
  if (mode === "fingers") for (const k of real) keys[k.code] = led(k.finger);
  if (mode === "progress") for (const k of real) if (learned.has(k.code)) keys[k.code] = led(k.finger);
  if (mode === "guide") {
    // The resting places stay faintly visible, to come back to.
    for (const [f, code] of Object.entries(HOME)) keys[code] = dim(led(f as Finger), 0.07);
    if (next) {
      keys[next.code] = led(next.finger);
      if (next.hold) keys[next.hold] = led(holder[next.hold]);
    }
  }
  return { keys, base: mode === "guide" ? "#050505" : OFF };
}

/**
 * Four zones only: every key of a zone gets one colour, so that the average is that colour.
 * Fingers: the finger that rests there. Guide: the zone of the next key, in its finger's colour.
 */
function zones(mode: Exclude<LightMode, "off">, next: Stroke | null, learned: ReadonlySet<string>): Picture {
  const rest: Finger[] = ["lr", "li", "ri", "rr"];
  const on = (z: number) => {
    if (mode === "guide") return next && zoneOf(next.code) === z ? led(next.finger) : dim(led(rest[z]!), 0.05);
    if (mode === "progress") {
      const all = real.filter((k) => zoneOf(k.code) === z && k.base?.trim());
      return dim(led(rest[z]!), all.filter((k) => learned.has(k.code)).length / all.length);
    }
    return led(rest[z]!);
  };
  const colours = [0, 1, 2, 3].map(on);
  return { keys: Object.fromEntries(real.map((k) => [k.code, colours[zoneOf(k.code)]!])), base: OFF };
}

/** What just happened under the fingers. */
export interface Hit {
  ok: boolean;
  /** The key pressed, and the one that was right. */
  code: string;
  want: string | null;
  /** This stroke ended a word typed without a mistake. */
  word: boolean;
  /** Right strokes in a row. */
  combo: number;
  /** The run is over, and it was a good one. */
  end?: boolean;
}

const GOLD = "#ffb400";
/** Told by the lights: 20, 50, then every hundred. */
export const milestone = (combo: number) => combo === 20 || combo === 50 || (combo > 0 && combo % 100 === 0);

/**
 * A mistake: the keyboard turns red for an instant, except the key that was right. A word without a
 * mistake: the space bar shines. A long row of right strokes: a wave leaves the key.
 */
export function effectOf(h: Hit): LightEffect | null {
  if (h.end) return { wave: { color: GOLD, ms: 1200 } };
  if (!h.ok) return { flash: { color: "#ff0000", ms: 180, keys: real.map((k) => k.code).filter((c) => c !== h.want) } };
  if (milestone(h.combo)) return { wave: { color: h.combo >= 100 ? GOLD : "#ffffff", ms: 800, from: h.code } };
  if (h.word) return { flash: { color: GOLD, ms: 160, keys: ["Space"] } };
  return null;
}
