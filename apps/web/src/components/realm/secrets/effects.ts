import { moonEngraving } from "../../Etching";
import { sound } from "../../../lib/sound";
import { clamp, easeBack, easeIn, easeInOut, easeOut, grains, mix, play, type Grain } from "../stage";
import { KNIGHT } from "./art/hidden";

/**
 * What crosses the window when somebody finds the right word. Everything is drawn on the common stage
 * (../stage.ts), lasts under three seconds and takes no click.
 */
type G = CanvasRenderingContext2D;
/** Plays it; `quiet` in s. Returns what stops it. */
export type Effect = () => () => void;

const IVORY = "#F2EDE3";
const INK = "#0A0A0C";
const COAL = "#1B1B20";
const RED = "#D7263D";
const BLOOD = "#7C1423";
const BONE = "#D6CDBB";
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** In at the beginning, out at the end. */
const fade = (t: number, all: number, i = 0.25, o = 0.4) => clamp(t / i) * clamp((all - t) / o);

/** A plate cut like the relics: ink, hatched away from the light, an ivory edge on the other side. */
function plate(g: G, d: Path2D, tone: string, box: [number, number, number, number], { hatch = 0.55, rim = 1.1, gap = 3 } = {}) {
  const [x, y, w, h] = box;
  g.fillStyle = tone;
  g.fill(d);
  g.save();
  g.clip(d);
  if (hatch) {
    g.strokeStyle = "#08080A";
    g.lineWidth = gap * 0.42;
    g.beginPath();
    for (let i = x + w * hatch; i < x + w + h; i += gap) (g.moveTo(i, y), g.lineTo(i - h * 0.7, y + h));
    g.stroke();
  }
  g.translate(rim * 0.7, rim * 0.6);
  g.strokeStyle = IVORY;
  g.lineWidth = rim;
  g.stroke(d);
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = rim;
  g.stroke(d);
}

/* ── The crimson knight ── */

const head = new Path2D(KNIGHT.head);
const mane = new Path2D(KNIGHT.mane);
const base = new Path2D(KNIGHT.base);
const cuts = new Path2D("M50 56C56 54 62 48 64 40M22 58C25 60 27 60 29 58M42 23C46 27 50 28 54 27M25 98L95 98M23 106L97 106");
function knight(g: G) {
  plate(g, head, RED, [14, 8, 80, 80], { hatch: 0.75, rim: 1.4 });
  plate(g, mane, BLOOD, [54, 17, 40, 70], { hatch: 0.4, rim: 1.4 });
  plate(g, base, BLOOD, [22, 88, 76, 24], { hatch: 0.7, rim: 1.4 });
  g.strokeStyle = "rgb(242 237 227 / .7)";
  g.lineWidth = 1.1;
  g.stroke(cuts);
  g.fillStyle = BONE;
  g.beginPath();
  g.arc(43, 38, 2.9, 0, 7);
  g.fill();
}
/** In L-shaped jumps, of course: two squares, then one aside. */
export const gambit: Effect = () => {
  const c = clamp(innerWidth / 11, 56, 118);
  const rows = Math.floor((innerHeight * 0.72) / c);
  let [x, y] = [-1, Math.min(rows - 1, 3)];
  const path: [number, number][] = [[x, y]];
  const long = [1, -1, 1, 1, -1, 1, -1, 1, -1, 1];
  while (x * c < innerWidth + c) {
    const wide = path.length % 3 !== 2;
    let dy = (wide ? 1 : 2) * long[path.length % long.length]!;
    if (y + dy < 1 || y + dy >= rows) dy = -dy;
    ((x += wide ? 2 : 1), (y += dy));
    path.push([x, y]);
  }
  const step = Math.min(0.42, 2.75 / (path.length - 1));
  const top = innerHeight * 0.14;
  const dust: Grain[] = [];
  let landed = 0;
  return play((g, t, dt) => {
    // The first frame can be dated just before the start.
    const i = Math.max(0, Math.min(path.length - 2, Math.floor(t / step)));
    const f = clamp((t - i * step) / (step * 0.78));
    const [a, b] = [path[i]!, path[i + 1]!];
    // The squares of the L, cut in the page, and the ones already taken, fading.
    path.slice(1).forEach(([px, py], k) => {
      const age = t - (k + 0.8) * step;
      if (age < -step || age > 1) return;
      const al = age < 0 ? 0.35 : 1 - age;
      const sx = px * c;
      const sy = top + py * c;
      g.save();
      g.globalAlpha = al * 0.8;
      g.strokeStyle = IVORY;
      g.lineWidth = 1;
      g.strokeRect(sx, sy, c, c);
      if (age >= 0) {
        g.beginPath();
        g.rect(sx, sy, c, c);
        g.clip();
        g.strokeStyle = RED;
        g.lineWidth = 1.4;
        g.beginPath();
        for (let q = -c; q < c; q += 7) (g.moveTo(sx + q, sy + c), g.lineTo(sx + q + c, sy));
        g.stroke();
      }
      g.restore();
    });
    const wide = Math.abs(b[0] - a[0]) === 2;
    // Two squares, then one: the corner of the L shows in the flight.
    const long2 = easeInOut(f / 0.66);
    const side = easeInOut((f - 0.5) / 0.5);
    const cx = (mix(a[0], b[0], wide ? long2 : side) + 0.5) * c;
    const cy = top + (mix(a[1], b[1], wide ? side : long2) + 1) * c;
    const up = Math.sin(Math.PI * clamp(f)) * c * 0.62;
    const rest = clamp((t - i * step - step * 0.78) / (step * 0.22));
    const squash = f >= 1 ? 1 - Math.sin(rest * Math.PI) * 0.1 : 1 + Math.sin(f * Math.PI) * 0.05;
    if (f >= 1 && landed <= i) {
      landed = i + 1;
      sound.play("stone");
      for (let k = 0; k < 10; k++) dust.push({ x: cx + rnd(-c, c) * 0.35, y: cy - 4, vx: rnd(-90, 90), vy: rnd(-50, -5), life: rnd(0.25, 0.6), all: 0.6, size: rnd(0.8, 2), color: BONE });
    }
    grains(g, dust, dt, { fall: 160, drag: 3 });
    g.globalAlpha = 0.5 * (1 - up / c);
    g.fillStyle = "#000";
    g.beginPath();
    g.ellipse(cx, cy - c * 0.06, c * 0.34, c * 0.08, 0, 0, 7);
    g.fill();
    g.globalAlpha = 1;
    g.translate(cx, cy - up - c * 0.06);
    g.rotate((wide ? 1 : 0.5) * Math.sin(Math.PI * f) * 0.16);
    const k = (c * 0.92) / 112;
    // It looks where it goes: to the right.
    g.scale(-k / Math.sqrt(squash), k * squash);
    g.translate(-60, -112);
    knight(g);
    return t < step * (path.length - 1) + 0.05;
  });
};

