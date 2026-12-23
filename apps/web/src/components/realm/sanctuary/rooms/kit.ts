import { COOL, WARM, type Light } from "../art";
import { beam, flame } from "../light";
import { board, cobweb, scaffold } from "../parts";
import { clamp, disc, dry, easel, fill, hatch, poly, rng, stroke, T, type G, type Plate } from "../pen";
import type { Sky } from "../season";
import { room, type RoomId } from "../world";

/** What several rooms share: rows of flames and their light, moonbeams, and what a closed room looks like. */
export type Tips = readonly (readonly [number, number])[];

/** One light for a cluster of flames: ten small ones cost ten times more and look the same. */
export function lampOf(tips: Tips, r: number, a = 0.8, c: readonly [number, number, number] = WARM): Light {
  const x = tips.reduce((n, p) => n + p[0], 0) / tips.length;
  const y = tips.reduce((n, p) => n + p[1], 0) / tips.length;
  return { x, y, r, c, a, flame: Math.round(x * 0.37) % 97 };
}
export function flames(g: G, tips: Tips, s: number, t: number) {
  tips.forEach(([x, y], i) => flame(g, x, y, s, t, x * 0.13 + i));
}
/** The slope of the moonbeams: where the moon stands in its course. */
export const slope = (sky: Sky) => clamp((0.5 - sky.moonX) * 1.5, -0.75, 0.75);
/** What comes in through a window: moon by night, a colder and wider day. */
export function shaft(g: G, sky: Sky, cx: number, base: number, w: number, h: number, floor: number) {
  const day = sky.day * 0.5;
  if (sky.moon > 0.05) beam(g, cx, base, w, h, floor, slope(sky), sky.moon * 0.5);
  if (day > 0.05) beam(g, cx, base, w, h, floor, 0.42, day * 0.55, "226,220,206");
}
export function shaftLight(sky: Sky, cx: number, base: number, floor: number, a = 1): Light {
  const s = sky.day > 0.4 ? 0.42 : slope(sky);
  return { x: cx + (floor - base) * s * 0.6, y: base + (floor - base) * 0.5, r: (floor - base) * 1.15, c: COOL, a: clamp((sky.moon * 0.42 + sky.day * 0.3) * a) };
}

