import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, type Part, readParams, Rng, Series, type Share, type SimInput, Tally, wrap } from "./core";
import { copy, Evolution, readGenomes, shares, type Genome } from "./evolve";
import { Journal, Tape } from "./journal";
import { Net } from "./nn";

/**
 * Hide-and-seek in a house at night. Seekers carry lanterns, hiders have a few seconds of head
 * start and crates they can push. Both sides evolve against each other; like in the hunt, their
 * level is measured apart, against hand-written opponents who know the house and never change.
 */

export const CELL = 32;
export const HOUSE_W = 32;
export const HOUSE_H = 20;
export const HIDE_W = HOUSE_W * CELL;
export const HIDE_H = HOUSE_H * CELL;
export const HIDE_PARAMS: ParamDef[] = [
  { id: "mutation", min: 0.2, max: 2.5, step: 0.1, value: 1 },
  { id: "lantern", min: 0.6, max: 1.5, step: 0.1, value: 1, rule: true },
  { id: "headStart", min: 2, max: 10, step: 1, value: 5, rule: true },
  { id: "crates", min: 0, max: 10, step: 1, value: 5, reset: true, rule: true },
];
export const SEEK = 2;
export const HIDE = 3;
const N = SEEK + HIDE;
const RN = 9;
export const LANTERN = { fov: 1.5, range: 230 };
const HIDER = { fov: 4.7, range: 200 };
const MEM = 2;
const SIZES = [RN * 2 + 9 + MEM, 10, 2 + MEM];
const POP = 16;
const HUNT = 20; // seconds of search after the head start
const SPEED = { seek: 138, hide: 128 };
const TURN = 4.2;
const BODY = 9;
export const CRATE_R = 14;
const EXPOSED = 0.3; // seconds in the light before being found
const ACTS = ["search", "chase", "still", "run", "push", "lit", "found"] as const;
const INPUTS = [...Array.from({ length: RN }, (_, i) => `see:${i + 1}`), ...Array.from({ length: RN }, (_, i) => `wall:${i + 1}`), "crateAhead", "crateSide", "placeX", "placeY", "headX", "headY", "speed", "number", "waiting", "memory:1", "memory:2"];
const OUTPUTS = ["turn", "run", "memory:1", "memory:2"];

export interface House {
  cells: Uint8Array;
  crates: [number, number][];
  /** Where the seekers count, eyes shut. */
  door: [number, number];
}
export interface HideFrame extends Frame {
  /** Seekers first, then hiders. */
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  v: Float32Array;
  /** Seconds since found, or -1. */
  found: Float32Array;
  /** 0 to 1: how long in the light. */
  lit: Float32Array;
  crates: Float32Array;
  /** Light of each seeker: free distance on `beams` rays. */
  beams: number;
  light: Float32Array;
  waiting: number;
  range: number;
  lineage: [number, number];
}

const at = (x: number, y: number) => ((y / CELL) | 0) * HOUSE_W + ((x / CELL) | 0);
const centre = (i: number): [number, number] => [((i % HOUSE_W) + 0.5) * CELL, (((i / HOUSE_W) | 0) + 0.5) * CELL];

/** Rooms cut out of rooms, doors two squares wide, and always a way between any two places. */
export function makeHouse(seed: number, crates: number): House {
  const rng = new Rng(seed * 7919 + 13);
  const cells = new Uint8Array(HOUSE_W * HOUSE_H);
  for (let x = 0; x < HOUSE_W; x++) cells[x] = cells[(HOUSE_H - 1) * HOUSE_W + x] = 1;
  for (let y = 0; y < HOUSE_H; y++) cells[y * HOUSE_W] = cells[y * HOUSE_W + HOUSE_W - 1] = 1;
  const cut = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    const w = x1 - x0;
    const h = y1 - y0;
    if (depth > 3 || (w < 11 && h < 11)) return;
    const across = w > h * 1.2 || h < 11;
    if (across) {
      const x = x0 + 5 + rng.int(Math.max(1, w - 9));
      for (let y = y0; y < y1; y++) cells[y * HOUSE_W + x] = 1;
      for (let d = 0; d < (h > 9 ? 2 : 1); d++) {
        const y = y0 + rng.int(h - 1);
        cells[y * HOUSE_W + x] = cells[(y + 1) * HOUSE_W + x] = 0;
      }
      cut(x0, y0, x, y1, depth + 1);
      cut(x + 1, y0, x1, y1, depth + 1);
    } else {
      const y = y0 + 5 + rng.int(Math.max(1, h - 9));
      for (let x = x0; x < x1; x++) cells[y * HOUSE_W + x] = 1;
      for (let d = 0; d < (w > 9 ? 2 : 1); d++) {
        const x = x0 + rng.int(w - 1);
        cells[y * HOUSE_W + x] = cells[y * HOUSE_W + x + 1] = 0;
      }
      cut(x0, y0, x1, y, depth + 1);
      cut(x0, y + 1, x1, y1, depth + 1);
    }
  };
  cut(1, 1, HOUSE_W - 1, HOUSE_H - 1, 0);
  // A wall may have closed someone's door: open what cannot be reached.
  const door: [number, number] = [2.5 * CELL, (HOUSE_H / 2) * CELL];
  for (const c of [at(...door), at(...door) + 1, at(...door) - 1, at(...door) + HOUSE_W, at(...door) - HOUSE_W]) cells[c] = 0;
  for (let tries = 0; tries < 60; tries++) {
    const d = walk(cells, at(...door));
    const cut2 = d.findIndex((v, i) => v < 0 && !cells[i]);
    if (cut2 < 0) break;
    const walls: number[] = [];
    for (let i = HOUSE_W + 1; i < cells.length - HOUSE_W - 1; i++) {
      if (!cells[i] || i % HOUSE_W === 0 || i % HOUSE_W === HOUSE_W - 1) continue;
      const near = (a: number, b: number) => (d[a]! >= 0 && !cells[b] && d[b]! < 0) || (d[b]! >= 0 && !cells[a] && d[a]! < 0);
      if (near(i - 1, i + 1) || near(i - HOUSE_W, i + HOUSE_W)) walls.push(i);
    }
    if (!walls.length) break;
    cells[walls[rng.int(walls.length)]!] = 0;
  }
  const out: [number, number][] = [];
  for (let k = 0; k < 400 && out.length < crates; k++) {
    const i = rng.int(cells.length);
    const [x, y] = centre(i);
    if (!cells[i] && Math.hypot(x - door[0], y - door[1]) > 130 && out.every(([a, b]) => Math.hypot(a - x, b - y) > 70)) out.push([x, y]);
  }
  return { cells, crates: out, door };
}