/* ── Bats ── */

/** One bat, wings open by `s`, at the beat `b` (radians). */
export function bat(g: G, x: number, y: number, s: number, b: number, tilt: number) {
  const up = Math.sin(b);
  g.save();
  g.translate(x, y + up * s * 0.12);
  g.rotate(tilt);
  const p = new Path2D();
  for (const m of [-1, 1]) {
    const tip = [m * s, -up * s * 0.62] as const;
    const wrist = [m * s * 0.5, -s * 0.3 - up * s * 0.5] as const;
    p.moveTo(0, -s * 0.12);
    p.quadraticCurveTo(m * s * 0.22, -s * 0.12, wrist[0], wrist[1]);
    p.quadraticCurveTo(m * s * 0.86, wrist[1] * 0.96, tip[0], tip[1]);
    p.quadraticCurveTo(m * s * 0.78, tip[1] * 0.4 + s * 0.02, m * s * 0.66, s * 0.2 - up * s * 0.2);
    p.quadraticCurveTo(m * s * 0.52, s * 0.02 - up * s * 0.12, m * s * 0.36, s * 0.27 - up * s * 0.08);
    p.quadraticCurveTo(m * s * 0.24, s * 0.08, m * s * 0.1, s * 0.24);
    p.lineTo(0, s * 0.2);
    p.closePath();
  }
  const body = new Path2D();
  body.moveTo(-s * 0.1, -s * 0.12);
  body.lineTo(-s * 0.115, -s * 0.36);
  body.lineTo(-s * 0.02, -s * 0.24);
  body.lineTo(s * 0.02, -s * 0.24);
  body.lineTo(s * 0.115, -s * 0.36);
  body.lineTo(s * 0.1, -s * 0.12);
  body.quadraticCurveTo(s * 0.13, s * 0.12, 0, s * 0.36);
  body.quadraticCurveTo(-s * 0.13, s * 0.12, -s * 0.1, -s * 0.12);
  g.lineJoin = "round";
  g.fillStyle = "#111114";
  g.strokeStyle = "rgb(242 237 227 / .8)";
  g.lineWidth = Math.max(0.6, s * 0.014);
  g.fill(p);
  g.stroke(p);
  if (s > 20) {
    g.globalAlpha *= 0.45;
    g.beginPath();
    for (const m of [-1, 1]) for (const [ex, ey] of [[0.66, 0.2 - up * 0.2], [0.36, 0.27 - up * 0.08]] as const) (g.moveTo(m * s * 0.5, -s * 0.3 - up * s * 0.5), g.lineTo(m * s * ex, s * ey));
    g.stroke();
    g.globalAlpha /= 0.45;
  }
  g.fill(body);
  g.stroke(body);
  if (s > 14) {
    g.fillStyle = RED;
    for (const m of [-1, 1]) (g.beginPath(), g.arc(m * s * 0.045, -s * 0.15, Math.max(0.8, s * 0.022), 0, 7), g.fill());
  }
  g.restore();
}
export const bats: Effect = () => {
  const [w, h] = [innerWidth, innerHeight];
  const flock = Array.from({ length: 32 }, (_, i) => ({ d: (i / 32) * 0.85 + rnd(0, 0.12), y: rnd(0.1, 0.95), e: rnd(-0.55, 0.12), s: i === 9 ? Math.min(120, w * 0.13) : rnd(9, 34), v: rnd(1.25, 1.95), w: rnd(0, 6), f: rnd(16, 25) }));
  flock.sort((a, b) => a.s - b.s);
  sound.play("squeak");
  return play((g, t) => {
    for (const q of flock) {
      const f = (t - q.d) / q.v;
      if (f < 0 || f > 1) continue;
      const x = mix(-0.12 * w, 1.14 * w, f) + Math.sin(t * 3 + q.w) * 18;
      const y = h * (q.y + q.e * f) + Math.sin(t * 4.4 + q.w) * (14 + q.s * 0.4);
      bat(g, x, y, q.s, t * (q.f - q.s * 0.09) + q.w, Math.sin(t * 3 + q.w) * 0.22);
    }
    return t < 2.95;
  });
};

