import { type EngineOptions, type Frame, type SimInput } from "../core";
import { randomWeights, weightCount } from "../nn";
import { SYSTEM } from "./defs";
import { System } from "./kit";

/** A small network learns to colour a sheet from a few dots. Every weight is corrected by hand here: no library. */
export const FW = 64;
export const FH = 40;
export interface NeuronsFrame extends Frame {
  /** What it answers everywhere, -127 (blue) to 127 (red). */
  field: Int8Array;
  px: Float32Array;
  py: Float32Array;
  /** 1 red, -1 blue; twice as much for those kept for the exam. */
  pc: Int8Array;
}

export class Neurons extends System {
  private sizes: number[] = [];
  private w: Float32Array = new Float32Array(0);
  private m = new Float32Array(0);
  private v = new Float32Array(0);
  private g = new Float32Array(0);
  private acts = new Float32Array(0);
  private err = new Float32Array(0);
  private offs: number[] = [];
  private pts: { x: number; y: number; c: number; exam: boolean }[] = [];
  private steps = 0;
  private field = new Int8Array(FW * FH);
  private res = { loss: 1, train: 50, exam: 50 };
  constructor(o: EngineOptions) {
    super("neurones", SYSTEM.neurones.params, o);
    const s = o.scene as { pts?: Neurons["pts"] } | undefined;
    if (s?.pts?.length) this.pts = s.pts;
    else this.sow();
    this.begin();
    this.judge();
  }
  private sow() {
    const { rng, p } = this;
    this.pts = [];
    if (p.drawing === 3) return;
    for (let i = 0; i < 240; i++) {
      const c = i % 2 ? 1 : -1;
      const u = rng.next();
      let x = 0;
      let y = 0;
      if (p.drawing === 0) {
        const a = Math.PI * u;
        [x, y] = c > 0 ? [Math.cos(a) * 0.62 - 0.3, Math.sin(a) * 0.62 - 0.2] : [0.3 - Math.cos(a) * 0.62, 0.25 - Math.sin(a) * 0.62];
      } else if (p.drawing === 1) {
        const r = c > 0 ? 0.32 * Math.sqrt(u) : 0.55 + 0.25 * u;
        const a = rng.range(0, 6.283);
        [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
      } else {
        const a = 0.6 + u * 8;
        const r = 0.1 + (a / 8.6) * 0.75;
        [x, y] = [Math.cos(a + (c > 0 ? Math.PI : 0)) * r, Math.sin(a + (c > 0 ? Math.PI : 0)) * r];
      }
      this.pts.push({ x: x + rng.gauss() * p.noise! * 0.3, y: y + rng.gauss() * p.noise! * 0.3, c, exam: i % 10 < 3 });
    }
  }
  private begin() {
    this.sizes = [2, ...Array.from({ length: this.p.layers! }, () => this.p.width!), 1];
    const n = weightCount(this.sizes);
    this.w = randomWeights(this.sizes, this.rng, 0.8);
    this.m = new Float32Array(n);
    this.v = new Float32Array(n);
    this.g = new Float32Array(n);
    let o = 0;
    this.offs = this.sizes.map((s) => ((o += s), o - s));
    this.acts = new Float32Array(o);
    this.err = new Float32Array(o);
    this.steps = 0;
  }
  private pass(x: number, y: number) {
    const { acts, w, sizes, offs } = this;
    acts[0] = x * 2;
    acts[1] = y * 2;
    let k = 0;
    for (let l = 1; l < sizes.length; l++)
      for (let j = 0; j < sizes[l]!; j++) {
        let s = w[k++]!;
        for (let i = 0; i < sizes[l - 1]!; i++) s += w[k++]! * acts[offs[l - 1]! + i]!;
        acts[offs[l]! + j] = Math.tanh(s);
      }
    return acts[acts.length - 1]!;
  }
  /** The error goes back from the answer to each weight: the chain rule, layer by layer. */
  private back(c: number) {
    const { acts, err, sizes, offs, w, g } = this;
    err.fill(0);
    const last = acts.length - 1;
    err[last] = (acts[last]! - c) * (1 - acts[last]! ** 2);
    let end = w.length;
    for (let l = sizes.length - 1; l > 0; l--) {
      const n = sizes[l - 1]!;
      end -= sizes[l]! * (n + 1);
      let k = end;
      for (let j = 0; j < sizes[l]!; j++) {
        const e = err[offs[l]! + j]!;
        g[k++]! += e;
        for (let i = 0; i < n; i++) {
          err[offs[l - 1]! + i]! += e * w[k]!;
          g[k++]! += e * acts[offs[l - 1]! + i]!;
        }
      }
      for (let i = 0; i < n; i++) err[offs[l - 1]! + i]! *= 1 - acts[offs[l - 1]! + i]! ** 2;
    }
  }
  tick() {
    this.t += this.dt;
    const learn = this.pts.filter((p) => !p.exam);
    if (learn.length < 4) return;
    for (let r = 0; r < 4; r++) {
      this.g.fill(0);
      for (let b = 0; b < 16; b++) {
        const p = learn[this.rng.int(learn.length)]!;
        this.pass(p.x, p.y);
        this.back(p.c);
      }
      this.steps++;
      const lr = 0.003 * this.p.rate!;
      const a = 1 - 0.9 ** this.steps;
      const c = 1 - 0.999 ** this.steps;
      for (let k = 0; k < this.w.length; k++) {
        const q = this.g[k]! / 16;
        this.m[k]! += (q - this.m[k]!) * 0.1;
        this.v[k]! += (q * q - this.v[k]!) * 0.001;
        this.w[k]! -= (lr * (this.m[k]! / a)) / (Math.sqrt(this.v[k]! / c) + 1e-7);
      }
    }
    if (Math.round(this.t / this.dt) % 6 === 0) this.judge();
  }
  private judge() {
    let loss = 0;
    const good = [0, 0];
    const all = [0, 0];
    for (const p of this.pts) {
      const o = this.pass(p.x, p.y);
      const k = p.exam ? 1 : 0;
      all[k]!++;
      if (o * p.c > 0) good[k]!++;
      if (!p.exam) loss += (o - p.c) ** 2 / 2;
    }
    this.res = { loss: loss / Math.max(1, all[0]!), train: (good[0]! / Math.max(1, all[0]!)) * 100, exam: (good[1]! / Math.max(1, all[1]!)) * 100 };
    for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) this.field[j * FW + i] = this.pass(((i + 0.5) / FW) * 2.4 - 1.2, (((j + 0.5) / FH) * 2 - 1) * 0.95) * 127;
    this.series.push(this.steps / 100, { loss: this.res.loss * 100, train: this.res.train, exam: this.res.exam });
  }
  override input(m: SimInput) {
    if (m.type === "forget") return (this.begin(), this.judge());
    if (m.type === "clear") return void ((this.pts = []), this.sceneRev++);
    if (m.type !== "dot" || m.x === undefined || m.y === undefined || this.pts.length > 700) return;
    this.pts.push({ x: (m.x / 960) * 2.4 - 1.2, y: ((m.y / 600) * 2 - 1) * 0.95, c: m.value as number, exam: this.pts.length % 10 < 3 });
    this.sceneRev++;
  }
  scene() {
    return { pts: this.pts };
  }
  frame(): NeuronsFrame {
    const { pts } = this;
    return {
      ...this.base({ steps: this.steps, loss: this.res.loss * 100, train: this.res.train, exam: this.res.exam, weights: this.w.length }),
      net: { sizes: this.sizes, acts: this.acts.slice(), weights: this.w.slice(), inputs: ["across", "down"], outputs: ["colour"] },
      field: this.field.slice(),
      px: Float32Array.from(pts, (p) => ((p.x + 1.2) / 2.4) * 960),
      py: Float32Array.from(pts, (p) => ((p.y / 0.95 + 1) / 2) * 600),
      pc: Int8Array.from(pts, (p) => p.c * (p.exam ? 2 : 1)),
    };
  }
}
