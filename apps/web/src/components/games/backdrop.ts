import { moonEngraving } from "../Etching";
import { moonPhase } from "../../lib/moon";
import { rng } from "./gates";
import type { G } from "./table";

/** What stands behind the games: tonight's moon, clouds, a country of ink. All drawn once. */

/** The moon as it is tonight, or a full one. */
export function moon(g: G, x: number, y: number, r: number, { phase = moonPhase(), color = "#F2EDE3", halo = "215 38 61", lines = 118 }: { phase?: number; color?: string; halo?: string; lines?: number } = {}) {
  const light = g.createRadialGradient(x, y, r * 0.7, x, y, r * 2.4);
  light.addColorStop(0, `rgb(${halo} / .26)`);
  light.addColorStop(0.35, `rgb(${halo} / .1)`);
  light.addColorStop(1, `rgb(${halo} / 0)`);
  g.fillStyle = light;
  g.fillRect(x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
  g.save();
  g.translate(x - r, y - r);
  g.scale(r / 100, r / 100);
  g.fillStyle = "#101013";
  g.beginPath();
  g.arc(100, 100, 100, 0, 7);
  g.fill();
  g.fillStyle = color;
  g.fill(new Path2D(moonEngraving(phase, lines)));
  g.restore();
}

/** Long clouds in the manner of an old print: ink bodies, lit along the top. */
export function clouds(g: G, w: number, y0: number, y1: number, seed: number, n = 7, ink = "#131317") {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const y = y0 + ((i + r() * 0.7) / n) * (y1 - y0);
    const cx = r() * w;
    const long = w * (0.16 + r() * 0.3);
    const tall = 5 + r() * 12;
    const p = new Path2D();
    p.moveTo(cx - long, y);
    let x = cx - long;
    while (x < cx + long) {
      const step = 22 + r() * 60;
      const e = 1 - Math.abs((x + step / 2 - cx) / long) ** 2;
      p.quadraticCurveTo(x + step / 2, y - tall * e * (0.6 + r()), x + step, y);
      x += step;
    }
    p.quadraticCurveTo(cx, y + tall * 0.9, cx - long, y);
    g.fillStyle = ink;
    g.fill(p);
    g.save();
    g.clip(p);
    g.strokeStyle = "rgb(242 237 227 / .3)";
    g.lineWidth = 1.6;
    g.stroke(p);
    g.lineWidth = 0.7;
    g.beginPath();
    for (let k = 1; k < 4; k++) (g.moveTo(cx - long, y - tall + k * 5), g.lineTo(cx + long, y - tall + k * 5));
    g.stroke();
    g.restore();
  }
}

/** A line of mountains, hatched on the side away from the moon. */
export function peaks(g: G, w: number, base: number, high: number, seed: number, { fill = "#121216", line = "rgb(242 237 227 / .16)", gap = 7, foot = 60 } = {}) {
  const r = rng(seed);
  const pts: [number, number][] = [];
  let x = -40;
  let up = true;
  while (x < w + 80) {
    pts.push([x, base - (up ? high * (0.45 + r() * 0.55) : high * (0.08 + r() * 0.22))]);
    x += 34 + r() * 74;
    up = !up;
  }
  const p = new Path2D();
  p.moveTo(-60, base + foot);
  for (const [a, b] of pts) p.lineTo(a, b);
  p.lineTo(w + 90, base + foot);
  p.closePath();
  g.fillStyle = fill;
  g.fill(p);
  g.save();
  g.clip(p);
  g.strokeStyle = line;
  g.lineWidth = 0.8;
  g.beginPath();
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    // Only the slopes that turn their back to the light.
    if (a[1] > b[1] === a[0] < w / 2) continue;
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / gap);
    for (let k = 0; k < n; k++) {
      const f = k / n;
      const [px, py] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      const l = high * (0.18 + 0.3 * r());
      g.moveTo(px, py);
      g.lineTo(px + (a[1] > b[1] ? 1 : -1) * l * 0.35, py + l);
    }
  }
  g.stroke();
  g.strokeStyle = line;
  g.lineWidth = 1.4;
  g.stroke(p);
  g.restore();
}

/** A ruined citadel seen against the sky; `x` is its middle. */
export function ruins(g: G, x: number, base: number, k: number, seed: number, fill = "#0C0C0F", lit = "#EE8A3A") {
  const r = rng(seed);
  g.fillStyle = fill;
  for (let i = -4; i <= 4; i++) {
    const w = (16 + r() * 20) * k;
    const h = (56 + r() * 110 - Math.abs(i) * 12) * k;
    const cx = x + i * 28 * k;
    g.beginPath();
    g.moveTo(cx - w / 2, base);
    g.lineTo(cx - w / 2, base - h);
    if (r() < 0.62) (g.lineTo(cx - w * 0.62, base - h), g.lineTo(cx, base - h - w * (1.3 + r())), g.lineTo(cx + w * 0.62, base - h), g.lineTo(cx + w / 2, base - h));
    else (g.lineTo(cx - w * 0.1, base - h * 0.88), g.lineTo(cx + w * 0.2, base - h * 1.05), g.lineTo(cx + w / 2, base - h * 0.8));
    g.lineTo(cx + w / 2, base);
    g.fill();
    if (r() < 0.55) {
      g.save();
      g.fillStyle = lit;
      g.globalAlpha = 0.75;
      g.fillRect(cx - 1.2 * k, base - h * (0.5 + r() * 0.3), 2.4 * k, 5 * k);
      g.restore();
    }
  }
}

/** Mist lying in long level strokes, denser at the bottom. */
export function mist(g: G, w: number, y0: number, y1: number, color = "242 237 227", k = 0.08) {
  const s = g.createLinearGradient(0, y0, 0, y1);
  s.addColorStop(0, `rgb(${color} / 0)`);
  s.addColorStop(1, `rgb(${color} / ${k})`);
  g.fillStyle = s;
  g.fillRect(0, y0, w, y1 - y0);
}
export function dusk(g: G, w: number, h: number, stops: [number, string][]) {
  const s = g.createLinearGradient(0, 0, 0, h);
  for (const [f, c] of stops) s.addColorStop(f, c);
  g.fillStyle = s;
  g.fillRect(0, 0, w, h);
}
export function stars(g: G, w: number, h: number, n: number, seed: number) {
  const r = rng(seed);
  g.fillStyle = "#F2EDE3";
  for (let i = 0; i < n; i++) {
    g.globalAlpha = 0.15 + r() * 0.6;
    const z = 0.4 + r() ** 5 * 1.4;
    g.fillRect(r() * w, r() ** 1.4 * h, z, z);
  }
  g.globalAlpha = 1;
}

/** Tall grass in front of the scene; bends with the wind, drawn every time. */
export function grass(g: G, w: number, base: number, t: number, seed: number, { n = 60, high = 70, color = "#050506", lit = "rgb(242 237 227 / .34)", wind = 1 } = {}) {
  const r = rng(seed);
  g.lineCap = "round";
  for (const [wide, tone] of [[1.2, lit], [3, color], [1.8, color]] as const) {
    g.strokeStyle = tone;
    g.lineWidth = wide;
    g.beginPath();
    for (let i = 0; i < n / 3; i++) {
      const x = r() * (w + 60) - 30;
      const h = high * (0.35 + r() * 0.75);
      const b = (Math.sin(t * 1.3 + x * 0.012) * 0.16 + Math.sin(t * 2.7 + i) * 0.05 - 0.2 * wind) * h;
      g.moveTo(x, base + 14);
      g.quadraticCurveTo(x + b * 0.2, base - h * 0.5, x + b, base - h);
    }
    g.stroke();
  }
}
