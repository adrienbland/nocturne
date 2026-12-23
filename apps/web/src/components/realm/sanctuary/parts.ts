import { arch, clamp, disc, fill, hatch, hole, lerp, masonry, poly, rect, rng, shade, stroke, T, within, type G, type Rand } from "./pen";
import type { Way } from "./world";

/** Stones, wood and iron: the pieces the rooms are furnished with. All are still drawings. */

const TAU = Math.PI * 2;

/* ── Architecture ── */

/** The back wall of a room: courses of stone, darker towards the ceiling and the corners. */
export function backWall(g: G, x: number, y: number, w: number, h: number, seed: number, o: { row?: number; fill?: string; dado?: number } = {}) {
  masonry(g, x, y, w, h, { seed, row: o.row ?? 21, fill: o.fill ?? T.wall });
  shade(g, x, y, w, 80, "top", { gap: 2.4, w: 1.6, fade: 1.1, alpha: 0.75 });
  shade(g, x, y, 46, h, "left", { gap: 2.4, w: 1.5, fade: 1.16, alpha: 0.6 });
  shade(g, x + w - 46, y, 46, h, "right", { gap: 2.4, w: 1.5, fade: 1.16, alpha: 0.6 });
  shade(g, x, y + h - 22, w, 22, "bottom", { gap: 2.2, w: 1.3, fade: 1.3, alpha: 0.7 });
  if (o.dado) {
    const yy = y + h - o.dado;
    g.fillStyle = T.stone;
    g.fillRect(x, yy, w, 5);
    stroke(g, [x, yy, x + w, yy], T.stoneLit, 1);
    stroke(g, [x, yy + 5, x + w, yy + 5], T.joint, 1.2);
  }
}

/** A floor of slabs seen by its edge, and its shadow on the wall. */
export function skirting(g: G, x: number, y: number, w: number) {
  g.fillStyle = T.stone;
  g.fillRect(x, y - 7, w, 7);
  stroke(g, [x, y - 7, x + w, y - 7], T.stoneLit, 0.9);
  hatch(g, rect(x, y - 7, w, 7), [x, y - 7, w, 7], { a: 1.1, gap: 5, w: 0.6 });
}

/** A clustered column, with its base and its leafy capital. */
export function column(g: G, x: number, top: number, bottom: number, w = 22, o: { seed?: number } = {}) {
  const r = rng((o.seed ?? 1) + Math.round(x));
  const body = rect(x - w / 2, top + 16, w, bottom - top - 30);
  fill(g, body, T.stone);
  // Shafts: light on the left of each, shade on its right.
  const n = 3;
  for (let i = 0; i < n; i++) {
    const sx = x - w / 2 + (w / n) * i;
    const sw = w / n;
    shade(g, sx + sw * 0.45, top + 16, sw * 0.55, bottom - top - 30, "right", { gap: 1.5, w: 1, fade: 1.25 });
    stroke(g, [sx + 1.6, top + 18, sx + 1.6, bottom - 14], T.stoneLit, 1, 0.5, r);
  }
  stroke(g, [x - w / 2, top + 16, x - w / 2, bottom - 14], T.joint, 1);
  stroke(g, [x + w / 2, top + 16, x + w / 2, bottom - 14], T.joint, 1.3);
  // Base.
  for (const [dy, ww, hh] of [
    [0, w + 14, 6],
    [6, w + 9, 4],
    [10, w + 4, 5],
  ] as const) {
    fill(g, rect(x - ww / 2, bottom - dy - hh, ww, hh), T.stone, T.joint, 1);
    stroke(g, [x - ww / 2 + 1, bottom - dy - hh + 1, x + ww / 2 - 2, bottom - dy - hh + 1], T.stoneLit, 0.9);
  }
  capital(g, x, top + 16, w);
}
function capital(g: G, x: number, y: number, w: number) {
  const cap = poly([x - w / 2, y + 2, x - w / 2 - 8, y - 12, x + w / 2 + 8, y - 12, x + w / 2, y + 2]);
  fill(g, cap, T.stone, T.joint, 1);
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 0.9;
  for (let i = -2; i <= 2; i++) {
    const lx = x + (i * w) / 4.4;
    g.beginPath();
    g.moveTo(lx, y + 1);
    g.quadraticCurveTo(lx + i * 1.2, y - 7, lx + i * 2.6 - 2, y - 9);
    g.quadraticCurveTo(lx + i * 2.6 + 3, y - 11, lx + i * 2.6 + 2.5, y - 6);
    g.stroke();
  }
  fill(g, rect(x - w / 2 - 10, y - 17, w + 20, 5), T.stone, T.joint, 1);
  stroke(g, [x - w / 2 - 9, y - 16, x + w / 2 + 8, y - 16], T.stoneLit, 1);
}

