import { CRIMSON, INK, IVORY } from "../palette";
import { figure, FIGURE_BOX, type FigureId } from "./figures";
import { PLATE } from "./layout";

/**
 * The plate under the stars: meridians, the ecliptic, a dotted Milky Way, the figures, and around
 * them the year. The ring is a true calendar: one mark a day, the month in full, and a hand on today.
 */
export const BAND = [PLATE + 14, PLATE + 74] as const;
export const RING = [PLATE + 84, PLATE + 176] as const;
const TAU = Math.PI * 2;

export interface Cam {
  x: number;
  y: number;
  k: number;
}
export interface PlateRegion {
  x: number;
  y: number;
  r: number;
  figure: FigureId;
  turn: number;
  name: string;
  whole: boolean;
  hue: string;
  /** 0 to 1: how much of it is out of the dark. */
  shown?: number;
}

const year = () => new Date().getFullYear();
const daysIn = (y: number) => (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 86_400_000;
/** Where a date is on the ring: the first of January at the top, then clockwise. */
export function angleOf(d: Date): number {
  const y = d.getFullYear();
  return ((Date.UTC(y, d.getMonth(), d.getDate()) - Date.UTC(y, 0, 1)) / 86_400_000 / daysIn(y)) * TAU - Math.PI / 2;
}

interface Lines {
  fine: Path2D;
  days: Path2D;
  marks: Path2D;
  rims: Path2D;
  blocks: Path2D;
  ecliptic: Path2D;
  dots: Path2D;
  band: Path2D;
}
let cut: Lines | null = null;
function lines(): Lines {
  if (cut) return cut;
  const p = (): Path2D => new Path2D();
  const l: Lines = { fine: p(), days: p(), marks: p(), rims: p(), blocks: p(), ecliptic: p(), dots: p(), band: p() };
  const circle = (q: Path2D, x: number, y: number, r: number) => (q.moveTo(x + r, y), q.arc(x, y, r, 0, TAU));
  const ray = (q: Path2D, a: number, r1: number, r2: number, x = 0, y = 0) => (q.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1), q.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2));
  for (const r of [250, 500, 750]) circle(l.fine, 0, 0, r);
  for (let i = 0; i < 24; i++) ray(l.fine, (i / 24) * TAU, i % 6 === 0 ? 16 : i % 2 ? 250 : 90, PLATE);
  for (const r of [PLATE, RING[0], RING[0] + 5, RING[1] - 12, RING[1] - 7, RING[1]]) circle(l.rims, 0, 0, r);
  for (const r of BAND) circle(l.band, 0, 0, r);
  const y = year();
  const n = daysIn(y);
  let d = 0;
  for (let m = 0; m < 12; m++) {
    const len = new Date(y, m + 1, 0).getDate();
    for (let k = 0; k < len; k++, d++) {
      const a = (d / n) * TAU - Math.PI / 2;
      if (k === 0) ray(l.marks, a, RING[0], RING[1] - 12);
      else ray(l.days, a, RING[0] + 5, RING[0] + (k % 10 === 0 ? 30 : k % 5 === 0 ? 23 : 15));
      // The edge of a map: one day in ink, one in ivory, by fives.
      if (Math.floor(k / 5) % 2 === 0 && k < 30) {
        const b = ((d + 1) / n) * TAU - Math.PI / 2;
        l.blocks.moveTo(Math.cos(a) * (RING[1] - 7), Math.sin(a) * (RING[1] - 7));
        l.blocks.arc(0, 0, RING[1] - 7, a, b);
        l.blocks.arc(0, 0, RING[1], b, a, true);
        l.blocks.closePath();
      }
    }
  }
  // The ecliptic, off the pole by the tilt of the earth.
  const off = (23.44 / 90) * PLATE * 0.72;
  const ex = off * Math.cos(-1.05);
  const ey = off * Math.sin(-1.05);
  const er = PLATE - off - 14;
  circle(l.ecliptic, ex, ey, er);
  circle(l.ecliptic, ex, ey, er - 9);
  for (let i = 0; i < 180; i++) ray(l.ecliptic, (i / 180) * TAU, er - (i % 15 === 0 ? 22 : i % 5 === 0 ? 14 : 9), er, ex, ey);
  // The Milky Way: a band of points, thick in its middle.
  let s = 7;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 2600; i++) {
    const u = (rnd() * 2 - 1) * PLATE;
    const wide = (rnd() + rnd() + rnd() - 1.5) * 190 * (0.75 + 0.35 * Math.sin(u / 170));
    const bow = 190 * Math.cos(u / 640) - 60;
    const [x, yy] = [u * 0.78 - (wide + bow) * 0.62, u * 0.62 + (wide + bow) * 0.78];
    if (Math.hypot(x, yy) > PLATE - 6) continue;
    const q = 1 + rnd() * 1.5;
    l.dots.rect(x, yy, q, q);
  }
  return (cut = l);
}

