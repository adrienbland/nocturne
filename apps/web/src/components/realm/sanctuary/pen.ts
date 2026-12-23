import { CRIMSON, EMBER, IVORY, MOON } from "../palette";

/**
 * The engraver's tools: a line that trembles a little, parallel hatching, courses of stone, arches.
 * Everything a still layer is made of. Nothing here is fast, and nothing needs to be: what these
 * draw is kept (layers.ts). Interiors are drawn as in full light; `light.ts` takes the light away.
 */
export type G = CanvasRenderingContext2D;

/** A finished picture. A canvas is copied each time it is shown; a bitmap is not. */
export type Plate = ImageBitmap | HTMLCanvasElement;
export type Easel = OffscreenCanvas | HTMLCanvasElement;
/** Something to draw on. `pen`: strokes, kept by the processor, which cuts them three times faster than a graphics card. */
export function easel(w: number, h: number, pen = false): { c: Easel; g: G } {
  const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))) : Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  return { c, g: c.getContext("2d", { willReadFrequently: pen }) as unknown as G };
}
/** Takes the picture off its easel, which is left blank. */
export const dry = (c: Easel): Plate => ("transferToImageBitmap" in c ? c.transferToImageBitmap() : c);
export const burn = (p: Plate | undefined) => p && ("close" in p ? p.close() : void (p.width = p.height = 0));

/** The tones of a room in full light. */
export const T = {
  wall: "#38373d",
  wallDeep: "#2b2a30",
  joint: "#1d1c21",
  edge: "#6c6a70",
  stone: "#504e55",
  stoneLit: "#77747a",
  wood: "#4d433d",
  woodDark: "#2f2925",
  woodLit: "#8a7768",
  iron: "#26262b",
  ironLit: "#8d8b90",
  brass: "#a58a5c",
  brassLit: "#e2cd9f",
  ivory: IVORY,
  bone: "#d9d2c3",
  boneDark: "#8f887b",
  cloth: "#8c1a2c",
  clothDark: "#55101c",
  clothLit: "#d7465a",
  ember: EMBER,
  crimson: CRIMSON,
  moon: MOON,
  /** The cut through walls and floors. */
  cut: "#121215",
  cutLine: "#34343a",
  night: "#0b0b0d",
} as const;

export type Rand = () => number;
export function rng(seed: number): Rand {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stroke through points, as straight as a hand makes it. */
export function stroke(g: G, pts: number[], color: string, w = 1, wobble = 0, r?: Rand) {
  g.beginPath();
  g.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) {
    const x0 = pts[i - 2]!;
    const y0 = pts[i - 1]!;
    const x1 = pts[i]!;
    const y1 = pts[i + 1]!;
    if (!wobble || !r) g.lineTo(x1, y1);
    else {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 26));
      for (let k = 1; k <= n; k++) {
        const f = k / n;
        const off = k === n ? 0 : wobble;
        g.lineTo(x0 + (x1 - x0) * f + (r() - 0.5) * off, y0 + (y1 - y0) * f + (r() - 0.5) * off);
      }
    }
  }
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
}
export function fill(g: G, shape: Path2D, color: string, line?: string, w = 1) {
  g.fillStyle = color;
  g.fill(shape);
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = w;
    g.stroke(shape);
  }
}
export function poly(pts: number[], close = true): Path2D {
  const p = new Path2D();
  p.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i]!, pts[i + 1]!);
  if (close) p.closePath();
  return p;
}
export function rect(x: number, y: number, w: number, h: number): Path2D {
  const p = new Path2D();
  p.rect(x, y, w, h);
  return p;
}
export function disc(x: number, y: number, r: number, ry = r): Path2D {
  const p = new Path2D();
  p.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  return p;
}

