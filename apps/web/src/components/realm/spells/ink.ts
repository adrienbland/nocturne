/**
 * The engraver's tools: a form is a fill of ink, and light is cut into it as parallel ribbons whose
 * thickness carries the tone, the way the moon of the app is drawn (Etching.tsx). Everything here
 * is drawn looking right, lit from the upper right; a beast that looks left is mirrored whole.
 */
export type P = [number, number];

export const PLATE = "#141417";
/** Towards the moon: right, up, and a little to the one who looks. */
const LX = 0.56;
const LY = -0.72;
const LZ = 0.4;

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
/** The same number for the same question: what is cut by hand is uneven, but never trembles. */
export const rnd = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const at = (a: P, b: P, f: number): P => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
/** A point at `len` from another, at angle `a` (radians, 0 right, negative up). */
export const polar = (p: P, a: number, len: number): P => [p[0] + Math.cos(a) * len, p[1] + Math.sin(a) * len];

/** A sampled point of a limb: where, how thick, its direction and its side, how far along (px). */
export interface Knot {
  x: number;
  y: number;
  r: number;
  tx: number;
  ty: number;
  s: number;
}
export interface Limb {
  k: Knot[];
  len: number;
  path: Path2D;
}

/** A living tube through these points: a neck, a tail, a leg, a horn. `r` is the half thickness at each. */
export function limb(pts: P[], r: number[], step = 5): Limb {
  const k: Knot[] = [];
  const n = pts.length;
  const pick = (i: number): P => (i < 0 ? [2 * pts[0]![0] - pts[1]![0], 2 * pts[0]![1] - pts[1]![1]] : i >= n ? [2 * pts[n - 1]![0] - pts[n - 2]![0], 2 * pts[n - 1]![1] - pts[n - 2]![1]] : pts[i]!);
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [pick(i - 1), pts[i]!, pts[i + 1]!, pick(i + 2)];
    const m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = i ? 1 : 0; j <= m; j++) {
      const f = j / m;
      const f2 = f * f;
      const f3 = f2 * f;
      const q = (u: 0 | 1) => 0.5 * (2 * b[u] + (c[u] - a[u]) * f + (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * f2 + (3 * b[u] - a[u] - 3 * c[u] + d[u]) * f3);
      // Smooth between the radii too: no kink where a control point is.
      const e = f * f * (3 - 2 * f);
      k.push({ x: q(0), y: q(1), r: lerp(r[i]!, r[i + 1]!, e), tx: 1, ty: 0, s: 0 });
    }
  }
  let s = 0;
  for (let i = 0; i < k.length; i++) {
    const a = k[Math.max(0, i - 1)]!;
    const b = k[Math.min(k.length - 1, i + 1)]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    k[i]!.tx = (b.x - a.x) / l;
    k[i]!.ty = (b.y - a.y) / l;
    if (i) s += Math.hypot(k[i]!.x - k[i - 1]!.x, k[i]!.y - k[i - 1]!.y);
    k[i]!.s = s;
  }
  const path = new Path2D();
  k.forEach((p, i) => (i ? path.lineTo(p.x - p.ty * p.r, p.y + p.tx * p.r) : path.moveTo(p.x - p.ty * p.r, p.y + p.tx * p.r)));
  const e = k[k.length - 1]!;
  if (e.r > 1.5) path.arc(e.x, e.y, e.r, Math.atan2(e.tx, -e.ty), Math.atan2(-e.tx, e.ty), true);
  for (let i = k.length - 1; i >= 0; i--) path.lineTo(k[i]!.x + k[i]!.ty * k[i]!.r, k[i]!.y - k[i]!.tx * k[i]!.r);
  const b = k[0]!;
  if (b.r > 1.5) path.arc(b.x, b.y, b.r, Math.atan2(-b.tx, b.ty), Math.atan2(b.tx, -b.ty), true);
  path.closePath();
  return { k, len: s, path };
}
/** The point at a fraction of a limb, `u` across it (-1 to 1). */
export function on(l: Limb, f: number, u = 0): Knot {
  const want = f * l.len;
  let i = 0;
  while (i < l.k.length - 2 && l.k[i + 1]!.s < want) i++;
  const a = l.k[i]!;
  const b = l.k[i + 1]!;
  const g = Math.min(1, Math.max(0, (want - a.s) / (b.s - a.s || 1)));
  const o = { x: lerp(a.x, b.x, g), y: lerp(a.y, b.y, g), r: lerp(a.r, b.r, g), tx: lerp(a.tx, b.tx, g), ty: lerp(a.ty, b.ty, g), s: want };
  o.x += -o.ty * o.r * u;
  o.y += o.tx * o.r * u;
  return o;
}