export const font = (g: CanvasRenderingContext2D, weight: number, px: number, wide: "condensed" | "normal" | "expanded" = "normal", spacing = 0) => {
  g.font = `${weight} ${px}px Archivo, sans-serif`;
  (g as { fontStretch?: string }).fontStretch = wide;
  (g as { letterSpacing?: string }).letterSpacing = `${spacing}px`;
};

/** Words along a circle, read from the outside above the pole and from the inside below it. */
export function onArc(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number, angle: number, gap: number, ground = false) {
  const low = Math.sin(angle) > 0.15;
  const w = [...text].map((c) => g.measureText(c).width + gap);
  const all = w.reduce((a, b) => a + b, 0) - gap;
  let a = angle + ((low ? 1 : -1) * all) / 2 / r;
  g.textAlign = "center";
  g.textBaseline = "middle";
  [...text].forEach((c, i) => {
    const half = (w[i]! - gap) / 2 / r;
    a += low ? -half : half;
    g.save();
    g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.rotate(a + (low ? -Math.PI / 2 : Math.PI / 2));
    if (c !== " ") {
      if (ground) g.strokeText(c, 0, 0);
      g.fillText(c, 0, 0);
    }
    g.restore();
    a += (low ? -1 : 1) * (half + gap / r);
  });
}

export interface PlateState {
  regions: PlateRegion[];
  months: string[];
  /** 0 to 1: how far the hand has gone round while the atlas opens. */
  open: number;
  /** 0 to 1: how much of the plate is left when a star is looked at alone. */
  alpha: number;
  /** The band of the wandering bodies. */
  band: boolean;
  /** Dates shown on the ring for the star that is picked: born, changed. */
  dates: { at: Date; color: string }[];
}

/** A figure in the colour of its constellation: cut once, kept. */
const dyed = new Map<string, HTMLCanvasElement>();
function tinted(id: FigureId, close: boolean, hue: string) {
  const key = `${id}/${close}/${hue}`;
  const had = dyed.get(key);
  if (had) return had;
  const from = figure(id, close);
  const c = document.createElement("canvas");
  c.width = c.height = from.width;
  const g = c.getContext("2d")!;
  // The cuts take the colour, the dark metal stays dark, and a wash of the same colour lights the body.
  g.drawImage(from, 0, 0);
  g.fillStyle = hue;
  g.globalCompositeOperation = "multiply";
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.24;
  g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "destination-in";
  g.drawImage(from, 0, 0);
  if (close) for (const old of [...dyed.keys()].filter((n) => n.includes("/true/")).slice(0, -3)) dyed.delete(old);
  dyed.set(key, c);
  return c;
}

