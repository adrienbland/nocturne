import { Rng, clamp, round } from "./core";

/** A closed road: a smooth centre line and the same width everywhere. */
export const TRACK_W = 1200;
export const TRACK_H = 720;
const STEP = 8;
const CELL = 6;

export interface Track {
  /** The points it was made from, to save and share it. */
  points: [number, number][];
  half: number;
  x: Float32Array;
  y: Float32Array;
  /** Direction and curvature of the road at each sample. */
  a: Float32Array;
  k: Float32Array;
  n: number;
  length: number;
}

const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

/** Points evenly spaced along a closed line. */
function resample(pts: [number, number][], step: number): [number, number][] {
  const n = pts.length;
  const cum = [0];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[(i + 1) % n]!;
    cum.push(cum[i]! + Math.hypot(bx - ax, by - ay));
  }
  const total = cum[n]!;
  const m = Math.max(12, Math.round(total / step));
  const out: [number, number][] = [];
  let j = 0;
  for (let i = 0; i < m; i++) {
    const d = (i / m) * total;
    while (cum[j + 1]! < d) j++;
    const f = (d - cum[j]!) / Math.max(1e-6, cum[j + 1]! - cum[j]!);
    const [ax, ay] = pts[j]!;
    const [bx, by] = pts[(j + 1) % n]!;
    out.push([ax + (bx - ax) * f, ay + (by - ay) * f]);
  }
  return out;
}

export function buildTrack(given: [number, number][], half = 36): Track {
  // Rounded first: a road read again from a file is exactly the same road.
  const points = given.map(([x, y]): [number, number] => [round(x, 1), round(y, 1)]);
  const dense: [number, number][] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = [points[(i - 1 + n) % n]!, points[i]!, points[(i + 1) % n]!, points[(i + 2) % n]!] as const;
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      dense.push([catmull(p[0][0], p[1][0], p[2][0], p[3][0], t), catmull(p[0][1], p[1][1], p[2][1], p[3][1], t)]);
    }
  }
  const pts = resample(dense, STEP);
  const m = pts.length;
  const x = Float32Array.from(pts, (p) => p[0]);
  const y = Float32Array.from(pts, (p) => p[1]);
  const a = new Float32Array(m);
  const k = new Float32Array(m);
  for (let i = 0; i < m; i++) a[i] = Math.atan2(y[(i + 1) % m]! - y[(i - 1 + m) % m]!, x[(i + 1) % m]! - x[(i - 1 + m) % m]!);
  let length = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    length += Math.hypot(x[j]! - x[i]!, y[j]! - y[i]!);
    let d = a[(i + 3) % m]! - a[(i - 3 + m) % m]!;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    k[i] = d / (6 * STEP);
  }
  return { points, half, x, y, a, k, n: m, length };
}

/** Tight bends or two pieces of road too close: a car could cut from one to the other. */
export function trackProblem(t: Track): "short" | "tight" | "close" | null {
  if (t.length < 900) return "short";
  for (let i = 0; i < t.n; i++) if (Math.abs(t.k[i]!) > 1 / (t.half * 0.9)) return "tight";
  const gap = Math.ceil((t.half * 4.5) / STEP);
  for (let i = 0; i < t.n; i += 2)
    for (let j = i + gap; j < t.n; j += 2) {
      if (t.n - (j - i) < gap) break;
      if (Math.hypot(t.x[i]! - t.x[j]!, t.y[i]! - t.y[j]!) < t.half * 2.25) return "close";
    }
  return null;
}

export function generateTrack(seed: number): Track {
  const rng = new Rng(seed);
  let fallback: Track | null = null;
  for (let tries = 0; tries < 400; tries++) {
    const n = 9 + rng.int(6);
    const pts: [number, number][] = [];
    const rough = 0.62 - tries * 0.0012;
    for (let i = 0; i < n; i++) {
      const a = ((i + rng.range(-0.28, 0.28)) / n) * Math.PI * 2;
      const r = 1 - rng.next() * rough;
      pts.push([clamp(TRACK_W / 2 + Math.cos(a) * r * 535, 62, TRACK_W - 62), clamp(TRACK_H / 2 + Math.sin(a) * r * 300, 60, TRACK_H - 60)]);
    }
    const t = buildTrack(pts);
    const inside = t.x.every((x) => x > 50 && x < TRACK_W - 50) && t.y.every((y) => y > 48 && y < TRACK_H - 48);
    if (!inside) continue;
    const p = trackProblem(t);
    if (!p && t.length > 2300) return t;
    if (!p) fallback ??= t;
  }
  return fallback ?? buildTrack([[180, 360], [330, 130], [870, 130], [1020, 360], [870, 590], [330, 590]]);
}