/** Steps from a square to every other one, -1 where nobody can go. */
export function walk(cells: ArrayLike<number>, from: number): Int16Array {
  const d = new Int16Array(cells.length).fill(-1);
  d[from] = 0;
  const q = [from];
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!;
    for (const j of [i - 1, i + 1, i - HOUSE_W, i + HOUSE_W]) if (j >= 0 && j < cells.length && !cells[j] && d[j]! < 0) ((d[j] = d[i]! + 1), q.push(j));
  }
  return d;
}

/** A few places spread over the house, with the way to each of them: what the fixed opponents know. */
class Atlas {
  spots: number[] = [];
  maps: Int16Array[] = [];
  constructor(readonly house: House) {
    let far = at(...house.door);
    const near = new Int16Array(house.cells.length).fill(999);
    for (let k = 0; k < 10; k++) {
      const m = walk(house.cells, far);
      if (k) (this.spots.push(far), this.maps.push(m));
      let best = -1;
      for (let i = 0; i < near.length; i++) if (m[i]! >= 0) ((near[i] = Math.min(near[i]!, m[i]!)), near[i]! > best && ((best = near[i]!), (far = i)));
      if (best < 3) break;
    }
  }
  /** Direction to take from a place towards a spot. */
  way(x: number, y: number, k: number): number {
    const m = this.maps[k]!;
    const i = at(x, y);
    let to = i;
    for (const j of [i - 1, i + 1, i - HOUSE_W, i + HOUSE_W]) if (m[j]! >= 0 && (m[j]! < m[to]! || m[to]! < 0)) to = j;
    const [cx, cy] = centre(to);
    return Math.atan2(cy - y, cx - x);
  }
}

class Game {
  x = new Float32Array(N);
  y = new Float32Array(N);
  a = new Float32Array(N);
  v = new Float32Array(N);
  found = new Float32Array(N).fill(-1);
  lit = new Float32Array(N);
  sight = new Float32Array(N * RN);
  see = new Float32Array(N * RN);
  crates: Float32Array;
  lived = new Float32Array(HIDE);
  caught = new Float32Array(SEEK);
  near = new Float32Array(SEEK).fill(900);
  /** Squares each seeker walked on: looking everywhere is worth something at the start. */
  been = [new Uint8Array(HOUSE_W * HOUSE_H), new Uint8Array(HOUSE_W * HOUSE_H)];
  steps = [0, 0];
  t = 0;
  /** Moments a hider stood still, those beside a crate, in a corner, and how far crates were pushed by hiders. */
  still = 0;
  crate = 0;
  corner = 0;
  moments = 0;
  pushed = 0;
  private pushing = new Uint8Array(N);
  acts: Float32Array[] = [];
  private goal = new Int8Array(N).fill(-1);
  constructor(
    readonly seek: Net[] | null,
    readonly hide: Net[] | null,
    readonly house: House,
    readonly atlas: Atlas,
    readonly p: Record<string, number>,
    private rng: Rng,
  ) {
    this.crates = Float32Array.from(house.crates.flat());
    for (let i = 0; i < N; i++) {
      if (i < SEEK) {
        this.x[i] = house.door[0] + 4;
        this.y[i] = house.door[1] + (i ? 13 : -13);
        this.a[i] = rng.range(-0.5, 0.5);
        continue;
      }
      for (let k = 0; k < 200; k++) {
        const c = rng.int(house.cells.length);
        const [x, y] = centre(c);
        this.x[i] = x;
        this.y[i] = y;
        if (!house.cells[c] && atlas.maps[0]![c]! >= 0 && Math.hypot(x - house.door[0], y - house.door[1]) > 150 && house.crates.every(([a, b]) => Math.hypot(a - x, b - y) > 30)) break;
      }
      this.a[i] = rng.range(-3.1, 3.1);
    }
    for (const n of [...(seek ?? []), ...(hide ?? [])]) n.acts.fill(0);
    this.look();
  }
  get waiting() {
    return Math.max(0, this.p.headStart! - this.t);
  }
  get over() {
    if (this.t >= this.p.headStart! + HUNT) return true;
    for (let i = SEEK; i < N; i++) if (this.found[i]! < 0) return false;
    return true;
  }

