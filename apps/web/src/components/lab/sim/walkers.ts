import { BODIES, readBody, settle, type Body } from "./body";
import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, type Part, readParams, Rng, Series, type Share, type SimInput, Tally } from "./core";
import { copy, Evolution, readGenomes, shares, treeRow, type Genome } from "./evolve";
import { Journal, Tape } from "./journal";
import { Net } from "./nn";

/**
 * Creatures of points and muscles learn to walk by evolution. Physics: position-based dynamics
 * with small steps (stable, no energy out of nowhere), friction with the ground.
 */

export const WALKER_PARAMS: ParamDef[] = [
  { id: "population", min: 12, max: 60, step: 6, value: 36, reset: true, rule: true },
  { id: "mutation", min: 0.2, max: 2.5, step: 0.1, value: 1 },
  { id: "strength", min: 0.5, max: 2, step: 0.1, value: 1, rule: true },
  { id: "relief", min: 0, max: 1, step: 0.1, value: 0, rule: true },
  { id: "ghosts", min: 0, max: 1, step: 1, value: 1, choice: 2 },
  { id: "bodyEvolves", min: 0, max: 1, step: 1, value: 0, choice: 2 },
];

const ACTS = ["forward", "still", "back", "fallen"] as const;
/** Size of the strip of ground that is watched. */
export const WALK_VIEW = [30, 3] as const;
const SUB = 8;
const GRAVITY = 9.81;
export const NODE_R = 0.05;
const SWING = 0.34; // a muscle goes from 66 % to 134 % of its length

/** Height of the ground: flat at the start, then hills that grow with the relief setting. */
export function ground(x: number, relief: number): number {
  if (relief <= 0 || x < 3) return 0;
  const k = Math.min(1, (x - 3) / 6) * relief;
  return k * (0.22 * Math.sin(x * 0.9) + 0.13 * Math.sin(x * 2.1 + 1) + 0.09 * Math.sin(x * 3.7 + 2) + 0.12);
}

/** Something put on the way: a step up (h above 0) or a hole. */
export interface Bump {
  x: number;
  w: number;
  h: number;
}
const EDGE = 0.16;
/** The ground with what was put on it. */
export function terrain(x: number, relief: number, bumps: readonly Bump[]): number {
  let y = ground(x, relief);
  for (const b of bumps) {
    const k = (b.w / 2 + EDGE - Math.abs(x - b.x)) / EDGE;
    if (k > 0) y += b.h * (k < 1 ? k : 1);
  }
  return y;
}
const readBumps = (raw: unknown): Bump[] =>
  Array.isArray(raw) ? raw.filter((b) => b && [b.x, b.w, b.h].every(Number.isFinite) && b.x > 2 && b.x < 80 && b.w > 0.1 && b.w < 4 && Math.abs(b.h) <= 0.6).slice(0, 20).map((b: Bump) => ({ x: b.x, w: b.w, h: b.h })) : [];
/** Generations whose best is kept to run again beside the living. */
const milestone = (g: number) => [1, 3, 6, 10, 16, 25, 40, 60, 90, 130, 180, 250, 350].includes(g) || g % 250 === 0;

export interface WalkerFrame extends Frame {
  /** Nodes of everybody, one creature after the other. */
  x: Float32Array;
  y: Float32Array;
  /** Contraction of every muscle, -1 (short) to 1 (long). */
  m: Float32Array;
  alive: Uint8Array;
  lineage: Uint16Array;
  /** Centre of each creature. */
  cx: Float32Array;
  record: number;
  /** Generation of each ghost: they come after the living in every list. */
  ghosts: number[];
  relief: number;
}

