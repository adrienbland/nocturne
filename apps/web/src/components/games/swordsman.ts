import type { G } from "./table";

/**
 * Someone who holds a sword, in ink: robe, hat, scarf, blade. He looks right; the other one is him,
 * mirrored. A stance is a few numbers, and each goes to its new value like a weight on a spring, so
 * that every gesture has a beginning, a middle and something left over.
 */
export interface Stance {
  /** Hips: forward, and height above the ground. */
  hx: number;
  hy: number;
  lean: number;
  head: number;
  /** The hands, from the shoulder. */
  x: number;
  y: number;
  /** The blade: 0 forward, negative up. */
  a: number;
  ff: number;
  bf: number;
}
const S = (hx: number, hy: number, lean: number, head: number, x: number, y: number, a: number, ff: number, bf: number): Stance => ({ hx, hy, lean, head, x, y, a, ff, bf });
export const STANCES = {
  guard: S(0, 82, 0.06, 0, 36, 22, -0.95, 34, -32),
  rest: S(0, 88, -0.02, 0.12, 20, 46, 1.15, 22, -20),
  // Gathering a blow, then letting it go.
  upTell: S(-10, 88, -0.14, -0.1, 2, -50, -2.35, 26, -34),
  upBlow: S(26, 70, 0.36, 0.1, 54, 24, 0.42, 66, -46),
  rightTell: S(-20, 74, -0.02, 0, -16, 6, -0.03, 38, -44),
  rightBlow: S(34, 68, 0.3, 0, 74, -4, 0.02, 80, -58),
  downTell: S(-8, 62, 0.22, -0.16, -26, 50, 2.75, 38, -44),
  downBlow: S(20, 80, 0.02, -0.12, 50, -20, -0.98, 58, -42),
  // Stopping one.
  upWard: S(-4, 70, -0.02, -0.2, 26, -44, -0.2, 34, -42),
  rightWard: S(-10, 74, -0.06, 0, 40, 6, -1.42, 32, -46),
  downWard: S(-4, 64, 0.16, 0.14, 38, 40, 0.98, 42, -40),
  // Drawn and gone through.
  ready: S(-16, 60, 0.42, -0.2, -22, 34, 3.0, 54, -60),
  through: S(40, 58, 0.56, -0.16, 62, 10, -0.12, 86, -78),
  hurt: S(-26, 74, -0.44, -0.4, -10, 26, -2.2, 22, -44),
  kneel: S(-6, 46, 0.34, 0.5, 30, 42, 1.35, 42, -44),
} satisfies Record<string, Stance>;
export type StanceName = keyof typeof STANCES;
const KEYS = Object.keys(STANCES.guard) as (keyof Stance)[];

export interface Look {
  ink: string;
  rim: string;
  scarf: string;
  belt: string;
  hat: "straw" | "horns" | "hood" | "crown" | "none";
  eyes?: string;
  blade: number;
  size: number;
  /** A second blade in the other hand. */
  twin?: boolean;
}
export const HERO: Look = { ink: "#17171B", rim: "#F2EDE3", scarf: "#D7263D", belt: "#D7263D", hat: "straw", blade: 118, size: 1 };

const TAU = Math.PI * 2;
/** The shortest way round for an angle. */
const turn = (from: number, to: number) => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};

export class Swordsman {
  p: Stance;
  private v: Stance;
  goal: StanceName = "guard";
  /** How hard he goes to it. */
  private k = 170;
  private c = 22;
  x: number;
  look: Look;
  face: 1 | -1;
  /** 0 there, 1 gone in smoke. */
  gone = 0;
  private scarf: { x: number; y: number; px: number; py: number }[];
  /** Where the blade has just been: the light it leaves. */
  private trail: { x: number; y: number; bx: number; by: number; age: number }[] = [];
  tip = { x: 0, y: 0 };
  hand = { x: 0, y: 0 };
  neck = { x: 0, y: 0 };

