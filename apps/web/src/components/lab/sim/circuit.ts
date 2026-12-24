import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, type Part, readParams, Rng, Series, type Share, type SimInput, Tally } from "./core";
import { Evolution, readGenomes, shares, treeRow, type Genome } from "./evolve";
import { Journal, Tape } from "./journal";
import { Net } from "./nn";
import { buildTrack, Field, generateTrack, TRACK_H, TRACK_W, trackFromStroke, type Track } from "./track";

/** Cars that only see with a few rays learn to drive a road, by evolution. */

export const CIRCUIT_PARAMS: ParamDef[] = [
  { id: "population", min: 16, max: 96, step: 8, value: 48, reset: true, rule: true },
  { id: "mutation", min: 0.2, max: 2.5, step: 0.1, value: 1 },
  { id: "grip", min: 0.4, max: 1.8, step: 0.1, value: 1, rule: true },
  { id: "duration", min: 10, max: 60, step: 5, value: 25, rule: true },
];

export const RAYS = [-1.45, -0.85, -0.4, 0, 0.4, 0.85, 1.45];
export const RAY_LENGTH = 280;
const SIZES = [RAYS.length + 1, 8, 2];
const INPUTS = ["left", "frontLeft", "aheadLeft", "ahead", "aheadRight", "frontRight", "right", "speed"];
const OUTPUTS = ["steer", "throttle"];
const V_MAX = 350;
const ACTS = ["gas", "coast", "brake", "slide", "out"] as const;

export interface CircuitFrame extends Frame {
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  v: Float32Array;
  /** 1 driving, 0 stopped. */
  alive: Uint8Array;
  /** 1 when the tyres are at their limit. */
  slide: Uint8Array;
  lineage: Uint16Array;
  /** Under 1 the road is wet. */
  grip: number;
  /** What each ray of the watched car measures. */
  rays: Float32Array;
}

/** Something left on the road: x, y. */
export type Cone = [number, number];
export const CONE_R = 9;

