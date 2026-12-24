import { TAU, type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { System } from "./kit";

/** An illness in a town of people who walk. A day lasts two seconds. */
export const EW = 960;
export const EH = 600;
const DAY = 2;
const REACH = 17;
export interface EpidemicFrame extends Frame {
  x: Float32Array;
  y: Float32Array;
  /** 0 healthy, 1 ill, 2 recovered, 3 vaccinated, 4 ill and kept apart. */
  s: Uint8Array;
  home: Uint8Array;
}

export class Epidemic extends System {
  private n: number;
  private x: Float32Array;
  private y: Float32Array;
  private a: Float32Array;
  private s: Uint8Array;
  private since: Float32Array;
  private gave: Uint16Array;
  private home: Uint8Array;
  private peak = 0;
  private ever = 0;
  private r: number[] = [];
  private over = false;
  constructor(o: EngineOptions) {
    super("epidemie", SYSTEM.epidemie.params, o);
    const n = (this.n = this.p.people!);
    this.x = Float32Array.from({ length: n }, () => this.rng.range(20, EW - 20));
    this.y = Float32Array.from({ length: n }, () => this.rng.range(30, EH - 10));
    this.a = Float32Array.from({ length: n }, () => this.rng.range(0, TAU));
    this.s = new Uint8Array(n);
    this.since = new Float32Array(n);
    this.gave = new Uint16Array(n);
    this.home = Uint8Array.from({ length: n }, () => (this.rng.next() < this.p.home! ? 1 : 0));
    this.vaccinate(this.p.vaccinated!);
    for (let i = 0; i < 3; i++) this.fall();
  }
  private vaccinate(share: number) {
    const order = this.rng.shuffle([...this.s.keys()].filter((i) => this.s[i] === 0));
    for (const i of order.slice(0, Math.round(share * this.n))) this.s[i] = 3;
  }
  private fall(x?: number, y?: number) {
    let who = -1;
    let near = Infinity;
    const start = this.rng.int(this.n);
    for (let k = 0; k < this.n; k++) {
      const i = (start + k) % this.n;
      if (this.s[i]) continue;
      const d = x === undefined ? 0 : Math.hypot(this.x[i]! - x, this.y[i]! - y!);
      if (d < near) ((near = d), (who = i));
      if (x === undefined) break;
    }
    if (who < 0) return;
    this.s[who] = 1;
    this.since[who] = this.t;
    this.ever++;
    this.over = false;
  }
  tick() {
    const { n, x, y, a, s, rng, p, home } = this;
    for (let i = 0; i < n; i++) {
      if (home[i] || s[i] === 4) continue;
      a[i]! += rng.gauss() * 0.16;
      x[i]! += Math.cos(a[i]!) * p.moves! * 34 * this.dt;
      y[i]! += Math.sin(a[i]!) * p.moves! * 34 * this.dt;
      if (x[i]! < 14 || x[i]! > EW - 14 || y[i]! < 26 || y[i]! > EH - 6) {
        x[i] = Math.min(EW - 14, Math.max(14, x[i]!));
        y[i] = Math.min(EH - 6, Math.max(26, y[i]!));
        a[i] = Math.atan2(EH / 2 - y[i]!, EW / 2 - x[i]!) + rng.gauss() * 0.7;
      }
    }
    // Chance of catching it during this instant next to somebody ill.
    const risk = 1 - Math.exp((-p.contagion! * this.dt) / DAY);
    for (let i = 0; i < n; i++) {
      if (s[i] !== 1 && s[i] !== 4) continue;
      const days = (this.t - this.since[i]!) / DAY;
      if (days > p.length!) {
        s[i] = 2;
        this.r.push(this.gave[i]!);
        if (this.r.length > 40) this.r.shift();
        continue;
      }
      if (s[i] === 4) continue;
      if (days > 2 && p.apart! > 0 && this.gave[i]! < 9999 && this.decided(i)) {
        s[i] = 4;
        continue;
      }
      for (let j = 0; j < n; j++) {
        if (s[j] || Math.abs(x[j]! - x[i]!) > REACH || Math.abs(y[j]! - y[i]!) > REACH || Math.hypot(x[j]! - x[i]!, y[j]! - y[i]!) > REACH || rng.next() > risk) continue;
        s[j] = 1;
        this.since[j] = this.t;
        this.gave[i]!++;
        this.ever++;
      }
    }
    this.t += this.dt;
    const ill = this.count(1) + this.count(4);
    this.peak = Math.max(this.peak, ill);
    const step = Math.round(this.t / this.dt);
    if (step % 15 === 0 && !this.over) {
      this.series.push(this.t / DAY, { healthy: (this.count(0) / n) * 100, ill: (ill / n) * 100, safe: ((this.count(2) + this.count(3)) / n) * 100 });
      if (!ill) this.over = true;
    }
  }
  /** Whether this one stays apart once it knows: always the same answer. */
  private decided(i: number) {
    return ((i * 7919) % 1000) / 1000 < this.p.apart!;
  }
  private count(k: number) {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.s[i] === k) c++;
    return c;
  }
  override input(m: SimInput) {
    if (m.type === "ill") this.fall(m.x, m.y);
    else if (m.type === "vaccine") this.vaccinate(0.1);
  }
  scene() {
    return {};
  }
  frame(): EpidemicFrame {
    const h = { day: this.t / DAY, ill: this.count(1) + this.count(4), healthy: this.count(0), ever: (this.ever / this.n) * 100, peak: (this.peak / this.n) * 100, r: this.r.length ? this.r.reduce((a, b) => a + b, 0) / this.r.length : 0, over: this.over ? 1 : 0 };
    return { ...this.base(h), x: this.x.slice(), y: this.y.slice(), s: this.s.slice(), home: this.home };
  }
}
