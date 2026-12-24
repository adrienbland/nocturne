import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, type Part, readParams, Rng, Series, type Share, type SimInput, Tally, wrap } from "./core";
import { copy, Evolution, readGenomes, shares, type Genome } from "./evolve";
import { Journal, Tape } from "./journal";
import { Net } from "./nn";

/**
 * Hunters and prey, each with a cone of sight and a small network, evolve against each other.
 * Because both sides move, scores between them say little: every generation the best of each side
 * is also measured against fixed, hand-written opponents, and that is the curve that is shown.
 */

export const HUNT_W = 1200;
export const HUNT_H = 720;
export const HUNT_PARAMS: ParamDef[] = [
  { id: "mutation", min: 0.2, max: 2.5, step: 0.1, value: 1 },
  { id: "hunterSpeed", min: 0.7, max: 1.4, step: 0.05, value: 1, rule: true },
  { id: "preySight", min: 0.4, max: 1.6, step: 0.1, value: 1, rule: true },
  { id: "rocks", min: 0, max: 12, step: 1, value: 7, reset: true, rule: true },
];
const ACTS = ["chase", "search", "meal", "flee", "roam", "taken"] as const;
const RN = 9;
export const SIGHT = { hunter: { fov: 1.75, range: 340 }, prey: { fov: 4.7, range: 210 } };
const MEM = 2;
const SIZES = [RN * 2 + 1 + MEM, 10, 2 + MEM];
const H_POP = 15;
const P_POP = 30;
const H = 5; // in the arena at once
const P = 10;
const ROUND = 18;
const SPEED = { hunter: 172, prey: 150 };
const TURN = { hunter: 3.1, prey: 4.4 };
export const RADIUS = { hunter: 12, prey: 8 };
const INPUTS = [...Array.from({ length: RN }, (_, i) => `see:${i + 1}`), ...Array.from({ length: RN }, (_, i) => `wall:${i + 1}`), "speed", "memory:1", "memory:2"];
const OUTPUTS = ["turn", "run", "memory:1", "memory:2"];

export interface Rock {
  x: number;
  y: number;
  r: number;
}
export interface HuntFrame extends Frame {
  /** Hunters first, then prey. */
  hunters: number;
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  alive: Uint8Array;
  lineage: Uint16Array;
  /** Free distance on each ray, for everybody (RN per agent). */
  sight: Float32Array;
  /** 1 for a prey that sees a hunter at this moment. */
  scared: Uint8Array;
  /** Seconds since each hunter last caught something. */
  fed: Float32Array;
  /** Catches of the round: x, y, time. */
  kills: number[];
}

function makeRocks(n: number, rng: Rng): Rock[] {
  const out: Rock[] = [];
  for (let tries = 0; out.length < n && tries < 400; tries++) {
    const r = rng.range(24, 58);
    const x = rng.range(110 + r, HUNT_W - 110 - r);
    const y = rng.range(80 + r, HUNT_H - 80 - r);
    if (out.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + r + 70)) out.push({ x, y, r });
  }
  return out;
}

interface Places {
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
}
/** A round to play elsewhere: weights of both sides (null: the fixed opponents) and who starts where. */
interface Job {
  h: Float32Array[] | null;
  p: Float32Array[] | null;
  places?: Places;
  exam?: number;
}
interface Result {
  meals: Float32Array;
  near: Float32Array;
  alive: Uint8Array;
  lived: Float32Array;
  caught: number;
  t: number;
  cover: number;
  looked: number;
  apart: number;
  moments: number;
}

