import { hourName } from "../../../lib/sky";
import { clamp, easeIn, easeInOut, easeOut, mix } from "../stage";
import { drawCat, drawFlock, drawMoth, drawRaven, drawSpider } from "./beasts/passers";
import { blob, cut, fillIn, ink, line, oval, place, put, rough, spike, type P } from "./ink";
import { scene } from "./scene";

/** Those who come once a day, and what brings them. Each one returns true if it could come. */
const { sin, cos, PI, max, min, hypot } = Math;
const phone = () => innerWidth < 768;
/** The bottom of the page as one sees it: above the bar of the phone. */
const ground = () => {
  const bar = document.querySelector(".bottombar")?.getBoundingClientRect();
  return bar && bar.height ? bar.top : innerHeight;
};

function bats(): boolean {
  const w = innerWidth;
  const small = phone();
  const all = Array.from({ length: small ? 11 : 19 }, (_, i) => ({
    late: rough(i * 1.7) * 1.5,
    y: 22 + rough(i * 3.3) * (small ? 70 : 104),
    size: (small ? 13 : 16) + rough(i * 5.1) * (small ? 13 : 20),
    beat: 15 + rough(i * 2.9) * 9,
    way: 20 + rough(i * 8.3) * 26,
    seed: rough(i * 4.7) * 6,
  }));
  scene(w, 170, (g, t) => {
    let any = false;
    for (const b of all) {
      const f = (t - b.late) / 2.6;
      if (f > 1.06) continue;
      any = true;
      if (f < -0.06) continue;
      const x = w * (1.03 - 1.06 * f) + sin(t * 2.2 + b.seed) * 16;
      const y = b.y + sin(t * 3 + b.seed) * b.way * 0.5 + sin(t * 1.1 + b.seed * 2) * b.way * 0.5;
      drawFlock(g, x, y, b.size, sin(t * b.beat + b.seed), -0.16 + cos(t * 3 + b.seed) * 0.3);
    }
    return any;
  });
  return true;
}

function cat(): boolean {
  const w = innerWidth;
  const k = phone() ? 0.72 : 0.95;
  const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const from = dir > 0 ? w * 0.3 : w * 0.72;
  const span = min(w * 0.42, 620);
  const pace = 56 * k;
  let x = 0;
  let step = 0;
  let walk = 0;
  let face = 1;
  let halt = 0;
  let met = false;
  let end = 0;
  const W = 170 * k;
  const H = 92 * k;
  scene(W, H, (g, t, dt, s) => {
    const m = s.mouse();
    const here = from + dir * x;
    // someone comes near: it stops and stares, once
    if (m && !met && t > 2.5 && hypot(m.x - here, m.y - ground() + 30) < 130) ((met = true), (halt = t + 2.1));
    if (!halt && x > span * 0.5) halt = t + 1.7;
    const go = t > 2.2 && t > halt && x < span;
    walk += ((go ? 1 : 0) - walk) * min(1, dt * 6);
    face += ((go || t < 0.9 ? 0 : 1) - face) * min(1, dt * 7);
    x += pace * walk * dt;
    step += (pace * walk * dt) / (44 * k);
    // it comes by its eyes, and leaves by them
    const leaving = clamp((x - span * 0.72) / (span * 0.28));
    const ghost = max(1 - clamp((t - 0.6) / 1.5), leaving);
    s.put(here - W / 2, ground() - H + 2);
    if (x >= span) end += dt;
    g.globalAlpha = clamp(t / 0.35);
    drawCat(g, k, { x: W / 2, y: H - 3, dir, step, walk, face: t < 2.2 ? 1 : face, blink: (t > 1 && t < 1.14) || (halt > t && halt - t < 0.8 && halt - t > 0.64) || (end > 0.9 && end < 1.05), ghost: min(ghost, end > 0 ? 0.77 + max(0, end - 1.3) : 0.77), t });
    return end < 1.6;
  });
  return true;
}