/** Ribbed vaults along a ceiling: dark webs, light ribs, a boss at each point. */
export function vault(g: G, x0: number, x1: number, top: number, spring: number, bays: number) {
  const bw = (x1 - x0) / bays;
  for (let i = 0; i < bays; i++) {
    const a = x0 + bw * i;
    const m = a + bw / 2;
    const h = spring - top;
    const web = new Path2D();
    web.moveTo(a, spring);
    web.bezierCurveTo(a + bw * 0.02, spring - h * 0.62, a + bw * 0.26, top + h * 0.12, m, top + 4);
    web.bezierCurveTo(a + bw * 0.74, top + h * 0.12, a + bw * 0.98, spring - h * 0.62, a + bw, spring);
    web.lineTo(a + bw, top - 2);
    web.lineTo(a, top - 2);
    web.closePath();
    fill(g, web, T.wallDeep);
    hatch(g, web, [a, top, bw, h], { a: 0.62, gap: 3.4, w: 1, c: T.joint });
    hatch(g, web, [a, top, bw, h], { a: -0.62 + Math.PI, gap: 6.5, w: 0.7, c: T.joint });
    // Ribs, one before the other.
    for (const [k, w, c] of [
      [0, 6.5, T.stone],
      [0, 1, T.stoneLit],
    ] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      const o = c === T.stoneLit ? -2.6 : k;
      g.beginPath();
      g.moveTo(a, spring + o);
      g.bezierCurveTo(a + bw * 0.02, spring - h * 0.62 + o, a + bw * 0.26, top + h * 0.12 + o, m, top + 4 + o);
      g.bezierCurveTo(a + bw * 0.74, top + h * 0.12 + o, a + bw * 0.98, spring - h * 0.62 + o, a + bw, spring + o);
      g.stroke();
    }
    g.strokeStyle = T.joint;
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(a, spring + 3.6);
    g.bezierCurveTo(a + bw * 0.02 + 3, spring - h * 0.62 + 5, a + bw * 0.26 + 2, top + h * 0.12 + 5, m, top + 9);
    g.bezierCurveTo(a + bw * 0.74 - 2, top + h * 0.12 + 5, a + bw * 0.98 - 3, spring - h * 0.62 + 5, a + bw, spring + 3.6);
    g.stroke();
    // The far ribs, crossing.
    g.strokeStyle = T.stone;
    g.lineWidth = 2.4;
    for (const s of [0.2, 0.8]) {
      g.beginPath();
      g.moveTo(m, top + 7);
      g.quadraticCurveTo(lerp(a, a + bw, s), top + h * 0.2, lerp(a, a + bw, s < 0.5 ? 0.1 : 0.9), spring - h * 0.3);
      g.stroke();
    }
    fill(g, disc(m, top + 6, 6, 5), T.stone, T.stoneLit, 1);
    fill(g, disc(m, top + 6, 2.4, 2), T.joint);
  }
}

/** Beams and boards of a wooden ceiling. */
export function beams(g: G, x: number, y: number, w: number, step: number, seed: number) {
  const r = rng(seed);
  plank(g, x, y, w, 13, seed);
  for (let bx = x + step / 2; bx < x + w; bx += step) {
    fill(g, rect(bx - 7, y + 12, 14, 12), T.woodDark, T.joint, 1);
    stroke(g, [bx - 6, y + 13, bx - 6, y + 23], T.woodLit, 0.8);
    g.strokeStyle = T.joint;
    g.lineWidth = 0.7;
    for (let k = 0; k < 3; k++) (g.beginPath(), g.arc(bx + (r() - 0.5) * 2, y + 18, 1.4 + k * 1.6, 0, TAU), g.stroke());
  }
}

/** A board lying flat, with its grain. */
export function plank(g: G, x: number, y: number, w: number, h: number, seed = 1, color: string = T.wood) {
  const r = rng(seed + Math.round(x * 3 + y));
  fill(g, rect(x, y, w, h), color, T.joint, 1);
  stroke(g, [x + 1, y + 1, x + w - 1, y + 1], T.woodLit, 0.9);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = T.joint;
  g.globalAlpha *= 0.7;
  for (let i = 0; i < Math.max(2, h / 3.2); i++) {
    const yy = y + 2.5 + r() * (h - 4);
    g.lineWidth = 0.5 + r() * 0.4;
    g.beginPath();
    let xx = x + r() * w * 0.4;
    g.moveTo(xx, yy);
    const end = xx + w * (0.25 + r() * 0.6);
    while (xx < end) ((xx += 14 + r() * 20), g.lineTo(xx, yy + (r() - 0.5) * 1.4));
    g.stroke();
  }
  g.restore();
}
/** A post, its grain upright. */
export function post(g: G, x: number, y: number, w: number, h: number, seed = 1, color: string = T.wood) {
  const r = rng(seed + Math.round(x + y * 7));
  fill(g, rect(x, y, w, h), color, T.joint, 1);
  stroke(g, [x + 1.2, y + 1, x + 1.2, y + h - 1], T.woodLit, 0.9);
  shade(g, x + w * 0.55, y, w * 0.45, h, "right", { gap: 1.7, w: 0.9, fade: 1.2, alpha: 0.8 });
  for (let i = 0; i < w / 5; i++) {
    const xx = x + 2 + r() * (w - 4);
    const yy = y + r() * h * 0.5;
    stroke(g, [xx, yy, xx, yy + h * (0.2 + r() * 0.3)], T.joint, 0.5, 0.6, r);
  }
}