/** One round in the arena: hunters and prey, driven by networks or by the fixed rules. */
class Arena {
  readonly n: number;
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  v: Float32Array;
  alive: Uint8Array;
  sight: Float32Array;
  see: Float32Array;
  fed: Float32Array;
  meals: Float32Array;
  near: Float32Array;
  lived: Float32Array;
  kills: number[] = [];
  t = 0;
  readonly dt = 1 / 30;
  /** Moments a prey near a hunter had a rock between them, and moments looked at; how far apart hunters are. */
  cover = 0;
  looked = 0;
  apart = 0;
  constructor(
    readonly hunters: (Net | null)[],
    readonly prey: (Net | null)[],
    readonly rocks: Rock[],
    readonly p: Record<string, number>,
    rng: Rng,
    readonly tape: Tape | null = null,
    places?: Places,
  ) {
    const n = (this.n = hunters.length + prey.length);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.a = new Float32Array(n);
    this.v = new Float32Array(n);
    this.alive = new Uint8Array(n).fill(1);
    this.sight = new Float32Array(n * RN);
    this.see = new Float32Array(n * RN);
    this.fed = new Float32Array(n).fill(9);
    this.meals = new Float32Array(n);
    this.near = new Float32Array(n).fill(1e4);
    this.lived = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const hunter = i < hunters.length;
      for (let tries = 0; tries < 60; tries++) {
        // Hunters start on the left, prey anywhere else.
        this.x[i] = hunter ? rng.range(40, 170) : rng.range(420, HUNT_W - 40);
        this.y[i] = rng.range(40, HUNT_H - 40);
        if (rocks.every((o) => Math.hypot(o.x - this.x[i]!, o.y - this.y[i]!) > o.r + 24)) break;
      }
      this.a[i] = hunter ? rng.range(-0.6, 0.6) : rng.range(-3.1, 3.1);
    }
    if (places) (this.x.set(places.x), this.y.set(places.y), this.a.set(places.a));
    for (const net of [...hunters, ...prey]) net?.acts.fill(0);
    this.look();
  }

  /** What everybody is doing, a few times per second. */
  private watch(tape: Tape) {
    const { x, y, alive, see } = this;
    const { acts } = tape;
    const h = this.hunters.length;
    const sees = (i: number) => {
      for (let r = 0; r < RN; r++) if (see[i * RN + r]! > 0) return true;
      return false;
    };
    for (let i = 0; i < this.n; i++) {
      if (!alive[i]) {
        acts[5]!++;
        continue;
      }
      if (i < h) acts[this.fed[i]! < 1.4 ? 2 : sees(i) ? 0 : 1]!++;
      else acts[sees(i) ? 3 : 4]!++;
      tape.visit(x[i]!, y[i]!);
    }
    for (let i = 0; i < h; i++) for (let j = i + 1; j < h; j++) this.apart += Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!) / ((h * (h - 1)) / 2);
    this.moments++;
    for (let j = h; j < this.n; j++) {
      if (!alive[j]) continue;
      for (let i = 0; i < h; i++) {
        const dx = x[j]! - x[i]!;
        const dy = y[j]! - y[i]!;
        const d = Math.hypot(dx, dy);
        if (d > SIGHT.hunter.range) continue;
        this.looked++;
        for (const o of this.rocks) {
          const along = ((o.x - x[i]!) * dx + (o.y - y[i]!) * dy) / (d || 1);
          if (along > 0 && along < d && (o.x - x[i]!) ** 2 + (o.y - y[i]!) ** 2 - along * along < o.r * o.r) {
            this.cover++;
            break;
          }
        }
      }
    }
  }
  moments = 0;

  private look() {
    const { x, y, a, n, rocks, sight, see } = this;
    const h = this.hunters.length;
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      const hunter = i < h;
      const { fov } = hunter ? SIGHT.hunter : SIGHT.prey;
      const range = hunter ? SIGHT.hunter.range : SIGHT.prey.range * this.p.preySight!;
      const step = fov / (RN - 1);
      for (let r = 0; r < RN; r++) {
        const ang = a[i]! - fov / 2 + r * step;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        let d = range;
        if (c > 1e-4) d = Math.min(d, (HUNT_W - x[i]!) / c);
        else if (c < -1e-4) d = Math.min(d, -x[i]! / c);
        if (s > 1e-4) d = Math.min(d, (HUNT_H - y[i]!) / s);
        else if (s < -1e-4) d = Math.min(d, -y[i]! / s);
        for (const o of rocks) {
          const ox = o.x - x[i]!;
          const oy = o.y - y[i]!;
          const along = ox * c + oy * s;
          if (along <= 0 || along > d + o.r) continue;
          const off = ox * ox + oy * oy - along * along;
          if (off < o.r * o.r) d = Math.min(d, Math.max(0, along - Math.sqrt(o.r * o.r - off)));
        }
        sight[i * RN + r] = d;
        see[i * RN + r] = 0;
      }
      const [from, to] = hunter ? [h, n] : [0, h];
      for (let j = from; j < to; j++) {
        if (!this.alive[j]) continue;
        const dx = x[j]! - x[i]!;
        const dy = y[j]! - y[i]!;
        const d2 = dx * dx + dy * dy;
        if (d2 > range * range) continue;
        const d = Math.sqrt(d2);
        const off = wrap(Math.atan2(dy, dx) - a[i]!) + fov / 2;
        const half = Math.asin(Math.min(1, 12 / Math.max(12, d)));
        if (off < -half || off > fov + half) continue;
        const lo = Math.max(0, Math.ceil((off - half) / step - 0.5));
        const hi = Math.min(RN - 1, Math.floor((off + half) / step + 0.5));
        for (let r = lo; r <= hi; r++) if (d < sight[i * RN + r]! + 12) see[i * RN + r] = Math.max(see[i * RN + r]!, 1 - d / range);
      }
    }
  }

  tick() {
    const { x, y, a, v, n, dt, rocks, sight, see } = this;
    const h = this.hunters.length;
    this.t += dt;
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      const hunter = i < h;
      const net = hunter ? this.hunters[i]! : this.prey[i - h]!;
      const range = hunter ? SIGHT.hunter.range : SIGHT.prey.range * this.p.preySight!;
      const top = hunter ? SPEED.hunter * this.p.hunterSpeed! : SPEED.prey;
      let turn: number;
      let run: number;
      if (net) {
        const out0 = net.acts.length - MEM;
        const m1 = net.acts[out0]!;
        const m2 = net.acts[out0 + 1]!;
        for (let r = 0; r < RN; r++) {
          net.acts[r] = see[i * RN + r]!;
          net.acts[RN + r] = 1 - Math.min(1, sight[i * RN + r]! / (range * 0.5));
        }
        net.acts[RN * 2] = v[i]! / top;
        net.acts[RN * 2 + 1] = m1;
        net.acts[RN * 2 + 2] = m2;
        const o = net.forward();
        turn = net.acts[o]!;
        run = (net.acts[o + 1]! + 1) / 2;
      } else [turn, run] = rule(hunter, see, sight, i, range);
      a[i] = wrap(a[i]! + turn * (hunter ? TURN.hunter : TURN.prey) * dt);
      // A hunter that has just eaten slows down for a moment.
      const goal = run * top * (hunter && this.fed[i]! < 1.4 ? 0.35 : 1);
      v[i] = v[i]! + clamp(goal - v[i]!, -420 * dt, 300 * dt);
      let nx = x[i]! + Math.cos(a[i]!) * v[i]! * dt;
      let ny = y[i]! + Math.sin(a[i]!) * v[i]! * dt;
      const rad = hunter ? RADIUS.hunter : RADIUS.prey;
      for (const o of rocks) {
        const dx = nx - o.x;
        const dy = ny - o.y;
        const d = Math.hypot(dx, dy);
        if (d < o.r + rad) ((nx = o.x + (dx / (d || 1)) * (o.r + rad)), (ny = o.y + (dy / (d || 1)) * (o.r + rad)), (v[i] = v[i]! * 0.94));
      }
      const cx = clamp(nx, rad, HUNT_W - rad);
      const cy = clamp(ny, rad, HUNT_H - rad);
      if (cx !== nx || cy !== ny) v[i] = v[i]! * 0.94;
      x[i] = cx;
      y[i] = cy;
      this.fed[i] = this.fed[i]! + dt;
    }
    for (let i = 0; i < h; i++)
      for (let j = h; j < n; j++) {
        if (!this.alive[j]) continue;
        const d = Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!);
        this.near[i] = Math.min(this.near[i]!, d);
        if (d < RADIUS.hunter + RADIUS.prey + 2 && this.fed[i]! > 1.4) {
          this.alive[j] = 0;
          this.lived[j] = this.t;
          this.fed[i] = 0;
          this.meals[i] = this.meals[i]! + 1;
          this.kills.push(x[j]!, y[j]!, this.t);
          this.tape?.mark(x[j]!, y[j]!);
        }
      }
    this.look();
    if (this.tape && Math.round(this.t / dt) % 8 === 0) this.watch(this.tape);
  }
  get over() {
    if (this.t >= ROUND) return true;
    for (let j = this.hunters.length; j < this.n; j++) if (this.alive[j]) return false;
    return true;
  }
  caught() {
    return this.kills.length / 3 / this.prey.length;
  }
}

