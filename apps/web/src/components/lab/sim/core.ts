/** What every simulated world shares: a seeded random generator, the frame sent to the screen, curves. */

export const WORLDS = ["circuit", "marcheurs", "labyrinthe", "chasse", "equilibre", "ecosysteme"] as const;
export type WorldId = (typeof WORLDS)[number];
export const isWorld = (s: string): s is WorldId => (WORLDS as readonly string[]).includes(s);

/** Small, fast and seeded (mulberry32): the same seed always gives the same story. */
export class Rng {
  private s: number;
  private spare: number | null = null;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  gauss(): number {
    if (this.spare !== null) {
      const v = this.spare;
      this.spare = null;
      return v;
    }
    let u = 0;
    let v = 0;
    let q = 0;
    do {
      u = this.next() * 2 - 1;
      v = this.next() * 2 - 1;
      q = u * u + v * v;
    } while (q >= 1 || q === 0);
    const f = Math.sqrt((-2 * Math.log(q)) / q);
    this.spare = v * f;
    return u * f;
  }
  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }
}

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const TAU = Math.PI * 2;
/** Angle brought back to [-π, π]. */
export const wrap = (a: number) => a - TAU * Math.round(a / TAU);

/** Learning curves: one x, several lines. Thinned by halves so an all-night run stays light. */
export class Series {
  x: number[] = [];
  y: Record<string, number[]> = {};
  rev = 0;
  /** One point kept out of `every`, so a long story keeps its beginning; the newest is always there. */
  private every = 1;
  private count = 0;
  constructor(private max = 1200) {}
  push(x: number, values: Record<string, number>) {
    if (this.count % this.every) {
      this.x.pop();
      for (const v of Object.values(this.y)) v.pop();
    }
    this.count++;
    this.x.push(x);
    for (const [k, v] of Object.entries(values)) (this.y[k] ??= []).push(Math.round(v * 1000) / 1000);
    if (this.x.length > this.max) {
      this.every *= 2;
      this.count = 0;
      const half = <T>(a: T[]) => a.filter((_, i) => i % 2 === 0);
      this.x = half(this.x);
      for (const k of Object.keys(this.y)) this.y[k] = half(this.y[k]!);
    }
    this.rev++;
  }
  last(k: string): number | undefined {
    return this.y[k]?.at(-1);
  }
}

/** The network of the agent being watched. */
export interface NetSnap {
  sizes: number[];
  /** Activations of every layer, one after the other. */
  acts: Float32Array;
  weights: Float32Array;
  /** Names of the inputs and outputs (translation keys, "lab.net.<name>"). */
  inputs: string[];
  outputs: string[];
}

export interface Frame {
  /** Changes when everything restarts: no movement is drawn between two epochs. */
  epoch: number;
  /** Simulated seconds in this epoch. */
  t: number;
  /** Figures of the header: generation, score, record… */
  hud: Record<string, number>;
  /** The agent being watched (index), or -1. */
  sel: number;
  net: NetSnap | null;
}

/** A trained brain, as saved: plain JSON. */
export interface BrainData {
  v: 1;
  world: WorldId;
  score: number;
  generation: number;
  params: Record<string, number>;
  /** The place it was trained in (track, body, maze…). */
  scene: unknown;
  data: unknown;
}

export interface SimInput {
  type: string;
  x?: number;
  y?: number;
  value?: unknown;
}

export interface Engine {
  readonly world: WorldId;
  /** Simulated seconds per tick. */
  readonly dt: number;
  tick(): void;
  frame(): Frame;
  readonly series: Series;
  /** Share of each lineage, one row per generation: [lineage, count, lineage, count…]. */
  readonly lineages: number[][];
  set(id: string, value: number): void;
  input(m: SimInput): void;
  save(): BrainData;
  /** What does not move (track, maze, rocks, body); sent again when `sceneRev` changes. */
  scene(): unknown;
  readonly sceneRev: number;
}

export interface EngineOptions {
  seed: number;
  params?: Record<string, number>;
  scene?: unknown;
  brain?: BrainData;
  /** Only plays the brain, learns nothing. */
  replay?: boolean;
}

export const round = (v: number, d = 3) => {
  const p = 10 ** d;
  return Math.round(v * p) / p;
};
export const pack = (w: ArrayLike<number>, d = 3) => Array.from(w, (v) => round(v, d));

/** Settings a person can move; `reset` ones need a fresh start. */
export interface ParamDef {
  id: string;
  min: number;
  max: number;
  step: number;
  value: number;
  reset?: boolean;
  /** Shown as a choice instead of a slider: number of options. */
  choice?: number;
}
export function readParams(defs: ParamDef[], given: Record<string, number> = {}): Record<string, number> {
  return Object.fromEntries(defs.map((d) => [d.id, Number.isFinite(given[d.id]) ? clamp(given[d.id]!, d.min, d.max) : d.value]));
}
