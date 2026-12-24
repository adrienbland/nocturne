import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, type Part, readParams, Rng, Series, type Share, type SimInput, Tally } from "./core";
import { copy, Evolution, readGenomes, shares, treeRow, type Genome } from "./evolve";
import { Journal, Tape } from "./journal";
import { Net } from "./nn";

/**
 * Two against two. One genome is one team: both players carry the same network and only know their
 * number. Each generation they play one match between themselves and two against a hand-written team
 * that never changes; the best is then measured against it from starting places it never trains on.
 */

export const PITCH = { w: 1000, h: 600, goal: 220 };
export const FOOT_PARAMS: ParamDef[] = [
  { id: "mutation", min: 0.2, max: 2.5, step: 0.1, value: 1 },
  { id: "ballSpeed", min: 0.6, max: 1.5, step: 0.1, value: 1, rule: true },
  { id: "posts", min: 0, max: 6, step: 1, value: 0, reset: true, rule: true },
];
export const BALL_R = 9;
export const PLAYER_R = 15;
const REACH = 34;
const ROUND = 20;
const POP = 24;
const RUN = 165;
/** The team of reference runs a little slower: it is an exam, not a wall. */
const PACE = 0.8;
const SLOW = 0.4;
const INPUTS = ["ballX", "ballY", "ballVx", "ballVy", "placeX", "placeY", "mateX", "mateY", "rival1X", "rival1Y", "rival2X", "rival2Y", "goalX", "goalY", "postX", "postY", "hasBall", "number", "behindX", "behindY"];
const OUTPUTS = ["forward", "side", "kick"];
const ACTS = ["ball", "run", "ask", "guard", "roam"] as const;
const SIZES = [INPUTS.length, 8, OUTPUTS.length];

export interface Post {
  x: number;
  y: number;
  r: number;
}
export interface FootFrame extends Frame {
  /** Players 0 and 1 attack to the right, 2 and 3 to the left. */
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Seconds since each last kick. */
  kicked: Float32Array;
  ball: [number, number, number, number];
  goals: [number, number];
  /** Side that has just scored (0, 1), or -1, and for how long. */
  cheer: number;
  since: number;
  lineage: [number, number];
}

const soft = (v: number, half: number) => v / (Math.abs(v) + half);

class Match {
  x = new Float32Array(4);
  y = new Float32Array(4);
  vx = new Float32Array(4);
  vy = new Float32Array(4);
  kicked = new Float32Array(4).fill(9);
  bx = 0;
  by = 0;
  bu = 0;
  bv = 0;
  goals: [number, number] = [0, 0];
  /** Where the ball was, and how close each side stood to it, summed over time. */
  field = 0;
  near: [number, number] = [0, 0];
  cheer = -1;
  since = 9;
  t = 0;
  /** Side 0 only: passes that reached the other one, balls lost, moments with both on the ball. */
  passes = 0;
  lost = 0;
  both = 0;
  moments = 0;
  private lastKick = -1;
  acts: Float32Array[] = [];
  constructor(
    readonly teams: [Net | null, Net | null],
    readonly posts: readonly Post[],
    readonly p: Record<string, number>,
    private rng: Rng,
    /** How fast the hand-written team runs. */
    private pace = PACE,
  ) {
    this.kickoff();
  }
  private kickoff() {
    const { rng } = this;
    // The two sides start from mirrored places, so that chance favours nobody.
    this.bx = PITCH.w / 2;
    this.by = PITCH.h / 2;
    this.bu = this.bv = 0;
    for (let i = 0; i < 2; i++) {
      const x = rng.range(120, 400);
      const y = rng.range(60, PITCH.h - 60);
      this.x[i] = x;
      this.y[i] = y;
      this.x[i + 2] = PITCH.w - x;
      this.y[i + 2] = PITCH.h - y;
    }
    this.vx.fill(0);
    this.vy.fill(0);
    for (const o of this.posts) if (Math.hypot(this.bx - o.x, this.by - o.y) < o.r + BALL_R + 6) this.by = o.y > PITCH.h / 2 ? o.y - o.r - 24 : o.y + o.r + 24;
  }