/** A tall gothic window: a deep frame, two lancets and a rose. What is behind the glass is the real sky. */
export function gothicWindow(g: G, cx: number, base: number, w: number, h: number, o: { lights?: number; tint?: string; seed?: number; plain?: boolean } = {}) {
  const { lights = 2, tint } = o;
  const frame = arch(cx - w / 2 - 10, base, w + 20, h + 14);
  fill(g, frame, T.stone, T.joint, 1.4);
  // The splay: lit on the right side, where the moonlight falls, hatched on the other.
  within(g, frame, () => {
    shade(g, cx - w / 2 - 10, base - h - 14, 10, h + 14, "left", { gap: 1.7, w: 1.1, fade: 1.1 });
    g.strokeStyle = T.stoneLit;
    g.lineWidth = 1.2;
    g.stroke(arch(cx - w / 2 - 6, base, w + 12, h + 9));
    g.strokeStyle = T.joint;
    g.lineWidth = 0.8;
    g.stroke(arch(cx - w / 2 - 3, base, w + 6, h + 5));
  });
  const glass = arch(cx - w / 2, base, w, h);
  hole(g, glass);
  within(g, glass, () => {
    if (tint) ((g.fillStyle = tint), g.fill(glass));
    // Leads.
    g.strokeStyle = "rgba(14,14,16,.8)";
    g.lineWidth = 0.75;
    g.beginPath();
    for (let d = -h - w; d < h + w; d += 9) {
      g.moveTo(cx - w / 2 + d, base);
      g.lineTo(cx - w / 2 + d + h, base - h);
      g.moveTo(cx - w / 2 + d + h, base);
      g.lineTo(cx - w / 2 + d, base - h);
    }
    g.stroke();
    // Tracery.
    const spring = base - h + w * 0.9;
    const lw = w / lights;
    const bar = (p: Path2D, width = 4) => {
      g.lineJoin = "round";
      g.strokeStyle = T.joint;
      g.lineWidth = width + 1.8;
      g.stroke(p);
      g.strokeStyle = T.stone;
      g.lineWidth = width;
      g.stroke(p);
      g.strokeStyle = T.stoneLit;
      g.lineWidth = 0.8;
      g.save();
      g.translate(-width * 0.28, 0);
      g.stroke(p);
      g.restore();
    };
    if (!o.plain) {
      for (let i = 0; i < lights; i++) bar(arch(cx - w / 2 + i * lw, base + 6, lw, base - spring + lw * 0.72 + 6), 3.4);
      if (lights > 1) {
        const ry = spring - w * 0.2;
        const rr = w * 0.19;
        g.fillStyle = "rgba(140,26,44,.55)";
        g.fill(disc(cx, ry, rr));
        const rose = new Path2D();
        rose.arc(cx, ry, rr, 0, TAU);
        bar(rose, 3);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + Math.PI / 4;
          const c = new Path2D();
          c.arc(cx + Math.cos(a) * rr * 0.48, ry + Math.sin(a) * rr * 0.48, rr * 0.4, 0, TAU);
          g.strokeStyle = T.stone;
          g.lineWidth = 1.5;
          g.stroke(c);
        }
      }
    }
    for (let y = base - h * 0.28; y > spring + 6; y -= h * 0.28) stroke(g, [cx - w / 2, y, cx + w / 2, y], T.joint, 2.2);
  });
  g.strokeStyle = T.joint;
  g.lineWidth = 1.6;
  g.stroke(glass);
  // The sill.
  fill(g, rect(cx - w / 2 - 15, base - 1, w + 30, 8), T.stone, T.joint, 1);
  stroke(g, [cx - w / 2 - 14, base, cx + w / 2 + 14, base], T.stoneLit, 1.2);
  shade(g, cx - w / 2 - 13, base + 7, w + 26, 14, "top", { gap: 2, w: 1.1, fade: 1.3, alpha: 0.8 });
}

/** A round window with petals, its glass in blood and ivory. */
export function rose(g: G, cx: number, cy: number, R: number, petals = 12) {
  fill(g, disc(cx, cy, R + 12), T.stone, T.joint, 1.4);
  hatch(g, disc(cx, cy, R + 12), [cx - R - 12, cy - R - 12, 2 * R + 24, 2 * R + 24], { a: 0.8, gap: 3, w: 0.8 });
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1.2;
  g.stroke(disc(cx, cy, R + 8));
  hole(g, disc(cx, cy, R));
  const ring = (n: number, r0: number, r1: number, colors: string[]) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const b = ((i + 1) / n) * TAU;
      const m = (a + b) / 2;
      const p = new Path2D();
      p.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      p.lineTo(cx + Math.cos(a) * r1 * 0.86, cy + Math.sin(a) * r1 * 0.86);
      p.quadraticCurveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(m) * r1, cy + Math.sin(m) * r1);
      p.quadraticCurveTo(cx + Math.cos(b) * r1, cy + Math.sin(b) * r1, cx + Math.cos(b) * r1 * 0.86, cy + Math.sin(b) * r1 * 0.86);
      p.lineTo(cx + Math.cos(b) * r0, cy + Math.sin(b) * r0);
      p.closePath();
      g.fillStyle = colors[i % colors.length]!;
      g.fill(p);
      g.strokeStyle = T.joint;
      g.lineWidth = 3.4;
      g.stroke(p);
      g.strokeStyle = T.stone;
      g.lineWidth = 1.8;
      g.stroke(p);
    }
  };
  ring(petals, R * 0.46, R, ["rgba(150,24,44,.62)", "rgba(40,40,58,.35)"]);
  ring(petals / 2, R * 0.14, R * 0.44, ["rgba(222,205,170,.3)", "rgba(150,24,44,.7)"]);
  fill(g, disc(cx, cy, R * 0.14), T.stone, T.joint, 1.2);
  fill(g, disc(cx, cy, R * 0.07), T.cloth);
  g.strokeStyle = T.joint;
  g.lineWidth = 2;
  g.stroke(disc(cx, cy, R));
}

/** A blind arcade: small arches carved in the wall. */
export function arcade(g: G, x: number, y: number, w: number, h: number, n: number) {
  const s = w / n;
  for (let i = 0; i < n; i++) {
    const a = arch(x + s * i + 3, y, s - 6, h, 0.8);
    fill(g, a, T.wallDeep);
    hatch(g, a, [x + s * i, y - h, s, h], { a: 0.8, gap: 3.2, w: 0.8 });
    g.strokeStyle = T.stone;
    g.lineWidth = 3;
    g.stroke(a);
    g.strokeStyle = T.stoneLit;
    g.lineWidth = 0.8;
    g.stroke(arch(x + s * i + 2, y, s - 4, h + 1.5, 0.8));
  }
}