export function drawPlate(g: CanvasRenderingContext2D, cam: Cam, w: number, h: number, mid: { x: number; y: number }, s: PlateState, dpr: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  if (s.alpha <= 0.01) return;
  const l = lines();
  const { k } = cam;
  const px = 1 / k;
  const world = () => g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (mid.x - cam.x * k), dpr * (mid.y - cam.y * k));
  const today = angleOf(new Date());
  // Zoomed in, the drawing steps back and leaves the page to the notes.
  const near = Math.min(1, Math.max(0, Math.log2(k / 0.42) / 2.6));
  const base = s.alpha;
  g.save();
  world();
  if (s.open < 1) {
    // The hand goes round and uncovers the plate.
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, PLATE * 1.4, today - TAU, today - TAU + TAU * s.open);
    g.closePath();
    g.clip();
  }
  // The chart is a glass laid on the night: darker than it, so that the stars are read.
  const glass = g.createRadialGradient(0, 0, PLATE * 0.2, 0, 0, RING[1]);
  glass.addColorStop(0, "rgba(9,9,30,.42)");
  glass.addColorStop(0.8, "rgba(7,7,24,.66)");
  glass.addColorStop(1, "rgba(6,6,20,.84)");
  g.globalAlpha = base;
  g.fillStyle = glass;
  g.beginPath();
  g.arc(0, 0, RING[1], 0, TAU);
  g.fill();
  g.lineCap = "butt";
  g.strokeStyle = IVORY;
  g.fillStyle = IVORY;
  const stroke = (p: Path2D, a: number, width: number) => ((g.globalAlpha = a * base), (g.lineWidth = width * px), g.stroke(p));
  g.globalAlpha = 0.24 * base * Math.max(0, 1 - near * 2.2);
  g.fill(l.dots);
  stroke(l.fine, 0.085, 0.8);
  stroke(l.ecliptic, 0.17 * (1 - near * 0.4), 0.8);

  // Figures: laid under the stars, turned a little, never upside down.
  for (const r of s.regions) {
    const size = r.r * 2;
    const sx = (r.x - cam.x) * k + mid.x;
    const sy = (r.y - cam.y) * k + mid.y;
    const half = size * k * 0.6;
    const close = size * k * dpr > 640;
    if (sx + half < 0 || sy + half < 0 || sx - half > w || sy - half > h) continue;
    g.save();
    g.translate(r.x, r.y);
    g.rotate(r.turn);
    const breath = g.createRadialGradient(0, 0, 0, 0, 0, r.r * 1.25);
    breath.addColorStop(0, `${r.hue}55`);
    breath.addColorStop(0.55, `${r.hue}22`);
    breath.addColorStop(1, `${r.hue}00`);
    g.globalAlpha = base * (r.shown ?? 1) * (1 - near * 0.5);
    g.fillStyle = breath;
    g.fillRect(-r.r * 1.25, -r.r * 1.25, r.r * 2.5, r.r * 2.5);
    g.globalAlpha = base * (r.shown ?? 1) * (r.whole ? 1 : 0.9) * (1 - near * 0.8) * Math.min(1, Math.max(0.25, 1.9 - (size * k) / 1100));
    const z = (size * FIGURE_BOX) / 200;
    g.drawImage(tinted(r.figure, close, r.hue), -z / 2, -z / 2, z, z);
    g.restore();
  }

  const farRing = (Math.max(Math.abs(cam.x), Math.abs(cam.y)) + Math.hypot(w, h) / 2 / k) > PLATE * 0.95;
  if (farRing) {
    g.strokeStyle = g.fillStyle = "#f0cf8c";
    stroke(l.rims, 0.62, 1.1);
    if (s.band) stroke(l.band, 0.2, 0.8);
    if (k > 0.2) stroke(l.days, 0.42, 0.8);
    stroke(l.marks, 0.7, 1);
    g.globalAlpha = 0.62 * base;
    g.fill(l.blocks);
    // Names of the months, and their tens.
    const y = year();
    const n = daysIn(y);
    const em = 27;
    font(g, 420, em, "expanded");
    let d = 0;
    s.months.forEach((name, m) => {
      const len = new Date(y, m + 1, 0).getDate();
      const a = ((d + len / 2) / n) * TAU - Math.PI / 2;
      d += len;
      if (em * k < 5) return;
      g.globalAlpha = 0.86 * base;
      onArc(g, name, 0, 0, RING[0] + 53, a, 9);
    });
    if (k > 0.75) {
      font(g, 500, 11, "condensed");
      d = 0;
      for (let m = 0; m < 12; m++) {
        const len = new Date(y, m + 1, 0).getDate();
        g.globalAlpha = 0.6 * base;
        for (const t of [10, 20]) onArc(g, String(t), 0, 0, RING[0] + 38, ((d + t - 1) / n) * TAU - Math.PI / 2, 0.5);
        d += len;
      }
    }
    for (const { at, color } of s.dates) {
      const a = angleOf(at);
      g.globalAlpha = base;
      g.strokeStyle = g.fillStyle = color;
      g.lineWidth = 2 * px;
      g.beginPath();
      g.moveTo(Math.cos(a) * RING[0], Math.sin(a) * RING[0]);
      g.lineTo(Math.cos(a) * (RING[0] + 34), Math.sin(a) * (RING[0] + 34));
      g.stroke();
      g.beginPath();
      g.arc(Math.cos(a) * RING[0], Math.sin(a) * RING[0], Math.max(4, 3.5 * px), 0, 7);
      g.fill();
    }
  }
  g.restore();

  // Today's hand, from the edge of the sky to the ring.
  if (farRing || s.open < 1) {
    g.save();
    world();
    g.rotate(s.open < 1 ? today - TAU + TAU * s.open : today);
    g.globalAlpha = s.alpha;
    g.fillStyle = CRIMSON;
    const t = Math.max(7, 4.5 * px);
    g.beginPath();
    g.moveTo(PLATE - 6, 0);
    g.lineTo(RING[0] + 8, -t);
    g.lineTo(RING[1] + 22, 0);
    g.lineTo(RING[0] + 8, t);
    g.closePath();
    g.fill();
    g.fillStyle = INK;
    g.beginPath();
    g.arc(RING[0] + 8, 0, t * 0.4, 0, 7);
    g.fill();
    if (s.open < 1) {
      g.strokeStyle = CRIMSON;
      g.lineWidth = 1.4 * px;
      g.globalAlpha = s.alpha * Math.min(1, (1 - s.open) * 5);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(PLATE, 0);
      g.stroke();
    }
    g.restore();
  }
}