  /** What player `i` perceives, as if its side always attacked to the right. */
  private sense(i: number, a: Float32Array) {
    const { x, y } = this;
    const s = i < 2 ? 1 : -1;
    const mate = i ^ 1;
    const foe = i < 2 ? 2 : 0;
    const px = x[i]!;
    const py = y[i]!;
    const d1 = (x[foe]! - px) ** 2 + (y[foe]! - py) ** 2;
    const d2 = (x[foe + 1]! - px) ** 2 + (y[foe + 1]! - py) ** 2;
    const f1 = d1 <= d2 ? foe : foe + 1;
    const f2 = d1 <= d2 ? foe + 1 : foe;
    const gx = (s > 0 ? PITCH.w : 0) - px;
    const gy = PITCH.h / 2 - py;
    const gd = Math.hypot(gx, gy) + 1;
    a[0] = soft((this.bx - px) * s, 90);
    a[1] = soft((this.by - py) * s, 90);
    a[2] = soft(this.bu * s, 200);
    a[3] = soft(this.bv * s, 200);
    a[4] = ((px / PITCH.w) * 2 - 1) * s;
    a[5] = ((py / PITCH.h) * 2 - 1) * s;
    a[6] = soft((x[mate]! - px) * s, 150);
    a[7] = soft((y[mate]! - py) * s, 150);
    a[8] = soft((x[f1]! - px) * s, 110);
    a[9] = soft((y[f1]! - py) * s, 110);
    a[10] = soft((x[f2]! - px) * s, 150);
    a[11] = soft((y[f2]! - py) * s, 150);
    a[12] = (gx / gd) * s;
    a[13] = (gy / gd) * s;
    a[14] = a[15] = 0;
    let best = 160;
    for (const o of this.posts) {
      const d = Math.hypot(o.x - px, o.y - py) - o.r;
      if (d < best) ((best = d), (a[14] = soft((o.x - px) * s, 60)), (a[15] = soft((o.y - py) * s, 60)));
    }
    a[16] = Math.hypot(this.bx - px, this.by - py) < REACH ? 1 : 0;
    a[17] = i & 1 ? -1 : 1;
    // The place to shoot from: behind the ball, in line with the goal.
    const lx = (s > 0 ? PITCH.w : 0) - this.bx;
    const ly = PITCH.h / 2 - this.by;
    const l = Math.hypot(lx, ly) + 1;
    a[18] = soft((this.bx - (lx / l) * 22 - px) * s, 60);
    a[19] = soft((this.by - (ly / l) * 22 - py) * s, 60);
  }

  /** The team of reference: the nearest goes behind the ball and shoots, the other guards the goal. */
  private rule(i: number): [number, number, number] {
    const { x, y } = this;
    const s = i < 2 ? 1 : -1;
    const mate = i ^ 1;
    const gx = s > 0 ? PITCH.w : 0;
    const own = PITCH.w - gx;
    const d = Math.hypot(this.bx - x[i]!, this.by - y[i]!);
    const dm = Math.hypot(this.bx - x[mate]!, this.by - y[mate]!);
    let tx: number;
    let ty: number;
    if (d < dm || (d === dm && i < mate)) {
      const ax = gx - this.bx;
      const ay = PITCH.h / 2 - this.by;
      const l = Math.hypot(ax, ay) + 1;
      if (d < REACH && (this.bx - x[i]!) * s > -4) return [(ax / l) * s, (ay / l) * s, 1];
      tx = this.bx + this.bu * 0.15 - (ax / l) * 20;
      ty = this.by + this.bv * 0.15 - (ay / l) * 20;
    } else {
      tx = own + (this.bx - own) * 0.35;
      ty = PITCH.h / 2 + (this.by - PITCH.h / 2) * 0.45;
    }
    const dx = tx - x[i]!;
    const dy = ty - y[i]!;
    const l = Math.max(12, Math.hypot(dx, dy));
    return [(dx / l) * s * this.pace, (dy / l) * s * this.pace, -1];
  }

  private touch(i: number, kick: boolean) {
    const l = this.lastKick;
    if (l >= 0 && l < 2 && l !== i) i < 2 ? this.passes++ : this.lost++;
    this.lastKick = kick || l === i ? i : -1;
  }
  private watch(tape: Tape) {
    let near = 0;
    for (let i = 0; i < 2; i++) {
      const x = this.x[i]!;
      const dx = this.bx - x;
      const dy = this.by - this.y[i]!;
      const d = Math.hypot(dx, dy);
      const to = (this.vx[i]! * dx + this.vy[i]! * dy) / (d || 1);
      if (d < 130) near++;
      tape.acts[d < REACH + 10 ? 0 : to > 60 ? 1 : dx < -40 ? 2 : x < PITCH.w * 0.35 ? 3 : 4]!++;
      tape.visit(x, this.y[i]!);
    }
    if (near > 1) this.both++;
    this.moments++;
  }

