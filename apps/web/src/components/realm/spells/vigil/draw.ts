import { cutLimb, cutPlate, limb, rnd, shape, type P } from "../ink";
import { bulb, CX, NECK, TALL, WIDE } from "./sand";

/** The plate, and the table everything stands on. */
export const W = 440;
export const H = 306;
export const TABLE = 278;
/** The candle: its middle, and where its wax begins. */
export const CANDLE = 330;
export const DISH = 250;
export const HALF = 15;
const INK = "#0E0E10";
const IVORY = "#F2EDE3";
type G = CanvasRenderingContext2D;

export const tallOf = (minutes: number) => Math.round(46 + 112 * Math.min(1, (Math.max(5, minutes) / 90) ** 0.72));

/** The outline of the glass, `r` inside it. */
export function glass(r = 0, half?: "up" | "down"): Path2D {
  const p = new Path2D();
  const pts: P[] = [];
  const from = half === "down" ? 0 : -TALL + r;
  const to = half === "up" ? 0 : TALL - r;
  for (let d = from; d <= to; d += 1.5) pts.push([bulb(Math.abs(d)) - r * Math.min(1, Math.abs(d) / 30), NECK + d]);
  pts.forEach(([x, y], i) => p[i ? "lineTo" : "moveTo"](CX + x, y));
  for (let i = pts.length - 1; i >= 0; i--) p.lineTo(CX - pts[i]![0], pts[i]![1]);
  p.closePath();
  return p;
}

/** How a turned piece of wood takes the light: from above, and more on the moon's side. */
const bar = (g: G, y: number, half: number, r: number, x = CX, light = 1) => {
  const p = new Path2D();
  p.roundRect(x - half, y - r, half * 2, r * 2, r * 0.7);
  // Its grain runs along it, and every so often a knife has slipped.
  cutPlate(g, p, {
    box: [x - half, y - r, x + half, y + r],
    angle: 0.004,
    gap: Math.max(1.7, r * 0.42),
    rim: 1,
    gapInk: 3.5,
    tone: (px, py) => {
      const u = (px - x) / half;
      const v = (py - y) / r;
      const knot = rnd(Math.floor(px / 13) + Math.floor(py) * 7.3) < 0.13 ? -0.5 : 0;
      return (0.72 - v * 0.62 + u * 0.3 - Math.abs(u) ** 6 * 0.7 + knot) * light;
    },
  });
};
/** A small urn at each corner of the wood, and under it. */
const finial = (g: G, x: number, y: number, up: 1 | -1, light = 1) =>
  cutLimb(g, limb([[x, y], [x, y - up * 4], [x, y - up * 9], [x, y - up * (up > 0 ? 18 : 12)]], up > 0 ? [3, 2.2, 4.8, 0.6] : [4, 5.4, 6.2, 4], 2), { gap: 2.2, light, bow: 0.3, gapInk: 3 });

function pillar(g: G, x: number, light: number) {
  const a = NECK - TALL;
  const b = NECK + TALL;
  const y = (f: number) => a + (b - a) * f;
  cutLimb(g, limb([0, 0.05, 0.1, 0.2, 0.34, 0.45, 0.5, 0.55, 0.66, 0.8, 0.9, 0.95, 1].map((f) => [x, y(f)] as P), [7, 7.6, 3, 5.4, 7.4, 3.6, 6.6, 3.6, 7.4, 5.4, 3, 7.6, 7], 3), { gap: 2.5, light, bow: 0.3, gapInk: 4 });
}

/** The table, and the shadow of what stands on it: under everything, never turned. */
export function table(g: G) {
  g.strokeStyle = "#4A4743";
  for (let i = 0; i < 7; i++) {
    g.lineWidth = 1.5 - i * 0.17;
    g.beginPath();
    for (const [x, w] of [[CX, 104], [CANDLE, 66]] as const) {
      const k = 1 - i * 0.09;
      g.moveTo(x - w * k - 6 * rnd(i), TABLE + 3 + i * 3);
      g.lineTo(x + w * k + 9 * rnd(i * 3), TABLE + 3 + i * 3);
    }
    g.stroke();
  }
}
/** Behind the sand: the pillar at the back and the dark of the glass. */
export function back(g: G) {
  pillar(g, CX - 26, 0.38);
  pillar(g, CX + 30, 0.42);
  g.fillStyle = "rgb(14 14 16 / .74)";
  g.fill(glass());
}
/** Before the sand: what the glass catches, then the wood. */
export function front(g: G) {
  g.strokeStyle = IVORY;
  g.lineWidth = 1.7;
  g.globalAlpha = 0.86;
  g.stroke(glass(0.4));
  g.globalAlpha = 1;
  // The moon runs down the right of each bulb; a little of it crosses to the left.
  for (const s of [-1, 1])
    for (const [u, from, to, w] of [[0.86, 30, 80, 2.6], [0.74, 38, 72, 1.3], [-0.88, 44, 84, 1.1], [0.62, 46, 62, 0.8]] as const) {
      const p = new Path2D();
      const at = (d: number, k: number): P => [CX + bulb(d) * u + k, NECK + s * d];
      const N = 14;
      for (let i = 0; i <= N; i++) p[i ? "lineTo" : "moveTo"](...at(from + ((to - from) * i) / N, 0));
      for (let i = N; i >= 0; i--) p.lineTo(...at(from + ((to - from) * i) / N, -w * Math.sin((i / N) * Math.PI)));
      g.fillStyle = IVORY;
      g.globalAlpha = s < 0 ? 0.92 : 0.66;
      g.fill(p);
    }
  g.globalAlpha = 1;
  bar(g, NECK, 7, 3.2);
  pillar(g, CX - WIDE - 16, 1.15);
  pillar(g, CX + WIDE + 16, 1.35);
  for (const s of [-1, 1]) {
    for (const x of [-64, 64]) finial(g, CX + x, NECK + s * (TALL + 18), -s as 1 | -1, x < 0 ? 0.9 : 1.2);
    bar(g, NECK + s * (TALL + 4), 69, 4.6, CX, s < 0 ? 0.62 : 0.8);
    bar(g, NECK + s * (TALL + 14), 79, 6.4, CX, s < 0 ? 1.1 : 0.9);
  }
}

