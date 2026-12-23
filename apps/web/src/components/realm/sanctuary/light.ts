import type { Light } from "./art";
import { clamp, dry, easel, rng, type G, type Plate } from "./pen";
import type { Box } from "./world";

/**
 * The dark, and what pushes it back. Rooms are drawn as in full day; over them goes a small picture
 * of the light (a quarter of the screen), multiplied: black where nothing shines, warm around the
 * flames. A light stops at the walls of its room.
 */
export interface Dark {
  box: Box;
  /** The light there is without any lamp, 0 to 1 each. */
  c: readonly [number, number, number];
  lights: Light[];
  /** When it is not the whole box: the glasshouse has a pointed roof. */
  shape?: Path2D;
}

const css = (c: readonly number[], a = 1) => `rgba(${c.map((v) => Math.round(clamp(v) * 255)).join(",")},${a})`;

/** One round light per colour, kept. It falls by steps, like the rings an engraver leaves around a candle. */
const spots = new Map<string, Plate>();
function spot(c: readonly [number, number, number]) {
  const id = c.join();
  let s = spots.get(id);
  if (!s) {
    const { c: e, g } = easel(192, 192);
    const grad = g.createRadialGradient(96, 96, 0, 96, 96, 96);
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      const a = Math.pow(1 - f, 1.75);
      grad.addColorStop(f, css(c, a));
      grad.addColorStop(Math.min(1, f + 0.085), css(c, a * 0.93));
    }
    grad.addColorStop(1, css(c, 0));
    g.fillStyle = grad;
    g.fillRect(0, 0, 192, 192);
    s = dry(e);
    spots.set(id, s);
  }
  return s;
}

/** How a flame shakes: two slow waves and a rare gasp, never the same twice in a minute. */
export const flicker = (t: number, k: number) => 1 + 0.05 * Math.sin(t * 9.1 + k * 5.3) + 0.04 * Math.sin(t * 5.7 + k * 2.1) + 0.05 * Math.sin(t * 2.3 + k) * Math.sin(t * 13.7 + k * 3) - (Math.sin(t * 0.61 + k * 7.7) > 0.985 ? 0.16 : 0);

export class LightMap {
  readonly canvas = document.createElement("canvas");
  private g = this.canvas.getContext("2d")!;
  static readonly DIV = 4;

  /** `cam` puts a point of the world on the screen, in CSS pixels. */
  paint(w: number, h: number, cam: { x: number; y: number; z: number }, darks: Dark[], t: number) {
    const { g, canvas } = this;
    const k = 1 / LightMap.DIV;
    const cw = Math.ceil(w * k);
    const ch = Math.ceil(h * k);
    if (canvas.width !== cw || canvas.height !== ch) ((canvas.width = cw), (canvas.height = ch));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cw, ch);
    const z = cam.z * k;
    g.setTransform(z, 0, 0, z, (w / 2 - cam.x * cam.z) * k, (h / 2 - cam.y * cam.z) * k);
    for (const d of darks) {
      const { x0, x1, y0, y1 } = d.box;
      g.save();
      g.beginPath();
      g.rect(x0, y0, x1 - x0, y1 - y0);
      if (d.shape) g.clip(d.shape);
      else g.clip();
      g.fillStyle = css(d.c);
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.globalCompositeOperation = "lighter";
      for (const l of d.lights) {
        const f = l.flame === undefined ? 1 : flicker(t, l.flame);
        const r = l.r * (0.94 + 0.06 * f);
        g.globalAlpha = clamp(l.a * f);
        g.drawImage(spot(l.c), l.x - r, l.y - r, r * 2, r * 2);
      }
      g.restore();
    }
  }
}