/** Stairs seen from the side against the wall: steps, the wall under them, a rail with its posts. */
export function stair(g: G, w: Way, o: { rail?: boolean; solid?: number; seed?: number } = {}) {
  const dx = w.x1 - w.x0;
  const dy = w.y1 - w.y0;
  const n = Math.round(Math.abs(dy) / 15);
  const s = Math.sign(dx);
  const pts: number[] = [w.x0, w.y0];
  for (let i = 0; i < n; i++) {
    const x = w.x0 + (dx * i) / n;
    const y = w.y0 + (dy * (i + 1)) / n;
    pts.push(x, y, x + dx / n, y);
  }
  const drop = o.solid ?? 30;
  const side = poly([...pts, w.x1, w.y1 + drop, w.x0 + s * (drop * Math.abs(dx / dy)), w.y0]);
  fill(g, side, T.stone, T.joint, 1.2);
  hatch(g, side, [Math.min(w.x0, w.x1), w.y1, Math.abs(dx), -dy], { a: 0.35 * s + Math.PI / 2, gap: 4, w: 0.8, r: rng(o.seed ?? 5) });
  // The arch that carries it.
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(w.x0 + s * (drop * Math.abs(dx / dy)), w.y0);
  g.lineTo(w.x1, w.y1 + drop);
  g.stroke();
  for (let i = 0; i < n; i++) {
    const x = w.x0 + (dx * i) / n;
    const y = w.y0 + (dy * (i + 1)) / n;
    stroke(g, [x - s * 2, y, x + dx / n, y], T.bone, 1.5);
    stroke(g, [x, y, x, y - dy / n], T.joint, 1);
  }
  if (o.rail === false) return;
  // Balusters every other step, and the rail: behind the people.
  for (let i = 1; i < n; i += 2) {
    const x = w.x0 + (dx * (i + 0.5)) / n;
    const y = w.y0 + (dy * (i + 1)) / n;
    stroke(g, [x, y, x, y - 34], T.iron, 2.6);
    stroke(g, [x - 0.8, y, x - 0.8, y - 34], T.ironLit, 0.7);
    fill(g, disc(x, y - 18, 2.6, 3.4), T.iron, T.ironLit, 0.6);
  }
  const off = -36;
  stroke(g, [w.x0 + s * 6, w.y0 + off - 6, w.x1 - s * 4, w.y1 + off - 8], T.joint, 5);
  stroke(g, [w.x0 + s * 6, w.y0 + off - 6, w.x1 - s * 4, w.y1 + off - 8], T.wood, 3.6);
  stroke(g, [w.x0 + s * 6, w.y0 + off - 7.4, w.x1 - s * 4, w.y1 + off - 9.4], T.woodLit, 0.9);
}
export function newel(g: G, x: number, y: number, h = 52) {
  post(g, x - 5, y - h, 10, h, 3);
  fill(g, disc(x, y - h - 6, 6.5), T.brass, T.joint, 1);
  g.strokeStyle = T.brassLit;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(x, y - h - 6, 4.4, 3.4, 5);
  g.stroke();
}
export function ladder(g: G, x: number, low: number, high: number, o: { iron?: boolean; over?: number } = {}) {
  const top = high - (o.over ?? 26);
  const c = o.iron ? T.iron : T.wood;
  const lit = o.iron ? T.ironLit : T.woodLit;
  for (let y = low - 11; y > top + 6; y -= 13) {
    stroke(g, [x - 11, y, x + 11, y], T.joint, 4);
    stroke(g, [x - 11, y, x + 11, y], c, 2.6);
    stroke(g, [x - 10, y - 1, x + 9, y - 1], lit, 0.8);
  }
  for (const s of [-1, 1]) {
    stroke(g, [x + s * 12, low, x + s * 12, top], T.joint, 5.2);
    stroke(g, [x + s * 12, low, x + s * 12, top], c, 3.8);
    stroke(g, [x + s * 12 - 1.3, low, x + s * 12 - 1.3, top], lit, 0.8);
  }
}

/* ── Furniture ── */

export function table(g: G, x: number, y: number, w: number, h: number, seed = 1) {
  for (const lx of [x + 7, x + w - 15]) {
    post(g, lx, y - h + 6, 8, h - 6, seed);
    fill(g, rect(lx - 3, y - 5, 14, 5), T.wood, T.joint, 1);
  }
  stroke(g, [x + 14, y - h * 0.3, x + w - 14, y - h * 0.3], T.joint, 5);
  stroke(g, [x + 14, y - h * 0.3, x + w - 14, y - h * 0.3], T.wood, 3.4);
  shade(g, x + 6, y - h + 6, w - 12, 9, "top", { gap: 1.8, w: 1.3 });
  plank(g, x, y - h, w, 7, seed);
}
export function chair(g: G, x: number, y: number, dir: 1 | -1, tall = 62) {
  g.save();
  g.translate(x, y);
  g.scale(dir, 1);
  post(g, -11, -tall, 5, tall, 4);
  fill(g, arch(-13, -tall + 14, 9, 18, 0.7), T.wood, T.joint, 1);
  post(g, 9, -26, 4, 26, 5);
  plank(g, -11, -28, 26, 5, 6);
  stroke(g, [-8, -10, 11, -10], T.woodDark, 2.4);
  fill(g, rect(-9, -33, 22, 5), T.cloth, T.clothDark, 1);
  g.restore();
}
export function barrel(g: G, x: number, y: number, w = 30, h = 38) {
  const p = new Path2D();
  p.moveTo(x - w * 0.4, y);
  p.quadraticCurveTo(x - w * 0.6, y - h / 2, x - w * 0.4, y - h);
  p.lineTo(x + w * 0.4, y - h);
  p.quadraticCurveTo(x + w * 0.6, y - h / 2, x + w * 0.4, y);
  p.closePath();
  fill(g, p, T.wood, T.joint, 1.2);
  within(g, p, () => {
    for (let i = -2; i <= 2; i++) {
      g.strokeStyle = T.joint;
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x + i * w * 0.18, y);
      g.quadraticCurveTo(x + i * w * 0.26, y - h / 2, x + i * w * 0.18, y - h);
      g.stroke();
    }
    shade(g, x, y - h, w * 0.6, h, "right", { gap: 1.8, w: 1.1, fade: 1.14 });
    stroke(g, [x - w * 0.42, y - h * 0.9, x - w * 0.52, y - h / 2, x - w * 0.42, y - 3], T.woodLit, 1);
    for (const f of [0.14, 0.32, 0.68, 0.86]) {
      stroke(g, [x - w * 0.6, y - h * f, x + w * 0.6, y - h * f], T.joint, 4);
      stroke(g, [x - w * 0.6, y - h * f, x + w * 0.6, y - h * f], T.iron, 2.8);
      stroke(g, [x - w * 0.5, y - h * f - 1, x + w * 0.1, y - h * f - 1], T.ironLit, 0.7);
    }
  });
}
export function crate(g: G, x: number, y: number, w: number, h: number, seed = 1) {
  const n = Math.max(2, Math.round(h / 11));
  for (let i = 0; i < n; i++) plank(g, x, y - h + (h / n) * i, w, h / n, seed + i);
  post(g, x, y - h, 6, h, seed);
  post(g, x + w - 6, y - h, 6, h, seed + 1);
  stroke(g, [x + 6, y - 2, x + w - 6, y - h + 2], T.joint, 5);
  stroke(g, [x + 6, y - 2, x + w - 6, y - h + 2], T.wood, 3.6);
}
export function sack(g: G, x: number, y: number, s = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const p = new Path2D("M-5 -27 C-20 -20 -21 -2 -13 0 L12 0 C21 -2 20 -20 5 -27 L9 -33 L-8 -33 Z");
  fill(g, p, "#6d6458", T.joint, 1.2);
  hatch(g, p, [-22, -34, 44, 34], { a: 1.9, gap: 3.4, w: 0.7 });
  stroke(g, [-6, -27, 6, -27], T.bone, 2);
  g.restore();
}

