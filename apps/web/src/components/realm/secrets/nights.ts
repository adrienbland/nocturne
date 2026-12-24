import { moonEngraving } from "../../Etching";
import { sound } from "../../../lib/sound";
import { getPrefs } from "../../../lib/prefs";
import { clamp, easeBack, easeIn, easeInOut, easeOut, grains, mix, play, type Grain } from "../stage";
import { bat, type Effect } from "./effects";

/** More that crosses the window: what a hand draws, what an hour or the sky brings, what the machine says. */
type G = CanvasRenderingContext2D;
const IVORY = "#F2EDE3";
const INK = "#0A0A0C";
const RED = "#D7263D";
const AMBER = "#F7B27C";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const fade = (t: number, all: number, i = 0.25, o = 0.4) => clamp(t / i) * clamp((all - t) / o);
const veil = (g: G, w: number, h: number, a: number) => ((g.fillStyle = `rgb(6 6 8 / ${a})`), g.fillRect(0, 0, w, h));

/* ── The hand ── */

/** A circle in one stroke: the brush goes round once, dry at the end, and the ink runs. */
export const enso =
  (cx: number, cy: number, r: number, from: number, way: 1 | -1): Effect =>
  () => {
    const LAST = 3.2;
    const hairs = Array.from({ length: 34 }, (_, i) => ({ o: (i / 33 - 0.5) * r * 0.3, dry: rnd(0.62, 1.12), w: rnd(0.8, r * 0.022), a: rnd(0.5, 1), j: rnd(0, 6) }));
    const drops: Grain[] = [];
    let done = false;
    sound.play("breath");
    return play((g, t, dt, { w, h }) => {
      const run = easeInOut(t / 0.95) * 1.03;
      veil(g, w, h, 0.62 * fade(t, LAST, 0.3, 0.5));
      g.save();
      g.globalAlpha = fade(t, LAST, 0.05, 0.6);
      g.lineCap = "round";
      for (const q of hairs) {
        const stop = Math.min(run, q.dry);
        g.strokeStyle = IVORY;
        g.lineWidth = q.w;
        g.globalAlpha = q.a * fade(t, LAST, 0.05, 0.6);
        g.beginPath();
        for (let s = 0; s <= 60; s++) {
          const f = (s / 60) * stop;
          const a = from + way * f * 6.4;
          // Pressed at first, lighter as it goes round.
          const R = r + q.o * (1.15 - f * 0.55) + Math.sin(f * 9 + q.j) * r * 0.008;
          g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
        g.stroke();
      }
      if (run >= 1 && !done) {
        done = true;
        sound.play("seal");
        for (let i = 0; i < 34; i++) {
          const a = from + way * 6.4 + rnd(-0.5, 0.5);
          drops.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: -Math.sin(a) * way * rnd(60, 420), vy: Math.cos(a) * way * rnd(60, 420), life: rnd(0.4, 1.1), all: 1.1, size: rnd(1, 4.5), color: i % 5 ? IVORY : RED });
        }
      }
      // The seal of whoever painted it.
      const s = clamp((t - 1.05) / 0.16);
      if (s > 0) {
        g.globalAlpha = s * fade(t, LAST, 0.05, 0.6);
        const z = r * 0.24 * (1.6 - 0.6 * s);
        g.translate(cx + r * 0.86, cy + r * 0.92);
        g.rotate(-0.06);
        g.fillStyle = RED;
        g.fillRect(-z / 2, -z / 2, z, z);
        g.fillStyle = IVORY;
        g.beginPath();
        g.arc(0, 0, z * 0.3, 0, 7);
        g.arc(z * 0.13, -z * 0.05, z * 0.27, 0, 7, true);
        g.fill("evenodd");
      }
      g.restore();
      grains(g, drops, dt, { fall: 260, drag: 1.6 });
      return t < LAST;
    });
  };

