import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, readParams, Rng, Series, type SimInput, Tally } from "./core";
import { Journal, Tape } from "./journal";

/**
 * A lost traveller learns a maze by tabular Q-learning: one value per square and direction,
 * corrected after every step. "Dreams" replay remembered steps between two real ones (Dyna-Q).
 */

export const MAZE_W = 25;
export const MAZE_H = 15;
export const MAZE_PARAMS: ParamDef[] = [
  { id: "epsilon", min: 0, max: 0.6, step: 0.02, value: 0.12 },
  { id: "alpha", min: 0.05, max: 1, step: 0.05, value: 0.5 },
  { id: "gamma", min: 0.8, max: 0.995, step: 0.005, value: 0.96 },
  { id: "dreams", min: 0, max: 50, step: 5, value: 5 },
  { id: "slip", min: 0, max: 0.4, step: 0.05, value: 0, rule: true },
];
/** What a square holds. */
export const T = { free: 0, wall: 1, reward: 2, trap: 3 } as const;
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const STEP_COST = -0.01;
const MAX_STEPS = 600;
const ACTS = ["follow", "explore", "bump"] as const;

export interface MazeScene {
  w: number;
  h: number;
  cells: number[];
  start: number;
}
export interface MazeFrame extends Frame {
  /** Position of the traveller (square). */
  at: number;
  /** 1 while it moved at random. */
  exploring: number;
  q: Float32Array;
  visits: Float32Array;
  cells: Uint8Array;
  start: number;
  /** Best path known from the start, as squares. */
  path: number[];
  /** +1 found, -1 trapped, 0 nothing, on the square where the episode just ended. */
  event: number;
  eventAt: number;
}

export function generateMaze(seed: number): MazeScene {
  const rng = new Rng(seed);
  const w = MAZE_W;
  const h = MAZE_H;
  const cells = new Array<number>(w * h).fill(T.wall);
  // Rooms on even squares, joined by a random walk, then opened up so that several ways exist.
  const stack = [[0, 0]];
  cells[0] = T.free;
  while (stack.length) {
    const [x, y] = stack.at(-1)! as [number, number];
    const next = [0, 1, 2, 3].filter((d) => {
      const nx = x + DX[d]! * 2;
      const ny = y + DY[d]! * 2;
      return nx >= 0 && ny >= 0 && nx < w && ny < h && cells[ny * w + nx] === T.wall;
    });
    if (!next.length) {
      stack.pop();
      continue;
    }
    const d = next[rng.int(next.length)]!;
    cells[(y + DY[d]!) * w + x + DX[d]!] = T.free;
    cells[(y + DY[d]! * 2) * w + x + DX[d]! * 2] = T.free;
    stack.push([x + DX[d]! * 2, y + DY[d]! * 2]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (cells[y * w + x] === T.wall && x % 2 !== y % 2 && rng.next() < 0.22) cells[y * w + x] = T.free;
  const start = 0;
  const d = distances(cells, w, h, start);
  const far = d.map((v, i) => [v, i] as const).filter(([v]) => v > 0 && Number.isFinite(v)).sort((a, b) => b[0] - a[0]);
  const goal = far[rng.int(Math.max(1, Math.floor(far.length * 0.05)))]![1];
  cells[goal] = T.reward;
  let traps = 6;
  for (let tries = 0; tries < 200 && traps; tries++) {
    const i = rng.int(w * h);
    if (cells[i] !== T.free || d[i]! < 5 || i === start) continue;
    cells[i] = T.trap;
    if (Number.isFinite(distances(cells, w, h, start)[goal]!)) traps--;
    else cells[i] = T.free;
  }
  return { w, h, cells, start };
}

/** Steps from a square to every other one (traps block, like walls). */
export function distances(cells: ArrayLike<number>, w: number, h: number, from: number): number[] {
  const d = new Array<number>(w * h).fill(Infinity);
  d[from] = 0;
  const queue = [from];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k]!;
    if (cells[i] === T.reward && i !== from) continue;
    const x = i % w;
    const y = (i / w) | 0;
    for (let a = 0; a < 4; a++) {
      const nx = x + DX[a]!;
      const ny = y + DY[a]!;
      const j = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || cells[j] === T.wall || cells[j] === T.trap || d[j]! < Infinity) continue;
      d[j] = d[i]! + 1;
      queue.push(j);
    }
  }
  return d;
}

