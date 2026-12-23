import { ASH, CRIMSON, EMBER, GLOW, IVORY, MOON, ROSE, SAGE } from "../palette";
import type { Mark, Star } from "./model";
import { markOf } from "./model";

/**
 * The signs of the atlas. Magnitude is the number of rays, as on the old charts; what a note is,
 * its colour and its sign (ring: mastered; bar: to revise; open circle: orphan), so that nothing is
 * said by colour alone. Drawn once per size, then stamped.
 */
export type Sign = Mark | "repo" | "service" | "boss" | "deadline" | "off" | "warn";

/** [lit half, shaded half] */
const TINT: Record<Sign, [string, string]> = {
  plain: [IVORY, "#8E887D"],
  progress: [IVORY, "#8E887D"],
  hub: [ROSE, CRIMSON],
  revise: [GLOW, "#B8601F"],
  mastered: ["#A6E3C8", "#3C8A6A"],
  orphan: [ASH, ASH],
  repo: ["#EAF0FF", "#7F8CB4"],
  service: ["#A6E3C8", "#3C8A6A"],
  boss: [ROSE, CRIMSON],
  deadline: [GLOW, "#B8601F"],
  warn: [GLOW, "#EF4640"],
  off: [ASH, ASH],
};
export const colorOf: Record<Sign, string> = { plain: IVORY, progress: IVORY, hub: ROSE, revise: EMBER, mastered: "#7CCBA8", orphan: ASH, repo: MOON, service: SAGE, boss: CRIMSON, deadline: EMBER, warn: "#EF4640", off: ASH };

export function signOf(s: Star): Sign {
  if (!s.item) return markOf(s);
  const { kind, state } = s.item;
  if (kind === "boss") return state === "done" ? "off" : "boss";
  if (kind === "deadline") return state === "warn" ? "warn" : "deadline";
  if (state === "off" || state === "done") return "off";
  return kind === "service" && state === "warn" ? "warn" : kind;
}

type G = CanvasRenderingContext2D;
/** A star of `n` rays, each one cut in a lit and a shaded half, the long ones alternating with short ones. */
function rays(g: G, r: number, n: number, [lit, shade]: [string, string]) {
  const core = r * (n >= 8 ? 0.3 : n === 6 ? 0.34 : 0.3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    const long = n < 8 || i % 2 === 0 ? r : r * 0.66;
    const h = Math.PI / n;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * long, Math.sin(a) * long);
      g.lineTo(Math.cos(a + s * h) * core, Math.sin(a + s * h) * core);
      g.closePath();
      g.fillStyle = s < 0 ? lit : shade;
      g.fill();
    }
  }
}

/** Draws a sign around the origin; `r` is its radius in pixels. */
export function drawSign(g: G, sign: Sign, kind: Star["kind"], r: number) {
  const [lit, shade] = TINT[sign];
  g.lineWidth = Math.max(0.9, r * 0.13);
  g.strokeStyle = lit;
  g.fillStyle = lit;
  if (kind === "repo" || kind === "service" || kind === "deadline") {
    // Wandering bodies: a lozenge, a plate, an hourglass; hollow when stopped.
    const q = r * 0.92;
    const shape: [number, number][] = kind === "repo" ? [[0, -q * 1.25], [q * 0.85, 0], [0, q * 1.25], [-q * 0.85, 0]] : kind === "service" ? [[-q * 0.8, -q * 0.8], [q * 0.8, -q * 0.8], [q * 0.8, q * 0.8], [-q * 0.8, q * 0.8]] : [[-q * 0.8, -q], [q * 0.8, -q], [-q * 0.8, q], [q * 0.8, q]];
    const path = (pts: [number, number][]) => (g.beginPath(), pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))), g.closePath());
    if (sign !== "off") {
      path(shape);
      g.fill();
      path(kind === "repo" ? [shape[1]!, shape[2]!, [0, 0]] : kind === "service" ? [shape[1]!, shape[2]!, shape[3]!] : [[0, 0], shape[2]!, shape[3]!]);
      g.fillStyle = shade;
      g.fill();
    }
    path(shape);
    g.stroke();
    return;
  }
  if (kind === "boss") {
    rays(g, r, 6, [lit, shade]);
    g.beginPath();
    g.arc(0, 0, r * 0.36, 0, 7);
    g.fill();
    return;
  }
  if (sign === "orphan") {
    g.beginPath();
    g.arc(0, 0, Math.max(1.5, r * 0.62), 0, 7);
    g.stroke();
    return;
  }
  if (r < 2.3) {
    g.beginPath();
    g.arc(0, 0, r * 0.72, 0, 7);
    g.fill();
  } else rays(g, r, r < 4.4 ? 4 : r < 6.8 ? 6 : 8, [lit, shade]);
  // Small, a ring is a bubble: the colour is enough until one comes closer.
  if (sign === "hub" || (sign === "mastered" && r > 5)) {
    g.lineWidth = Math.max(sign === "hub" ? 1 : 0.7, r * 0.08);
    g.globalAlpha = sign === "hub" ? 1 : 0.6;
    g.beginPath();
    g.arc(0, 0, r * 1.3 + 0.6, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  }
  // Begun, not closed: half a ring.
  if (sign === "progress" && r > 5) {
    g.lineWidth = Math.max(0.7, r * 0.08);
    g.globalAlpha = 0.7;
    g.beginPath();
    g.arc(0, 0, r * 1.3 + 0.6, -Math.PI / 2, Math.PI / 2);
    g.stroke();
    g.globalAlpha = 1;
  }
  if (sign === "revise") {
    g.lineWidth = Math.max(0.8, r * 0.12);
    g.beginPath();
    g.moveTo(-r * 1.4 - 1, 0);
    g.lineTo(r * 1.4 + 1, 0);
    g.stroke();
  }
}

