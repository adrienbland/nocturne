import type { RpgRank } from "@nocturne/shared";
import { clamp, disc, fill, hatch, lerp, poly, rect, stroke, within, type G } from "./pen";
import type { Walker } from "./walk";

/**
 * The people of the citadel. Same family as the little people of the lab (hood, night inside, two
 * ivory eyes), taller, with a trade: a body is a few points (feet, hips, hands, head), a look is
 * what hangs on it. A figure is 100 high, looks right, feet at 0.
 */
export interface Cloth {
  fill: string;
  shade: string;
  line: string;
}
export const CLOAKS = {
  ink: { fill: "#3a3941", shade: "#1a1a1e", line: "#c9c3b8" },
  ivory: { fill: "#d5cdbe", shade: "#837d74", line: "#fffaf0" },
  crimson: { fill: "#a31d32", shade: "#541019", line: "#f0707f" },
  sage: { fill: "#3f8168", shade: "#1c3d31", line: "#a5dcc5" },
  ember: { fill: "#b8622a", shade: "#5a2c10", line: "#f7b27c" },
  moon: { fill: "#6a779f", shade: "#2f3650", line: "#dfe7ff" },
} satisfies Record<string, Cloth>;
export type CloakName = keyof typeof CLOAKS;

/** Those who live here wear ink, with a tint of their trade. */
export const HABITS = {
  soot: { fill: "#3b3633", shade: "#1b1817", line: "#c3b4a4" },
  dust: { fill: "#6e685e", shade: "#35312c", line: "#e4dccd" },
  night: { fill: "#363a48", shade: "#191b23", line: "#b9c6ec" },
  wine: { fill: "#55232c", shade: "#270f14", line: "#d98a95" },
  moss: { fill: "#37483f", shade: "#19221d", line: "#a5cdb9" },
  rust: { fill: "#5b3c28", shade: "#291a10", line: "#dcb08a" },
  coal: { fill: "#2b2a30", shade: "#141417", line: "#a9a49c" },
  ash: { fill: "#55525a", shade: "#28262c", line: "#d5cfc4" },
} satisfies Record<string, Cloth>;

export interface Look {
  cloth: Cloth;
  /** Under the cloak. */
  tunic?: string;
  /** Shoulders covered: 1 short, 2 to the elbows with a trimmed hem, 3 ermine. */
  mantle?: 0 | 1 | 2 | 3;
  hat?: "hood" | "coif" | "wide" | "helm" | "cowl" | "crown";
  beard?: string;
  apron?: string;
  belt?: "rope" | "book" | "keys" | "purse";
  blade?: boolean;
  collar?: boolean;
  /** Wider than the others. */
  girth?: number;
  eyes?: string;
  /** Hem torn by the road. */
  worn?: boolean;
}

/** Where everything is. Hands and feet are given from the ground. */
export interface Body {
  feet: [number, number, number, number];
  hip: number;
  lean: number;
  head: number;
  headY: number;
  /** Back hand, then front hand. */
  hands: [number, number, number, number];
  /** The whole body off the ground. */
  up: number;
  /** 1 is itself; less is crushed (a landing), more is stretched (a jump). */
  tall: number;
  sway: number;
  eyes: "open" | "shut" | "happy";
  sat: boolean;
  /** Turned to the wall (ladders). */
  back?: boolean;
  tool?: { kind: Tool; a: number };
}
export type Tool = "hammer" | "lantern" | "book" | "staff" | "can" | "quill" | "spyglass" | "broom" | "flask" | "coin" | "keys" | "ledger" | "tongs" | "shears" | "halberd" | "duster";

const { sin, cos, PI, abs, max } = Math;
const TAU = PI * 2;

export const stand = (t: number, seed = 0): Body => {
  const b = sin((t + seed * 1.7) * 1.7);
  const k = (t * 0.29 + seed * 0.37) % 1;
  return { feet: [-6, 0, 7, 0], hip: 39, lean: 0, head: sin(t * 0.43 + seed) * 0.05, headY: b * 0.6, hands: [-10, -40 + b * 0.7, 12, -41 + b * 0.7], up: 0, tall: 1, sway: b * 0.6 + sin(t * 0.7 + seed), eyes: t > 0 && (k > 0.975 || (k > 0.93 && k < 0.95)) ? "shut" : "open", sat: false };
};

