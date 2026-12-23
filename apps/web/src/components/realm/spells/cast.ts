import type { RpgStat } from "@nocturne/shared";
import type { Spot } from "../moments";
import { MAGIC } from "../palette";
import { clamp, easeBack, easeIn, easeInOut, easeOut, grains, mix, play, type Grain } from "../stage";
import { ball, cutPlate, polar, rnd, shape, type P } from "./ink";

/**
 * The four spells. Each is born on the seal, folds itself into one bright thing, and that thing
 * flies to where the essence is kept. Strokes, never a glow: they are drawn on the page.
 */
export interface Cast {
  stat: RpgStat;
  from: Spot;
  to: () => Spot;
  /** 0 to 1; may still change while the spell is forming (the server says how much it was worth). */
  power: number;
  /** Many at once: only the flight. */
  light?: boolean;
  hit?: () => void;
}

/** A drawing kept: the anvil and the tower are engraved once. */
const kept = new Map<string, HTMLCanvasElement>();
function sprite(key: string, size: number, draw: (g: CanvasRenderingContext2D) => void) {
  let c = kept.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = size * 3;
    const g = c.getContext("2d")!;
    g.scale(3, 3);
    draw(g);
    kept.set(key, c);
  }
  return c;
}

/** Line of a drawing traced up to `f` of its length, its head brighter than what is behind. */
function trace(g: CanvasRenderingContext2D, pts: P[], f: number, body: string, head: string, w: number) {
  if (f <= 0) return;
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  let left = len * Math.min(1, f);
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  let x = pts[0]![0];
  let y = pts[0]![1];
  for (let i = 1; i < pts.length && left > 0; i++) {
    const [a, b] = pts[i]!;
    const [c, d] = pts[i - 1]!;
    const l = Math.hypot(a - c, b - d);
    const q = Math.min(1, left / (l || 1));
    x = c + (a - c) * q;
    y = d + (b - d) * q;
    g.lineTo(x, y);
    left -= l;
  }
  g.strokeStyle = body;
  g.lineWidth = w;
  g.stroke();
  if (f < 1) {
    g.fillStyle = head;
    g.beginPath();
    g.arc(x, y, w * 1.5, 0, 7);
    g.fill();
  }
}

/** Twelve letters of no alphabet, on a 10 × 14 grid. */
const RUNES: P[][] = (
  ["0,14 0,0 8,5 0,9", "0,14 0,0 9,6 9,14", "5,14 5,0 0,5", "0,0 9,14 9,0 0,14", "0,14 0,0 M", "0,0 5,6 10,0 5,6 5,14", "0,14 5,0 10,14 5,8", "0,0 0,14 9,7", "9,0 0,5 9,9 0,14", "5,0 5,14 9,10", "0,4 5,0 10,4 5,8 0,4", "0,0 9,3 0,7 9,11"] as const
).map((s) => s.split(" ").filter((q) => q !== "M").map((q) => q.split(",").map(Number) as P));

const ring = (r: number, from: number, n = 44): P[] => Array.from({ length: n + 1 }, (_, i) => polar([0, 0], from + (i / n) * 6.2832, r));