/* ── A window of moonlight on the wall, and who passes in front ── */

const COUNT = new Path2D(
  "M300 330L52 330C54 268 60 226 82 198C92 186 101 178 104 164C98 162 94 156 94 149C88 149 85 144 88 138L80 133C83 129 84 125 82 120L62 113C70 102 80 94 84 80C84 54 102 34 130 34C152 34 166 46 171 64L192 34C192 60 186 84 174 98C174 122 164 142 162 156L206 104C204 150 220 184 244 212C272 246 296 280 300 330Z",
);
const ARM = new Path2D("M92 232C66 214 36 196 4 182L-6 160C28 168 70 178 110 196Z");
function claws(g: G, x: number, y: number, open: number) {
  // Four fingers far too long, and a thumb.
  for (const [a, l] of [[-2.62, 74], [-2.86, 88], [-3.1, 86], [-3.36, 70], [-2.05, 46]] as const) {
    const a1 = a + (1 - open) * 0.25;
    const kx = x + Math.cos(a1) * l * 0.5;
    const ky = y + Math.sin(a1) * l * 0.5;
    const a2 = a1 + mix(1.1, 0.35, open) * (a < -2.4 ? -1 : 1) * 0.8;
    const tx = kx + Math.cos(a2) * l * 0.62;
    const ty = ky + Math.sin(a2) * l * 0.62;
    const n = [Math.sin(a1) * 6.5, -Math.cos(a1) * 6.5] as const;
    g.beginPath();
    g.moveTo(x + n[0], y + n[1]);
    g.quadraticCurveTo(kx + n[0] * 1.15, ky + n[1] * 1.15, tx, ty);
    g.quadraticCurveTo(kx - n[0] * 0.75, ky - n[1] * 0.75, x - n[0], y - n[1]);
    g.fill();
  }
}
/** The light of a tall window thrown on the page: lines, bars, nothing else. Clips to it until the caller restores. */
function windowLight(g: G, x: number, y: number, w: number, h: number, a: number) {
  g.transform(1, 0, -0.16, 1, x + h * 0.16, y);
  const p = new Path2D();
  p.moveTo(0, h);
  p.lineTo(0, h * 0.36);
  p.bezierCurveTo(0, h * 0.2, w * 0.24, h * 0.1, w / 2, 0);
  p.bezierCurveTo(w * 0.76, h * 0.1, w, h * 0.2, w, h * 0.36);
  p.lineTo(w, h);
  p.closePath();
  g.globalAlpha = a;
  g.fillStyle = "rgb(22 22 26 / .94)";
  g.fill(p);
  g.save();
  g.clip(p);
  g.strokeStyle = "#CFC6B4";
  g.lineWidth = 1.5;
  g.beginPath();
  for (let q = 2; q < h; q += 4) (g.moveTo(0, q), g.lineTo(w, q));
  g.stroke();
  // Its bars.
  g.strokeStyle = "#101013";
  g.lineWidth = w * 0.035;
  g.beginPath();
  for (const k of [1 / 3, 2 / 3]) (g.moveTo(w * k, 0), g.lineTo(w * k, h));
  for (const k of [0.36, 0.62, 0.88]) (g.moveTo(0, h * k), g.lineTo(w, h * k));
  g.stroke();
  g.restore();
  g.strokeStyle = "rgb(242 237 227 / .55)";
  g.lineWidth = 1.2;
  g.stroke(p);
  g.clip(p);
}
export const dracula: Effect = () => {
  const LAST = 2.95;
  sound.play("breath");
  return play((g, t, _dt, { w, h }) => {
    const H = Math.min(h * 0.86, w * 1.3);
    const W = H * 0.62;
    g.save();
    windowLight(g, w / 2 - W / 2 - H * 0.08, (h - H) / 2, W, H, fade(t, LAST, 0.3, 0.45));
    const k = (H * 0.98) / 330;
    const up = easeOut((t - 0.25) / 0.9);
    g.translate(W * 0.2 + Math.sin(t * 2.2) * 3, H - 330 * k * up);
    g.scale(k * 0.74, k);
    g.fillStyle = "#08080A";
    g.fill(COUNT);
    // The hand comes after him, as in all the good stories.
    const r = easeOut((t - 0.95) / 0.8);
    g.save();
    g.translate(92, 214);
    g.rotate(mix(-1.15, 0.12, r));
    g.translate(-92, -214);
    if (r > 0) (g.fill(ARM), claws(g, 2, 172, 0.2 + 0.8 * easeInOut((t - 1.4) / 0.7)));
    g.restore();
    // One eye, a second.
    if (t > 1.5 && t < 2.6) {
      g.fillStyle = RED;
      g.beginPath();
      g.ellipse(98, 90, 5, 2.4 * clamp(Math.min(t - 1.5, 2.6 - t) * 8), 0.25, 0, 7);
      g.fill();
    }
    g.restore();
    return t < LAST;
  });
};
/** The shadow that climbs the stairs. */
export const nosferatu: Effect = () => {
  const LAST = 2.95;
  return play((g, t, _dt, { w, h }) => {
    const H = Math.min(h * 0.8, w * 1.05);
    const W = Math.min(w * 0.86, H * 1.05);
    g.save();
    g.translate(0, 0);
    windowLight(g, w / 2 - W / 2 - H * 0.08, (h - H) / 2, W, H, fade(t, LAST, 0.3, 0.45));
    // It goes up without moving its feet, which is the worst of it.
    const f = easeInOut(t / LAST);
    const n = 9;
    const at = (x: number) => H * 0.98 - (x / W) * H * 0.52;
    const x = mix(-W * 0.28, W * 0.74, f);
    const k = (H * 0.62) / 330;
    g.save();
    g.translate(x + W * 0.24, at(x + W * 0.1) - 322 * k + Math.sin(t * 5) * 2);
    g.scale(-k * 0.6, k);
    g.fillStyle = "#08080A";
    g.fill(COUNT);
    g.save();
    g.translate(92, 214);
    g.rotate(0.45 + Math.sin(t * 2) * 0.05);
    g.translate(-92, -214);
    g.fill(ARM);
    claws(g, 2, 172, 0.5 + 0.5 * Math.sin(t * 3.2));
    g.restore();
    g.restore();
    const p = new Path2D();
    p.moveTo(-10, H + 10);
    for (let i = 0; i <= n; i++) (p.lineTo((i * W) / n - W / n, at((i * W) / n)), p.lineTo((i * W) / n, at((i * W) / n)));
    p.lineTo(W + 10, H + 10);
    g.fillStyle = "#0C0C0F";
    g.fill(p);
    g.strokeStyle = IVORY;
    g.lineWidth = 1.2;
    g.stroke(p);
    g.restore();
    return t < LAST;
  });
};

