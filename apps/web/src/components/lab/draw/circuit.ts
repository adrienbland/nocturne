import type { CircuitFrame } from "../sim/circuit";
import { CONE_R, RAYS, type Cone } from "../sim/circuit";
import { TRACK_H, TRACK_W, type Track } from "../sim/track";
import { at, C, Layer, lerp, lerpAngle, lineageColor, ramp, View, type Drawer, type DrawOptions } from "./base";

const PACE = ramp(["#D7263D", "#EE8A3A", "#E8C47A", "#F7F3EC"]);
const NEAR = ramp(["#7CCBA8", "#E8C47A", "#EE8A3A", "#F0707F"]);

/** A road drawn like a map: contour lines around it, kerbs in the bends, tyre marks that stay. */
export class CircuitDrawer implements Drawer {
  private view = new View();
  private layer = new Layer();
  private rev = 0;
  private track: (Track & { cones?: Cone[] }) | null = null;
  private road = new Path2D();
  private kerbs: [Path2D, Path2D] = [new Path2D(), new Path2D()];
  private trail: number[] = [];
  private epoch = -1;
  private sel = -1;
  private marks: { x: number; y: number; px: number; py: number; w: number }[] = [];

  scene(s: unknown) {
    const t = s as Track;
    this.track = t;
    this.rev++;
    this.marks = [];
    this.trail = [];
    this.road = new Path2D();
    for (let i = 0; i < t.n; i++) this.road.lineTo(t.x[i]!, t.y[i]!);
    this.road.closePath();
    this.kerbs = [new Path2D(), new Path2D()];
    for (let i = 0; i < t.n; i++) {
      const j = (i + 1) % t.n;
      if (Math.abs(t.k[i]!) < 1 / 190) continue;
      const side = Math.sign(t.k[i]!); // inside of the bend
      const p = this.kerbs[i >> 1 & 1]!;
      const r = side * (t.half - 1);
      p.moveTo(t.x[i]! - Math.sin(t.a[i]!) * r, t.y[i]! + Math.cos(t.a[i]!) * r);
      p.lineTo(t.x[j]! - Math.sin(t.a[j]!) * r, t.y[j]! + Math.cos(t.a[j]!) * r);
    }
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: CircuitFrame, f: CircuitFrame, k: number, o: DrawOptions) {
    const t = this.track;
    if (!t) return;
    const a = fa.epoch === f.epoch ? fa : f;
    const px = (i: number) => lerp(a.x[i]!, f.x[i]!, k);
    const py = (i: number) => lerp(a.y[i]!, f.y[i]!, k);
    if (f.epoch !== this.epoch || f.sel !== this.sel) {
      if (f.epoch !== this.epoch) this.marks = this.marks.map((m) => ({ ...m, w: m.w * 0.72 })).filter((m) => m.w > 0.12);
      this.epoch = f.epoch;
      this.sel = f.sel;
      this.trail = [];
    }
    const s = f.sel;
    this.view.fit(w, h, TRACK_W, TRACK_H, o.mini ? 0 : 4);
    if (s >= 0) this.view.follow(o.follow, w, h, px(s) + Math.cos(f.a[s]!) * 60, py(s) + Math.sin(f.a[s]!) * 60, Math.max(2.3, 700 / w + 1.2), o.dt);
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    this.view.apply(g);
    g.lineJoin = "round";
    g.lineCap = "round";

    const M = 150; // the contour lines go past the edge
    this.layer.draw(g, `${this.rev}${o.mini}`, -M, -M, TRACK_W + M * 2, TRACK_H + M * 2, this.view.s, (q) => this.ground(q, t, o.mini));
    g.lineCap = "butt";

    // Tyre marks.
    if (!o.mini) {
      for (let i = 0; i < f.x.length; i++)
        if (f.alive[i] && f.slide[i] && a !== f && this.marks.length < 1600) this.marks.push({ px: a.x[i]!, py: a.y[i]!, x: f.x[i]!, y: f.y[i]!, w: 1 });
      if (this.marks.length >= 1600) this.marks.splice(0, 300);
      g.lineWidth = 2.6;
      for (const alpha of [1, 0.72, 0.5, 0.3]) {
        g.strokeStyle = `rgba(8,8,10,${alpha * 0.4})`;
        g.beginPath();
        for (const m of this.marks) if (m.w <= alpha + 0.01 && m.w > alpha - 0.25) (g.moveTo(m.px, m.py), g.lineTo(m.x, m.y));
        g.stroke();
      }
    }

    // The line of the leader, coloured by its speed.
    if (s >= 0) {
      this.trail.push(px(s), py(s), lerp(a.v[s]!, f.v[s]!, k));
      const max = o.mini ? 260 : 900;
      if (this.trail.length > max * 3) this.trail.splice(0, this.trail.length - max * 3);
      g.lineCap = "butt";
      g.lineWidth = o.mini ? 5 : 3.2;
      const n = this.trail.length / 3;
      // By short pieces of one colour: a stroke per picture would cost hundreds.
      const piece = 8;
      for (let i = 1; i < n; i += piece) {
        g.globalAlpha = 0.75 * (i / n) ** 0.8;
        g.strokeStyle = at(PACE, (this.trail[i * 3 + 2]! - 80) / 240);
        g.beginPath();
        g.moveTo(this.trail[i * 3 - 3]!, this.trail[i * 3 - 2]!);
        for (let q = i; q < Math.min(n, i + piece); q++) {
          const far = Math.hypot(this.trail[q * 3]! - this.trail[q * 3 - 3]!, this.trail[q * 3 + 1]! - this.trail[q * 3 - 2]!) > 90;
          if (far) g.moveTo(this.trail[q * 3]!, this.trail[q * 3 + 1]!);
          else g.lineTo(this.trail[q * 3]!, this.trail[q * 3 + 1]!);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    // What the leader sees.
    if (s >= 0 && f.alive[s] && !o.mini) {
      const ang = lerpAngle(a.a[s]!, f.a[s]!, k);
      for (let i = 0; i < RAYS.length; i++) {
        const d = lerp(a.sel === s ? a.rays[i]! : f.rays[i]!, f.rays[i]!, k);
        const ex = px(s) + Math.cos(ang + RAYS[i]!) * d;
        const ey = py(s) + Math.sin(ang + RAYS[i]!) * d;
        const c = at(NEAR, 1 - Math.min(1, d / 190));
        const grad = g.createLinearGradient(px(s), py(s), ex, ey);
        grad.addColorStop(0, "rgba(242,237,227,.05)");
        grad.addColorStop(1, c);
        g.strokeStyle = grad;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(px(s), py(s));
        g.lineTo(ex, ey);
        g.stroke();
        g.fillStyle = c;
        g.beginPath();
        g.arc(ex, ey, 3.4, 0, 7);
        g.fill();
      }
    }

    const small = Math.max(1, 0.5 / this.view.s); // cars never shrink to a dot on a phone
    for (let i = 0; i < f.x.length; i++) if (!f.alive[i]) this.car(g, px(i), py(i), f.a[i]!, C.ivoryLow, 0.3, small, true);
    for (let i = 0; i < f.x.length; i++) if (f.alive[i] && i !== s) this.car(g, px(i), py(i), lerpAngle(a.a[i]!, f.a[i]!, k), lineageColor(f.lineage[i]!), 0.72, small);
    if (s >= 0) {
      const glow = g.createRadialGradient(px(s), py(s), 4, px(s), py(s), 46 * small);
      glow.addColorStop(0, "rgba(242,237,227,.28)");
      glow.addColorStop(1, "rgba(242,237,227,0)");
      g.fillStyle = glow;
      g.beginPath();
      g.arc(px(s), py(s), 46 * small, 0, 7);
      g.fill();
      this.car(g, px(s), py(s), lerpAngle(a.a[s]!, f.a[s]!, k), lineageColor(f.lineage[s]!), 1, small * 1.12, false, true);
    }
    g.restore();
  }

  private ground(g: CanvasRenderingContext2D, t: Track & { cones?: Cone[] }, mini: boolean) {
    g.lineJoin = "round";
    g.lineCap = "round";
    // Contour lines, from the outside in.
    const width = t.half * 2;
    const bands = ["#101012", "#121214", "#141417", "#17171A", "#1A1A1E"];
    bands.forEach((c, i) => {
      const r = width + (bands.length - i) * 48 - 14;
      g.lineWidth = r + 1.6;
      g.strokeStyle = "#232327";
      g.stroke(this.road);
      g.lineWidth = r;
      g.strokeStyle = c;
      g.stroke(this.road);
    });
    g.lineWidth = width + 7;
    g.strokeStyle = "#8E8A84";
    g.stroke(this.road);
    g.lineWidth = width + 2;
    g.strokeStyle = "#2A2A2F";
    g.stroke(this.road);
    g.lineCap = "butt";
    g.lineWidth = 7;
    g.strokeStyle = C.crimson;
    g.stroke(this.kerbs[0]);
    g.strokeStyle = C.ivory;
    g.stroke(this.kerbs[1]);
    if (!mini) {
      g.setLineDash([12, 20]);
      g.lineWidth = 1.4;
      g.strokeStyle = "rgba(242,237,227,.16)";
      g.stroke(this.road);
      g.setLineDash([]);
    }
    // Start line, chequered.
    g.save();
    g.translate(t.x[0]!, t.y[0]!);
    g.rotate(t.a[0]!);
    const q = (width - 4) / 10;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) ((g.fillStyle = (i + j) % 2 ? "#0E0E10" : "#E6DFD1"), g.fillRect(j * 6 + 8, -width / 2 + 2 + i * q, 6, q));
    g.restore();

    for (const [x, y] of t.cones ?? []) {
      g.fillStyle = "rgba(0,0,0,.4)";
      g.beginPath();
      g.ellipse(x + 2, y + 3, CONE_R * 1.15, CONE_R * 0.8, 0, 0, 7);
      g.fill();
      g.fillStyle = C.ember;
      g.beginPath();
      g.moveTo(x - CONE_R, y + 2);
      g.lineTo(x, y - CONE_R * 2);
      g.lineTo(x + CONE_R, y + 2);
      g.quadraticCurveTo(x, y + 7, x - CONE_R, y + 2);
      g.fill();
      g.fillStyle = C.ivory;
      g.fillRect(x - CONE_R * 0.52, y - CONE_R * 0.9, CONE_R * 1.04, 3.4);
    }
  }

  private car(g: CanvasRenderingContext2D, x: number, y: number, a: number, color: string, alpha: number, z: number, hollow = false, lead = false) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(z, z);
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(14, 0);
    g.quadraticCurveTo(13, -5.4, 5, -6);
    g.lineTo(-9, -6.6);
    g.quadraticCurveTo(-12.5, -6.4, -12.5, 0);
    g.quadraticCurveTo(-12.5, 6.4, -9, 6.6);
    g.lineTo(5, 6);
    g.quadraticCurveTo(13, 5.4, 14, 0);
    g.closePath();
    if (hollow) {
      g.strokeStyle = color;
      g.lineWidth = 1.2;
      g.stroke();
    } else {
      g.fillStyle = "#0B0B0D";
      g.fillRect(-8.5, -7.8, 5, 15.6);
      g.fillRect(4, -7.4, 4.6, 14.8);
      g.fillStyle = color;
      g.fill();
      if (lead) {
        g.strokeStyle = C.ivory;
        g.lineWidth = 1.3;
        g.stroke();
      }
      g.fillStyle = "rgba(14,14,16,.78)";
      g.beginPath();
      g.moveTo(4.5, -3.8);
      g.quadraticCurveTo(7, 0, 4.5, 3.8);
      g.lineTo(-1.2, 3.2);
      g.lineTo(-1.2, -3.2);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}