/** Moonlight: two circles, a star of seven, runes one after the other; then it folds into a point. */
function arcane(g: CanvasRenderingContext2D, t: number, R: number, power: number) {
  const [body, light] = MAGIC.arcana;
  const fold = easeIn((t - 0.46) / 0.2);
  if (fold >= 1) return;
  const f = (a: number, d: number) => easeInOut((t - a) / d);
  g.rotate(-0.5 + t * 0.7 + fold * 2.6);
  g.scale(1 - fold * 0.96, 1 - fold * 0.96);
  g.lineCap = g.lineJoin = "round";
  const w = 1.5 + fold * 2;
  trace(g, ring(R, -1.57), f(0, 0.3), body, light, w);
  trace(g, ring(R * 0.72, 1.57), f(0.06, 0.28), body, light, w * 0.7);
  const n = power > 0.55 ? 7 : 5;
  const star: P[] = Array.from({ length: n + 1 }, (_, i) => polar([0, 0], -1.57 + ((i * (n === 7 ? 3 : 2)) / n) * 6.2832, R * 0.72));
  trace(g, star, f(0.12, 0.32), light, "#FFFFFF", w * 0.8);
  const runes = power > 0.55 ? 12 : 8;
  for (let i = 0; i < runes; i++) {
    const p = f(0.08 + i * 0.022, 0.16);
    if (p <= 0) continue;
    g.save();
    g.rotate((i / runes) * 6.2832);
    g.translate(0, -R * 0.86);
    const k = (R * 0.19) / 14;
    g.scale(k, k);
    g.translate(-5, -7);
    trace(g, RUNES[(i * 5 + 1) % RUNES.length]!, p, light, "#FFFFFF", 1.9);
    g.restore();
  }
}

/** The anvil and its hammer; sparks are thrown by the caller at each blow. */
function forge(g: CanvasRenderingContext2D, t: number, R: number, blows: number[]) {
  const up = easeOut(t / 0.12);
  const out = clamp((t - 0.5) / 0.16);
  if (out >= 1) return;
  g.globalAlpha = up * (1 - out);
  const hit = blows.find((b) => t >= b && t < b + 0.09);
  const jolt = hit !== undefined ? Math.sin(((t - hit) / 0.09) * 3.14) * 1.8 : 0;
  const anvil = sprite("anvil", 100, (c) => {
    cutPlate(c, shape([[4, 36, 0], [26, 33, 0], [28, 28, 0], [92, 28, 0], [92, 40, 0], [70, 52], [62, 62], [66, 72, 0], [78, 80, 0], [78, 88, 0], [28, 88, 0], [28, 80, 0], [40, 72, 0], [44, 62], [34, 52], [14, 46]]), { box: [2, 26, 94, 90], tone: ball(66, 42, 46, 44), angle: 0.05, gap: 3.3, rim: 1.6 });
  });
  const s = R * 1.7;
  g.drawImage(anvil, -s * 0.55, -s * 0.28 + jolt + (1 - up) * 8, s, s);
  // The hammer: raised, let go, bounces.
  const next = blows.findIndex((b) => t < b + 0.05);
  const b = blows[next < 0 ? blows.length - 1 : next]!;
  const q = t < b ? easeIn(clamp((t - (b - 0.15)) / 0.15)) : 1;
  const a = mix(1.25, 0, q) + (t > b ? 0.62 * easeOut((t - b) / 0.16) : 0);
  g.translate(s * 0.78, -s * 0.04 + jolt);
  g.rotate(a);
  const hammer = sprite("hammer", 100, (c) => {
    cutPlate(c, shape([[24, 47, 0], [96, 45, 0], [96, 54, 0], [24, 53, 0]]), { box: [22, 44, 98, 55], tone: () => 0.5, angle: 0, gap: 3, line: "#CFC9BE", rim: 1.2 });
    cutPlate(c, shape([[6, 30, 0], [28, 30, 0], [30, 66, 0], [26, 72, 0], [8, 72, 0], [4, 66, 0]]), { box: [2, 28, 32, 74], tone: ball(20, 46, 20, 28), angle: 0.05, gap: 3, rim: 1.5 });
  });
  g.drawImage(hammer, -s * 0.8, -s * 0.6, s * 0.84, s * 0.84);
}

