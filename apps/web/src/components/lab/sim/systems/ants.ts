import { clamp, TAU, wrap, type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { Recent, System } from "./kit";

/** Ants and what they leave on the ground: nobody knows the way, the ground remembers it. */
export const AW = 120;
export const AH = 75;
export const CELL = 8;
export const NEST: [number, number] = [120, 300];
const FOOD: [number, number] = [840, 300];
const N = AW * AH;

export interface AntsScene {
  walls: Uint8Array;
}
export interface AntsFrame extends Frame {
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  load: Uint8Array;
  /** The two scents, 0 to 255, refreshed four times a second. */
  home: Uint8Array;
  trail: Uint8Array;
  food: Uint8Array;
  rev: number;
}

export class Ants extends System {
  private walls = new Uint8Array(N);
  private food = new Uint8Array(N);
  private home = new Float32Array(N);
  private trail = new Float32Array(N);
  private x = new Float32Array(600);
  private y = new Float32Array(600);
  private a = new Float32Array(600);
  private load = new Uint8Array(600);
  private age = new Float32Array(600);
  private brought = 0;
  private minute: number[] = [];
  private trips = new Recent(80);
  private short = new Recent(160);
  private shown = { home: new Uint8Array(N), trail: new Uint8Array(N), rev: 0 };
  constructor(o: EngineOptions) {
    super("fourmis", SYSTEM.fourmis.params, o);
    const given = (o.scene as AntsScene | undefined)?.walls;
    this.build(given?.length === N ? given : undefined);
    for (let i = 0; i < 600; i++) this.rest(i);
  }
  private rest(i: number) {
    [this.x[i], this.y[i]] = NEST;
    this.a[i] = this.rng.range(0, TAU);
    this.load[i] = 0;
    this.age[i] = 0;
  }
  private build(given?: Uint8Array) {
    const { walls } = this;
    const box = (x: number, y: number, w: number, h: number, v = 1) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < AW && j < AH) walls[j * AW + i] = v;
    };
    walls.fill(0);
    if (given) walls.set(given);
    else if (this.p.ground === 1) {
      // Two bridges over the same gap: the upper one is straight, the lower one goes around.
      box(34, 0, 52, AH);
      box(34, 29, 52, 6, 0);
      box(34, 40, 6, 30, 0);
      box(34, 64, 52, 6, 0);
      box(80, 40, 6, 30, 0);
    } else if (this.p.ground === 2) {
      box(38, 0, 3, 50);
      box(60, 24, 3, 51);
      box(82, 0, 3, 50);
    }
    box(0, 0, AW, 1);
    box(0, AH - 1, AW, 1);
    box(0, 0, 1, AH);
    box(AW - 1, 0, 1, AH);
    this.heap(FOOD[0], FOOD[1], 4);
    this.sceneRev++;
  }
  private heap(x: number, y: number, r: number) {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r && cx + i > 0 && cy + j > 0 && cx + i < AW - 1 && cy + j < AH - 1) this.food[(cy + j) * AW + cx + i] = 200;
  }
  private smell(f: Float32Array, x: number, y: number) {
    const i = Math.floor(x / CELL);
    const j = Math.floor(y / CELL);
    if (i < 0 || j < 0 || i >= AW || j >= AH) return -1;
    const k = j * AW + i;
    return this.walls[k] ? -1 : f[k]!;
  }
  tick() {
    const { x, y, a, load, age, rng, walls, food, home, trail, p } = this;
    const n = p.ants!;
    const fade = Math.exp(-this.dt * p.evaporation!);
    for (let k = 0; k < N; k++) ((home[k]! *= fade), (trail[k]! *= fade));
    for (let i = 0; i < n; i++) {
      age[i]! += this.dt;
      const f = load[i] ? home : trail;
      // Three sniffs ahead: left, front, right.
      let best = -1;
      let turn = 0;
      for (const d of [0, -0.6, 0.6]) {
        const s = this.smell(f, x[i]! + Math.cos(a[i]! + d) * 26, y[i]! + Math.sin(a[i]! + d) * 26) + this.smell(f, x[i]! + Math.cos(a[i]! + d) * 14, y[i]! + Math.sin(a[i]! + d) * 14);
        if (s > best * 1.05 + 1e-4) ((best = s), (turn = d));
      }
      if (rng.next() > p.wander! * 0.5) a[i]! += clamp(turn, -0.24, 0.24);
      a[i]! += rng.gauss() * (0.06 + p.wander! * 0.3);
      // Close to home, or to a heap, it is seen.
      const [gx, gy] = NEST;
      if (load[i] && Math.hypot(gx - x[i]!, gy - y[i]!) < 70) a[i]! += clamp(wrap(Math.atan2(gy - y[i]!, gx - x[i]!) - a[i]!), -0.4, 0.4);
      const nx = x[i]! + Math.cos(a[i]!) * 2.6;
      const ny = y[i]! + Math.sin(a[i]!) * 2.6;
      const k = Math.floor(ny / CELL) * AW + Math.floor(nx / CELL);
      if (walls[k]) {
        a[i]! += rng.range(1.2, 2.6) * (rng.next() < 0.5 ? -1 : 1);
        continue;
      }
      if (p.ground === 1 && nx > 480 !== x[i]! > 480) this.short.add(ny < 312 ? 1 : 0);
      x[i] = nx;
      y[i] = ny;
      // What it leaves pales as it walks: the scent is strongest where the way back is short.
      const put = Math.exp(-age[i]! * 0.09) * 0.6;
      const g = load[i] ? trail : home;
      g[k] = Math.min(40, g[k]! + put);
      if (!load[i] && food[k]) {
        if (p.endless !== 1) food[k]!--;
        load[i] = 1;
        a[i]! += Math.PI;
        age[i] = 0;
      } else if (load[i] && Math.hypot(gx - nx, gy - ny) < 22) {
        this.trips.add(age[i]!);
        this.brought++;
        this.minute.push(this.t);
        load[i] = 0;
        a[i]! += Math.PI;
        age[i] = 0;
      } else if (age[i]! > 90) this.rest(i); // lost: it starts again from the nest
    }
    this.t += this.dt;
    const s = Math.round(this.t / this.dt);
    if (s % 8 === 0) {
      for (let k = 0; k < N; k++) ((this.shown.home[k] = Math.min(255, Math.sqrt(home[k]!) * 60)), (this.shown.trail[k] = Math.min(255, Math.sqrt(trail[k]!) * 60)));
      this.shown.rev++;
    }
    if (s % 60 === 0) {
      while (this.minute.length && this.minute[0]! < this.t - 60) this.minute.shift();
      const h = this.hud();
      this.series.push(this.t, { rate: h.rate!, trip: h.trip!, short: h.short! });
    }
  }
  private hud() {
    return { food: this.brought, rate: Math.round((this.minute.length * 60) / Math.max(10, Math.min(60, this.t))), trip: this.trips.mean(), short: this.short.mean() * 100, bridges: this.p.ground === 1 ? 1 : 0 };
  }
  override set(id: string, v: number) {
    super.set(id, v);
    if (id !== "ground") return;
    this.home.fill(0);
    this.trail.fill(0);
    this.food.fill(0);
    this.build();
    for (let i = 0; i < 600; i++) this.rest(i);
    this.epoch++;
  }
  override input(m: SimInput) {
    if (m.type === "wash") return (this.home.fill(0), this.trail.fill(0), void 0);
    if (m.x === undefined || m.y === undefined) return;
    if (m.type === "food") return this.heap(m.x, m.y, 3);
    if (m.type !== "wall") return;
    const cx = Math.floor(m.x / CELL);
    const cy = Math.floor(m.y / CELL);
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [q, r] = [cx + i, cy + j];
        if (q < 1 || r < 1 || q >= AW - 1 || r >= AH - 1 || Math.hypot(q * CELL - NEST[0], r * CELL - NEST[1]) < 40) continue;
        const k = r * AW + q;
        this.walls[k] = m.value ? 1 : 0;
        if (m.value) ((this.food[k] = 0), (this.home[k] = 0), (this.trail[k] = 0));
      }
    for (let i = 0; i < 600; i++) if (this.walls[Math.floor(this.y[i]! / CELL) * AW + Math.floor(this.x[i]! / CELL)]) this.rest(i);
    this.sceneRev++;
  }
  scene(): AntsScene {
    return { walls: this.walls.slice() };
  }
  frame(): AntsFrame {
    const n = this.p.ants!;
    return { ...this.base(this.hud()), x: this.x.slice(0, n), y: this.y.slice(0, n), a: this.a.slice(0, n), load: this.load.slice(0, n), home: this.shown.home, trail: this.shown.trail, food: this.food.slice(), rev: this.shown.rev };
  }
}
