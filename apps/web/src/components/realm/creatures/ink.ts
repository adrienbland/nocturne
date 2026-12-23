/**
 * The burin: what an engraver does to a dark plate, as functions. Shapes are lists of points in the
 * coordinates of the picture (never canvas transforms), so that one light falls on everything.
 *
 *   const b = burin(g, lightAngle, pixelsPerUnit);
 *   solid(b, blob([[0,0],[10,4],…]), { fill: COAL, hatch: { … } });
 *
 * White lines on ink: the lit side carries thick ivory cuts that thin out towards the shade.
 */
export type P = readonly [number, number];
/** A control point; a third value of 1 makes a sharp corner. */
export type C = readonly [number, number, (0 | 1)?];

export interface Burin {
  g: CanvasRenderingContext2D;
  /** Where the light comes from, a unit vector (y down). */
  lx: number;
  ly: number;
  /** Pixels per unit: under 0.6 the finest cuts are left out. */
  k: number;
  /** 0 to 1: how much of the detail is drawn. */
  fine: number;
  /** Where parts that did not change are kept (see `keep`). */
  shelf?: Shelf;
  /** What the whole shelf depends on: age, light, detail. */
  tag?: string;
}
export type Shelf = Map<string, { key: string; c: HTMLCanvasElement }>;

export function burin(g: CanvasRenderingContext2D, light = -2.2, k = 1, fine = 1): Burin {
  g.lineCap = "round";
  g.lineJoin = "round";
  return { g, lx: Math.cos(light), ly: Math.sin(light), k, fine: min(fine, k < 0.35 ? 0.35 : k < 0.6 ? 0.65 : 1) };
}

/**
 * A part that holds still while the rest moves: cut once, then laid down as it is until `key` changes.
 * `box` is where it stands, in units. Without a shelf it is simply drawn.
 */
export function keep(b: Burin, id: string, key: string, box: readonly [number, number, number, number], draw: (b: Burin) => void) {
  if (!b.shelf) return draw(b);
  const x = Math.floor(box[0] * b.k);
  const y = Math.floor(box[1] * b.k);
  const w = Math.ceil(box[2] * b.k) + 1;
  const h = Math.ceil(box[3] * b.k) + 1;
  const full = `${b.tag}|${key}`;
  let s = b.shelf.get(id);
  if (!s) b.shelf.set(id, (s = { key: "", c: document.createElement("canvas") }));
  if (s.key !== full) {
    s.key = full;
    s.c.width = w;
    s.c.height = h;
    const g = s.c.getContext("2d")!;
    g.lineCap = g.lineJoin = "round";
    g.setTransform(b.k, 0, 0, b.k, -x, -y);
    draw({ ...b, g });
  }
  b.g.drawImage(s.c, x / b.k, y / b.k, w / b.k, h / b.k);
}
/** The numbers of a posture that a part depends on, rounded to what the eye can tell. */
export const near = (p: Record<string, number>, names: string, step = 0.02) =>
  names
    .split(" ")
    .map((n) => Math.round((p[n] ?? 0) / step))
    .join();

const { sin, cos, PI, hypot, max, min, abs, atan2, floor } = Math;
export const TAU = PI * 2;
/** The same irregularity every time for the same number. */
export const rough = (n: number) => {
  const s = sin(n * 127.1 + 311.7) * 43758.5453;
  return s - floor(s);
};
/** Slow wandering between -1 and 1. */
export const drift = (t: number, seed = 0) => sin(t * 0.83 + seed * 2.1) * 0.5 + sin(t * 1.37 + seed * 4.7) * 0.3 + sin(t * 2.61 + seed * 1.3) * 0.2;
export const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
export const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
/** 0 before a, 1 after b, smooth between. */
export const ramp = (v: number, a: number, b: number) => {
  const f = cl((v - a) / (b - a));
  return f * f * (3 - 2 * f);
};
export const pmix = (a: P, b: P, f: number): P => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];

