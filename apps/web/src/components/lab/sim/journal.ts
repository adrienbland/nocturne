import { clamp, round } from "./core";

/**
 * The journal of a run. While a generation is played, a tape counts what everybody does and where;
 * at its end one line is written: how the results are spread, how different the brains still are,
 * how the time was used. Events are read from these figures and never invented.
 */

export const HEAT_W = 60;
export const HEAT_H = 36;

/** What is counted during one round; pieces computed apart are added together. */
export class Tape {
  readonly acts: Float32Array;
  readonly seen = new Float32Array(HEAT_W * HEAT_H);
  readonly fall = new Float32Array(HEAT_W * HEAT_H);
  constructor(
    n: number,
    /** Size of the world, to find the square of a place. */
    private w: number,
    private h: number,
  ) {
    this.acts = new Float32Array(n);
  }
  private at(x: number, y: number) {
    return clamp(((y / this.h) * HEAT_H) | 0, 0, HEAT_H - 1) * HEAT_W + clamp(((x / this.w) * HEAT_W) | 0, 0, HEAT_W - 1);
  }
  visit(x: number, y: number) {
    this.seen[this.at(x, y)]!++;
  }
  /** Something that matters happened here: a crash, a catch, a goal. */
  mark(x: number, y: number, n = 1) {
    this.fall[this.at(x, y)]! += n;
  }
  add(o: { acts: Float32Array; seen: Float32Array; fall: Float32Array }) {
    for (let i = 0; i < this.acts.length; i++) this.acts[i]! += o.acts[i]!;
    for (let i = 0; i < this.seen.length; i++) ((this.seen[i]! += o.seen[i]!), (this.fall[i]! += o.fall[i]!));
  }
  /** Plain data, to come back from a helper. */
  out() {
    return { acts: this.acts, seen: this.seen, fall: this.fall };
  }
  clear() {
    this.acts.fill(0);
    this.seen.fill(0);
    this.fall.fill(0);
  }
}

export interface Row {
  x: number;
  /** best, q3, mid, q1, worst, mean, spread (how different the brains are, 1 at the start), and what the world adds. */
  v: Record<string, number>;
  /** How many reached each step between `lo` and `hi`. */
  hist?: number[];
  lo?: number;
  hi?: number;
  /** Share of the time spent on each activity. */
  acts?: number[];
  /** Families: name, how many, name, how many… */
  river?: number[];
}
export interface Happening {
  x: number;
  id: string;
  v: Record<string, number>;
}
interface Kept extends Row {
  mind?: unknown;
}

const BINS = 20;
const MAX = 420;

export class Journal {
  rows: Kept[] = [];
  events: Happening[] = [];
  /** Changes when old lines are thinned out: everything is then sent again. */
  cut = 0;
  rev = 0;
  /** Places: since the start, and lately. */
  readonly seen = new Float32Array(HEAT_W * HEAT_H);
  readonly fall = new Float32Array(HEAT_W * HEAT_H);
  readonly seenNow = new Float32Array(HEAT_W * HEAT_H);
  readonly fallNow = new Float32Array(HEAT_W * HEAT_H);
  private every = 1;
  private count = 0;
  private said = new Set<string>();
  private record = -Infinity;
  private recordAt = 0;
  private flat = false;
  private leapAt = -99;
  private spread0 = 0;
  constructor(
    readonly acts: readonly string[],
    /** One mind kept out of so many lines (they weigh a lot in some worlds). */
    private minds = 1,
    /** Decimals of the results. */
    private digits = 2,
  ) {}

  /** One line. `scores` is the result of everybody; `brains` their weights, to see how alike they are. */
  close(x: number, o: { scores?: ArrayLike<number>; tape?: Tape; brains?: Float32Array[]; families?: number[]; extra?: Record<string, number>; mind?: unknown }) {
    const row: Kept = { x, v: { ...o.extra } };
    if (o.scores?.length) {
      const s = Float32Array.from(o.scores).sort();
      const n = s.length;
      const q = (p: number) => round(s[Math.round(p * (n - 1))]!, 3);
      let sum = 0;
      for (const v of s) sum += v;
      Object.assign(row.v, { worst: q(0), q1: q(0.25), mid: q(0.5), q3: q(0.75), best: q(1), mean: round(sum / n, 3) });
      const lo = s[0]!;
      const hi = s[n - 1]! > lo ? s[n - 1]! : lo + 1;
      row.hist = new Array<number>(BINS).fill(0);
      for (const v of s) row.hist[Math.min(BINS - 1, Math.floor(((v - lo) / (hi - lo)) * BINS))]!++;
      row.lo = round(lo, 3);
      row.hi = round(hi, 3);
    }
    if (o.brains && o.brains.length > 1) {
      const d = difference(o.brains);
      this.spread0 ||= d || 1;
      row.v.spread = round(d / this.spread0, 3);
    }
    if (o.tape) {
      let total = 0;
      for (const v of o.tape.acts) total += v;
      if (total) row.acts = Array.from(o.tape.acts, (v) => round(v / total, 3));
      const { seen, fall } = o.tape;
      for (let i = 0; i < seen.length; i++) {
        this.seen[i]! += seen[i]!;
        this.fall[i]! += fall[i]!;
        this.seenNow[i] = this.seenNow[i]! * 0.75 + seen[i]!;
        this.fallNow[i] = this.fallNow[i]! * 0.75 + fall[i]!;
      }
      o.tape.clear();
    }
    if (o.families) row.river = o.families;
    if (o.mind !== undefined && this.count % (this.minds * this.every) === 0) row.mind = o.mind;
    // The newest line is always there; the older ones are kept one out of `every`.
    if (this.count % this.every) this.rows.pop();
    this.count++;
    this.rows.push(row);
    if (this.rows.length > MAX) {
      this.rows = this.rows.filter((_, i) => i % 2 === 0);
      this.every *= 2;
      this.count = 0;
      this.cut++;
    }
    this.notice(row, o.families);
    this.rev++;
  }

