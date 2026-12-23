import { blob, burin, cl, curve, cut, fillIn, ink, lerp, line, oval, place, put, ramp, rim, rough, spike, TAU, type P } from "./ink";

/**
 * A thorny vine along the edge, and the snake wound round it. The vine is cut in outline where the
 * page has not been read, and alive above the snake; its leaves open as the snake goes by.
 */
export interface VineShape {
  h: number;
  /** Width of the strip, and where the stem runs. */
  w: number;
  /** Windows in the page: a long page has more leaves, and roses. */
  pages: number;
  k: number;
}
export interface SnakePose {
  /** Head, in pixels from the top. */
  y: number;
  /** Length of stem it holds, in pixels. */
  long: number;
  /** Where the head points: 0 down, 1 towards the page, 2 up. */
  turn: number;
  /** Tongue, 0 to 1. */
  tongue: number;
  /** Eye shut. */
  blink?: boolean;
}
const { sin, cos, PI, max, min, floor } = Math;
const TOP = 10;
export const stemX = (v: VineShape, y: number) => v.w - 14.5 * v.k + (1.7 * sin(y / 47) + 0.9 * sin(y / 19 + 1)) * v.k;
/** The stretch of the window the head travels. */
export const reach = (v: VineShape) => ({ from: TOP + 40 * v.k, to: v.h - 16 * v.k });

interface Bud {
  y: number;
  side: 1 | -1;
  kind: "leaf" | "rose" | "tendril";
  size: number;
  turn: number;
}
/** What grows on it, always the same for a page of this length. */
export function buds(v: VineShape): Bud[] {
  const n = Math.round(cl(8 + v.pages * 3.2, 8, max(6, v.h / 24)));
  const out: Bud[] = [];
  const gap = (v.h - 60) / n;
  const roses = v.pages > 2.5 ? Math.min(5, floor(v.pages / 2.5)) : 0;
  for (let i = 0; i < n; i++) {
    const y = 34 + gap * (i + 0.5) + (rough(i * 3.1) - 0.5) * gap * 0.5;
    const rose = roses > 0 && i % Math.max(2, floor(n / roses)) === 1;
    out.push({ y, side: i % 2 ? 1 : -1, kind: rose ? "rose" : i % 5 === 3 ? "tendril" : "leaf", size: 0.85 + 0.4 * rough(i * 7.7), turn: (rough(i * 5.3) - 0.5) * 0.6 });
  }
  return out;
}

const thick = (v: VineShape, y: number) => (3.1 + min(1.2, v.pages * 0.12) - 1.2 * (y / v.h)) * v.k;

/** The stem: solid, or only its outline. */
export function drawStem(g: CanvasRenderingContext2D, v: VineShape, live: boolean) {
  const { k } = v;
  const left: P[] = [];
  const right: P[] = [];
  for (let y = -4; y <= v.h + 4; y += 4) {
    const r = thick(v, y) / 2;
    left.push([stemX(v, y) - r, y]);
    right.push([stemX(v, y) + r, y]);
  }
  g.lineCap = g.lineJoin = "round";
  const thorns: [number, 1 | -1][] = [];
  for (let y = 22, i = 0; y < v.h - 8; y += 23 + 12 * rough(i * 2.3), i++) thorns.push([y, i % 2 ? 1 : -1]);
  const thorn = (y: number, s: number) => {
    const x = stemX(v, y) + s * thick(v, y) * 0.35;
    spike(g, x, y, x + s * 5.2 * k, y - 3.4 * k, 3.2 * k, s * 0.8 * k);
  };
  if (!live) {
    g.setLineDash([5 * k, 3.4 * k]);
    line(g, left, "#6B6760", 0.9 * k, 0.95);
    g.setLineDash([]);
    line(g, right, "#6B6760", 0.9 * k, 0.95);
    g.beginPath();
    for (const [y, s] of thorns) thorn(y, s);
    g.strokeStyle = "#6B6760";
    g.lineWidth = 0.7 * k;
    g.globalAlpha = 0.8;
    g.stroke();
    g.globalAlpha = 1;
    return;
  }
  g.beginPath();
  for (const [y, s] of thorns) thorn(y, s);
  ink(g, "#CFC9BE");
  const body = [...left, ...right.slice().reverse()];
  fillIn(g, body, "#54545C");
  // turned like a rope: short cuts across, darker on the right
  g.beginPath();
  for (let y = 4; y < v.h; y += 6.5 * k) {
    const r = thick(v, y) / 2;
    cut(g, stemX(v, y) - r * 0.5, y + 1.6 * k, stemX(v, y) + r, y - 1.8 * k, 1.2 * k);
  }
  ink(g, "#17171A");
  line(g, right, "#0B0B0D", 0.9 * k, 0.9);
  line(g, left, "#E6DFD1", 0.9 * k, 0.95);
}