/** A room that waits: boards, a cloth, a sign with its lock. */
export function closed(g: G, id: RoomId, x0 = room(id).x0, x1 = room(id).x1, top = room(id).y0, floor = room(id).y1) {
  scaffold(g, x0, x1, top, floor, id.length * 7 + 3);
  board(g, room(id).stand, floor - 118, 56, 30);
  cobweb(g, x0, top, 1, 46);
  cobweb(g, x1, top, -1, 58);
}
/** Dust, crumbs of stone: what lies on the floor of a place nobody sweeps. */
export function rubble(g: G, x0: number, x1: number, y: number, n: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * (x1 - x0);
    const s = 1.5 + r() * r() * 7;
    const p = poly([x - s, y, x - s * 0.7, y - s * 0.8, x + s * 0.2, y - s * (0.9 + r() * 0.3), x + s, y - s * 0.3, x + s * 1.1, y]);
    fill(g, p, T.stone, T.joint, 0.9);
    if (s > 3) hatch(g, p, [x - s, y - s * 1.3, s * 2.2, s * 1.3], { a: 0.9, gap: 2, w: 0.6 });
  }
}
/** A sheet of paper or skin with a few lines of writing on it. */
export function sheet(g: G, x: number, y: number, w: number, h: number, a: number, seed: number, o: { seal?: boolean; tone?: string; lines?: number } = {}) {
  const r = rng(seed);
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const p = poly([-w / 2, 0, w / 2, r() * 1.5, w / 2 - r() * 1.5, h, -w / 6, h - 1.2, -w / 2 + r(), h - r() * 2]);
  fill(g, p, o.tone ?? "#cfc3a8", T.joint, 0.9);
  const n = o.lines ?? Math.floor((h - 7) / 3.6);
  for (let i = 0; i < n; i++) stroke(g, [-w / 2 + 3, 5 + i * 3.6, w / 2 - 3 - r() * w * 0.4, 5 + i * 3.6 + (r() - 0.5)], "#4b4238", 0.7);
  stroke(g, [w / 2 - 1, 2, w / 2 - 2, h - 1], "#8f846c", 0.8);
  if (o.seal) {
    fill(g, disc(w * 0.18, h - 5, 4.2), T.cloth, T.clothDark, 0.8);
    fill(g, disc(w * 0.18 - 1, h - 6, 1.6), T.clothLit);
  }
  g.fillStyle = T.ironLit;
  g.fill(disc(0, 2, 1.2));
  g.restore();
}
/** Letters nobody can read, one after the other: a line of writing at a distance. */
export function script(g: G, x: number, y: number, w: number, c: string, seed: number, h = 3) {
  const r = rng(seed);
  g.strokeStyle = c;
  g.lineWidth = 0.7;
  g.beginPath();
  let xx = x;
  while (xx < x + w) {
    const l = 2 + r() * 5;
    for (let k = 0; k < l; k += 1.7) {
      g.moveTo(xx + k, y);
      g.lineTo(xx + k + 0.4, y - h * (0.4 + r() * 0.8));
    }
    xx += l + 2.2;
  }
  g.stroke();
}
/** A suit of armour standing guard on its base, a halberd in its hand. */
export function armour(g: G, x: number, y: number, dir: 1 | -1 = 1, h = 92) {
  g.save();
  g.translate(x, y);
  g.scale((dir * h) / 92, h / 92);
  const lit = "#aeb0ba";
  const mid = "#5d5f69";
  const line = "#1a1a1e";
  fill(g, poly([-17, 0, -14, -8, 14, -8, 17, 0]), T.stone, T.joint, 1);
  // The halberd, planted.
  stroke(g, [20, -4, 20, -104], line, 4.4);
  stroke(g, [20, -4, 20, -104], T.wood, 2.8);
  fill(g, new Path2D("M20 -118 L23 -104 L20 -100 L17 -104 Z"), lit, line, 1);
  fill(g, new Path2D("M21 -104 C31 -108 34 -100 33 -92 C29 -97 25 -96 21 -94 Z"), mid, lit, 0.9);
  fill(g, new Path2D("M19 -101 L10 -99 L19 -95 Z"), mid, lit, 0.8);
  // Legs: greaves, knees, thighs.
  for (const s of [-1, 1]) {
    fill(g, new Path2D(`M${s * 6 - 5} -8 L${s * 6 + 7} -8 L${s * 6 + 4} -12 L${s * 6 - 4} -13 Z`), mid, line, 0.9);
    fill(g, new Path2D(`M${s * 6 - 4} -12 L${s * 6 + 4} -12 L${s * 6 + 4.6} -29 L${s * 6 - 4.6} -29 Z`), mid, line, 1);
    fill(g, new Path2D(`M${s * 6 - 5} -30 L${s * 6 + 5} -30 L${s * 6 + 6} -47 L${s * 6 - 6} -47 Z`), mid, line, 1);
    fill(g, disc(s * 6, -30, 5.4, 4), lit, line, 1);
    stroke(g, [s * 6 - 2, -14, s * 6 - 2.4, -26], lit, 1);
    stroke(g, [s * 6 - 2.6, -34, s * 6 - 3, -45], lit, 1);
  }
  // Skirt of lames, cuirass, gorget.
  for (let i = 0; i < 3; i++) fill(g, new Path2D(`M${-11 - i} ${-54 + i * 4} L${11 + i} ${-54 + i * 4} L${12 + i} ${-49 + i * 4} L${-12 - i} ${-49 + i * 4} Z`), mid, line, 0.9);
  const cuirass = new Path2D("M-13 -76 C-16 -66 -12 -58 -11 -53 L11 -53 C12 -58 16 -66 13 -76 C6 -80 -6 -80 -13 -76 Z");
  fill(g, cuirass, mid, line, 1.1);
  hatch(g, cuirass, [1, -80, 15, 28], { a: 1.2, gap: 2.4, w: 0.8, c: line });
  stroke(g, [0, -78, 0.6, -54], lit, 1);
  stroke(g, [-9, -74, -9, -60], lit, 1.4);
  // Arms: one hangs, one holds.
  fill(g, new Path2D("M-13 -75 C-20 -72 -20 -60 -18 -52 L-13 -52 L-12 -68 Z"), mid, line, 1);
  fill(g, new Path2D("M13 -74 C20 -72 21 -64 22 -58 L17 -55 L11 -66 Z"), mid, line, 1);
  fill(g, disc(-15.5, -49, 3.4), mid, line, 0.9);
  fill(g, disc(20, -57, 3.8), mid, line, 0.9);
  for (const s of [-1, 1]) {
    fill(g, disc(s * 13.5, -74, 6.4, 5.4), mid, line, 1);
    g.strokeStyle = lit;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(s * 13.5, -74, 4.4, 3.5, 5);
    g.stroke();
  }
  // The helm: a slit, a crest, a red plume.
  fill(g, new Path2D("M-6 -80 L-7 -90 C-7 -99 7 -99 7 -90 L6 -80 L0 -77 Z"), mid, line, 1.1);
  stroke(g, [-6, -89, 6.4, -89], T.night, 2.2);
  stroke(g, [0, -96, 0, -79], lit, 0.9);
  for (const k of [-3, 3]) stroke(g, [k, -85, k, -82], T.night, 0.9);
  fill(g, new Path2D("M0 -97 C-3 -106 -13 -106 -16 -96 C-12 -100 -6 -98 0 -95 Z"), T.cloth, T.clothDark, 0.9);
  stroke(g, [-2, -99, -8, -102, -13, -99], T.clothLit, 0.8);
  g.restore();
}
/** A garland of fir hung from point to point. */
export function garland(g: G, pts: number[], sag: number, seed = 1) {
  const r = rng(seed);
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [x0, y0, x1, y1] = [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!];
    const n = Math.max(6, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
    for (const [c, w, l] of [["#1b2620", 1.7, 7], ["#3f5a48", 1.1, 6], ["#6d8d74", 0.7, 5]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      for (let k = 0; k <= n; k++) {
        const f = k / n;
        const x = x0 + (x1 - x0) * f;
        const y = y0 + (y1 - y0) * f + Math.sin(f * Math.PI) * sag;
        for (let q = 0; q < 2; q++) {
          const a = r() * Math.PI * 2;
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * 0.8);
        }
      }
      g.stroke();
    }
  }
}
/** Small lights along a garland: where they hang. */
export function bulbs(pts: number[], sag: number, step = 22): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const [x0, y0, x1, y1] = [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!];
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k < n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n + Math.sin((k / n) * Math.PI) * sag + 3]);
  }
  return out;
}
/** Points of light, warm, that breathe out of step: one stamp per colour. */
const points = new Map<string, Plate>();
export function sparks(g: G, at: Tips, t: number, c = "255,206,140", s = 1.5) {
  let p = points.get(c);
  if (!p) {
    const { c: e, g: q } = easel(40, 40);
    q.fillStyle = `rgba(${c},.2)`;
    q.fill(disc(20, 20, 19));
    q.fillStyle = `rgb(${c})`;
    q.fill(disc(20, 20, 19 / 3.4));
    p = dry(e);
    points.set(c, p);
  }
  const r = (s * 3.4 * 20) / 19;
  at.forEach(([x, y], i) => {
    g.globalAlpha = 0.62 + 0.38 * Math.sin(t * 1.7 + i * 2.4);
    g.drawImage(p, x - r, y - r, r * 2, r * 2);
  });
  g.globalAlpha = 1;
}
/** An iron lantern, hung by its ring at (x, y). Its flame stands at y + 20 * k. */
export function lantern(g: G, x: number, y: number, k = 1, o: { lit?: boolean; broken?: boolean } = {}) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.strokeStyle = T.ironLit;
  g.lineWidth = 1.2;
  g.stroke(disc(0, 2, 2.6));
  fill(g, new Path2D("M0 3 L-9 11 L9 11 Z"), T.iron, T.ironLit, 0.9);
  const glass = poly([-7, 11, 7, 11, 5.6, 25, -5.6, 25]);
  fill(g, glass, o.lit ? "#7a4a22" : "#1b1c22", T.joint, 1);
  if (o.lit) fill(g, disc(0, 19, 4.4, 5.4), "#d98a3e");
  else hatch(g, glass, [-7, 11, 14, 14], { a: 0.9, gap: 2.2, w: 0.7, c: "#4a4c58" });
  for (const s of [-1, 1]) stroke(g, [s * 7, 11, s * 5.6, 25], T.iron, 1.8);
  stroke(g, [0, 11, 0, 25], T.iron, 0.9);
  fill(g, poly([-7.5, 25, 7.5, 25, 5, 29, -5, 29]), T.iron, T.ironLit, 0.9);
  if (o.broken) {
    stroke(g, [-5, 13, -1, 17, -3, 20, 3, 24], T.bone, 0.9);
    stroke(g, [-1, 17, 5, 14], T.bone, 0.7);
  }
  g.restore();
}