export interface Cut {
  /** Distance between two ribbons. */
  gap?: number;
  /** The ribbons' colour, and the ink under them. */
  line?: string;
  fill?: string;
  /** Strength of the light on this part: under 1 for what is behind. */
  light?: number;
  /** How far the ribbons bow along the limb: they turn around it. */
  bow?: number;
  /** A fire inside, from `from` (nothing) to `to` (full): it shows through on the dark side. */
  glow?: { from: number; to: number; color: string };
  /** The line that cuts it out of what is behind. 0: none. */
  gapInk?: number;
}

const STEPS = 8;
/** Draws a limb: ink, then ribbons across it, thick where the moon falls. */
export function cutLimb(g: CanvasRenderingContext2D, l: Limb, { gap = 3.6, line = "#F2EDE3", fill = PLATE, light = 1, bow = 0.45, glow, gapInk = 5 }: Cut = {}) {
  if (gapInk) {
    g.strokeStyle = "#0E0E10";
    g.lineWidth = gapInk;
    g.stroke(l.path);
  }
  g.fillStyle = fill;
  g.fill(l.path);
  const lit = new Path2D();
  const hot = glow ? new Path2D() : null;
  let any = false;
  let i = 0;
  const n = Math.floor(l.len / gap);
  for (let j = 0; j <= n; j++) {
    const want = (j + 0.5) * gap;
    while (i < l.k.length - 2 && l.k[i + 1]!.s < want) i++;
    const a = l.k[i]!;
    const b = l.k[i + 1]!;
    const f = Math.min(1, Math.max(0, (want - a.s) / (b.s - a.s || 1)));
    const x = lerp(a.x, b.x, f);
    const y = lerp(a.y, b.y, f);
    const r = lerp(a.r, b.r, f);
    if (r < 1.2) continue;
    const tx = lerp(a.tx, b.tx, f);
    const ty = lerp(a.ty, b.ty, f);
    const nx = -ty;
    const ny = tx;
    const dn = nx * LX + ny * LY;
    // Inside a bend the ribbons come closer: they get thinner, so the dark between them stays.
    const bend = (a.tx * b.ty - a.ty * b.tx) / (b.s - a.s || 1);
    const fire = glow ? Math.min(1, Math.max(0, (want / l.len - glow.from) / (glow.to - glow.from || 1))) : 0;
    const fade = 0.82 + 0.36 * rnd(j * 1.7 + l.k.length);
    /** One ribbon, over the part of the turn where its tone is above nothing. */
    const ribbon = (to: Path2D, tone: (u: number, z: number) => number) => {
      const up: number[] = [];
      const down: number[] = [];
      for (let q = 0; q <= STEPS; q++) {
        const u = -0.97 + (1.94 * q) / STEPS;
        const z = Math.sqrt(1 - u * u);
        const v = tone(u, z);
        if (v <= 0.05) {
          if (up.length) break;
          continue;
        }
        const w = Math.min(0.46, v * 0.5) * gap * Math.max(0.12, Math.min(1.15, 1 - bend * u * r));
        const cx = x + nx * u * r + tx * z * r * bow;
        const cy = y + ny * u * r + ty * z * r * bow;
        up.push(cx - tx * w, cy - ty * w);
        down.push(cx + tx * w, cy + ty * w);
      }
      if (up.length < 4) return;
      any = true;
      to.moveTo(up[0]!, up[1]!);
      for (let q = 2; q < up.length; q += 2) to.lineTo(up[q]!, up[q + 1]!);
      for (let q = down.length - 2; q >= 0; q -= 2) to.lineTo(down[q]!, down[q + 1]!);
      to.closePath();
    };
    const moon = (u: number, z: number) => (u * dn + z * LZ - 0.24) * 1.5 * fade * light;
    ribbon(lit, moon);
    if (hot && fire > 0) ribbon(hot, (u, z) => (moon(u, z) > 0.12 ? 0 : fire * (0.35 + 0.75 * z)));
  }
  if (any) {
    g.fillStyle = line;
    g.fill(lit);
    if (hot) {
      g.fillStyle = glow!.color;
      g.fill(hot);
    }
  }
}