/** A tower comes up from the page; stone rings run away from its foot; its banner opens. */
function dominion(g: CanvasRenderingContext2D, t: number, R: number, power: number) {
  const [body, light] = MAGIC.dominion;
  const out = clamp((t - 0.52) / 0.16);
  // Rings of cut stone, seen from above and aside.
  const rings = power > 0.55 ? 3 : 2;
  for (let i = 0; i < rings; i++) {
    const f = clamp((t - 0.08 - i * 0.09) / 0.5);
    if (f <= 0 || f >= 1) continue;
    const r = R * (0.35 + 1.35 * easeOut(f));
    g.globalAlpha = (1 - f) ** 0.8;
    g.strokeStyle = i ? body : light;
    g.lineWidth = 1 + 4.5 * (1 - f);
    const n = 14;
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.2832 + i * 0.2;
      g.beginPath();
      g.ellipse(0, R * 0.55 + Math.sin(j * 3) * 1.2, r, r * 0.3, 0, a, a + (6.2832 / n) * 0.8);
      g.stroke();
    }
  }
  if (out >= 1) return;
  const up = easeBack(t / 0.26);
  const h = R * 1.75;
  g.globalAlpha = 1 - out;
  g.save();
  g.beginPath();
  g.rect(-R * 1.6, -h * 1.4, R * 3.2, h * 1.4 + R * 0.62);
  g.clip();
  g.translate(0, (1 - up) * h + out * 10);
  const tower = sprite("tower", 120, (c) => {
    const p = shape([[34, 118, 0], [39, 44, 0], [32, 38, 0], [32, 16, 0], [42, 16, 0], [42, 24, 0], [51, 24, 0], [51, 16, 0], [69, 16, 0], [69, 24, 0], [78, 24, 0], [78, 16, 0], [88, 16, 0], [88, 38, 0], [81, 44, 0], [86, 118, 0]]);
    const vol = ball(72, 66, 34, 80);
    cutPlate(c, p, { box: [30, 14, 90, 120], tone: (x, y) => vol(x, y) * (Math.floor(y / 9) % 2 ? 1 : 0.72), angle: 0, gap: 3, rim: 1.6 });
    c.fillStyle = "#0E0E10";
    c.fill(shape([[55, 96, 0], [55, 76], [60, 69], [65, 76], [65, 96, 0]]));
    c.fillRect(58, 48, 4, 12);
  });
  g.drawImage(tower, -h * 0.5, R * 0.6 - h, h, h);
  // The banner, crimson, opening from its pole.
  const b = easeOut((t - 0.2) / 0.22);
  if (b > 0) {
    const y0 = R * 0.6 - h * 0.87;
    g.strokeStyle = light;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(0, y0 + 4);
    g.lineTo(0, y0 - R * 0.62);
    g.stroke();
    pennant(g, 0, y0 - R * 0.6, R * 0.85 * b, R * 0.34, t);
  }
  g.restore();
}
/** A flag flowing to the left of its pole. */
function pennant(g: CanvasRenderingContext2D, x: number, y: number, len: number, h: number, t: number) {
  const n = 8;
  const up: P[] = [];
  const down: P[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const w = Math.sin(f * 5 - t * 16) * h * 0.17 * f;
    up.push([x - len * f, y + w]);
    down.push([x - len * (f > 0.95 ? 0.78 : f), y + w + h * (f > 0.95 ? 0.5 : 1 - f * 0.12)]);
  }
  g.beginPath();
  up.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  const tail = down[n]!;
  g.lineTo(tail[0], tail[1]);
  g.lineTo(x - len, up[n]![1] + h * 0.88);
  for (let i = n - 1; i >= 0; i--) g.lineTo(down[i]![0], down[i]![1]);
  g.closePath();
  g.fillStyle = "#D7263D";
  g.fill();
  g.strokeStyle = "#7C1423";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 1; i < n; i++) (g.moveTo(up[i]![0], up[i]![1] + 1), g.lineTo(up[i]![0] - 1, up[i]![1] + h * 0.9 * (0.4 + 0.6 * Math.abs(Math.sin(i * 1.3 - t * 8)))));
  g.stroke();
}