  constructor(x: number, face: 1 | -1, look: Look) {
    this.x = x;
    this.face = face;
    this.look = look;
    this.p = { ...STANCES.guard };
    this.v = S(0, 0, 0, 0, 0, 0, 0, 0, 0);
    this.scarf = Array.from({ length: 11 }, (_, i) => ({ x: x - face * i * 9, y: -150, px: x - face * i * 9, py: -150 }));
  }
  /** `hard`: stiffness of the arm; a blow is near 900, a breath 60. */
  go(goal: StanceName, hard = 170) {
    this.goal = goal;
    this.k = hard;
    this.c = 2 * Math.sqrt(hard) * (hard > 500 ? 0.62 : 0.82);
  }
  snap(goal: StanceName) {
    this.goal = goal;
    this.p = { ...STANCES[goal] };
    for (const k of KEYS) this.v[k] = 0;
  }
  step(dt: number, t: number, wind = 1) {
    const to = STANCES[this.goal];
    const n = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / n;
    for (let q = 0; q < n; q++)
      for (const k of KEYS) {
        const d = k === "a" ? turn(this.p.a, to.a) : to[k] - this.p[k];
        this.v[k] += (d * this.k - this.v[k] * this.c) * h;
        this.p[k] += this.v[k] * h;
      }
    this.places(t);
    // The scarf: a rope in the wind, fixed at the neck.
    if (dt > 0) {
      const rope = this.scarf;
      rope[0]!.x = this.neck.x;
      rope[0]!.y = this.neck.y;
      const s = dt * dt;
      for (let i = 1; i < rope.length; i++) {
        const o = rope[i]!;
        const vx = (o.x - o.px) * 0.93;
        const vy = (o.y - o.py) * 0.93;
        o.px = o.x;
        o.py = o.y;
        o.x += vx + (-560 * wind - 260 * Math.sin(t * 2.3 + i * 0.7)) * s;
        o.y += vy + (260 + 420 * Math.sin(t * 3.1 + i * 0.9 + this.x)) * s;
      }
      for (let r = 0; r < 4; r++)
        for (let i = 1; i < rope.length; i++) {
          const a = rope[i - 1]!;
          const b = rope[i]!;
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          const f = (d - 9.5 * this.look.size) / d;
          if (i > 1) ((a.x += (b.x - a.x) * f * 0.5), (a.y += (b.y - a.y) * f * 0.5));
          const m = i > 1 ? 0.5 : 1;
          b.x -= (b.x - a.x) * f * m;
          b.y -= (b.y - a.y) * f * m;
        }
    }
    const fast = Math.abs(this.v.a) + (Math.abs(this.v.x) + Math.abs(this.v.y)) * 0.012;
    for (const q of this.trail) q.age += dt;
    while (this.trail.length && this.trail[0]!.age > 0.13) this.trail.shift();
    if (dt > 0 && fast > 9) this.trail.push({ x: this.tip.x, y: this.tip.y, bx: this.hand.x + (this.tip.x - this.hand.x) * 0.35, by: this.hand.y + (this.tip.y - this.hand.y) * 0.35, age: 0 });
  }
  /** Puts him, and all he wears, elsewhere at once. */
  jump(x: number, face: 1 | -1) {
    const d = x - this.x;
    this.x = x;
    this.face = face;
    this.trail = [];
    for (const o of this.scarf) ((o.x += d), (o.px += d));
  }
  private places(t: number) {
    const { p, look, face } = this;
    const z = look.size;
    const breath = Math.sin(t * 2.1 + this.x) * 1.5;
    const sx = p.hx + Math.sin(p.lean) * 64;
    const sy = -p.hy - Math.cos(p.lean) * 64 - breath;
    const out = (x: number, y: number) => ({ x: this.x + x * z * face, y: y * z });
    this.neck = out(sx - 4, sy - 6);
    this.hand = out(sx + p.x, sy + p.y);
    this.tip = out(sx + p.x + Math.cos(p.a) * look.blade, sy + p.y + Math.sin(p.a) * look.blade);
  }