/* ── The hill, the moon, and who is on it ── */

const WOLF = new Path2D(
  "M24 120C22 114 28 110 33 108C33 92 32 80 36 68C38 58 40 52 39 45C34 37 28 27 20 13L15 2C22 3 28 7 33 13C40 16 45 20 48 25L60 21L57 34C66 44 74 58 80 74C90 86 95 102 90 113C98 117 110 115 116 105C120 116 108 124 92 121L56 121C59 116 56 112 51 112C49 106 48 98 46 92C45 101 43 108 43 114C46 118 43 121 38 121Z",
);
let engraved: Path2D | null = null;
function hill(g: G, w: number, h: number, t: number, last: number): { mx: number; my: number; r: number; hx: number; hy: number } {
  const up = easeOut(t / 0.7) * (1 - easeIn((t - last + 0.5) / 0.5));
  const r = Math.min(h * 0.27, w * 0.34);
  const [mx, my] = [w * 0.62, h - r * 0.98 * up + r * 0.35];
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.globalAlpha = clamp(up * 1.6);
  g.translate(mx - r, my - r);
  g.scale(r / 100, r / 100);
  g.fillStyle = "#0C0C0F";
  g.beginPath();
  g.arc(100, 100, 99.5, 0, 7);
  g.fill();
  g.fillStyle = IVORY;
  g.fill((engraved ??= new Path2D(moonEngraving(0.5, 80))));
  g.restore();
  // The hill: a long back of ink, grass cut on its edge.
  const top = (x: number) => h - up * (h * 0.09 * Math.exp(-(((x / w - 0.6) / 0.24) ** 2)) + h * 0.035 + Math.sin(x * 0.012) * 4);
  g.beginPath();
  g.moveTo(-5, h + 5);
  for (let x = -5; x <= w + 5; x += 12) g.lineTo(x, top(x));
  g.lineTo(w + 5, h + 5);
  g.fillStyle = "#0A0A0C";
  g.fill();
  g.strokeStyle = "rgb(242 237 227 / .75)";
  g.lineWidth = 1.2;
  g.stroke();
  g.beginPath();
  for (let x = 3; x < w; x += 9) {
    const l = 4 + ((x * 37) % 11);
    (g.moveTo(x, top(x)), g.lineTo(x + ((x * 13) % 7) - 3, top(x) - l * up));
  }
  g.lineWidth = 0.8;
  g.stroke();
  const hx = w * 0.585;
  return { mx, my, r, hx, hy: top(hx) };
}
export const howl: Effect = () => {
  const LAST = 2.95;
  sound.play("breath");
  return play((g, t, _dt, { w, h }) => {
    const { r, hx, hy } = hill(g, w, h, t, LAST);
    const k = (r * 0.86) / 120;
    g.save();
    g.translate(hx - 60 * k, hy - 118 * k + 1);
    g.scale(k, k);
    g.fillStyle = "#08080A";
    g.fill(WOLF);
    g.strokeStyle = "rgb(242 237 227 / .5)";
    g.lineWidth = 0.9;
    g.stroke(WOLF);
    g.fillStyle = RED;
    g.beginPath();
    g.arc(39, 21, 1.2, 0, 7);
    g.fill();
    // The call: rings going away from its muzzle.
    g.strokeStyle = IVORY;
    for (let i = 0; i < 4; i++) {
      const a = (t - 0.75 - i * 0.24) / 1.1;
      if (a < 0 || a > 1) continue;
      g.globalAlpha = (1 - a) * 0.75;
      g.lineWidth = 1.4 * (1 - a) + 0.3;
      g.beginPath();
      g.arc(14, 1, 7 + a * 78, -2.75, -1.55);
      g.stroke();
    }
    g.restore();
    return t < LAST;
  });
};
/** 30 April: somebody is late for the Brocken. */
export const witch: Effect = () => {
  const LAST = 2.95;
  const body = new Path2D("M-46 6L34 2L35 5L-46 10ZM34 1L62 -5L60 0L66 1L60 5L66 9L58 9L34 6ZM-14 5C-18 -6 -16 -16 -8 -24C-10 -28 -12 -33 -10 -37L-24 -38L-4 -45L4 -66L6 -46L22 -40L4 -36C5 -32 4 -28 2 -25C12 -18 18 -8 20 3L30 -2C34 -10 42 -12 50 -10C44 -4 38 4 26 6L6 6L2 18L-6 20L-3 6ZM-10 -34L-17 -31L-11 -29ZM-10 -18C-18 -14 -24 -8 -30 3L-26 5C-20 -3 -14 -8 -8 -10Z");
  return play((g, t, _dt, { w, h }) => {
    const { mx, my, r } = hill(g, w, h, t, LAST);
    const f = (t - 0.35) / 2.1;
    if (f > 0 && f < 1) {
      const x = mix(w * 1.08, -w * 0.1, f);
      const y = my - r * 0.45 - Math.sin(f * Math.PI) * r * 0.35 + Math.sin(t * 6) * 5;
      g.save();
      g.translate(x, y);
      g.rotate(0.08 + Math.sin(t * 6 + 1) * 0.05);
      const k = r / 135;
      g.scale(k, k);
      g.fillStyle = "#08080A";
      g.fill(body);
      g.strokeStyle = "rgb(242 237 227 / .7)";
      g.lineWidth = 0.9;
      g.stroke(body);
      g.restore();
      for (let i = 0; i < 3; i++) bat(g, x + (60 + i * 46) * k, y - 20 + i * 22 + Math.sin(t * 5 + i) * 9, 13 - i * 2, t * 20 + i, 0);
    }
    void mx;
    return t < LAST;
  });
};

