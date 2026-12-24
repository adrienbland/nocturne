import { type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { poisson, Recent, System } from "./kit";

/** Messages carried from house to house. Each house only knows its neighbours, and what they say. */
export const HOUSES = 16;
const FAR = 99;
const QUEUE = 14;
const SPEED = 260;
const EVERY = 0.16; // one message leaves at a time
export interface NetScene {
  nodes: [number, number][];
  links: [number, number][];
}
export interface NetFrame extends Frame {
  /** Messengers: link, direction, how far along (0 to 1), where they go. */
  runs: Float32Array;
  down: Uint8Array;
  cut: Uint8Array;
  queue: Uint8Array;
}
interface Message {
  to: number;
  born: number;
  hops: number;
  from: number;
  asked: number;
}

export class Network extends System {
  private nodes: [number, number][] = [];
  private links: [number, number][] = [];
  private near: { to: number; link: number }[][] = [];
  private down = new Uint8Array(HOUSES);
  private cut: Uint8Array;
  /** What each house believes: time to each other house, through each neighbour. */
  private q: Float32Array[][] = [];
  private said: Float32Array[] = [];
  private lines: Message[][] = [];
  private free: number[] = [];
  private road: { m: Message; link: number; dir: number; k: number; len: number }[] = [];
  private ok = 0;
  private lost = 0;
  private lately: { t: number; ok: number }[] = [];
  private delay = new Recent(150);
  private hops = new Recent(150);
  private talk = 0;
  constructor(o: EngineOptions) {
    super("reseau", SYSTEM.reseau.params, o);
    // Houses on a shaken grid, each tied to its nearest ones: always in one piece.
    for (let i = 0; i < HOUSES; i++) this.nodes.push([120 + (i % 4) * 240 + this.rng.range(-55, 55), 85 + Math.floor(i / 4) * 145 + this.rng.range(-32, 32)]);
    const tie = (a: number, b: number) => !this.links.some(([p, q]) => (p === a && q === b) || (p === b && q === a)) && this.links.push([a, b]);
    for (let i = 0; i < HOUSES; i++) {
      if (i % 4 < 3 && this.rng.next() < 0.82) tie(i, i + 1);
      if (i < 12 && this.rng.next() < 0.82) tie(i, i + 4);
      if (i % 4 < 3 && i < 12 && this.rng.next() < 0.28) tie(i, i + 5);
    }
    for (;;) {
      const seen = this.reach(0);
      const out = this.nodes.findIndex((_, i) => !seen.has(i));
      if (out < 0) break;
      tie(out, [...seen].reduce((a, b) => (this.dist(out, a) <= this.dist(out, b) ? a : b)));
    }
    this.cut = new Uint8Array(this.links.length);
    this.near = this.nodes.map((_, i) => this.links.flatMap(([a, b], link) => (a === i ? [{ to: b, link }] : b === i ? [{ to: a, link }] : [])));
    this.lines = this.nodes.map(() => []);
    this.free = this.nodes.map(() => 0);
    this.learn();
  }
  private dist(a: number, b: number) {
    return Math.hypot(this.nodes[a]![0] - this.nodes[b]![0], this.nodes[a]![1] - this.nodes[b]![1]);
  }
  private reach(from: number) {
    const seen = new Set([from]);
    for (const a of seen) for (const [p, q] of this.links) if (p === a || q === a) seen.add(p === a ? q : p);
    return seen;
  }
  private alive(link: number) {
    const [a, b] = this.links[link]!;
    return !this.cut[link] && !this.down[a] && !this.down[b];
  }
  private cost(link: number) {
    const [a, b] = this.links[link]!;
    return this.dist(a, b) / SPEED + EVERY;
  }
  /** The table of the first day, exact. */
  private learn() {
    this.said = this.nodes.map((_, i) => Float32Array.from(this.nodes, (_, j) => (i === j ? 0 : FAR)));
    this.q = this.near.map((l) => l.map(() => new Float32Array(HOUSES).fill(FAR)));
    for (let k = 0; k < HOUSES; k++) this.exchange();
  }
  /** Everybody tells the neighbours how far everything is (Bellman and Ford). */
  private exchange() {
    const next = this.said.map((v) => v.slice());
    for (let i = 0; i < HOUSES; i++) {
      this.near[i]!.forEach(({ to, link }, n) => {
        for (let d = 0; d < HOUSES; d++) this.q[i]![n]![d] = this.alive(link) ? Math.min(FAR, this.cost(link) + this.said[to]![d]!) : FAR;
      });
      for (let d = 0; d < HOUSES; d++) next[i]![d] = d === i ? 0 : this.best(i, d).v;
    }
    this.said = next;
  }
  private best(i: number, d: number, not = -1) {
    let n = -1;
    let v = FAR;
    this.q[i]!.forEach((q, k) => q[d]! < v && (n < 0 || this.near[i]![k]!.to !== not) && ((v = q[d]!), (n = k)));
    return { n, v };
  }
  private lose() {
    this.lost++;
    this.lately.push({ t: this.t, ok: 0 });
  }
  private queue(i: number, m: Message) {
    if (this.down[i] || this.lines[i]!.length >= QUEUE || m.hops > 24) return this.lose();
    m.asked = this.t;
    this.lines[i]!.push(m);
  }
  tick() {
    const { rng, dt, p } = this;
    this.t += dt;
    for (let k = poisson(rng, p.traffic! * dt); k > 0; k--) {
      const from = rng.int(HOUSES);
      // Half of the messages go to the same house: the one everybody writes to.
      const to = rng.next() < p.focus! ? 15 : rng.int(HOUSES);
      if (from !== to && !this.down[from] && !this.down[to]) this.queue(from, { to, born: this.t, hops: 0, from: -1, asked: this.t });
    }
    if (p.routing === 1 && this.t - this.talk > 1) ((this.talk = this.t), this.exchange());
    for (let i = 0; i < HOUSES; i++) {
      const l = this.lines[i]!;
      if (this.down[i]) {
        while (l.length) (l.pop(), this.lose());
        continue;
      }
      if (!l.length || this.t < this.free[i]!) continue;
      const m = l.shift()!;
      this.free[i] = this.t + EVERY;
      let { n } = this.best(i, m.to);
      if (p.routing === 2 && rng.next() < 0.03) n = rng.int(this.near[i]!.length);
      if (n < 0) {
        this.lose();
        continue;
      }
      const { to, link } = this.near[i]![n]!;
      if (!this.alive(link)) {
        // The runner finds the road closed: only the one who learns remembers it.
        if (p.routing === 2) this.q[i]![n]![m.to] = FAR;
        this.lose();
        continue;
      }
      m.hops++;
      m.from = i;
      this.road.push({ m, link, dir: this.links[link]![0] === i ? 1 : -1, k: 0, len: this.dist(i, to) });
    }
    this.road = this.road.filter((r) => {
      if (!this.alive(r.link)) return (this.lose(), false);
      r.k += (SPEED * dt) / r.len;
      if (r.k < 1) return true;
      const [a, b] = this.links[r.link]!;
      const here = r.dir > 0 ? b : a;
      const from = r.dir > 0 ? a : b;
      if (p.routing === 2) {
        // The house asked is told how long it really took, and how long is left from here.
        const n = this.near[from]!.findIndex((e) => e.link === r.link);
        const took = this.t - r.m.asked + (here === r.m.to ? 0 : Math.min(FAR, this.best(here, r.m.to).v));
        this.q[from]![n]![r.m.to]! += (took - this.q[from]![n]![r.m.to]!) * 0.35;
      }
      if (here === r.m.to) {
        this.ok++;
        this.delay.add(this.t - r.m.born);
        this.hops.add(r.m.hops);
        this.lately.push({ t: this.t, ok: 1 });
      } else this.queue(here, r.m);
      return false;
    });
    while (this.lately.length && this.lately[0]!.t < this.t - 8) this.lately.shift();
    if (Math.round(this.t / dt) % 20 === 0) {
      const h = this.hud();
      this.series.push(this.t, { now: h.now!, delay: h.delay!, waiting: h.waiting! });
    }
  }
  override input(m: SimInput) {
    if (m.type === "repair") return (this.cut.fill(0), this.down.fill(0), void (this.p.routing !== 1 && this.learn()));
    if (m.type !== "cut" || m.x === undefined || m.y === undefined) return;
    const i = this.nodes.findIndex(([x, y]) => Math.hypot(x - m.x!, y - m.y!) < 30);
    if (i >= 0) return void (this.down[i] ^= 1);
    let best = -1;
    let near = 22;
    this.links.forEach(([a, b], k) => {
      const [x1, y1] = this.nodes[a]!;
      const [x2, y2] = this.nodes[b]!;
      const u = Math.max(0, Math.min(1, ((m.x! - x1) * (x2 - x1) + (m.y! - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
      const d = Math.hypot(m.x! - x1 - u * (x2 - x1), m.y! - y1 - u * (y2 - y1));
      if (d < near) ((near = d), (best = k));
    });
    if (best >= 0) this.cut[best] ^= 1;
  }
  override set(id: string, v: number) {
    super.set(id, v);
    if (id === "routing") this.learn();
  }
  private hud() {
    const all = this.lately.length;
    return { ok: this.ok, lost: this.lost, now: all ? (this.lately.reduce((s, l) => s + l.ok, 0) / all) * 100 : 100, share: this.ok + this.lost ? (this.ok / (this.ok + this.lost)) * 100 : 100, delay: this.delay.mean(), hops: this.hops.mean(), waiting: this.lines.reduce((s, l) => s + l.length, 0) };
  }
  scene(): NetScene {
    return { nodes: this.nodes, links: this.links };
  }
  frame(): NetFrame {
    return { ...this.base(this.hud()), runs: Float32Array.from(this.road.flatMap((r) => [r.link, r.dir, r.k, r.m.to])), down: this.down.slice(), cut: this.cut.slice(), queue: Uint8Array.from(this.lines, (l) => l.length) };
  }
}