/** The fixed opponents: run at the nearest prey seen; run away from the nearest hunter seen. */
function rule(hunter: boolean, see: Float32Array, sight: Float32Array, i: number, range: number): [number, number] {
  let best = -1;
  let v = 0;
  for (let r = 0; r < RN; r++) if (see[i * RN + r]! > v) ((v = see[i * RN + r]!), (best = r));
  const mid = (RN - 1) / 2;
  const open = () => {
    let l = 0;
    let q = 0;
    for (let r = 0; r < mid; r++) ((l += sight[i * RN + r]!), (q += sight[i * RN + RN - 1 - r]!));
    return q > l ? 1 : -1;
  };
  const ahead = sight[i * RN + mid]!;
  if (hunter) {
    if (best >= 0) return [clamp((best - mid) / 2, -1, 1), 1];
    return ahead < range * 0.35 ? [open(), 0.7] : [0.12, 0.8];
  }
  if (best >= 0) {
    if (ahead < 60) return [open(), 1];
    return [best === mid ? 1 : clamp(-(mid - Math.abs(best - mid) + 1) * Math.sign(best - mid) * 0.5, -1, 1), 1];
  }
  return ahead < 70 ? [open(), 0.5] : [0.08, 0.4];
}

export class Hunt implements Engine {
  readonly world = "chasse" as const;
  readonly dt = 1 / 30;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS);
  readonly scenic = ["alive", "total", "caught", "round", "left"];
  leapt = 0;
  private tape = new Tape(ACTS.length, HUNT_W, HUNT_H);
  private leader: Hunt | null = null;
  private readonly show: boolean;
  /** The six rounds of this generation, when they are played elsewhere. */
  private plan: [number[], number[]][] | null = null;
  private habits = { cover: 0, looked: 0, apart: 0, moments: 0, caught: 0 };
  readonly accepted: boolean;
  sceneRev = 1;
  p: Record<string, number>;
  private rng: Rng;
  private rocks: Rock[];
  private evoH: Evolution;
  private evoP: Evolution;
  hunters: Genome[];
  prey: Genome[];
  private fitH: Float32Array;
  private fitP: Float32Array;
  private orderH: number[] = [];
  private orderP: number[] = [];
  private group = 0;
  private arena!: Arena;
  gen = 0;
  private epoch = 0;
  private picked = -1;
  skill = { hunter: 0, prey: 0 };
  private champH: Genome[] = [];
  private champP: Genome[] = [];
  /** The best teams ever measured: a few of them keep playing, so that old tricks are not forgotten. */
  private hallH: { skill: number; team: Genome[] } = { skill: -1, team: [] };
  private hallP: { skill: number; team: Genome[] } = { skill: -1, team: [] };
  private readonly replay: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(HUNT_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const s = (o.scene ?? o.brain?.scene) as { rocks?: Rock[] } | undefined;
    this.rocks = s?.rocks && s.rocks.length <= 20 && s.rocks.every((r) => [r.x, r.y, r.r].every(Number.isFinite)) ? s.rocks : makeRocks(this.p.rocks!, this.rng);
    const eo = { mutation: this.p.mutation!, elite: 2, sizes: SIZES };
    this.evoH = new Evolution(this.rng, { ...eo });
    this.evoP = new Evolution(this.rng, { ...eo }, 0);
    const d = o.brain?.data as { hunters?: unknown; prey?: unknown } | undefined;
    const seedH = readGenomes(d?.hunters, SIZES);
    this.accepted = !o.brain || (readGenomes(d?.hunters, SIZES).length > 0 && readGenomes(d?.prey, SIZES).length > 0);
    // Against another brain: this one hunts, the other runs.
    const other = readGenomes((o.rival?.data as { prey?: unknown } | undefined)?.prey, SIZES);
    const seedP = other.length ? other : readGenomes(d?.prey, SIZES);
    if (seedH.length && seedP.length) {
      this.gen = o.brain!.generation;
      this.champH = seedH;
      this.champP = seedP;
    }
    const fill = (list: Genome[], n: number) => Array.from({ length: n }, (_, i) => list[i % list.length]!);
    this.hunters = this.replay && seedH.length ? fill(seedH, H_POP) : this.evoH.start(H_POP, seedH);
    this.prey = this.replay && seedP.length ? fill(seedP, P_POP) : this.evoP.start(P_POP, seedP);
    this.fitH = new Float32Array(H_POP);
    this.fitP = new Float32Array(P_POP);
    if (this.champH.length) this.measure();
    this.generation();
  }

  private generation() {
    this.fitH.fill(0);
    this.fitP.fill(0);
    this.group = 0;
    this.deal();
  }
  private deal() {
    if (this.group % 3 === 0) {
      this.orderH = this.rng.shuffle(this.hunters.map((_, i) => i));
      this.orderP = this.rng.shuffle(this.prey.map((_, i) => i));
    }
    const g = this.group % 3;
    const hs = this.orderH.slice(g * H, g * H + H);
    const ps = this.orderP.slice(g * P, g * P + P);
    this.arena = new Arena(
      hs.map((i) => new Net(SIZES, this.hunters[i]!.w)),
      ps.map((i) => new Net(SIZES, this.prey[i]!.w)),
      this.rocks,
      this.p,
      this.rng,
      this.show ? null : this.tape,
    );
    this.playing = [hs, ps];
    this.epoch++;
    this.picked = -1;
  }
  private playing: [number[], number[]] = [[], []];

  tick() {
    const { arena } = this;
    arena.tick();
    if (!arena.over) return;
    this.absorb(this.playing, { ...arena, caught: arena.kills.length / 3 } as unknown as Result);
    this.group++;
    if (this.leader) return this.adopt();
    if (this.group < 6) return this.deal();
    if (this.replay || this.show) return this.generation();
    this.rank();
    this.measure();
    this.breed();
  }
  private absorb([hs, ps]: [number[], number[]], r: Result) {
    this.tally.add(r.caught);
    hs.forEach((g, i) => (this.fitH[g]! += r.meals[i]! + 0.4 * (1 - Math.min(1, r.near[i]! / 500))));
    ps.forEach((g, j) => (this.fitP[g]! += r.alive[H + j] ? 1.15 : r.lived[H + j]! / ROUND));
    for (const k of ["cover", "looked", "apart", "moments", "caught"] as const) this.habits[k] += r[k];
  }

  share(n: number): Share[] | null {
    if (this.group || this.arena.t || this.replay || this.leader) return null;
    const jobs: Job[] = [];
    this.plan = [];
    while (true) {
      const [hs, ps] = this.playing;
      const { x, y, a } = this.arena;
      this.plan.push(this.playing);
      jobs.push({ h: hs.map((i) => this.hunters[i]!.w), p: ps.map((i) => this.prey[i]!.w), places: { x, y, a } });
      if (jobs.length === 6) break;
      this.group++;
      this.deal();
    }
    return this.cut(jobs, n);
  }
  private cut(jobs: Job[], n: number): Share[] {
    this.pieces = Math.min(n, jobs.length);
    return Array.from({ length: this.pieces }, (_, k) => ({ p: this.p, jobs: jobs.filter((_, i) => i % this.pieces === k) }));
  }
  private pieces = 1;
  run(s: Share): Part {
    this.p = s.p as Record<string, number>;
    const results = (s.jobs as Job[]).map((j): Result => {
      const nets = (w: Float32Array[] | null, n: number) => (w ? w.map((v) => new Net(SIZES, v)) : Array<null>(n).fill(null));
      const fixed = j.exam !== undefined;
      const a = new Arena(nets(j.h, H), nets(j.p, P), this.rocks, fixed ? { ...this.p, hunterSpeed: 1, preySight: 1 } : this.p, new Rng(j.exam ?? 1), fixed ? null : this.tape, j.places);
      while (!a.over) a.tick();
      const { meals, near, alive, lived, t, cover, looked, apart, moments } = a;
      return { meals, near, alive, lived, t, cover, looked, apart, moments, caught: a.kills.length / 3 };
    });
    const { acts, seen, fall } = this.tape;
    const tape = { acts: acts.slice(), seen: seen.slice(), fall: fall.slice() };
    this.tape.clear();
    return { results, tape };
  }
  gather(parts: Part[]): Share[] | null {
    const all = (k: number) => (parts[k % this.pieces]!.results as Result[])[(k / this.pieces) | 0]!;
    if (this.plan) {
      for (const p of parts) this.tape.add(p.tape as Tape);
      this.plan.forEach((who, k) => (this.absorb(who, all(k)), (this.leapt += all(k).t)));
      this.plan = null;
      this.rank();
      return this.cut(this.exam(), this.pieces);
    }
    this.grade([0, 1, 2, 3, 4, 5].map((k) => all(k).caught / P));
    this.breed();
    return null;
  }

  mirror(leader: Engine) {
    this.leader = leader as Hunt;
    this.adopt();
  }
  private adopt() {
    const l = this.leader!;
    this.p = l.p;
    this.gen = l.gen;
    if (l.rocks !== this.rocks) ((this.rocks = l.rocks), this.sceneRev++);
    this.hunters = l.hunters;
    this.prey = l.prey;
    this.group = 0;
    this.deal();
  }
  recall(mind: unknown, x: number) {
    const [h, p] = mind as [Genome[], Genome[]];
    this.leader = null;
    this.gen = x;
    this.hunters = Array.from({ length: H_POP }, (_, i) => h[i % h.length]!);
    this.prey = Array.from({ length: P_POP }, (_, i) => p[i % p.length]!);
    this.generation();
  }

  /** The best of each side, by what they did in this generation. */
  private rank() {
    this.gen++;
    const top = (pop: Genome[], fit: Float32Array, n: number) =>
      pop
        .map((_, i) => i)
        .sort((a, b) => fit[b]! - fit[a]!)
        .slice(0, n)
        .map((i) => pop[i]!);
    this.champH = top(this.hunters, this.fitH, 5);
    this.champP = top(this.prey, this.fitP, 10);
  }
  private breed() {
    this.series.push(this.gen, { hunters: this.skill.hunter * 100, prey: this.skill.prey * 100 });
    this.lineages.push(shares(this.hunters));
    if (this.lineages.length > 400) this.lineages.shift();
    this.note();
    this.evoH.o.mutation = this.evoP.o.mutation = this.p.mutation!;
    this.hunters = this.evoH.next(this.hunters, this.fitH);
    this.prey = this.evoP.next(this.prey, this.fitP);
    for (let i = 0; i < 2; i++) this.hunters[H_POP - 1 - i] = copy(this.hallH.team[(this.gen + i) % this.hallH.team.length]!);
    for (let i = 0; i < 4; i++) this.prey[P_POP - 1 - i] = copy(this.hallP.team[(this.gen + i) % this.hallP.team.length]!);
    this.generation();
  }

  private note() {
    const { gen: x, journal } = this;
    const h = this.habits;
    const cover = (h.cover / (h.looked || 1)) * 100;
    const apart = h.apart / (h.moments || 1);
    journal.close(x, {
      scores: this.fitH,
      tape: this.tape,
      brains: this.hunters.map((g) => g.w),
      families: this.lineages.at(-1),
      extra: { cover, apart, caught: h.caught / 6, hunters: this.skill.hunter * 100, prey: this.skill.prey * 100 },
      mind: [this.champH, this.champP],
    });
    this.habits = { cover: 0, looked: 0, apart: 0, moments: 0, caught: 0 };
    if (x < 9) return;
    // Lately against the beginning: only a clear and lasting change is worth a line.
    const was = journal.mean("cover", 0, 3);
    const now = journal.mean("cover", -4);
    if (now > 8 && now > was * 1.5) journal.say(x, "chasse.cover", { a: was, b: now });
    const far = journal.mean("apart", 0, 3);
    const near = journal.mean("apart", -4);
    if (near < far * 0.72) journal.say(x, "chasse.pack", { a: far, b: near });
    if (near > far * 1.3) journal.say(x, "chasse.spread", { a: far, b: near });
    const hs = journal.mean("hunters", -4) - journal.mean("prey", -4);
    const side = hs > 15 ? 1 : hs < -15 ? -1 : 0;
    if (side && side !== this.ahead) (journal.say(x, side > 0 ? "chasse.hunters" : "chasse.prey", { a: journal.mean("hunters", -4), b: journal.mean("prey", -4) }, false), (this.ahead = side));
  }
  private ahead = 0;

  /** The best of each side against the fixed opponents, always from the same starting places. */
  private exam(): Job[] {
    const h = Array.from({ length: H }, (_, i) => this.champH[i % this.champH.length]!.w);
    const p = Array.from({ length: P }, (_, i) => this.champP[i % this.champP.length]!.w);
    return [0, 1, 2].flatMap((k) => [
      { h, p: null, exam: 1000 + k },
      { h: null, p, exam: 2000 + k },
    ]);
  }
  private measure() {
    const r = this.exam().map((j) => {
      const nets = (w: Float32Array[] | null, n: number) => (w ? w.map((v) => new Net(SIZES, v)) : Array<null>(n).fill(null));
      const a = new Arena(nets(j.h, H), nets(j.p, P), this.rocks, { ...this.p, hunterSpeed: 1, preySight: 1 }, new Rng(j.exam!));
      while (!a.over) a.tick();
      return a.caught();
    });
    this.grade(r);
  }
  /** Shares of the prey caught, in the order of the exam. */
  private grade(r: number[]) {
    const caught = (r[0]! + r[2]! + r[4]!) / 3;
    const saved = 1 - (r[1]! + r[3]! + r[5]!) / 3;
    this.skill = { hunter: caught, prey: saved };
    if (caught >= this.hallH.skill) this.hallH = { skill: caught, team: this.champH.map(copy) };
    if (saved >= this.hallP.skill) this.hallP = { skill: saved, team: this.champP.map(copy) };
  }

  frame(): HuntFrame {
    const { arena } = this;
    let sel = this.picked;
    if (sel < 0 || !arena.alive[sel]) {
      sel = 0;
      for (let i = 1; i < H; i++) if (arena.meals[i]! > arena.meals[sel]!) sel = i;
    }
    const net = (sel < H ? arena.hunters[sel] : arena.prey[sel - H])!;
    let alive = 0;
    for (let i = H; i < arena.n; i++) alive += arena.alive[i]!;
    return {
      epoch: this.epoch,
      t: arena.t,
      sel,
      hud: {
        ...this.tally.hud,
        generation: this.gen,
        alive,
        total: P,
        caught: P - alive,
        round: (this.group % 6) + 1,
        left: Math.max(0, ROUND - arena.t),
        hunterSkill: this.skill.hunter * 100,
        preySkill: this.skill.prey * 100,
      },
      net: { sizes: SIZES, acts: net.acts.slice(), weights: net.w, inputs: INPUTS, outputs: OUTPUTS },
      hunters: H,
      x: arena.x.slice(),
      y: arena.y.slice(),
      a: arena.a.slice(),
      alive: arena.alive.slice(),
      lineage: Uint16Array.from([...this.playing[0].map((i) => this.hunters[i]!.lineage), ...this.playing[1].map((i) => this.prey[i]!.lineage)]),
      sight: arena.sight.slice(),
      scared: Uint8Array.from({ length: arena.n }, (_, i) => (i >= H && arena.see.subarray(i * RN, i * RN + RN).some((v) => v > 0) ? 1 : 0)),
      fed: arena.fed.slice(0, H),
      kills: arena.kills.slice(),
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
    this.arena.p[id] = value;
  }

  input(m: SimInput) {
    if (m.type === "block") {
      const at = this.rocks.findIndex((r) => Math.hypot(r.x - m.x!, r.y - m.y!) < r.r + 6);
      const inside = m.x! > 45 && m.y! > 45 && m.x! < HUNT_W - 45 && m.y! < HUNT_H - 45;
      if (at >= 0) this.rocks = this.rocks.filter((_, i) => i !== at);
      else if (inside && this.rocks.length < 20) this.rocks = [...this.rocks, { x: Math.round(m.x!), y: Math.round(m.y!), r: 36 }];
      else return;
      this.sceneRev++;
      this.generation();
      return;
    }
    if (m.type !== "pick") return;
    let d = 45 ** 2;
    this.picked = -1;
    for (let i = 0; i < this.arena.n; i++) {
      const q = (this.arena.x[i]! - m.x!) ** 2 + (this.arena.y[i]! - m.y!) ** 2;
      if (this.arena.alive[i] && q < d) ((d = q), (this.picked = i));
    }
  }

  scene() {
    return { rocks: this.rocks };
  }

  save(): BrainData {
    const h = this.hallH.team.length ? this.hallH.team : this.hunters.slice(0, 5);
    const p = this.hallP.team.length ? this.hallP.team : this.prey.slice(0, 10);
    const out = (g: Genome) => ({ w: pack(g.w), l: g.lineage });
    return {
      v: 1,
      world: "chasse",
      score: Math.round((Math.max(0, this.hallH.skill) + Math.max(0, this.hallP.skill)) * 50),
      generation: this.gen,
      params: { ...this.p },
      scene: { rocks: this.rocks.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), r: Math.round(r.r) })) },
      data: { hunters: h.slice(0, 5).map(out), prey: p.slice(0, 10).map(out) },
    };
  }
}