  /** Free distance in a direction: walls by crossing squares one by one, then crates. */
  ray(x: number, y: number, ang: number, range: number): number {
    const { cells } = this.house;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    let i = (x / CELL) | 0;
    let j = (y / CELL) | 0;
    const si = c > 0 ? 1 : -1;
    const sj = s > 0 ? 1 : -1;
    const dx = Math.abs(CELL / (c || 1e-9));
    const dy = Math.abs(CELL / (s || 1e-9));
    let tx = c > 0 ? ((i + 1) * CELL - x) / (c || 1e-9) : (i * CELL - x) / (c || -1e-9);
    let ty = s > 0 ? ((j + 1) * CELL - y) / (s || 1e-9) : (j * CELL - y) / (s || -1e-9);
    let d = 0;
    while (d < range) {
      if (tx < ty) ((d = tx), (tx += dx), (i += si));
      else ((d = ty), (ty += dy), (j += sj));
      if (i < 0 || j < 0 || i >= HOUSE_W || j >= HOUSE_H || cells[j * HOUSE_W + i]) break;
    }
    d = Math.min(d, range);
    const k = this.crates;
    for (let q = 0; q < k.length; q += 2) {
      const ox = k[q]! - x;
      const oy = k[q + 1]! - y;
      const along = ox * c + oy * s;
      if (along <= 0 || along > d + CRATE_R) continue;
      const off = ox * ox + oy * oy - along * along;
      if (off < CRATE_R * CRATE_R) d = Math.min(d, Math.max(0, along - Math.sqrt(CRATE_R * CRATE_R - off)));
    }
    return d;
  }
  /** Is `j` in front of `i`, close enough and with nothing in between? */
  private sees(i: number, j: number, fov: number, range: number): number {
    const dx = this.x[j]! - this.x[i]!;
    const dy = this.y[j]! - this.y[i]!;
    const d = Math.hypot(dx, dy);
    if (d > range) return 0;
    const ang = Math.atan2(dy, dx);
    if (d > 16 && Math.abs(wrap(ang - this.a[i]!)) > fov / 2) return 0;
    return this.ray(this.x[i]!, this.y[i]!, ang, d) >= d - 6 ? 1 - d / range : 0;
  }

  private look() {
    const { sight, see, x, y, a } = this;
    const blind = this.waiting > 0;
    for (let i = 0; i < N; i++) {
      if (this.found[i]! >= 0) continue;
      const seeker = i < SEEK;
      const fov = seeker ? LANTERN.fov : HIDER.fov;
      const range = seeker ? LANTERN.range * this.p.lantern! : HIDER.range;
      const step = fov / (RN - 1);
      see.fill(0, i * RN, i * RN + RN);
      if (seeker && blind) continue;
      if (seeker ? this.seek : this.hide) for (let r = 0; r < RN; r++) sight[i * RN + r] = this.ray(x[i]!, y[i]!, a[i]! - fov / 2 + r * step, range);
      for (let j = seeker ? SEEK : 0; j < (seeker ? N : SEEK); j++) {
        if (this.found[j]! >= 0) continue;
        const v = this.sees(i, j, fov, range);
        if (!v) continue;
        const off = clamp(Math.round((wrap(Math.atan2(y[j]! - y[i]!, x[j]! - x[i]!) - a[i]!) + fov / 2) / step), 0, RN - 1);
        see[i * RN + off] = Math.max(see[i * RN + off]!, v + 0.2);
        if (off) see[i * RN + off - 1] = Math.max(see[i * RN + off - 1]!, v * 0.4);
        if (off < RN - 1) see[i * RN + off + 1] = Math.max(see[i * RN + off + 1]!, v * 0.4);
      }
    }
  }

  /** The fixed opponents. A seeker goes round the rooms and runs at what it sees; a hider picks a far corner and changes when the light comes close. */
  private rule(i: number): [number, number] {
    const { x, y, a, see, atlas } = this;
    const seeker = i < SEEK;
    const fov = seeker ? LANTERN.fov : HIDER.fov;
    let best = -1;
    for (let r = 0; r < RN; r++) if (see[i * RN + r]! > (best < 0 ? 0 : see[i * RN + best]!)) best = r;
    const n = atlas.maps.length;
    const g = this.goal;
    if (seeker && best >= 0) return [clamp((-fov / 2 + (best * fov) / (RN - 1)) * 2, -1, 1), 1];
    const here = at(x[i]!, y[i]!);
    if (g[i]! < 0 || (seeker && atlas.maps[g[i]!]![here]! <= 1)) g[i] = seeker && g[i]! >= 0 ? (g[i]! + 1 + this.rng.int(Math.max(1, n - 1))) % n : this.rng.int(n);
    if (!seeker && best >= 0 && this.lit[i]! >= 0) {
      const danger = a[i]! - fov / 2 + (best * fov) / (RN - 1);
      const gone = wrap(atlas.way(x[i]!, y[i]!, g[i]!) - danger);
      if (Math.abs(gone) < 0.9 || atlas.maps[g[i]!]![here]! < 2) g[i] = (g[i]! + 1) % n;
    }
    if (!seeker && atlas.maps[g[i]!]![here]! === 0) return [0.3, -1];
    const want = wrap(atlas.way(x[i]!, y[i]!, g[i]!) - a[i]!);
    return [clamp(want * 2, -1, 1), Math.abs(want) > 1 ? 0 : 0.9];
  }