export interface Stamp {
  c: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  half: number;
}
/**
 * Every sign on one sheet. Two thousand stars taken from one picture are one order to the graphics
 * card; from as many small pictures they would be two thousand.
 */
const SHEET = 2048;
let sheet: { c: HTMLCanvasElement; g: G; x: number; y: number; row: number } | null = null;
const stamps = new Map<string, Stamp>();
function cut(key: string, half: number, dpr: number, draw: (g: G) => void): Stamp {
  const known = stamps.get(key);
  if (known) return known;
  const w = Math.ceil(half * 2 * dpr);
  if (sheet && sheet.x + w + 2 > SHEET) (sheet.y += sheet.row + 2), (sheet.x = 0), (sheet.row = 0);
  // Full: another one, and the signs are cut again as they are asked for.
  if (!sheet || sheet.y + w + 2 > SHEET) {
    const c = document.createElement("canvas");
    c.width = c.height = SHEET;
    sheet = { c, g: c.getContext("2d")!, x: 0, y: 0, row: 0 };
    stamps.clear();
  }
  const s: Stamp = { c: sheet.c, x: sheet.x, y: sheet.y, w, half };
  sheet.x += w + 2;
  sheet.row = Math.max(sheet.row, w);
  sheet.g.save();
  sheet.g.setTransform(dpr, 0, 0, dpr, s.x + half * dpr, s.y + half * dpr);
  draw(sheet.g);
  sheet.g.restore();
  stamps.set(key, s);
  return s;
}
/** The sign as a small picture, at a radius rounded to the half pixel. `half` is where its centre is. */
export function stamp(sign: Sign, kind: Star["kind"], r: number, dpr: number): Stamp {
  const q = Math.max(1, Math.round(r * 2) / 2);
  return cut(`${sign}/${kind}/${q}/${dpr}`, Math.ceil(q * 1.7 + 3), dpr, (g) => drawSign(g, sign, kind, q));
}
/** Moonlight, on the same sheet as the stars. */
export const mist = (dpr: number): Stamp => cut(`mist/${dpr}`, 24, dpr, (g) => g.drawImage(halo(), -24, -24, 48, 48));
export const lay = (g: G, s: Stamp, x: number, y: number, half = s.half) => g.drawImage(s.c, s.x, s.y, s.w, s.w, x - half, y - half, half * 2, half * 2);

let light: HTMLCanvasElement | null = null;
/** Moonlight around what is fresh. */
export function halo(): HTMLCanvasElement {
  if (light) return light;
  light = document.createElement("canvas");
  light.width = light.height = 96;
  const g = light.getContext("2d")!;
  const f = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  f.addColorStop(0, "rgba(242,237,227,.5)");
  f.addColorStop(0.25, "rgba(242,237,227,.17)");
  f.addColorStop(0.6, "rgba(242,237,227,.04)");
  f.addColorStop(1, "rgba(242,237,227,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 96, 96);
  return light;
}
