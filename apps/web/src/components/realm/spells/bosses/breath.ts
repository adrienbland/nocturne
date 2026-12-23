import { play, clamp, mix } from "../../stage";
import type { Spot } from "../../moments";
import { rnd } from "../ink";
import type { Breath } from "./index";
import { bat } from "./strigoi";

/**
 * What a beast throws at the bar of its own life. A flame is cut like a print: the same tongues in
 * four inks, each smaller than the one below, never a blur.
 */
const INKS: Record<Exclude<Breath, "bats">, [string, string, string, string]> = {
  fire: ["#7C1423", "#D7263D", "#EE8A3A", "#FFE2BF"],
  soul: ["#232B47", "#5B6CA8", "#B9C6EC", "#EAF0FF"],
  slag: ["#6B1220", "#C4581E", "#F7B27C", "#FFF3E0"],
  tide: ["#17171A", "#3F3F46", "#9A958D", "#F2EDE3"],
};

interface Tongue {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  all: number;
  size: number;
  seed: number;
}

/** Where the fire runs along the bar: it falls at `x0`, the end that burns goes back from `x1` to `x2` and is now at `x`. */
export interface Run {
  x0: number;
  x1: number;
  x2: number;
  x: number;
  y: number;
  h: number;
}

/** The body of the jet, nested `k` times smaller: a ribbon that swells, its edges torn into tongues that ride with it. */
function jet(a: Spot, b: Spot, k: number, t: number, head: number, tail: number, big: number, sag: number, torn: number) {
  const p = new Path2D();
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d;
  const ny = dx / d;
  const N = 34;
  const side = (s: 1 | -1, j: number): [number, number] => {
    const u = tail + ((head - tail) * j) / N;
    const q = u * (2.6 + d / (big * 5)) - t * 7.5 + (s > 0 ? 0 : 0.47);
    const tooth = q - Math.floor(q);
    const which = rnd(Math.floor(q) * 3.7 + s);
    const lick = tooth < 0.78 ? (tooth / 0.78) ** 1.7 : 1 - (tooth - 0.78) / 0.22;
    const ends = Math.min(1, (u - tail) / 0.12 + (tail < 0.02 ? 0.35 : 0)) * Math.min(1, (head - u) / 0.1);
    const w = big * (0.12 + 0.5 * u ** 0.7 + torn * (0.25 + 0.75 * which) * lick * (0.25 + u)) * ends * k;
    // A tongue leans the way it goes.
    const lean = lick * big * 0.75 * torn * k * u;
    const wave = Math.sin(u * 6 - t * 16) * big * 0.1 * u;
    const fall = sag * 4 * u * (1 - u);
    return [a.x + dx * u + nx * (w * s + wave) + (dx / d) * lean, a.y + dy * u + ny * (w * s + wave) + (dy / d) * lean - fall];
  };
  for (let j = 0; j <= N; j++) p[j ? "lineTo" : "moveTo"](...side(1, j));
  for (let j = N; j >= 0; j--) p.lineTo(...side(-1, j));
  p.closePath();
  return p;
}

/** A row of tongues standing on the bar between two places, joined at the foot. */
function row(p: Path2D, lo: number, hi: number, y: number, t: number, k: number, high: (x: number) => number, gap: number, lean: number) {
  for (let i = Math.floor(lo / gap); i * gap <= hi; i++) {
    const r = rnd(i * 1.7);
    const x = i * gap + (r - 0.5) * gap * 0.6;
    const beat = 0.62 + 0.38 * Math.sin(t * (13 + 7 * r) + i * 2.3);
    const h = high(x) * (0.45 + 0.75 * rnd(i * 5.3)) * beat * k;
    if (h < 1) continue;
    const w = gap * 0.78 * (0.45 + 0.55 * k);
    const tip = Math.sin(t * 9 + i) * h * 0.16 + lean * h;
    p.moveTo(x - w, y);
    p.bezierCurveTo(x - w * 1.15, y - h * 0.35, x - w * 0.1 + tip * 0.2, y - h * 0.5, x + tip, y - h);
    p.bezierCurveTo(x + w * 0.35 + tip * 0.5, y - h * 0.62, x + w * 1.35, y - h * 0.4, x + w, y);
    p.closePath();
  }
}