/* ── What falls ── */

/** Flakes that turn as they fall; a gust takes away what is left. */
const falling = (tones: string[], round: boolean): Effect => () => {
  const LAST = 2.95;
  const [w, h] = [innerWidth, innerHeight];
  const flakes = Array.from({ length: Math.round(clamp(w / 6, 80, 230)) }, () => ({ x: rnd(-0.1, 1.05) * w, y: rnd(-1.05, -0.02) * h, s: rnd(1.2, round ? 3.4 : 5), v: rnd(0.42, 0.95) * h, a: rnd(0, 6), p: rnd(0.8, 2.6), c: tones[Math.floor(rnd(0, tones.length))]!, rest: 0 }));
  return play((g, t, dt) => {
    const gust = easeIn((t - 2) / 0.95);
    for (const k of flakes) {
      if (k.y < h - 3 - k.rest) k.y += k.v * dt;
      else if (!k.rest) k.rest = rnd(0, 7);
      k.x += Math.sin(t * k.p + k.a) * 26 * dt + gust * w * 1.6 * dt;
      if (gust > 0.05) k.y -= gust * (10 + k.v * 0.5) * dt;
      g.save();
      g.globalAlpha = 0.9 - gust * 0.5;
      g.translate(k.x, k.y);
      g.rotate(k.a + t * k.p);
      g.fillStyle = k.c;
      g.beginPath();
      if (round) g.arc(0, 0, k.s * 0.8, 0, 7);
      else (g.moveTo(-k.s, 0), g.lineTo(-k.s * 0.2, -k.s * 0.5), g.lineTo(k.s, -k.s * 0.1), g.lineTo(k.s * 0.3, k.s * 0.5), g.closePath());
      g.fill();
      g.restore();
    }
    return t < LAST;
  });
};
export const ash = falling(["#9A958D", "#6B6760", "#CFC9BE", "#54545C", "#EE8A3A"], false);
export const flurry = falling([IVORY, "#E6DFD1", "#B9C6EC"], true);