/** Books side by side in a case. `books` are tones and heights; what is missing is left empty. */
export interface Spine {
  w: number;
  h: number;
  c: string;
  lit?: string;
  lean?: number;
  band?: string;
}
export function books(g: G, x: number, y: number, list: Spine[], r: Rand) {
  let xx = x;
  for (const b of list) {
    g.save();
    g.translate(xx, y);
    if (b.lean) (g.translate(b.w / 2, 0), g.rotate(b.lean), g.translate(-b.w / 2, 0));
    fill(g, rect(0, -b.h, b.w, b.h), b.c, T.joint, 0.9);
    stroke(g, [1, -b.h + 1, 1, -1], b.lit ?? "rgba(242,237,227,.4)", 0.8);
    if (b.w > 4.5) {
      g.fillStyle = b.band ?? "rgba(226,205,159,.75)";
      g.fillRect(1.6, -b.h * 0.8, b.w - 3, 1.2);
      g.fillRect(1.6, -b.h * 0.26, b.w - 3, 1.2);
      if (r() > 0.5) g.fillRect(b.w / 2 - 0.7, -b.h * 0.62, 1.4, b.h * 0.24);
    }
    g.restore();
    xx += b.w + (b.lean ? 4 : 0);
  }
  return xx;
}
const SPINES = ["#5b2029", "#3b3a42", "#6b5a49", "#2f3b36", "#46424a", "#7a2434", "#4c3a2d", "#59565e"];
export const spine = (r: Rand, max: number): Spine => ({ w: 4 + r() * 5, h: max * (0.68 + r() * 0.3), c: SPINES[Math.floor(r() * SPINES.length)]! });

/** A case of dark oak: its uprights end in small spires. */
export function bookcase(g: G, x: number, y: number, w: number, h: number, rows: number, o: { crown?: boolean } = {}) {
  fill(g, rect(x, y - h, w, h), "#211c19", T.joint, 1.4);
  hatch(g, rect(x, y - h, w, h), [x, y - h, w, h], { a: 0.7, gap: 3.4, w: 0.9, c: "#131110" });
  const rh = h / rows;
  for (let i = 0; i <= rows; i++) plank(g, x - 2, y - rh * i - (i === rows ? 4 : 0), w + 4, 4.5, i);
  for (const px of [x - 4, x + w - 3]) {
    post(g, px, y - h - 6, 7, h + 6, 2);
    fill(g, poly([px - 1, y - h - 6, px + 3.5, y - h - 22, px + 8, y - h - 6]), T.wood, T.joint, 1);
    stroke(g, [px + 0.4, y - h - 7, px + 3.5, y - h - 20], T.woodLit, 0.8);
  }
  if (o.crown !== false) {
    const a = arch(x + 4, y - h - 4, w - 8, 22, 0.3);
    fill(g, a, T.wood, T.joint, 1);
    arcadeLine(g, x + 5, y - h - 5, w - 10);
  }
}
function arcadeLine(g: G, x: number, y: number, w: number) {
  const n = Math.round(w / 12);
  g.strokeStyle = T.woodLit;
  g.lineWidth = 0.8;
  for (let i = 0; i < n; i++) g.stroke(arch(x + (w / n) * i + 2, y, w / n - 4, 9, 0.7));
}

export function candleStick(g: G, x: number, y: number, h = 12, w = 4) {
  // y is where it stands; the flame is at y - h - 4.
  const p = rect(x - w / 2, y - h, w, h);
  fill(g, p, T.bone, T.joint, 0.8);
  stroke(g, [x - w / 2 + 0.8, y - h, x - w / 2 + 0.8, y - 1], "#fff8ea", 0.8);
  g.fillStyle = T.bone;
  g.fill(disc(x + w / 2, y - h * 0.62, 1.1, 2.6));
  g.fill(disc(x - w / 2, y - h * 0.8, 0.9, 2));
  g.fill(disc(x, y - 0.6, w * 0.95, 1.4));
  stroke(g, [x, y - h, x + 0.4, y - h - 2.6], T.joint, 0.9);
}
/** Where the flames of a candelabra are. */
export const candelabraTips = (x: number, y: number, h: number, arms: number): [number, number][] =>
  Array.from({ length: arms }, (_, i) => {
    const k = i - (arms - 1) / 2;
    return [x + k * 13, y - h - 17 + Math.abs(k) * 5];
  });