  draw(g: G, t: number) {
    if (this.gone >= 1) return;
    const { p, look, face } = this;
    g.save();
    g.globalAlpha *= 1 - this.gone;
    this.light(g);
    this.cloth(g);
    g.translate(this.x, 0);
    g.scale(face * look.size, look.size);
    if (this.gone > 0) g.transform(1, 0, 0, 1 - this.gone * 0.15, 0, 0);
    const breath = Math.sin(t * 2.1 + this.x) * 1.5;
    const [hx, hy] = [p.hx, -p.hy];
    const [sx, sy] = [hx + Math.sin(p.lean) * 64, hy - Math.cos(p.lean) * 64 - breath];
    const [mx, my] = [sx + p.x, sy + p.y];
    g.lineJoin = "round";
    g.lineCap = "round";

    // The far arm.
    this.arm(g, sx - 8, sy + 4, mx - Math.cos(p.a) * 14, my - Math.sin(p.a) * 14, 0.7);
    // Wide trousers: two folds that meet between the knees.
    const knee = Math.max(18, p.hy * 0.45);
    const legs = new Path2D();
    legs.moveTo(hx - 17, hy - 2);
    legs.bezierCurveTo(hx - 30, hy + knee, p.bf - 22, -24, p.bf - 23, -3);
    legs.quadraticCurveTo(p.bf, 3, p.bf + 20, -3);
    legs.quadraticCurveTo((p.bf + hx) / 2 + 12, -24, hx + 1, hy + knee + 10);
    legs.quadraticCurveTo((p.ff + hx) / 2 - 4, -26, p.ff - 18, -3);
    legs.quadraticCurveTo(p.ff + 4, 3, p.ff + 24, -3);
    legs.bezierCurveTo(p.ff + 20, -30, hx + 32, hy + knee, hx + 17, hy - 2);
    legs.closePath();
    g.fillStyle = look.ink;
    g.fill(legs);
    // Its pleats, cut by the light.
    g.save();
    g.clip(legs);
    g.strokeStyle = look.rim;
    g.lineWidth = 1;
    g.globalAlpha *= 0.34;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const f = i / 5;
      g.moveTo(hx + 4 + f * 12, hy);
      g.quadraticCurveTo(hx + 8 + f * 22, hy + knee, p.ff - 14 + f * 34, 0);
    }
    for (let i = 0; i < 4; i++) {
      g.moveTo(hx - 14 + i * 5, hy);
      g.quadraticCurveTo(hx - 22 + i * 6, hy + knee, p.bf - 18 + i * 11, 0);
    }
    g.stroke();
    g.restore();
    // The edge the moon lights.
    g.strokeStyle = look.rim;
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(hx + 17, hy - 2);
    g.bezierCurveTo(hx + 32, hy + knee, p.ff + 20, -30, p.ff + 24, -3);
    g.stroke();
    // Feet.
    g.fillStyle = look.ink;
    for (const f of [p.ff, p.bf]) (g.beginPath(), g.ellipse(f + 10, -2, 15, 4, 0, 0, TAU), g.fill());