/** The turn of the year: suns cut with a burin. */
export const fireworks: Effect = () => {
  const LAST = 2.95;
  const [w, h] = [innerWidth, innerHeight];
  const tones = [IVORY, RED, "#EE8A3A", "#D2A24C", IVORY];
  const bursts = Array.from({ length: 7 }, (_, i) => ({ at: 0.32 + i * 0.27, x: w * (0.14 + ((i * 0.37) % 0.74)), y: h * rnd(0.16, 0.46), r: Math.min(w, h) * rnd(0.14, 0.25), n: 24 + (i % 3) * 8, c: tones[i % tones.length]!, k: rnd(0, 1) }));
  return play((g, t) => {
    g.lineCap = "round";
    for (const b of bursts) {
      const rise = (t - b.at + 0.42) / 0.42;
      if (rise > 0 && rise < 1) {
        g.strokeStyle = IVORY;
        g.globalAlpha = 0.7;
        g.lineWidth = 1.4;
        const y = mix(h, b.y, easeOut(rise));
        g.beginPath();
        g.moveTo(b.x, y);
        g.lineTo(b.x, y + 26 * (1 - rise) + 5);
        g.stroke();
      }
      const f = (t - b.at) / 1.05;
      if (f < 0 || f > 1) continue;
      g.strokeStyle = b.c;
      for (let i = 0; i < b.n; i++) {
        const a = (i / b.n) * Math.PI * 2 + b.k;
        const far = b.r * (i % 2 ? 1 : 0.72);
        const [r2, r1] = [far * easeOut(f * 1.2), far * easeOut(f * 1.2 - 0.28)];
        const drop = f * f * b.r * 0.34;
        g.globalAlpha = 1 - easeIn(f);
        g.lineWidth = (i % 2 ? 1.6 : 1) * (1 - f * 0.6);
        g.beginPath();
        g.moveTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1 + drop * 0.7);
        g.lineTo(b.x + Math.cos(a) * r2, b.y + Math.sin(a) * r2 + drop);
        g.stroke();
      }
    }
    return t < LAST;
  });
};

/* ── Smaller things ── */

/** A black cat crosses at the foot of the window, stops, looks, and goes on. */
export const cat: Effect = () => {
  const LAST = 2.95;
  return play((g, t, _dt, { w, h }) => {
    const walk = t < 1.15 ? easeOut(t / 1.15) * 0.46 : t < 1.95 ? 0.46 : 0.46 + easeIn((t - 1.95) / 1) * 0.72;
    const going = t < 1 || t > 2;
    const k = clamp(w / 900, 0.75, 1.25);
    const x = mix(-90, w + 120, walk);
    const step = t * 17;
    g.save();
    g.translate(x, h - (w < 768 ? 78 : 6));
    g.scale(k, k);
    g.lineCap = "round";
    g.lineJoin = "round";
    const leg = (lx: number, ph: number, far: boolean) => {
      const s = going ? Math.sin(step + ph) : 0;
      const lift = going ? Math.max(0, Math.cos(step + ph)) * 5 : 0;
      for (const [c, wd] of [["rgb(242 237 227 / .55)", far ? 7 : 8.6], [far ? "#0D0D10" : "#121215", far ? 5.6 : 7]] as const) {
        g.strokeStyle = c;
        g.lineWidth = wd;
        g.beginPath();
        g.moveTo(lx, -30);
        g.quadraticCurveTo(lx + s * 5 + 3, -16, lx + s * 12, -3 - lift);
        g.lineTo(lx + s * 12 + 5, -3 - lift);
        g.stroke();
      }
    };
    leg(-30, 1.6, true);
    leg(22, 4.4, true);
    // The tail: a question mark.
    const q = Math.sin(t * 3) * 5;
    for (const [c, wd] of [["rgb(242 237 227 / .55)", 8.2], ["#121215", 6.4]] as const) {
      g.strokeStyle = c;
      g.lineWidth = wd;
      g.beginPath();
      g.moveTo(-40, -42);
      g.bezierCurveTo(-62, -46, -66, -74 + q, -56, -90);
      g.bezierCurveTo(-50, -100, -38, -98, -38 + q, -88);
      g.stroke();
    }
    leg(-24, 4.7, false);
    leg(30, 1.4, false);
    const body = new Path2D("M-46 -40C-44 -54 -22 -56 0 -52C16 -50 30 -56 40 -60C48 -52 46 -34 38 -28C20 -20 -20 -20 -36 -24C-44 -28 -47 -34 -46 -40Z");
    plate(g, body, "#121215", [-46, -60, 94, 40], { hatch: 0.55, gap: 3.4 });
    // Its head turns to whoever is watching.
    const look = clamp((t - 1.05) * 6) * clamp((2 - t) * 6);
    g.translate(48, -62);
    const face = new Path2D("M-14 2C-15 -5 -14 -9 -13 -12L-14 -25L-5 -16C-2 -17 2 -17 5 -16L14 -25L13 -12C15 -8 16 -4 15 1C13 9 6 13 1 13C-6 13 -12 9 -14 2Z");
    plate(g, face, "#121215", [-15, -25, 30, 38], { hatch: 0.72, gap: 3 });
    const blink = t > 1.5 && t < 1.6 ? 0.1 : 1;
    g.fillStyle = "#EE8A3A";
    for (const m of [-1, 1]) {
      if (m < 0 && look < 0.4) continue;
      g.beginPath();
      g.ellipse(m * 6 + (1 - look) * 4, -4, 3, 3.6 * blink, 0, 0, 7);
      g.fill();
      g.save();
      g.fillStyle = INK;
      g.beginPath();
      g.ellipse(m * 6 + (1 - look) * 4.6, -4, 0.9, 3.1 * blink, 0, 0, 7);
      g.fill();
      g.restore();
    }
    g.strokeStyle = "rgb(242 237 227 / .6)";
    g.lineWidth = 0.7;
    g.beginPath();
    for (const m of [-1, 1]) for (const a of [-0.12, 0.1, 0.3]) (g.moveTo(m * 8, 4), g.lineTo(m * 24, 4 + a * 24 - 2));
    g.stroke();
    g.restore();
    return t < LAST;
  });
};

