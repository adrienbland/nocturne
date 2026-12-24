import { clamp, disc, fill, hatch, poly, rect, rng, stroke, T, within, type G } from "../realm/sanctuary/pen";
import { allFigures, allStars, pane, TINTS } from "../realm/moon/firmament";
import { lights, type Place } from "../realm/moon/heavens";
import type { Hour } from "../../lib/sky";
import { TALL } from "./Room";

/** What one sees from the balcony, far to near: the sky, two ranges, the citadel over its wood. */

/** Top, low, and the tint of the line where the light comes from. */
const SKY: Record<Hour, [top: string, low: string, glow: string, lines: number, stars: number]> = {
  night: ["#0b0b0e", "#1b1b22", "215,38,61", 0.17, 1],
  dawn: ["#131318", "#3a2b2b", "238,138,58", 0.24, 0.35],
  day: ["#1d1e24", "#43434a", "242,237,227", 0.3, 0],
  dusk: ["#100f14", "#38202a", "215,38,61", 0.22, 0.5],
};
/** The plain night of a room that only has a window on it (the tower). */
export function sky(g: G, x0: number, x1: number, hour: Hour, moon: [number, number, number]) {
  const [top, low, glow, a, stars] = SKY[hour];
  const w = x1 - x0;
  const v = g.createLinearGradient(0, -TALL, 0, -70);
  v.addColorStop(0, top);
  v.addColorStop(1, low);
  g.fillStyle = v;
  g.fillRect(x0, -TALL, w, TALL);
  const h = g.createRadialGradient(moon[0], -80, 10, moon[0], -80, 620);
  h.addColorStop(0, `rgba(${glow},.3)`);
  h.addColorStop(1, `rgba(${glow},0)`);
  g.fillStyle = h;
  g.fillRect(x0, -TALL, w, TALL);
  // The burin: level lines, thicker round the moon and towards the ground.
  const r = rng(11);
  for (let y = -TALL + 2; y < -60; y += 4.2) {
    for (let x = x0 - r() * 60; x < x1; ) {
      const l = 30 + r() * 120;
      const d = Math.hypot(x + l / 2 - moon[0], (y - moon[1]) * 1.25) / moon[2];
      const near = Math.exp(-Math.max(0, d - 1) * 1.5);
      const deep = clamp((y + TALL) / 300);
      g.strokeStyle = `rgba(242,237,227,${(a * (0.25 + 0.5 * deep) + 0.34 * near).toFixed(3)})`;
      g.lineWidth = 0.35 + near * 1.1 + deep * 0.35;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y);
      g.stroke();
      x += l + 4 + r() * 26 * (1 - near);
    }
  }
  const n = Math.round((w / 9) * stars);
  for (let i = 0; i < n; i++) {
    const x = x0 + r() * w;
    const y = -TALL + r() * 230;
    const s = 0.5 + r() ** 5 * 2.2;
    g.fillStyle = "#0c0c10";
    g.fill(disc(x, y, s + 1.6));
    g.fillStyle = `rgba(247,243,236,${0.45 + r() * 0.55})`;
    g.fill(disc(x, y, s * 0.75));
    if (s > 1.7) (stroke(g, [x - s * 3, y, x + s * 3, y], "rgba(247,243,236,.55)", 0.6), stroke(g, [x, y - s * 3, x, y + s * 3], "rgba(247,243,236,.55)", 0.6));
  }
}

/** The hour as the sun gives it: how high it is, and on which side of the window. */
export interface Heaven {
  ms: number;
  place: Place;
  moon: [x: number, y: number, r: number];
  red?: boolean;
}
/** What the window looks at: south (north from below the equator), 7 units a degree. */
export const DEG = 7;
const MIDDLE = 610;
const FLOOR = -84;
export const windowOn = (h: Pick<Heaven, "ms" | "place">) => pane(h.ms, h.place, { az: h.place.lat < 0 ? 0 : 180, x: MIDDLE, y: FLOOR, k: DEG });