    // The robe.
    const n = [Math.cos(p.lean), Math.sin(p.lean)] as const;
    const at = (u: number, v: number) => [hx + (sx - hx) * v + n[0] * u, hy + (sy - hy) * v + n[1] * u] as const;
    const robe = new Path2D();
    const pts = [at(-17, -0.1), at(-20, 0.4), at(-27, 0.86), at(-16, 1.06), at(0, 1.12), at(16, 1.06), at(25, 0.88), at(19, 0.4), at(17, -0.1)];
    robe.moveTo(...pts[0]!);
    for (let i = 1; i < pts.length; i++) robe.quadraticCurveTo(...pts[i - 1]!, (pts[i - 1]![0] + pts[i]![0]) / 2, (pts[i - 1]![1] + pts[i]![1]) / 2);
    robe.lineTo(...pts.at(-1)!);
    robe.closePath();
    g.fillStyle = look.ink;
    g.fill(robe);
    g.save();
    g.clip(robe);
    g.strokeStyle = look.rim;
    g.lineWidth = 1;
    g.globalAlpha *= 0.38;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const v = 0.12 + i * 0.1;
      g.moveTo(...at(6 + i * 0.4, v));
      g.lineTo(...at(30, v + 0.1));
    }
    g.stroke();
    g.restore();
    g.strokeStyle = look.rim;
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(...at(18, 0));
    g.quadraticCurveTo(...at(20, 0.5), ...at(24, 0.9));
    g.stroke();
    // The fold of the collar and the belt.
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(...at(-8, 1.06));
    g.lineTo(...at(14, 0.45));
    g.stroke();
    g.strokeStyle = look.belt;
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(...at(-17, 0.06));
    g.lineTo(...at(17, 0.06));
    g.stroke();
    // The empty sheath, at the back.
    g.strokeStyle = look.ink;
    g.lineWidth = 7;
    const [bx, by] = at(-6, 0.05);
    g.beginPath();
    g.moveTo(bx + 12, by - 5);
    g.quadraticCurveTo(bx - 30, by + 12, bx - 76, by + 22);
    g.stroke();
    g.strokeStyle = look.rim;
    g.globalAlpha *= 0.6;
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(bx + 10, by - 9);
    g.quadraticCurveTo(bx - 30, by + 8, bx - 76, by + 18);
    g.stroke();
    g.globalAlpha /= 0.6;

    this.headOf(g, sx, sy, p.lean * 0.4 + p.head);
    this.blade(g, mx, my, p.a, look.blade);
    if (look.twin) this.blade(g, sx - 14, sy + 34, 2.5 - p.a * 0.2, look.blade * 0.72);
    this.arm(g, sx + 6, sy + 6, mx, my, 1);
    g.restore();
  }

  private arm(g: G, x: number, y: number, hx: number, hy: number, light: number) {
    const { look } = this;
    const [a, b] = [36, 36];
    const d = Math.min(a + b - 1, Math.max(8, Math.hypot(hx - x, hy - y)));
    const w = Math.atan2(hy - y, hx - x);
    const bend = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
    const ex = x + Math.cos(w + bend) * a;
    const ey = y + Math.sin(w + bend) * a;
    // The sleeve is wide at the wrist and hangs.
    const nx = -Math.sin(w);
    const ny = Math.cos(w);
    const p = new Path2D();
    p.moveTo(x - nx * 11, y - ny * 11);
    p.quadraticCurveTo(ex - nx * 9, ey - ny * 9, hx - Math.cos(w) * 12 - nx * 6, hy - Math.sin(w) * 12 - ny * 6);
    p.lineTo(hx - Math.cos(w) * 16 + 2, hy - Math.sin(w) * 16 + 24);
    p.quadraticCurveTo(ex + 2, ey + 22, x + nx * 10, y + ny * 10);
    p.closePath();
    g.fillStyle = look.ink;
    g.fill(p);
    g.strokeStyle = look.rim;
    g.globalAlpha *= light;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x - nx * 11, y - ny * 11);
    g.quadraticCurveTo(ex - nx * 9, ey - ny * 9, hx - Math.cos(w) * 12 - nx * 6, hy - Math.sin(w) * 12 - ny * 6);
    g.lineTo(hx - Math.cos(w) * 16 + 2, hy - Math.sin(w) * 16 + 24);
    g.stroke();
    g.globalAlpha /= light;
    g.fillStyle = look.rim;
    g.beginPath();
    g.arc(hx, hy, 4.6, 0, TAU);
    g.fill();
  }

  private blade(g: G, x: number, y: number, a: number, long: number) {
    const { look } = this;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.strokeStyle = look.ink;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-26, 0);
    g.lineTo(6, 0);
    g.stroke();
    g.strokeStyle = look.belt;
    g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i < 5; i++) (g.moveTo(-24 + i * 6, -3), g.lineTo(-20 + i * 6, 3));
    g.stroke();
    const b = new Path2D();
    b.moveTo(8, -2.6);
    b.quadraticCurveTo(long * 0.55, -7.5, long, -11);
    b.quadraticCurveTo(long * 0.6, -1.6, 8, 2.6);
    b.closePath();
    g.fillStyle = "#F2EDE3";
    g.fill(b);
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(10, 0);
    g.quadraticCurveTo(long * 0.55, -4, long * 0.92, -8.6);
    g.stroke();
    g.fillStyle = "#A58A5C";
    g.fillRect(5, -7, 3.4, 14);
    g.restore();
  }

  private headOf(g: G, sx: number, sy: number, tilt: number) {
    const { look } = this;
    g.save();
    g.translate(sx + 3, sy - 12);
    g.rotate(tilt);
    g.fillStyle = look.ink;
    g.beginPath();
    g.ellipse(2, -10, 12.5, 15, 0.1, 0, TAU);
    g.fill();
    g.strokeStyle = look.rim;
    g.lineWidth = 1.5;
    if (look.hat !== "straw") {
      g.beginPath();
      g.ellipse(2, -10, 12.5, 15, 0.1, -0.9, 1.1);
      g.stroke();
    }
    if (look.eyes) {
      g.fillStyle = look.eyes;
      g.beginPath();
      g.moveTo(5, -13);
      g.lineTo(14, -10.5);
      g.lineTo(6, -9.5);
      g.closePath();
      g.fill();
    }
    if (look.hat === "straw") {
      const h = new Path2D("M-42 -10C-26 -18 -10 -31 3 -35C16 -31 32 -18 46 -9C30 -4 -26 -4 -42 -10Z");
      g.fillStyle = look.ink;
      g.fill(h);
      g.save();
      g.clip(h);
      g.globalAlpha *= 0.42;
      g.lineWidth = 0.9;
      g.beginPath();
      for (let i = -6; i <= 8; i++) (g.moveTo(3, -36), g.lineTo(i * 6.4, 0));
      g.stroke();
      g.restore();
      g.beginPath();
      g.moveTo(3, -35);
      g.bezierCurveTo(16, -31, 32, -18, 46, -9);
      g.stroke();
      if (look.eyes) {
        g.fillStyle = look.eyes;
        g.fillRect(8, -4, 8, 2.4);
      }
    } else if (look.hat === "horns") {
      g.fillStyle = look.rim;
      for (const m of [-1, 1]) {
        g.beginPath();
        g.moveTo(2 + m * 5, -23);
        g.quadraticCurveTo(2 + m * 16, -34, 4 + m * 12, -52);
        g.quadraticCurveTo(2 + m * 20, -36, 2 + m * 11, -20);
        g.fill();
      }
    } else if (look.hat === "crown") {
      g.fillStyle = look.belt;
      g.beginPath();
      g.moveTo(-12, -20);
      for (const [x, y] of [[-15, -38], [-7, -27], [-3, -46], [3, -28], [9, -44], [10, -26], [18, -36], [15, -18]] as const) g.lineTo(x, y);
      g.fill();
    } else if (look.hat === "hood") {
      const h = new Path2D("M-20 8C-26 -20 -8 -38 14 -30C24 -26 20 -14 14 -4C10 -18 -2 -22 -6 -8C-8 0 -6 8 -20 8Z");
      g.fillStyle = look.ink;
      g.fill(h);
      g.stroke(new Path2D("M-8 -30C2 -36 16 -34 18 -22"));
    }
    g.restore();
  }

  private cloth(g: G) {
    const r = this.scarf;
    const up: [number, number][] = [];
    const down: [number, number][] = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[Math.max(0, i - 1)]!;
      const b = r[Math.min(r.length - 1, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const w = (3.4 + 4.4 * Math.sin((i / (r.length - 1)) * 2.6)) * this.look.size;
      up.push([r[i]!.x - ((b.y - a.y) / l) * w, r[i]!.y + ((b.x - a.x) / l) * w]);
      down.push([r[i]!.x + ((b.y - a.y) / l) * w, r[i]!.y - ((b.x - a.x) / l) * w]);
    }
    g.beginPath();
    up.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    down.reverse().forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    g.fillStyle = this.look.scarf;
    g.fill();
    g.strokeStyle = "rgb(14 14 16 / .5)";
    g.lineWidth = 1;
    g.beginPath();
    r.forEach((o, i) => (i ? g.lineTo(o.x, o.y) : g.moveTo(o.x, o.y)));
    g.stroke();
  }
  private light(g: G) {
    const l = this.trail;
    if (l.length < 2) return;
    const own = g.globalAlpha;
    for (let i = 1; i < l.length; i++) {
      const [a, b] = [l[i - 1]!, l[i]!];
      g.globalAlpha = own * Math.max(0, 1 - b.age / 0.13) * 0.5 * (i / l.length);
      g.fillStyle = "#F2EDE3";
      g.beginPath();
      g.moveTo(a.bx, a.by);
      g.lineTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.lineTo(b.bx, b.by);
      g.fill();
    }
    g.globalAlpha = own;
  }
}