export function candelabra(g: G, x: number, y: number, h: number, arms = 3) {
  const top = y - h;
  fill(g, poly([x - 13, y, x - 8, y - 5, x + 8, y - 5, x + 13, y]), T.iron, T.ironLit, 0.8);
  stroke(g, [x, y - 4, x, top], T.joint, 5);
  stroke(g, [x, y - 4, x, top], T.iron, 3.6);
  stroke(g, [x - 1.1, y - 4, x - 1.1, top], T.ironLit, 0.8);
  for (const f of [0.35, 0.7]) fill(g, disc(x, y - h * f, 4, 3), T.iron, T.ironLit, 0.8);
  for (const [tx, ty] of candelabraTips(x, y, h, arms)) {
    const by = ty + 16;
    if (tx !== x) {
      const p = new Path2D();
      p.moveTo(x, top + 12);
      p.bezierCurveTo(x + (tx - x) * 0.6, top + 20, tx, top + 16, tx, by);
      g.strokeStyle = T.joint;
      g.lineWidth = 4;
      g.stroke(p);
      g.strokeStyle = T.iron;
      g.lineWidth = 2.6;
      g.stroke(p);
      g.strokeStyle = T.ironLit;
      g.lineWidth = 0.6;
      g.stroke(p);
    }
    fill(g, poly([tx - 5, by - 2, tx + 5, by - 2, tx + 3, by + 2, tx - 3, by + 2]), T.iron, T.ironLit, 0.7);
    candleStick(g, tx, by - 2, 11, 4);
  }
}
export function sconce(g: G, x: number, y: number) {
  // The flame stands at y - 14.
  fill(g, disc(x, y + 9, 4, 5), T.iron, T.ironLit, 0.8);
  const p = new Path2D();
  p.moveTo(x, y + 9);
  p.quadraticCurveTo(x + 2, y + 3, x, y);
  g.strokeStyle = T.iron;
  g.lineWidth = 3;
  g.stroke(p);
  fill(g, poly([x - 6, y - 1, x + 6, y - 1, x + 3, y + 3, x - 3, y + 3]), T.iron, T.ironLit, 0.8);
  candleStick(g, x, y - 1, 10, 4.4);
}
/** An iron crown of candles hung from the ceiling. Tips at y - 14 on both rims. */
export const chandelierTips = (x: number, y: number, w: number): [number, number][] =>
  [-1, -0.62, -0.2, 0.2, 0.62, 1].map((k) => [x + (k * w) / 2, y - 17 + Math.sqrt(1 - Math.min(1, k * k)) * 6]);
export function chandelier(g: G, x: number, top: number, y: number, w: number) {
  chain(g, x, top, x, y - w * 0.42);
  g.strokeStyle = T.iron;
  g.lineWidth = 1.8;
  for (const k of [-1, -0.4, 0.4, 1]) (g.beginPath(), g.moveTo(x, y - w * 0.42), g.lineTo(x + (k * w) / 2, y), g.stroke());
  g.strokeStyle = T.ironLit;
  g.lineWidth = 0.5;
  for (const k of [-1, -0.4, 0.4, 1]) (g.beginPath(), g.moveTo(x - 0.8, y - w * 0.42), g.lineTo(x + (k * w) / 2 - 0.8, y), g.stroke());
  g.lineWidth = 6;
  g.strokeStyle = T.joint;
  g.stroke(disc(x, y, w / 2, 7));
  g.lineWidth = 4.2;
  g.strokeStyle = T.iron;
  g.stroke(disc(x, y, w / 2, 7));
  g.lineWidth = 0.9;
  g.strokeStyle = T.ironLit;
  g.stroke(disc(x, y - 1.4, w / 2, 7));
  for (const [tx, ty] of chandelierTips(x, y, w)) {
    fill(g, poly([tx - 4, ty + 13, tx + 4, ty + 13, tx + 2.4, ty + 17, tx - 2.4, ty + 17]), T.iron, T.ironLit, 0.6);
    candleStick(g, tx, ty + 13, 9, 3.6);
  }
  for (const k of [-0.7, 0, 0.7]) {
    const px = x + (k * w) / 2;
    const py = y + 7 * Math.sqrt(1 - k * k);
    fill(g, poly([px - 2.4, py, px + 2.4, py, px, py + 11]), T.iron, T.ironLit, 0.6);
  }
}
export function chain(g: G, x0: number, y0: number, x1: number, y1: number, sag = 0) {
  const long = Math.hypot(x1 - x0, y1 - y0) + sag * 1.4;
  const n = Math.max(2, Math.round(long / 6));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const x = lerp(x0, x1, f);
    const y = lerp(y0, y1, f) + Math.sin(f * Math.PI) * sag;
    const ang = Math.atan2(y1 - y0 + Math.cos(f * Math.PI) * sag * Math.PI, x1 - x0);
    g.save();
    g.translate(x, y);
    g.rotate(ang);
    g.strokeStyle = T.joint;
    g.lineWidth = 2.6;
    const l = i % 2 ? disc(0, 0, 3.6, 0.8) : disc(0, 0, 3.8, 2.2);
    g.stroke(l);
    g.strokeStyle = T.ironLit;
    g.lineWidth = 1.1;
    g.stroke(l);
    g.restore();
  }
}