/**
 * Breathes on the bar for `dur` seconds: the jet falls in front of the beast, the fire runs along
 * the bar and eats it from its end. `scale` is the size of the beast on the page (1 for 900 px).
 */
export function breathe(kind: Exclude<Breath, "bats">, from: () => Spot | null, on: () => Run | null, dur: number, scale: number): () => void {
  const inks = INKS[kind];
  const heavy = kind === "slag" || kind === "tide";
  const sparks: Tongue[] = [];
  const big = 46 * Math.max(0.46, scale);
  let due = 0;
  let n = 0;
  return play((g, t, dt) => {
    const a = from();
    const r = on();
    if (!a || !r) return false;
    const out = clamp((t - dur) / 0.3);
    const b = { x: r.x0, y: r.y + 1 };
    const head = Math.min(1, t / 0.13);
    const tail = clamp((t - dur + 0.12) / 0.16);
    // It runs from where it falls to the end of the bar, quicker than it burns.
    const go = clamp((t - 0.1) / 0.24);
    const lo = Math.min(r.x0, r.x2) - big * 0.7 * head;
    const hi = r.x0 + (r.x1 - r.x0) * go;
    const tall = r.h * 0.7 + 62 * Math.max(0.42, scale);
    const high = (x: number) => {
      const front = clamp((hi - x) / 16 + 0.3);
      const near = Math.exp(-(((x - r.x) / (tall * 1.1)) ** 2));
      const eaten = x > r.x2 && x < r.x ? 0.34 : 0;
      const splash = Math.exp(-(((x - r.x0) / (big * 1.1)) ** 2)) * (1 - tail) * 0.95;
      const past = x > r.x ? clamp(1 - (x - r.x) / (tall * 1.6)) : 1;
      return tall * front * (1 - out) * past * Math.max(0.42 * (1 - tail * 0.7), eaten, go >= 1 ? near : 0, splash, Math.exp(-(((x - hi) / 26) ** 2)) * (go < 1 ? 0.8 : 0));
    };
    [1, 0.7, 0.42, 0.19].forEach((k, i) => {
      g.fillStyle = inks[i]!;
      if (t > 0.09 && out < 1) {
        const p = new Path2D();
        row(p, lo, hi + 8, r.y + r.h * 0.55, t, k, high, Math.max(6, 13 * scale), go < 1 ? 0.55 : -0.1);
        g.fill(p);
      }
      if (tail < head) g.fill(jet(a, b, k, t, head, tail, big, heavy ? -big * 0.7 : big * 0.12, heavy ? 0.3 : 0.95));
    });
    due += t < dur ? dt * (heavy ? 70 : 46) : 0;
    while (due > 1) {
      due--;
      n++;
      const at = n % 2 || go < 1 ? { x: b.x, y: b.y } : { x: r.x, y: r.y };
      sparks.push({ x: at.x, y: at.y - 2, vx: (rnd(n) - 0.45) * 300 * Math.max(0.6, scale), vy: -50 - 210 * rnd(n * 2), age: 0, all: 0.4 + 0.5 * rnd(n * 13), size: (heavy ? 1.6 : 1) + 1.6 * rnd(n * 4), seed: rnd(n) });
    }
    // Sparks are cut as short strokes, like everything else.
    g.strokeStyle = inks[2]!;
    g.lineCap = "round";
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]!;
      p.age += dt;
      if (p.age > p.all) {
        sparks.splice(i, 1);
        continue;
      }
      p.vy += 380 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.globalAlpha = 1 - p.age / p.all;
      g.lineWidth = p.size;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
      g.stroke();
    }
    return out < 1 || sparks.length > 0;
  });
}