const drop = (g: CanvasRenderingContext2D, x: number, y: number, r: number, stretch: number) => {
  g.beginPath();
  g.moveTo(x, y - r * (1.7 + stretch));
  g.bezierCurveTo(x + r * 0.35, y - r * 0.9, x + r, y - r * 0.4, x + r, y + r * 0.15);
  g.arc(x, y + r * 0.15, r, 0, Math.PI);
  g.bezierCurveTo(x - r, y - r * 0.4, x - r * 0.35, y - r * 0.9, x, y - r * (1.7 + stretch));
  g.closePath();
  g.fillStyle = "#D7263D";
  g.fill();
  g.strokeStyle = "#F59AA6";
  g.lineWidth = Math.max(1, r * 0.16);
  g.lineCap = "round";
  g.beginPath();
  g.arc(x, y + r * 0.1, r * 0.62, -0.7, 0.5);
  g.stroke();
};
/** A drop falls; where it lands, a heart beats twice. */
function vitality(g: CanvasRenderingContext2D, t: number, R: number, power: number) {
  const [body, light] = MAGIC.vitality;
  const land = 0.2;
  const ground = R * 0.1;
  if (t < land) {
    const f = t / land;
    drop(g, 0, ground - (1 - f * f) * R * 2.1, R * 0.23 * easeOut(f * 3), f * 1.4);
    return;
  }
  const u = t - land;
  // The crown of the splash.
  const c = clamp(u / 0.3);
  if (c < 1) {
    g.strokeStyle = body;
    g.lineCap = "round";
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + ((i + 0.5) / 9) * Math.PI;
      const d = R * (0.2 + 0.75 * easeOut(c)) * (0.75 + 0.4 * rnd(i));
      const x = Math.cos(a) * d;
      const y = ground + Math.sin(a) * d * 0.95 + c * c * R * 0.95;
      g.globalAlpha = 1 - c * c;
      g.lineWidth = R * 0.085 * (1 - c * 0.6);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - Math.cos(a) * R * 0.2 * (1 - c), y - Math.sin(a) * R * 0.24 * (1 - c));
      g.stroke();
    }
  }
  // Two beats, each a ring that swells in the middle of its line.
  for (const [i, at] of [0, 0.15].entries()) {
    const f = clamp((u - at) / 0.48);
    if (f <= 0 || f >= 1) continue;
    const r = R * (0.25 + (i ? 1.45 : 1.05) * (0.8 + 0.4 * power) * easeOut(f));
    g.globalAlpha = (1 - f) ** 1.2;
    g.strokeStyle = i ? light : body;
    g.lineWidth = 0.8 + 3.6 * (1 - f);
    g.beginPath();
    g.ellipse(0, ground, r, r * 0.92, 0, 0, 7);
    g.stroke();
  }
  // And the line a heart writes, running through it.
  const q = easeInOut((u - 0.03) / 0.34);
  const w = R * (1.5 + 0.5 * power);
  const beat: P[] = [[-1, 0], [-0.42, 0], [-0.34, -0.16], [-0.26, 0], [-0.16, 0], [-0.1, 0.2], [0, -0.95], [0.1, 0.52], [0.17, 0], [0.32, 0], [0.42, -0.24], [0.52, 0], [1, 0]];
  g.globalAlpha = 1 - clamp((u - 0.32) / 0.16);
  g.lineJoin = g.lineCap = "round";
  if (g.globalAlpha > 0) trace(g, beat.map(([a, b]) => [a * w, ground + b * R * 0.8] as P), q, light, "#FFFFFF", 1.8);
}

/** What the spell has become while it flies. */
function seed(g: CanvasRenderingContext2D, stat: RpgStat, x: number, y: number, a: number, r: number, t: number) {
  const [body, light] = MAGIC[stat];
  g.save();
  g.translate(x, y);
  if (stat === "vitality") (g.rotate(a - Math.PI / 2 + Math.PI), drop(g, 0, 0, r * 0.95, 0.5));
  else if (stat === "dominion") (g.rotate(a), pennant(g, r, -r * 0.8, r * 3.4, r * 1.6, t));
  else {
    // A star of four points for the moon, a splinter of iron for the forge.
    g.rotate(stat === "arcana" ? t * 7 : a);
    g.beginPath();
    const n = 4;
    for (let i = 0; i < n * 2; i++) {
      const q = i % 2 ? 0.34 : stat === "forge" && i % 4 === 2 ? 0.5 : 1;
      const p = polar([0, 0], (i / (n * 2)) * 6.2832, r * 1.7 * q);
      g[i ? "lineTo" : "moveTo"](p[0], p[1]);
    }
    g.closePath();
    g.fillStyle = light;
    g.fill();
    g.strokeStyle = body;
    g.lineWidth = 1;
    g.stroke();
  }
  g.restore();
}

