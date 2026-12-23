import { clamp, disc, fill, lerp, stroke, type G } from "./pen";
import type { Sky } from "./season";
import { newWalker, send, stepWalker, type Map2, type Walker } from "./walk";
import { FLOORS, WAYS } from "./world";

/** The cat of the house, the one who died here, the bats of the roof, a rat below. */
const HOUSE: Map2 = { floors: FLOORS, ways: WAYS };
const TAU = Math.PI * 2;

/* ── The cat ── */
export type CatAct = "sit" | "sleep" | "wash" | "walk" | "loaf";
export interface Cat {
  w: Walker;
  act: CatAct;
  left: number;
  /** Seconds since it was last stroked, and how many times in a row. */
  purr: number;
  pets: number;
}
/** Warm places, soft places, high places. */
const PLACES: [string, number, CatAct][] = [
  ["ground", 118, "loaf"],
  ["ground", 780, "sit"],
  ["first", 640, "sleep"],
  ["first", 1006, "sit"],
  ["gallery", 1150, "loaf"],
  ["first", 1500, "sleep"],
  ["ground", 1600, "wash"],
  ["ground", 2240, "sit"],
  ["ground", 2440, "wash"],
  ["second", 940, "sit"],
  ["second", 1240, "wash"],
  ["deep", 1090, "sit"],
];
export function newCat(k = Math.random()): Cat {
  const p = PLACES[Math.floor(k * PLACES.length)]!;
  return { w: newWalker({ floor: p[0], x: p[1] }, FLOORS.find((f) => f.id === p[0])!.y, 62, 30), act: p[2], left: 8, purr: 99, pets: 0 };
}
export function stepCat(c: Cat, dt: number) {
  c.purr += dt;
  if (c.purr > 6) c.pets = 0;
  const told = stepWalker(c.w, HOUSE, null, dt);
  if (c.w.plan || c.w.way) return;
  if (told === "arrive") c.left = 14 + Math.random() * 40;
  c.left -= dt;
  if (c.left > 0 || c.purr < 8) return;
  // From where it is, the next place is rarely the farthest.
  const list = PLACES.filter(([f, x]) => f !== c.w.floor || Math.abs(x - c.w.x) > 60).sort((a, b) => dist(c, a) - dist(c, b));
  const p = list[Math.floor(Math.pow(Math.random(), 1.8) * list.length)]!;
  c.act = p[2];
  c.left = 5;
  send(c.w, HOUSE, { floor: p[0], x: p[1] }, Math.random() < 0.12);
}
const dist = (c: Cat, [f, x]: [string, number, CatAct]) => Math.abs(x - c.w.x) + Math.abs(FLOORS.find((v) => v.id === f)!.y - c.w.y) * 2;