/** A place to draw in: moves, turns and scales points. */
export type Place = (x: number, y: number) => P;
export const place = (x: number, y: number, turn = 0, sx = 1, sy = sx): Place => {
  const c = cos(turn);
  const s = sin(turn);
  return (a, b) => [x + a * sx * c - b * sy * s, y + a * sx * s + b * sy * c];
};
export const put = (at: Place, pts: readonly C[]): C[] => pts.map(([x, y, c]) => [...at(x, y), c] as C);
export const inside = (outer: Place, inner: Place): Place => (x, y) => outer(...inner(x, y));

/** A smooth line through the points (Catmull-Rom); sharp corners stay sharp. */
export function curve(pts: readonly C[], closed = false, step = 7): P[] {
  const n = pts.length;
  const out: P[] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p0 = p1[2] ? p1 : closed ? pts[(i - 1 + n) % n]! : pts[max(0, i - 1)]!;
    const p3 = p2[2] ? p2 : closed ? pts[(i + 2) % n]! : pts[min(n - 1, i + 2)]!;
    for (let j = 0; j < step; j++) {
      const t = j / step;
      const t2 = t * t;
      const t3 = t2 * t;
      const a = -0.5 * t3 + t2 - 0.5 * t;
      const b = 1.5 * t3 - 2.5 * t2 + 1;
      const c = -1.5 * t3 + 2 * t2 + 0.5 * t;
      const d = 0.5 * t3 - 0.5 * t2;
      out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
  }
  if (!closed) out.push([pts[n - 1]![0], pts[n - 1]![1]]);
  return out;
}
export const blob = (pts: readonly C[], step = 6) => curve(pts, true, step);
export const oval = (x: number, y: number, rx: number, ry = rx, turn = 0, n = 26): P[] => {
  const at = place(x, y, turn);
  return Array.from({ length: n }, (_, i) => at(rx * cos((i / n) * TAU), ry * sin((i / n) * TAU)));
};
/** Mirrored on the axis x = 0: half a face makes a face. */
export const mirror = (half: readonly C[]): C[] => [...half, ...[...half].reverse().filter((p) => abs(p[0]) > 0.01).map(([x, y, c]) => [-x, y, c] as C)];

export function trace(g: CanvasRenderingContext2D, poly: readonly P[], close = true, fresh = true) {
  if (fresh) g.beginPath();
  if (!poly.length) return;
  g.moveTo(poly[0]![0], poly[0]![1]);
  for (let i = 1; i < poly.length; i++) g.lineTo(poly[i]![0], poly[i]![1]);
  if (close) g.closePath();
}
export function fillIn(g: CanvasRenderingContext2D, poly: readonly P[], color: string, alpha = 1) {
  const a = g.globalAlpha;
  g.globalAlpha = a * alpha;
  trace(g, poly);
  g.fillStyle = color;
  g.fill();
  g.globalAlpha = a;
}
export function line(g: CanvasRenderingContext2D, poly: readonly P[], color: string, w: number, alpha = 1, close = false) {
  const a = g.globalAlpha;
  g.globalAlpha = a * alpha;
  trace(g, poly, close);
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
  g.globalAlpha = a;
}
export function clipTo(g: CanvasRenderingContext2D, poly: readonly P[], draw: () => void) {
  g.save();
  trace(g, poly);
  g.clip();
  draw();
  g.restore();
}

/* ── Cuts: they are added to the path under way; `ink` fills them all at once ── */