/** Seconds before the seed leaves. */
const FORM = 0.58;

export function cast(c: Cast): () => void {
  const [body, light] = MAGIC[c.stat];
  const form = c.light ? 0 : FORM;
  const sparks: Grain[] = [];
  const trail: P[] = [];
  let struck = 0;
  let landed = -1;
  let bow = 0;
  return play((g, t, dt) => {
    const big = clamp(c.power);
    const R = mix(24, 46, big);
    if (t < form + 0.14 && !c.light) {
      g.save();
      g.translate(c.from.x, c.from.y);
      if (c.stat === "arcana") arcane(g, t, R, big);
      else if (c.stat === "dominion") dominion(g, t, R, big);
      else if (c.stat === "vitality") vitality(g, t, R, big);
      else {
        const blows = big > 0.5 ? [0.16, 0.4] : [0.2];
        forge(g, t, R, blows);
        while (struck < blows.length && t >= blows[struck]!) {
          const n = Math.round(mix(12, 30, big));
          for (let i = 0; i < n; i++) {
            const a = -Math.PI * (0.08 + 0.84 * Math.random());
            const v = 90 + Math.random() * mix(190, 300, big);
            const l = 0.45 + Math.random() * 0.7;
            sparks.push({ x: c.from.x + R * 0.1, y: c.from.y + R * 0.02, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: l, all: l, size: 0.8 + Math.random() * 1.5, color: Math.random() < 0.4 ? light : body });
          }
          struck++;
        }
      }
      g.restore();
    }
    // Iron falls, and bounces on the ground the anvil stands on.
    if (sparks.length) {
      const floor = c.from.y + R * 1.05;
      let any = false;
      g.save();
      g.lineCap = "round";
      for (const p of sparks) {
        if ((p.life -= dt) <= 0) continue;
        any = true;
        p.vy += 900 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > floor && p.vy > 0) ((p.y = floor), (p.vy *= -0.42), (p.vx *= 0.7));
        g.globalAlpha = Math.min(1, (p.life / p.all) * 1.6);
        g.strokeStyle = p.color;
        g.lineWidth = p.size;
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
        g.stroke();
      }
      g.restore();
      if (!any) sparks.length = 0;
    }

    // The flight.
    const to = c.to();
    const far = Math.hypot(to.x - c.from.x, to.y - c.from.y);
    const time = clamp(far / 1900, 0.26, 0.52);
    const f = (t - form) / time;
    if (f > 0 && landed < 0) {
      bow ||= (c.from.x < to.x ? -1 : 1) * Math.min(120, far * 0.24);
      const e = f < 1 ? 0.35 * f + 0.65 * f * f : 1;
      const nx = -(to.y - c.from.y) / (far || 1);
      const ny = (to.x - c.from.x) / (far || 1);
      const cx = (c.from.x + to.x) / 2 + nx * bow;
      const cy = (c.from.y + to.y) / 2 + ny * bow;
      const x = (1 - e) ** 2 * c.from.x + 2 * e * (1 - e) * cx + e * e * to.x;
      const y = (1 - e) ** 2 * c.from.y + 2 * e * (1 - e) * cy + e * e * to.y;
      trail.push([x, y]);
      if (trail.length > 13) trail.shift();
      const prev = trail[Math.max(0, trail.length - 3)]!;
      const a = Math.atan2(y - prev[1], x - prev[0]);
      ribbon(g, trail, mix(2.6, 5.2, big), body);
      ribbon(g, trail.slice(-7), mix(1.2, 2.4, big), light);
      if (f < 1) seed(g, c.stat, x, y, a, mix(4, 7.5, big), t);
      if (f >= 1) {
        landed = t;
        c.hit?.();
      }
    }
    if (landed >= 0) {
      // Taken in: a ring closing on it, short rays leaving.
      const q = (t - landed) / 0.34;
      if (q < 1) {
        const r = mix(13, 24, big);
        g.save();
        g.translate(to.x, to.y);
        g.strokeStyle = light;
        g.lineCap = "round";
        g.globalAlpha = 1 - q;
        const n = 10;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.2832 + 0.3;
          const p1 = polar([0, 0], a, r * (0.7 + 0.9 * easeOut(q)));
          const p2 = polar([0, 0], a, r * (0.7 + 1.25 * easeOut(q * 1.35)));
          g.lineWidth = (i % 2 ? 1.4 : 2.4) * (1 - q * 0.6);
          g.beginPath();
          g.moveTo(p1[0], p1[1]);
          g.lineTo(p2[0], p2[1]);
          g.stroke();
        }
        g.strokeStyle = body;
        g.lineWidth = 2.5 * (1 - q);
        g.beginPath();
        g.arc(0, 0, r * (0.7 + 0.5 * easeOut(q)), 0, 7);
        g.stroke();
        g.restore();
        return true;
      }
      return sparks.length > 0;
    }
    return true;
  });
}