/** Nothing to read or to press there: a paragraph is as wide as its column, only its lines count. */
function bare(over: Element | null, ledge: Element, box: { l: number; r: number; t: number; b: number }): boolean {
  if (!over || ledge.contains(over) || over.closest("a, button, input, textarea, svg, canvas, img, .topbar, .panel")) return false;
  if (over.children.length > 6) return true;
  const words = document.createRange();
  words.selectNodeContents(over);
  return ![...words.getClientRects()].some((q) => q.width > 0 && q.left < box.r && q.right > box.l && q.top < box.b && q.bottom > box.t && over.childElementCount === 0);
}
/** A free edge for a raven: the top of a panel with nothing written over it. */
function ledge(): { x: number; y: number; el: Element } | null {
  const spots: { x: number; y: number; el: Element }[] = [];
  for (const el of document.querySelectorAll("main .panel, main .panel-quiet")) {
    const r = el.getBoundingClientRect();
    if (r.width < 240 || r.top < 130 || r.top > innerHeight - 170) continue;
    for (const x of [r.right - 58, r.left + 58, r.left + r.width * 0.6]) {
      const box = { l: x - 34, r: x + 34, t: r.top - 58, b: r.top - 4 };
      const free = [-14, -34, -52].every((dy) => [-30, 0, 30].every((dx) => bare(document.elementFromPoint(x + dx, r.top + dy), el, box)));
      if (free) spots.push({ x, y: r.top, el });
    }
  }
  return spots[Math.floor(Math.random() * spots.length)] ?? null;
}
function raven(): boolean {
  const spot = ledge() ?? { x: innerWidth * (phone() ? 0.7 : 0.62), y: ground(), el: null };
  const k = phone() ? 0.72 : 0.92;
  const B = 150 * k;
  const side = spot.x > innerWidth / 2 ? 1 : -1;
  const a = { x: spot.x + side * 420, y: spot.y - 300 };
  let state: "in" | "sit" | "out" = "in";
  let t0 = 0;
  let dir: 1 | -1 = side > 0 ? -1 : 1;
  let hop = 0;
  scene(B, B, (g, t, _dt, s) => {
    const u = t - t0;
    const m = s.mouse();
    // it sits on the page: if the page moves, so does its patience
    const y0 = spot.el ? spot.el.getBoundingClientRect().top : ground();
    const base = { x: B / 2, y: B * 0.72 };
    let x = spot.x;
    let y = y0;
    const pose = { ...base, dir, air: 0, flap: 0, caw: 0, nod: 0, crouch: 0, blink: false };
    if (state === "in") {
      const f = clamp(u / 1.5);
      const e = easeOut(f);
      x = mix(a.x, spot.x, e);
      y = mix(a.y, y0, easeInOut(f)) - sin(PI * f) * -26;
      pose.air = 1 - easeIn((f - 0.82) / 0.18);
      pose.flap = f < 0.35 ? 0.15 : sin(u * 21) * (0.6 + 0.4 * f);
      if (f >= 1) ((state = "sit"), (t0 = t));
    } else if (state === "sit") {
      pose.crouch = max(0, 1 - u / 0.35) + (u > 6.1 ? clamp((u - 6.1) / 0.25) : 0);
      if (u > 0.9 && u < 1.5) pose.nod = sin(((u - 0.9) / 0.6) * PI);
      if (u > 1.6 && u < 2.1) pose.nod = sin(((u - 1.6) / 0.5) * PI) * 0.8;
      for (const c of [2.8, 3.5]) if (u > c && u < c + 0.5) pose.caw = sin(((u - c) / 0.5) * PI);
      // a hop, and it looks the other way
      if (u > 4.6 && u < 4.95) {
        hop = sin(((u - 4.6) / 0.35) * PI);
        if (u > 4.77) dir = (side > 0 ? 1 : -1) as 1 | -1;
      } else hop = 0;
      y -= hop * 9;
      pose.blink = (u > 2.4 && u < 2.5) || (u > 5.4 && u < 5.5);
      const near = m && hypot(m.x - x, m.y - y + 25) < 95;
      if (u > 6.35 || near || s.scrolled()) ((state = "out"), (t0 = t), (dir = (side > 0 ? 1 : -1) as 1 | -1));
    } else {
      const f = clamp(u / 1.5);
      x = spot.x + side * (easeIn(f) * 0.5 + f * 0.5) * 460;
      y = y0 - easeInOut(f) * 330 + sin(PI * min(1, f * 4)) * 5;
      pose.air = clamp(u / 0.16);
      pose.flap = sin(u * 23 + 1);
      if (f >= 1) return false;
    }
    pose.dir = dir;
    s.put(x - B / 2, y - B * 0.72);
    drawRaven(g, k, pose);
    return true;
  });
  return true;
}