const BLACK = "#17171b";
const EDGE = "#b9b3a7";
export function drawCat(g: G, c: Cat, t: number, k = 1) {
  const { w } = c;
  const walking = !!w.plan || !!w.way || Math.abs(w.vx) > 3;
  g.save();
  g.translate(w.x, w.y);
  const way = w.way ? WAYS.find((v) => v.id === w.way)! : null;
  const d = Math.abs(w.dir) < 0.2 ? 0.2 : w.dir;
  g.scale(d * k, k);
  if (way?.kind === "ladder") g.rotate(w.vx >= 0 ? -1.3 : 1.2);
  else if (way) g.rotate(-Math.atan2(Math.abs(way.y1 - way.y0), Math.abs(way.x1 - way.x0)) * Math.sign(w.vx || 1) * 0.72);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.fillStyle = "rgba(0,0,0,.4)";
  g.beginPath();
  g.ellipse(0, 0.4, 14, 1.8, 0, 0, TAU);
  g.fill();
  const tail = (x: number, y: number, up: number) => {
    const s = Math.sin(t * 1.3) * 0.6 + Math.sin(t * 3.1) * 0.25;
    const p = new Path2D();
    p.moveTo(x, y);
    p.bezierCurveTo(x - 9, y - 2 - up * 0.3, x - 8 + s * 4, y - up * 0.8, x - 13 + s * 6, y - up);
    g.strokeStyle = EDGE;
    g.lineWidth = 3.7;
    g.stroke(p);
    g.strokeStyle = BLACK;
    g.lineWidth = 2.5;
    g.stroke(p);
  };
  const head = (x: number, y: number, tilt = 0, shut = false) => {
    g.save();
    g.translate(x, y);
    g.rotate(tilt);
    const ear = Math.sin(t * 0.9) > 0.96 ? 0.7 : 0;
    fill(g, new Path2D(`M-5 0 C-5.500 -4 -4.500 -5 -4.200 ${-9.4 + ear} L-1.400 -6 C0 -6.400 1.400 -6.200 2.400 -5.800 L5.400 -9 L5.800 -3 C6.600 -1.500 7.600 0.200 6.800 1.500 C5 4.400 -4 4.400 -5 0 Z`), BLACK, EDGE, 1);
    g.fillStyle = "#ee8a3a";
    g.strokeStyle = "#ee8a3a";
    g.lineWidth = 0.9;
    if (shut || Math.sin(t * 0.7) > 0.985) {
      for (const ex of [1, 4.4]) (g.beginPath(), g.moveTo(ex - 1.2, -1.6), g.quadraticCurveTo(ex, -0.8, ex + 1.2, -1.6), g.stroke());
    } else for (const ex of [1, 4.4]) (g.fill(disc(ex, -1.8, 1.25, 1.5)), (g.fillStyle = BLACK), g.fillRect(ex - 0.25, -3, 0.5, 2.4), (g.fillStyle = "#ee8a3a"));
    g.restore();
  };
  if (walking) {
    const p = w.phase;
    const run = clamp((Math.abs(w.vx) - 66) / 40);
    const leg = (x: number, ph: number, back: boolean) => {
      const s = Math.sin(ph);
      const fx = x + s * lerp(5, 8, run);
      const fy = -Math.max(0, Math.cos(ph)) * 3;
      const q = new Path2D();
      q.moveTo(x, -9);
      q.quadraticCurveTo(x + (back ? -2.5 : 1.5), -5, fx, fy - 0.6);
      g.strokeStyle = EDGE;
      g.lineWidth = 3.6;
      if (!back) g.stroke(q);
      g.strokeStyle = back ? "#0f0f12" : BLACK;
      g.lineWidth = 2.6;
      g.stroke(q);
    };
    leg(-7, p + 2.2, true);
    leg(8, p + 0.6, true);
    tail(-11, -13, 15);
    const y = Math.sin(p * 2) * 0.6;
    fill(g, new Path2D(`M-12 ${-11 + y} C-12 -17 -4 ${-16 - y} 3 -15.500 C8 -16 12 -14 12 -10.500 C11 -6 4 -7 -2 -6.500 C-8 -6 -12 -7 -12 ${-11 + y} Z`), BLACK, EDGE, 1.1);
    leg(-8, p + 5.3, false);
    leg(9, p + 3.7, false);
    head(14, -16 + Math.sin(p * 2 + 1) * 0.5, 0.05);
  } else if (c.act === "sleep" || c.act === "loaf") {
    const b = Math.sin(t * 1.5) * 0.5;
    const loaf = c.act === "loaf";
    fill(g, new Path2D(`M-14 -1 C-16 ${-11 - b} -4 ${-15 - b} 4 ${-12 - b} C12 -10 14 -4 12 -0.500 Z`), BLACK, EDGE, 1.1);
    if (loaf) head(11, -11, 0, Math.sin(t * 0.23) > 0.1 || c.purr < 6);
    else {
      const q = new Path2D("M-13 -1.500 C-6 2 6 1.500 13 -1");
      g.strokeStyle = EDGE;
      g.lineWidth = 3.8;
      g.stroke(q);
      g.strokeStyle = BLACK;
      g.lineWidth = 2.7;
      g.stroke(q);
      head(9, -4.6, 0.35, true);
    }
  } else {
    tail(-6, -2, 6 + Math.sin(t * 0.5) * 4);
    const wash = c.act === "wash" && c.purr > 6;
    fill(g, new Path2D("M-8 0 C-11 -8 -4 -16 2 -19 C7 -18 8 -10 7 -4 L8.500 0 Z"), BLACK, EDGE, 1.1);
    stroke(g, [4.6, -10, 5.4, -0.6], EDGE, 0.8);
    if (wash) {
      const f = Math.sin(t * 6.5);
      head(5, -21 + f * 0.8, 0.45 + f * 0.1, true);
      const q = new Path2D(`M3 -12 Q11 -13 ${10 + f} ${-19 + f * 1.6}`);
      g.strokeStyle = EDGE;
      g.lineWidth = 3.6;
      g.stroke(q);
      g.strokeStyle = BLACK;
      g.lineWidth = 2.6;
      g.stroke(q);
    } else head(3.4, -22, Math.sin(t * 0.31) * 0.14 + (c.purr < 6 ? -0.2 : 0), c.purr < 6);
  }
  g.restore();
  if (c.purr < 2.4) {
    // It purrs: three small waves.
    g.strokeStyle = "#f7b27c";
    g.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const f = (c.purr * 0.8 + i / 3) % 1;
      g.globalAlpha = (1 - f) * 0.9;
      g.beginPath();
      g.arc(w.x + w.face * 6, w.y - 26, 5 + f * 13, -2.2, -0.9);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

/* ── The ghost ── */
/** It crosses the citadel at night, through the walls, always by the same way, and minds nobody. */
export function ghostAt(t: number, sky: Sky): { x: number; y: number; dir: 1 | -1; a: number } | null {
  if (sky.day > 0.2) return null;
  const LAPS: [number, number, number][] = [
    [620, 1780, -400],
    [1760, 610, 250],
    [40, 1180, -70],
    [1180, 60, -410],
    [600, 1700, 262],
  ];
  const T = 74;
  const n = Math.floor(t / T) % LAPS.length;
  const f = (t % T) / T;
  const [a, b, y] = LAPS[n]!;
  const go = clamp(f / 0.8);
  if (f > 0.8) return null;
  return { x: lerp(a, b, go), y: y + Math.sin(t * 0.8) * 9, dir: b > a ? 1 : -1, a: Math.sin(go * Math.PI) ** 0.5 };
}
export function drawGhost(g: G, p: NonNullable<ReturnType<typeof ghostAt>>, t: number, near: number) {
  const a = p.a * (0.5 + 0.12 * Math.sin(t * 1.7)) * (1 - near * 0.85);
  if (a < 0.02) return;
  g.save();
  g.translate(p.x, p.y);
  g.scale(p.dir * 0.95, 0.95);
  g.globalAlpha = a;
  g.strokeStyle = "#dfe7ff";
  g.lineCap = "round";
  const s = (k: number) => Math.sin(t * 1.9 + k) * 5;
  // Drawn by its folds only: long strokes that end in nothing.
  const body = new Path2D(`M2 -58 C-9 -60 -13 -48 -11 -38 C-17 -22 -24 -6 ${-38 + s(0)} 10 C-26 6 -22 12 ${-22 + s(1)} 18 C-14 8 -10 12 ${-6 + s(2)} 16 C-2 6 4 6 9 2 C14 -14 13 -28 11 -38 C13 -50 10 -57 2 -58 Z`);
  g.fillStyle = "rgba(185,198,236,.13)";
  g.fill(body);
  g.lineWidth = 1.1;
  g.stroke(body);
  g.lineWidth = 0.8;
  for (let i = 0; i < 5; i++) {
    g.beginPath();
    g.moveTo(-7 + i * 3.6, -34);
    g.bezierCurveTo(-10 + i * 3, -18, -16 + i * 4, -4, -26 + i * 7 + s(i), 8 - i);
    g.stroke();
  }
  // Long hair, and eyes like two holes.
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-1 - i, -58 + i);
    g.bezierCurveTo(-12 - i, -56, -16 - i * 2, -44 + i * 2, -20 - i * 3 + s(i) * 0.6, -32 + i * 5);
    g.stroke();
  }
  g.fillStyle = "#dfe7ff";
  g.fill(disc(3, -47, 1.5, 2.6));
  g.fill(disc(8, -47, 1.4, 2.5));
  g.beginPath();
  g.moveTo(9, -34);
  g.quadraticCurveTo(20, -34, 25 + s(3) * 0.5, -29);
  g.stroke();
  g.restore();
}