/** One foot of a walk: on the ground it goes back in a straight line, then it swings forward. */
function foot(p: number, reach: number, lift: number, hold: number): [number, number] {
  p = ((p % 1) + 1) % 1;
  if (p < hold) return [lerp(reach, -reach, p / hold), 0];
  const f = (p - hold) / (1 - hold);
  return [lerp(-reach, reach, f * f * (3 - 2 * f)), -sin(f * PI) * lift];
}
export function walking(phase: number, run: number, t: number, seed = 0): Body {
  const b = stand(t, seed);
  const p = phase / TAU;
  const reach = lerp(22, 27, run);
  const hold = lerp(0.6, 0.4, run);
  const lift = lerp(8, 17, run);
  b.feet = [...foot(p, reach, lift, hold), ...foot(p + 0.5, reach, lift, hold)] as Body["feet"];
  b.feet[0] -= 2;
  b.feet[2] += 2;
  // Lowest when a foot lands, highest when they cross.
  b.up = lerp(1.6, 5, run) * abs(sin(phase + 0.5)) * 1;
  b.lean = lerp(0.055, 0.2, run);
  const s = sin(phase);
  b.hands = [-6 + s * lerp(9, 16, run), -42 - run * 8 - abs(s) * 2, 7 - s * lerp(9, 16, run), -42 - run * 8 - abs(s) * 2];
  b.head = -b.lean * 0.5 + sin(phase * 2) * 0.02;
  b.sway = -s * 2;
  return b;
}
export function climbing(phase: number, t: number): Body {
  const b = stand(t);
  const s = sin(phase);
  b.back = true;
  b.feet = [-6, -6 + s * 6, 6, -6 - s * 6];
  b.hands = [-9, -78 - s * 9, 9, -78 + s * 9];
  b.head = 0;
  b.sway = s * 2.2;
  b.hip = 41;
  return b;
}
export function flying(vy: number): Body {
  const b = stand(0);
  const f = clamp(vy / 420, -1, 1);
  b.feet = f < 0 ? [-9, -4, 9, -15] : [-8, -9, 11, -3];
  b.hands = f < 0 ? [-15, -52, 16, -60] : [-21, -64, 22, -66];
  b.lean = f < 0 ? 0.1 : -0.02;
  b.head = f * 0.13;
  b.tall = 1 + 0.05 * abs(f);
  return b;
}
/** What the movement of a walker says of its body. */
export function bodyOf(w: Walker, ladder: boolean, t: number, seed = 0): Body {
  if (w.way && ladder) return climbing(w.phase, t);
  if (!w.floor && !w.way) return flying(w.vy);
  const v = abs(w.vx);
  const go = clamp(v / 34);
  const run = clamp((v - w.walk * 1.05) / (w.run - w.walk));
  let b = go > 0.02 ? walking(w.phase, run, t, seed) : stand(t, seed);
  if (go > 0.02 && go < 1) b = blend(stand(t, seed), b, go);
  // The weight of a landing: down fast, back slowly.
  if (w.landed < 0.32) {
    const f = w.landed / 0.32;
    const k = w.hit * sin(PI * Math.pow(f, 0.45)) * (1 - f * 0.4);
    b.tall *= 1 - 0.17 * k;
    b.hip -= 9 * k;
    b.lean += 0.1 * k;
    b.hands[1] += 7 * k;
    b.hands[3] += 7 * k;
  }
  return b;
}
export function blend(a: Body, b: Body, f: number): Body {
  const m = (x: number, y: number) => lerp(x, y, f);
  return {
    ...b,
    feet: a.feet.map((v, i) => m(v, b.feet[i]!)) as Body["feet"],
    hands: a.hands.map((v, i) => m(v, b.hands[i]!)) as Body["hands"],
    hip: m(a.hip, b.hip),
    lean: m(a.lean, b.lean),
    head: m(a.head, b.head),
    headY: m(a.headY, b.headY),
    up: m(a.up, b.up),
    tall: m(a.tall, b.tall),
    sway: m(a.sway, b.sway),
  };
}

/* ── Trades: gestures at work ── */
export type Act = "stand" | "read" | "write" | "hammer" | "grind" | "bellows" | "water" | "stir" | "count" | "watch" | "sweep" | "sleep" | "sit" | "talk" | "dust" | "tend" | "guard" | "ring" | "look" | "wash";
export function acting(act: Act, t: number, seed = 0): Body {
  const b = stand(t, seed);
  const T2 = t + seed * 2.3;
  switch (act) {
    case "hammer": {
      // Up slowly, down all at once, a small rebound: 1.25 s.
      const f = (T2 / 1.25) % 1;
      const lift = f < 0.62 ? sin((f / 0.62) * PI * 0.5) : f < 0.72 ? 1 - Math.pow((f - 0.62) / 0.1, 2) : 0.16 * max(0, sin(((f - 0.72) / 0.16) * PI)) * (f < 0.88 ? 1 : 0);
      b.hands = [15, -43, lerp(27, 3, lift), lerp(-44, -96, lift)];
      b.tool = { kind: "hammer", a: lerp(1.45, -0.9, lift) };
      b.lean = lerp(0.2, -0.07, lift);
      b.head = lerp(0.2, 0.05, lift);
      b.feet = [-13, 0, 11, 0];
      b.hip = lerp(35, 39, lift);
      break;
    }
    case "grind":
      b.sat = true;
      b.hands = [14, -40 + sin(T2 * 7) * 0.8, 20 + sin(T2 * 2.1) * 3, -41];
      b.feet = [8, -2 - max(0, sin(T2 * 5)) * 4, 15, 0];
      b.lean = 0.16;
      b.head = 0.2;
      break;
    case "bellows": {
      const f = sin(T2 * 2.6);
      b.hands = [12, -52 + f * 13, 17, -52 + f * 13];
      b.lean = 0.1 + f * 0.09;
      b.hip = 38 - f * 3;
      break;
    }
    case "read":
      b.hands = [12, -47, 18, -47 + sin(T2 * 0.6) * 0.5];
      b.tool = { kind: "book", a: 0 };
      b.head = 0.24 + sin(T2 * 0.37) * 0.04;
      break;
    case "write":
      b.sat = true;
      b.hands = [16, -40, 22 + sin(T2 * 8) * 2 + ((T2 * 0.7) % 1) * 5, -43 + sin(T2 * 5.3) * 1.2];
      b.tool = { kind: "quill", a: 0.2 + sin(T2 * 8) * 0.1 };
      b.lean = 0.13;
      b.head = 0.22;
      break;
    case "count": {
      const f = (T2 * 0.8) % 1;
      b.hands = [15, -42, lerp(16, 27, f), -44 - sin(f * PI) * 13];
      b.tool = { kind: "coin", a: 0 };
      b.lean = 0.12;
      b.head = 0.22;
      break;
    }
    case "water": {
      const f = 0.5 + 0.5 * sin(T2 * 0.9);
      b.hands = [10, -43, 24, -45 - f * 4];
      b.tool = { kind: "can", a: 0.12 + f * 0.42 };
      b.lean = 0.11;
      b.head = 0.2;
      break;
    }
    case "tend":
      b.hip = 24;
      b.feet = [-12, 0, 13, 0];
      b.lean = 0.3;
      b.hands = [17, -22 + sin(T2 * 2.2) * 3, 26 + sin(T2 * 3) * 2, -22];
      b.tool = { kind: "shears", a: sin(T2 * 6) * 0.3 };
      b.head = 0.16;
      break;
    case "stir": {
      const a = T2 * 2.1;
      b.hands = [8, -44, 21 + cos(a) * 6, -56 + sin(a) * 2.4];
      b.tool = { kind: "flask", a: cos(a) * 0.3 };
      b.lean = 0.08;
      b.head = 0.16;
      break;
    }
    case "watch":
      b.hands = [14, -76, 27, -78];
      b.tool = { kind: "spyglass", a: -0.16 + sin(T2 * 0.5) * 0.16 };
      b.head = -0.1 + sin(T2 * 0.5) * 0.1;
      break;
    case "look":
      b.hands = [-11, -40, 14, -84];
      b.head = -0.12 + sin(T2 * 0.6) * 0.16;
      break;
    case "sweep": {
      const f = sin(T2 * 2.3);
      b.hands = [4 + f * 5, -56, 15 + f * 8, -38];
      b.tool = { kind: "broom", a: 0.24 - f * 0.26 };
      b.lean = 0.12 + f * 0.05;
      b.head = 0.14;
      b.sway = f * 2;
      break;
    }
    case "dust": {
      const f = sin(T2 * 5);
      b.hands = [-9, -40, 21 + f * 6, -86 + abs(f) * 2];
      b.tool = { kind: "duster", a: 0.5 + f * 0.4 };
      b.head = -0.16;
      break;
    }
    case "guard":
      b.hands = [-10, -40, 15, -52];
      b.tool = { kind: "halberd", a: 0 };
      break;
    case "ring": {
      const f = sin(T2 * 3.6);
      b.hands = [5, -88 + f * 14, 8, -80 + f * 14];
      b.hip = 37 - f * 4;
      b.head = -0.2;
      break;
    }
    case "talk": {
      const f = sin(T2 * 2.7) * sin(T2 * 0.9);
      b.hands = [-9, -40, 19 + f * 3, -53 - abs(f) * 11];
      b.head += f * 0.07;
      break;
    }
    case "wash":
      b.hands = [13, -45 + sin(T2 * 9) * 1.4, 18, -45 - sin(T2 * 9) * 1.4];
      b.lean = 0.08;
      b.head = 0.18;
      break;
    case "sit":
      b.sat = true;
      b.hands = [8, -36, 16, -35];
      break;
    case "sleep": {
      const f = sin(T2 * 1.05);
      b.sat = true;
      b.hands = [8, -32 + f * 0.6, 15, -31 + f * 0.6];
      b.head = 0.5 + f * 0.03;
      b.headY = 4 + f * 1.2;
      b.lean = 0.1 + f * 0.012;
      b.eyes = "shut";
      break;
    }
  }
  if (b.sat) {
    b.hip = 26;
    if (act !== "grind") b.feet = [15, 0, 20, 0];
  }
  return b;
}