type Rgb = [number, number, number];
/** Height of the sun: top of the sky, foot of the sky, the glow at its edge, strength of the lines, of the glow, share of the stars. */
const HOURS: [alt: number, top: Rgb, low: Rgb, glow: Rgb, lines: number, blaze: number, stars: number][] = [
  [-18, [9, 9, 13], [25, 25, 34], [150, 40, 62], 0.15, 0.22, 1],
  [-10, [12, 12, 18], [42, 30, 42], [205, 44, 64], 0.18, 0.4, 0.8],
  [-4, [17, 17, 25], [62, 35, 41], [226, 84, 56], 0.23, 0.5, 0.32],
  [2, [27, 26, 33], [82, 53, 46], [242, 150, 80], 0.28, 0.56, 0.05],
  [9, [33, 34, 41], [72, 64, 61], [246, 204, 146], 0.3, 0.34, 0],
  [25, [33, 35, 42], [74, 75, 82], [242, 237, 227], 0.32, 0.24, 0],
];
const blend = (a: number, b: number, f: number) => a + (b - a) * f;
function hourAt(alt: number) {
  const i = HOURS.findIndex((h) => h[0] > alt);
  if (i === 0) return HOURS[0]!;
  if (i < 0) return HOURS.at(-1)!;
  const [a, b] = [HOURS[i - 1]!, HOURS[i]!];
  const f = (alt - a[0]) / (b[0] - a[0]);
  return a.map((v, k) => (Array.isArray(v) ? v.map((c, j) => blend(c, (b[k] as Rgb)[j]!, f)) : blend(v as number, b[k] as number, f))) as (typeof HOURS)[number];
}
const css = (c: Rgb, a = 1) => `rgba(${c.map(Math.round).join(",")},${a.toFixed(3)})`;

/** The sky of this minute, cut in level lines: the true height of the sun, the true stars. */
export function heaven(g: G, x0: number, x1: number, h: Heaven) {
  const { moon } = h;
  const { sun } = lights(h.ms, h.place);
  const [, top, low, glow, a, blaze, stars] = hourAt(sun.alt);
  const w = x1 - x0;
  const v = g.createLinearGradient(0, -TALL, 0, -70);
  v.addColorStop(0, css(top));
  v.addColorStop(1, css(low));
  g.fillStyle = v;
  g.fillRect(x0, -TALL, w, TALL);
  // Where the sun is, or will be, or went down: it keeps to the window.
  const d = ((sun.az - (h.place.lat < 0 ? 0 : 180) + 540) % 360) - 180;
  const sx = clamp(MIDDLE + d * DEG, -140, 1250);
  const sy = FLOOR - sun.alt * DEG;
  const lamp = (x: number, y: number, r: number, c: Rgb, s: number) => {
    const l = g.createRadialGradient(x, y, 8, x, y, r);
    l.addColorStop(0, css(c, s));
    l.addColorStop(0.45, css(c, s * 0.36));
    l.addColorStop(1, css(c, 0));
    g.fillStyle = l;
    g.fillRect(x0, -TALL, w, TALL);
  };
  lamp(sun.alt < -14 ? moon[0] : sx, Math.min(-60, sy), 660, glow, blaze);
  if (h.red) lamp(moon[0], moon[1], 640, [215, 38, 61], 0.42);
  // The burin: level lines, thicker round the lights and towards the ground.
  const r = rng(11);
  for (let y = -TALL + 2; y < -60; y += 4.2) {
    for (let x = x0 - r() * 60; x < x1; ) {
      const l = 30 + r() * 120;
      const m = Math.hypot(x + l / 2 - moon[0], (y - moon[1]) * 1.25) / moon[2];
      const s = Math.hypot(x + l / 2 - sx, (y - sy) * 1.6) / 150;
      const near = Math.max(Math.exp(-Math.max(0, m - 1) * 2.2) * (sun.alt > 0 ? 0.35 : 0.75), sun.alt > -9 ? Math.exp(-s * 0.9) * 0.8 : 0);
      const deep = clamp((y + TALL) / 300);
      const warm = sun.alt > -12 && sun.alt < 12 ? Math.exp(-s * 0.55) : 0;
      g.strokeStyle = css([blend(242, glow[0], warm), blend(237, glow[1], warm), blend(227, glow[2], warm)], a * (0.25 + 0.5 * deep) + 0.32 * near);
      g.lineWidth = 0.35 + near * 1.15 + deep * 0.35;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + l, y);
      g.stroke();
      x += l + 4 + r() * 26 * (1 - near);
    }
  }
  // The sun itself, when it is low enough for the window.
  if (sun.alt > -7 && sun.alt < 42 && sun.alt * DEG < TALL) {
    g.save();
    g.translate(sx, sy);
    g.lineCap = "round";
    for (let i = 0; i < 72; i++) {
      const long = i % 2 ? 40 : i % 4 ? 62 : 104;
      g.strokeStyle = css(glow, (i % 2 ? 0.28 : 0.42) * (sun.alt < 12 ? 1 : 0.6));
      g.lineWidth = i % 4 ? 0.8 : 1.5;
      const t = (i / 72) * Math.PI * 2;
      g.beginPath();
      g.moveTo(Math.cos(t) * 27, Math.sin(t) * 27);
      g.lineTo(Math.cos(t) * (27 + long), Math.sin(t) * (27 + long));
      g.stroke();
    }
    g.fillStyle = css([255, 232, 196]);
    g.fill(disc(0, 0, 20));
    g.strokeStyle = css(glow, 0.9);
    g.lineWidth = 1.4;
    g.stroke(disc(0, 0, 23.5));
    g.restore();
  }
  if (stars > 0.02) night(g, x0, x1, h, stars);
}