/** A hanging of cloth, split at its foot, with an emblem. */
export function banner(g: G, x: number, y: number, w: number, h: number, emblem: "moon" | "sword" | "key" | "eye" | "none" = "moon") {
  stroke(g, [x - w / 2 - 6, y, x + w / 2 + 6, y], T.joint, 5);
  stroke(g, [x - w / 2 - 6, y, x + w / 2 + 6, y], T.brass, 3);
  for (const s of [-1, 1]) fill(g, disc(x + s * (w / 2 + 7), y, 3), T.brass, T.joint, 0.8);
  const p = new Path2D();
  p.moveTo(x - w / 2, y);
  p.lineTo(x + w / 2, y);
  p.lineTo(x + w / 2 - 1, y + h);
  p.lineTo(x, y + h - w * 0.36);
  p.lineTo(x - w / 2 + 1, y + h);
  p.closePath();
  fill(g, p, T.cloth, T.joint, 1.2);
  within(g, p, () => {
    for (const [k, a] of [
      [0.16, 1],
      [0.4, 0.8],
      [0.66, 1],
      [0.88, 0.9],
    ] as const) {
      const fx = x - w / 2 + w * k;
      g.globalAlpha = a;
      shade(g, fx, y, w * 0.14, h, "left", { gap: 1.7, w: 1.2, fade: 1.3, c: T.clothDark });
      stroke(g, [fx - 1.4, y, fx - 1.4, y + h], T.clothLit, 0.8);
    }
    g.globalAlpha = 1;
    g.strokeStyle = T.brass;
    g.lineWidth = 1.4;
    g.stroke(poly([x - w / 2 + 4, y - 3, x + w / 2 - 4, y - 3, x + w / 2 - 5, y + h - 8, x, y + h - w * 0.36 - 7, x - w / 2 + 5, y + h - 8]));
  });
  sign(g, x, y + h * 0.4, w * 0.3, emblem, T.brassLit);
}
export function sign(g: G, x: number, y: number, r: number, what: string, c: string) {
  g.save();
  g.translate(x, y);
  g.fillStyle = c;
  g.strokeStyle = c;
  g.lineCap = "round";
  if (what === "moon") {
    const p = new Path2D();
    p.arc(0, 0, r, 0.7, TAU - 0.7);
    p.arc(r * 0.46, 0, r * 0.74, TAU - 1.15, 1.15, true);
    p.closePath();
    g.fill(p);
  } else if (what === "sword") {
    g.lineWidth = r * 0.2;
    stroke(g, [0, -r, 0, r * 1.3], c, r * 0.24);
    stroke(g, [-r * 0.6, -r * 0.4, r * 0.6, -r * 0.4], c, r * 0.2);
    g.fill(disc(0, -r * 1.12, r * 0.18));
  } else if (what === "key") {
    g.lineWidth = r * 0.24;
    g.stroke(disc(0, -r * 0.6, r * 0.42));
    stroke(g, [0, -r * 0.2, 0, r * 1.1, r * 0.46, r * 1.1], c, r * 0.24);
    stroke(g, [0, r * 0.6, r * 0.4, r * 0.6], c, r * 0.2);
  } else if (what === "eye") {
    g.lineWidth = r * 0.16;
    g.beginPath();
    g.moveTo(-r, 0);
    g.quadraticCurveTo(0, -r * 1.05, r, 0);
    g.quadraticCurveTo(0, r * 1.05, -r, 0);
    g.stroke();
    g.fill(disc(0, 0, r * 0.32));
  }
  g.restore();
}

export function cobweb(g: G, x: number, y: number, sx: 1 | -1, size: number, c = "rgba(242,237,227,.32)") {
  g.save();
  g.translate(x, y);
  g.scale(sx, 1);
  const n = 5;
  g.strokeStyle = c;
  g.lineWidth = 0.6;
  const ang = (i: number) => (i / (n - 1)) * (Math.PI / 2);
  for (let i = 0; i < n; i++) (g.beginPath(), g.moveTo(0, 0), g.lineTo(Math.cos(ang(i)) * size, Math.sin(ang(i)) * size), g.stroke());
  for (const f of [0.3, 0.5, 0.7, 0.9]) {
    g.beginPath();
    g.moveTo(size * f, 0);
    for (let i = 1; i < n; i++) {
      const m = (ang(i) + ang(i - 1)) / 2;
      g.quadraticCurveTo(Math.cos(m) * size * f * 0.84, Math.sin(m) * size * f * 0.84, Math.cos(ang(i)) * size * f, Math.sin(ang(i)) * size * f);
    }
    g.stroke();
  }
  g.restore();
}

export function skull(g: G, x: number, y: number, s = 1, dir: 1 | -1 = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s * dir, s);
  const p = new Path2D("M-7 -4 C-9 -14 -3 -18 2 -17 C8 -16 10 -11 8.5 -6 C8 -4 9 -3 8 -1.500 L4 -1 L4 1.500 L-3 1.500 C-4 0 -4 -2 -7 -4 Z");
  fill(g, p, T.bone, T.joint, 1);
  hatch(g, p, [-9, -18, 9, 20], { a: 1.2, gap: 2.2, w: 0.6, c: T.boneDark });
  g.fillStyle = T.night;
  g.fill(disc(4.6, -7, 2.3, 2.7));
  g.fill(disc(-0.6, -7, 2.1, 2.5));
  g.fill(poly([2, -3.6, 3.2, -5, 3.6, -3.2]));
  g.strokeStyle = T.joint;
  g.lineWidth = 0.7;
  for (const k of [-1.4, 0.4, 2.2]) (g.beginPath(), g.moveTo(k, -1), g.lineTo(k, 1.4), g.stroke());
  g.restore();
}
export function bone(g: G, x: number, y: number, l: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  stroke(g, [0, 0, l, 0], T.joint, 4);
  stroke(g, [0, 0, l, 0], T.bone, 2.6);
  for (const e of [0, l]) for (const d of [-1.6, 1.6]) fill(g, disc(e, d, 2), T.bone, T.joint, 0.6);
  stroke(g, [0, 0, l, 0], T.bone, 2.2);
  g.restore();
}