/** A closed form through these points; a third number at 0 keeps the corner, otherwise it is rounded. */
export function shape(pts: [number, number, 0?][]): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const mid = (i: number): P => at(pts[i % n]! as unknown as P, pts[(i + 1) % n]! as unknown as P, 0.5);
  const start = mid(n - 1);
  p.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const c = pts[i]!;
    const m = mid(i);
    if (c[2] === 0) (p.lineTo(c[0], c[1]), p.lineTo(m[0], m[1]));
    else p.quadraticCurveTo(c[0], c[1], m[0], m[1]);
  }
  p.closePath();
  return p;
}

/** Light on a ball: the tone of most plates. */
export const ball =
  (cx: number, cy: number, rx: number, ry = rx, rot = 0) =>
  (x: number, y: number) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const dx = x - cx;
    const dy = y - cy;
    const u = Math.max(-1, Math.min(1, (dx * c + dy * s) / rx));
    const v = Math.max(-1, Math.min(1, (-dx * s + dy * c) / ry));
    const z = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u + v * v)));
    const nx = u * c - v * s;
    const ny = u * s + v * c;
    return (nx * LX + ny * LY + z * LZ - 0.18) * 1.45;
  };

export interface PlateCut {
  box: [number, number, number, number];
  tone: (x: number, y: number) => number;
  angle?: number;
  gap?: number;
  line?: string;
  fill?: string;
  gapInk?: number;
  /** Thickness of the moonlit edge. */
  rim?: number;
  /** What the plate is turned by on the canvas, so that its edge stays on the moon's side. */
  turned?: number;
}
/** Draws a plate: ink, ribbons at one angle whose thickness is the tone, and the edge the moon lights. */
export function cutPlate(g: CanvasRenderingContext2D, path: Path2D, { box, tone, angle = 0.5, gap = 3.4, line = "#F2EDE3", fill = PLATE, gapInk = 5, rim = 1.5, turned = 0 }: PlateCut) {
  if (gapInk) {
    g.strokeStyle = "#0E0E10";
    g.lineWidth = gapInk;
    g.stroke(path);
  }
  g.save();
  g.clip(path);
  const c = Math.cos(-turned);
  const s = Math.sin(-turned);
  if (rim) {
    g.fillStyle = line;
    g.fill(path);
    // The same form, slipped away from the moon: what is left uncovered is the lit edge.
    const dx = -LX * rim * 1.5;
    const dy = -LY * rim * 1.5;
    g.translate(dx * c - dy * s, dx * s + dy * c);
    g.fillStyle = fill;
    g.fill(path);
    g.translate(-(dx * c - dy * s), -(dx * s + dy * c));
  } else {
    g.fillStyle = fill;
    g.fill(path);
  }
  const [x0, y0, x1, y1] = box;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const R = Math.hypot(x1 - x0, y1 - y0) / 2;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const p = new Path2D();
  const step = Math.max(4, gap * 1.7);
  for (let v = -R + gap / 2; v < R; v += gap) {
    let up: number[] = [];
    let down: number[] = [];
    const flush = () => {
      if (up.length > 2) {
        p.moveTo(up[0]!, up[1]!);
        for (let q = 2; q < up.length; q += 2) p.lineTo(up[q]!, up[q + 1]!);
        for (let q = down.length - 2; q >= 0; q -= 2) p.lineTo(down[q]!, down[q + 1]!);
        p.closePath();
      }
      up = [];
      down = [];
    };
    for (let u = -R; u <= R; u += step) {
      const x = cx + ca * u - sa * v;
      const y = cy + sa * u + ca * v;
      if (x < x0 - step || x > x1 + step || y < y0 - step || y > y1 + step) {
        flush();
        continue;
      }
      // Turned with the canvas, the moon stays where it is.
      const tone1 = tone(x, y);
      if (tone1 <= 0.05) {
        flush();
        continue;
      }
      const w = Math.min(0.47, tone1 * 0.5) * gap;
      up.push(x + sa * w, y - ca * w);
      down.push(x - sa * w, y + ca * w);
    }
    flush();
  }
  g.fillStyle = line;
  g.fill(p);
  g.restore();
}