export class Walkers implements Engine {
  readonly world = "marcheurs" as const;
  readonly dt = 1 / 30;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  readonly tree: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS);
  readonly scenic = ["alive", "total", "score", "left"];
  leapt = 0;
  private tape = new Tape(ACTS.length, ...WALK_VIEW);
  private leader: Walkers | null = null;
  private readonly show: boolean;
  private flights = 0;
  readonly accepted: boolean;
  bumps: Bump[];
  /** The best of some generations, oldest first. */
  private past: { gen: number; g: Genome }[] = [];
  private ghosts: { gen: number; g: Genome }[] = [];
  /** The living, without the ghosts. */
  private living = 0;
  sceneRev = 1;
  p: Record<string, number>;
  readonly body: Body;
  readonly sizes: number[];
  /** Both ends of every link, flat. */
  private links: { bones: Int32Array; muscles: Int32Array };
  private crew: Genome[] = [];
  private inputs: string[];
  private outputs: string[];
  private rng: Rng;
  private evo: Evolution;
  pop: Genome[];
  private nets: Net[] = [];
  private n = 0;
  private x!: Float64Array;
  private y!: Float64Array;
  private vx!: Float64Array;
  private vy!: Float64Array;
  private px!: Float64Array;
  private py!: Float64Array;
  private boneLen!: Float64Array;
  private musLen!: Float64Array;
  private m!: Float64Array;
  private touch!: Uint8Array;
  private alive!: Uint8Array;
  private lean!: Float64Array;
  private restLean = 0;
  dist!: Float64Array;
  private start = 0;
  private t = 0;
  readonly duration = 15;
  gen = 0;
  private epoch = 0;
  best = 0;
  private champion: Genome[] = [];
  private picked = -1;
  private readonly replay: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(WALKER_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const scene = (o.scene ?? o.brain?.scene) as { body?: unknown; bumps?: unknown } | undefined;
    this.bumps = readBumps(scene?.bumps);
    const body = (this.body = settle(readBody(scene?.body) ?? BODIES.quadrupede!));
    this.links = { bones: Int32Array.from(body.bones.flat()), muscles: Int32Array.from(body.muscles.flat()) };
    const N = body.nodes.length;
    const M = body.muscles.length;
    this.sizes = [6 + M + N, 10, M];
    this.inputs = ["beatA", "beatB", "tilt", "spin", "height", "speed", ...body.muscles.map((_, i) => `muscle:${i + 1}`), ...body.nodes.map((_, i) => `touch:${i + 1}`)];
    this.outputs = body.muscles.map((_, i) => `muscle:${i + 1}`);
    // Genes: the rhythm, then the shape of the body (two per node).
    this.evo = new Evolution(this.rng, { mutation: this.p.mutation!, elite: 3, scale: 0.55, sizes: this.sizes, geneCount: 1 + 2 * N, geneSigma: 0.25 });
    const sameBody = !o.scene || JSON.stringify((o.brain?.scene as { body?: unknown })?.body) === JSON.stringify(scene?.body);
    const saved = o.brain?.data as { now?: unknown; past?: { gen?: number }[] } | unknown[] | undefined;
    const seeds = sameBody ? readGenomes(Array.isArray(saved) ? saved : saved?.now, this.sizes, 1 + 2 * N) : [];
    this.accepted = !o.brain || !sameBody || seeds.length > 0;
    if (seeds.length) {
      this.gen = o.brain!.generation;
      this.best = o.brain!.score;
      this.champion = seeds;
      if (!Array.isArray(saved) && Array.isArray(saved?.past)) for (const p of saved.past.slice(0, 12)) for (const g of readGenomes([p], this.sizes, 1 + 2 * N)) this.past.push({ gen: Math.floor(Number(p.gen)) || 1, g });
    }
    this.pop = this.replay && seeds.length ? seeds : this.evo.start(this.p.population!, seeds);
    this.begin();
  }

  private begin() {
    const { body } = this;
    const N = body.nodes.length;
    // A few bests of the past run again, for real, beside today's.
    const old = this.p.ghosts! > 0 ? this.past.filter((p) => p.gen < this.gen) : [];
    this.ghosts = old.length <= 4 ? old : [0, 1, 2, 3].map((k) => old[Math.round((k * (old.length - 1)) / 3)]!);
    this.living = this.pop.length;
    const pop = [...this.pop, ...this.ghosts.map((p) => p.g)];
    const n = (this.n = pop.length);
    this.crew = pop;
    this.nets = pop.map((g) => new Net(this.sizes, g.w));
    this.x = new Float64Array(n * N);
    this.y = new Float64Array(n * N);
    this.vx = new Float64Array(n * N);
    this.vy = new Float64Array(n * N);
    this.px = new Float64Array(n * N);
    this.py = new Float64Array(n * N);
    this.boneLen = new Float64Array(n * body.bones.length);
    this.musLen = new Float64Array(n * body.muscles.length);
    this.m = new Float64Array(n * body.muscles.length);
    this.touch = new Uint8Array(n * N);
    this.alive = new Uint8Array(n).fill(1);
    this.lean = new Float64Array(n);
    this.dist = new Float64Array(n);
    const shape = this.p.bodyEvolves! > 0 ? 0.3 : 0;
    for (let c = 0; c < n; c++) {
      let low = Infinity;
      for (let i = 0; i < N; i++) {
        this.x[c * N + i] = body.nodes[i]![0] + pop[c]!.g[1 + 2 * i]! * shape;
        this.y[c * N + i] = body.nodes[i]![1] + pop[c]!.g[2 + 2 * i]! * shape;
        low = Math.min(low, this.y[c * N + i]!);
      }
      for (let i = 0; i < N; i++) this.y[c * N + i]! += NODE_R + 0.01 - low;
      const len = ([a, b]: [number, number]) => Math.max(0.08, Math.hypot(this.x[c * N + a]! - this.x[c * N + b]!, this.y[c * N + a]! - this.y[c * N + b]!));
      body.bones.forEach((l, i) => (this.boneLen[c * body.bones.length + i] = len(l)));
      body.muscles.forEach((l, i) => (this.musLen[c * body.muscles.length + i] = len(l)));
      this.lean[c] = this.tilt(c);
    }
    this.restLean = this.lean[0]!;
    this.start = body.nodes.reduce((s, q) => s + q[0], 0) / N;
    this.t = 0;
    this.epoch++;
    this.picked = -1;
  }

  /** Angle of the line from the first node to the head. */
  private tilt(c: number) {
    const N = this.body.nodes.length;
    const h = c * N + this.body.head;
    const r = c * N + (this.body.head === 0 ? 1 : 0);
    return Math.atan2(this.y[h]! - this.y[r]!, this.x[h]! - this.x[r]!);
  }

  tick() {
    if (this.step()) this.endRound();
  }
  private step(): boolean {
    const { body, n, dt, tape } = this;
    const { acts: did } = tape;
    const N = body.nodes.length;
    const B = body.bones.length;
    const M = body.muscles.length;
    const relief = this.p.relief!;
    const strength = this.p.strength!;
    const h = dt / SUB;
    // Softness of the muscles: a stronger creature has stiffer ones.
    const soft = 0.0011 / strength / (h * h);
    const { x, y, vx, vy, px, py, m, musLen, boneLen, touch } = this;
    const ml = this.links.muscles;
    const bl = this.links.bones;
    const want = new Float64Array(M);
    this.t += dt;
    let running = 0;
    for (let c = 0; c < n; c++) {
      if (!this.alive[c]) continue;
      const o = c * N;
      const net = this.nets[c]!;
      const rhythm = 1.6 + (this.crew[c]!.g[0]! + 1) * 0.9; // beats per second
      const phase = this.t * rhythm * Math.PI * 2;
      const tilt = this.tilt(c);
      const spin = clamp((tilt - this.lean[c]!) / dt, -20, 20);
      this.lean[c] = tilt;
      let mx = 0;
      for (let i = 0; i < N; i++) mx += vx[o + i]!;
      const acts = net.acts;
      acts[0] = Math.sin(phase);
      acts[1] = Math.cos(phase);
      acts[2] = Math.sin(tilt - this.restLean) * 1.5;
      acts[3] = spin / 8;
      acts[4] = y[o + body.head]! - body.nodes[body.head]![1] - terrain(x[o + body.head]!, relief, this.bumps);
      acts[5] = mx / N / 3;
      for (let i = 0; i < M; i++) acts[6 + i] = this.m[c * M + i]!;
      for (let i = 0; i < N; i++) acts[6 + M + i] = this.touch[o + i]!;
      const out = net.forward();
      for (let i = 0; i < N; i++) this.touch[o + i] = 0;
      for (let i = 0; i < M; i++) want[i] = net.acts[out + i]!;

      for (let s = 0; s < SUB; s++) {
        for (let i = 0; i < M; i++) m[c * M + i]! += clamp(want[i]! - m[c * M + i]!, -9 * h, 9 * h);
        fall(x, y, vx, vy, px, py, o, N, h);
        for (let pass = 0; pass < 2; pass++) {
          pull(x, y, ml, M, o, musLen, m, c * M, soft);
          hold(x, y, bl, B, o, boneLen, c * B);
        }
        land(x, y, vx, vy, px, py, touch, o, N, h, relief, this.bumps);
      }
      let ok = true;
      for (let i = o; i < o + N; i++) if (!Number.isFinite(x[i]!) || !Number.isFinite(y[i]!)) ok = false;
      let mid = 0;
      for (let i = 0; i < N; i++) mid += x[o + i]!;
      const went = ok ? mid / N - this.start : -10;
      if (c < this.living && ok) {
        const v = (went - this.dist[c]!) / dt;
        did[v > 0.25 ? 0 : v < -0.25 ? 2 : 1]!++;
        tape.visit(x[o + body.head]!, WALK_VIEW[1] - y[o + body.head]!);
        let off = 1;
        for (let i = 0; i < N; i++) if (this.touch[o + i]) off = 0;
        this.flights += off;
      }
      this.dist[c] = went;
      if (!ok || this.touch[o + body.head]) ((this.alive[c] = 0), c < this.living && ok && tape.mark(x[o + body.head]!, WALK_VIEW[1] - 0.1));
      else if (c < this.living) running++;
    }
    did[3]! += this.living - running;
    return !running || this.t >= this.duration;
  }

  share(n: number): Share[] | null {
    if (this.t || this.replay || this.leader) return null;
    const size = Math.ceil(this.pop.length / n);
    return Array.from({ length: Math.ceil(this.pop.length / size) }, (_, k) => ({ p: this.p, pop: this.pop.slice(k * size, (k + 1) * size) }));
  }
  run(s: Share): Part {
    this.p = { ...(s.p as Record<string, number>), ghosts: 0 };
    this.pop = s.pop as Genome[];
    this.begin();
    this.flights = 0;
    while (!this.step());
    const { acts, seen, fall } = this.tape;
    const out = { dist: this.dist, alive: this.alive, t: this.t, flights: this.flights, tape: { acts: acts.slice(), seen: seen.slice(), fall: fall.slice() } };
    this.tape.clear();
    return out;
  }
  gather(parts: Part[]): null {
    let at = 0;
    let t = 0;
    for (const p of parts) {
      this.dist.set(p.dist as Float64Array, at);
      this.alive.set(p.alive as Uint8Array, at);
      at += (p.dist as Float64Array).length;
      t = Math.max(t, p.t as number);
      this.flights += p.flights as number;
      this.tape.add(p.tape as Tape);
    }
    this.leapt += t;
    this.endRound();
    return null;
  }

  mirror(leader: Engine) {
    this.leader = leader as Walkers;
    this.adopt();
  }
  private adopt() {
    const l = this.leader!;
    this.p = l.p;
    this.gen = l.gen;
    this.best = l.best;
    if (l.bumps !== this.bumps) ((this.bumps = l.bumps), this.sceneRev++);
    this.pop = l.pop;
    this.past = l.past;
    this.begin();
  }
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.gen = x;
    this.pop = mind as Genome[];
    this.past = [];
    this.begin();
  }

  private endRound() {
    if (this.leader) return this.adopt();
    if (this.show) return this.begin();
    const n = this.living;
    const N = this.body.nodes.length;
    const dist = this.dist.slice(0, n);
    // Distance decides; falling costs a little, and staying alive helps the very first ones.
    const fit = dist.map((d, c) => d - (this.alive[c] ? 0 : 0.6) + (this.alive[c] ? 0.3 : 0));
    const top = Math.max(0, ...dist);
    this.tally.add(top);
    if (!this.replay) {
      const sorted = [...dist].sort((a, b) => a - b);
      this.gen++;
      this.series.push(this.gen, { best: top, median: Math.max(0, sorted[n >> 1]!) });
      this.lineages.push(shares(this.pop));
      if (this.lineages.length > 400) this.lineages.shift();
      this.best = Math.max(this.best, top);
      const order = this.pop.map((_, i) => i).sort((a, b) => fit[b]! - fit[a]!);
      this.champion = order.slice(0, 5).map((i) => this.pop[i]!);
      this.note(dist);
      this.tree.push(treeRow(this.pop, dist));
      if (this.tree.length > 60) this.tree.shift();
      if (milestone(this.gen)) {
        this.past.push({ gen: this.gen, g: copy(this.champion[0]!) });
        if (this.past.length > 12) this.past.splice(this.past.length >> 1, 1);
      }
      this.evo.o.mutation = this.p.mutation!;
      this.pop = this.evo.next(this.pop, fit, this.p.population!);
      if (!this.p.bodyEvolves) for (const g of this.pop) g.g.fill(0, 1, 1 + 2 * N);
    } else this.best = Math.max(this.best, top);
    this.begin();
  }

  private note(dist: Float64Array) {
    const { gen: x, tape, journal } = this;
    const up = this.alive.slice(0, this.living).reduce((a, b) => a + b, 0);
    if (up) journal.say(x, "marcheurs.up", { n: up, d: Math.max(...dist.filter((_, i) => this.alive[i])) });
    if (up * 2 >= this.living) journal.say(x, "marcheurs.half", { n: up, m: this.living });
    const moving = tape.acts[0]! + tape.acts[1]! + tape.acts[2]!;
    const air = this.flights / (moving || 1);
    if (x > 2 && air > 0.2 && tape.acts[0]! > moving * 0.5) journal.say(x, "marcheurs.gallop", { p: air * 100 });
    this.flights = 0;
    journal.close(x, { scores: dist, tape, brains: this.pop.map((g) => g.w), families: this.lineages.at(-1), extra: { up, air: air * 100 }, mind: this.champion });
  }

  private selected(): number {
    if (this.picked >= 0 && this.picked < this.n) return this.picked;
    let best = 0;
    for (let i = 1; i < this.living; i++) if (this.alive[i]! > this.alive[best]! || (this.alive[i] === this.alive[best] && this.dist[i]! > this.dist[best]!)) best = i;
    return best;
  }

  frame(): WalkerFrame {
    const sel = this.selected();
    const N = this.body.nodes.length;
    const net = this.nets[sel]!;
    let alive = 0;
    for (let i = 0; i < this.living; i++) alive += this.alive[i]!;
    return {
      epoch: this.epoch,
      t: this.t,
      sel,
      hud: { ...this.tally.hud, generation: this.gen, alive, total: this.living, score: Math.max(0, this.dist[sel]!), best: this.best, left: Math.max(0, this.duration - this.t) },
      net: { sizes: this.sizes, acts: net.acts.slice(), weights: net.w, inputs: this.inputs, outputs: this.outputs },
      x: Float32Array.from(this.x),
      y: Float32Array.from(this.y),
      m: Float32Array.from(this.m),
      alive: this.alive.slice(),
      lineage: Uint16Array.from(this.crew, (g) => g.lineage),
      cx: Float32Array.from({ length: this.n }, (_, c) => {
        let s = 0;
        for (let i = 0; i < N; i++) s += this.x[c * N + i]!;
        return s / N;
      }),
      record: this.best + this.start,
      relief: this.p.relief!,
      ghosts: this.ghosts.map((p) => p.gen),
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    if (m.type === "bump") {
      const x = Math.round(m.x! * 10) / 10;
      const at = this.bumps.findIndex((b) => Math.abs(b.x - x) < b.w / 2 + 0.15);
      if (at >= 0) this.bumps = this.bumps.filter((_, i) => i !== at);
      else if (x > 2.4 && x < 80 && this.bumps.length < 20) this.bumps = [...this.bumps, m.value === "hole" ? { x, w: 0.55, h: -0.3 } : { x, w: 0.5, h: 0.22 }];
      else return;
      this.sceneRev++;
      this.best = 0;
      this.begin();
      return;
    }
    if (m.type !== "pick") return;
    const N = this.body.nodes.length;
    let d = 0.6 ** 2;
    this.picked = -1;
    for (let c = 0; c < this.n; c++)
      for (let i = 0; i < N; i++) {
        const q = (this.x[c * N + i]! - m.x!) ** 2 + (this.y[c * N + i]! - m.y!) ** 2;
        if (q < d) ((d = q), (this.picked = c));
      }
  }

  scene() {
    return { body: this.body, bumps: this.bumps };
  }

  save(): BrainData {
    const from = this.champion.length ? this.champion : this.pop.slice(0, 5);
    return {
      v: 1,
      world: "marcheurs",
      score: Math.round(this.best * 100) / 100,
      generation: this.gen,
      params: { ...this.p },
      scene: { body: this.body, bumps: this.bumps },
      data: { now: from.map((g) => ({ w: pack(g.w), g: pack(g.g), l: g.lineage })), past: this.past.map((p) => ({ gen: p.gen, w: pack(p.g.w, 2), g: pack(p.g.g), l: p.g.lineage })) },
    };
  }
}