/** A sand-glass in its wooden frame; `left` is what remains above, 0 to 1. */
export function hourglass(g: G, x: number, y: number, h: number, left: number, sand: string = T.crimson) {
  const w = h * 0.56;
  const bulb = new Path2D();
  const m = y - h / 2;
  bulb.moveTo(x - w * 0.36, y - h + 6);
  bulb.bezierCurveTo(x - w * 0.42, y - h * 0.68, x - 2, m - h * 0.08, x - 1.4, m);
  bulb.bezierCurveTo(x - 2, m + h * 0.08, x - w * 0.42, y - h * 0.32, x - w * 0.36, y - 6);
  bulb.lineTo(x + w * 0.36, y - 6);
  bulb.bezierCurveTo(x + w * 0.42, y - h * 0.32, x + 2, m + h * 0.08, x + 1.4, m);
  bulb.bezierCurveTo(x + 2, m - h * 0.08, x + w * 0.42, y - h * 0.68, x + w * 0.36, y - h + 6);
  bulb.closePath();
  fill(g, bulb, "rgba(200,206,226,.13)");
  within(g, bulb, () => {
    const up = (h / 2 - 8) * clamp(left);
    g.fillStyle = sand;
    g.fillRect(x - w, m - up, w * 2, up);
    const down = (h / 2 - 8) * clamp(1 - left) * 0.86;
    g.beginPath();
    g.moveTo(x - w * 0.5, y - 6);
    g.lineTo(x - w * 0.5, y - 6 - down * 0.62);
    g.quadraticCurveTo(x, y - 6 - down * 1.3, x + w * 0.5, y - 6 - down * 0.62);
    g.lineTo(x + w * 0.5, y - 6);
    g.fill();
    hatch(g, rect(x, y - h, w, h), [x, y - h, w, h], { a: 1.2, gap: 3, w: 0.6, c: "rgba(0,0,0,.6)" });
  });
  g.strokeStyle = T.bone;
  g.lineWidth = 1.3;
  g.stroke(bulb);
  stroke(g, [x - w * 0.27, y - h + 10, x - w * 0.25, y - h * 0.68], "#ffffff", 1.2);
  for (const yy of [y - h, y - 6]) plank(g, x - w / 2 - 3, yy, w + 6, 6, 3);
  for (const s of [-1, 1]) {
    stroke(g, [x + s * w * 0.5, y - 6, x + s * w * 0.5, y - h + 6], T.joint, 4);
    stroke(g, [x + s * w * 0.5, y - 6, x + s * w * 0.5, y - h + 6], T.wood, 2.8);
    stroke(g, [x + s * w * 0.5 - 0.8, y - 6, x + s * w * 0.5 - 0.8, y - h + 6], T.woodLit, 0.6);
  }
}

/** Boards across a place that is not open yet, props and a cloth: what a site looks like at night. */
export function scaffold(g: G, x0: number, x1: number, top: number, floor: number, seed: number) {
  const r = rng(seed);
  const w = x1 - x0;
  const lifts = Math.max(1, Math.floor((floor - top - 40) / 84));
  const n = Math.max(2, Math.round(w / 118));
  const X = (i: number) => x0 + 24 + ((w - 48) * i) / n;
  for (let i = 0; i <= n; i++) {
    stroke(g, [X(i), floor, X(i) + (r() - 0.5) * 3, floor - lifts * 84 - 26], T.joint, 7);
    stroke(g, [X(i), floor, X(i) + (r() - 0.5) * 3, floor - lifts * 84 - 26], T.wood, 5);
    stroke(g, [X(i) - 1.6, floor, X(i) - 1.6, floor - lifts * 84 - 26], T.woodLit, 0.8);
  }
  for (let l = 1; l <= lifts; l++) {
    const y = floor - l * 84;
    for (let i = 0; i < n; i++) {
      const up = (i + l) % 2;
      stroke(g, [X(i), y + (up ? 84 : 0), X(i + 1), y + (up ? 0 : 84)], T.joint, 5);
      stroke(g, [X(i), y + (up ? 84 : 0), X(i + 1), y + (up ? 0 : 84)], T.woodDark, 3.4);
    }
    plank(g, X(0) - 14 + r() * 6, y - 4, X(n) - X(0) + 24, 7, seed + l);
    for (let i = 0; i <= n; i++) {
      g.strokeStyle = T.bone;
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) (g.beginPath(), g.moveTo(X(i) - 5, y - 5 + k * 3), g.lineTo(X(i) + 5, y - 2 + k * 3), g.stroke());
    }
  }
  // A cloth thrown over what is not finished.
  const cx = lerp(x0, x1, 0.36);
  const cy = floor - 84;
  const c = new Path2D();
  c.moveTo(cx - 52, cy - 2);
  c.bezierCurveTo(cx - 54, cy + 22, cx - 40, cy + 34, cx - 46, cy + 52);
  c.quadraticCurveTo(cx - 30, cy + 44, cx - 22, cy + 56);
  c.quadraticCurveTo(cx - 6, cy + 42, cx + 8, cy + 54);
  c.quadraticCurveTo(cx + 24, cy + 38, cx + 40, cy + 48);
  c.quadraticCurveTo(cx + 34, cy + 20, cx + 46, cy - 2);
  c.closePath();
  fill(g, c, "#8f8a80", T.joint, 1.2);
  hatch(g, c, [cx - 60, cy - 4, 120, 64], { a: 1.45, gap: 6, w: 0.9, fade: 1.02 });
  // A pail, a rope and its pulley.
  const px = X(n) - 30;
  const py = floor - lifts * 84 - 20;
  stroke(g, [X(n - 1) + 10, py, X(n) + 12, py], T.wood, 5);
  fill(g, disc(px, py + 7, 5), T.iron, T.ironLit, 1);
  stroke(g, [px + 4, py + 7, px + 4, floor - 62], T.bone, 1);
  stroke(g, [px - 4, py + 7, px - 3, floor - 34], T.bone, 1);
  fill(g, poly([px - 4, floor - 62, px + 12, floor - 62, px + 9, floor - 46, px - 1, floor - 46]), T.iron, T.ironLit, 1);
}
/** A wooden sign on a post or hung: a room says what it waits for. */
export function board(g: G, x: number, y: number, w = 44, h = 26) {
  chain(g, x - w * 0.36, y - 22, x - w * 0.36, y);
  chain(g, x + w * 0.36, y - 22, x + w * 0.36, y);
  plank(g, x - w / 2, y, w, h, 8);
  for (const s of [-1, 1]) fill(g, disc(x + (s * w) / 2 - s * 5, y + 5, 1.6), T.ironLit);
  // A lock.
  fill(g, rect(x - 6, y + 11, 12, 9), T.brass, T.joint, 1);
  g.strokeStyle = T.brass;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y + 11, 4, Math.PI, 0);
  g.stroke();
  fill(g, disc(x, y + 14.5, 1.3), T.night);
}