/* ── Bats ── */
export interface Bat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  k: number;
  /** Hangs until someone comes: 1 asleep. */
  hung: boolean;
  hx: number;
  hy: number;
  away: number;
}
export const newBats = (): Bat[] =>
  [1478, 1494, 1508, 1606, 1622, 1640, 1652].map((hx, i) => ({ x: hx, y: -878, vx: 0, vy: 0, k: i * 1.7, hung: true, hx, hy: -878, away: 0 }));
export function stepBats(list: Bat[], hero: { x: number; y: number }, sky: Sky, rung: number, t: number, dt: number) {
  const night = sky.day < 0.35;
  for (const b of list) {
    const scared = rung < 2 || (Math.abs(hero.x - b.hx) < 130 && hero.y < -630 && hero.y > -760);
    if (b.hung) {
      if (scared || (night && Math.sin(t * 0.07 + b.k * 3) > 0.92)) ((b.hung = false), (b.away = 9 + (b.k % 3) * 3), (b.vy = 60), (b.vx = Math.sin(b.k * 9) * 120));
      continue;
    }
    b.away -= dt;
    const home = b.away < 0;
    // Around the spire, each on its own loop.
    const a = t * (0.9 + (b.k % 1) * 0.5) + b.k * 2;
    const tx = home ? b.hx : 1200 + Math.cos(a) * 420 + Math.sin(a * 2.3) * 90;
    const ty = home ? b.hy + 14 : -960 + Math.sin(a * 1.7) * 150 + Math.cos(a * 0.6) * 60;
    b.vx += ((tx - b.x) * (home ? 3 : 1.4) - b.vx * 1.6) * dt;
    b.vy += ((ty - b.y) * (home ? 3 : 1.6) - b.vy * 1.8) * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt + Math.sin(t * 13 + b.k) * 0.5;
    if (home && Math.hypot(b.x - b.hx, b.y - b.hy) < 22) ((b.hung = true), (b.x = b.hx), (b.y = b.hy));
  }
}
export function drawBat(g: G, b: Bat, t: number) {
  g.save();
  g.translate(b.x, b.y);
  if (b.hung) {
    fill(g, new Path2D("M-4 0 C-6 7 -4 14 0 18 C4 14 6 7 4 0 C2 2 -2 2 -4 0 Z"), "#1b1a1f", "#8a8890", 0.9);
    stroke(g, [0, 3, 0, 15], "#4a484f", 0.8);
  } else {
    const f = Math.sin(t * 17 + b.k);
    g.rotate(clamp(b.vx / 600, -0.4, 0.4));
    const y = f * 9;
    fill(g, new Path2D(`M0 -3 C-5 -5 -9 ${-y - 4} -17 ${-y} C-14 ${-y + 3} -14 ${-y * 0.5 + 5} -12 ${-y * 0.4 + 6} C-9 3 -7 4 -5 6 C-3 3 -2 5 0 7 C2 5 3 3 5 6 C7 4 9 3 12 ${-y * 0.4 + 6} C14 ${-y * 0.5 + 5} 14 ${-y + 3} 17 ${-y} C9 ${-y - 4} 5 -5 0 -3 Z`), "#17161a", "#a9a7ab", 0.9);
    fill(g, new Path2D("M-2.500 -3 L-2.400 -7 L-0.600 -5 L0.600 -5 L2.400 -7 L2.500 -3 Z"), "#17161a", "#a9a7ab", 0.7);
    g.fillStyle = "#d7263d";
    g.fillRect(-1.5, -4.1, 0.9, 0.9);
    g.fillRect(0.7, -4.1, 0.9, 0.9);
  }
  g.restore();
}