function moth(): boolean {
  const moon = [".hero-moon", ".lit-moon"].flatMap((q) => [...document.querySelectorAll(q)]).map((e) => e.getBoundingClientRect()).find((r) => r.width > 16 && r.top < innerHeight - 80 && r.bottom > 40);
  if (!moon) return false;
  const c = { x: moon.left + moon.width / 2, y: moon.top + moon.height / 2 };
  const r = max(24, (moon.width / 2) * 0.96);
  const k = moon.width > 90 ? 0.95 : 0.55;
  const y0 = scrollY;
  let old = { x: 0, y: 0 };
  let turn = 0;
  scene(56, 56, (g, t, _dt, s) => {
    const all = 9.5;
    if (t > all) return false;
    const inn = 1 - easeOut(t / 1.8);
    const out = easeIn((t - all + 1.6) / 1.6);
    const a = -0.6 + t * 1.5 + 0.7 * sin(t * 1.9);
    const d = r * (1 + 0.17 * sin(t * 5.3) + 0.1 * sin(t * 8.7)) + (inn + out) * 260;
    const x = c.x + cos(a) * d;
    const y = c.y + sin(a) * d * 0.9 - (scrollY - y0) + sin(t * 13) * 3;
    turn = mix(turn, clamp((x - old.x) * 0.14, -0.9, 0.9), 0.2);
    old = { x, y };
    s.put(x - 28, y - 28);
    drawMoth(g, 28, 28, k, turn, 0.5 + 0.5 * sin(t * 31));
    return true;
  });
  return true;
}

function spider(): boolean {
  const small = phone();
  const x = small ? innerWidth * 0.5 : innerWidth - 118;
  const deep = min(small ? 150 : 230, innerHeight * 0.3);
  const k = small ? 0.72 : 0.85;
  const W = 90;
  let y = -20;
  let up = false;
  let v = 0;
  scene(W, deep + 60, (g, t, dt, s) => {
    const m = s.mouse();
    if (!up && ((m && hypot(m.x - x, m.y - y) < 90) || t > 10.5)) up = true;
    // down by stretches, as they do; up in one go
    const stretch = t < 0.5 ? 0 : [0.42, 0.78, 1][min(2, Math.floor((t - 0.5) / 1.15))]!;
    const goal = up ? -40 : mix(-20, deep, stretch);
    if (up) v += (-420 - v) * min(1, dt * 5);
    else v += ((goal - y) * 26 - v * 7) * dt;
    y += v * dt;
    const sway = sin(t * 1.5) * 0.09 + sin(t * 2.3) * 0.04;
    s.put(x - W / 2, 0);
    drawSpider(g, k, { x: W / 2 + sway * y * 0.22, y, top: 0, open: up ? 0.35 : clamp(1 - Math.abs(v) / 260, 0.25, 1), turn: sway, t, busy: up ? 1 : t % 4 > 3.3 ? 0.7 : 0 });
    return !(up && y < -30);
  });
  return true;
}