/** A line drawn by hand becomes a road: evenly spaced points, smoothed until the bends can be driven. */
export function trackFromStroke(stroke: [number, number][]): Track | { problem: "short" | "tight" | "close" } {
  const inBox = stroke.map(([x, y]) => [clamp(x, 56, TRACK_W - 56), clamp(y, 56, TRACK_H - 56)] as [number, number]);
  if (inBox.length < 8) return { problem: "short" };
  let pts = resample(inBox, 26);
  let last: "short" | "tight" | "close" = "tight";
  for (let i = 0; i < 160; i++) {
    const n = pts.length;
    pts = pts.map(([x, y], j) => {
      const [ax, ay] = pts[(j - 1 + n) % n]!;
      const [bx, by] = pts[(j + 1) % n]!;
      return [x * 0.5 + (ax + bx) * 0.25, y * 0.5 + (ay + by) * 0.25];
    });
    if (i < 3 || i % 3) continue;
    const t = buildTrack(resample(pts, 52));
    const p = trackProblem(t);
    if (!p) return t;
    last = p;
    if (p === "short") break;
  }
  return { problem: last };
}

/** Distance to the centre line, sampled on a grid: rays walk through it in a few steps. */
export class Field {
  readonly w = Math.ceil(TRACK_W / CELL) + 2;
  readonly h = Math.ceil(TRACK_H / CELL) + 2;
  readonly d = new Float32Array(this.w * this.h);
  constructor(readonly t: Track) {
    // Exact distances near the road, spread outwards in two passes.
    const { d, w, h } = this;
    d.fill(1e6);
    const reach = Math.ceil((t.half + 30) / CELL);
    for (let i = 0; i < t.n; i++) {
      const gx = Math.round(t.x[i]! / CELL);
      const gy = Math.round(t.y[i]! / CELL);
      for (let y = Math.max(0, gy - reach); y <= Math.min(h - 1, gy + reach); y++)
        for (let x = Math.max(0, gx - reach); x <= Math.min(w - 1, gx + reach); x++) {
          const v = Math.hypot(x * CELL - t.x[i]!, y * CELL - t.y[i]!);
          if (v < d[y * w + x]!) d[y * w + x] = v;
        }
    }
    const relax = (i: number, j: number, c: number) => {
      if (d[j]! + c < d[i]!) d[i] = d[j]! + c;
    };
    const D = CELL * Math.SQRT2;
    for (let y = 1; y < h; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        relax(i, i - 1, CELL), relax(i, i - w, CELL), relax(i, i - w - 1, D), relax(i, i - w + 1, D);
      }
    for (let y = h - 2; y >= 0; y--)
      for (let x = w - 2; x > 0; x--) {
        const i = y * w + x;
        relax(i, i + 1, CELL), relax(i, i + w, CELL), relax(i, i + w + 1, D), relax(i, i + w - 1, D);
      }
  }
  /** Room left before the edge of the road (negative once outside). */
  room(x: number, y: number): number {
    const fx = clamp(x / CELL, 0, this.w - 1.001);
    const fy = clamp(y / CELL, 0, this.h - 1.001);
    const ix = fx | 0;
    const iy = fy | 0;
    const u = fx - ix;
    const v = fy - iy;
    const i = iy * this.w + ix;
    const { d } = this;
    return this.t.half - ((d[i]! * (1 - u) + d[i + 1]! * u) * (1 - v) + (d[i + this.w]! * (1 - u) + d[i + this.w + 1]! * u) * v);
  }
  ray(x: number, y: number, a: number, max: number): number {
    const c = Math.cos(a);
    const s = Math.sin(a);
    let r = 0;
    for (let i = 0; i < 40 && r < max; i++) {
      const e = this.room(x + c * r, y + s * r);
      if (e < 1.2) break;
      r += e;
    }
    return Math.min(r, max);
  }
}
