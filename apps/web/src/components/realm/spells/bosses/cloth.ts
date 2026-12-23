import { cutPlate, rnd, shape, type P } from "../ink";

/** Cloth, armour and fire: what the horrors that are not dragons are made of. */

export interface Drape {
  /** Both edges from top to bottom, with as many points on each side. */
  left: P[];
  right: P[];
  folds: number;
  /** How the folds slide: a robe that moves. */
  shift?: number;
  /** Depth of the rags of its hem; 0 for a clean one. */
  rags?: number;
  light?: number;
  line?: string;
  fill?: string;
  gap?: number;
  seed?: number;
}
/** A hanging cloth: ribbons across it, swollen on the crest of each fold and dying in its hollow. */
export function drape(g: CanvasRenderingContext2D, { left, right, folds, shift = 0, rags = 0, light = 1, line = "#F2EDE3", fill, gap = 3.8, seed = 0 }: Drape) {
  const n = left.length - 1;
  const a = left[n]!;
  const b = right[n]!;
  const hem: [number, number, 0?][] = [];
  if (rags) {
    const m = 13;
    for (let i = 1; i < m; i++) {
      const f = i / m;
      hem.push([a[0] + (b[0] - a[0]) * f + (rnd(seed + i) - 0.5) * 12, a[1] + (b[1] - a[1]) * f + (i % 2 ? rags * (0.6 + 0.8 * rnd(seed + i * 3)) : -rags * 0.5 * rnd(seed + i)), 0]);
    }
  } else hem.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 12]);
  const path = shape([...left, ...hem, ...[...right].reverse()].map((p) => p as [number, number, 0?]));
  const xs = [...left, ...right].map((p) => p[0]);
  const y0 = Math.min(left[0]![1], right[0]![1]);
  const y1 = Math.max(a[1], b[1]) + rags * 1.5;
  /** The edge's x at a height. */
  const edge = (side: P[], y: number) => {
    for (let i = 0; i < side.length - 1; i++) if (y <= side[i + 1]![1] || i === side.length - 2) return side[i]![0] + (side[i + 1]![0] - side[i]![0]) * Math.max(0, Math.min(1, (y - side[i]![1]) / (side[i + 1]![1] - side[i]![1] || 1)));
    return side[0]![0];
  };
  const tone = (x: number, y: number) => {
    const l = edge(left, y);
    const r = edge(right, y);
    const u = (x - l) / (r - l || 1);
    const f = (y - y0) / (y1 - y0);
    const wave = Math.sin(u * folds * 6.283 + shift + Math.sin(f * 3 + u * 2) * 0.7) * 0.5 + 0.5;
    return (0.08 + 0.92 * wave * wave) * (0.16 + 0.95 * u * u) * light * (1.1 - 0.35 * f);
  };
  cutPlate(g, path, { box: [Math.min(...xs) - 6, y0 - 6, Math.max(...xs) + 6, y1 + 6], tone, angle: 0.1, gap, line, rim: 1.4, fill });
  return path;
}

/** Plates riveted along a line. */
export function rivets(g: CanvasRenderingContext2D, pts: P[], r = 2.4) {
  g.fillStyle = "#0E0E10";
  g.beginPath();
  for (const [x, y] of pts) (g.moveTo(x + r + 1, y), g.arc(x, y, r + 1, 0, 7));
  g.fill();
  g.fillStyle = "#CFC9BE";
  g.beginPath();
  for (const [x, y] of pts) (g.moveTo(x + r * 0.4 + r * 0.6, y - r * 0.4), g.arc(x + r * 0.4, y - r * 0.4, r * 0.6, 0, 7));
  g.fill();
}

/** Points of an arc, for rivets, teeth and rays. */
export const arc = (x: number, y: number, rx: number, ry: number, from: number, to: number, n: number): P[] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + ((to - from) * i) / Math.max(1, n - 1);
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  });

/** A small quiet flame cut in three tongues, pointing up. */
export function tongue(g: CanvasRenderingContext2D, x: number, y: number, h: number, t: number, outer: string, inner: string) {
  for (const [k, c, ph] of [[1, outer, 0], [0.58, inner, 1.3]] as const) {
    const s = Math.sin(t * 3.1 + ph) * h * 0.09;
    const w = h * 0.3 * k;
    const H = h * k * (1 + 0.08 * Math.sin(t * 4.3 + ph));
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x, y + h * 0.1);
    g.bezierCurveTo(x - w * 1.5, y - H * 0.05, x - w * 0.8, y - H * 0.5, x + s, y - H);
    g.bezierCurveTo(x + w * 0.4, y - H * 0.62, x + w * 1.6, y - H * 0.2, x, y + h * 0.1);
    g.fill();
  }
}