export interface Hatch {
  /** Radians. */
  a?: number;
  gap?: number;
  w?: number;
  c?: string;
  /** The gap grows (>1) or shrinks from the first line to the last: shade that dies away. */
  fade?: number;
  alpha?: number;
  /** A second set of lines across the first. */
  cross?: boolean;
  r?: Rand;
}
/** Parallel lines inside a shape. The lines are laid from the origin of the world, so two shapes side by side match. */
export function hatch(g: G, shape: Path2D, box: [number, number, number, number], { a = Math.PI / 4, gap = 5, w = 0.8, c = T.joint, fade = 1, alpha = 1, cross = false, r }: Hatch = {}) {
  g.save();
  g.clip(shape);
  g.strokeStyle = c;
  g.lineWidth = w;
  g.globalAlpha *= alpha;
  const lay = (ang: number) => {
    const [x, y, bw, bh] = box;
    const nx = -Math.sin(ang);
    const ny = Math.cos(ang);
    const tx = Math.cos(ang);
    const ty = Math.sin(ang);
    const cs = [
      [x, y],
      [x + bw, y],
      [x, y + bh],
      [x + bw, y + bh],
    ] as const;
    const n = cs.map(([px, py]) => px * nx + py * ny);
    const t = cs.map(([px, py]) => px * tx + py * ty);
    const lo = Math.min(...n);
    const hi = Math.max(...n);
    const t0 = Math.min(...t) - 2;
    const t1 = Math.max(...t) + 2;
    g.beginPath();
    let d = fade === 1 ? Math.floor(lo / gap) * gap : lo;
    let step = gap;
    while (d <= hi) {
      const j = r ? (r() - 0.5) * gap * 0.35 : 0;
      g.moveTo(nx * (d + j) + tx * t0, ny * (d + j) + ty * t0);
      g.lineTo(nx * (d - j) + tx * t1, ny * (d - j) + ty * t1);
      d += step;
      step *= fade;
      if (step > 60) break;
    }
    g.stroke();
  };
  lay(a);
  if (cross) lay(a + Math.PI / 2.3);
  g.restore();
}
/** Shade against one side of a rectangle: lines that get wider apart as they leave it. */
export function shade(g: G, x: number, y: number, w: number, h: number, from: "top" | "bottom" | "left" | "right", o: Hatch & { depth?: number } = {}) {
  const c = o.c ?? T.joint;
  const depth = o.depth ?? 1;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = c;
  g.globalAlpha *= o.alpha ?? 1;
  const flat = from === "top" || from === "bottom";
  const long = (flat ? h : w) * depth;
  let d = 0;
  let gap = o.gap ?? 2.6;
  while (d < long) {
    const f = d / long;
    g.lineWidth = (o.w ?? 1.5) * (1 - f * 0.8);
    g.beginPath();
    if (flat) {
      const yy = from === "top" ? y + d : y + h - d;
      g.moveTo(x, yy);
      g.lineTo(x + w, yy);
    } else {
      const xx = from === "left" ? x + d : x + w - d;
      g.moveTo(xx, y);
      g.lineTo(xx, y + h);
    }
    g.stroke();
    d += gap;
    gap *= o.fade ?? 1.12;
  }
  g.restore();
}

/** Courses of cut stone. Most joints are only suggested; a few stones are worked. */
export function masonry(g: G, x: number, y: number, w: number, h: number, o: { row?: number; seed?: number; fill?: string; line?: string; lit?: string; worn?: number; w?: number } = {}) {
  const { row = 22, seed = 1, line = T.joint, lit = T.edge, worn = 0.16 } = o;
  const r = rng(seed);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (o.fill) ((g.fillStyle = o.fill), g.fillRect(x, y, w, h));
  g.lineCap = "round";
  let yy = y;
  let i = 0;
  while (yy < y + h) {
    const rh = row * (0.82 + r() * 0.36);
    let xx = x - r() * row * 2;
    stroke(g, [x, yy, x + w, yy], line, (o.w ?? 1.1) * (0.7 + r() * 0.6), 0.9, r);
    while (xx < x + w) {
      const sw = row * (1.3 + r() * 1.7);
      const tone = r();
      if (tone > 0.8) ((g.fillStyle = `rgba(242,237,227,${0.02 + r() * 0.045})`), g.fillRect(xx, yy, sw, rh));
      else if (tone < 0.14) ((g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.12})`), g.fillRect(xx, yy, sw, rh));
      if (r() > 0.12) stroke(g, [xx, yy, xx + (r() - 0.5) * 1.6, yy + rh], line, (o.w ?? 1.1) * (0.6 + r() * 0.6));
      // The upper edge takes a little light on some of them.
      if (r() < 0.3) stroke(g, [xx + 2, yy + 1.4, xx + sw * (0.4 + r() * 0.5), yy + 1.4], lit, 0.7);
      if (r() < worn) hatch(g, rect(xx + 1.5, yy + 1.5, sw - 3, rh - 3), [xx, yy, sw, rh], { a: 0.9, gap: 2.8 + r() * 2, w: 0.55, c: line, alpha: 0.75 });
      else if (r() < 0.08) {
        // A crack.
        let cx = xx + sw * r();
        let cy = yy + 1;
        const pts = [cx, cy];
        while (cy < yy + rh - 2) ((cx += (r() - 0.5) * 6), (cy += 3 + r() * 5), pts.push(cx, cy));
        stroke(g, pts, line, 0.7);
      }
      xx += sw;
    }
    yy += rh;
    i++;
  }
  g.restore();
  return i;
}

/** A pointed arch standing on y, w wide, h high to its point; `x` is its left foot. */
export function arch(x: number, y: number, w: number, h: number, sharp = 0.9): Path2D {
  const p = new Path2D();
  const spring = y - h + w * sharp;
  p.moveTo(x, y);
  p.lineTo(x, spring);
  p.bezierCurveTo(x, spring - w * sharp * 0.56, x + w * 0.24, y - h + w * 0.16, x + w / 2, y - h);
  p.bezierCurveTo(x + w * 0.76, y - h + w * 0.16, x + w, spring - w * sharp * 0.56, x + w, spring);
  p.lineTo(x + w, y);
  p.closePath();
  return p;
}

/** Cuts a shape out: the sky behind shows through. */
export function hole(g: G, shape: Path2D) {
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.fillStyle = "#000";
  g.fill(shape);
  g.restore();
}

/** Clip to a shape, draw, come back. */
export function within(g: G, shape: Path2D, draw: () => void) {
  g.save();
  g.clip(shape);
  draw();
  g.restore();
}

export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => {
  const f = clamp((v - a) / (b - a));
  return f * f * (3 - 2 * f);
};
export const mixHex = (a: string, b: string, f: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(lerp(v, y[i]!, f))).join(",")})`;
};