/* The physics, in small functions over flat arrays: this is where the time goes. */

type A = Float64Array;

function fall(x: A, y: A, vx: A, vy: A, px: A, py: A, o: number, n: number, h: number) {
  for (let i = o; i < o + n; i++) {
    vy[i] = vy[i]! - GRAVITY * h;
    px[i] = x[i]!;
    py[i] = y[i]!;
    x[i] = x[i]! + vx[i]! * h;
    y[i] = y[i]! + vy[i]! * h;
  }
}

/** Bones: the two ends come back to their exact distance. */
function hold(x: A, y: A, ends: Int32Array, n: number, o: number, len: A, from: number) {
  for (let i = 0; i < n; i++) {
    const a = o + ends[2 * i]!;
    const b = o + ends[2 * i + 1]!;
    const dx = x[b]! - x[a]!;
    const dy = y[b]! - y[a]!;
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    const k = 0.5 - (0.5 * len[from + i]!) / d;
    x[a] = x[a]! + dx * k;
    y[a] = y[a]! + dy * k;
    x[b] = x[b]! - dx * k;
    y[b] = y[b]! - dy * k;
  }
}

/** Muscles: softer links whose wanted length follows the contraction. */
function pull(x: A, y: A, ends: Int32Array, n: number, o: number, len: A, m: A, from: number, soft: number) {
  const s = 1 / (2 + soft);
  for (let i = 0; i < n; i++) {
    const a = o + ends[2 * i]!;
    const b = o + ends[2 * i + 1]!;
    const dx = x[b]! - x[a]!;
    const dy = y[b]! - y[a]!;
    const d = Math.sqrt(dx * dx + dy * dy) + 1e-9;
    const k = s - (s * len[from + i]! * (1 + SWING * m[from + i]!)) / d;
    x[a] = x[a]! + dx * k;
    y[a] = y[a]! + dy * k;
    x[b] = x[b]! - dx * k;
    y[b] = y[b]! - dy * k;
  }
}

/** Contact with the ground, friction, and the speeds that come out of the step. */
function land(x: A, y: A, vx: A, vy: A, px: A, py: A, touch: Uint8Array, o: number, n: number, h: number, relief: number, bumps: readonly Bump[]) {
  const inv = 1 / h;
  for (let i = o; i < o + n; i++) {
    const g = (bumps.length ? terrain(x[i]!, relief, bumps) : relief > 0 ? ground(x[i]!, relief) : 0) + NODE_R;
    let push = 0;
    if (y[i]! < g) {
      push = (g - y[i]!) * inv;
      y[i] = g;
      touch[i] = 1;
    }
    let u = clamp((x[i]! - px[i]!) * inv, -14, 14) * 0.9996;
    let v = clamp((y[i]! - py[i]!) * inv, -14, 14) * 0.9996;
    if (push > 0) {
      const grip = 1.1 * push;
      u = Math.abs(u) <= grip ? 0 : u - Math.sign(u) * grip;
      if (v > 0.4) v = 0.4; // the ground itself never throws anything up
    }
    vx[i] = u;
    vy[i] = v;
  }
}