  private watch(tape: Tape) {
    const { x, y, v, crates } = this;
    const { acts } = tape;
    const { cells } = this.house;
    const wait = this.waiting > 0;
    for (let i = 0; i < N; i++) {
      if (this.found[i]! >= 0) {
        acts[6]!++;
        continue;
      }
      if (i < SEEK) {
        if (wait) continue;
        let sees = false;
        for (let r = 0; r < RN; r++) if (this.see[i * RN + r]! > 0) sees = true;
        acts[sees ? 1 : 0]!++;
        continue;
      }
      const stop = v[i]! < 25;
      acts[this.lit[i]! > 0 ? 5 : this.pushing[i] ? 4 : stop ? 2 : 3]!++;
      this.pushing[i] = 0;
      tape.visit(x[i]!, y[i]!);
      if (wait) continue;
      this.moments++;
      if (!stop) continue;
      this.still++;
      for (let k = 0; k < crates.length; k += 2)
        if (Math.hypot(crates[k]! - x[i]!, crates[k + 1]! - y[i]!) < CRATE_R + BODY + 10) {
          this.crate++;
          break;
        }
      const c = at(x[i]!, y[i]!);
      if ((cells[c - 1] || cells[c + 1]) && (cells[c - HOUSE_W] || cells[c + HOUSE_W])) this.corner++;
    }
  }

  tick(dt: number, keep = false, tape?: Tape) {
    const { x, y, a, v, sight, see, crates } = this;
    this.t += dt;
    const waiting = this.waiting;
    for (let i = 0; i < N; i++) {
      if (this.found[i]! >= 0) {
        this.found[i] = this.found[i]! + dt;
        continue;
      }
      const seeker = i < SEEK;
      if (seeker && waiting > 0) continue;
      const net = seeker ? this.seek?.[i] : this.hide?.[i - SEEK];
      const top = seeker ? SPEED.seek : SPEED.hide;
      let turn: number;
      let run: number;
      if (net) {
        const w = net.acts;
        const o0 = w.length - MEM;
        const m1 = w[o0]!;
        const m2 = w[o0 + 1]!;
        for (let r = 0; r < RN; r++) {
          w[r] = see[i * RN + r]!;
          w[RN + r] = 1 - Math.min(1, sight[i * RN + r]! / 130);
        }
        let q = RN * 2;
        let near = 130;
        w[q] = w[q + 1] = 0;
        for (let k = 0; k < crates.length; k += 2) {
          const dx = crates[k]! - x[i]!;
          const dy = crates[k + 1]! - y[i]!;
          const d = Math.hypot(dx, dy);
          if (d >= near) continue;
          near = d;
          const c = Math.cos(a[i]!);
          const s = Math.sin(a[i]!);
          w[q] = ((dx * c + dy * s) / d) * (1 - d / 130);
          w[q + 1] = ((dy * c - dx * s) / d) * (1 - d / 130);
        }
        q += 2;
        w[q++] = (x[i]! / HIDE_W) * 2 - 1;
        w[q++] = (y[i]! / HIDE_H) * 2 - 1;
        w[q++] = Math.cos(a[i]!);
        w[q++] = Math.sin(a[i]!);
        w[q++] = v[i]! / top;
        w[q++] = seeker ? (i ? 1 : -1) : i - SEEK - 1;
        w[q++] = waiting > 0 ? 1 : 0;
        w[q++] = m1;
        w[q] = m2;
        const o = net.forward();
        turn = w[o]!;
        run = (w[o + 1]! + 1) / 2;
        if (keep) (this.acts[i] ??= new Float32Array(w.length)).set(w);
      } else {
        [turn, run] = this.rule(i);
        run = Math.max(0, run);
      }
      a[i] = wrap(a[i]! + turn * TURN * dt);
      v[i] = v[i]! + clamp(run * top - v[i]!, -520 * dt, 420 * dt);
      this.move(i, Math.cos(a[i]!) * v[i]! * dt, Math.sin(a[i]!) * v[i]! * dt);
      if (seeker) {
        const c = at(x[i]!, y[i]!);
        if (!this.been[i]![c]) ((this.been[i]![c] = 1), this.steps[i]!++);
      } else this.lived[i - SEEK] = this.t;
    }
    if (waiting <= 0) {
      const range = LANTERN.range * this.p.lantern!;
      for (let j = SEEK; j < N; j++) {
        if (this.found[j]! >= 0) continue;
        let by = -1;
        for (let i = 0; i < SEEK; i++) {
          this.near[i] = Math.min(this.near[i]!, Math.hypot(x[i]! - x[j]!, y[i]! - y[j]!));
          if (this.sees(i, j, LANTERN.fov, range)) by = i;
        }
        this.lit[j] = by >= 0 ? this.lit[j]! + dt : Math.max(0, this.lit[j]! - dt * 0.5);
        if (this.lit[j]! >= EXPOSED) ((this.found[j] = 0), (this.caught[by] = this.caught[by]! + 1), tape?.mark(x[j]!, y[j]!));
      }
    }
    this.look();
    if (tape && Math.round(this.t / dt) % 8 === 0) this.watch(tape);
  }

