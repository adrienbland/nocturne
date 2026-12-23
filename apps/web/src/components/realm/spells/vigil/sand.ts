import { rnd } from "../ink";

/** The glass, in units of the plate: its middle, its neck, half the height of a bulb, half its width. */
export const CX = 142;
export const NECK = 150;
export const TALL = 98;
export const WIDE = 47;
/** What the bulbs hold when all the sand is in one: a surface, since the plate is flat. */
export const SAND = 4900;
/** How steep a heap of sand stands. */
const REPOSE = 0.6;
const COLS = WIDE * 2 + 1;

/** Half the inside of the glass at `d` from the neck. */
export function bulb(d: number): number {
  const f = Math.min(1, d / 66);
  const r = 2.1 + (WIDE - 2.1) * f * f * (3 - 2 * f);
  const left = TALL - d;
  // Rounded where it meets the wood.
  return left < 15 ? r - 15 + Math.sqrt(Math.max(0, 225 - (15 - left) ** 2)) : r;
}
/** The surface of what stands under `d` in the upper bulb, one entry a unit. */
const under: number[] = [0];
for (let d = 1; d <= TALL; d++) under.push(under[d - 1]! + 2 * bulb(d - 0.5));
/** How high above the neck this much sand stands. */
export function level(area: number): number {
  let i = 1;
  while (i < TALL && under[i]! < area) i++;
  return i - 1 + Math.min(1, Math.max(0, (area - under[i - 1]!) / (under[i]! - under[i - 1]!)));
}

/**
 * The lower heap. Grains land on it one after the other, roll to the first place where they hold,
 * and stay there: the heap is what they make of it, not a drawing of one.
 */
export class Heap {
  /** The floor of each column, then its sand. Heights are above the wood. */
  readonly floor: number[] = [];
  readonly h: number[] = [];
  n = 0;
  constructor(readonly total: number) {
    for (let i = 0; i < COLS; i++) {
      let d = TALL;
      while (d > 1 && bulb(d) < Math.abs(i - WIDE)) d -= 0.5;
      this.floor.push(TALL - d);
      this.h.push(0);
    }
  }
  top = (i: number) => this.floor[i]! + this.h[i]!;
  /** Lets the next grain fall; returns the column where it stops, and how high. */
  drop(): { i: number; y: number; n: number } {
    const n = ++this.n;
    let i = WIDE + Math.round((rnd(n * 1.31) - 0.5) * 3);
    const first = rnd(n * 2.17) < 0.5 ? -1 : 1;
    for (let steps = 0; steps < COLS; steps++) {
      const here = this.top(i);
      const a = i + first;
      const b = i - first;
      const da = a >= 0 && a < COLS ? here - this.top(a) : -1;
      const db = b >= 0 && b < COLS ? here - this.top(b) : -1;
      const hold = REPOSE * (0.82 + 0.36 * rnd(n * 0.73 + steps));
      if (da > hold && da >= db) i = a;
      else if (db > hold) i = b;
      else break;
    }
    this.h[i]! += SAND / this.total;
    return { i, y: this.top(i), n };
  }
}