/** Bats, poured out of a sleeve, that eat what they pass over. */
export function flock(from: () => Spot, to: (f: number) => Spot, dur: number, scale: number) {
  const n = 30;
  const k = Math.max(0.5, scale);
  return play((g, t) => {
    const a = from();
    let any = false;
    for (let i = 0; i < n; i++) {
      const born = (i / n) * dur * 0.8;
      const go = 0.5 + 0.18 * rnd(i);
      const f = (t - born) / go;
      if (f < 0) {
        any = true;
        continue;
      }
      if (f > 1.9) continue;
      any = true;
      const b = to(clamp((born + go) / dur));
      // Out of the hand, down on the bar, then up and away.
      const side = rnd(i * 3) - 0.5;
      const e = Math.min(1, f);
      const c = { x: mix(a.x, b.x, 0.5) + side * 190 * k, y: Math.min(a.y, b.y) - 70 * k * rnd(i * 7) };
      let x = (1 - e) ** 2 * a.x + 2 * e * (1 - e) * c.x + e * e * b.x;
      let y = (1 - e) ** 2 * a.y + 2 * e * (1 - e) * c.y + e * e * (b.y - 6);
      if (f > 1) {
        const o = f - 1;
        x += (side * 340 - 90) * o * k;
        y -= (240 * o - 70 * o * o) * k;
      }
      g.globalAlpha = f > 1.4 ? (1.9 - f) / 0.5 : Math.min(1, f * 6);
      bat(g, x, y, (0.5 + 0.55 * rnd(i * 5)) * k * (0.7 + 0.5 * Math.min(1, f)), Math.sin(t * 27 + i * 2), side * 0.7, i % 5 ? "#0E0E10" : "#4A0F18", i % 5 ? "#CFC9BE" : "#D7263D");
    }
    return any;
  });
}

/** The edge of the bar that burns: tongues standing on what is not eaten yet. `at` gives the edge, null when over. */
export function burnEdge(kind: Breath, at: () => { x: number; y: number; h: number } | null) {
  const inks = INKS[kind === "bats" ? "fire" : kind];
  const ash: Tongue[] = [];
  let n = 0;
  let gone = false;
  return play((g, t, dt) => {
    const e = gone ? null : at();
    if (!e) gone = true;
    if (e) {
      for (let j = 0; j < 3; j++) {
        const p = new Path2D();
        for (let i = 0; i < 7; i++) {
          const h = (e.h * (1.5 + 1.1 * Math.sin(i * 2.7 + t * 11)) + 5) * [1, 0.66, 0.34][j]! * (1 - Math.abs(i - 3) * 0.19);
          const x = e.x + (i - 3) * 4.2;
          const w = 4.6 * [1, 0.72, 0.42][j]!;
          p.moveTo(x - w, e.y + e.h);
          p.quadraticCurveTo(x - w * 1.2, e.y + e.h - h * 0.45, x + Math.sin(t * 13 + i) * 3.4, e.y + e.h - h);
          p.quadraticCurveTo(x + w * 1.3, e.y + e.h - h * 0.4, x + w, e.y + e.h);
          p.closePath();
        }
        g.fillStyle = inks[j + 1]!;
        g.fill(p);
      }
      if (++n % 2 === 0) ash.push({ x: e.x, y: e.y, vx: 20 + 60 * rnd(n), vy: -30 - 70 * rnd(n * 3), age: 0, all: 0.7 + 0.7 * rnd(n * 5), size: 1 + 1.6 * rnd(n * 7), seed: rnd(n) });
    }
    for (let i = ash.length - 1; i >= 0; i--) {
      const p = ash[i]!;
      p.age += dt;
      if (p.age > p.all) {
        ash.splice(i, 1);
        continue;
      }
      p.x += (p.vx + Math.sin(p.age * 6 + p.seed * 9) * 24) * dt;
      p.y += p.vy * dt;
      const f = p.age / p.all;
      g.globalAlpha = 1 - f;
      g.fillStyle = f < 0.4 ? inks[2]! : f < 0.7 ? inks[1]! : "#6B6760";
      g.fillRect(p.x, p.y, p.size, p.size);
    }
    return !gone || ash.length > 0;
  });
}

/**
 * A picture goes to embers, from one point outwards. `pic` is the drawing, `box` where it stands in
 * the window now; what is not burnt yet is still drawn, its edge glowing.
 */