  private free(x: number, y: number, r: number) {
    const { cells } = this.house;
    return !cells[at(x - r, y - r)] && !cells[at(x + r, y - r)] && !cells[at(x - r, y + r)] && !cells[at(x + r, y + r)];
  }
  private move(i: number, dx: number, dy: number) {
    const { x, y, crates } = this;
    // A crate in the way is pushed, slowly, if there is room behind it.
    for (let k = 0; k < crates.length; k += 2) {
      const ox = crates[k]! - (x[i]! + dx);
      const oy = crates[k + 1]! - (y[i]! + dy);
      const d = Math.hypot(ox, oy) || 1;
      const over = BODY + CRATE_R - d;
      if (over <= 0) continue;
      const px = (ox / d) * over;
      const py = (oy / d) * over;
      const go = (nx: number, ny: number) => {
        if (!this.free(nx, ny, CRATE_R - 1)) return false;
        for (let q = 0; q < crates.length; q += 2) if (q !== k && Math.hypot(crates[q]! - nx, crates[q + 1]! - ny) < CRATE_R * 2) return false;
        crates[k] = nx;
        crates[k + 1] = ny;
        return true;
      };
      const ok = go(crates[k]! + px * 0.5, crates[k + 1]! + py * 0.5) || go(crates[k]! + px * 0.5, crates[k + 1]!) || go(crates[k]!, crates[k + 1]! + py * 0.5);
      if (ok) ((this.pushing[i] = 1), i >= SEEK && (this.pushed += over * 0.5));
      dx -= px * (ok ? 0.5 : 1);
      dy -= py * (ok ? 0.5 : 1);
      this.v[i] = this.v[i]! * 0.95;
    }
    if (this.free(x[i]! + dx, y[i]!, BODY)) x[i] = x[i]! + dx;
    else this.v[i] = this.v[i]! * 0.96;
    if (this.free(x[i]!, y[i]! + dy, BODY)) y[i] = y[i]! + dy;
    else this.v[i] = this.v[i]! * 0.96;
  }
}

/** A game to play elsewhere. */
interface Job {
  s: Float32Array | null;
  h: Float32Array | null;
  seed: number;
  exam?: boolean;
}
interface Result {
  found: Float32Array;
  lived: Float32Array;
  steps: number[];
  near: Float32Array;
  still: number;
  crate: number;
  corner: number;
  moments: number;
  pushed: number;
  t: number;
}

const EXAMS = 4;
const EXAM = { lantern: 1, headStart: 5 };
const exam = (s: Float32Array, h: Float32Array): Job[] =>
  Array.from({ length: EXAMS }, (_, k) => [
    { s, h: null, seed: 3000 + k, exam: true },
    { s: null, h, seed: 4000 + k, exam: true },
  ]).flat();

const readHouse = (raw: unknown): House | null => {
  const s = raw as { cells?: unknown; crates?: unknown; door?: unknown } | undefined;
  if (!s) return null;
  const n = HOUSE_W * HOUSE_H;
  const pair = (p: unknown): p is [number, number] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] > CELL && p[0] < HIDE_W - CELL && p[1] > CELL && p[1] < HIDE_H - CELL;
  if (typeof s.cells !== "string" || s.cells.length !== n || !Array.isArray(s.crates) || s.crates.length > 16 || !s.crates.every(pair) || !pair(s.door)) return null;
  const cells = Uint8Array.from(s.cells, (c) => (c === "1" ? 1 : 0));
  for (let i = 0; i < n; i++) if (i < HOUSE_W || i >= n - HOUSE_W || i % HOUSE_W === 0 || i % HOUSE_W === HOUSE_W - 1) cells[i] = 1;
  cells[at(...s.door)] = 0;
  return { cells, crates: s.crates.map(([x, y]) => [x, y]), door: [s.door[0], s.door[1]] };
};

export class Hide implements Engine {
  readonly world = "cachecache" as const;
  readonly dt = 1 / 30;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal(ACTS);
  readonly scenic = ["found", "total", "waiting", "left", "round", "score"];
  leapt = 0;
  private tape = new Tape(ACTS.length, HIDE_W, HIDE_H);
  private leader: Hide | null = null;
  private readonly show: boolean;
  private habits = { still: 0, crate: 0, corner: 0, moments: 0, pushed: 0, games: 0 };
  readonly accepted: boolean;
  sceneRev = 1;
  p: Record<string, number>;
  house: House;
  private atlas: Atlas;
  private rng: Rng;
  private evo: [Evolution, Evolution];
  /** Seekers, then hiders. */
  pop: [Genome[], Genome[]];
  private fit = [new Float32Array(POP), new Float32Array(POP)] as const;
  private games: { g: Game; s: number; h: number; seed: number }[] = [];
  private round = 0;
  gen = 0;
  private epoch = 0;
  private picked = -1;
  skill = { seek: 0, hide: 0 };
  private hall: [{ skill: number; g: Genome }[], { skill: number; g: Genome }[]] = [[], []];
  private readonly replay: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(HIDE_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    this.house = readHouse(o.scene ?? o.brain?.scene) ?? makeHouse(o.seed, this.p.crates!);
    this.atlas = new Atlas(this.house);
    const eo = () => new Evolution(this.rng, { mutation: this.p.mutation!, elite: 2, sizes: SIZES });
    this.evo = [eo(), eo()];
    const read = (b?: BrainData) => {
      const d = b?.data as { seek?: unknown; hide?: unknown } | undefined;
      return [readGenomes(d?.seek, SIZES), readGenomes(d?.hide, SIZES)] as const;
    };
    const mine = read(o.brain);
    const both = mine[0].length > 0 && mine[1].length > 0;
    this.accepted = !o.brain || both;
    // Against another brain: this one seeks, the other hides.
    const other = read(o.rival)[1];
    const hiders = other.length ? other : mine[1];
    if (both) {
      this.gen = o.brain!.generation;
      this.hall = [mine[0].map((g) => ({ skill: 0, g })), hiders.map((g) => ({ skill: 0, g }))];
      this.remeasure();
    }
    this.pop = this.replay && both ? [mine[0], hiders] : [this.evo[0].start(POP, mine[0]), this.evo[1].start(POP, hiders)];
    this.deal();
  }