const PIPS: [number, number][][] = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, 1], [-1, 1], [1, -1]], [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]];
/** Two bone dice roll in and stop on six, both of them. */
export const roll: Effect = () => {
  const LAST = 2.95;
  let hits = 0;
  return play((g, t, _dt, { w, h }) => {
    const s = clamp(w * 0.075, 44, 84);
    const floor = h - (w < 768 ? 96 : 34);
    g.globalAlpha = clamp((LAST - t) / 0.4);
    [0, 1].forEach((i) => {
      const f = clamp((t - i * 0.12) / 1.45);
      if (f <= 0) return;
      const go = 1 - (1 - f) ** 2.2;
      const x = mix(-s, w / 2 + (i ? s * 0.95 : -s * 0.85), go);
      // Three bounces, lower and lower.
      const b = f * 3;
      const hop = f < 1 ? Math.abs(Math.sin(b * Math.PI)) * s * 1.9 * (1 - f) ** 1.3 : 0;
      if (Math.floor(b) + i * 10 > hits && f < 1 && b > 0.95) ((hits = Math.floor(b) + i * 10), sound.play("stone"));
      const turns = (1 - go) * (i ? 9.5 : 8);
      const n = f >= 0.985 ? 6 : 1 + (Math.floor(turns * 2 + i * 3) % 6);
      g.save();
      g.globalAlpha *= 0.5;
      g.fillStyle = "#000";
      g.beginPath();
      g.ellipse(x, floor + s * 0.52, s * 0.62 * (1 - hop / (s * 4)), s * 0.09, 0, 0, 7);
      g.fill();
      g.restore();
      g.save();
      g.translate(x, floor - hop);
      g.rotate(-turns * Math.PI * 0.5 + (i ? 0.1 : -0.07) * go);
      const box = new Path2D();
      box.roundRect(-s / 2, -s / 2, s, s, s * 0.13);
      plate(g, box, BONE, [-s / 2, -s / 2, s, s], { hatch: 0.86, gap: 4, rim: 1.6 });
      g.fillStyle = i ? "#17171A" : RED;
      for (const [px, py] of PIPS[n]!) (g.beginPath(), g.arc(px * s * 0.26, py * s * 0.27, s * 0.085, 0, 7), g.fill());
      g.restore();
    });
    return t < LAST;
  });
};

const BULB = new Path2D("M0 0C3 6 4 10 8 14C22 20 28 34 24 46C20 58 8 62 0 62C-8 62 -20 58 -24 46C-28 34 -22 20 -8 14C-4 10 -3 6 0 0Z");
const CLOVES = new Path2D("M-3 12C-14 26 -15 46 -6 61M3 12C14 26 15 46 6 61M0 14C-2 30 -2 46 0 62");
/** A string of garlic drops in front of the page and swings. Nothing with fangs stays. */
export const garlic: Effect = () => {
  const LAST = 2.95;
  return play((g, t, _dt, { w, h }) => {
    const k = clamp(h / 900, 0.7, 1.15);
    const drop = t < 2.4 ? easeBack(t / 0.5) : 1 - easeIn((t - 2.4) / 0.5);
    const len = 330 * k;
    g.save();
    g.translate(w * (w < 768 ? 0.5 : 0.66), -len * 1.25 * (1 - drop) - 10);
    g.rotate(Math.sin(t * 5.2) * 0.3 * Math.exp(-t * 0.9));
    g.scale(k, k);
    g.strokeStyle = "#6E5A3E";
    g.lineWidth = 7;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(0, -60);
    g.lineTo(0, 300);
    g.stroke();
    g.strokeStyle = "rgb(242 237 227 / .55)";
    g.lineWidth = 1;
    g.beginPath();
    for (let y = -60; y < 300; y += 9) (g.moveTo(-3.5, y), g.lineTo(3.5, y + 6));
    g.stroke();
    const place: [number, number, number][] = [[-17, 60, 0.35], [18, 92, -0.35], [-20, 138, 0.3], [21, 172, -0.32], [-18, 218, 0.28], [19, 250, -0.3], [0, 286, 0]];
    for (const [x, y, a] of place) {
      g.save();
      g.translate(x * 0.4, y - 14);
      g.rotate(a + Math.sin(t * 5.2 - 0.6) * 0.08);
      plate(g, BULB, "#DDD5C4", [-26, 0, 52, 62], { hatch: 0.82, rim: 1.3 });
      g.strokeStyle = "rgb(70 58 44 / .8)";
      g.lineWidth = 1;
      g.stroke(CLOVES);
      g.strokeStyle = "#8A5A5A";
      g.lineWidth = 1.4;
      g.beginPath();
      for (const m of [-6, -2, 2, 6]) (g.moveTo(m * 0.6, 61), g.lineTo(m, 67));
      g.stroke();
      g.restore();
    }
    g.restore();
    return t < LAST;
  });
};