/* ── The look of the player, by rank ── */
export function heroLook(rank: RpgRank, cloak: CloakName): Look {
  const cloth = CLOAKS[cloak];
  switch (rank) {
    case "Neophyte":
      return { cloth, hat: "hood", belt: "rope", worn: true };
    case "Watcher":
      return { cloth, hat: "hood", mantle: 1, belt: "purse" };
    case "Archivist":
      return { cloth, hat: "hood", mantle: 2, belt: "book" };
    case "Nightblade":
      return { cloth, hat: "hood", mantle: 2, belt: "purse", blade: true, collar: true, eyes: "#f7b27c" };
    case "Sovereign":
      return { cloth, hat: "crown", mantle: 3, blade: true, collar: true, eyes: "#f0707f" };
  }
}

/* ── A cape that follows ── */
export interface Cape {
  /** x, y, previous x, previous y, for each point; in the units of the world. */
  p: number[];
  n: number;
  seg: number;
}
export const newCape = (n = 6, seg = 9): Cape => ({ p: Array(n * 4).fill(NaN), n, seg });
/** The first point is pinned to the shoulders; the others fall, drag, and stay out of the ground. */
export function stepCape(c: Cape, ax: number, ay: number, dir: number, ground: number, wind: number, dt: number) {
  const p = c.p;
  if (Number.isNaN(p[0]!) || Math.hypot(p[0]! - ax, p[1]! - ay) > 120)
    for (let i = 0; i < c.n; i++) ((p[i * 4] = p[i * 4 + 2] = ax - dir * i * 1.5), (p[i * 4 + 1] = p[i * 4 + 3] = ay + i * c.seg));
  const sub = Math.max(1, Math.ceil(dt / 0.017));
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    p[0] = lerp(p[0]!, ax, (s + 1) / sub);
    p[1] = lerp(p[1]!, ay, (s + 1) / sub);
    for (let i = 1; i < c.n; i++) {
      const o = i * 4;
      const vx = (p[o]! - p[o + 2]!) * 0.945 + (wind * (0.4 + i / c.n) - dir * 9) * h * h * 9;
      const vy = (p[o + 1]! - p[o + 3]!) * 0.95 + 1250 * h * h;
      p[o + 2] = p[o]!;
      p[o + 3] = p[o + 1]!;
      p[o] = p[o]! + vx;
      p[o + 1] = p[o + 1]! + vy;
    }
    for (let k = 0; k < 5; k++)
      for (let i = 1; i < c.n; i++) {
        const a = (i - 1) * 4;
        const o = i * 4;
        const dx = p[o]! - p[a]!;
        const dy = p[o + 1]! - p[a + 1]!;
        const d = Math.hypot(dx, dy) || 1;
        const f = (d - c.seg) / d;
        if (i === 1) ((p[o] = p[o]! - dx * f), (p[o + 1] = p[o + 1]! - dy * f));
        else ((p[a] = p[a]! + dx * f * 0.5), (p[a + 1] = p[a + 1]! + dy * f * 0.5), (p[o] = p[o]! - dx * f * 0.5), (p[o + 1] = p[o + 1]! - dy * f * 0.5));
        if (p[o + 1]! > ground - 1) p[o + 1] = ground - 1;
        // Not through the body.
        const lim = ax - dir * (1 + i * 0.7);
        if ((p[o]! - lim) * dir > 0) p[o] = lerp(p[o]!, lim, 0.6);
      }
  }
}