/** A cut that swells in its middle; `bend` is how far it bows, in units. Short ones are plain lozenges: ten times cheaper. */
export function cut(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, bend = 0) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const mx = (x1 + x2) / 2 + nx * bend;
  const my = (y1 + y2) / 2 + ny * bend;
  const h = w * 0.5;
  g.moveTo(x1, y1);
  if (l < 26) {
    g.lineTo(mx + nx * h, my + ny * h);
    g.lineTo(x2, y2);
    g.lineTo(mx - nx * h, my - ny * h);
    return;
  }
  g.quadraticCurveTo(mx + nx * (bend + w), my + ny * (bend + w), x2, y2);
  g.quadraticCurveTo(mx + nx * (bend - w), my + ny * (bend - w), x1, y1);
}
/** A cut that is wide where it starts and ends in a point. */
export function spike(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, bend = 0) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = -dy / l;
  const ny = dx / l;
  const h = w / 2;
  g.moveTo(x1 + nx * h, y1 + ny * h);
  if (bend > -0.4 && bend < 0.4 && l < 40) {
    g.lineTo(x2, y2);
  } else {
    const mx = (x1 + x2) / 2 + nx * bend;
    const my = (y1 + y2) / 2 + ny * bend;
    const m = h * 0.65;
    if (l < 26) {
      g.lineTo(mx + nx * m, my + ny * m);
      g.lineTo(x2, y2);
      g.lineTo(mx - nx * m, my - ny * m);
    } else {
      g.quadraticCurveTo(mx + nx * (m + bend), my + ny * (m + bend), x2, y2);
      g.quadraticCurveTo(mx + nx * (bend - m), my + ny * (bend - m), x1 - nx * h, y1 - ny * h);
      return;
    }
  }
  g.lineTo(x1 - nx * h, y1 - ny * h);
}
export function ink(g: CanvasRenderingContext2D, color: string, alpha = 1) {
  const a = g.globalAlpha;
  g.globalAlpha = a * alpha;
  g.fillStyle = color;
  g.fill();
  g.globalAlpha = a;
}

export interface Hatch {
  /** Direction of the lines, radians. */
  angle: number;
  gap: number;
  /** Width of a line where it is widest. */
  w: number;
  /** 0 to 1: how far the lines reach from their side into the form. */
  reach: number;
  /** How far they bow, as a part of their length: what makes a form round. */
  bend?: number;
  color: string;
  alpha?: number;
  /** "light": from the lit side; "shade": from the other one. */
  from?: "light" | "shade";
}

/** Parallel lines cut from one side of a form, each one its own length. They stay with the form when it moves. */
export function hatch(b: Burin, poly: readonly P[], h: Hatch) {
  const { g } = b;
  const dx = cos(h.angle);
  const dy = sin(h.angle);
  const gap = h.gap / (b.k < 0.6 ? 0.55 : 1);
  const o = poly[0]!;
  let lo = 1e9;
  let hi = -1e9;
  const N: number[] = [];
  const D: number[] = [];
  for (const p of poly) {
    const n = -(p[0] - o[0]) * dy + (p[1] - o[1]) * dx;
    N.push(n);
    D.push((p[0] - o[0]) * dx + (p[1] - o[1]) * dy);
    if (n < lo) lo = n;
    if (n > hi) hi = n;
  }
  const lit = dx * b.lx + dy * b.ly > 0;
  const atEnd = (h.from ?? "light") === "light" ? lit : !lit;
  g.beginPath();
  const m = poly.length;
  const coarse = b.fine < 0.55; // one line out of two, wider: the same grey for half the work
  for (let k = Math.ceil(lo / gap); k * gap <= hi; k++) {
    if (coarse && k & 1) continue;
    const n = k * gap + (rough(k * 3.1) - 0.5) * gap * 0.25;
    const hits: number[] = [];
    for (let i = 0; i < m; i++) {
      const j = i + 1 === m ? 0 : i + 1;
      const a = N[i]!;
      const c = N[j]!;
      if (a <= n !== c <= n) hits.push(D[i]! + ((n - a) / (c - a)) * (D[j]! - D[i]!));
    }
    hits.sort((p, q) => p - q);
    for (let i = 0; i + 1 < hits.length; i += 2) {
      const t0 = hits[i]!;
      const t1 = hits[i + 1]!;
      const len = (t1 - t0) * cl(h.reach * (0.74 + 0.5 * rough(k * 7.7 + i)), 0, 1);
      if (len < gap * 0.6) continue;
      const s = atEnd ? t1 : t0;
      const e = atEnd ? t1 - len : t0 + len;
      const X = (t: number) => o[0] + t * dx - n * dy;
      const Y = (t: number) => o[1] + t * dy + n * dx;
      spike(g, X(s), Y(s), X(e), Y(e), h.w * (coarse ? 1.7 : 1) * (0.75 + 0.5 * rough(k * 1.9)), (h.bend ?? 0) * len * (atEnd ? 1 : -1));
    }
  }
  ink(g, h.color, h.alpha ?? 1);
}

