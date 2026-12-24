import { readParams, Rng, Series, type BrainData, type Engine, type EngineOptions, type Frame, type ParamDef, type SimInput, type SystemId } from "../core";

/** What the systems share: a clock, a chance, settings, one set of curves. Nothing learns between two visits. */
export abstract class System implements Engine {
  readonly dt: number = 1 / 30;
  series = new Series(900);
  readonly lineages: number[][] = [];
  readonly accepted = true;
  readonly pace = 1;
  sceneRev = 0;
  protected readonly rng: Rng;
  readonly p: Record<string, number>;
  protected t = 0;
  protected epoch = 0;
  constructor(
    readonly world: SystemId,
    defs: ParamDef[],
    readonly o: EngineOptions,
  ) {
    this.rng = new Rng(o.seed);
    this.p = readParams(defs, o.params);
  }
  abstract tick(): void;
  abstract frame(): Frame;
  abstract scene(): unknown;
  set(id: string, v: number) {
    this.p[id] = v;
  }
  input(_: SimInput) {}
  save(): BrainData {
    return { v: 1, world: this.world, score: 0, generation: 0, params: { ...this.p }, scene: this.scene(), data: {} };
  }
  protected base(hud: Record<string, number>): Frame {
    return { epoch: this.epoch, t: this.t, hud, sel: -1, net: null };
  }
}

/** The last results, for a median and a slow tail that follow what happens now. */
export class Recent {
  private v: number[] = [];
  constructor(private max = 200) {}
  add(x: number) {
    this.v.push(x);
    if (this.v.length > this.max) this.v.shift();
  }
  get n() {
    return this.v.length;
  }
  mean() {
    return this.v.length ? this.v.reduce((s, x) => s + x, 0) / this.v.length : 0;
  }
  at(q: number) {
    if (!this.v.length) return 0;
    const s = [...this.v].sort((a, b) => a - b);
    return s[Math.floor(q * (s.length - 1))]!;
  }
  clear() {
    this.v = [];
  }
}
/** People shown in fixed places: a place is free when `x` is not a number. */
export const poisson = (rng: Rng, mean: number) => {
  const l = Math.exp(-mean);
  let k = 0;
  let q = rng.next();
  while (q > l) ((q *= rng.next()), k++);
  return k;
};