/* ── Drawing ── */

const INK = "#0e0e10";
const SKIN = "#e8dfcf";

export function drawFolk(g: G, x: number, y: number, size: number, dir: number, look: Look, b: Body, o: { cape?: Cape; lit?: boolean; alpha?: number } = {}) {
  const c = look.cloth;
  const k = size / 100;
  const d = abs(dir) < 0.2 ? 0.2 * (Math.sign(dir) || 1) : dir;
  const girth = look.girth ?? 1;
  g.save();
  if (o.alpha !== undefined) g.globalAlpha *= o.alpha;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.translate(x, y);
  g.scale(k * d, k * b.tall);

  // The shadow stays on the ground.
  if (!b.back) {
    g.fillStyle = "rgba(0,0,0,.42)";
    g.beginPath();
    g.ellipse(b.sat ? 5 : 1, 0.5, 20 * girth, 3, 0, 0, TAU);
    g.fill();
  }
  g.translate(0, -b.up);

  const hipY = -b.hip;
  const S = 76 - 39; // shoulders above the hips
  // Everything above the hips turns around them.
  const sl = sin(b.lean);
  const cl = cos(b.lean);
  const at = (px: number, py: number): [number, number] => [px * cl - (py - hipY) * sl, hipY + px * sl + (py - hipY) * cl];
  const neck = at(0, hipY - S);

  // The cape behind, in the units of the world.
  if (o.cape && !b.back) cape(g, o.cape, x, y - b.up * k * b.tall, k, d, b, look, neck, hipY);

  if (!b.back) arm(g, look, neck, b.hands[0], b.hands[1], true, c);

  // Legs and boots.
  for (let i = 0; i < 2; i++) {
    const fx = b.feet[i * 2]!;
    const fy = b.feet[i * 2 + 1]!;
    const hx = i ? 4 : -4;
    const kx = (hx + fx) / 2 + (b.sat ? 9 : 3.5 + max(0, -fy) * 0.35);
    const ky = b.sat ? hipY - 1 : (hipY + fy) / 2 - 1;
    g.strokeStyle = i ? "#45434c" : "#2f2d35";
    g.lineWidth = 7.4 * (girth * 0.3 + 0.7);
    g.beginPath();
    g.moveTo(hx, hipY + 2);
    g.quadraticCurveTo(kx, ky, fx, fy - 6);
    g.stroke();
    const tip = clamp(-fy / 12, 0, 1);
    g.save();
    g.translate(fx, fy);
    g.rotate(fx < -8 ? tip * 0.7 : -tip * 0.24);
    const boot = new Path2D("M-4.500 -15 L4.200 -15 L4.400 -6 C8 -5.500 11.500 -4 11.500 -0.600 L-4.800 -0.600 Z");
    fill(g, boot, i ? "#4a4038" : "#352e29", i ? "#8a7768" : INK, 1);
    if (i) stroke(g, [-4.4, -11.5, 4.2, -11.5], "#8a7768", 1.1);
    g.restore();
  }

  // The robe: a bell from the shoulders to under the knees.
  const w = 15.5 * girth;
  const hem = b.sat ? hipY + 15 : -11;
  const sway = b.sway;
  const hemL = Math.min(-w - 1.5 + sway, Math.min(b.feet[0], b.feet[2]) * 0.86 - 5);
  const hemR = max(w + 0.5 + sway, max(b.feet[0], b.feet[2]) * 0.86 + 5);
  const [ax, ay] = at(-8.5 * girth, hipY - S + 3);
  const [bx, by] = at(8 * girth, hipY - S + 3);
  const robe = new Path2D();
  robe.moveTo(ax, ay);
  if (b.sat) {
    robe.bezierCurveTo(ax - 5, hipY - 10, -w, hipY - 4, -w + 1, hem);
    robe.lineTo(15 + 7 * girth, hem - 3);
    robe.quadraticCurveTo(25, hipY - 2, 16, hipY - 6);
    robe.bezierCurveTo(12, hipY - 12, bx + 3, by + 10, bx, by);
  } else {
    robe.bezierCurveTo(ax - 4, ay + 16, (-w + hemL) / 2 + sway * 0.4, hipY + 6, hemL, hem);
    if (look.worn) for (let i = 1; i <= 6; i++) robe.lineTo(lerp(hemL, hemR, i / 6), hem + (i % 2 ? 4.5 : -0.5) + (i === 3 ? 2 : 0));
    else {
      const mid = (hemL + hemR) / 2;
      robe.quadraticCurveTo((hemL + mid) / 2, hem + 4, mid, hem + 1.5);
      robe.quadraticCurveTo((hemR + mid) / 2, hem + 4.5, hemR, hem - 0.5);
    }
    robe.bezierCurveTo((w + hemR) / 2 - 1 + sway * 0.4, hipY + 6, bx + 4, by + 16, bx, by);
  }
  robe.closePath();
  fill(g, robe, c.fill);
  within(g, robe, () => {
    // Folds fall from the shoulders; the side away from the light is all of them.
    g.strokeStyle = c.shade;
    for (let i = 0; i < 6; i++) {
      g.lineWidth = 2.1 - i * 0.22;
      g.beginPath();
      g.moveTo(lerp(hemL, hemR, 0.02 + i * 0.1), hem + 5);
      g.quadraticCurveTo(-w * 0.86 + i * 2.6, hipY - 2, ax + 1 + i * 2.2, ay + 9 + i * 3);
      g.stroke();
    }
    g.lineWidth = 1;
    for (const f of [0.45, 0.78]) {
      g.beginPath();
      g.moveTo(lerp(hemL, hemR, 0.5 + f / 2), hem + 4);
      g.quadraticCurveTo(w * f * 0.86, hipY, bx * f, by + 24);
      g.stroke();
    }
    if ((look.mantle ?? 0) >= 2) {
      // An embroidered hem.
      g.strokeStyle = c.line;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(hemL - 3, hem - 3);
      g.quadraticCurveTo((hemL + hemR) / 2, hem + 0.5, hemR + 3, hem - 4);
      g.stroke();
    }
  });
  g.strokeStyle = o.lit ? "#fffaf0" : c.line;
  g.lineWidth = o.lit ? 2.4 : 1.35;
  g.stroke(robe);

  if (look.apron) {
    const p = new Path2D();
    const [u1, v1] = at(1, hipY - 20);
    const [u2, v2] = at(10.5 * girth, hipY - 18);
    p.moveTo(u1, v1);
    p.lineTo(u2, v2);
    p.lineTo(w * 0.92 + sway * 0.7 + (b.sat ? 6 : 0), b.sat ? hem - 5 : hem - 6);
    p.lineTo(2 + sway * 0.7, b.sat ? hem - 3 : hem - 5);
    p.closePath();
    fill(g, p, look.apron, INK, 1);
    stroke(g, [u2 - 1, v2 + 2, w * 0.86 + sway * 0.7, hem - 8], "rgba(255,250,240,.55)", 1);
  }
  if (look.belt) belt(g, look.belt, w, hipY, sway);
  if (look.blade && !b.back) {
    // At the hip, its point behind.
    g.save();
    g.translate(-3, hipY - 1);
    g.rotate(0.5 + sway * 0.02);
    fill(g, poly([-3, 0, -40, 9, -44, 12, -40, 13.5, -2, 5]), "#1d1c21", c.line, 1);
    stroke(g, [0, -4, 1.6, 8], "#e2cd9f", 2.6);
    stroke(g, [1, 2, 11, -1], "#6b1220", 3.4);
    g.fillStyle = "#e2cd9f";
    g.fill(disc(12.6, -1.4, 2.2));
    g.restore();
  }

  // The mantle over the shoulders.
  if (look.mantle) {
    const l = look.mantle === 1 ? 14 : 20;
    const p = new Path2D();
    const L = at(-14.5 * girth, hipY - S + l);
    const R = at(13.5 * girth, hipY - S + l - 1);
    const N0 = at(-6, hipY - S - 3);
    const N1 = at(6, hipY - S - 3);
    p.moveTo(...N0);
    p.quadraticCurveTo(L[0] - 1, L[1] - l * 0.8, L[0] + sway * 0.3, L[1]);
    const n = 5;
    for (let i = 1; i <= n; i++) {
      const px = lerp(L[0], R[0], i / n) + sway * 0.3;
      const py = lerp(L[1], R[1], i / n);
      p.quadraticCurveTo(px - (R[0] - L[0]) / n / 2, py + 5, px, py);
    }
    p.quadraticCurveTo(R[0] + 1, R[1] - l * 0.8, ...N1);
    p.closePath();
    const fur = look.mantle === 3;
    fill(g, p, fur ? "#e6dfd1" : c.fill, fur ? "#8f887b" : c.line, 1.3);
    within(g, p, () => {
      if (fur) for (const [mx, my] of [[-9, 8], [-3, 14], [4, 8], [9, 14], [-12, 16], [0, 4]] as const) stroke(g, [...at(mx, hipY - S + my), ...at(mx - 0.6, hipY - S + my + 4)], INK, 1.9);
      else hatch(g, p, [L[0] - 2, N0[1], 14, l + 8], { a: 1.9, gap: 2.5, w: 1.1, c: c.shade });
    });
    if (look.mantle === 2) {
      g.strokeStyle = "#e2cd9f";
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(L[0] + 1, L[1] - 3);
      g.quadraticCurveTo((L[0] + R[0]) / 2, L[1] + 2, R[0] - 1, R[1] - 3);
      g.stroke();
    }
    const [q, r] = at(3, hipY - S + 1);
    fill(g, disc(q, r, 2.6), look.mantle === 1 ? "#9a958d" : "#d7263d", "#fff4dc", 0.8);
  }

  head(g, look, b, at(1, hipY - S - 4), o.lit);

  if (b.tool && !toolOver.has(b.tool.kind)) tool(g, b.tool.kind, b.hands[2], b.hands[3], b.tool.a);
  arm(g, look, neck, b.hands[2], b.hands[3], false, c);
  if (b.back) (g.save(), g.scale(-1, 1), arm(g, look, [-neck[0], neck[1]], -b.hands[0], b.hands[1], false, c), g.restore());
  if (b.tool && toolOver.has(b.tool.kind)) tool(g, b.tool.kind, b.hands[2], b.hands[3], b.tool.a);
  g.restore();
}
const toolOver = new Set<Tool>(["book", "quill", "coin", "flask", "keys", "ledger", "duster"]);