/** The ivory line on the lit side of a form: as wide as the light falls straight on it. `dark`: points that never take it. */
export function rim(b: Burin, poly: readonly P[], color: string, w: number, alpha = 1, from = 0.05, dark?: (i: number) => boolean) {
  const { g } = b;
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % n]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  const o = area > 0 ? 1 : -1;
  const ws: number[] = [];
  const nx: number[] = [];
  const ny: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = poly[(i - 1 + n) % n]!;
    const q = poly[(i + 1) % n]!;
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = hypot(dx, dy) || 1;
    const x = (o * dy) / l;
    const y = (-o * dx) / l;
    nx.push(x);
    ny.push(y);
    const f = x * b.lx + y * b.ly;
    ws.push(!dark?.(i) && f > from ? w * ((f - from) / (1 - from)) ** 0.65 : 0);
  }
  g.beginPath();
  let start = ws.findIndex((v, i) => v === 0 && ws[(i + 1) % n]! > 0);
  if (start < 0) start = 0;
  let run: number[] = [];
  const flush = () => {
    if (run.length > 1) {
      const a = run[0]!;
      g.moveTo(poly[a]![0], poly[a]![1]);
      for (const i of run) g.lineTo(poly[i]![0], poly[i]![1]);
      for (let r = run.length - 1; r >= 0; r--) {
        const i = run[r]!;
        g.lineTo(poly[i]![0] - nx[i]! * ws[i]!, poly[i]![1] - ny[i]! * ws[i]!);
      }
      g.closePath();
    }
    run = [];
  };
  for (let s = 0; s <= n; s++) {
    const i = (start + s) % n;
    run.push(i);
    if (ws[i] === 0) (flush(), run.push(i));
  }
  flush();
  ink(g, color, alpha);
}

export interface Look {
  fill: string;
  /** Cuts of light and of shade, over the fill. */
  light?: Partial<Hatch> & { color: string };
  shade?: Partial<Hatch> & { color: string };
  rim?: string;
  rimW?: number;
  rimA?: number;
  /** The faint line all around. */
  edge?: string;
  edgeA?: number;
}
/** A body: filled, cut by the light, cut by the shade, and outlined where the moon is. */
export function solid(b: Burin, poly: readonly P[], l: Look) {
  fillIn(b.g, poly, l.fill);
  if (l.shade) hatch(b, poly, { angle: 0.7, gap: 3, w: 1.6, reach: 0.4, from: "shade", ...l.shade });
  if (l.light) hatch(b, poly, { angle: 0.7, gap: 3, w: 1.1, reach: 0.4, from: "light", ...l.light });
  if (l.edge) line(b.g, poly, l.edge, max(0.5, 0.75 / b.k), l.edgeA ?? 0.5, true);
  if (l.rim) rim(b, poly, l.rim, l.rimW ?? 1.8, l.rimA ?? 1);
}

/* ── Limbs, necks, tails, snakes: a line with a thickness ── */