/** The tail of a comet: wide at its head, nothing at its end. */
function ribbon(g: CanvasRenderingContext2D, pts: P[], w: number, color: string) {
  if (pts.length < 3) return;
  const up: P[] = [];
  const down: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = (w * i) / (pts.length - 1);
    up.push([pts[i]![0] - ((b[1] - a[1]) / l) * k, pts[i]![1] + ((b[0] - a[0]) / l) * k]);
    down.push([pts[i]![0] + ((b[1] - a[1]) / l) * k, pts[i]![1] - ((b[0] - a[0]) / l) * k]);
  }
  g.beginPath();
  up.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  for (let i = down.length - 1; i >= 0; i--) g.lineTo(down[i]![0], down[i]![1]);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** Taken back: the essence leaves the gauge and comes home, and the wax breaks in five. */
export function uncast(stat: RpgStat | undefined, at: Spot, from: Spot) {
  const [body, light] = stat ? MAGIC[stat] : ["#9A958D", "#CFC9BE"];
  const trail: P[] = [];
  const bits: Grain[] = [];
  return play((g, t, dt) => {
    // The wax goes at once: it is what was touched.
    if (!bits.length)
      for (let i = 0; i < 9; i++) {
        const a = rnd(i * 3 + at.x) * 6.28;
        const l = 0.32 + 0.24 * rnd(i);
        bits.push({ x: at.x + Math.cos(a) * 7, y: at.y + Math.sin(a) * 7, vx: Math.cos(a) * 70, vy: Math.sin(a) * 60 - 60, life: l, all: l, size: 1.4 + 2 * rnd(i * 5), color: i % 3 ? "#B01E32" : "#7C1423" });
      }
    const any = grains(g, bits, dt, { fall: 620 });
    const f = clamp(t / 0.34);
    if (f < 1) {
      const e = easeInOut(f);
      const x = mix(from.x, at.x, e);
      const y = mix(from.y, at.y, e) - Math.sin(e * 3.14) * 34;
      trail.push([x, y]);
      if (trail.length > 9) trail.shift();
      g.globalAlpha = 0.75 * (1 - f * 0.4);
      ribbon(g, trail, 2.6, body);
      g.fillStyle = light;
      g.beginPath();
      g.arc(x, y, 2.6, 0, 7);
      g.fill();
    }
    return f < 1 || any;
  });
}