/** The candlestick. */
export function stick(g: G) {
  cutLimb(g, limb([[CANDLE, DISH + 4], [CANDLE, DISH + 10], [CANDLE, DISH + 15], [CANDLE, TABLE - 7]], [7, 4, 8, 6], 3), { gap: 2.8, bow: 0.25 });
  bar(g, TABLE - 5, 41, 5.5, CANDLE);
  g.lineCap = "round";
  for (const [c, w] of [[INK, 9], ["#CFC9BE", 3.4]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.arc(CANDLE + 47, DISH + 9, 9.5, -2.2, 2.2);
    g.stroke();
  }
  bar(g, DISH + 3, 36, 4.6, CANDLE);
}

/** The candle itself, cut in rings; they are counted from its foot, so they do not move when it goes down. */
function body(g: G, y: number) {
  const p = new Path2D();
  p.moveTo(CANDLE - HALF, y);
  p.lineTo(CANDLE - HALF, DISH - 3);
  p.quadraticCurveTo(CANDLE, DISH + 4, CANDLE + HALF, DISH - 3);
  p.lineTo(CANDLE + HALF, y);
  p.closePath();
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke(p);
  g.fillStyle = "#2A2320";
  g.fill(p);
  g.save();
  g.clip(p);
  const cut = new Path2D();
  const gap = 3;
  for (let j = 0; DISH - j * gap > y - 4; j++) {
    const Y = DISH - 1 - j * gap;
    const from = -0.72 + 0.34 * rnd(j * 1.9);
    const pts: P[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = from + ((0.99 - from) * i) / 12;
      pts.push([u, Math.max(0, Math.min(0.44, (0.16 + 0.5 * u - Math.max(0, u - 0.82) * 1.6 + 0.12 * Math.max(0, 1 - (Y - y) / 26)) * (0.9 + 0.2 * rnd(j)))) * gap * Math.min(1, i / 3)]);
    }
    const at = (u: number) => [CANDLE + u * HALF, Y + 4.4 * Math.sqrt(1 - u * u)] as const;
    pts.forEach(([u, w], i) => cut[i ? "lineTo" : "moveTo"](at(u)[0], at(u)[1] - w));
    for (let i = pts.length - 1; i >= 0; i--) cut.lineTo(at(pts[i]![0])[0], at(pts[i]![0])[1] + pts[i]![1]);
    cut.closePath();
  }
  g.fillStyle = "#F7EFE0";
  g.fill(cut);
  g.restore();
}

/**
 * The wax at `p` of its time: the candle goes down, its runs were made on the way and stay, what
 * they lose makes a pool in the dish. Returns the foot of the flame.
 */
export function wax(g: G, tall: number, p: number, out: boolean): P {
  const h = 9 + (tall - 9) * (1 - p);
  const y = DISH - h;
  const pool = 3 + 15 * Math.min(1, p * 1.15);
  const cut = { line: "#F7EFE0", fill: "#2A2320", gap: 3, gapInk: 4 };
  if (p > 0.03) cutLimb(g, limb([[CANDLE - HALF - pool, DISH - 1], [CANDLE - HALF, DISH - 3], [CANDLE + HALF, DISH - 3], [CANDLE + HALF + pool * 0.8, DISH - 1]], [1.2, 2.5 + p * 4, 3 + p * 4, 1.2], 3), { ...cut, bow: 0.1 });
  body(g, y);
  // Runs: each began when the flame was at its height, and grew for a while.
  const total = tall - 9;
  for (let i = 0; i < 9; i++) {
    const born = i < 2 ? 0.004 + i * 0.03 : 0.06 + 0.86 * ((i - 2 + 0.7 * rnd(i * 3.1)) / 7);
    if (p < born) continue;
    const u = [0.86, -0.62, 0.3, -0.95, 0.66, -0.2, 0.95, -0.8, 0.05][i]!;
    const start = DISH - 9 - total * (1 - born);
    const long = (0.22 + 0.5 * rnd(i * 7.7)) * tall * Math.min(1, ((p - born) / 0.13) ** 0.6);
    const foot = Math.min(DISH - 3, start + long);
    const head = Math.max(start, y) + 1;
    if (foot - head < 3) continue;
    const x = CANDLE + u * HALF;
    cutLimb(g, limb([[x - u * 2, head - 1], [x, head + (foot - head) * 0.45], [x + u, foot]], [2.6, 1.9 + rnd(i), 3.3 + rnd(i * 2)], 2), { ...cut, gapInk: 2, gap: 2.4, bow: 0.5 });
  }
  // The lip: a bowl of melted wax while it burns.
  cutPlate(g, shape([[CANDLE - HALF, y], [CANDLE - 6, y - 4.4], [CANDLE + 7, y - 4], [CANDLE + HALF, y], [CANDLE + 6, y + 4.2], [CANDLE - 7, y + 4.2]]), { box: [CANDLE - 16, y - 5, CANDLE + 16, y + 5], tone: () => (out ? 0.45 : 0.9), angle: 0, gap: 2.4, line: "#F7EFE0", fill: "#2A2320", gapInk: 2, rim: 1 });
  g.strokeStyle = INK;
  g.lineCap = "round";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(CANDLE, y + 1);
  g.quadraticCurveTo(CANDLE + 0.4, y - 5, CANDLE + 1.6, y - 9);
  g.stroke();
  g.strokeStyle = out ? "#6B6760" : "#7C1423";
  g.lineWidth = 1.3;
  g.stroke();
  return [CANDLE + 1.2, y - 5];
}

/** The flame: four inks, one in the other, leaning where the air pushes it. `k` its strength. */
export function flame(g: G, [x, y]: P, k: number, lean: number, t: number) {
  if (k <= 0.03) return;
  const h = 40 * k * (1 + 0.035 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 11.9 + 1));
  const w = 8.4 * (0.45 + 0.55 * k);
  // Its light, cut as rays: they beat with it.
  g.strokeStyle = "#F7B27C";
  g.lineCap = "round";
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + ((i - 9.5) / 20) * 5.4;
    const near = 34 + (i % 2) * 7;
    const far = near + (6 + 11 * rnd(i * 2.3)) * k * (1 + 0.16 * Math.sin(t * 5 + i * 1.9));
    g.globalAlpha = 0.42 * k * (0.55 + 0.45 * rnd(i * 5.1));
    g.lineWidth = i % 2 ? 0.9 : 1.5;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * near, y - h * 0.42 + Math.sin(a) * near);
    g.lineTo(x + Math.cos(a) * far, y - h * 0.42 + Math.sin(a) * far);
    g.stroke();
  }
  g.globalAlpha = 1;
  for (const [s, c, up] of [[1, "#C4581E", 0], [0.8, "#EE8A3A", 0.5], [0.58, "#F7C48F", 1.5], [0.34, "#FFF6E6", 3]] as const) {
    const H1 = h * (0.24 + 0.76 * s);
    const w1 = w * s;
    const wave = Math.sin(t * 8.7 + s * 2) * 1.3 * k;
    const tx = x + lean * H1 * 0.95 + wave;
    const mx = x + lean * H1 * 0.28;
    const by = y + 4 - up;
    const ty = by - H1 * (1 - Math.min(0.42, Math.abs(lean) * 0.3));
    g.beginPath();
    g.moveTo(x, by);
    g.bezierCurveTo(x - w1 * 1.25, by - 2, mx - w1 * 1.25, by - H1 * 0.46, tx, ty);
    g.bezierCurveTo(mx + w1 * 1.15 + lean * 6, by - H1 * 0.5, x + w1 * 1.3, by - 2, x, by);
    g.fillStyle = c;
    g.fill();
  }
}

/** The breath of a candle put out: three threads that rise, waver, open and are gone. `t` since it went out. */
export function smoke(g: G, [x, y]: P, t: number) {
  const all = 7;
  if (t > all) return;
  g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const head = Math.min(118, 46 * Math.max(0, t - i * 0.12) ** 0.8);
    const foot = Math.max(0, (t - 2.6 - i * 0.4) * 34);
    for (let s = foot; s < head; s += 4) {
      const f = s / 118;
      const X = (q: number) => x + Math.sin(q * 0.055 - t * 1.5 + i * 0.9) * (1.5 + q * 0.12) + (i - 1) * q * 0.085 + q * 0.05;
      g.globalAlpha = Math.max(0, (1 - f * 0.85) * 0.85 * Math.min(1, (all - t) / 2.2) * (1 - i * 0.2));
      g.strokeStyle = "#CFC9BE";
      g.lineWidth = 3.2 * (1 - f * 0.65) * (i === 1 ? 1 : 0.65);
      g.beginPath();
      g.moveTo(X(s), y - 5 - s);
      g.lineTo(X(s + 4.6), y - 9.6 - s);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
}