function arm(g: G, look: Look, neck: [number, number], hx: number, hy: number, behind: boolean, c: Cloth) {
  const sx = neck[0] + (behind ? -7 : 5.5);
  const sy = neck[1] + 7;
  // An elbow: the arm is 34 long, what is left makes it bend.
  const dx = hx - sx;
  const dy = hy - sy;
  const l = Math.hypot(dx, dy) || 1;
  const bend = Math.sqrt(max(0, 17 * 17 - (Math.min(l, 34) / 2) ** 2));
  const side = behind ? -1 : dy > 0 ? -0.8 : 1;
  const ex = (sx + hx) / 2 - (dy / l) * bend * -side;
  const ey = (sy + hy) / 2 + (dx / l) * bend * -side + 1.5;
  const path = new Path2D();
  path.moveTo(sx, sy);
  path.quadraticCurveTo(ex, ey, hx, hy);
  const body = behind ? c.shade : c.fill;
  if (!behind) {
    g.strokeStyle = c.line;
    g.lineWidth = 9.4;
    g.stroke(path);
  }
  g.strokeStyle = body;
  g.lineWidth = behind ? 8 : 7;
  g.stroke(path);
  // The cuff opens near the hand.
  const a = Math.atan2(hy - ey, hx - ex);
  g.save();
  g.translate(hx, hy);
  g.rotate(a);
  fill(g, poly([-7, -3.8, -1.5, -5.2, -1.5, 5.2, -7, 3.8]), body, behind ? INK : c.line, 1);
  fill(g, disc(1.2, 0, 3.3, 2.9), behind ? "#a89f91" : SKIN, INK, 0.7);
  g.restore();
}