/** The stars that are really there, and the figures one has always drawn between them. */
function night(g: G, x0: number, x1: number, h: Heaven, share: number) {
  const at = windowOn(h);
  const free = (x: number, y: number) => x > x0 && x < x1 && y > -TALL && y < FLOOR + 10 && Math.hypot(x - h.moon[0], y - h.moon[1]) > h.moon[2] * 1.12;
  g.lineCap = "round";
  g.strokeStyle = `rgba(200,212,238,${0.2 * share})`;
  g.lineWidth = 0.7;
  g.beginPath();
  for (const line of allFigures())
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [at(...line[i - 1]!), at(...line[i]!)];
      if (!a || !b || Math.abs(a[0] - b[0]) > 260) continue;
      if (!free(a[0], a[1]) || !free(b[0], b[1])) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 12) continue;
      const [ux, uy] = [((b[0] - a[0]) / l) * 5, ((b[1] - a[1]) / l) * 5];
      g.moveTo(a[0] + ux, a[1] + uy);
      g.lineTo(b[0] - ux, b[1] - uy);
    }
  g.stroke();
  for (const s of allStars()) {
    const p = at(s.ra, s.dec);
    if (!p || !free(p[0], p[1])) continue;
    // The air near the ground eats the small ones.
    const m = s.mag + 1.6 * Math.exp(-Math.max(0, p[2]) / 5);
    const size = clamp((4.9 - m) / 5.4) ** 1.35 * 2.7 + 0.35;
    const [x, y] = p;
    if (share > 0.7) ((g.fillStyle = "rgba(11,11,15,.85)"), g.fill(disc(x, y, size + 1.5)));
    g.fillStyle = `rgba(${TINTS[s.tint]},${(share * clamp(0.35 + size / 2.2)).toFixed(2)})`;
    g.fill(disc(x, y, size * 0.72));
    if (s.mag < 1.7) {
      const l = size * (s.mag < 0.3 ? 4.6 : 3.1);
      const c = `rgba(${TINTS[s.tint]},${(share * 0.75).toFixed(2)})`;
      stroke(g, [x - l, y, x + l, y], c, 0.7);
      stroke(g, [x, y - l, x, y + l], c, 0.7);
      if (s.mag < 0.3) (stroke(g, [x - l * 0.4, y - l * 0.4, x + l * 0.4, y + l * 0.4], c, 0.5), stroke(g, [x + l * 0.4, y - l * 0.4, x - l * 0.4, y + l * 0.4], c, 0.5));
    }
  }
}