export interface Tube {
  c: P[];
  /** Direction of the line at each point. */
  dir: number[];
  r: number[];
  outline: P[];
  /** u along (0 to 1), v across (-1 left to 1 right). */
  at: (u: number, v: number) => P;
  /** Direction and radius at u. */
  turn: (u: number) => number;
  thick: (u: number) => number;
}
export function tube(ctrl: readonly (readonly [number, number, number])[], step = 7, caps = true): Tube {
  const c = curve(ctrl.map(([x, y]) => [x, y] as C), false, step);
  const rs = curve(ctrl.map(([, , r], i) => [i, r] as C), false, step).map((p) => max(0, p[1]));
  const n = c.length;
  const dir = c.map((_, i) => {
    const p = c[max(0, i - 1)]!;
    const q = c[min(n - 1, i + 1)]!;
    return atan2(q[1] - p[1], q[0] - p[0]);
  });
  const L: P[] = [];
  const R: P[] = [];
  for (let i = 0; i < n; i++) {
    const nx = -sin(dir[i]!) * rs[i]!;
    const ny = cos(dir[i]!) * rs[i]!;
    L.push([c[i]![0] - nx, c[i]![1] - ny]);
    R.push([c[i]![0] + nx, c[i]![1] + ny]);
  }
  const cap = (i: number, a: number): P[] => {
    const r = rs[i]!;
    if (!caps || r < 0.8) return [];
    return [0.13, 0.27, 0.42, 0.58, 0.73, 0.87].map((f) => {
      const t = a + f * PI;
      return [c[i]![0] + cos(t) * r, c[i]![1] + sin(t) * r] as P;
    });
  };
  const outline = [...L, ...cap(n - 1, dir[n - 1]! - PI / 2), ...R.reverse(), ...cap(0, dir[0]! + PI / 2)];
  const pick = (u: number) => {
    const f = cl(u) * (n - 1);
    const i = min(n - 2, floor(f));
    return [i, f - i] as const;
  };
  const turn = (u: number) => {
    const [i, f] = pick(u);
    let d = dir[i + 1]! - dir[i]!;
    if (d > PI) d -= TAU;
    if (d < -PI) d += TAU;
    return dir[i]! + d * f;
  };
  const thick = (u: number) => {
    const [i, f] = pick(u);
    return lerp(rs[i]!, rs[i + 1]!, f);
  };
  return {
    c,
    dir,
    r: rs,
    outline,
    turn,
    thick,
    at: (u, v) => {
      const [i, f] = pick(u);
      const p = pmix(c[i]!, c[i + 1]!, f);
      const a = turn(u);
      const r = thick(u) * v;
      return [p[0] - sin(a) * r, p[1] + cos(a) * r];
    },
  };
}

/** Rings around a tube, from its lit edge (or its shaded one): they say it is round. */
export function rings(b: Burin, t: Tube, o: { gap: number; w: number; reach: number; color: string; alpha?: number; from?: "light" | "shade"; bow?: number; u0?: number; u1?: number }) {
  const { g } = b;
  let length = 0;
  for (let i = 1; i < t.c.length; i++) length += hypot(t.c[i]![0] - t.c[i - 1]![0], t.c[i]![1] - t.c[i - 1]![1]);
  const n = max(2, Math.round((length / o.gap) * (b.k < 0.6 ? 0.6 : 1)));
  const u0 = o.u0 ?? 0;
  const u1 = o.u1 ?? 1;
  g.beginPath();
  const coarse = b.fine < 0.55;
  for (let i = 0; i <= n; i++) {
    if (coarse && i & 1) continue;
    const u = u0 + ((u1 - u0) * (i + 0.5 * rough(i))) / n;
    const a = t.turn(u);
    // v = 1 is to the right of the direction
    const f = -sin(a) * b.lx + cos(a) * b.ly;
    const side = (f > 0 ? 1 : -1) * (o.from === "shade" ? -1 : 1);
    const reach = o.reach * (0.7 + 0.6 * rough(i * 5.3)) * (o.from === "shade" ? 1 : 0.55 + 0.45 * abs(f));
    const p = t.at(u, side);
    const q = t.at(u, side * (1 - 2 * cl(reach)));
    const r = t.thick(u);
    if (r < 0.7) continue;
    spike(g, p[0], p[1], q[0], q[1], o.w * (coarse ? 1.7 : 1), side * (o.bow ?? 0.18) * r * reach);
  }
  ink(g, o.color, o.alpha ?? 1);
}