/** A row of teeth, thorns or a crest: triangles standing on a line of points. */
export function thorns(g: CanvasRenderingContext2D, list: { p: P; a: number; h: number; w: number; bend?: number }[], fill = "#F2EDE3", edge = "#0E0E10") {
  g.beginPath();
  for (const { p, a, h, w, bend = 0 } of list) {
    const nx = Math.cos(a + Math.PI / 2) * w;
    const ny = Math.sin(a + Math.PI / 2) * w;
    const tip = polar(p, a + bend, h);
    const m = polar(p, a, h * 0.55);
    g.moveTo(p[0] - nx, p[1] - ny);
    g.quadraticCurveTo(m[0] - nx * 0.7, m[1] - ny * 0.7, tip[0], tip[1]);
    g.quadraticCurveTo(m[0] + nx * 0.7, m[1] + ny * 0.7, p[0] + nx, p[1] + ny);
    g.closePath();
  }
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = 1.4;
    g.stroke();
  }
}

/** A membrane from the bones' joint to their tips, its edge hollowed between two; holes let the night through. */
export function web(g: CanvasRenderingContext2D, root: P, tips: P[], { sag = 0.2, line = "#CFC9BE", fill = "#1A1013", vein = 9, edge, light = 1, torn = [] }: { sag?: number; line?: string; fill?: string; vein?: number; edge?: string; light?: number; torn?: [number, number, number][] } = {}) {
  const ctrl = tips.slice(0, -1).map((a, i) => at(at(a, tips[i + 1]!, 0.5), root, sag * (1 + 0.25 * Math.sin(i * 2.1))));
  const p = new Path2D();
  p.moveTo(root[0], root[1]);
  p.lineTo(tips[0]![0], tips[0]![1]);
  ctrl.forEach((c, i) => p.quadraticCurveTo(c[0], c[1], tips[i + 1]![0], tips[i + 1]![1]));
  p.closePath();
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 5;
  g.stroke(p);
  g.fillStyle = fill;
  g.fill(p);
  // The skin catches the light in long lines running from the joint to the edge.
  const cut = new Path2D();
  ctrl.forEach((c, i) => {
    const a = tips[i]!;
    const b = tips[i + 1]!;
    const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / vein));
    for (let j = 1; j < n; j++) {
      const f = j / n;
      const e: P = [(1 - f) ** 2 * a[0] + 2 * f * (1 - f) * c[0] + f * f * b[0], (1 - f) ** 2 * a[1] + 2 * f * (1 - f) * c[1] + f * f * b[1]];
      // Bright by the first bone, dying before the next: every panel is a hollow.
      const tone = Math.max(0, 1 - f * 1.25) * light;
      const from = 0.16 + 0.5 * f + 0.1 * rnd(i * 13 + j);
      const w = 0.25 + 1.5 * tone;
      const s = at(root, e, from);
      const m = at(s, e, 0.55);
      const dx = e[0] - s[0];
      const dy = e[1] - s[1];
      const l = Math.hypot(dx, dy) || 1;
      cut.moveTo(s[0], s[1]);
      cut.lineTo(m[0] - (dy / l) * w, m[1] + (dx / l) * w);
      cut.lineTo(e[0], e[1]);
      cut.lineTo(m[0] + (dy / l) * w, m[1] - (dx / l) * w);
      cut.closePath();
    }
  });
  g.fillStyle = line;
  g.globalAlpha *= 0.85;
  g.fill(cut);
  g.globalAlpha /= 0.85;
  if (edge) {
    g.beginPath();
    g.moveTo(tips[0]![0], tips[0]![1]);
    ctrl.forEach((c, i) => g.quadraticCurveTo(c[0], c[1], tips[i + 1]![0], tips[i + 1]![1]));
    g.strokeStyle = edge;
    g.lineWidth = 2;
    g.stroke();
  }
  // Holes: [panel, along, size].
  for (const [i, f, r] of torn) {
    const a = tips[Math.min(i, tips.length - 2)]!;
    const b = tips[Math.min(i + 1, tips.length - 1)]!;
    const q = at(root, at(a, b, 0.5), f);
    const w = Math.atan2(q[1] - root[1], q[0] - root[0]);
    g.save();
    g.translate(q[0], q[1]);
    g.rotate(w);
    g.beginPath();
    for (let j = 0; j < 9; j++) {
      const an = (j / 9) * 6.283;
      const d = r * (0.55 + 0.7 * rnd(i * 7 + j * 3.3));
      g[j ? "lineTo" : "moveTo"](Math.cos(an) * d * 1.9, Math.sin(an) * d * 0.75);
    }
    g.closePath();
    g.fillStyle = "#0E0E10";
    g.fill();
    g.strokeStyle = edge ?? line;
    g.lineWidth = 1.1;
    g.stroke();
    g.restore();
  }
}

