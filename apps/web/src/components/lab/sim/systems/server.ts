import { type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { poisson, Recent, System } from "./kit";

/** Requests at the door of a server: who serves them, how long they wait. */
export const SEATS = 260;
export const BOX = { w: 960, h: 600 };
const MAX = 12;
const LINE = 14;
export interface ServerFrame extends Frame {
  /** Places of the requests; `id` tells when another one took the place. */
  x: Float32Array;
  y: Float32Array;
  id: Uint32Array;
  /** 0 nobody, 1 waiting, 2 served, 3 leaving, 4 turned away. */
  s: Uint8Array;
  wait: Float32Array;
  /** Per desk: 0 closed, 1 open, 2 broken; length of its line; share of time busy. */
  desk: Uint8Array;
  line: Uint8Array;
  busy: Float32Array;
}
/** Mean wait before being served when `c` desks share one line (Erlang C), in seconds. */
export function erlang(rate: number, service: number, c: number): number {
  const a = rate * service;
  if (a >= c) return Infinity;
  let term = 1;
  let sum = 1;
  for (let k = 1; k < c; k++) ((term *= a / k), (sum += term));
  const last = (term * a) / c / (1 - a / c);
  return ((last / (sum + last)) * service) / (c - a);
}
export const deskAt = (i: number): [number, number] => [430 + (i % 2) * 260, 60 + Math.floor(i / 2) * 96];

export class Server extends System {
  private x = new Float32Array(SEATS);
  private y = new Float32Array(SEATS);
  private id = new Uint32Array(SEATS);
  private s = new Uint8Array(SEATS);
  private at = new Uint8Array(SEATS);
  private came = new Float64Array(SEATS);
  private need = new Float32Array(SEATS);
  private lines: number[][] = Array.from({ length: MAX }, () => []);
  private desk = new Uint8Array(MAX);
  private busy = new Float32Array(MAX);
  private next = 1;
  private turn = 0;
  private all = new Recent(400);
  private waits = new Recent(400);
  private refused = 0;
  private arrived = 0;
  private scaleAt = 0;
  private sumWait = 0;
  private served = 0;
  private burstEnd = 0;
  constructor(o: EngineOptions) {
    super("serveur", SYSTEM.serveur.params, o);
    this.desk.fill(1, 0, this.p.servers);
  }
  private open() {
    const l: number[] = [];
    for (let i = 0; i < MAX; i++) if (this.desk[i] === 1) l.push(i);
    return l;
  }
  private choose(): number {
    const l = this.open();
    if (!l.length) return -1;
    const { rng, lines } = this;
    const at = (i: number) => l[i % l.length]!;
    switch (this.p.policy) {
      case 0:
        return at(rng.int(l.length));
      case 1:
        return at(this.turn++);
      case 2: {
        const a = at(rng.int(l.length));
        const b = at(rng.int(l.length));
        return lines[a]!.length <= lines[b]!.length ? a : b;
      }
      default:
        return l.reduce((a, b) => (lines[b]!.length < lines[a]!.length ? b : a));
    }
  }
  /** Requests a second at this moment: a slow swell, and a rush when asked. */
  private rate() {
    return this.p.rate! * (1 + this.p.swell! * Math.sin(this.t / 14)) * (this.t < this.burstEnd ? 3 : 1);
  }
  tick() {
    const { rng, dt, x, y, s, lines, desk } = this;
    this.t += dt;
    for (let k = poisson(rng, this.rate() * dt); k > 0; k--) {
      const q = s.indexOf(0);
      if (q < 0) break;
      this.arrived++;
      this.id[q] = this.next++;
      x[q] = -10;
      y[q] = 300 + rng.range(-60, 60);
      this.came[q] = this.t;
      const d = this.choose();
      if (d < 0 || lines[d]!.length >= LINE) ((s[q] = 4), this.refused++);
      else {
        s[q] = 1;
        this.at[q] = d;
        // Most requests are short, a few are long.
        this.need[q] = -Math.log(1 - rng.next()) * this.p.work!;
        lines[d]!.push(q);
      }
    }
    for (let d = 0; d < MAX; d++) {
      const l = lines[d]!;
      const q = l[0];
      const on = q !== undefined && desk[d] === 1;
      this.busy[d]! += ((on ? 1 : 0) - this.busy[d]!) * dt * 0.35;
      if (!on) continue;
      if (s[q] === 1) {
        s[q] = 2;
        const w = this.t - this.came[q]!;
        this.waits.add(w);
        this.sumWait += w;
        this.served++;
      }
      this.need[q]! -= dt;
      if (this.need[q]! <= 0) {
        s[q] = 3;
        this.all.add(this.t - this.came[q]!);
        l.shift();
      }
      if (desk[d] === 1 && !this.isWanted(d) && !l.length) desk[d] = 0;
    }
    // They walk to their place; the count above does not wait for their legs.
    for (let q = 0; q < SEATS; q++) {
      if (!s[q]) continue;
      let gx = 990;
      let gy = y[q]!;
      if (s[q] === 4) ((gx = -30), (gy = 590));
      else if (s[q]! < 3) {
        const [dx, dy] = deskAt(this.at[q]!);
        const place = lines[this.at[q]!]!.indexOf(q);
        gx = dx - 34 - place * 15;
        gy = dy + 40;
      }
      const d = Math.hypot(gx - x[q]!, gy - y[q]!);
      const v = Math.max(420 * dt, d * dt * 7);
      if (d <= v) ((x[q] = gx), (y[q] = gy));
      else ((x[q]! += ((gx - x[q]!) / d) * v), (y[q]! += ((gy - y[q]!) / d) * v));
      if ((s[q] === 3 && x[q]! > 970) || (s[q] === 4 && x[q]! < -20)) s[q] = 0;
    }
    if (this.p.auto && this.t - this.scaleAt > 2.5) this.scale();
    if (Math.round(this.t / dt) % 30 === 0) {
      const h = this.hud();
      this.series.push(this.t, { p50: h.p50!, p95: h.p95!, rate: this.rate(), servers: h.servers!, load: h.load!, wait: h.wait! });
    }
  }
  private want = 0;
  private isWanted(d: number) {
    return !this.p.auto || d < this.want;
  }
  /** One more desk when they are busy, one less when they rest: what an autoscaler does. */
  private scale() {
    const l = this.open();
    this.scaleAt = this.t;
    if (!l.length) return void ((this.desk[0] = 1), (this.want = 1));
    const load = l.reduce((a, d) => a + this.busy[d]!, 0) / l.length;
    const queue = l.reduce((a, d) => a + this.lines[d]!.length, 0) / l.length;
    this.want = Math.max(this.want, l.length);
    if ((load > 0.75 || queue > 3) && l.length < MAX) {
      const d = this.desk.indexOf(0);
      if (d >= 0) ((this.desk[d] = 1), (this.want = Math.max(this.want, d + 1)));
    } else if (load < 0.4 && l.length > 1) this.want = l.at(-1)!;
  }
  override set(id: string, v: number) {
    super.set(id, v);
    if (id === "servers") for (let d = 0; d < MAX; d++) if (d < v) this.desk[d] ||= 1; else this.close(d, 0);
    if (id === "auto") this.want = this.open().length;
  }
  private close(d: number, how: 0 | 2) {
    this.desk[d] = how;
    for (const q of this.lines[d]!.splice(0)) {
      const to = this.choose();
      if (to < 0 || this.lines[to]!.length >= LINE) ((this.s[q] = 4), this.refused++);
      else ((this.s[q] = 1), (this.at[q] = to), this.lines[to]!.push(q));
    }
  }
  override input(m: SimInput) {
    if (m.type === "rush") this.burstEnd = this.t + 8;
    if (m.type !== "break" || m.x === undefined || m.y === undefined) return;
    for (let d = 0; d < MAX; d++) {
      const [dx, dy] = deskAt(d);
      if (this.desk[d] && Math.abs(m.x - dx) < 60 && Math.abs(m.y - dy - 20) < 46) return void (this.desk[d] === 2 ? (this.desk[d] = 1) : this.close(d, 2));
    }
  }
  private hud() {
    const l = this.open();
    const load = l.length ? l.reduce((a, d) => a + this.busy[d]!, 0) / l.length : 0;
    const theory = erlang(this.p.rate!, this.p.work!, Math.max(1, l.length));
    return { rate: this.rate(), servers: l.length, load: load * 100, p50: this.all.at(0.5), p95: this.all.at(0.95), wait: this.served ? this.sumWait / this.served : 0, theory: Number.isFinite(theory) ? theory : -1, refused: this.arrived ? (this.refused / this.arrived) * 100 : 0 };
  }
  scene() {
    return {};
  }
  frame(): ServerFrame {
    return { ...this.base(this.hud()), x: this.x.slice(), y: this.y.slice(), id: this.id.slice(), s: this.s.slice(), wait: Float32Array.from(this.came, (c) => this.t - c), desk: this.desk.slice(), line: Uint8Array.from(this.lines, (l) => l.length), busy: this.busy.slice() };
  }
}
