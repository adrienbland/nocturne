import type { G } from "./table";

/** The one who runs with a light: the same hat and the same scarf as at the duel, seen from further away. */
const HAT = new Path2D("M-42 -10C-26 -18 -10 -31 3 -35C16 -31 32 -18 46 -9C30 -4 -26 -4 -42 -10Z");
const INK = "#17171B";
const RIM = "#F2EDE3";
const TAU = Math.PI * 2;

export class Runner {
  /** Steps done, in turns of the legs. */
  phase = 0;
  /** 0 standing, 1 at full speed. */
  m = 0;
  /** A foot has just met the ground. */
  step = false;
  trip = 0;
  lamp = { x: 0, y: 0 };
  private swing = 0;
  private spin = 0;
  private rope = Array.from({ length: 12 }, (_, i) => ({ x: -i * 8, y: -88, px: -i * 8, py: -88 }));

  /** `v`: speed in body lengths, roughly; positions are relative to the feet. */
  move(dt: number, t: number, v: number) {
    this.m += (Math.min(1, v) - this.m) * Math.min(1, dt * 7);
    this.trip = Math.max(0, this.trip - dt * 3.2);
    const was = Math.floor(this.phase * 2);
    this.phase += dt * (this.m > 0.04 ? 1.1 + this.m * 1.9 : 0);
    this.step = Math.floor(this.phase * 2) !== was && this.m > 0.15;
    // The lamp swings from the end of its stick.
    this.spin += (-this.swing * 60 - this.spin * 3.5 + this.m * Math.cos(this.phase * TAU * 2) * 22 + this.trip * 30) * dt;
    this.swing += this.spin * dt;
    if (!dt) return;
    const r = this.rope;
    const [nx, ny] = this.neck(t);
    r[0]!.x = nx;
    r[0]!.y = ny;
    const s = dt * dt;
    for (let i = 1; i < r.length; i++) {
      const o = r[i]!;
      const [vx, vy] = [(o.x - o.px) * 0.92, (o.y - o.py) * 0.92];
      ((o.px = o.x), (o.py = o.y));
      o.x += vx + (-420 - 2300 * this.m + 240 * Math.sin(t * 2.1 + i)) * s;
      o.y += vy + (420 + (300 + 900 * this.m) * Math.sin(t * (3 + this.m * 9) - i * 0.8)) * s;
    }
    for (let q = 0; q < 4; q++)
      for (let i = 1; i < r.length; i++) {
        const [a, b] = [r[i - 1]!, r[i]!];
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const f = (d - 8) / d;
        const k = i > 1 ? 0.5 : 1;
        if (i > 1) ((a.x += (b.x - a.x) * f * 0.5), (a.y += (b.y - a.y) * f * 0.5));
        b.x -= (b.x - a.x) * f * k;
        b.y -= (b.y - a.y) * f * k;
      }
  }
  private hip(t: number): [number, number] {
    const up = this.m > 0.05 ? Math.abs(Math.sin(this.phase * TAU)) * 7 * this.m : Math.sin(t * 2) * 0.8;
    return [0, -47 - up + this.trip * 10 + (1 - this.m) * -3];
  }
  private neck(t: number): [number, number] {
    const [x, y] = this.hip(t);
    const lean = 0.08 + this.m * 0.36 + this.trip * 0.5;
    return [x + Math.sin(lean) * 42, y - Math.cos(lean) * 42];
  }
  draw(g: G, t: number, rim = RIM) {
    const [hx, hy] = this.hip(t);
    const [nx, ny] = this.neck(t);
    const lean = Math.atan2(nx - hx, hy - ny);
    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";
    const leg = (off: number, far: boolean) => {
      const a = (this.phase + off) * TAU;
      const th = Math.sin(a) * 0.95 * this.m + (1 - this.m) * (off ? 0.16 : -0.14) + 0.1 * this.m;
      const kn = Math.max(0.06, (0.62 + 0.85 * Math.sin(a - 1.9)) * this.m) + this.trip * 0.4;
      const [kx, ky] = [hx + Math.sin(th) * 25, hy + Math.cos(th) * 25];
      const [fx, fy] = [kx + Math.sin(th - kn) * 25, Math.min(-1, ky + Math.cos(th - kn) * 25)];
      g.strokeStyle = far ? "#0E0E10" : INK;
      g.lineWidth = 15;
      g.beginPath();
      g.moveTo(hx, hy);
      g.lineTo(kx, ky);
      g.stroke();
      g.lineWidth = 9.5;
      g.beginPath();
      g.moveTo(kx, ky);
      g.lineTo(fx, fy - 3);
      g.lineTo(fx + 8, fy - 2 + Math.sin(th - kn) * -5);
      g.stroke();
      g.strokeStyle = rim;
      g.globalAlpha = far ? 0.3 : 0.85;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(hx + 7, hy);
      g.quadraticCurveTo(kx + 8, ky - 2, fx + 5, fy - 5);
      g.stroke();
      g.globalAlpha = 1;
    };
    leg(0.5, true);
    this.cloth(g);
    leg(0, false);
    // The coat, whose tail flies behind.
    const fly = this.m * 26 + Math.sin(t * 9) * 3 * this.m;
    const p = new Path2D();
    p.moveTo(nx - 11, ny + 3);
    p.quadraticCurveTo(hx - 15, hy - 18, hx - 14 - fly, hy + 14 - fly * 0.3);
    p.quadraticCurveTo(hx - 4, hy + 13, hx + 13, hy + 8);
    p.quadraticCurveTo(hx + 17, hy - 18, nx + 12, ny + 5);
    p.closePath();
    g.fillStyle = INK;
    g.fill(p);
    g.save();
    g.clip(p);
    g.strokeStyle = rim;
    g.globalAlpha = 0.34;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 6; i++) (g.moveTo(nx + 2 + i * 2, ny + 4), g.quadraticCurveTo(hx + 2 + i * 3, hy - 14, hx - 8 + i * 4 - fly * (1 - i / 6), hy + 14));
    g.stroke();
    g.restore();
    g.strokeStyle = rim;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(hx + 13, hy + 8);
    g.quadraticCurveTo(hx + 17, hy - 18, nx + 12, ny + 5);
    g.stroke();
    g.strokeStyle = "#D7263D";
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(hx - 12 + Math.sin(lean) * 8, hy - 6);
    g.lineTo(hx + 14 + Math.sin(lean) * 8, hy - 4);
    g.stroke();
    // The stick and its lamp, held well in front.
    const [sx, sy] = [nx + 4, ny + 9];
    const [ax, ay] = [sx + 25, sy + 9 + Math.sin(this.phase * TAU * 2) * 3 * this.m];
    const [ex, ey] = [ax + 34, ay - 40];
    g.strokeStyle = "#A58A5C";
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(ax - 12, ay + 14);
    g.lineTo(ex, ey);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(ax, ay);
    g.stroke();
    g.strokeStyle = rim;
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(sx + 1, sy - 6);
    g.lineTo(ax, ay - 6);
    g.stroke();
    g.fillStyle = rim;
    g.beginPath();
    g.arc(ax + 2, ay, 4, 0, TAU);
    g.fill();
    this.lamp = { x: ex + Math.sin(this.swing) * 20, y: ey + Math.cos(this.swing) * 20 };
    g.save();
    g.translate(ex, ey);
    g.rotate(-this.swing);
    g.strokeStyle = rim;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 9);
    g.stroke();
    g.fillStyle = "#F7B27C";
    g.beginPath();
    g.ellipse(0, 20, 8.5, 11, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#FFE7C2";
    g.beginPath();
    g.ellipse(0, 21, 4, 6, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#17171B";
    g.fillRect(-5, 8, 10, 3);
    g.fillRect(-5, 29, 10, 3);
    g.restore();
    // Head and hat.
    g.translate(nx + 3, ny - 5);
    g.rotate(0.05 + this.m * 0.12 + this.trip * 0.3);
    g.scale(0.72, 0.72);
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(2, -10, 12.5, 15, 0.1, 0, TAU);
    g.fill();
    g.fill(HAT);
    g.save();
    g.clip(HAT);
    g.strokeStyle = rim;
    g.globalAlpha = 0.45;
    g.lineWidth = 1;
    g.beginPath();
    for (let i = -6; i <= 8; i++) (g.moveTo(3, -36), g.lineTo(i * 6.4, 0));
    g.stroke();
    g.restore();
    g.strokeStyle = rim;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(3, -35);
    g.bezierCurveTo(16, -31, 32, -18, 46, -9);
    g.stroke();
    g.restore();
  }
  private cloth(g: G) {
    const r = this.rope;
    const side = (k: number) =>
      r.map((o, i) => {
        const [a, b] = [r[Math.max(0, i - 1)]!, r[Math.min(r.length - 1, i + 1)]!];
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const w = (2.6 + 4 * Math.sin((i / (r.length - 1)) * 2.6)) * k;
        return [o.x - ((b.y - a.y) / l) * w, o.y + ((b.x - a.x) / l) * w] as const;
      });
    g.beginPath();
    side(1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    side(-1).reverse().forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    g.fillStyle = "#D7263D";
    g.fill();
  }
}