  tick(dt: number, keep = false, tape?: Tape) {
    this.t += dt;
    this.since += dt;
    if (this.cheer >= 0) {
      // A second of joy, then back to the middle.
      if (this.since < 1.1) return;
      this.cheer = -1;
      this.kickoff();
    }
    const { x, y, vx, vy, posts } = this;
    for (let i = 0; i < 4; i++) {
      const net = this.teams[i >> 1];
      const s = i < 2 ? 1 : -1;
      let ax: number;
      let ay: number;
      let kick: number;
      if (net) {
        this.sense(i, net.acts);
        const o = net.forward();
        ax = net.acts[o]!;
        ay = net.acts[o + 1]!;
        kick = net.acts[o + 2]!;
        if (keep) (this.acts[i] ??= new Float32Array(net.acts.length)).set(net.acts);
      } else [ax, ay, kick] = this.rule(i);
      const l = Math.hypot(ax, ay);
      if (l > 1) ((ax /= l), (ay /= l));
      vx[i] = vx[i]! + clamp(ax * s * RUN - vx[i]!, -700 * dt, 700 * dt);
      vy[i] = vy[i]! + clamp(ay * s * RUN - vy[i]!, -700 * dt, 700 * dt);
      x[i] = clamp(x[i]! + vx[i]! * dt, PLAYER_R, PITCH.w - PLAYER_R);
      y[i] = clamp(y[i]! + vy[i]! * dt, PLAYER_R, PITCH.h - PLAYER_R);
      for (const o of posts) {
        const dx = x[i]! - o.x;
        const dy = y[i]! - o.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < o.r + PLAYER_R) ((x[i] = o.x + (dx / d) * (o.r + PLAYER_R)), (y[i] = o.y + (dy / d) * (o.r + PLAYER_R)));
      }
      this.kicked[i] = this.kicked[i]! + dt;
      const bx = this.bx - x[i]!;
      const by = this.by - y[i]!;
      const d = Math.hypot(bx, by) || 1;
      if (kick > 0.2 && d < REACH && this.kicked[i]! > 0.45 && l > 0.05) {
        const power = (250 + 230 * Math.min(1, kick)) * this.p.ballSpeed!;
        const n = Math.hypot(ax, ay) || 1;
        this.bu = (ax / n) * s * power;
        this.bv = (ay / n) * s * power;
        this.kicked[i] = 0;
        this.touch(i, true);
      } else if (d < PLAYER_R + BALL_R) {
        // Running into the ball pushes it ahead: that is dribbling.
        const nx = bx / d;
        const ny = by / d;
        this.touch(i, false);
        this.bx = x[i]! + nx * (PLAYER_R + BALL_R);
        this.by = y[i]! + ny * (PLAYER_R + BALL_R);
        const push = (vx[i]! - this.bu) * nx + (vy[i]! - this.bv) * ny;
        if (push > 0) ((this.bu += nx * push * 1.25), (this.bv += ny * push * 1.25));
      }
    }
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++) {
        const dx = x[j]! - x[i]!;
        const dy = y[j]! - y[i]!;
        const d = Math.hypot(dx, dy) || 1;
        if (d < PLAYER_R * 2) {
          const k = (PLAYER_R * 2 - d) / d / 2;
          x[i] = x[i]! - dx * k;
          y[i] = y[i]! - dy * k;
          x[j] = x[j]! + dx * k;
          y[j] = y[j]! + dy * k;
        }
      }
    this.bx += this.bu * dt;
    this.by += this.bv * dt;
    const f = Math.exp(-dt * 0.85);
    this.bu *= f;
    this.bv *= f;
    for (const o of posts) {
      const dx = this.bx - o.x;
      const dy = this.by - o.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < o.r + BALL_R) {
        this.bx = o.x + (dx / d) * (o.r + BALL_R);
        this.by = o.y + (dy / d) * (o.r + BALL_R);
        const v = (this.bu * dx + this.bv * dy) / d;
        if (v < 0) ((this.bu -= (1.7 * v * dx) / d), (this.bv -= (1.7 * v * dy) / d));
      }
    }
    if (this.by < BALL_R) ((this.by = BALL_R), (this.bv = Math.abs(this.bv) * 0.75));
    if (this.by > PITCH.h - BALL_R) ((this.by = PITCH.h - BALL_R), (this.bv = -Math.abs(this.bv) * 0.75));
    const open = Math.abs(this.by - PITCH.h / 2) < PITCH.goal / 2 - BALL_R;
    if (open && (this.bx < -BALL_R || this.bx > PITCH.w + BALL_R)) {
      const side = this.bx > 0 ? 0 : 1;
      this.goals[side]++;
      this.lastKick = -1;
      tape?.mark(clamp(this.bx, 4, PITCH.w - 4), this.by, side ? 0 : 3);
      this.cheer = side;
      this.since = 0;
      return;
    }
    if (!open) {
      if (this.bx < BALL_R) ((this.bx = BALL_R), (this.bu = Math.abs(this.bu) * 0.75));
      if (this.bx > PITCH.w - BALL_R) ((this.bx = PITCH.w - BALL_R), (this.bu = -Math.abs(this.bu) * 0.75));
    }
    if (tape && Math.round(this.t / dt) % 6 === 0) this.watch(tape);
    this.field += ((this.bx / PITCH.w) * 2 - 1) * dt;
    for (const s of [0, 1] as const) {
      const d = Math.min(Math.hypot(x[s * 2]! - this.bx, y[s * 2]! - this.by), Math.hypot(x[s * 2 + 1]! - this.bx, y[s * 2 + 1]! - this.by));
      this.near[s] += Math.max(0, 1 - d / 500) * dt;
    }
  }
}