function belt(g: G, kind: NonNullable<Look["belt"]>, w: number, hipY: number, sway: number) {
  const y = hipY - 4;
  const p = new Path2D();
  p.moveTo(-w * 0.86, y - 0.5);
  p.quadraticCurveTo(0, y + 4, w * 0.84, y - 1);
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.stroke(p);
  g.strokeStyle = kind === "rope" ? "#b0a48e" : "#6b4a34";
  g.lineWidth = 2.6;
  g.stroke(p);
  if (kind === "rope") stroke(g, [5, y + 2, 5.6 + sway * 0.5, y + 15], "#b0a48e", 2);
  if (kind === "book") {
    fill(g, rect(4 + sway * 0.2, y + 3, 9, 12), "#7a2434", "#e2cd9f", 1);
    stroke(g, [6 + sway * 0.2, y + 6, 11 + sway * 0.2, y + 6], "#e2cd9f", 0.9);
  }
  if (kind === "purse") fill(g, new Path2D(`M${4 + sway * 0.2} ${y + 3} l7 0 l2 8 q-5 4 -11 0 z`), "#6b4a34", "#c9a27a", 0.9);
  if (kind === "keys") {
    g.strokeStyle = "#e2cd9f";
    g.lineWidth = 1.3;
    g.stroke(disc(8, y + 6, 3.6));
    for (const a of [-0.3, 0.1, 0.5]) stroke(g, [8, y + 9, 8 + sin(a + sway * 0.06) * 11, y + 9 + cos(a) * 10], "#e2cd9f", 1.4);
  }
}

function head(g: G, look: Look, b: Body, [hx, hy]: [number, number], lit?: boolean) {
  const c = look.cloth;
  const hat = look.hat ?? "hood";
  const line = lit ? "#fffaf0" : c.line;
  g.save();
  g.translate(hx, hy + b.headY);
  g.rotate(b.head + b.lean * 0.4);
  g.lineWidth = 1.35;
  if (look.collar) {
    fill(g, poly([-10, 4, -13, -11, -4, -5, 6, -4, 11, -9, 9, 5]), c.shade, line, 1.1);
  }
  const hooded = hat === "hood" || hat === "crown" || hat === "cowl" || hat === "wide";
  if (hooded) {
    const p = new Path2D();
    p.moveTo(-10, 4);
    p.bezierCurveTo(-15.5, -5, -14, -17, -7, -22.5);
    if (hat === "hood" || hat === "crown") {
      p.quadraticCurveTo(-11, -26, -18, -24.5 - b.sway * 0.5);
      p.quadraticCurveTo(-8, -33, 3, -27);
    } else p.quadraticCurveTo(-3, -28, 3, -27);
    p.bezierCurveTo(13, -24, 16, -11, 11.5, 2);
    p.quadraticCurveTo(1, 8, -10, 4);
    p.closePath();
    fill(g, p, c.fill);
    within(g, p, () => {
      g.strokeStyle = c.shade;
      for (let i = 0; i < 4; i++) {
        g.lineWidth = 1.8 - i * 0.3;
        g.beginPath();
        g.moveTo(-12 + i * 2.6, 5);
        g.quadraticCurveTo(-13.5 + i * 3, -11, -6 + i * 2.6, -24 + i);
        g.stroke();
      }
    });
    g.strokeStyle = line;
    g.lineWidth = lit ? 2.2 : 1.35;
    g.stroke(p);
    if (b.back) return void g.restore();
    // The night inside, edged by the turned cloth.
    fill(g, disc(5.2, -9.4, 8.2, 10.4), c.shade);
    fill(g, disc(5.8, -9, 7, 9.2), INK);
  } else {
    // A bare face in the shade of a cap or a helm.
    fill(g, disc(1, -10, 10.5, 12), "#2a2724", line, 1.2);
    if (b.back) return void g.restore();
    fill(g, disc(4.6, -8.6, 7.4, 9), INK);
  }
  if (look.beard) {
    const p = new Path2D("M-1 -4 C0 4 2 13 7 15 C12 11 13 3 12 -4 C8 0 3 0 -1 -4 Z");
    fill(g, p, look.beard, INK, 0.8);
    for (const i of [2.5, 6, 9.2]) stroke(g, [i, 0, i + 0.8, 10 - abs(i - 6)], "#8f887b", 0.8);
  }
  eyes(g, b.eyes, look.eyes ?? "#f2ede3");
  if (hat === "coif") {
    const p = new Path2D("M-11 -8 C-12 -20 -4 -25 3 -24 C10 -23 13 -17 12 -13 C4 -17 -4 -15 -7 -8 Z");
    fill(g, p, c.fill, line, 1.2);
    hatch(g, p, [-12, -25, 12, 18], { a: 1.8, gap: 2.4, w: 1, c: c.shade });
  }
  if (hat === "helm") {
    const p = new Path2D("M-12 -6 C-13 -22 -4 -27 2 -27 C10 -26 13.500 -19 13 -11 L15 -9.500 L-13 -5 Z");
    fill(g, p, "#6c6a70", "#d9d2c3", 1.2);
    hatch(g, p, [-13, -28, 14, 24], { a: 1.7, gap: 2.2, w: 1, c: "#26262b" });
    stroke(g, [2, -27, 1, -33], "#d9d2c3", 1.6);
    const f = new Path2D(`M1 -32 C-6 -40 -15 -38 -19 ${-29 + b.sway} C-12 -33 -6 -31 1 -28 Z`);
    fill(g, f, "#a31d32", "#f0707f", 1);
  }
  if (hat === "wide") {
    const p = new Path2D("M-20 -15 C-8 -21 13 -22 21 -14 C12 -16 -6 -14 -20 -15 Z");
    fill(g, p, "#b59b6c", "#f0dcb0", 1.1);
    const q = new Path2D("M-9 -17 C-9 -28 9 -29 10 -18 Z");
    fill(g, q, "#b59b6c", "#f0dcb0", 1.1);
    hatch(g, q, [-9, -28, 10, 12], { a: 1.4, gap: 2.2, w: 0.9, c: "#6b5836" });
    stroke(g, [-9, -18.5, 10, -19.5], "#a31d32", 2.2);
  }
  if (hat === "crown") {
    const p = new Path2D("M-9.500 -20 L-11.500 -31 L-6 -26 L-1.500 -35 L3 -27 L9.500 -33 L9 -21 C3 -24.500 -4 -23.500 -9.500 -20 Z");
    fill(g, p, "#c9a55c", "#fff0c8", 1.1);
    hatch(g, p, [-12, -35, 11, 16], { a: 1.6, gap: 2, w: 0.9, c: "#7a5c22" });
    for (const [u, v] of [[-1.500, -26.500], [-7, -24.500], [5, -26]] as const) fill(g, disc(u, v, 1.4), "#d7263d");
  }
  g.restore();
}
function eyes(g: G, state: Body["eyes"], c: string) {
  g.fillStyle = c;
  g.strokeStyle = c;
  g.lineWidth = 1.5;
  for (const ex of [3, 9]) {
    g.beginPath();
    if (state === "shut") (g.moveTo(ex - 1.9, -9), g.quadraticCurveTo(ex, -7.7, ex + 1.9, -9), g.stroke());
    else if (state === "happy") (g.moveTo(ex - 2, -8.6), g.quadraticCurveTo(ex, -12, ex + 2, -8.6), g.stroke());
    else (g.ellipse(ex, -9.6, 1.65, 2.3, 0, 0, TAU), g.fill());
  }
}

