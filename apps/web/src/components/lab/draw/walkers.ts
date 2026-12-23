import type { Body } from "../sim/body";
import { terrain, type Bump, type WalkerFrame } from "../sim/walkers";
import { C, font, lerp, lineageColor, num, ramp, at, type Drawer, type DrawOptions } from "./base";

const FLESH = ramp(["#F0707F", "#D7263D", "#8C1828", "#5A2A22"]);

/** A night walk: a red moon, hills that slide, metres engraved in the ground, and the whole litter behind its best. */
export class WalkerDrawer implements Drawer {
  private body: Body | null = null;
  private bumps: Bump[] = [];
  private cam = NaN;
  private lift = 0;
  private s = 100;
  private gy = 0;
  private w = 0;
  private epoch = -1;
  private dust: { x: number; y: number; vx: number; vy: number; age: number }[] = [];
  private wasUp: boolean[] = [];

  scene(s: unknown) {
    const { body, bumps } = s as { body: Body; bumps?: Bump[] };
    if (this.body !== body) this.cam = NaN;
    this.body = body;
    this.bumps = bumps ?? [];
    this.dust = [];
  }
  world(x: number, y: number): [number, number] {
    return [(x - this.w * 0.42) / this.s + this.cam, (this.gy - y) / this.s];
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: WalkerFrame, f: WalkerFrame, k: number, o: DrawOptions) {
    const body = this.body;
    if (!body) return;
    const a = fa.epoch === f.epoch && fa.x.length === f.x.length ? fa : f;
    const N = body.nodes.length;
    const M = body.muscles.length;
    const s = f.sel;
    if (f.epoch !== this.epoch) ((this.epoch = f.epoch), (this.dust = []), (this.wasUp = []));
    const target = lerp(a.cx[s]!, f.cx[s]!, k);
    if (Number.isNaN(this.cam)) this.cam = target;
    // A quick return to the start line between two generations, a soft follow the rest of the time.
    this.cam += (target - this.cam) * (1 - Math.exp(-o.dt * (Math.abs(target - this.cam) > 4 ? 9 : 5)));
    const tall = Math.max(1.6, ...body.nodes.map((n) => n[1]));
    this.s = h / Math.max(3.4, tall * 1.9);
    if (w / this.s < 5) this.s = w / 5;
    this.w = w;
    this.gy = h * (o.mini ? 0.8 : 0.74);
    this.lift += (this.floor(this.cam, f.relief) * 0.5 - this.lift) * (1 - Math.exp(-o.dt * 2));
    const S = this.s;
    const X = (x: number) => (x - this.cam) * S + w * 0.42;
    const Y = (y: number) => this.gy - (y - this.lift) * S;

    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    // Moon and hills.
    const mr = Math.min(w, h) * 0.17;
    const mx = w * 0.78 - ((this.cam * S * 0.012) % (w * 0.3));
    const my = h * 0.27;
    const halo = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * 3.2);
    halo.addColorStop(0, "rgba(140,24,40,.34)");
    halo.addColorStop(1, "rgba(140,24,40,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, w, h);
    g.fillStyle = C.crimson;
    g.beginPath();
    g.arc(mx, my, mr, 0, 7);
    g.fill();
    g.fillStyle = "#1A0D11";
    g.beginPath();
    g.arc(mx + mr * 0.42, my - mr * 0.28, mr * 0.88, 0, 7);
    g.fill();
    this.hills(g, w, h, 0.05, 0.3, "#141216", 1.7);
    this.hills(g, w, h, 0.14, 0.17, "#18161A", 0);

    // Ground, with the metres engraved in it.
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += this.bumps.length ? 3 : 8) g.lineTo(x, Y(this.floor((x - w * 0.42) / S + this.cam, f.relief)));
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = "#1D1D21";
    g.fill();
    g.strokeStyle = "#8E8A84";
    g.lineWidth = 1.5;
    g.beginPath();
    for (let x = 0; x <= w; x += this.bumps.length ? 3 : 8) {
      const y = Y(this.floor((x - w * 0.42) / S + this.cam, f.relief));
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
    const from = Math.floor(this.cam - (w * 0.45) / S) - 1;
    const to = Math.ceil(this.cam + (w * 0.6) / S) + 1;
    const under = h - this.gy;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    for (let m = from; m <= to; m++) {
      const y = Y(this.floor(m, f.relief));
      const big = m % 5 === 0;
      g.fillStyle = big ? C.ivoryDim : C.ink600;
      g.fillRect(X(m) - 0.75, y, 1.5, big ? 12 : 6);
      if (big && m >= 0 && !o.mini) {
        g.font = font(Math.min(under * 0.62, 92), 850);
        g.fillStyle = "#2A2A2F";
        g.fillText(String(m), X(m), this.gy + this.lift * S + under * 0.8);
      }
    }
    // Start and record.
    if (!o.mini) {
      const flag = (x: number, text: string, color: string) => {
        const y = Y(this.floor(x, f.relief));
        if (X(x) < -60 || X(x) > w + 60) return;
        g.strokeStyle = C.ivoryDim;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(X(x), y);
        g.lineTo(X(x), y - S * 1.15);
        g.stroke();
        const wave = o.still ? 0 : Math.sin(o.now / 260) * 3;
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(X(x), y - S * 1.15);
        g.quadraticCurveTo(X(x) + S * 0.18, y - S * 1.12 + wave, X(x) + S * 0.4, y - S * 1.03);
        g.quadraticCurveTo(X(x) + S * 0.18, y - S * 0.96 + wave, X(x), y - S * 0.88);
        g.fill();
        g.font = font(12, 700);
        g.textAlign = "left";
        g.fillStyle = C.ivory;
        g.fillText(text, X(x) + 6, y - S * 1.15 - 8);
        g.textAlign = "center";
      };
      if (f.record > 1) flag(f.record, `${num(f.record)} m`, C.crimson);
    }

    const nx = (c: number, i: number) => X(lerp(a.x[c * N + i]!, f.x[c * N + i]!, k));
    const ny = (c: number, i: number) => Y(lerp(a.y[c * N + i]!, f.y[c * N + i]!, k));
    g.lineCap = "round";
    g.lineJoin = "round";
    // Bests of the past, run again for real: ghosts with their generation above the head.
    const count = f.alive.length - f.ghosts.length;
    f.ghosts.forEach((gen, q) => {
      const c = count + q;
      const x = X(f.cx[c]!);
      if (x < -S * 2 || x > w + S * 2) return;
      const path = new Path2D();
      for (const [p, r] of body.bones) (path.moveTo(nx(c, p), ny(c, p)), path.lineTo(nx(c, r), ny(c, r)));
      g.strokeStyle = C.blue;
      g.globalAlpha = f.alive[c] ? 0.2 : 0.1;
      g.lineWidth = S * 0.13;
      g.stroke(path);
      g.globalAlpha = f.alive[c] ? 0.75 : 0.35;
      g.lineWidth = Math.max(1.2, S * 0.018);
      g.setLineDash([S * 0.05, S * 0.05]);
      g.stroke(path);
      g.setLineDash([]);
      g.beginPath();
      g.arc(nx(c, body.head), ny(c, body.head), S * 0.12, 0, 7);
      g.fillStyle = C.ink900;
      g.fill();
      g.stroke();
      if (!o.mini) {
        g.font = font(12, 700);
        g.fillStyle = C.blue;
        g.textAlign = "center";
        g.globalAlpha = f.alive[c] ? 1 : 0.6;
        g.fillText((o.words.gen ?? "{n}").replace("{n}", String(gen)), nx(c, body.head), ny(c, body.head) - S * 0.2);
      }
    });
    g.globalAlpha = 1;
    // The others: silhouettes in the colour of their family.
    // One stroke per family: a crowd of sixty costs no more than a few.
    const crowd = new Map<string, Path2D>();
    for (let c = 0; c < count; c++) {
      if (c === s) continue;
      const x = X(f.cx[c]!);
      if (x < -S * 2 || x > w + S * 2) continue;
      const key = `${f.alive[c] ? 1 : 0}${lineageColor(f.lineage[c]!)}${c % 3}`;
      let path = crowd.get(key);
      if (!path) crowd.set(key, (path = new Path2D()));
      for (const [p, q] of body.bones) (path.moveTo(nx(c, p), ny(c, p)), path.lineTo(nx(c, q), ny(c, q)));
      const [hx, hy] = [nx(c, body.head), ny(c, body.head)];
      path.moveTo(hx + S * 0.1, hy);
      path.arc(hx, hy, S * 0.1, 0, 7);
    }
    g.lineWidth = Math.max(2, S * 0.035);
    for (const [key, path] of crowd) {
      g.globalAlpha = key[0] === "1" ? 0.36 : 0.12;
      g.strokeStyle = key.slice(1, 8);
      g.stroke(path);
    }
    g.globalAlpha = 1;

    // Dust under the feet of the best one.
    if (!o.mini && !o.still) {
      for (let i = 0; i < N; i++) {
        const low = f.y[s * N + i]! - this.floor(f.x[s * N + i]!, f.relief) < 0.07;
        if (low && this.wasUp[i] && f.alive[s]) for (let d = 0; d < 5; d++) this.dust.push({ x: f.x[s * N + i]!, y: this.floor(f.x[s * N + i]!, f.relief) + 0.03, vx: Math.random() * 0.9 - 0.75, vy: Math.random() * 0.7 + 0.1, age: 0 });
        this.wasUp[i] = !low;
      }
      this.dust = this.dust.filter((d) => (d.age += o.dt) < 0.7);
      g.fillStyle = C.ivoryDim;
      for (const d of this.dust) {
        d.x += d.vx * o.dt;
        d.y = Math.max(this.floor(d.x, f.relief) + 0.02, d.y + d.vy * o.dt);
        d.vy -= 1.6 * o.dt;
        g.globalAlpha = 0.5 * (1 - d.age / 0.7);
        g.beginPath();
        g.arc(X(d.x), Y(d.y), S * (0.012 + d.age * 0.03), 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // The best: flesh, muscles that swell and redden, then bones.
    const tint = lineageColor(f.lineage[s]!);
    const flesh = () => {
      g.beginPath();
      for (const [p, q] of body.bones) (g.moveTo(nx(s, p), ny(s, p)), g.lineTo(nx(s, q), ny(s, q)));
      g.stroke();
    };
    g.strokeStyle = C.ink950;
    g.globalAlpha = 0.85;
    g.lineWidth = S * 0.23;
    flesh();
    g.globalAlpha = 0.24;
    g.strokeStyle = tint;
    g.lineWidth = S * 0.19;
    flesh();
    g.globalAlpha = 1;
    for (let i = 0; i < M; i++) {
      const [p, q] = body.muscles[i]!;
      const m = lerp(a.m[s * M + i]!, f.m[s * M + i]!, k); // -1 short, 1 long
      const x1 = nx(s, p);
      const y1 = ny(s, p);
      const x2 = nx(s, q);
      const y2 = ny(s, q);
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const fat = S * (0.045 - m * 0.026);
      const ux = (-(y2 - y1) / len) * fat;
      const uy = ((x2 - x1) / len) * fat;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      g.fillStyle = at(FLESH, (m + 1) / 2);
      g.beginPath();
      g.moveTo(x1, y1);
      g.quadraticCurveTo(cx + ux * 2, cy + uy * 2, x2, y2);
      g.quadraticCurveTo(cx - ux * 2, cy - uy * 2, x1, y1);
      g.fill();
    }
    g.strokeStyle = f.alive[s] ? C.ivory : C.ivoryLow;
    g.lineWidth = S * 0.052;
    flesh();
    for (let i = 0; i < N; i++) {
      if (i === body.head) continue;
      g.fillStyle = C.ink950;
      g.strokeStyle = C.ivory;
      g.lineWidth = S * 0.022;
      g.beginPath();
      g.arc(nx(s, i), ny(s, i), S * 0.036, 0, 7);
      g.fill();
      g.stroke();
    }
    const hx = nx(s, body.head);
    const hy = ny(s, body.head);
    g.fillStyle = f.alive[s] ? C.ivory : C.ivoryLow;
    g.beginPath();
    g.arc(hx, hy, S * 0.135, 0, 7);
    g.fill();
    g.fillStyle = C.ink950;
    const blink = !o.still && o.now % 3700 < 110;
    g.beginPath();
    g.ellipse(hx + S * 0.055, hy - S * 0.015, S * 0.027, blink ? S * 0.004 : S * 0.036, 0, 0, 7);
    g.fill();
  }

  private floor(x: number, relief: number) {
    return terrain(x, relief, this.bumps);
  }
  private hills(g: CanvasRenderingContext2D, w: number, h: number, speed: number, height: number, color: string, phase: number) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    const off = this.cam * this.s * speed;
    for (let x = 0; x <= w + 10; x += 10) {
      const u = (x + off) / 210 + phase;
      g.lineTo(x, this.gy - h * height * (0.5 + 0.28 * Math.sin(u) + 0.18 * Math.sin(u * 2.3 + 1) + 0.07 * Math.sin(u * 5.1)));
    }
    g.lineTo(w + 10, h);
    g.fill();
  }
}
