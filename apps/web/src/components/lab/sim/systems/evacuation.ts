import { Series, type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { System } from "./kit";

/** Everybody leaves a building. One square is half a metre. */
export const VW = 60;
export const VH = 38;
export const SQ = 16;
const N = VW * VH;
const BODY = 5.4;
/** 0 floor, 1 wall, 2 exit. */
export interface EvacScene {
  plan: Uint8Array;
}
export interface EvacFrame extends Frame {
  x: Float32Array;
  y: Float32Array;
  /** 0 out, 1 walking, 2 stuck. */
  s: Uint8Array;
  /** Where people waited, 0 to 255. */
  jam: Uint8Array;
}

function plans(kind: number): Uint8Array {
  const g = new Uint8Array(N);
  const box = (x: number, y: number, w: number, h: number, v = 1) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j * VW + i] = v;
  };
  box(0, 0, VW, 1);
  box(0, VH - 1, VW, 1);
  box(0, 0, 1, VH);
  box(VW - 1, 0, 1, VH);
  if (kind === 0) {
    // Offices on both sides of a corridor.
    box(0, 14, VW, 1);
    box(0, 23, VW, 1);
    for (let k = 1; k < 5; k++) (box(k * 12, 0, 1, 15), box(k * 12, 23, 1, 15));
    for (let k = 0; k < 5; k++) (box(k * 12 + 5, 14, 2, 1, 0), box(k * 12 + 5, 23, 2, 1, 0));
    box(0, 17, 1, 3, 2);
    box(VW - 1, 17, 1, 3, 2);
  } else if (kind === 1) {
    // A lecture hall: rows of seats, two doors at the back.
    for (let r = 0; r < 9; r++) (box(6, 6 + r * 3, 21, 1), box(33, 6 + r * 3, 21, 1));
    box(4, VH - 1, 3, 1, 2);
    box(VW - 7, VH - 1, 3, 1, 2);
  } else box(VW - 1, 17, 1, 3, 2);
  return g;
}