/** A wound: the plate split open, the fire of the beast showing through. */
export function gash(g: CanvasRenderingContext2D, x: number, y: number, a: number, len: number, heat = 0.5, color = "#D7263D", light = "#F7B27C") {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.lineJoin = "round";
  // Three claws' width: the middle one goes deepest.
  for (const [off, k, shift] of [[-0.42, 0.55, 0.18], [0.4, 0.62, -0.2], [0, 1, 0]] as const) {
    const L = len * k;
    const w = L * 0.13;
    const p = new Path2D();
    const c = (f: number) => off * len + Math.sin(f * 3.1) * w * 0.5;
    p.moveTo(-L + shift * len, c(0));
    for (let i = 1; i <= 6; i++) p.lineTo((-1 + i * 0.3) * L + shift * len, c(i / 7) - w * Math.sin((i / 7) * 3.14) * (i % 2 ? 1.25 : 0.7));
    p.lineTo(L + shift * len, c(1));
    for (let i = 6; i >= 1; i--) p.lineTo((-1 + i * 0.27) * L + shift * len, c(i / 7) + w * Math.sin((i / 7) * 3.14) * (i % 2 ? 0.7 : 1.2));
    p.closePath();
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 4.5;
    g.stroke(p);
    g.fillStyle = color;
    g.fill(p);
    g.strokeStyle = light;
    g.lineCap = "round";
    g.lineWidth = 0.5 + heat * 1.8 * k;
    g.beginPath();
    g.moveTo(-L * 0.62 + shift * len, c(0.2));
    g.lineTo(L * 0.6 + shift * len, c(0.8));
    g.stroke();
  }
  g.restore();
}
