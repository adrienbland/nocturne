import { cl, curve, cut, fillIn, ink, lerp, put, place, rough, type Burin } from "../ink";

const { sin, cos, PI, floor } = Math;

/** From the heart of a flame to what is left of it. */
const HEAT = ["#FFF3DC", "#FFD9A0", "#F7B27C", "#EE8A3A", "#C4581E", "#7C2A14", "#3A1712"] as const;

/**
 * Fire as a burin says it: tongues born at the mouth, carried along, turning up as they cool, each
 * one a flat leaf with a few cuts in it. `force` 0 to 1, `reach` how far it goes.
 */
export function blaze(b: Burin, x: number, y: number, dir: number, t: number, force: number, reach: number, width: number) {
  if (force < 0.02) return;
  const { g } = b;
  const N = 34;
  const list: { age: number; i: number; n: number }[] = [];
  for (let i = 0; i < N; i++) {
    const p = t * 1.75 + i / N;
    list.push({ age: p - floor(p), i, n: floor(p) });
  }
  list.sort((p, q) => q.age - p.age);
  for (const { age, i, n } of list) {
    const s = i * 13.7 + n * 3.1;
    const far = reach * force * age ** 0.72 * (0.8 + 0.34 * rough(s));
    const spread = (rough(s + 1) - 0.5) * 2;
    const rise = 0.42 * reach * age ** 2.1;
    const wob = sin(t * 13 + i * 2.4) * width * 0.16 * age;
    const px = x + cos(dir) * far - sin(dir) * (spread * width * 0.8 * age + wob);
    const py = y + sin(dir) * far + cos(dir) * (spread * width * 0.8 * age + wob) - rise;
    const size = width * (0.32 + 1.5 * age ** 0.7) * (1 - age ** 3.2) * force * (0.7 + 0.6 * rough(s + 2));
    if (size < 1) continue;
    const a = dir - 0.95 * age ** 1.5 + spread * 0.55 * age + 0.2 * sin(t * 9 + i);
    const l = size * (2.1 - 0.7 * age);
    const at = place(px, py, a, l, size * 0.62);
    const hook = 0.35 * (rough(s + 4) > 0.5 ? 1 : -1);
    const heat = HEAT[Math.min(6, floor(age * 6.2 + rough(s + 5) * 1.3))]!;
    const leaf = curve(put(at, [[-0.5, 0], [-0.3, -0.72], [0.15, -0.8], [0.6, -0.3 + hook * 0.6], [1.15, hook, 1], [0.68, 0.36 + hook * 0.4], [0.2, 0.82], [-0.3, 0.7]]), true, 4);
    fillIn(g, leaf, heat, age > 0.85 ? (1 - age) / 0.15 : 1);
    if (age > 0.2 && age < 0.86) {
      g.beginPath();
      for (let j = -1; j <= 1; j++) {
        const p = at(-0.22, j * 0.4);
        const q = at(0.62, j * 0.22 + hook * 0.5);
        cut(g, p[0], p[1], q[0], q[1], size * 0.045, j * size * 0.05);
      }
      ink(g, age < 0.5 ? "#FFF3DC" : "#F7B27C", 0.75);
    }
  }
  // sparks: they go farther than the fire
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const p = t * 0.95 + rough(i) * 3;
    const age = p - floor(p);
    const s = i + floor(p) * 7.7;
    const far = reach * force * (0.3 + 0.95 * age) * (0.7 + 0.5 * rough(s));
    const off = (rough(s + 1) - 0.5) * width * 2.6 * age;
    const px = x + cos(dir) * far - sin(dir) * off;
    const py = y + sin(dir) * far + cos(dir) * off - reach * 0.5 * age ** 2 * rough(s + 2);
    const r = 1.9 * (1 - age) + 0.3;
    g.moveTo(px + r, py);
    g.arc(px, py, r, 0, 7);
  }
  ink(g, "#FFD9A0", 0.95);
}

/** A small flame standing on something: a candle, a coal. Height in units. */
export function flame(b: Burin, x: number, y: number, h: number, t: number, seed = 0) {
  const { g } = b;
  const sway = (sin(t * 5.3 + seed) + 0.6 * sin(t * 8.9 + seed * 3)) * 0.05;
  const tall = 1 + 0.06 * sin(t * 11 + seed);
  for (const [k, color, w] of [[1, "#C4581E", 0.3], [0.8, "#EE8A3A", 0.24], [0.55, "#FFD9A0", 0.16]] as const) {
    const H = h * k * tall;
    const W = h * w;
    const tip = sway * H * 2.2;
    fillIn(g, curve([[x, y, 1], [x - W * 0.8, y - H * 0.2], [x - W * 0.55 + tip * 0.3, y - H * 0.55], [x + tip, y - H, 1], [x + W * 0.62 + tip * 0.4, y - H * 0.5], [x + W * 0.8, y - H * 0.2]], true, 5), color);
  }
}

/** A lump of coal with its cracks; `heat` 0 to 1 lights them. */
export function coal(b: Burin, x: number, y: number, r: number, seed: number, heat: number, body = true) {
  const { g } = b;
  const n = 7;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * PI * 2 + rough(seed + i) * 0.5;
    const l = r * (0.75 + 0.4 * rough(seed * 3 + i));
    return [x + cos(a) * l * 1.15, y + sin(a) * l * 0.85] as const;
  });
  if (body) {
    fillIn(g, pts, "#1A1A1D");
    // facets: the ones that look up are cut in lines
    for (let i = 0; i < n; i++) {
      const p = pts[i]!;
      const q = pts[(i + 1) % n]!;
      const my = (p[1] + q[1]) / 2 - y;
      if (my > -r * 0.1) continue;
      g.beginPath();
      for (let j = 1; j < 6; j++) {
        const f = j / 6;
        spike(b, lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(lerp(p[0], q[0], f), x, 0.42), lerp(lerp(p[1], q[1], f), y, 0.42), 1.3);
      }
      ink(g, "#9A958D", 0.55);
      g.beginPath();
      cut(g, p[0], p[1], q[0], q[1], 0.8);
      ink(g, "#CFC9BE", 0.65);
    }
  }
  if (heat > 0.02) {
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const p = pts[(i * 2 + 1) % n]!;
      const m = [x + (rough(seed + i * 9) - 0.5) * r * 0.5, y + (rough(seed + i * 4) - 0.3) * r * 0.5] as const;
      cut(g, lerp(p[0], x, 0.15), lerp(p[1], y, 0.15), m[0], m[1], 0.8 + 1.5 * heat, (rough(seed + i) - 0.5) * r * 0.3);
    }
    ink(g, heat > 0.66 ? "#FFD9A0" : heat > 0.33 ? "#EE8A3A" : "#C4581E", cl(0.35 + heat));
  }
}
function spike(b: Burin, x1: number, y1: number, x2: number, y2: number, w: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.hypot(dx, dy) || 1;
  b.g.moveTo(x1 - (dy / l) * w * 0.5, y1 + (dx / l) * w * 0.5);
  b.g.lineTo(x2, y2);
  b.g.lineTo(x1 + (dy / l) * w * 0.5, y1 - (dx / l) * w * 0.5);
}
