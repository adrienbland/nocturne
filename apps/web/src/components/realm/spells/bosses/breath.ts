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

/** A tongue of flame: a drop whose tail is where it comes from, licking to one side. */
function lick(p: Path2D, t: Tongue, k: number) {
  const f = t.age / t.all;
  const r = t.size * k * (f < 0.25 ? 0.35 + f * 2.6 : 1 - ((f - 0.25) / 0.75) ** 1.6);
  if (r < 0.6) return;
  const v = Math.hypot(t.vx, t.vy) || 1;
  const cx = t.vx / v;
  const cy = t.vy / v;
  const L = r * (1.5 + Math.min(2.2, v / 260));
  const s = Math.sin(t.seed * 9 + t.age * 15) * r * 0.75;
  const X = (a: number, b: number) => t.x + cx * a - cy * b;
  const Y = (a: number, b: number) => t.y + cy * a + cx * b;
  p.moveTo(X(-L, 0), Y(-L, 0));
  p.bezierCurveTo(X(-L * 0.3, -r * 0.5), Y(-L * 0.3, -r * 0.5), X(r * 0.1, -r * 1.05), Y(r * 0.1, -r * 1.05), X(r * 0.55, -r * 0.55), Y(r * 0.55, -r * 0.55));
  p.quadraticCurveTo(X(r * 0.9, -r * 0.2), Y(r * 0.9, -r * 0.2), X(L * 0.95, s), Y(L * 0.95, s));
  p.quadraticCurveTo(X(r * 0.7, r * 0.5), Y(r * 0.7, r * 0.5), X(r * 0.35, r * 0.8), Y(r * 0.35, r * 0.8));
  p.bezierCurveTo(X(-r * 0.2, r * 1.1), Y(-r * 0.2, r * 1.1), X(-L * 0.4, r * 0.4), Y(-L * 0.4, r * 0.4), X(-L, 0), Y(-L, 0));
  p.closePath();
}

/**
 * Breathes from `from()` onto `to(f)` for `dur` seconds, f going from 0 to 1; `scale` is the size
 * of the beast on the page (1 for 900 px). Returns a way to stop it.
 */
export function breathe(kind: Breath, from: () => Spot, to: (f: number) => Spot, dur: number, scale: number): () => void {
  if (kind === "bats") return flock(from, to, dur, scale);
  const inks = INKS[kind];
  const list: Tongue[] = [];
  const sparks: Tongue[] = [];
  let due = 0;
  let n = 0;
  const big = 30 * Math.max(0.42, scale);
  return play((g, t, dt) => {
    const f = clamp(t / dur);
    const a = from();
    const b = to(f);
    if (t < dur) {
      due += dt * 95;
      while (due > 1) {
        due--;
        n++;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        const time = 0.2 + 0.1 * rnd(n);
        const an = Math.atan2(b.y - a.y, b.x - a.x) + (rnd(n * 3) - 0.5) * 0.34;
        const v = d / time;
        const swell = Math.min(1, t / 0.12) * Math.min(1, (dur - t) / 0.1 + 0.3);
        list.push({ x: a.x, y: a.y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, age: 0, all: time + 0.26 + 0.2 * rnd(n * 7), size: big * (0.55 + 0.6 * rnd(n * 5)) * swell, seed: rnd(n * 11) });
        if (n % 4 === 0) sparks.push({ x: b.x, y: b.y - 2, vx: (rnd(n) - 0.35) * 260, vy: -60 - 220 * rnd(n * 2), age: 0, all: 0.4 + 0.5 * rnd(n * 13), size: 1 + 1.6 * rnd(n * 4), seed: rnd(n) });
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]!;
      p.age += dt;
      if (p.age > p.all) {
        list.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += Math.sin(p.age * 21 + p.seed * 20) * 900 * dt * scale;
      // On the bar it breaks, runs both ways along it, then climbs.
      if (p.y > b.y - 1 && p.vy > 0) {
        p.y = b.y - 1;
        p.vx = (p.seed - 0.62) * 420 * Math.max(0.5, scale) + p.vx * 0.12;
        p.vy = kind === "slag" || kind === "tide" ? -90 * p.seed : -30 - 110 * p.seed;
        p.age = Math.max(p.age, p.all * 0.45);
      }
      if (kind === "slag" || kind === "tide") p.vy += 420 * dt;
    }
    [1, 0.7, 0.44, 0.2].forEach((k, i) => {
      const p = new Path2D();
      for (const q of list) if (i < 3 || q.age / q.all < 0.5) lick(p, q, k);
      g.fillStyle = inks[i]!;
      g.globalAlpha = i ? 1 : 0.8;
      g.fill(p);
    });
    g.globalAlpha = 1;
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
    return t < dur || list.length > 0 || sparks.length > 0;
  });
}

/** Bats, poured out of a sleeve, that eat what they pass over. */
function flock(from: () => Spot, to: (f: number) => Spot, dur: number, scale: number) {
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
          const h = (e.h * (1.5 + 1.1 * Math.sin(i * 2.7 + t * 11)) + 5) * [1, 0.66, 0.34][j]!;
          const x = e.x + (i - 2) * 4.2;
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