/** A rat that runs along a wall now and then. */
export function drawRat(g: G, x0: number, x1: number, y: number, t: number, k: number) {
  const f = (t * 0.045 + k) % 1;
  if (f > 0.13) return;
  const u = f / 0.13;
  // It stops halfway, listens, goes on.
  const go = u < 0.4 ? u / 0.8 : u < 0.62 ? 0.5 : 0.5 + (u - 0.62) / 0.76;
  const x = lerp(x0, x1, go);
  const still = u >= 0.4 && u < 0.62;
  g.save();
  g.translate(x, y);
  g.scale(x1 > x0 ? 1 : -1, 1);
  const s = still ? 0 : Math.sin(t * 34) * 1.2;
  stroke(g, [-7, -2.5, -13, -2 + s * 0.6, -19, -4 - s], "#8f887b", 1);
  fill(g, new Path2D(`M-8 -1 C-9 -7 0 -8 4 ${-6 + (still ? -2 : 0)} L10 ${-2.5 + (still ? -3 : 0)} C8 -0.500 0 -0.500 -8 -1 Z`), "#2b2826", "#a89f91", 0.9);
  stroke(g, [-4, -1, -4 + s, 0.4], "#a89f91", 1);
  stroke(g, [3, -1, 3 - s, 0.4], "#a89f91", 1);
  g.fillStyle = "#d7263d";
  g.fillRect(6, still ? -6 : -4, 1, 1);
  g.restore();
}