export function dissolve(pic: HTMLCanvasElement, box: () => DOMRect | null, heart: { x: number; y: number }, dur: number, kind: Breath, done: () => void): () => void {
  const inks = INKS[kind === "bats" || kind === "tide" ? "fire" : kind];
  const cell = Math.max(5, Math.round(pic.width / 150));
  const cols = Math.ceil(pic.width / cell);
  const rows = Math.ceil(pic.height / cell);
  // One pixel a cell says where there is something to burn.
  const small = document.createElement("canvas");
  small.width = cols;
  small.height = rows;
  const sg = small.getContext("2d", { willReadFrequently: true })!;
  sg.drawImage(pic, 0, 0, cols, rows);
  const px = sg.getImageData(0, 0, cols, rows).data;
  const work = document.createElement("canvas");
  work.width = pic.width;
  work.height = pic.height;
  const w = work.getContext("2d")!;
  w.drawImage(pic, 0, 0);
  const R = Math.hypot(Math.max(heart.x, 1 - heart.x) * cols, Math.max(heart.y, 1 - heart.y) * rows);
  const cells: { x: number; y: number; at: number; full: boolean; lit: boolean }[] = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const a = px[(y * cols + x) * 4 + 3]!;
      if (a < 6) continue;
      const lum = (px[(y * cols + x) * 4]! + px[(y * cols + x) * 4 + 1]!) / 2;
      const d = Math.hypot(x - heart.x * cols, (y - heart.y * rows) * 1.1) / R;
      // Slow noise makes tongues of the front, fast noise makes its lace.
      const wave = Math.sin(x * 0.16 + Math.sin(y * 0.11) * 2.2) * Math.cos(y * 0.13 - x * 0.05);
      cells.push({ x, y, at: clamp(d * 0.86 + wave * 0.085 + rnd(x * 3.1 + y * 17.7) * 0.1), full: lum > 44, lit: false });
    }
  cells.sort((a, b) => a.at - b.at);
  const embers: Tongue[] = [];
  let i = 0;
  let over = false;
  return play((g, t, dt) => {
    const b = box();
    if (!b) return (over ? 0 : done(), false);
    const k = b.width / pic.width;
    const f = (t / dur) ** 1.25;
    w.globalCompositeOperation = "destination-out";
    const from = i;
    w.beginPath();
    while (i < cells.length && cells[i]!.at <= f) {
      const c = cells[i]!;
      w.rect(c.x * cell - 1, c.y * cell - 1, cell + 2, cell + 2);
      if (c.full && rnd(i * 1.9) < 0.34) {
        const s = rnd(i * 7.7);
        embers.push({ x: b.left + c.x * cell * k, y: b.top + c.y * cell * k, vx: (rnd(i * 2.3) - 0.5) * 70 + (c.x / cols - heart.x) * 90, vy: -26 - 90 * s, age: 0, all: 0.55 + 1.1 * rnd(i * 5.1), size: 0.9 + 2 * s * s, seed: s });
      }
      i++;
    }
    w.fill();
    w.globalCompositeOperation = "source-over";
    if (i < cells.length) g.drawImage(work, b.left, b.top, b.width, b.height);
    // The front: what burns this instant.
    for (let j = 0; j < 3; j++) {
      g.fillStyle = inks[j + 1]!;
      g.beginPath();
      const lim = f + [0.05, 0.03, 0.013][j]!;
      for (let q = i; q < cells.length && cells[q]!.at < lim; q++) {
        const c = cells[q]!;
        if (c.full || rnd(q) < 0.3) g.rect(b.left + c.x * cell * k, b.top + c.y * cell * k, cell * k + 0.4, cell * k + 0.4);
      }
      g.fill();
    }
    void from;
    for (let j = 1; j < 4; j++) {
      g.fillStyle = inks[j]!;
      for (const p of embers) {
        const q = p.age / p.all;
        if ((q < 0.3 ? 3 : q < 0.65 ? 2 : 1) !== j) continue;
        g.globalAlpha = q > 0.7 ? (1 - q) / 0.3 : 1;
        g.beginPath();
        g.arc(p.x, p.y, p.size * (1.1 - q * 0.6), 0, 7);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    for (let q = embers.length - 1; q >= 0; q--) {
      const p = embers[q]!;
      p.age += dt;
      if (p.age > p.all) {
        embers[q] = embers[embers.length - 1]!;
        embers.pop();
        continue;
      }
      p.x += (p.vx + Math.sin(p.age * 5 + p.seed * 30) * 40) * dt;
      p.y += p.vy * dt;
      p.vy -= 60 * dt;
    }
    if (i >= cells.length && !over) ((over = true), done());
    return i < cells.length || embers.length > 0;
  });
}