/** A leaf, a rose or a tendril: `grown` 0 (an outline waiting) to 1. */
export function drawBud(g: CanvasRenderingContext2D, v: VineShape, d: Bud, grown: number) {
  const x = stemX(v, d.y) + d.side * thick(v, d.y) * 0.4;
  // little room towards the window's edge
  const room = (d.side < 0 ? 1 : 0.72) * d.size * v.k;
  const live = grown > 0;
  const s = room * (live ? lerp(0.55, 1, grown) : 0.8);
  const at = place(x, d.y, d.side < 0 ? PI + 0.5 + d.turn : -0.5 + d.turn, s, d.side < 0 ? -s : s);
  g.lineCap = g.lineJoin = "round";
  if (d.kind === "tendril") {
    const pts: P[] = [];
    for (let i = 0; i <= 22; i++) {
      const f = i / 22;
      const a = f * f * 9;
      pts.push(at(3 + 8 * f - 2.6 * f * f * (1 - cos(a)), 2.8 * f * sin(a)));
    }
    return line(g, pts, live ? "#B5B0A8" : "#54545C", (live ? 1 : 0.7) * v.k);
  }
  if (d.kind === "rose") {
    const c = at(8, 0);
    const p0 = at(0, 0);
    g.beginPath();
    cut(g, p0[0], p0[1], c[0], c[1], 1.6 * v.k);
    ink(g, live ? "#6B6760" : "#54545C");
    const r = 5.4 * room * (live ? lerp(0.45, 1, grown) : 0.75);
    const petals = blob(
      Array.from({ length: 10 }, (_, i) => [c[0] + cos((i / 10) * TAU) * r * (i % 2 ? 0.86 : 1.08), c[1] + sin((i / 10) * TAU) * r * (i % 2 ? 0.86 : 1.08)] as const),
      3,
    );
    if (!live) return line(g, petals, "#6B6760", 0.8 * v.k, 0.9, true);
    fillIn(g, petals, "#B01E32");
    for (const [q, col, w, from] of [
      [0.78, "#4A0F18", 1.1, 0.6],
      [0.5, "#4A0F18", 1, 2.4],
      [0.24, "#4A0F18", 1, 4.2],
    ] as const) {
      const arc: P[] = [];
      for (let i = 0; i <= 12; i++) arc.push([c[0] + cos(from + (i / 12) * 4.3) * r * q, c[1] + sin(from + (i / 12) * 4.3) * r * q]);
      line(g, arc, col, w * v.k);
    }
    rim(burin(g, -2.4, v.k), petals, "#F59AA6", 1.2 * v.k, 1, 0.2);
    return;
  }
  const leaf = curve(put(at, [[1.5, 0, 1], [4.5, -3.4], [6.2, -3, 1], [8, -4], [9.4, -2.6, 1], [11, -2.4], [14.5, 0.6, 1], [10.6, 2.6], [8.6, 2.2, 1], [6.4, 3.4], [4.6, 2.2, 1], [3, 2]]), true, 3);
  if (!live) return line(g, leaf, "#6B6760", 0.7 * v.k, 0.85, true);
  fillIn(g, leaf, "#2C2C31");
  const a = at(0, 0);
  const z = at(12.5, 0.5);
  rim(burin(g, -2.4, v.k), leaf, "#F2EDE3", 1.2 * v.k, 1, -0.1);
  g.beginPath();
  cut(g, a[0], a[1], z[0], z[1], 1.1 * v.k);
  for (const [q, y] of [[4, -2.2], [7, -2.4], [6, 2], [9, 1.7]] as const) {
    const m = at(q, 0.1);
    const e = at(q + 1.8, y);
    cut(g, m[0], m[1], e[0], e[1], 0.7 * v.k);
  }
  ink(g, "#B5B0A8");
}