function cape(g: G, c: Cape, x: number, y: number, k: number, d: number, b: Body, look: Look, neck: [number, number], hipY: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < c.n; i++) pts.push([(c.p[i * 4]! - x) / (k * d), (c.p[i * 4 + 1]! - y) / (k * b.tall)]);
  if (pts.some(([u, v]) => Number.isNaN(u) || Number.isNaN(v))) return;
  const end = pts[pts.length - 1]!;
  const p = new Path2D();
  p.moveTo(neck[0] + 5, neck[1] + 2);
  p.lineTo(neck[0] - 5, neck[1] + 1);
  // The outer edge follows the chain.
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i - 1]!;
    const [qx, qy] = pts[i]!;
    const nx = -(qy - py);
    const ny = qx - px;
    const l = Math.hypot(nx, ny) || 1;
    const o = 3 + i * 1.5;
    p.lineTo(px / 2 + qx / 2 + (nx / l) * o, py / 2 + qy / 2 + (ny / l) * o);
  }
  p.lineTo(end[0] - 5, end[1] + 1.5);
  // The hem, in waves, back to the legs.
  const inner = [lerp(end[0], 6, 0.66), Math.min(-9, end[1] + 2)] as const;
  p.quadraticCurveTo(lerp(end[0], inner[0], 0.3), end[1] + 5, lerp(end[0], inner[0], 0.5), end[1] + 0.5);
  p.quadraticCurveTo(lerp(end[0], inner[0], 0.8), end[1] + 4, inner[0], inner[1]);
  p.quadraticCurveTo(6, hipY, neck[0] + 5, neck[1] + 2);
  p.closePath();
  fill(g, p, look.cloth.shade);
  within(g, p, () => {
    g.strokeStyle = look.cloth.fill;
    for (let s = 0; s < 4; s++) {
      g.lineWidth = 2.6 - s * 0.35;
      g.beginPath();
      g.moveTo(neck[0] - 3 + s * 2, neck[1] + 3);
      const f = s / 4;
      for (let i = 1; i < pts.length; i++) g.lineTo(lerp(pts[i]![0] - 3, 4, f * 0.8), pts[i]![1] + 1);
      g.stroke();
    }
  });
  g.strokeStyle = look.cloth.line;
  g.lineWidth = 1.2;
  g.stroke(p);
}

