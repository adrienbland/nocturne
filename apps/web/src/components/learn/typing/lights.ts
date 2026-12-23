import { COLOURS, HOME, KEYS, zoneOf, type Finger, type Stroke } from "./keyboard";

/** The lights of the real keyboard: what to show, and how to send it without ever holding up typing. */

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

/**
 * Sends the latest picture only, one request at a time, at most one every `gap` ms. Nobody waits
 * for it. After a failure it gives the keyboard back and stops.
 */
export class LightSender {
  private wanted: string | null = null;
  private sent: string | null = null;
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = -Infinity;
  private stopped = false;
  private lit = false;

  constructor(
    private io: { put: (body: string) => Promise<unknown>; restore: () => void; failed: () => void; now?: () => number },
    private gap = 70,
  ) {}

  show(p: Picture) {
    if (this.stopped) return;
    this.wanted = JSON.stringify(p);
    this.plan();
  }

  private plan() {
    if (this.busy || this.timer || this.stopped || this.wanted === null || this.wanted === this.sent) return;
    const now = this.io.now ?? Date.now;
    const wait = Math.max(0, this.lastAt + this.gap - now());
    this.timer = setTimeout(() => {
      this.timer = null;
      const body = this.wanted;
      if (body === null || this.stopped) return;
      this.lastAt = now();
      this.busy = true;
      this.lit = true;
      this.sent = body;
      this.io.put(body).then(
        () => {
          this.busy = false;
          // Turned off while the request was on its way: put the lights back once more.
          if (this.wanted === null || this.stopped) this.io.restore();
          else this.plan();
        },
        () => {
          this.busy = false;
          if (this.stopped) return this.io.restore();
          this.stop();
          this.io.failed();
        },
      );
    }, wait);
  }

  /** Usual lighting back; `show` may light it again. */
  rest() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.wanted = null;
    this.sent = null;
    if (this.lit) this.io.restore();
    this.lit = false;
  }

  stop() {
    this.rest();
    this.stopped = true;
  }
}