/** It grows, opens, and lets three petals go. */
export const rose: Effect = () => {
  const LAST = 2.95;
  const petal = new Path2D("M0 0C-16 -6 -22 -24 -12 -36C-6 -42 6 -42 12 -36C22 -24 16 -6 0 0Z");
  const stem = Array.from({ length: 41 }, (_, i) => {
    const f = i / 40;
    return [Math.sin(f * 2.6) * 26 - f * 18, -f * 250] as const;
  });
  const leaf = new Path2D("M0 0C8 -14 26 -18 42 -10C32 4 14 8 0 0Z");
  return play((g, t, _dt, { w, h }) => {
    const k = clamp(h / 900, 0.7, 1.2);
    const grow = easeInOut(t / 0.9);
    g.globalAlpha = clamp((LAST - t) / 0.35);
    g.save();
    g.translate(w * (w < 768 ? 0.55 : 0.8), h + 6);
    g.scale(k, k);
    const n = Math.floor(grow * 40);
    g.lineCap = "round";
    for (const [c, wd] of [[INK, 7], ["#2C5C48", 4.6]] as const) {
      g.strokeStyle = c;
      g.lineWidth = wd;
      g.beginPath();
      stem.slice(0, n + 1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    }
    g.strokeStyle = "rgb(242 237 227 / .6)";
    g.lineWidth = 0.9;
    g.beginPath();
    stem.slice(0, n + 1).forEach(([x, y], i) => (i ? g.lineTo(x - 1.6, y) : g.moveTo(x - 1.6, y)));
    g.stroke();
    for (const i of [8, 14, 21, 28, 34]) {
      if (i > n) continue;
      const [x, y] = stem[i]!;
      const m = i % 2 ? 1 : -1;
      g.fillStyle = "#2C5C48";
      g.strokeStyle = INK;
      g.beginPath();
      g.moveTo(x, y - 5);
      g.lineTo(x + m * 9, y - 5);
      g.lineTo(x, y + 4);
      g.fill();
      g.stroke();
    }
    for (const [i, m] of [[16, 1], [25, -1]] as const) {
      const f = easeBack((grow * 40 - i) / 9);
      if (grow * 40 < i) continue;
      g.save();
      g.translate(...stem[i]!);
      g.scale(m * f * 1.15, f * 1.15);
      plate(g, leaf, "#2C5C48", [0, -18, 42, 26], { hatch: 0.5, rim: 1 });
      g.restore();
    }
    const open = clamp((t - 0.75) / 0.85);
    if (open > 0) {
      const [x, y] = stem[Math.max(1, n)]!;
      g.translate(x, y);
      // Three rows of petals, the outer ones first.
      for (const [row, count, size, tone] of [[0, 6, 1.35, BLOOD], [1, 5, 1.02, "#A31C2F"], [2, 4, 0.7, RED]] as const) {
        const f = easeBack((open - row * 0.12) / 0.7);
        if (open < row * 0.12) continue;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + row * 0.5;
          // One petal of the first row lets go, then two more.
          const gone = row === 0 && i < 3 ? (t - 1.7 - i * 0.2) / 1.1 : 0;
          g.save();
          if (gone > 0) (g.translate(Math.sin(gone * 5 + i) * 20 + i * 14, gone * gone * 260), (g.globalAlpha *= clamp(1.4 - gone)));
          g.rotate(a + (gone > 0 ? gone * 2.4 : 0));
          g.scale(size * f, size * f);
          plate(g, petal, tone, [-22, -42, 44, 42], { hatch: 0.6, rim: 1.2, gap: 3.2 });
          g.restore();
        }
      }
      g.strokeStyle = IVORY;
      g.lineWidth = 1.1;
      g.globalAlpha *= open;
      g.beginPath();
      for (let a = 0; a < 9; a += 0.25) (a ? g.lineTo : g.moveTo).call(g, Math.cos(a) * a * 1.5, Math.sin(a) * a * 1.5);
      g.stroke();
    }
    g.restore();
    return t < LAST;
  });
};

/** A black sun goes over the window from one side to the other. */
export const eclipse: Effect = () => {
  const LAST = 2.6;
  return play((g, t, _dt, { w, h }) => {
    const R = Math.max(h * 0.62, Math.min(w, h) * 0.6);
    const x = mix(-R * 1.5, w + R * 1.5, easeInOut(t / LAST));
    g.fillStyle = `rgb(6 6 8 / ${0.72 * Math.sin((Math.PI * t) / LAST)})`;
    g.fillRect(0, 0, w, h);
    corona(g, x, h / 2, R, t);
    return t < LAST;
  });
};
export function corona(g: G, x: number, y: number, R: number, t: number) {
  g.lineCap = "round";
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const l = R * (0.05 + 0.16 * Math.abs(Math.sin(i * 12.9898) * Math.sin(a * 3 + t))) * (i % 3 ? 0.7 : 1.4);
    g.strokeStyle = i % 4 === 0 ? "#F7B27C" : IVORY;
    g.globalAlpha = i % 3 ? 0.55 : 0.85;
    g.lineWidth = i % 3 ? 0.9 : 1.5;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * R * 1.005, y + Math.sin(a) * R * 1.005);
    g.lineTo(x + Math.cos(a) * (R + l), y + Math.sin(a) * (R + l));
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fillStyle = "#050506";
  g.beginPath();
  g.arc(x, y, R, 0, 7);
  g.fill();
  g.strokeStyle = "#F7F3EC";
  g.lineWidth = 1.6;
  g.stroke();
}
void COAL;