const wave = (x: number, seed: number, parts: readonly (readonly [number, number])[]) => parts.reduce((s, [len, h], i) => s + Math.abs(Math.sin(x / len + seed * (i + 1.7))) * h, 0);
/** A range of peaks: the face away from the moon is hatched, its crest takes the light. */
export function range(g: G, x0: number, x1: number, base: number, seed: number, high: number, tone: string, line: string, lit: string) {
  const r = rng(seed);
  const top = (x: number) => base - wave(x, seed, [[190, high * 0.55], [83, high * 0.32], [31, high * 0.13], [11, high * 0.04]]);
  const pts: number[] = [];
  for (let x = x0; x <= x1; x += 4) pts.push(x, top(x) + r() * 1.6);
  const body = poly([...pts, x1, 0, x0, 0]);
  fill(g, body, tone);
  within(g, body, () => {
    g.lineCap = "round";
    for (let x = x0; x < x1; x += 4.6) {
      const y = top(x);
      const fall = top(x + 9) - y; // > 0: the slope goes down to the right, towards the moon
      const l = fall > 0 ? 9 + r() * 14 : 26 + r() * 44;
      stroke(g, [x, y + 2, x + l * 0.42, y + l], fall > 0 ? lit : line, fall > 0 ? 0.7 : 1.1);
      if (r() < 0.5) stroke(g, [x + l * 0.5, y + l + 5, x + l * 0.8, y + l * 1.9], line, 0.8);
    }
  });
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const down = pts[i + 3]! > pts[i + 1]!;
    stroke(g, [pts[i]!, pts[i + 1]!, pts[i + 2]!, pts[i + 3]!], down ? "#d9d2c3" : lit, down ? 1.2 : 0.6);
  }
}
/** Banks of mist, long level strokes that hide the foot of what is behind. */
export function mist(g: G, x0: number, x1: number, y: number, h: number, c: string, seed: number) {
  const r = rng(seed);
  const v = g.createLinearGradient(0, y - h, 0, y);
  v.addColorStop(0, `rgba(${c},0)`);
  v.addColorStop(1, `rgba(${c},.9)`);
  g.fillStyle = v;
  g.fillRect(x0, y - h, x1 - x0, h);
  g.lineCap = "round";
  for (let i = 0; i < (x1 - x0) / 7; i++) {
    const x = x0 + r() * (x1 - x0);
    const l = 20 + r() * 110;
    const yy = y - r() * h * 0.8;
    stroke(g, [x, yy, x + l, yy], `rgba(207,201,190,${0.05 + r() * 0.16})`, 0.7);
  }
}

function fir(g: G, x: number, y: number, h: number, r: () => number) {
  const w = h * 0.24;
  const pts = [x, y - h];
  const n = 5;
  for (let i = 1; i <= n; i++) pts.push(x + (w * i) / n, y - h + (h * i) / n, x + (w * i) / n - w * 0.22, y - h + (h * i) / n - 1);
  for (let i = n; i >= 1; i--) pts.push(x - (w * i) / n + w * 0.22, y - h + (h * i) / n - 1, x - (w * i) / n, y - h + (h * i) / n);
  fill(g, poly(pts), "#101013");
  for (let i = 1; i <= n; i++) if (r() < 0.8) stroke(g, [x + 1, y - h + (h * (i - 0.7)) / n, x + (w * i) / n - 1, y - h + (h * i) / n - 1.5], "rgba(207,201,190,.42)", 0.7);
}
export function wood(g: G, x0: number, x1: number, base: number, seed: number, high = 34) {
  const r = rng(seed);
  for (let row = 0; row < 3; row++)
    for (let x = x0 + r() * 10; x < x1; x += 7 + r() * 9) fir(g, x, base + row * 11 + Math.sin(x / 70 + row) * 5, high * (0.55 + r() * 0.6), r);
  fill(g, rect(x0, base + 18, x1 - x0, 200), "#101013");
}