  private game(s: Float32Array | null, h: Float32Array | null, seed: number, p = this.p) {
    const team = (w: Float32Array | null, n: number) => w && Array.from({ length: n }, () => new Net(SIZES, w));
    return new Game(team(s, SEEK), team(h, HIDE), this.house, this.atlas, p, new Rng(seed));
  }
  private deal() {
    this.epoch++;
    this.picked = -1;
    this.games = this.fixtures().map((f) => ({ ...f, g: this.game(this.side(0, f.s, f.h), this.side(1, f.h, f.s), f.seed) }));
  }
  /** Who plays: someone of today, or an old champion when the place is negative. */
  private side(k: 0 | 1, i: number, other: number): Float32Array {
    return i >= 0 ? this.pop[k][i]!.w : this.hall[k][other % this.hall[k].length]!.g.w;
  }
  private fixtures(): { s: number; h: number; seed: number }[] {
    const seed = () => this.rng.int(1e9);
    if (this.replay || this.show) return [{ s: this.round % this.pop[0].length, h: this.round % this.pop[1].length, seed: seed() }];
    // Old champions come back once per generation, so that their tricks are not forgotten.
    if (this.round === 2 && this.hall[0].length > 0) return [...this.pop[0].map((_, s) => ({ s, h: -1, seed: seed() })), ...this.pop[1].map((_, h) => ({ s: -1, h, seed: seed() }))];
    const order = this.rng.shuffle(this.pop[1].map((_, i) => i));
    return this.pop[0].map((_, s) => ({ s, h: order[s]!, seed: seed() }));
  }

  share(n: number): Share[] | null {
    if (this.round || this.games[0]!.g.t || this.replay || this.leader) return null;
    this.plan = this.games.map(({ s, h, seed }) => ({ s, h, seed }));
    for (this.round = 1; this.round < 3; this.round++) this.plan.push(...this.fixtures());
    this.round = 0;
    return this.cut(this.plan.map((f) => ({ s: this.side(0, f.s, f.h), h: this.side(1, f.h, f.s), seed: f.seed })), n);
  }
  private plan: { s: number; h: number; seed: number }[] | null = null;
  private pieces = 1;
  private cut(jobs: Job[], n: number): Share[] {
    this.pieces = Math.min(n, jobs.length);
    return Array.from({ length: this.pieces }, (_, k) => ({ p: this.p, jobs: jobs.filter((_, i) => i % this.pieces === k) }));
  }
  run(q: Share): Part {
    this.p = q.p as Record<string, number>;
    const results = (q.jobs as Job[]).map((j): Result => {
      const g = this.game(j.s, j.h, j.seed, j.exam ? { ...this.p, ...EXAM } : this.p);
      while (!g.over) g.tick(this.dt, false, j.exam ? undefined : this.tape);
      const { found, lived, steps, near, still, crate, corner, moments, pushed, t } = g;
      return { found, lived, steps, near, still, crate, corner, moments, pushed, t };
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
      this.tally.add([0, 1, 2].filter((j) => all(0).found[SEEK + j]! >= 0).length);
      this.plan.forEach(({ s, h }, k) => this.absorb(all(k), s, h));
      this.leapt += [0, 1, 2].reduce((t, r) => t + all(r * POP).t, 0);
      this.plan = null;
      const [s, h] = this.champions();
      return this.cut(exam(s.w, h.w), this.pieces);
    }
    this.breed(this.grade(Array.from({ length: EXAMS * 2 }, (_, k) => all(k))));
    this.deal();
    return null;
  }

  mirror(leader: Engine) {
    this.leader = leader as Hide;
    this.adopt();
  }
  private adopt() {
    const l = this.leader!;
    this.p = l.p;
    this.gen = l.gen;
    if (l.house !== this.house) ((this.house = l.house), (this.atlas = l.atlas), this.sceneRev++);
    this.pop = l.pop;
    this.round = 0;
    this.deal();
  }
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.gen = x;
    this.round = 0;
    this.pop = mind as [Genome[], Genome[]];
    this.deal();
  }