/** Ferns of frost out of the two lower corners, and a few flakes while they grow. */
function frost(): boolean {
  const small = phone();
  const w = small ? 150 : 250;
  const h = small ? 110 : 170;
  for (const right of [true, false]) {
    // [x1, y1, x2, y2, width, birth]
    const cuts: [number, number, number, number, number, number][] = [];
    const grow = (x: number, y: number, a: number, len: number, born: number, deep: number, seed: number) => {
      let px = x;
      let py = y;
      const n = Math.max(3, Math.round(len / 9));
      for (let i = 0; i < n; i++) {
        const f = i / n;
        const b = a + (rough(seed + i) - 0.5) * 0.16;
        const l = (len / n) * (1 - 0.35 * f);
        const nx = px + cos(b) * l;
        const ny = py + sin(b) * l;
        cuts.push([px, py, nx, ny, (deep ? 1 : 1.7) * (1 - 0.6 * f), born + f * (deep ? 0.9 : 2.4)]);
        if (deep < (small ? 1 : 2) && i > 1 - deep)
          for (const s of [-1, 1]) grow(nx, ny, a + s * 1.02, len * (deep ? 0.2 : 0.3) * (1 - f) * (0.7 + 0.6 * rough(seed + i * 3 + s)), born + f * (deep ? 0.9 : 2.4) + 0.1, deep + 1, seed + i * 7 + s * 3 + 11);
        px = nx;
        py = ny;
      }
    };
    for (let i = 0; i < 4; i++) grow(0, 0, -0.12 - (i / 3) * 1.32, w * (0.62 + 0.34 * rough(i * 3 + (right ? 1 : 5))), i * 0.18, 0, i * 31 + (right ? 0 : 400));
    const still = document.createElement("canvas");
    let ready = false;
    scene(w, h, (g, t, _dt, s) => {
      s.put(right ? innerWidth - w : 0, ground() - h);
      const fade = 1 - clamp((t - 13) / 3);
      if (fade <= 0) return false;
      const paint = (q: CanvasRenderingContext2D) => {
        q.save();
        q.translate(right ? w : 0, h);
        q.scale(right ? -1 : 1, 1);
        q.lineCap = "round";
        q.beginPath();
        for (const [x1, y1, x2, y2, wide, born] of cuts) {
          const f = clamp((t - born) / 0.22);
          if (f > 0) spike(q, x1, y1, mix(x1, x2, f), mix(y1, y2, f), wide);
        }
        ink(q, "#CFD8F2", 0.5);
        q.restore();
      };
      g.globalAlpha = fade;
      if (t < 4.4) paint(g);
      else {
        if (!ready) {
          ready = true;
          still.width = g.canvas.width;
          still.height = g.canvas.height;
          const q = still.getContext("2d")!;
          q.setTransform(g.getTransform());
          paint(q);
        }
        g.drawImage(still, 0, 0, w, h);
      }
      return true;
    });
  }
  return drift("flakes");
}

type Kind = "flakes" | "leaves" | "petals" | "fireflies";
/** What the season lets fall. */
function drift(kind: Kind): boolean {
  const w = innerWidth;
  const h = innerHeight;
  const n = Math.round((kind === "flakes" ? 34 : kind === "fireflies" ? 12 : 13) * (w < 768 ? 0.55 : 1));
  const all = Array.from({ length: n }, (_, i) => ({ x: rough(i * 3.1) * w, late: rough(i * 7.3) * 4, v: 0.8 + rough(i * 1.9) * 0.6, s: 0.7 + rough(i * 5.7) * 0.8, seed: rough(i * 2.3) * 9, y: 0.35 + rough(i * 9.1) * 0.55 }));
  scene(
    w,
    h,
    (g, t) => {
      let any = false;
      for (const p of all) {
        const u = t - p.late;
        if (kind === "fireflies") {
          if (u > 7) continue;
          any = true;
          if (u < 0) continue;
          const x = p.x + sin(u * 0.9 + p.seed) * 60 + sin(u * 2.3 + p.seed) * 14;
          const y = h * p.y - u * 9 + cos(u * 1.3 + p.seed) * 26;
          const on = max(0, sin(u * 2.4 + p.seed)) ** 2 * min(1, u) * min(1, 7 - u);
          fillIn(g, oval(x, y, 4.6 * p.s, 4.6 * p.s, 0, 12), "#EE8A3A", 0.22 * on);
          fillIn(g, oval(x, y, 1.6 * p.s, 1.6 * p.s, 0, 8), "#F7E3B0", on);
          continue;
        }
        const speed = (kind === "flakes" ? 62 : 84) * p.v;
        const y = u * speed - 20;
        const end = kind === "flakes" ? 9 : 10;
        if (u > end) continue;
        any = true;
        if (u < 0 || y > h) continue;
        const x = p.x + sin(u * 1.1 + p.seed) * (kind === "flakes" ? 18 : 46) - u * 9;
        g.globalAlpha = min(1, end - u);
        const a = u * p.v + p.seed;
        if (kind === "flakes") {
          const r = 3.6 * p.s;
          g.beginPath();
          for (let i = 0; i < 3; i++) cut(g, x - cos(a + (i * PI) / 3) * r, y - sin(a + (i * PI) / 3) * r, x + cos(a + (i * PI) / 3) * r, y + sin(a + (i * PI) / 3) * r, 1.1);
          ink(g, "#E3E9FA", 0.85);
        } else {
          const roll = cos(u * 2.6 + p.seed);
          const at = place(x, y, sin(u * 1.6 + p.seed) * 1.1, p.s * (kind === "leaves" ? 1.15 : 0.8), p.s * (kind === "leaves" ? 1.15 : 0.8) * (0.25 + 0.75 * Math.abs(roll)));
          const form = blob(kind === "leaves" ? put(at, [[-9, 0, 1], [-4, -5], [3, -4.4], [9, 0, 1], [3, 4.4], [-4, 5]]) : put(at, [[-6, 0, 1], [-1, -4.4], [5, -3], [4, 0, 1], [5, 3], [-1, 4.4]]), 3);
          fillIn(g, form, kind === "leaves" ? (roll > 0 ? "#8C1828" : "#C4581E") : roll > 0 ? "#F8BDC6" : "#F0707F");
          line(g, put(at, [[-9, 0], [7, 0]]) as unknown as P[], kind === "leaves" ? "#EE8A3A" : "#FBDCE1", 0.9);
        }
        g.globalAlpha = 1;
      }
      return any;
    },
    14,
  );
  return true;
}