/** Lit windows of the citadel: `lit` of them, true to what the caller counts. */
export function citadel(g: G, cx: number, base: number, k: number, lit: number) {
  const r = rng(5);
  const holes: [number, number][] = [];
  const tower = (dx: number, w: number, h: number, roof: number, crown = false) => {
    const x = cx + dx * k;
    const [ww, hh] = [w * k, h * k];
    const b = rect(x - ww / 2, base - hh, ww, hh + 30);
    fill(g, b, "#17171b");
    hatch(g, b, [x - ww / 2, base - hh, ww, hh + 30], { a: 1.25, gap: 3, w: 0.7, c: "#08080a" });
    hatch(g, rect(x - ww / 2, base - hh, ww * 0.4, hh + 30), [x - ww / 2, base - hh, ww * 0.4, hh + 30], { a: 1.25, gap: 2, w: 0.8, c: "#050506" });
    stroke(g, [x + ww / 2, base + 20, x + ww / 2, base - hh], "#cfc9be", 1.1);
    if (roof) {
      const p = poly([x - ww / 2 - 3 * k, base - hh, x, base - hh - roof * k, x + ww / 2 + 3 * k, base - hh]);
      fill(g, p, "#0d0d10");
      hatch(g, p, [x - ww, base - hh - roof * k, ww * 2, roof * k], { a: 1.9, gap: 2.6, w: 0.6, c: "#3a393f" });
      stroke(g, [x, base - hh - roof * k, x + ww / 2 + 3 * k, base - hh], "#e6dfd1", 1.1);
      stroke(g, [x, base - hh - roof * k, x, base - hh - roof * k - 7 * k], "#cfc9be", 0.8);
    }
    if (crown)
      for (let i = 0; i < 5; i++) {
        const mx = x - ww / 2 + (i * ww) / 4.4;
        fill(g, rect(mx, base - hh - 5 * k, ww / 8, 5 * k), "#17171b");
        stroke(g, [mx, base - hh - 5 * k, mx + ww / 8, base - hh - 5 * k], "#cfc9be", 0.8);
      }
    for (let y = base - hh + 9 * k; y < base - 6; y += 13 * k) for (let i = 0; i < Math.max(1, Math.round(w / 12)); i++) if (r() > 0.25) holes.push([x - ww / 2 + ((i + 0.6) * ww) / Math.max(1, Math.round(w / 12)), y]);
  };
  tower(-86, 16, 50, 26);
  tower(-62, 44, 38, 0, true);
  tower(70, 52, 44, 0, true);
  tower(98, 15, 66, 30);
  tower(-34, 20, 84, 40);
  tower(36, 24, 74, 34);
  tower(2, 46, 62, 0, true);
  tower(4, 26, 104, 52);
  tower(-16, 9, 118, 24);
  holes
    .map((p) => [r(), p] as const)
    .sort((a, b) => a[0] - b[0])
    .forEach(([, [x, y]], i) => {
      const on = i < lit;
      fill(g, rect(x - 1.1 * k, y, 2.2 * k, 4.6 * k), on ? "#f0a254" : "#050506");
      if (on) stroke(g, [x - 3 * k, y + 6.4 * k, x + 3 * k, y + 6.4 * k], "rgba(238,138,58,.4)", 0.8);
    });
}
/** The road to the horizon, narrower as it goes. */
export function road(g: G, x: number, y0: number, y1: number, seed: number) {
  const r = rng(seed);
  const a: number[] = [];
  const b: number[] = [];
  for (let f = 0; f <= 1.001; f += 0.05) {
    const e = f ** 0.7;
    const y = y0 + (y1 - y0) * e;
    const w = 44 * (1 - f) ** 1.7 + 1.2;
    const c = x + Math.sin(f * 7.5) * 95 * (1 - f) ** 0.8 + f * 60;
    a.push(c - w, y);
    b.unshift(c + w, y);
  }
  const back: number[] = [];
  for (let i = 0; i < b.length; i += 2) back.push(b[i]!, b[i + 1]!);
  const p = poly([...a, ...back]);
  fill(g, p, "#3b3a40", "#8f887b", 0.9);
  within(g, p, () => {
    for (let i = 0; i < 90; i++) {
      const y = y1 + (y0 - y1) * r() ** 0.6;
      const xx = x - 150 + r() * 330;
      stroke(g, [xx, y, xx + 8 + r() * 20, y], r() < 0.5 ? T.joint : "#77747a", 0.7);
    }
  });
}