  tick() {
    let on = false;
    const tape = this.replay || this.show ? undefined : this.tape;
    for (let i = 0; i < this.games.length; i++) {
      const { g } = this.games[i]!;
      if (g.over) continue;
      g.tick(this.dt, i === 0, tape);
      on = true;
    }
    if (on && !(this.games.length < 2 && this.games[0]!.g.over)) return;
    this.tally.add([0, 1, 2].filter((j) => this.games[0]!.g.found[SEEK + j]! >= 0).length);
    if (this.leader) return this.adopt();
    if (!this.show) for (const { g, s, h } of this.games) this.absorb(g, s, h);
    this.round++;
    if (!this.replay && !this.show && this.round >= 3) {
      this.round = 0;
      const [s, h] = this.champions();
      this.breed(this.measure(s, h));
    }
    this.deal();
  }
  private absorb(g: Result, s: number, h: number) {
    let found = 0;
    let lived = 0;
    for (let j = 0; j < HIDE; j++) ((lived += (g.found[SEEK + j]! >= 0 ? g.lived[j]! - this.p.headStart! : HUNT) / HUNT / HIDE), (found += g.found[SEEK + j]! >= 0 ? 1 / HIDE : 0));
    if (s >= 0) this.fit[0][s]! += found * 1.5 + (1 - lived) + Math.min(1, (g.steps[0]! + g.steps[1]!) / 160) * 0.35 + (2 - Math.min(1, g.near[0]! / 500) - Math.min(1, g.near[1]! / 500)) * 0.1;
    if (h >= 0) this.fit[1][h]! += lived + (1 - found) * 0.6;
    for (const k of ["still", "crate", "corner", "moments", "pushed"] as const) this.habits[k] += g[k];
    this.habits.games++;
  }
  private champions(): [Genome, Genome] {
    const best = (k: 0 | 1) => {
      const f = this.fit[k];
      let b = 0;
      for (let i = 1; i < POP; i++) if (f[i]! > f[b]!) b = i;
      return this.pop[k][b]!;
    };
    return [best(0), best(1)];
  }

  private breed(skill: { seek: number; hide: number }) {
    this.gen++;
    const champ = this.champions();
    this.skill = skill;
    this.series.push(this.gen, { seekers: this.skill.seek * 100, hiders: this.skill.hide * 100 });
    this.lineages.push(shares(this.pop[0]));
    if (this.lineages.length > 400) this.lineages.shift();
    this.note(champ);
    for (const k of [0, 1] as const) {
      const hall = this.hall[k];
      hall.push({ skill: k ? this.skill.hide : this.skill.seek, g: copy(champ[k]!) });
      hall.sort((a, b) => b.skill - a.skill);
      if (hall.length > 5) hall.length = 5;
      this.evo[k].o.mutation = this.p.mutation!;
      this.pop[k] = this.evo[k].next(this.pop[k], this.fit[k]);
      this.pop[k][POP - 1] = { ...copy(hall[this.gen % hall.length]!.g), from: -1 };
      this.fit[k].fill(0);
    }
  }

  private note(champ: [Genome, Genome]) {
    const { gen: x, journal, habits: h } = this;
    const of = (v: number) => (v / (h.moments || 1)) * 100;
    journal.close(x, {
      scores: this.fit[1],
      tape: this.tape,
      brains: this.pop[1].map((g) => g.w),
      extra: { still: of(h.still), crate: of(h.crate), corner: of(h.corner), pushed: h.pushed / h.games, seekers: this.skill.seek * 100, hiders: this.skill.hide * 100 },
      mind: [[champ[0]], [champ[1]]],
    });
    this.habits = { still: 0, crate: 0, corner: 0, moments: 0, pushed: 0, games: 0 };
    if (x < 9) return;
    const grew = (key: string, least: number, id: string) => {
      const a = journal.mean(key, 0, 3);
      const b = journal.mean(key, -4);
      if (b > least && b > a * 1.6) journal.say(x, id, { a, b });
    };
    grew("crate", 6, "cachecache.crate");
    grew("corner", 12, "cachecache.corner");
    grew("still", 40, "cachecache.still");
    grew("pushed", 40, "cachecache.push");
    const d = journal.mean("seekers", -4) - journal.mean("hiders", -4);
    const side = d > 12 ? 1 : d < -12 ? -1 : 0;
    if (side && side !== this.ahead) (journal.say(x, side > 0 ? "cachecache.seekers" : "cachecache.hiders", { a: journal.mean("seekers", -4), b: journal.mean("hiders", -4) }, false), (this.ahead = side));
  }
  private ahead = 0;

  /** Always the same games: the seekers against hiders who know the house, and the other way round. */
  private measure(s: Genome, h: Genome) {
    return this.grade(
      exam(s.w, h.w).map((j) => {
        const g = this.game(j.s, j.h, j.seed, { ...this.p, ...EXAM });
        while (!g.over) g.tick(this.dt);
        return g;
      }),
    );
  }
  private grade(played: Result[]) {
    const out = { seek: 0, hide: 0 };
    const games = EXAMS;
    for (let k = 0; k < games; k++) {
      const a = played[k * 2]!;
      const b = played[k * 2 + 1]!;
      for (let j = 0; j < HIDE; j++) {
        // Being found at once is worth 0, never being found 1, in proportion in between.
        const part = (g: Result) => (g.found[SEEK + j]! >= 0 ? Math.max(0, g.lived[j]! - 5) / HUNT : 1);
        out.seek += (1 - part(a)) / HIDE / games;
        out.hide += part(b) / HIDE / games;
      }
    }
    return out;
  }
  private remeasure() {
    const n = Math.min(this.hall[0].length, this.hall[1].length);
    for (let i = 0; i < n; i++) {
      const m = this.measure(this.hall[0][i]!.g, this.hall[1][i]!.g);
      this.hall[0][i]!.skill = m.seek;
      this.hall[1][i]!.skill = m.hide;
      if (!i) this.skill = m;
    }
    for (const h of this.hall) h.sort((a, b) => b.skill - a.skill);
  }