/* ── Fur ── */

/** The outline of a tube torn in tufts lying along it (`lay` 1 along, -1 against). */
export function shaggy(t: Tube, o: { left?: number; right?: number; step?: number; lay?: number; seed?: number; u0?: number; u1?: number }): P[] {
  const n = Math.round(1 / (o.step ?? 0.05));
  const lay = o.lay ?? 1;
  const side = (v: number, len: number) => {
    const out: P[] = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const root = t.at(u, v);
      out.push(root);
      const on = u >= (o.u0 ?? 0) && u <= (o.u1 ?? 1);
      if (!len || !on || i === n) continue;
      const a = t.turn(u);
      const l = len * (0.55 + 0.9 * rough(i * 2.7 + v * 13 + (o.seed ?? 0)));
      const nx = -sin(a) * v;
      const ny = cos(a) * v;
      const m = t.at(u + (lay > 0 ? 0.62 : 0.38) / n, v);
      out.push([m[0] + nx * l * 0.7 + cos(a) * l * lay, m[1] + ny * l * 0.7 + sin(a) * l * lay]);
    }
    return out;
  };
  return [...side(-1, o.left ?? 0), ...side(1, o.right ?? 0).reverse()];
}

/** Hairs lying on a tube: ivory where the light falls, ink where it does not. */
export function coat(b: Burin, t: Tube, o: { rows: number; cols: number; len: number; w: number; lay?: number; light: string; dark: string; la?: number; da?: number; seed?: number; part?: number }) {
  const { g } = b;
  const lay = o.lay ?? 1;
  const cols = o.cols;
  for (const pass of [0, 2, 1]) {
    g.beginPath();
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < o.rows; j++) {
        const s = i * 31.7 + j * 7.3 + (o.seed ?? 0);
        if (b.fine < 1 && rough(s + 9) > b.fine) continue;
        const u = (i + rough(s)) / cols;
        const v = -0.95 + (1.9 * (j + rough(s + 1))) / o.rows;
        const a = t.turn(u);
        const across = asin(v);
        const nx = -sin(a) * sin(across);
        const ny = cos(a) * sin(across);
        const f = nx * b.lx + ny * b.ly + 0.18 * cos(across);
        if (pass === 0 ? f > 0.02 : pass === 1 ? f < 0.1 + 0.35 * rough(s + 3) : f > 0.12 || rough(s + 8) < 0.45) continue;
        const p = t.at(u, v);
        const l = o.len * (0.6 + 0.8 * rough(s + 2));
        const d = a + v * (o.part ?? 0.55) * lay + (rough(s + 4) - 0.5) * 0.35;
        spike(g, p[0], p[1], p[0] + cos(d) * l * lay, p[1] + sin(d) * l * lay, (o.w / Math.sqrt(b.fine)) * (pass === 1 ? 0.5 + 0.8 * cl(f) : pass ? 0.55 : 1), l * 0.08 * (v > 0 ? 1 : -1));
      }
    ink(g, pass ? o.light : o.dark, pass === 2 ? 0.34 : pass ? (o.la ?? 0.8) : (o.da ?? 0.8));
  }
}
const asin = (v: number) => Math.asin(cl(v, -1, 1));

/** A small engraved star of four points. */
export function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const w = r * 0.18;
  g.moveTo(x, y - r);
  for (const [a, c] of [[w, -w], [r, 0], [w, w], [0, r], [-w, w], [-r, 0], [-w, -w], [0, -r]] as const) g.lineTo(x + a, y + c);
}