export class Evacuation extends System {
  private plan: Uint8Array;
  private far = new Float32Array(N);
  private n = 0;
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private s = new Uint8Array(0);
  private jam = new Float32Array(N);
  private grid: number[][] = Array.from({ length: N }, () => []);
  private clock = 0;
  private pause = 0;
  private last = { t95: 0, all: 0 };
  private dense = 0;
  private half = 0;
  constructor(o: EngineOptions) {
    super("evacuation", SYSTEM.evacuation.params, o);
    const given = (o.scene as EvacScene | undefined)?.plan;
    this.plan = given?.length === N ? given.slice() : plans(this.p.plan!);
    this.start();
  }
  /** Steps to the nearest exit from every square, walls going around. */
  private measure() {
    const { far, plan } = this;
    far.fill(Infinity);
    const heap: number[][] = [[]];
    for (let k = 0; k < N; k++) if (plan[k] === 2) ((far[k] = 0), heap[0]!.push(k));
    // Distances counted in tenths: a list per tenth is enough of a queue.
    for (let d = 0; d < heap.length; d++)
      for (const k of heap[d] ?? []) {
        if (Math.round(far[k]! * 10) !== d) continue;
        const i = k % VW;
        const j = (k / VW) | 0;
        for (let q = -1; q <= 1; q++)
          for (let r = -1; r <= 1; r++) {
            const a = i + q;
            const b = j + r;
            if ((!q && !r) || a < 0 || b < 0 || a >= VW || b >= VH) continue;
            const m = b * VW + a;
            if (plan[m] === 1 || (q && r && (plan[j * VW + a] === 1 || plan[b * VW + i] === 1))) continue;
            const v = d / 10 + (q && r ? 1.4 : 1);
            if (v < far[m]! - 0.05) ((far[m] = v), (heap[Math.round(v * 10)] ??= []).push(m));
          }
      }
  }
  private start() {
    this.measure();
    this.n = this.p.people!;
    const free: number[] = [];
    for (let k = 0; k < N; k++) if (!this.plan[k] && this.far[k]! < Infinity && this.far[k]! > 4) free.push(k);
    this.rng.shuffle(free);
    this.n = Math.min(this.n, free.length * 2);
    this.x = Float32Array.from({ length: this.n }, (_, i) => ((free[i % free.length]! % VW) + this.rng.range(0.3, 0.7)) * SQ);
    this.y = Float32Array.from({ length: this.n }, (_, i) => (((free[i % free.length]! / VW) | 0) + this.rng.range(0.3, 0.7)) * SQ);
    this.s = new Uint8Array(this.n).fill(1);
    this.jam.fill(0);
    this.clock = 0;
    this.half = 0;
    this.dense = 0;
    this.pause = 0;
    this.series = new Series(900);
    this.epoch++;
    this.sceneRev++;
  }
  private wall(x: number, y: number) {
    const i = Math.floor(x / SQ);
    const j = Math.floor(y / SQ);
    return i < 0 || j < 0 || i >= VW || j >= VH || this.plan[j * VW + i] === 1;
  }
  tick() {
    const { n, x, y, s, far, grid, p } = this;
    this.t += this.dt;
    let left = 0;
    for (const c of grid) c.length = 0;
    for (let i = 0; i < n; i++) if (s[i]) (left++, grid[Math.floor(y[i]! / SQ) * VW + Math.floor(x[i]! / SQ)]!.push(i));
    if (!left) {
      if (!this.pause) ((this.pause = this.t), (this.last.all = this.clock));
      else if (this.t - this.pause > 4) this.start();
      return;
    }
    this.clock += this.dt;
    const pace = p.speed! * SQ * 2 * this.dt; // metres a second
    let most = 0;
    for (let i = 0; i < n; i++) {
      if (!s[i]) continue;
      const ci = Math.floor(x[i]! / SQ);
      const cj = Math.floor(y[i]! / SQ);
      const k = cj * VW + ci;
      if (this.plan[k] === 2) {
        s[i] = 0;
        continue;
      }
      // Down the slope of the distances, towards the best square around.
      let gx = 0;
      let gy = 0;
      let best = far[k]!;
      let crowd = 0;
      let px = 0;
      let py = 0;
      for (let q = -1; q <= 1; q++)
        for (let r = -1; r <= 1; r++) {
          const a = ci + q;
          const b = cj + r;
          if (a < 0 || b < 0 || a >= VW || b >= VH) continue;
          const m = b * VW + a;
          if (far[m]! < best && !(q && r && (this.plan[cj * VW + a] === 1 || this.plan[b * VW + ci] === 1))) ((best = far[m]!), (gx = (a + 0.5) * SQ - x[i]!), (gy = (b + 0.5) * SQ - y[i]!));
          for (const o of grid[m]!) {
            if (o === i) continue;
            const dx = x[i]! - x[o]!;
            const dy = y[i]! - y[o]!;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d < 24) crowd++;
            if (d < BODY * 2) ((px += (dx / d) * (BODY * 2 - d) * 0.5), (py += (dy / d) * (BODY * 2 - d) * 0.5));
          }
        }
      most = Math.max(most, crowd);
      const d = Math.hypot(gx, gy) || 1;
      // In a crowd one walks more slowly.
      const slow = Math.max(0.12, 1 - crowd * 0.085);
      let vx = (gx / d) * pace * slow + px;
      let vy = (gy / d) * pace * slow + py;
      const v = Math.hypot(vx, vy);
      const top = pace * 1.6;
      if (v > top) ((vx *= top / v), (vy *= top / v));
      if (!this.wall(x[i]! + vx, y[i]!)) x[i]! += vx;
      if (!this.wall(x[i]!, y[i]! + vy)) y[i]! += vy;
      const stuck = Math.hypot(vx, vy) < pace * 0.35;
      s[i] = stuck ? 2 : 1;
      if (stuck) this.jam[k]! += this.dt;
    }
    this.dense = Math.max(this.dense * 0.995, most);
    if (!this.half && left <= n * 0.05) ((this.half = this.clock), (this.last.t95 = this.clock));
    if (Math.round(this.t / this.dt) % 10 === 0) this.series.push(this.clock, { inside: left });
  }
  override input(m: SimInput) {
    if (m.type === "again") return this.start();
    if (m.x === undefined || m.y === undefined || !["wall", "floor", "exit"].includes(m.type)) return;
    const i = Math.floor(m.x / SQ);
    const j = Math.floor(m.y / SQ);
    if (i < 0 || j < 0 || i >= VW || j >= VH) return;
    const edge = !i || !j || i === VW - 1 || j === VH - 1;
    const v = m.type === "exit" ? 2 : m.type === "wall" || edge ? 1 : 0;
    const k = j * VW + i;
    // The last exit cannot be walled up.
    if (this.plan[k] === 2 && v !== 2 && this.plan.reduce((c, q) => c + (q === 2 ? 1 : 0), 0) === 1) return;
    this.plan[k] = v;
    if (v === 1) for (let q = 0; q < this.n; q++) if (this.s[q] && this.wall(this.x[q]!, this.y[q]!)) this.s[q] = 0;
    this.measure();
    // Those who are shut in are not counted.
    for (let q = 0; q < this.n; q++) if (this.s[q] && this.far[Math.floor(this.y[q]! / SQ) * VW + Math.floor(this.x[q]! / SQ)] === Infinity) this.s[q] = 0;
    this.sceneRev++;
  }
  scene(): EvacScene {
    return { plan: this.plan.slice() };
  }
  frame(): EvacFrame {
    let left = 0;
    for (const v of this.s) left += v ? 1 : 0;
    const jam = Uint8Array.from(this.jam, (v) => Math.min(255, v * 22));
    return { ...this.base({ left, total: this.n, clock: this.clock, t95: this.last.t95, all: this.last.all, dense: this.dense }), x: this.x.slice(), y: this.y.slice(), s: this.s.slice(), jam };
  }
}