  frame(): HideFrame {
    const { g, s, h } = this.games[0]!;
    let sel = this.picked;
    if (sel < 0 || g.found[sel]! >= 0) sel = g.waiting > 0 ? SEEK + Math.max(0, [0, 1, 2].findIndex((j) => g.found[SEEK + j]! < 0)) : g.caught[1]! > g.caught[0]! ? 1 : 0;
    const net = (sel < SEEK ? g.seek![sel] : g.hide![sel - SEEK])!;
    const beams = 37;
    const range = LANTERN.range * this.p.lantern!;
    const light = new Float32Array(SEEK * beams);
    if (g.waiting <= 0) for (let i = 0; i < SEEK; i++) for (let r = 0; r < beams; r++) light[i * beams + r] = g.ray(g.x[i]!, g.y[i]!, g.a[i]! - LANTERN.fov / 2 + (r / (beams - 1)) * LANTERN.fov, range);
    let found = 0;
    for (let j = SEEK; j < N; j++) found += g.found[j]! >= 0 ? 1 : 0;
    return {
      epoch: this.epoch,
      t: g.t,
      sel,
      hud: { ...this.tally.hud, generation: this.gen, found, total: HIDE, waiting: g.waiting, left: Math.max(0, this.p.headStart! + HUNT - g.t), round: this.round + 1, seekSkill: this.skill.seek * 100, hideSkill: this.skill.hide * 100, score: found },
      net: { sizes: SIZES, acts: (g.acts[sel] ?? net.acts).slice(), weights: net.w, inputs: INPUTS, outputs: OUTPUTS },
      x: g.x.slice(),
      y: g.y.slice(),
      a: g.a.slice(),
      v: g.v.slice(),
      found: g.found.slice(),
      lit: g.lit.map((v) => Math.min(1, v / EXPOSED)),
      crates: g.crates.slice(),
      beams,
      light,
      waiting: g.waiting,
      range,
      lineage: [this.pop[0][Math.max(0, s)]?.lineage ?? 0, this.pop[1][Math.max(0, h)]?.lineage ?? 0],
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    const { g } = this.games[0]!;
    if (m.type === "pick") {
      let d = 34 ** 2;
      this.picked = -1;
      for (let i = 0; i < N; i++) {
        const q = (g.x[i]! - m.x!) ** 2 + (g.y[i]! - m.y! - 14) ** 2;
        if (g.found[i]! < 0 && q < d) ((d = q), (this.picked = i));
      }
      return;
    }
    const x = m.x!;
    const y = m.y!;
    const i = at(x, y);
    const cx = i % HOUSE_W;
    const cy = (i / HOUSE_W) | 0;
    if (x < CELL || y < CELL || x >= HIDE_W - CELL || y >= HIDE_H - CELL) return;
    if (m.type === "paint") {
      const v = m.value === 1 || m.value === "1" ? 1 : 0;
      if (this.house.cells[i] === v) return;
      const [dx, dy] = this.house.door;
      if (v && Math.hypot((cx + 0.5) * CELL - dx, (cy + 0.5) * CELL - dy) < CELL * 1.6) return;
      const cells = this.house.cells.slice();
      cells[i] = v;
      this.house = { ...this.house, cells, crates: this.house.crates.filter(([a, b]) => !v || Math.abs(a - (cx + 0.5) * CELL) > CELL / 2 + CRATE_R || Math.abs(b - (cy + 0.5) * CELL) > CELL / 2 + CRATE_R) };
    } else if (m.type === "block") {
      const k = this.house.crates.findIndex(([a, b]) => Math.hypot(a - x, b - y) < CRATE_R + 6);
      if (k >= 0) this.house = { ...this.house, crates: this.house.crates.filter((_, q) => q !== k) };
      else if (!this.house.cells[i] && this.house.crates.length < 16) this.house = { ...this.house, crates: [...this.house.crates, centre(i)] };
      else return;
    } else return;
    this.sceneRev++;
    this.atlas = new Atlas(this.house);
    this.round = 0;
    this.fit[0].fill(0);
    this.fit[1].fill(0);
    this.deal();
    this.stale = true;
  }
  private stale = false;

  scene() {
    return { cells: [...this.house.cells].join(""), crates: this.house.crates, door: this.house.door };
  }

  save(): BrainData {
    if (this.stale && this.hall[0].length) ((this.stale = false), this.remeasure());
    const out = (k: 0 | 1) => (this.hall[k].length ? this.hall[k].map((h) => h.g) : this.pop[k].slice(0, 3)).slice(0, 4).map((g) => ({ w: pack(g.w), l: g.lineage }));
    return {
      v: 1,
      world: "cachecache",
      score: Math.round(((this.hall[0][0]?.skill ?? 0) + (this.hall[1][0]?.skill ?? 0)) * 50),
      generation: this.gen,
      params: { ...this.p },
      scene: this.scene(),
      data: { seek: out(0), hide: out(1) },
    };
  }
}