  /** Something happened. With `once`, only the first time. */
  say(x: number, id: string, v: Record<string, number> = {}, once = true) {
    if (once && this.said.has(id)) return;
    this.said.add(id);
    this.events.push({ x, id, v: Object.fromEntries(Object.entries(v).map(([k, n]) => [k, round(n, this.digits)])) });
    if (this.events.length > 60) this.events.splice(1, 1);
    this.rev++;
  }
  /** The mean of a figure over the lines `from` to `to` (negative: from the end). */
  mean(key: string, from: number, to?: number) {
    const l = this.rows.slice(from, to);
    return l.length ? l.reduce((s, r) => s + (r.v[key] ?? 0), 0) / l.length : 0;
  }

  /** What can be read in the figures of any world that ranks its people. */
  private notice(row: Row, families?: number[]) {
    const { x, v } = row;
    if (v.best !== undefined) {
      const before = this.record;
      if (v.best > before + Math.abs(before) * 0.005 || before === -Infinity) {
        const grew = before > 0 ? v.best / before : 1;
        if (this.flat) this.say(x, "again", { n: x - this.recordAt, a: before, b: v.best }, false);
        else if (grew > 1.35 && x > 3 && x - this.leapAt > 6) (this.say(x, "leap", { a: before, b: v.best }, false), (this.leapAt = x));
        this.flat = false;
        this.record = v.best;
        this.recordAt = x;
      } else if (!this.flat && x - this.recordAt >= 40) {
        this.flat = true;
        this.say(x, "flat", { n: x - this.recordAt, b: this.record }, false);
      }
      if (x > 5 && v.mid! > 0 && v.mid! >= this.record * 0.7) this.say(x, "crowd", { m: v.mid!, b: this.record });
    }
    if (v.spread !== undefined && x > 5 && v.spread < 0.5) this.say(x, "alike", { p: Math.round(v.spread * 100) });
    if (families && x > 3) {
      let total = 0;
      let top = 0;
      for (let i = 1; i < families.length; i += 2) ((total += families[i]!), families[i]! > families[top + 1]! && (top = i - 1));
      const share = families[top + 1]! / (total || 1);
      if (share > 0.6) this.say(x, `family:${families[top]!}`, { p: Math.round(share * 100), f: families[top]! });
    }
  }

  /** The mind to play for a past generation: the last one kept at or before it. */
  mindAt(x: number): { x: number; mind: unknown } | null {
    for (let i = this.rows.length - 1; i >= 0; i--) if (this.rows[i]!.x <= x && this.rows[i]!.mind !== undefined) return { x: this.rows[i]!.x, mind: this.rows[i]!.mind };
    return null;
  }
}

/** How different the brains of a population are: the mean spread of some of their weights. */
function difference(brains: Float32Array[]): number {
  const n = brains[0]!.length;
  const step = Math.max(1, Math.floor(n / 48));
  let sum = 0;
  let k = 0;
  for (let i = 0; i < n; i += step, k++) {
    let m = 0;
    let s = 0;
    for (const b of brains) m += b[i]! / brains.length;
    for (const b of brains) s += (b[i]! - m) ** 2 / brains.length;
    sum += Math.sqrt(s);
  }
  return sum / k;
}

/** The journal as the page knows it: lines arrive as they are written. */
export interface Diary {
  acts: readonly string[];
  rows: Row[];
  events: Happening[];
  /** Past generations that can be played again. */
  minds: number[];
  heat: { seen: Float32Array; fall: Float32Array; seenNow: Float32Array; fallNow: Float32Array } | null;
}
export const noDiary = (): Diary => ({ acts: [], rows: [], events: [], minds: [], heat: null });