/** Pairs of eyes that open in the dark, low, and look at you. */
function eyes(): boolean {
  const small = phone();
  const w = small ? 230 : 400;
  const h = 130;
  const pairs = Array.from({ length: small ? 4 : 7 }, (_, i) => ({ x: 26 + rough(i * 3.7 + 1) * (w - 60), y: 34 + rough(i * 6.1) * 74, s: 0.75 + rough(i * 2.2) * 0.9, on: 0.3 + rough(i * 5) * 2.2, off: 5.6 + rough(i * 8) * 1.6, seed: i, turn: (rough(i * 4) - 0.5) * 0.5 }));
  const at = innerWidth - w - (small ? 0 : 40);
  scene(w, h, (g, t, _dt, s) => {
    s.put(at, ground() - h);
    const m = s.mouse();
    for (const p of pairs) {
      const lid = min(clamp((t - p.on) / 0.16), clamp((p.off - t) / 0.12)) * ((t + p.seed) % 2.7 < 0.13 ? 0 : 1);
      if (lid <= 0) continue;
      const dx = m ? clamp((m.x - at - p.x) / 160, -1, 1) : sin(t * 1.3 + p.seed);
      for (const q of [-1, 1]) {
        const c = place(p.x + q * 7 * p.s, p.y + q * p.turn * 6, p.turn + q * 0.22, p.s, p.s * lid);
        fillIn(g, blob(put(c, [[-5, 0, 1], [0, -3.6], [5, 0, 1], [0, 2.8]]), 2), "#F0707F");
        const e = c(dx * 1.8, -0.2);
        fillIn(g, oval(e[0], e[1], 1.1 * p.s, 2.7 * p.s * lid, p.turn, 8), "#0B0B0D");
      }
    }
    return t < 7.4;
  });
  return true;
}

export interface Visit {
  id: string;
  /** Whether it may come at this date. */
  when: (now: Date) => boolean;
  /** How likely, among those who may. */
  weight: number;
  come: () => boolean;
}
/** Month and day as one number: 1224. */
const md = (d: Date) => (d.getMonth() + 1) * 100 + d.getDate();
const dark = (d: Date) => ["dusk", "night"].includes(hourName(d.getHours()));
export const VISITS: Visit[] = [
  { id: "bats", when: (d) => hourName(d.getHours()) === "dusk", weight: 4, come: bats },
  { id: "raven", when: (d) => !dark(d), weight: 3, come: raven },
  { id: "cat", when: () => true, weight: 2, come: cat },
  { id: "moth", when: (d) => hourName(d.getHours()) === "night", weight: 4, come: moth },
  { id: "spider", when: () => true, weight: 1.5, come: spider },
  { id: "frost", when: (d) => md(d) >= 1210 || md(d) <= 110, weight: 5, come: frost },
  { id: "leaves", when: (d) => md(d) >= 922 && md(d) <= 1120, weight: 2, come: () => drift("leaves") },
  { id: "petals", when: (d) => md(d) >= 325 && md(d) <= 520, weight: 2, come: () => drift("petals") },
  { id: "fireflies", when: (d) => md(d) >= 610 && md(d) <= 831 && dark(d), weight: 3, come: () => drift("fireflies") },
  { id: "eyes", when: (d) => md(d) >= 1024 && md(d) <= 1101 && dark(d), weight: 8, come: eyes },
];