export class Circuit implements Engine {
  readonly world = "circuit" as const;
  readonly dt = 1 / 30;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  readonly tree: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS);
  readonly scenic = ["alive", "total", "score", "left", "speed"];
  leapt = 0;
  private tape = new Tape(ACTS.length, TRACK_W, TRACK_H);
  /** Whoever learns, when this engine only shows it. */
  private leader: Circuit | null = null;
  /** Place on the starting grid of the first one, when only a piece of the population is here. */
  private first = 0;
  readonly accepted: boolean;
  cones: Cone[] = [];
  sceneRev = 0;
  p: Record<string, number>;
  track!: Track;
  private field!: Field;
  private rng: Rng;
  private evo: Evolution;
  pop: Genome[];
  private nets: Net[] = [];
  private n: number;
  private x!: Float32Array;
  private y!: Float32Array;
  private a!: Float32Array;
  private v!: Float32Array;
  private alive!: Uint8Array;
  private slide!: Uint8Array;
  /** Distance driven along the road, and where on it. */
  dist!: Float32Array;
  private at!: Int32Array;
  private stuck!: Float32Array;
  private mark!: Float32Array;
  private rays = new Float32Array(RAYS.length);
  private t = 0;
  gen = 0;
  private epoch = 0;
  best = 0;
  private champion: Genome[] = [];
  private bestLap = 0;
  private picked = -1;
  private readonly replay: boolean;
  private readonly show: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(CIRCUIT_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const scene = (o.scene ?? o.brain?.scene) as { points?: [number, number][]; cones?: unknown } | undefined;
    this.setTrack(scene?.points && scene.points.length >= 4 ? buildTrack(scene.points) : generateTrack(o.seed));
    if (Array.isArray(scene?.cones)) this.cones = scene.cones.filter((c): c is Cone => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])).slice(0, 30);
    this.evo = new Evolution(this.rng, { mutation: this.p.mutation!, elite: 3, sizes: SIZES });
    const seeds = readGenomes(o.brain?.data, SIZES);
    this.accepted = !o.brain || seeds.length > 0;
    if (seeds.length) {
      this.gen = o.brain!.generation;
      this.best = o.scene ? 0 : o.brain!.score;
      this.champion = seeds;
    }
    this.pop = this.replay && seeds.length ? seeds : this.evo.start(this.p.population!, seeds);
    this.n = this.pop.length;
    this.begin();
  }

  private setTrack(t: Track) {
    this.track = t;
    this.field = new Field(t);
    this.sceneRev++;
  }

  private begin() {
    const n = (this.n = this.pop.length);
    this.nets = this.pop.map((g) => new Net(SIZES, g.w));
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.a = new Float32Array(n).fill(this.track.a[0]!);
    this.v = new Float32Array(n);
    this.alive = new Uint8Array(n).fill(1);
    this.slide = new Uint8Array(n);
    this.dist = new Float32Array(n);
    this.at = new Int32Array(n);
    this.stuck = new Float32Array(n);
    this.mark = new Float32Array(n);
    // A loose starting grid: side by side only for the eye, cars go through one another.
    for (let i = 0; i < n; i++) {
      const side = n > 1 || this.first ? (((i + this.first) % 5) - 2) * this.track.half * 0.22 : 0;
      this.x[i] = this.track.x[0]! - Math.sin(this.track.a[0]!) * side;
      this.y[i] = this.track.y[0]! + Math.cos(this.track.a[0]!) * side;
    }
    this.t = 0;
    this.epoch++;
    this.picked = -1;
  }

  tick() {
    if (this.step()) this.endRound();
  }
  /** One moment for everybody; true when the round is over. */
  private step(): boolean {
    const { dt, track, field, n, tape } = this;
    const { acts } = tape;
    const look = Math.round(this.t / dt) % 3 === 0;
    const grip = 560 * this.p.grip!;
    let running = 0;
    this.t += dt;
    const sel = this.selected();
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      const net = this.nets[i]!;
      const x = this.x[i]!;
      const y = this.y[i]!;
      const a = this.a[i]!;
      let v = this.v[i]!;
      for (let r = 0; r < RAYS.length; r++) {
        const d = this.see(x, y, a + RAYS[r]!);
        net.acts[r] = 1 - d / RAY_LENGTH;
        if (i === sel) this.rays[r] = d;
      }
      net.acts[RAYS.length] = v / V_MAX;
      const o = net.forward();
      const steer = net.acts[o]!;
      const gas = net.acts[o + 1]!;
      v += (gas > 0 ? gas * 230 : gas * 460) * dt - v * 0.18 * dt;
      v = clamp(v, 0, V_MAX);
      // The car turns as much as asked, until the tyres let go.
      let w = steer * 3.4 * Math.min(1, v / 70);
      this.slide[i] = 0;
      if (Math.abs(w) * v > grip) {
        w = (Math.sign(w) * grip) / v;
        v -= 90 * dt;
        this.slide[i] = 1;
      }
      const na = a + w * dt;
      const nx = x + Math.cos(na) * v * dt;
      const ny = y + Math.sin(na) * v * dt;
      this.a[i] = na;
      this.v[i] = v;
      this.x[i] = nx;
      this.y[i] = ny;
      if (field.room(nx, ny) < 5 || this.cones.some(([cx, cy]) => (cx - nx) ** 2 + (cy - ny) ** 2 < (CONE_R + 5) ** 2)) {
        this.alive[i] = 0;
        tape.mark(nx, ny);
        continue;
      }
      acts[this.slide[i] ? 3 : gas > 0.15 ? 0 : gas < -0.15 ? 2 : 1]!++;
      if (look) tape.visit(nx, ny);
      // Progress: the nearest point of the road, looked for around the last one.
      const from = this.at[i]!;
      let bestJ = 0;
      let bestD = Infinity;
      for (let j = -3; j <= 5; j++) {
        const q = (from + j + track.n) % track.n;
        const d = (track.x[q]! - nx) ** 2 + (track.y[q]! - ny) ** 2;
        if (d < bestD) ((bestD = d), (bestJ = j));
      }
      this.at[i] = (from + bestJ + track.n) % track.n;
      const before = this.dist[i]!;
      this.dist[i] = before + (bestJ * track.length) / track.n;
      const lap = track.length;
      if (Math.floor(this.dist[i]! / lap) > Math.floor(before / lap) && this.dist[i]! < lap * 1.5) {
        if (!this.bestLap || this.t < this.bestLap) this.bestLap = this.t;
      }
      // Out of the race: less than 45 units (about four car lengths) in two seconds.
      this.stuck[i]! += dt;
      if (this.dist[i]! - this.mark[i]! > 45) ((this.stuck[i] = 0), (this.mark[i] = this.dist[i]!));
      if (this.stuck[i]! > 2 || this.dist[i]! < -40) this.alive[i] = 0;
      else running++;
    }
    acts[4]! += n - running;
    return !running || this.t >= this.p.duration!;
  }

  share(n: number): Share[] | null {
    if (this.t || this.replay || this.leader) return null;
    const size = Math.ceil(this.pop.length / n);
    return Array.from({ length: Math.ceil(this.pop.length / size) }, (_, k) => ({ first: k * size, p: this.p, w: this.pop.slice(k * size, (k + 1) * size).map((g) => g.w) }));
  }
  run(s: Share): Part {
    this.p = s.p as Record<string, number>;
    this.first = s.first as number;
    this.pop = (s.w as Float32Array[]).map((w) => ({ w, g: new Float32Array(0), lineage: 0, from: -1 }));
    this.begin();
    this.bestLap = 0;
    while (!this.step());
    const out = { dist: this.dist, lap: this.bestLap, t: this.t, tape: { ...this.tape.out(), acts: this.tape.acts.slice(), seen: this.tape.seen.slice(), fall: this.tape.fall.slice() } };
    this.tape.clear();
    return out;
  }
  gather(parts: Part[]): null {
    let at = 0;
    let t = 0;
    for (const p of parts) {
      this.dist.set(p.dist as Float32Array, at);
      at += (p.dist as Float32Array).length;
      t = Math.max(t, p.t as number);
      this.tape.add(p.tape as Tape);
      const lap = p.lap as number;
      if (lap && (!this.bestLap || lap < this.bestLap)) this.bestLap = lap;
    }
    this.leapt += t;
    this.endRound();
    return null;
  }

  mirror(leader: Engine) {
    this.leader = leader as Circuit;
    this.adopt();
  }
  private adopt() {
    const l = this.leader!;
    this.p = l.p;
    this.gen = l.gen;
    if (l.track !== this.track) this.setTrack(l.track);
    if (l.cones !== this.cones) ((this.cones = l.cones), this.sceneRev++);
    this.pop = l.pop;
    this.begin();
  }
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.gen = x;
    this.pop = mind as Genome[];
    this.begin();
  }

  /** Free road in a direction: up to the edge, or to a cone. */
  private see(x: number, y: number, a: number): number {
    let d = this.field.ray(x, y, a, RAY_LENGTH);
    if (!this.cones.length) return d;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r2 = (CONE_R + 4) ** 2;
    for (const [cx, cy] of this.cones) {
      const along = (cx - x) * c + (cy - y) * s;
      if (along <= 0 || along > d + 13) continue;
      const off = (cx - x) ** 2 + (cy - y) ** 2 - along * along;
      if (off < r2) d = Math.min(d, Math.max(0, along - Math.sqrt(r2 - off)));
    }
    return d;
  }

  private endRound() {
    if (this.leader) return this.adopt();
    if (this.show) return this.begin();
    const laps = this.dist.map((d) => Math.max(0, d / this.track.length));
    const top = Math.max(...laps);
    this.tally.add(top);
    if (!this.replay) {
      const sorted = [...laps].sort((a, b) => a - b);
      this.gen++;
      this.series.push(this.gen, { best: top, median: sorted[sorted.length >> 1]! });
      this.lineages.push(shares(this.pop));
      if (this.lineages.length > 400) this.lineages.shift();
      this.tree.push(treeRow(this.pop, laps));
      if (this.tree.length > 60) this.tree.shift();
      if (top >= this.best) this.best = top;
      const order = this.pop.map((_, i) => i).sort((a, b) => laps[b]! - laps[a]!);
      this.champion = order.slice(0, 6).map((i) => this.pop[i]!);
      this.note(laps);
      this.evo.o.mutation = this.p.mutation!;
      this.pop = this.evo.next(this.pop, laps, this.p.population!);
    } else this.best = Math.max(this.best, top);
    this.begin();
  }

  private note(laps: Float32Array) {
    const { gen: x, tape } = this;
    const round = [...laps].filter((l) => l >= 1).length;
    if (round) this.journal.say(x, "circuit.lap", { s: this.bestLap });
    if (round * 2 >= laps.length) this.journal.say(x, "circuit.half", { n: round, m: laps.length });
    const total = tape.acts.reduce((a, b) => a + b, 0) || 1;
    const slide = tape.acts[3]! / total;
    const brake = tape.acts[2]! / total;
    if (x > 2 && brake > 0.06 && brake > this.firstBrake * 2) this.journal.say(x, "circuit.brake", { p: brake * 100 });
    if (x <= 2) this.firstBrake = Math.max(this.firstBrake, brake);
    if (slide > 0.12) this.journal.say(x, "circuit.slide", { p: slide * 100 });
    this.journal.close(x, { scores: laps, tape, brains: this.pop.map((g) => g.w), families: this.lineages.at(-1), extra: { done: round, lap: this.bestLap }, mind: this.champion });
  }
  private firstBrake = 0;

  private selected(): number {
    if (this.picked >= 0 && this.picked < this.n) return this.picked;
    let best = -1;
    for (let i = 0; i < this.n; i++) if (this.alive[i] && (best < 0 || this.dist[i]! > this.dist[best]!)) best = i;
    return best;
  }

  frame(): CircuitFrame {
    const sel = this.selected();
    const net = sel >= 0 ? this.nets[sel]! : null;
    let alive = 0;
    for (let i = 0; i < this.n; i++) alive += this.alive[i]!;
    return {
      epoch: this.epoch,
      t: this.t,
      sel,
      hud: {
        ...this.tally.hud,
        generation: this.gen,
        alive,
        total: this.n,
        score: sel >= 0 ? Math.max(0, this.dist[sel]! / this.track.length) : 0,
        best: this.best,
        lap: this.bestLap,
        left: Math.max(0, this.p.duration! - this.t),
        speed: sel >= 0 ? this.v[sel]! * 0.62 : 0,
      },
      net: net && { sizes: SIZES, acts: net.acts.slice(), weights: net.w, inputs: INPUTS, outputs: OUTPUTS },
      x: this.x.slice(),
      y: this.y.slice(),
      a: this.a.slice(),
      v: this.v.slice(),
      alive: this.alive.slice(),
      slide: this.slide.slice(),
      lineage: Uint16Array.from(this.pop, (g) => g.lineage),
      rays: this.rays.slice(),
      grip: this.p.grip!,
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    if (m.type === "pick") {
      let best = -1;
      let d = 40 ** 2;
      for (let i = 0; i < this.n; i++) {
        const q = (this.x[i]! - m.x!) ** 2 + (this.y[i]! - m.y!) ** 2;
        if (this.alive[i] && q < d) ((d = q), (best = i));
      }
      this.picked = best;
    } else if (m.type === "track") {
      // A new road, the same drivers: they keep what they know.
      const v = m.value as { seed?: number; stroke?: [number, number][] };
      const t = v.stroke ? trackFromStroke(v.stroke) : generateTrack(v.seed ?? 1);
      if ("problem" in t) return;
      this.cones = [];
      this.setTrack(t);
      this.best = 0;
      this.bestLap = 0;
      this.begin();
    } else if (m.type === "block") {
      const x = m.x!;
      const y = m.y!;
      const at = this.cones.findIndex(([cx, cy]) => Math.hypot(cx - x, cy - y) < 22);
      if (at >= 0) this.cones = this.cones.filter((_, i) => i !== at);
      else if (this.field.room(x, y) > 6 && this.cones.length < 30 && Math.hypot(x - this.track.x[0]!, y - this.track.y[0]!) > 80) this.cones = [...this.cones, [Math.round(x), Math.round(y)]];
      else return;
      // The road is no longer the same: neither are its records.
      this.sceneRev++;
      this.best = 0;
      this.bestLap = 0;
      this.begin();
    }
  }

  scene() {
    return { ...this.track, cones: this.cones };
  }

  save(): BrainData {
    const from = this.champion.length ? this.champion : this.pop.slice(0, 6);
    return {
      v: 1,
      world: "circuit",
      score: Math.round(this.best * 100) / 100,
      generation: this.gen,
      params: { ...this.p },
      scene: { points: this.track.points, cones: this.cones },
      data: from.map((g) => ({ w: pack(g.w), l: g.lineage })),
    };
  }
}