/** What the air itself takes from a flame: a breath of its colour over the stones it lights. */
export function bloom(g: G, lights: Light[], t: number, k = 0.13) {
  for (const l of lights) {
    if (l.flame === undefined) continue;
    const r = l.r * 0.86;
    g.globalAlpha = clamp(l.a * k * flicker(t, l.flame));
    g.drawImage(spot(l.c), l.x - r, l.y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
}

/* ── What shines by itself ── */

/** The halo an engraver puts around a flame: short strokes that leave it. Kept, one per colour. */
const halos = new Map<string, Plate>();
export function halo(g: G, x: number, y: number, r: number, c: readonly [number, number, number], a: number) {
  const id = c.join();
  let s = halos.get(id);
  if (!s) {
    const { c: e, g: q } = easel(256, 256);
    q.translate(128, 128);
    const grad = q.createRadialGradient(0, 0, 0, 0, 0, 128);
    grad.addColorStop(0, css(c, 0.42));
    grad.addColorStop(0.25, css(c, 0.13));
    grad.addColorStop(0.6, css(c, 0.035));
    grad.addColorStop(1, css(c, 0));
    q.fillStyle = grad;
    q.fillRect(-128, -128, 256, 256);
    const n = rng(7);
    q.lineCap = "round";
    for (let i = 0; i < 84; i++) {
      const ang = (i / 84) * Math.PI * 2 + n() * 0.05;
      const from = 26 + (i % 2) * 14 + n() * 8;
      const to = from + 16 + n() * 34;
      q.strokeStyle = css(c, 0.3 * (1 - from / 128));
      q.lineWidth = 1 + n() * 0.5;
      q.beginPath();
      q.moveTo(Math.cos(ang) * from, Math.sin(ang) * from);
      q.lineTo(Math.cos(ang) * to, Math.sin(ang) * to);
      q.stroke();
    }
    s = dry(e);
    halos.set(id, s);
  }
  g.globalAlpha = a;
  g.drawImage(s, x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}

/** A flame standing on its wick, drawn once in two dozen shapes and then stamped: there are hundreds. `bare`: without its halo, for a crowd. */
const CELL = 128;
const SHAPES = 24;
const strips = new Map<string, Plate>();
export function flame(g: G, x: number, y: number, s: number, t: number, k = 0, c: readonly [number, number, number] = FLAME, bare = false) {
  const id = c.join() + bare;
  let strip = strips.get(id);
  if (!strip) {
    const { c: e, g: q } = easel(CELL * SHAPES, CELL);
    q.globalCompositeOperation = "lighter";
    for (let i = 0; i < SHAPES; i++) tongue(q, CELL * (i + 0.5), CELL * 0.6, CELL / 14, i / 11, i * 0.0001, c, bare);
    strip = dry(e);
    strips.set(id, strip);
  }
  const at = Math.floor(t * 11 + Math.abs(k) * 7.3) % SHAPES;
  const r = s * 14;
  g.drawImage(strip, at * CELL, 0, CELL, CELL, x - r / 2, y - r * 0.6, r, r);
}
const FLAME = [1, 0.62, 0.26] as const;
function tongue(g: G, x: number, y: number, s: number, t: number, k: number, c: readonly [number, number, number], bare: boolean) {
  const f = flicker(t, k);
  const bend = (Math.sin(t * 3.1 + k * 4) + Math.sin(t * 7.3 + k)) * 0.09 * s;
  const h = s * (1.9 + (f - 1) * 3.4);
  if (!bare) halo(g, x, y - h * 0.35, s * 6.4 * f, c, 0.62);
  for (const [w, top, color] of [
    [0.5, 1, "#ee8a3a"],
    [0.34, 0.74, "#ffcf8a"],
    [0.18, 0.44, "#fffaf0"],
  ] as const) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + s * 0.16);
    g.bezierCurveTo(x - s * w * 1.25, y - h * 0.1, x - s * w * 0.6 + bend * 0.3, y - h * top * 0.5, x + bend * top, y - h * top);
    g.bezierCurveTo(x + s * w * 0.75 + bend * 0.3, y - h * top * 0.5, x + s * w * 1.25, y - h * 0.1, x, y + s * 0.16);
    g.fill();
  }
}

/** Moonlight through a window: parallel strokes, wide apart, on the slope the moon gives. */
export function beam(g: G, cx: number, base: number, w: number, h: number, floor: number, slope: number, a: number, c = "185,198,236") {
  if (a < 0.02) return;
  const dx = (floor - base) * slope;
  g.save();
  g.beginPath();
  // It leaves by the shape of the window, a pointed arch.
  const k = h * slope * 0.62;
  g.moveTo(cx - w / 2, base - h * 0.62);
  g.quadraticCurveTo(cx - w * 0.42, base - h * 0.84, cx, base - h * 0.97);
  g.quadraticCurveTo(cx + w * 0.42, base - h * 0.84, cx + w / 2, base - h * 0.62);
  g.lineTo(cx + w / 2 + dx + Math.max(0, k), floor);
  g.lineTo(cx - w / 2 + dx + Math.min(0, k), floor);
  g.closePath();
  g.fillStyle = `rgba(${c},${a * 0.16})`;
  g.fill();
  g.clip();
  g.strokeStyle = `rgba(${c},${a * 0.36})`;
  g.lineWidth = 0.9;
  g.beginPath();
  const len = floor - base + h;
  for (let x = cx - w / 2 - h * slope; x < cx + w / 2 + 4; x += 6.5) {
    g.moveTo(x, base - h);
    g.lineTo(x + len * slope, floor);
  }
  g.stroke();
  g.restore();
}

/** A small point of colour ("r,g,b"), stamped. */
const dots = new Map<string, Plate>();
export function dot(g: G, x: number, y: number, r: number, c: string, a = 1, ry = r) {
  let p = dots.get(c);
  if (!p) {
    const { c: e, g: q } = easel(24, 24);
    q.fillStyle = `rgb(${c})`;
    q.beginPath();
    q.arc(12, 12, 11, 0, Math.PI * 2);
    q.fill();
    dots.set(c, (p = dry(e)));
  }
  g.globalAlpha = clamp(a);
  g.drawImage(p, x - (r * 12) / 11, y - (ry * 12) / 11, (r * 24) / 11, (ry * 24) / 11);
  g.globalAlpha = 1;
}