/** Three seconds without letting go: what floats around comes to the hand, then leaves it at once. */
export const breath =
  (x: number, y: number): Effect =>
  () => {
    const LAST = 1.9;
    const out: Grain[] = Array.from({ length: 150 }, (_, i) => {
      const a = rnd(0, 6.283);
      const v = rnd(160, 980);
      const all = rnd(0.5, 1.5);
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: all, all, size: rnd(0.9, 3), color: [IVORY, AMBER, "#B9C6EC"][i % 3]! };
    });
    sound.play("level");
    return play((g, t, dt, { w, h }) => {
      const far = Math.hypot(w, h);
      for (let i = 0; i < 3; i++) {
        const f = clamp((t - i * 0.13) / 1.1);
        if (!f || f >= 1) continue;
        g.strokeStyle = i === 1 ? AMBER : IVORY;
        g.globalAlpha = (1 - f) ** 1.6;
        g.lineWidth = 1 + (1 - f) * 16;
        g.beginPath();
        g.arc(x, y, easeOut(f) * far * 0.62, 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;
      grains(g, out, dt, { drag: 2.2, glow: true });
      return t < LAST;
    });
  };
/** While it is held: rings of signs tighten around the pointer. `f` is how far it has come, 0 to 1. */
export function gather(x: number, y: number, held: () => number): () => void {
  const motes = Array.from({ length: 70 }, () => ({ a: rnd(0, 6.283), r: rnd(90, 330), s: rnd(0.6, 2.2), v: rnd(0.6, 1.8) }));
  return play((g, t) => {
    const f = held();
    if (f < 0) return false;
    g.lineCap = "round";
    for (const m of motes) {
      const k = ((t * m.v * (0.3 + f) + m.a) % 1.4) / 1.4;
      const r = m.r * (1 - easeIn(k)) + 6;
      const a = m.a + t * (0.5 + f * 3) + k * 2;
      g.globalAlpha = f * Math.sin(k * Math.PI);
      g.fillStyle = m.s > 1.6 ? AMBER : IVORY;
      g.beginPath();
      g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, m.s, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 3; i++) {
      const on = clamp(f * 3.4 - i * 0.9);
      if (!on) continue;
      const R = (34 + i * 25) * (1.25 - f * 0.35);
      g.save();
      g.translate(x, y);
      g.rotate(t * (i % 2 ? -1 : 1) * (0.5 + f * 2.4));
      g.globalAlpha = on * 0.85;
      g.strokeStyle = i === 1 ? AMBER : IVORY;
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(0, 0, R, 0, 6.283 * on);
      g.stroke();
      g.beginPath();
      const n = 10 + i * 6;
      for (let q = 0; q < n * on; q++) {
        const a = (q / n) * 6.283;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const long = q % 3 ? 5 : 10;
        g.moveTo(c * (R + 3), s * (R + 3));
        g.lineTo(c * (R + 3 + long), s * (R + 3 + long));
        if (q % 3 === 0) (g.moveTo(c * (R + 9) - s * 3, s * (R + 9) + c * 3), g.lineTo(c * (R + 9) + s * 3, s * (R + 9) - c * 3));
      }
      g.stroke();
      g.restore();
    }
    return true;
  });
}

/** The house is shaken: dust first, then those who slept in the beams. */
export const shaken: Effect = () => {
  const LAST = 2.9;
  const w0 = innerWidth;
  const dust: Grain[] = Array.from({ length: 260 }, () => {
    const all = rnd(1, 2.8);
    return { x: rnd(0, w0), y: rnd(-30, 6), vx: rnd(-14, 14), vy: rnd(20, 160), life: all, all, size: rnd(0.9, 3.4), color: Math.random() < 0.5 ? "#B5AFA3" : "#E4DDD0" };
  });
  const flock = Array.from({ length: 13 }, (_, i) => ({ x: rnd(0.1, 0.9), d: 0.1 + i * 0.07, s: rnd(30, 78), to: Math.random() < 0.5 ? -0.3 : 1.3, w: rnd(0, 6) }));
  sound.play("squeak");
  return play((g, t, dt, { w, h }) => {
    veil(g, w, h, 0.5 * fade(t, LAST, 0.15, 0.7));
    grains(g, dust, dt, { fall: 180, drag: 0.4 });
    g.globalAlpha = 1;
    for (const q of flock) {
      const f = clamp((t - q.d) / 2.2);
      if (!f || f >= 1) continue;
      // They let go, fall, and only then remember that they fly.
      const y = f < 0.25 ? easeIn(f / 0.25) * h * 0.42 : h * (0.42 - Math.sin((f - 0.25) * 2.4) * 0.34) + Math.sin(t * 5 + q.w) * 16;
      bat(g, mix(q.x * w, q.to * w, easeIn((f - 0.2) / 0.8)), y, q.s, f < 0.25 ? 1.4 : t * 19 + q.w, f < 0.25 ? Math.sin(t * 20) * 0.3 : Math.sin(t * 3 + q.w) * 0.25);
    }
    return t < LAST;
  });
};

/* ── What the machine says ── */

export const LANTERNS_MS = 6200;
/** One paper lantern for each thing that runs on the server, with its name; those that are stopped stay down, unlit. */
export const skyLanterns =
  (list: { name: string; on: boolean }[]): Effect =>
  () => {
    const LAST = LANTERNS_MS / 1000;
    const w0 = innerWidth;
    const n = list.length;
    const cols = Math.max(3, Math.min(n, Math.floor(w0 / 118)));
    const all = list.map((c, i) => {
      const row = Math.floor(i / cols);
      return { ...c, x: ((i % cols) + 0.5 + (row % 2 ? 0.28 : -0.08)) / cols, d: row * 0.42 + rnd(0, 0.5), v: rnd(0.9, 1.15), s: rnd(0.86, 1.1), p: rnd(0, 6) };
    });
    return play((g, t, _dt, { w, h }) => {
      const a = fade(t, LAST, 0.6, 0.9);
      veil(g, w, h, 0.8 * a);
      g.textAlign = "center";
      for (const q of all) {
        const f = clamp((t - q.d) / (LAST - 0.4)) * q.v;
        const x = q.x * w + Math.sin(t * 0.9 + q.p) * 12;
        const y = q.on ? h + 70 - (h * 1.12 + 70) * (f * 1.12) : h - 46 * clamp(t - q.d) + Math.sin(t + q.p) * 2;
        if (y < -110) continue;
        g.save();
        g.globalAlpha = a;
        g.translate(x, y);
        g.rotate(Math.sin(t * 1.1 + q.p) * 0.05);
        g.scale(q.s, q.s);
        if (q.on) {
          g.globalCompositeOperation = "lighter";
          const l = g.createRadialGradient(0, 8, 4, 0, 8, 96);
          l.addColorStop(0, `rgb(247 178 124 / ${0.5 + 0.08 * Math.sin(t * 9 + q.p)})`);
          l.addColorStop(1, "rgb(238 138 58 / 0)");
          g.fillStyle = l;
          g.fillRect(-96, -88, 192, 192);
          g.globalCompositeOperation = "source-over";
        }
        const p = new Path2D("M-20 30C-30 6 -28 -26 0 -32C28 -26 30 6 20 30Z");
        const paper = g.createLinearGradient(0, -32, 0, 30);
        paper.addColorStop(0, q.on ? "#C9682F" : "#1F1E23");
        paper.addColorStop(1, q.on ? "#FFE2B4" : "#2C2B31");
        g.fillStyle = paper;
        g.fill(p);
        g.strokeStyle = q.on ? "rgb(90 40 14 / .6)" : "rgb(242 237 227 / .4)";
        g.lineWidth = 1;
        g.stroke(p);
        g.stroke(new Path2D("M-9 30C-14 4 -12 -22 0 -32M9 30C14 4 12 -22 0 -32"));
        g.fillStyle = q.on ? "#FFF6E4" : "#0E0E10";
        g.beginPath();
        g.ellipse(0, 31, 20, 4, 0, 0, 7);
        g.fill();
        g.font = "650 13px Archivo, sans-serif";
        g.lineWidth = 4;
        g.lineJoin = "round";
        g.strokeStyle = "rgb(6 6 8 / .85)";
        g.fillStyle = q.on ? IVORY : "#9A958D";
        const name = q.name.length > 18 ? `${q.name.slice(0, 17)}…` : q.name;
        const ty = q.on ? 54 : -42;
        g.strokeText(name, 0, ty);
        g.fillText(name, 0, ty);
        g.restore();
      }
      return t < LAST;
    });
  };

/** The machine runs hot: the page trembles above it like a road in August. */
export const heat: Effect = () => {
  const LAST = 2.9;
  const sparks: Grain[] = [];
  sound.play("breath");
  return play((g, t, dt, { w, h }) => {
    const a = fade(t, LAST, 0.4, 0.8);
    const l = g.createLinearGradient(0, h, 0, h * 0.35);
    l.addColorStop(0, `rgb(238 90 36 / ${0.5 * a})`);
    l.addColorStop(0.4, `rgb(170 40 28 / ${0.2 * a})`);
    l.addColorStop(1, "rgb(120 20 20 / 0)");
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = `rgb(247 178 124 / ${0.34 * a})`;
    g.lineWidth = 1.2;
    for (let i = 0; i < 16; i++) {
      const y = h - i * h * 0.036 - ((t * 60) % (h * 0.036));
      g.globalAlpha = 1 - i / 16;
      g.beginPath();
      for (let x = -10; x <= w + 10; x += 22) g.lineTo(x, y + Math.sin(x * 0.021 + t * 4 + i) * 5 + Math.sin(x * 0.05 - t * 3) * 3);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (t < 2.2) for (let i = 0; i < 3; i++) sparks.push({ x: rnd(0, w), y: h + 4, vx: rnd(-20, 20), vy: rnd(-420, -160), life: rnd(0.7, 1.6), all: 1.6, size: rnd(0.8, 2.2), color: i ? AMBER : "#EE8A3A" });
    grains(g, sparks, dt, { drag: 0.7, glow: true });
    return t < LAST;
  });
};

/* ── The board, and those who were beaten ── */

const KING = "M50 4L53 4L53 10L59 10L59 16L53 16L53 23C64 21 74 27 72 37C71 43 67 47 64 50L68 54L61 58C61 72 66 82 76 90L77 104L23 104L24 90C34 82 39 72 39 58L32 54L36 50C33 47 29 43 28 37C26 27 36 21 47 23L47 16L41 16L41 10L47 10L47 4Z";
/** It hesitates on the edge of its base, then lies down. */
export const checkmate: Effect = () => {
  const LAST = 3.1;
  const king = new Path2D(KING);
  const dust: Grain[] = [];
  let down = false;
  return play((g, t, dt, { w, h }) => {
    const k = Math.min(h * 0.0062, w * 0.0075);
    const foot = h * 0.9;
    const a = fade(t, LAST, 0.3, 0.45);
    veil(g, w, h, 0.66 * a);
    // Its square, and the shadow of the one that took it.
    g.save();
    g.globalAlpha = a;
    for (let i = -4; i < 5; i++) {
      g.fillStyle = i % 2 ? "rgb(242 237 227 / .16)" : "rgb(242 237 227 / .04)";
      g.beginPath();
      g.moveTo(w / 2 + (i - 0.5) * 92 * k, foot + 6);
      g.lineTo(w / 2 + (i + 0.5) * 92 * k, foot + 6);
      g.lineTo(w / 2 + (i + 0.5) * 130 * k, h + 60);
      g.lineTo(w / 2 + (i - 0.5) * 130 * k, h + 60);
      g.fill();
    }
    const rock = t < 1.1 ? Math.sin(t * 9) * 0.05 * t : 0;
    const fall = easeIn((t - 1.1) / 0.62) * 1.5;
    const back = t > 1.72 ? Math.abs(Math.sin((t - 1.72) * 13)) * 0.09 * Math.exp(-(t - 1.72) * 6) : 0;
    const turn = rock + fall - back;
    if (t > 1.72 && !down) {
      down = true;
      sound.play("stone");
      for (let i = 0; i < 40; i++) dust.push({ x: w / 2 + (30 + rnd(0, 90)) * k, y: foot, vx: rnd(-120, 180), vy: rnd(-130, -10), life: rnd(0.4, 1), all: 1, size: rnd(0.8, 2.6), color: "#CFC9BE" });
    }
    const hit = down ? Math.exp(-(t - 1.72) * 9) * 7 : 0;
    g.translate(w / 2 + 27 * k * (turn > 0 ? 1 : -1) + Math.sin(t * 80) * hit, foot);
    g.rotate(turn);
    g.scale(k, k);
    g.translate(turn > 0 ? -77 : -23, -104);
    g.fillStyle = RED;
    g.fill(king);
    g.save();
    g.clip(king);
    g.strokeStyle = "#5E0F1C";
    g.lineWidth = 1.1;
    g.beginPath();
    for (let i = 52; i < 200; i += 3) (g.moveTo(i, 0), g.lineTo(i - 74, 108));
    g.stroke();
    g.restore();
    g.strokeStyle = IVORY;
    g.lineWidth = 0.9;
    g.stroke(king);
    g.strokeStyle = INK;
    g.lineWidth = 1.2;
    g.stroke(new Path2D("M36 50L64 50M32 54L68 54M39 58L61 58M24 90L76 90"));
    g.restore();
    grains(g, dust, dt, { fall: 200, drag: 1.4 });
    return t < LAST;
  });
};

export const SHADOWS_MS = 3600;
/** As many as the gates you have opened; they get up when they are told to. */
export const shadows =
  (n: number, S: typeof import("../../games/swordsman")): Effect =>
  () => {
    const LAST = SHADOWS_MS / 1000;
    const w0 = innerWidth;
    const size = clamp(w0 / (n * 120), 0.62, 1.5);
    const hats = ["hood", "straw", "horns", "crown", "straw", "hood", "horns"] as const;
    const all = Array.from({ length: n }, (_, i) => {
      const x = w0 * (0.5 + ((i - (n - 1) / 2) / Math.max(n, 3)) * 0.84);
      const s = new S.Swordsman(x, x > w0 / 2 ? -1 : 1, { ink: "#050507", rim: "#8FA3DC", scarf: "#1B1C2A", belt: "#5F6C93", hat: hats[i % 7]!, eyes: "#C9D4F7", blade: 118 + (i % 3) * 14, size, twin: i % 3 === 2 });
      s.snap("kneel");
      return { s, d: 0.75 + Math.abs(i - (n - 1) / 2) * 0.13, up: false };
    });
    sound.play("rune");
    return play((g, t, dt, { w, h }) => {
      const a = fade(t, LAST, 0.35, 0.6);
      const l = g.createLinearGradient(0, h * 0.25, 0, h);
      l.addColorStop(0, "rgb(6 6 10 / 0)");
      l.addColorStop(1, `rgb(6 6 12 / ${0.95 * a})`);
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
      g.save();
      g.translate(0, h - 14);
      for (const q of all) {
        if (t > q.d && !q.up) ((q.up = true), q.s.go("rest", 90));
        if (t > q.d + 0.9 && q.s.goal === "rest") q.s.go("guard", 210);
        q.s.step(dt, t, 0.5);
        // They come out of a pool of their own shadow.
        const rise = easeOut((t - q.d + 0.7) / 0.7);
        g.save();
        g.globalAlpha = a;
        g.fillStyle = "rgb(95 108 147 / .3)";
        g.beginPath();
        g.ellipse(q.s.x, 0, 86 * size * rise, 9 * size, 0, 0, 7);
        g.fill();
        g.beginPath();
        g.rect(0, -h, w, h + 4);
        g.clip();
        g.translate(0, (1 - rise) * 130 * size);
        q.s.draw(g, t);
        g.restore();
      }
      g.restore();
      return t < LAST;
    });
  };

/* ── The hours ── */

/** The hour when nobody is up: something looks back. */
export const eyes: Effect = () => {
  const LAST = 4.2;
  const list = Array.from({ length: 11 }, (_, i) => {
    const side = i % 4;
    const e = rnd(0.08, 0.92);
    const near = rnd(0.03, 0.12);
    return { x: side === 0 ? near : side === 1 ? 1 - near : e, y: side === 2 ? near : side === 3 ? 1 - near : e, d: 0.2 + i * 0.13, s: rnd(7, 21), b: rnd(1.6, 3) };
  });
  return play((g, t, _dt, { w, h }) => {
    const a = fade(t, LAST, 0.7, 0.8);
    const l = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.52);
    l.addColorStop(0, "rgb(4 4 6 / 0)");
    l.addColorStop(1, `rgb(4 4 6 / ${0.97 * a})`);
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
    for (const q of list) {
      const open = clamp((t - q.d) / 0.18) * clamp((LAST - 0.5 - t) / 0.14) * (Math.abs(t - q.b) < 0.09 ? 0.1 : 1);
      if (open <= 0) continue;
      const [x, y] = [q.x * w, q.y * h];
      const look = Math.atan2(h / 2 - y, w / 2 - x);
      for (const m of [-1, 1]) {
        const ex = x + m * q.s * 1.25;
        g.fillStyle = "#F0C36A";
        g.beginPath();
        g.moveTo(ex - q.s * 0.85, y - m * q.s * 0.12);
        g.quadraticCurveTo(ex, y - q.s * 0.75 * open, ex + q.s * 0.85, y + m * q.s * 0.12);
        g.quadraticCurveTo(ex, y + q.s * 0.6 * open, ex - q.s * 0.85, y - m * q.s * 0.12);
        g.fill();
        g.fillStyle = INK;
        g.beginPath();
        g.ellipse(ex + Math.cos(look) * q.s * 0.2, y + Math.sin(look) * q.s * 0.08, q.s * 0.11, q.s * 0.46 * open, 0, 0, 7);
        g.fill();
      }
    }
    return t < LAST;
  });
};

/** 13:37. Four figures fall into place, as heavy as they deserve. */
export const leet: Effect = () => {
  const LAST = 2.9;
  const dust: Grain[] = [];
  let landed = 0;
  return play((g, t, dt, { w, h }) => {
    const a = fade(t, LAST, 0.15, 0.4);
    const z = Math.min(h * 0.46, w * 0.27);
    const y = h * 0.62;
    veil(g, w, h, 0.72 * a);
    g.save();
    g.globalAlpha = a;
    g.font = `900 ${z}px Archivo, "Arial Black", sans-serif`;
    g.textAlign = "center";
    [..."1337"].forEach((c, i) => {
      const f = clamp((t - 0.15 - i * 0.17) / 0.26);
      if (!f) return;
      if (f >= 1 && landed <= i) {
        landed = i + 1;
        sound.play("stone");
        for (let q = 0; q < 18; q++) dust.push({ x: w / 2 + (i - 1.5) * z * 0.64 + rnd(-z, z) * 0.3, y: y + 4, vx: rnd(-160, 160), vy: rnd(-160, -10), life: rnd(0.3, 0.8), all: 0.8, size: rnd(0.8, 2.4), color: "#8FC9AC" });
      }
      const x = w / 2 + (i - 1.5) * z * 0.64;
      const yy = mix(-z * 0.3, y, easeIn(f)) - (f >= 1 ? Math.abs(Math.sin((t - 0.41 - i * 0.17) * 15)) * z * 0.05 * Math.exp(-(t - 0.41 - i * 0.17) * 7) : 0);
      g.fillStyle = "#1D4536";
      g.fillText(c, x + z * 0.03, yy + z * 0.03);
      g.fillStyle = "#8FC9AC";
      g.fillText(c, x, yy);
    });
    // The lines of a screen that no longer exists.
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "rgb(0 0 0 / .5)";
    for (let q = (t * 40) % 6; q < h; q += 6) g.fillRect(0, q, w, 1.6);
    g.restore();
    grains(g, dust, dt, { fall: 500, drag: 1 });
    return t < LAST;
  });
};

/* ── The sky ── */

let face: { key: string; path: Path2D } | null = null;
const moonFace = (phase: number) => {
  const key = phase.toFixed(3);
  if (face?.key !== key) face = { key, path: new Path2D(moonEngraving(phase, 96)) };
  return face.path;
};
function disc(g: G, x: number, y: number, r: number, phase: number, tone: string, glow: string) {
  const l = g.createRadialGradient(x, y, r * 0.8, x, y, r * 2.6);
  l.addColorStop(0, `rgb(${glow} / .32)`);
  l.addColorStop(1, `rgb(${glow} / 0)`);
  g.fillStyle = l;
  g.fillRect(x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
  g.save();
  g.translate(x - r, y - r);
  g.scale(r / 100, r / 100);
  g.fillStyle = "#121014";
  g.beginPath();
  g.arc(100, 100, 100, 0, 7);
  g.fill();
  g.fillStyle = tone;
  g.fill(moonFace(phase));
  g.restore();
}
/** She rises now, over there: she rises here too. */
export const moonrise =
  (phase: number): Effect =>
  () => {
    const LAST = 5.4;
    return play((g, t, _dt, { w, h }) => {
      const a = fade(t, LAST, 0.7, 0.9);
      const r = Math.min(w * 0.3, h * 0.24);
      const up = easeInOut(t / 4.2);
      const y = h + r * 1.1 - (h * 0.46 + r) * up;
      const l = g.createLinearGradient(0, h * 0.3, 0, h);
      l.addColorStop(0, "rgb(10 8 14 / 0)");
      l.addColorStop(1, `rgb(46 20 16 / ${0.94 * a})`);
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
      g.save();
      g.globalAlpha = a;
      // Orange at the horizon, ivory once she is out of it.
      const c = [mix(224, 247, up), mix(112, 238, up), mix(58, 220, up)].map(Math.round).join(" ");
      disc(g, w * 0.5, y, r, phase, `rgb(${c})`, c);
      g.fillStyle = "#070609";
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 14) g.lineTo(x, h - 46 - Math.sin(x * 0.006) * 22 - Math.sin(x * 0.019 + 1) * 9 - (x % 42 ? 0 : 15));
      g.lineTo(w, h);
      g.fill();
      g.restore();
      return t < LAST;
    });
  };
export const MOONRISE_MS = 5400;

/** The night of the Perseids: they all leave from the same corner of the sky. */
export const perseids: Effect = () => {
  const LAST = 5.6;
  const list = Array.from({ length: 30 }, (_, i) => ({ d: 0.2 + i * 0.16 + rnd(0, 0.12), a: rnd(0.15, 1.75), r: rnd(0.1, 0.7), l: rnd(0.3, 0.6), z: i % 5 === 3 ? 4.5 : rnd(1.6, 2.8) }));
  return play((g, t, _dt, { w, h }) => {
    const a = fade(t, LAST, 0.6, 0.8);
    veil(g, w, h, 0.7 * a);
    const [ox, oy] = [w * 0.86, -h * 0.08];
    const far = Math.hypot(w, h);
    g.lineCap = "round";
    for (const q of list) {
      const f = (t - q.d) / 0.85;
      if (f <= 0 || f >= 1) continue;
      const an = Math.PI * 0.5 + q.a * 0.75;
      const head = far * (q.r + q.l * easeOut(f));
      const tail = Math.max(far * q.r, head - far * 0.24 * Math.sin(Math.min(1, f + 0.12) * Math.PI));
      const [x1, y1, x0, y0] = [ox + Math.cos(an) * head, oy + Math.sin(an) * head, ox + Math.cos(an) * tail, oy + Math.sin(an) * tail];
      const l = g.createLinearGradient(x0, y0, x1, y1);
      l.addColorStop(0, "rgb(185 198 236 / 0)");
      l.addColorStop(1, `rgb(247 243 236 / ${(1 - f ** 3) * a})`);
      g.strokeStyle = l;
      g.lineWidth = q.z;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      g.fillStyle = `rgb(247 243 236 / ${(1 - f ** 3) * a})`;
      g.beginPath();
      g.arc(x1, y1, q.z * 1.1, 0, 7);
      g.fill();
    }
    return t < LAST;
  });
};
export const PERSEIDS_MS = 5600;

/** The shadow of the Earth goes over her: what is really happening outside. */
export const redMoon: Effect = () => {
  const LAST = 6.4;
  return play((g, t, _dt, { w, h }) => {
    const a = fade(t, LAST, 0.7, 0.9);
    const R = Math.min(w * 0.36, h * 0.32);
    const [x, y] = [w / 2, h * 0.45];
    veil(g, w, h, 0.9 * a);
    g.save();
    g.globalAlpha = a;
    disc(g, x, y, R, 0.5, IVORY, "185 198 236");
    const f = easeInOut(clamp((t - 0.6) / 4.2));
    const sx = x - R * 3.9 * (1 - f);
    g.beginPath();
    g.arc(x, y, R * 1.004, 0, 7);
    g.clip();
    const l = g.createRadialGradient(sx, y + R * 0.15, R * 1.9, sx, y + R * 0.15, R * 2.75);
    l.addColorStop(0, "rgb(20 4 6 / .96)");
    l.addColorStop(0.78, "rgb(28 6 8 / .92)");
    l.addColorStop(1, "rgb(28 6 8 / 0)");
    g.fillStyle = l;
    g.fillRect(x - R, y - R, R * 2, R * 2);
    // Once she is all inside, the light of every dusk on Earth.
    const red = clamp((t - 3.6) / 1.3);
    if (red > 0) {
      g.globalAlpha = a * red;
      g.save();
      g.translate(x - R, y - R);
      g.scale(R / 100, R / 100);
      g.fillStyle = "#C2402C";
      g.fill(moonFace(0.5));
      g.restore();
    }
    g.restore();
    return t < LAST;
  });
};
export const RED_MOON_MS = 6400;

/** As much night as day: two halves, and what hangs between them. */
export const equinox: Effect = () => {
  const LAST = 3.6;
  return play((g, t, _dt, { w, h }) => {
    const a = fade(t, LAST, 0.35, 0.5);
    const open = easeInOut(t / 0.9);
    const R = Math.min(w, h) * 0.24;
    const [x, y] = [w / 2, h / 2];
    g.fillStyle = `rgb(6 6 8 / ${0.94 * a})`;
    g.fillRect(x - (w / 2) * open, 0, (w / 2) * open, h);
    g.fillStyle = `rgb(242 237 227 / ${0.94 * a})`;
    g.fillRect(x, 0, (w / 2) * open, h);
    g.save();
    g.globalAlpha = a;
    g.translate(x, y);
    // The balance hesitates, and settles level.
    g.rotate(Math.sin(t * 5.4) * 0.34 * Math.exp(-t * 1.7));
    const draw = (m: 1 | -1, tone: string, line: string) => {
      g.save();
      g.beginPath();
      g.rect(m > 0 ? 0 : -w, -h, w, h * 2);
      g.clip();
      g.fillStyle = tone;
      g.beginPath();
      g.arc(0, 0, Math.max(0, R * easeBack(t / 0.7)), 0, 7);
      g.fill();
      g.strokeStyle = line;
      g.lineWidth = 1.4;
      g.beginPath();
      for (let i = 0; i < 48; i++) {
        const q = (i / 48) * 6.283;
        const long = R * (i % 2 ? 1.12 : 1.26);
        g.moveTo(Math.cos(q) * R * 1.05, Math.sin(q) * R * 1.05);
        g.lineTo(Math.cos(q) * long, Math.sin(q) * long);
      }
      g.stroke();
      g.restore();
    };
    draw(-1, IVORY, IVORY);
    draw(1, "#0E0E10", "#0E0E10");
    g.restore();
    return t < LAST;
  });
};

const PI = "3141592653589793238462643383279502884197169399375105820974944592307816406286";
/** Its own figures, around what it measures. */
export const circle: Effect = () => {
  const LAST = 3.6;
  return play((g, t, _dt, { w, h }) => {
    const a = fade(t, LAST, 0.25, 0.5);
    veil(g, w, h, 0.8 * a);
    const R = Math.min(w, h) * 0.34;
    g.save();
    g.globalAlpha = a;
    g.translate(w / 2, h / 2);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const run = easeInOut(t / 1.9);
    [...PI].forEach((c, i) => {
      const f = i / PI.length;
      if (f > run) return;
      const q = f * 6.283 - Math.PI / 2;
      g.save();
      g.rotate(q + Math.PI / 2);
      g.font = `${i === 0 ? 900 : 760} ${R * (i === 0 ? 0.2 : 0.105)}px Archivo, sans-serif`;
      g.fillStyle = i === 0 ? RED : IVORY;
      g.fillText(c + (i === 0 ? (getPrefs().lang === "fr" ? "," : ".") : ""), 0, -R);
      g.restore();
    });
    g.strokeStyle = IVORY;
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(0, 0, R * 0.84, -Math.PI / 2, -Math.PI / 2 + run * 6.283);
    g.stroke();
    g.strokeStyle = RED;
    g.lineWidth = 3;
    const d = easeOut((t - 0.5) / 0.7) * R * 0.84;
    g.beginPath();
    g.moveTo(-d, 0);
    g.lineTo(d, 0);
    g.stroke();
    g.restore();
    return t < LAST;
  });
};