/** What a hand holds; `a` turns it. */
export function tool(g: G, kind: Tool, x: number, y: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.lineCap = "round";
  switch (kind) {
    case "hammer":
      stroke(g, [0, 5, 0, -21], INK, 4.6);
      stroke(g, [0, 5, 0, -21], "#8a7768", 3);
      fill(g, poly([-7, -29, 8, -29, 10, -26, 10, -21, -7, -21]), "#8d8b90", "#f2ede3", 1);
      hatch(g, rect(-7, -25, 17, 4), [-7, -25, 17, 4], { a: 0.9, gap: 2, w: 0.8, c: INK });
      break;
    case "lantern":
      stroke(g, [0, 0, 0, 5], "#d9d2c3", 1.4);
      g.strokeStyle = "#d9d2c3";
      g.lineWidth = 1.3;
      g.beginPath();
      g.arc(0, 8, 4, PI, 0);
      g.stroke();
      fill(g, poly([-6, 9, 6, 9, 3, 5, -3, 5]), "#3a3941", "#d9d2c3", 1);
      fill(g, rect(-5, 9, 10, 13), "#ee8a3a", "#d9d2c3", 1.2);
      fill(g, disc(0, 16, 2.4, 4), "#fff0cf");
      stroke(g, [0, 9, 0, 22], "#3a3941", 0.9);
      fill(g, rect(-6.5, 22, 13, 2.6), "#3a3941", "#d9d2c3", 1);
      break;
    case "book":
      g.rotate(-0.16);
      fill(g, new Path2D("M-11 -5 Q-5 -9 1 -5 Q7 -9 13 -5 L13 6 Q7 2 1 6 Q-5 2 -11 6 Z"), "#efe7d8", INK, 1);
      stroke(g, [1, -5, 1, 6], INK, 1);
      for (const i of [-2.5, 0, 2.5]) (stroke(g, [-8.5, i, -2, i + 0.6], "#8f887b", 0.8), stroke(g, [4, i + 0.6, 10.5, i], "#8f887b", 0.8));
      stroke(g, [-11.6, 7, 1, 7.6, 13.6, 7], "#7a2434", 2);
      break;
    case "ledger":
      fill(g, rect(-9, -9, 18, 14), "#7a2434", "#e2cd9f", 1.1);
      break;
    case "staff":
      stroke(g, [0, 46, 0, -40], INK, 4.4);
      stroke(g, [0, 46, 0, -40], "#8a7768", 2.8);
      stroke(g, [-0.8, 46, -0.8, -40], "#d3bfa8", 0.7);
      g.strokeStyle = "#c9a55c";
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, -46, 6, 0.8, TAU - 0.4);
      g.stroke();
      fill(g, disc(0, -46, 2.6), "#d7263d", "#ffd9dd", 0.8);
      break;
    case "can":
      fill(g, poly([-6, -3, 8, -3, 9, 11, -7, 11]), "#7e7c82", "#f2ede3", 1.1);
      stroke(g, [8, 8, 21, -4], INK, 4);
      stroke(g, [8, 8, 21, -4], "#7e7c82", 2.6);
      stroke(g, [18.5, -7, 24, -2], "#d9d2c3", 2.4);
      g.strokeStyle = "#d9d2c3";
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(1, -2, 6.5, PI, 0);
      g.stroke();
      break;
    case "quill":
      fill(g, new Path2D("M-1 6 Q-3 -10 9 -22 Q10 -7 0.500 6 Z"), "#f2ede3", INK, 0.7);
      stroke(g, [-1, 7, 6, -15], "#8f887b", 0.8);
      break;
    case "spyglass":
      fill(g, poly([-14, -3, 2, -3, 2, 3, -14, 3]), "#6b4a34", "#e2cd9f", 1);
      fill(g, poly([2, -4, 15, -5, 15, 5, 2, 4]), "#a58a5c", "#fff0c8", 1);
      break;
    case "broom":
      stroke(g, [0, -30, 0, 26], INK, 3.8);
      stroke(g, [0, -30, 0, 26], "#8a7768", 2.4);
      fill(g, poly([-3, 24, 3, 24, 8, 39, -8, 39]), "#b59b6c", INK, 1);
      for (const i of [-4, 0, 4]) stroke(g, [i * 0.4, 25, i, 38], "#6b5836", 0.9);
      break;
    case "flask":
      fill(g, new Path2D("M-2 -13 L2 -13 L2 -5 L7 4 Q7 8 3 8 L-3 8 Q-7 8 -7 4 L-2 -5 Z"), "rgba(200,206,226,.3)", "#f2ede3", 1.1);
      fill(g, new Path2D("M-4.500 0 L4.500 0 L6 4 Q6 7 3 7 L-3 7 Q-6 7 -6 4 Z"), "#4fa884");
      break;
    case "coin":
      fill(g, disc(3, -1, 3, 3), "#e2b95f", "#fff0c8", 0.9);
      break;
    case "keys":
      g.strokeStyle = "#e2cd9f";
      g.lineWidth = 1.6;
      g.stroke(disc(2, 5, 4.4));
      for (const i of [-3, 1, 5]) stroke(g, [i, 9, i + 0.6, 20], "#e2cd9f", 1.7);
      break;
    case "tongs":
      stroke(g, [-2, 2, 22, -3], "#8d8b90", 2);
      stroke(g, [-2, -2, 22, -1], "#8d8b90", 2);
      break;
    case "shears":
      stroke(g, [0, 0, 12, -3], "#d9d2c3", 1.8);
      stroke(g, [0, 0, 12, 3], "#d9d2c3", 1.8);
      break;
    case "halberd":
      stroke(g, [0, 52, 0, -58], INK, 4.4);
      stroke(g, [0, 52, 0, -58], "#8a7768", 2.8);
      fill(g, new Path2D("M-1.500 -58 L0 -76 L2 -58 Z"), "#a9a7ab", "#f2ede3", 1);
      fill(g, new Path2D("M1 -56 Q12 -60 15 -50 Q12 -38 1 -44 Z"), "#a9a7ab", "#f2ede3", 1);
      fill(g, poly([-1, -54, -9, -50, -1, -47]), "#a9a7ab", "#f2ede3", 1);
      break;
    case "duster":
      stroke(g, [0, 4, 0, -12], "#8a7768", 2.2);
      for (let i = -2; i <= 2; i++) stroke(g, [0, -11, i * 3.4, -23 + abs(i) * 1.6], i % 2 ? "#5e5b64" : "#8d8b90", 3.4);
      break;
  }
  g.restore();
}
