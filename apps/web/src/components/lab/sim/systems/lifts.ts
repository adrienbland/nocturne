import { type EngineOptions, type Frame } from "../core";
import { SYSTEM } from "./defs";
import { poisson, Recent, System } from "./kit";

/** People and lifts in a building of ten floors. The order in which calls are answered changes everything. */
export const FLOORS = 10;
export const ROOM = 220;
const SEATS = 8;
export interface LiftsFrame extends Frame {
  /** Height of each lift, in floors; door open (1); people inside. */
  at: Float32Array;
  door: Uint8Array;
  inside: Uint8Array;
  way: Int8Array;
  /** Everybody: floor or -1, lift or -1, place in the line or in the lift, seconds waited, floor wanted. */
  people: Float32Array;
}
interface Person {
  from: number;
  to: number;
  born: number;
  lift: number;
}
export class Lifts extends System {
  private lifts: { at: number; way: -1 | 0 | 1; wait: number; goal: number; in: Person[] }[];
  private floors: Person[][] = Array.from({ length: FLOORS }, () => []);
  private waits = new Recent(300);
  private sum = 0;
  private moved = 0;
  private way = 0;
  private empty = 0;
  constructor(o: EngineOptions) {
    super("ascenseur", SYSTEM.ascenseur.params, o);
    this.lifts = Array.from({ length: this.p.lifts! }, (_, i) => ({ at: Math.round((i * (FLOORS - 1)) / this.p.lifts!), way: 0, wait: 0, goal: -1, in: [] }));
  }
  private born() {
    const { rng, p } = this;
    const up = 1 + rng.int(FLOORS - 1);
    // Morning: from the street to the offices. Evening: the other way. Midday: a little of everything.
    const [a, b] = p.hour === 0 ? (rng.next() < 0.88 ? [0, up] : [up, 0]) : p.hour === 1 ? (rng.next() < 0.88 ? [up, 0] : [0, up]) : [rng.int(FLOORS), rng.int(FLOORS)];
    if (a !== b) this.floors[a]!.push({ from: a!, to: b!, born: this.t, lift: -1 });
  }
  /** Where a lift goes next, once it stands still. */
  private next(i: number): number {
    const l = this.lifts[i]!;
    const calls = this.floors.flatMap((f, k) => (f.length ? [k] : []));
    const mine = l.in.map((q) => q.to);
    const taken = (k: number) => this.lifts.some((o, j) => j !== i && o.goal === k && o.in.length < SEATS && this.floors[k]!.length <= SEATS);
    if (this.p.policy === 0) {
      // First come, first served, one order after the other.
      if (l.in.length) return l.in[0]!.to;
      const first = this.floors.flat().filter((q) => !taken(q.from)).sort((a, b) => a.born - b.born)[0];
      return first ? first.from : -1;
    }
    const open = l.in.length < SEATS ? calls.filter((k) => !taken(k)) : [];
    if (this.p.policy === 1) {
      // The nearest stop, whichever way.
      return [...mine, ...open].reduce((a, b) => (a < 0 || Math.abs(b - l.at) < Math.abs(a - l.at) ? b : a), -1);
    }
    // The sweep: go on in the same direction while someone needs it, then turn back.
    const at = Math.round(l.at);
    const wish = (dir: number) => {
      const on = [...mine, ...open].filter((k) => (dir > 0 ? k > at : k < at));
      return on.length ? (dir > 0 ? Math.min(...on) : Math.max(...on)) : -1;
    };
    const dir = l.way || 1;
    const go = wish(dir);
    if (go >= 0) return go;
    const back = wish(-dir);
    if (back >= 0) return back;
    // Nothing to do: wait where the next ones will come from.
    return mine.length || open.length ? at : this.p.hour === 0 ? 0 : -1;
  }
  private stop(i: number) {
    const l = this.lifts[i]!;
    const f = Math.round(l.at);
    const before = l.in.length;
    l.in = l.in.filter((q) => q.to !== f);
    this.moved += before - l.in.length;
    const line = this.floors[f]!;
    let on = 0;
    while (line.length && l.in.length < SEATS) {
      const q = line.shift()!;
      this.waits.add(this.t - q.born);
      this.sum += this.t - q.born;
      this.count++;
      l.in.push(q);
      on++;
    }
    l.wait = before - l.in.length + on || before ? 1.4 + (before + on) * 0.12 : 0.3;
  }
  private count = 0;
  tick() {
    const { dt } = this;
    this.t += dt;
    for (let k = poisson(this.rng, (this.p.crowd! / 60) * dt); k > 0; k--) this.born();
    this.lifts.forEach((l, i) => {
      if (l.wait > 0) return void (l.wait -= dt);
      if (l.goal < 0) {
        l.goal = this.next(i);
        if (l.goal < 0) return void (l.way = 0);
      }
      const d = l.goal - l.at;
      const step = 0.55 * dt * 1.6;
      if (Math.abs(d) <= step) {
        l.at = l.goal;
        l.goal = -1;
        this.stop(i);
        return;
      }
      l.way = d > 0 ? 1 : -1;
      l.at += Math.sign(d) * step;
      this.way += step;
      if (!l.in.length) this.empty += step;
      // On the way, somebody may have called from a floor just ahead.
      if (this.p.policy === 2 && Math.abs(l.at - Math.round(l.at)) < step) {
        const f = Math.round(l.at);
        if (l.in.some((q) => q.to === f) || (this.floors[f]!.length && l.in.length < SEATS)) ((l.at = f), (l.goal = -1), this.stop(i));
      }
    });
    if (Math.round(this.t / dt) % 30 === 0) {
      const h = this.hud();
      this.series.push(this.t, { recent: this.waits.mean(), waiting: h.waiting!, p90: h.p90! });
    }
  }
  private hud() {
    let waiting = 0;
    for (const f of this.floors) waiting += f.length;
    return { wait: this.count ? this.sum / this.count : 0, p90: this.waits.at(0.9), waiting, moved: this.moved, empty: this.way ? (this.empty / this.way) * 100 : 0 };
  }
  scene() {
    return { lifts: this.lifts.length };
  }
  frame(): LiftsFrame {
    const people: number[] = [];
    this.floors.forEach((f, k) => f.slice(0, 26).forEach((q, i) => people.push(k, -1, i, this.t - q.born, q.to)));
    this.lifts.forEach((l, k) => l.in.forEach((q, i) => people.push(-1, k, i, 0, q.to)));
    return { ...this.base(this.hud()), at: Float32Array.from(this.lifts, (l) => l.at), door: Uint8Array.from(this.lifts, (l) => (l.wait > 0.2 ? 1 : 0)), inside: Uint8Array.from(this.lifts, (l) => l.in.length), way: Int8Array.from(this.lifts, (l) => l.way), people: Float32Array.from(people) };
  }
}