function makePosts(n: number, rng: Rng): Post[] {
  const out: Post[] = [];
  for (let k = 0; k < 200 && out.length < n; k++) {
    const r = rng.range(16, 26);
    const x = rng.range(200, PITCH.w - 200);
    const y = rng.range(70, PITCH.h - 70);
    if (Math.hypot(x - 500, y - 300) > 90 && out.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + r + 80)) out.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r) });
  }
  return out;
}
const readPosts = (raw: unknown): Post[] | null => (Array.isArray(raw) && raw.length <= 12 && raw.every((o) => o && [o.x, o.y, o.r].every(Number.isFinite) && o.r > 4 && o.r < 80) ? raw.map((o: Post) => ({ x: o.x, y: o.y, r: o.r })) : null);

/** A match to play: teams by their place in the population (-1: the reference), and its own luck. */
interface Fixture {
  a: number;
  b: number;
  pace: number;
  seed: number;
}
interface Result {
  goals: [number, number];
  field: number;
  near: [number, number];
  passes: number;
  lost: number;
  both: number;
  moments: number;
}

export class Football implements Engine {
  readonly world = "football" as const;
  readonly dt = 1 / 30;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  readonly tree: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS);
  readonly scenic = ["left", "us", "them"];
  leapt = 0;
  private tape = new Tape(ACTS.length, PITCH.w, PITCH.h);
  private leader: Football | null = null;
  private readonly show: boolean;
  private habits = { passes: 0, lost: 0, both: 0, moments: 0, matches: 0 };
  readonly accepted: boolean;
  sceneRev = 1;
  p: Record<string, number>;
  private rng: Rng;
  private evo: Evolution;
  posts: Post[];
  pop: Genome[];
  private fit = new Float32Array(POP);
  private round = 0;
  private matches: { m: Match; a: number; b: number }[] = [];
  gen = 0;
  private epoch = 0;
  private picked = -1;
  /** Goals for and against, per match, of the best team against the reference. */
  level: { goals: number; taken: number } = { goals: 0, taken: 0 };
  private hall: { diff: number; worth: number; g: Genome }[] = [];
  private readonly replay: boolean;
  private rival: Genome | null = null;

  constructor(o: EngineOptions) {
    this.p = readParams(FOOT_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const s = (o.scene ?? o.brain?.scene) as { posts?: unknown } | undefined;
    this.posts = readPosts(s?.posts) ?? makePosts(this.p.posts!, this.rng);
    this.evo = new Evolution(this.rng, { mutation: this.p.mutation!, elite: 2, sizes: SIZES });
    const seeds = readGenomes(o.brain?.data, SIZES);
    this.accepted = !o.brain || seeds.length > 0;
    this.rival = readGenomes(o.rival?.data, SIZES)[0] ?? null;
    if (seeds.length) {
      this.gen = o.brain!.generation;
      this.hall = [{ diff: o.brain!.score, worth: o.brain!.score, g: seeds[0]! }];
    }
    this.pop = this.replay && seeds.length ? seeds : this.evo.start(POP, seeds);
    if (seeds.length) this.level = this.measure(seeds[0]!);
    this.deal();
  }

  private match(a: Genome | null, b: Genome | null, pace = PACE, seed = this.rng.int(1e9)) {
    return new Match([a && new Net(SIZES, a.w), b && new Net(SIZES, b.w)], this.posts, this.p, new Rng(seed), pace);
  }
  private deal() {
    this.epoch++;
    this.picked = -1;
    if (this.replay) {
      // The champion against the other brain when there is one, else against the reference.
      this.matches = [{ m: this.match(this.pop[0]!, this.rival), a: 0, b: -1 }];
      return;
    }
    // Only the first match is on the screen: the others are not played when nobody learns from them.
    const list = this.fixtures().slice(0, this.show ? 1 : undefined);
    this.seeds = list.map((f) => f.seed);
    this.matches = list.map(({ a, b, pace, seed }) => ({ m: this.match(this.pop[a]!, this.pop[b] ?? null, pace, seed), a, b }));
  }
  private seeds: number[] = [];
  private fixtures(): Fixture[] {
    const seed = () => this.rng.int(1e9);
    if (this.round) {
      // The real opponent teaches to defend; one that dozes, or does not move at all, teaches to go and score.
      const pace = this.round === 1 || this.show ? PACE : this.gen % 4 ? 0 : SLOW;
      return [0, 1].flatMap(() => this.pop.map((_, a) => ({ a, b: -1, pace, seed: seed() })));
    }
    if (this.pop.length < 2) return [{ a: 0, b: -1, pace: PACE, seed: seed() }];
    const order = this.rng.shuffle(this.pop.map((_, i) => i));
    // The best team of the last generation plays on the pitch that is shown.
    const at = order.indexOf(0);
    [order[0], order[at]] = [order[at]!, order[0]!];
    return Array.from({ length: order.length >> 1 }, (_, i) => ({ a: order[i * 2]!, b: order[i * 2 + 1]!, pace: PACE, seed: seed() }));
  }

  share(n: number): Share[] | null {
    if (this.round || this.matches[0]!.m.t || this.replay || this.leader) return null;
    const jobs = this.matches.map(({ a, b }, i) => ({ a, b, pace: PACE, seed: this.seeds[i]! }));
    for (this.round = 1; this.round < 3; this.round++) jobs.push(...this.fixtures());
    this.round = 0;
    this.plan = jobs;
    return this.cut(jobs.map((j) => ({ a: this.pop[j.a]!.w, b: this.pop[j.b]?.w ?? null, pace: j.pace, seed: j.seed })), n);
  }
  private plan: Fixture[] | null = null;
  private pieces = 1;
  private cut(jobs: { a: Float32Array; b: Float32Array | null; pace: number; seed: number; exam?: boolean }[], n: number): Share[] {
    this.pieces = Math.min(n, jobs.length);
    return Array.from({ length: this.pieces }, (_, k) => ({ p: this.p, jobs: jobs.filter((_, i) => i % this.pieces === k) }));
  }
  run(s: Share): Part {
    this.p = s.p as Record<string, number>;
    const results = (s.jobs as { a: Float32Array; b: Float32Array | null; pace: number; seed: number; exam?: boolean }[]).map((j): Result => {
      const m = new Match([new Net(SIZES, j.a), j.b && new Net(SIZES, j.b)], this.posts, this.p, new Rng(j.seed), j.pace);
      while (m.t < ROUND) m.tick(this.dt, false, j.exam ? undefined : this.tape);
      const { goals, field, near, passes, lost, both, moments } = m;
      return { goals, field, near, passes, lost, both, moments };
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
      this.tally.add(...all(0).goals);
      this.plan.forEach(({ a, b }, k) => this.absorb(a, b, all(k)));
      this.plan = null;
      this.leapt += ROUND * 3;
      const w = this.champion().w;
      return this.cut([...Array.from({ length: 6 }, (_, k) => ({ a: w, b: null, pace: PACE, seed: 900 + k, exam: true })), ...Array.from({ length: 3 }, (_, k) => ({ a: w, b: null, pace: 0, seed: 900 + k, exam: true }))], this.pieces);
    }
    const mean = (from: number, n: number, side: 0 | 1) => Array.from({ length: n }, (_, k) => all(from + k).goals[side]).reduce((x, y) => x + y / n, 0);
    this.breed({ goals: mean(0, 6, 0), taken: mean(0, 6, 1) }, mean(6, 3, 0));
    this.deal();
    return null;
  }

  mirror(leader: Engine) {
    this.leader = leader as Football;
    this.round = 0;
    this.adopt();
  }
  private adopt() {
    const l = this.leader!;
    this.p = l.p;
    this.gen = l.gen;
    if (l.posts !== this.posts) ((this.posts = l.posts), this.sceneRev++);
    this.pop = l.pop;
    this.deal();
  }
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.gen = x;
    this.round = 0;
    this.pop = mind as Genome[];
    this.deal();
  }

  tick() {
    const tape = this.show || this.replay ? undefined : this.tape;
    for (let i = 0; i < this.matches.length; i++) this.matches[i]!.m.tick(this.dt, i === 0, tape);
    if (this.matches[0]!.m.t < ROUND) return;
    this.tally.add(...this.matches[0]!.m.goals);
    if (this.show) {
      // One match between themselves, one against the reference.
      this.round ^= 1;
      return this.leader ? this.adopt() : this.deal();
    }
    for (const { m, a, b } of this.matches) this.absorb(a, b, m);
    this.round++;
    if (this.round >= 3) {
      this.round = 0;
      if (!this.replay) {
        const champ = this.champion();
        this.breed(this.measure(champ), this.measure(champ, 0, 3).goals);
      }
    }
    this.deal();
  }
  private absorb(a: number, b: number, m: Result) {
    // Scoring pays more than conceding costs, or everybody would only defend.
    const field = (m.field / ROUND) * 3;
    this.fit[a]! += m.goals[0] * 4 - m.goals[1] * 3 + field + (m.near[0] / ROUND) * 0.5;
    if (b >= 0) this.fit[b]! += m.goals[1] * 4 - m.goals[0] * 2 - field + (m.near[1] / ROUND) * 0.5;
    for (const k of ["passes", "lost", "both", "moments"] as const) this.habits[k] += m[k];
    this.habits.matches++;
  }
  private champion() {
    let best = 0;
    for (let i = 1; i < POP; i++) if (this.fit[i]! > this.fit[best]!) best = i;
    return this.pop[best]!;
  }

  /** `level`: the exam of the best one; `alone`: its goals when nobody moves in front of it. */
  private breed(level: { goals: number; taken: number }, alone: number) {
    this.gen++;
    const champ = this.champion();
    this.level = level;
    const diff = this.level.goals - this.level.taken;
    this.series.push(this.gen, { goals: this.level.goals, taken: this.level.taken });
    this.lineages.push(shares(this.pop));
    if (this.lineages.length > 400) this.lineages.shift();
    this.tree.push(treeRow(this.pop, this.fit));
    if (this.tree.length > 60) this.tree.shift();
    this.hall.push({ diff, worth: diff + Math.min(4, alone) * 0.4, g: copy(champ) });
    this.note(champ);
    this.hall.sort((a, b) => b.worth - a.worth);
    if (this.hall.length > 6) this.hall.length = 6;
    this.evo.o.mutation = this.p.mutation!;
    this.pop = this.evo.next(this.pop, this.fit);
    // Someone from the hall comes back, in case the last generations went astray.
    this.pop[POP - 1] = { ...copy(this.hall[this.gen % this.hall.length]!.g), from: -1 };
    this.fit.fill(0);
  }

  private note(champ: Genome) {
    const { gen: x, journal, habits: h, level } = this;
    const passes = h.passes / h.matches;
    const both = (h.both / (h.moments || 1)) * 100;
    journal.close(x, {
      scores: this.fit,
      tape: this.tape,
      brains: this.pop.map((g) => g.w),
      families: this.lineages.at(-1),
      extra: { passes, both, goals: level.goals, taken: level.taken },
      mind: [champ],
    });
    this.habits = { passes: 0, lost: 0, both: 0, moments: 0, matches: 0 };
    if (level.goals >= 0.5) journal.say(x, "football.goal", { g: level.goals });
    if (level.goals > level.taken && x > 3) journal.say(x, "football.wins", { g: level.goals, t: level.taken });
    if (x < 9) return;
    const p0 = journal.mean("passes", 0, 4);
    const p1 = journal.mean("passes", -5);
    if (p1 > 0.5 && p1 > p0 * 2) journal.say(x, "football.pass", { a: p0, b: p1 });
    const b0 = journal.mean("both", 0, 4);
    const b1 = journal.mean("both", -5);
    if (b1 < b0 * 0.6) journal.say(x, "football.roles", { a: b0, b: b1 });
    if (b1 > b0 * 1.6 && b1 > 15) journal.say(x, "football.swarm", { a: b0, b: b1 });
  }

  /** A team that only knows how to wait for the opponent is not a champion: it must also score when nobody moves. */
  private worth(g: Genome, diff: number) {
    return diff + Math.min(4, this.measure(g, 0, 3).goals) * 0.4;
  }
  /** Always the same matches against the same team. */
  private measure(g: Genome, pace = PACE, n = 6) {
    const out = { goals: 0, taken: 0 };
    for (let k = 0; k < n; k++) {
      const net = new Net(SIZES, g.w);
      const m = new Match([net, null], this.posts, this.p, new Rng(900 + k), pace);
      while (m.t < ROUND) m.tick(this.dt);
      out.goals += m.goals[0] / n;
      out.taken += m.goals[1] / n;
    }
    return out;
  }

  frame(): FootFrame {
    const { m, a, b } = this.matches[0]!;
    let sel = this.picked;
    if (sel < 0 || !m.teams[sel >> 1]) sel = Math.hypot(m.x[0]! - m.bx, m.y[0]! - m.by) <= Math.hypot(m.x[1]! - m.bx, m.y[1]! - m.by) ? 0 : 1;
    const net = m.teams[sel >> 1]!;
    return {
      epoch: this.epoch,
      t: m.t,
      sel,
      hud: { ...this.tally.hud, generation: this.gen, left: Math.max(0, ROUND - m.t), us: m.goals[0], them: m.goals[1], goals: this.level.goals, taken: this.level.taken, score: this.level.goals - this.level.taken, best: this.hall[0]?.diff ?? 0 },
      net: { sizes: SIZES, acts: (m.acts[sel] ?? net.acts).slice(), weights: net.w, inputs: INPUTS, outputs: OUTPUTS },
      x: m.x.slice(),
      y: m.y.slice(),
      vx: m.vx.slice(),
      vy: m.vy.slice(),
      kicked: m.kicked.slice(),
      ball: [m.bx, m.by, m.bu, m.bv],
      goals: [m.goals[0], m.goals[1]],
      cheer: m.cheer,
      since: m.since,
      lineage: [this.pop[a]?.lineage ?? 0, b >= 0 ? this.pop[b]!.lineage : -1],
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    const now = this.matches[0]!.m;
    if (m.type === "pick") {
      let d = 60 ** 2;
      this.picked = -1;
      for (let i = 0; i < 4; i++) {
        const q = (now.x[i]! - m.x!) ** 2 + (now.y[i]! - m.y! - 18) ** 2;
        if (q < d) ((d = q), (this.picked = i));
      }
    } else if (m.type === "block") {
      const at = this.posts.findIndex((o) => Math.hypot(o.x - m.x!, o.y - m.y!) < o.r + 14);
      const inside = m.x! > 90 && m.x! < PITCH.w - 90 && m.y! > 30 && m.y! < PITCH.h - 30;
      if (at >= 0) this.posts = this.posts.filter((_, i) => i !== at);
      else if (inside && this.posts.length < 12) this.posts = [...this.posts, { x: Math.round(m.x!), y: Math.round(m.y!), r: 22 }];
      else return;
      this.changed();
    }
  }
  /** Another pitch: past results no longer mean the same thing. */
  private changed() {
    this.sceneRev++;
    this.hall = this.hall.map(({ g }) => {
      const l = this.measure(g);
      const diff = l.goals - l.taken;
      return { diff, worth: this.worth(g, diff), g };
    });
    this.hall.sort((a, b) => b.worth - a.worth);
    this.fit.fill(0);
    this.round = 0;
    this.deal();
  }

  scene() {
    return { posts: this.posts };
  }

  save(): BrainData {
    const from = this.hall.length ? this.hall.map((h) => h.g) : this.pop.slice(0, 4);
    return {
      v: 1,
      world: "football",
      score: Math.round((this.hall[0]?.diff ?? 0) * 100) / 100,
      generation: this.gen,
      params: { ...this.p },
      scene: { posts: this.posts },
      data: from.slice(0, 4).map((g) => ({ w: pack(g.w), l: g.lineage })),
    };
  }
}