const SKIN = "#B01E32";
const DARK = "#4A0F18";
const BELLY = "#F59AA6";

/** The body, wound: first what passes behind the stem, then (`front`) what passes before it. */
export function drawSnake(g: CanvasRenderingContext2D, v: VineShape, s: SnakePose, stem: () => void) {
  const { k } = v;
  const N = 3;
  const n = 84;
  const phase = (s.y / (52 * k)) * TAU;
  const neck = 9 * k;
  // a point of the body: u from the neck (0) to the tail (1)
  const body = Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    const y = s.y - neck - u * s.long;
    const a = phase - (neck / (52 * k)) * TAU - u * N * TAU;
    // tight coils lie one on the other
    const wide = lerp(8.6, 6.4, ramp(s.long, 40 * k, 130 * k)) * k * (1 - 0.45 * ramp(u, 0.82, 1));
    const r = 3.5 * k * (0.72 + 0.28 * ramp(u, 0, 0.14)) * (1 - 0.86 * ramp(u, 0.55, 1));
    return { x: stemX(v, y) - 0.6 * k + cos(a) * wide, y: y - sin(a) * 2.6 * k, z: sin(a), r, u };
  });
  g.lineCap = g.lineJoin = "round";
  const stretch = (front: boolean) => {
    let i = 0;
    while (i <= n) {
      if (body[i]!.z >= 0 !== front) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && body[j + 1]!.z >= 0 === front) j++;
      const a = max(0, i - 1);
      const z = min(n, j + 1);
      if (z > a) coil(a, z, front);
      i = j + 1;
    }
  };
  const coil = (a: number, z: number, front: boolean) => {
    const up: P[] = [];
    const down: P[] = [];
    // the lit side is the upper one, decided once for the whole coil
    const mid = floor((a + z) / 2);
    const f = body[min(n, mid + 1)]!.x > body[max(0, mid - 1)]!.x ? -1 : 1;
    for (let i = a; i <= z; i++) {
      const p = body[max(0, i - 1)]!;
      const q = body[min(n, i + 1)]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const nx = -(q.y - p.y) / l;
      const ny = (q.x - p.x) / l;
      const c = body[i]!;
      up.push([c.x + nx * c.r * f, c.y + ny * c.r * f]);
      down.push([c.x - nx * c.r * f, c.y - ny * c.r * f]);
    }
    const skin = [...up, ...down.slice().reverse()];
    line(g, up, "#0B0B0D", 1.7 * k, 0.95);
    line(g, down, "#0B0B0D", 1.7 * k, 0.95);
    fillIn(g, skin, front ? SKIN : "#6B1220");
    // rings of a darker skin, across
    g.beginPath();
    for (let i = a; i <= z; i++) {
      if (i % 5 > 1) continue;
      const o = i - a;
      if (i % 5 === 0 && o + 1 < up.length) {
        g.moveTo(...(up[o] as [number, number]));
        g.lineTo(...(up[o + 1] as [number, number]));
        g.lineTo(...(pmid(up[o + 1]!, down[o + 1]!, 0.72) as [number, number]));
        g.lineTo(...(pmid(up[o]!, down[o]!, 0.72) as [number, number]));
        g.closePath();
      }
    }
    ink(g, front ? DARK : "#2A0E12");
    if (front) {
      line(g, up.slice(1, -1), BELLY, 0.95 * k, 0.95);
      line(g, down.slice(1, -1), DARK, 0.9 * k, 0.9);
    }
  };
  stretch(false);
  stem();
  stretch(true);

  // the neck leaves the stem, the head looks where it goes
  const b0 = body[0]!;
  const b1 = body[2]!;
  const t = s.turn;
  const ang = PI / 2 + 0.1 + (t <= 1 ? t * (PI / 2) * 0.82 : (PI / 2) * 0.82 + (t - 1) * (PI / 2) * 1.02);
  const out = sin(min(t, 1) * (PI / 2));
  const hx = min(v.w - 7 * k, stemX(v, s.y) - lerp(1, 7, out) * k);
  const hy = s.y - lerp(1, 5, out) * k;
  const dl = Math.hypot(b0.x - b1.x, b0.y - b1.y) || 1;
  const pts: P[] = [];
  const p1: P = [b0.x + ((b0.x - b1.x) / dl) * 6 * k, b0.y + ((b0.y - b1.y) / dl) * 6 * k];
  const p2: P = [hx - cos(ang) * 6 * k, hy - sin(ang) * 6 * k];
  for (let i = 0; i <= 12; i++) {
    const f = i / 12;
    const e = 1 - f;
    pts.push([e ** 3 * b0.x + 3 * e * e * f * p1[0] + 3 * e * f * f * p2[0] + f ** 3 * hx, e ** 3 * b0.y + 3 * e * e * f * p1[1] + 3 * e * f * f * p2[1] + f ** 3 * hy]);
  }
  const nw = b0.r * 2;
  g.lineCap = "butt";
  line(g, pts.slice(3), "#0B0B0D", nw + 1.8 * k);
  g.lineCap = "round";
  line(g, pts, SKIN, nw);
  line(
    g,
    pts.map(([x, y]) => [x - 0.9 * k, y - 0.7 * k] as P),
    BELLY,
    0.9 * k,
    0.9,
  );

  // the head: a blade, seen from above
  const at = place(hx, hy, ang, k * 1.12);
  if (s.tongue > 0.02) {
    const l = 8.4 + 6.4 * s.tongue;
    const m = at(8, 0);
    const e = at(l, 0);
    g.beginPath();
    cut(g, m[0], m[1], e[0], e[1], 1.3 * k);
    for (const q of [-1, 1]) {
      const f = at(l + 2.6 * s.tongue, q * 2 * s.tongue);
      spike(g, e[0], e[1], f[0], f[1], 1.2 * k);
    }
    ink(g, "#F0707F");
  }
  const skull = curve(put(at, [[-3.4, -2.6], [0.5, -4.7], [4.4, -3.4], [8.8, -1.4], [8.8, 1.4], [4.4, 3.4], [0.5, 4.7], [-3.4, 2.6]]), true, 3);
  line(g, skull, "#0B0B0D", 1.8 * k, 1, true);
  fillIn(g, skull, SKIN);
  fillIn(g, curve(put(at, [[-3, -1.2], [1.4, -1.9], [5.6, 0, 1], [1.4, 1.9], [-3, 1.2]]), true, 3), DARK);
  rim(burin(g, -2.4, k), skull, BELLY, 1.3 * k, 1, 0);
  for (const q of [-1, 1]) {
    const e = at(3.4, q * 2.9);
    if (s.blink) continue;
    fillIn(g, oval(e[0], e[1], 1.35 * k, 1.35 * k, 0, 10), "#F7F3EC");
    fillIn(g, oval(e[0], e[1], 0.6 * k, 1.1 * k, ang, 8), "#0B0B0D");
  }
}
const pmid = (a: P, b: P, f: number): P => [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];

/** The length of stem the snake holds: a tight ball at the top of the page, all its length at the end. */
export const hold = (v: VineShape, f: number) => lerp(22, 158, ramp(f, 0, 0.12) * 0.55 + 0.45 * f) * v.k;
/** How far a leaf has opened when the snake is at `y`. */
export const opened = (d: { y: number }, y: number) => cl((y - d.y) / 46) ** 0.6;