export class Maze implements Engine {
  readonly world = "labyrinthe" as const;
  readonly dt = 1 / 8;
  readonly series = new Series(2000);
  readonly lineages: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS, 2);
  readonly scenic = ["steps", "up", "right", "down", "left"];
  readonly pace = 1.5;
  private tape = new Tape(ACTS.length, MAZE_W, MAZE_H);
  /** Only walks with what another one learns. */
  private readonly show: boolean;
  private noted = 0;
  private trapped = 0;
  readonly accepted: boolean;
  sceneRev = 1;
  p: Record<string, number>;
  readonly w = MAZE_W;
  readonly h = MAZE_H;
  cells: Uint8Array;
  private start: number;
  q: Float32Array;
  private visits: Float32Array;
  /** Memory of the last thing seen for each square and direction: where it led, what it gave. */
  private next: Int32Array;
  private gain: Float32Array;
  private seen: number[] = [];
  private rng: Rng;
  private at: number;
  private steps = 0;
  private total = 0;
  episode = 0;
  private recent: number[] = [];
  private exploring = 0;
  private event = 0;
  private eventAt = 0;
  private pause = 0;
  private epoch = 1;
  private t = 0;
  private path: number[] = [];
  private shortest = 0;
  private dirty = true;
  private readonly replay: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(MAZE_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const s = (o.scene ?? o.brain?.scene) as MazeScene | undefined;
    const n = this.w * this.h;
    const scene = s && s.w === this.w && s.h === this.h && s.cells?.length === n && s.start >= 0 && s.start < n ? s : generateMaze(o.seed);
    this.cells = Uint8Array.from(scene.cells, (c) => (c >= 0 && c <= 3 ? c : 0));
    this.start = this.at = scene.start;
    this.cells[this.start] = T.free;
    this.q = new Float32Array(n * 4);
    this.visits = new Float32Array(n);
    this.next = new Int32Array(n * 4).fill(-1);
    this.gain = new Float32Array(n * 4);
    const saved = o.brain?.data as { q?: number[] } | undefined;
    this.accepted = !o.brain || (saved?.q?.length === n * 4 && saved.q.every(Number.isFinite));
    if (saved?.q?.length === n * 4 && saved.q.every(Number.isFinite)) {
      this.q = Float32Array.from(saved.q);
      this.episode = o.brain!.generation;
    }
  }

  private best(i: number): number {
    let a = 0;
    let ties = 1;
    for (let k = 1; k < 4; k++) {
      const d = this.q[i * 4 + k]! - this.q[i * 4 + a]!;
      if (d > 1e-7) ((a = k), (ties = 1));
      else if (d > -1e-7 && this.rng.int(++ties) === 0) a = k;
    }
    return a;
  }
  private value(i: number): number {
    const k = i * 4;
    return Math.max(this.q[k]!, this.q[k + 1]!, this.q[k + 2]!, this.q[k + 3]!);
  }
  private move(i: number, a: number): number {
    const x = (i % this.w) + DX[a]!;
    const y = ((i / this.w) | 0) + DY[a]!;
    const j = y * this.w + x;
    return x < 0 || y < 0 || x >= this.w || y >= this.h || this.cells[j] === T.wall ? i : j;
  }
  private learn(i: number, a: number, r: number, j: number, alpha: number) {
    const k = i * 4 + a;
    const end = this.cells[j] === T.reward || this.cells[j] === T.trap;
    this.q[k] = this.q[k]! + alpha * (r + (end ? 0 : this.p.gamma! * this.value(j)) - this.q[k]!);
  }

  tick() {
    this.t += this.dt;
    if (this.pause > 0) {
      // One beat on the last square, so the eye sees how it ended.
      if (--this.pause === 0) this.restart();
      return;
    }
    this.event = 0;
    const eps = this.replay ? 0 : this.p.epsilon!;
    const explore = this.rng.next() < eps;
    const a = explore ? this.rng.int(4) : this.best(this.at);
    this.exploring = explore ? 1 : 0;
    const real = this.rng.next() < this.p.slip! ? (a + (this.rng.next() < 0.5 ? 1 : 3)) % 4 : a;
    const i = this.at;
    const j = this.move(i, real);
    const cell = this.cells[j];
    const r = cell === T.reward ? 1 : cell === T.trap ? -1 : j === i ? STEP_COST * 2 : STEP_COST;
    if (!this.show) {
      this.visits[j]!++;
      this.tape.acts[explore ? 1 : j === i ? 2 : 0]!++;
      this.tape.visit((j % this.w) + 0.5, ((j / this.w) | 0) + 0.5);
      if (cell === T.trap) this.tape.mark((j % this.w) + 0.5, ((j / this.w) | 0) + 0.5);
    }
    if (!this.replay && !this.show) {
      this.learn(i, a, r, j, this.p.alpha!);
      const k = i * 4 + a;
      if (this.next[k]! < 0) this.seen.push(k);
      this.next[k] = j;
      this.gain[k] = r;
      for (let d = 0; d < this.p.dreams! && this.seen.length; d++) {
        const m = this.seen[this.rng.int(this.seen.length)]!;
        this.learn(m >> 2, m & 3, this.gain[m]!, this.next[m]!, this.p.alpha!);
      }
      this.dirty = true;
    }
    this.at = j;
    this.total += r;
    this.steps++;
    if (cell === T.reward || cell === T.trap || this.steps >= MAX_STEPS) {
      this.event = cell === T.reward ? 1 : cell === T.trap ? -1 : 0;
      this.eventAt = j;
      this.episode += this.replay || this.show ? 0 : 1;
      this.recent.push(this.total);
      this.tally.add(this.total);
      if (this.recent.length > 20) this.recent.shift();
      if (this.show) return void (this.pause = 2);
      this.trapped = this.event < 0 ? 0 : this.trapped + 1;
      if (!this.replay) this.note();
      if (!this.replay) this.series.push(this.episode, { total: Math.max(-2, this.total), average: Math.max(-2, this.average()) });
      this.pause = 2;
    }
  }
  private note() {
    const { episode: x, journal } = this;
    if (this.event > 0) journal.say(x, "labyrinthe.found", { n: this.steps });
    if (x - this.noted < Math.max(1, x / 300)) return;
    this.noted = x;
    this.follow();
    const n = this.path.length - 1;
    if (this.found) journal.say(x, "labyrinthe.path", { n, m: this.shortest });
    if (this.found && n === this.shortest) journal.say(x, "labyrinthe.shortest", { n });
    if (x > 25 && this.trapped >= 25) journal.say(x, "labyrinthe.safe", { n: this.trapped });
    let known = 0;
    let open = 0;
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] !== T.wall) (open++, (known += this.visits[i] ? 1 : 0));
    if (known > open * 0.95) journal.say(x, "labyrinthe.known", { p: (known / open) * 100 });
    journal.close(x, { tape: this.tape, extra: { steps: this.steps, total: Math.max(-2, this.total), average: Math.max(-2, this.average()), path: this.found ? n : 0, shortest: this.shortest, known: (known / open) * 100 }, mind: this.q.slice() });
  }

  mirror(leader: Engine) {
    const l = leader as Maze;
    this.p = l.p;
    this.q = l.q;
    this.visits = l.visits;
    this.cells = l.cells;
    this.start = l.start;
    this.leader = l;
    this.pause = 0;
    this.restart();
  }
  private leader: Maze | null = null;
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.episode = x;
    this.q = mind as Float32Array;
    this.dirty = true;
    this.pause = 0;
    this.restart();
  }
  average() {
    return this.recent.length ? this.recent.reduce((a, b) => a + b, 0) / this.recent.length : 0;
  }
  private restart() {
    if (this.leader) ((this.episode = this.leader.episode), (this.start = this.leader.start), (this.dirty = true));
    this.at = this.start;
    this.steps = 0;
    this.total = 0;
    this.event = 0;
    this.epoch++;
  }

  private follow() {
    this.dirty = false;
    const path = [this.start];
    const been = new Set(path);
    let i = this.start;
    let found = false;
    while (path.length < this.w * this.h) {
      if (this.value(i) === 0 && Math.min(...this.q.subarray(i * 4, i * 4 + 4)) === 0) break;
      const k = i * 4;
      let a = 0;
      for (let d = 1; d < 4; d++) if (this.q[k + d]! > this.q[k + a]!) a = d;
      const j = this.move(i, a);
      if (been.has(j)) break;
      path.push(j);
      been.add(j);
      if (this.cells[j] === T.reward || this.cells[j] === T.trap) {
        found = this.cells[j] === T.reward;
        break;
      }
      i = j;
    }
    this.path = path;
    this.found = found;
    const d = distances(this.cells, this.w, this.h, this.start);
    this.shortest = Math.min(...d.filter((_, c) => this.cells[c] === T.reward));
  }
  private found = false;

  frame(): MazeFrame {
    if (this.dirty) this.follow();
    const k = this.at * 4;
    return {
      epoch: this.epoch,
      t: this.t,
      sel: 0,
      hud: {
        ...this.tally.hud,
        generation: this.episode,
        score: this.average(),
        steps: this.steps,
        path: this.found ? this.path.length - 1 : 0,
        shortest: Number.isFinite(this.shortest) ? this.shortest : 0,
        up: this.q[k]!,
        right: this.q[k + 1]!,
        down: this.q[k + 2]!,
        left: this.q[k + 3]!,
      },
      net: null,
      at: this.at,
      exploring: this.exploring,
      q: this.q.slice(),
      visits: this.visits.slice(),
      cells: this.cells.slice(),
      start: this.start,
      path: this.path,
      event: this.event,
      eventAt: this.eventAt,
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    if (m.type === "paint") {
      const x = Math.floor(m.x!);
      const y = Math.floor(m.y!);
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const i = y * this.w + x;
      if (m.value === "start") {
        if (this.cells[i] === T.wall || this.cells[i] === T.free) {
          this.cells[i] = T.free;
          this.start = i;
          this.pause = 0;
          this.restart();
        }
        this.dirty = true;
        return;
      }
      const c = clamp(Number(m.value), 0, 3);
      if (i === this.start || this.cells[i] === c) return;
      this.cells[i] = c;
      // What was remembered about this square is no longer true.
      const around = [i, ...[0, 1, 2, 3].map((a) => (y + DY[a]!) * this.w + x + DX[a]!)];
      this.seen = this.seen.filter((k) => {
        const stale = around.includes(k >> 2) || this.next[k] === i;
        if (stale) this.next[k] = -1;
        return !stale;
      });
      if (c !== T.free) this.q.fill(0, i * 4, i * 4 + 4);
      if (this.at === i && c === T.wall) this.restart();
      this.dirty = true;
    } else if (m.type === "forget") {
      this.q.fill(0);
      this.visits.fill(0);
      this.next.fill(-1);
      this.seen = [];
      this.recent = [];
      this.dirty = true;
      this.restart();
    }
  }

  scene(): MazeScene {
    return { w: this.w, h: this.h, cells: [...this.cells], start: this.start };
  }

  save(): BrainData {
    return {
      v: 1,
      world: "labyrinthe",
      score: Math.round(this.average() * 100) / 100,
      generation: this.episode,
      params: { ...this.p },
      scene: this.scene(),
      data: { q: pack(this.q) },
    };
  }
}
