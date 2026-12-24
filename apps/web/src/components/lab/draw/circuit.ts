import type { CircuitFrame } from "../sim/circuit";
import { CONE_R, RAYS, type Cone } from "../sim/circuit";
import { TRACK_H, TRACK_W, type Track } from "../sim/track";
import { stampPerson } from "../people/stamp";
import { at, C, halo, Layer, lerp, lerpAngle, lineageColor, ramp, sharp, Sheet, Stamps, View, type Drawer, type DrawOptions } from "./base";
import { rain } from "./sky";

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
  /** Tyre marks and scorched places: they stay on the road and pale from one generation to the next. */
  private marks: Sheet | null = null;
  private stamps = new Stamps();
  crowd: { x: number; y: number; cloak: "ivory" | "crimson" | "sage" | "ember" | "ink" }[] = [];
  private smoke: { x: number; y: number; at: number }[] = [];
  private was: Uint8Array | null = null;
  private joy = -9;
  private laps = 0;

  scene(s: unknown) {
    const t = s as Track;
    this.track = t;
    this.rev++;
    this.marks?.clear();
    this.smoke = [];
    this.crowd = seats(t);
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
      if (f.epoch !== this.epoch) (this.marks?.fade(0.24), (this.was = null), (this.laps = 0));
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

    // Tyre marks, and smoke where somebody has just gone off.
    if (!o.mini) {
      this.marks ??= new Sheet(TRACK_W, TRACK_H);
      const q = this.marks.g;
      q.lineWidth = 2.4;
      q.lineCap = "round";
      q.strokeStyle = "rgba(6,6,8,.34)";
      q.beginPath();
      for (let i = 0; i < f.x.length; i++) {
        if (a === f || a === this.drawn) break;
        if (f.alive[i] && f.slide[i]) (q.moveTo(a.x[i]!, a.y[i]!), q.lineTo(f.x[i]!, f.y[i]!));
        if (this.was && this.was[i] && !f.alive[i] && f.t > 0.5) {
          if (this.smoke.length < 24) this.smoke.push({ x: f.x[i]!, y: f.y[i]!, at: o.now });
          halo(q, f.x[i]!, f.y[i]!, 9, "6,6,8", 0.5);
        }
      }
      q.stroke();
      if (a !== f && a !== this.drawn) ((this.drawn = a), (this.was = f.alive));
      this.marks.draw(g);
      this.people(g, f, px, py, o);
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
      const piece = Math.max(8, Math.ceil(n / 26));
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
        g.strokeStyle = c;
        g.lineWidth = 1.5;
        g.globalAlpha = 0.5;
        g.beginPath();
        g.moveTo(px(s) + (ex - px(s)) * 0.3, py(s) + (ey - py(s)) * 0.3);
        g.lineTo(ex, ey);
        g.stroke();
        g.globalAlpha = 1;
        g.fillStyle = c;
        g.beginPath();
        g.arc(ex, ey, 3.4, 0, 7);
        g.fill();
      }
    }

    const small = Math.max(1, 0.5 / this.view.s); // cars never shrink to a dot on a phone
    const z = sharp(this.view.s) * small;
    for (let i = 0; i < f.x.length; i++) if (!f.alive[i]) this.car(g, px(i), py(i), f.a[i]!, C.ivoryLow, 0.3, small, z, "hollow");
    for (let i = 0; i < f.x.length; i++) {
      if (!f.alive[i] || i === s) continue;
      const slow = f.v[i]! < a.v[i]! - 6;
      this.car(g, px(i), py(i), lerpAngle(a.a[i]!, f.a[i]!, k), lineageColor(f.lineage[i]!), 0.78, small, z, slow ? "slow" : "");
    }
    if (s >= 0) {
      const ang = lerpAngle(a.a[s]!, f.a[s]!, k);
      halo(g, px(s), py(s), 46 * small, "242,237,227", 0.3);
      if (!o.mini) halo(g, px(s) + Math.cos(ang) * 42 * small, py(s) + Math.sin(ang) * 42 * small, 34 * small, "255,236,190", 0.34);
      this.car(g, px(s), py(s), ang, lineageColor(f.lineage[s]!), 1, small * 1.12, z * 1.12, f.v[s]! < a.v[s]! - 6 ? "lead slow" : "lead");
    }
    for (const q of this.smoke) {
      const age = (o.now - q.at) / 900;
      if (age < 1 && !o.still) halo(g, q.x, q.y - age * 14, 10 + age * 22, "150,146,140", 0.5 * (1 - age));
    }
    if (this.smoke.length && o.now - this.smoke[0]!.at > 900) this.smoke.shift();
    g.restore();
    if (!o.mini && !o.still && f.grip < 0.85) rain(g, w, h, o.now / 1000, (0.95 - f.grip) * 1.7);
  }
  private drawn: CircuitFrame | null = null;

  /** Those who came to look: they jump when the leader closes a lap. */
  private people(g: CanvasRenderingContext2D, f: CircuitFrame, px: (i: number) => number, py: (i: number) => number, o: DrawOptions) {
    const s = f.sel;
    const laps = Math.floor(f.hud.score ?? 0);
    if (laps > this.laps) this.joy = o.now;
    this.laps = laps;
    const t = o.still ? 0 : o.now / 1000;
    const size = 24 * Math.max(1, Math.min(1.5, 0.7 / this.view.s));
    this.crowd.forEach((c, i) => {
      const near = s >= 0 && Math.hypot(px(s) - c.x, py(s) - c.y) < 130;
      const glad = o.now - this.joy < 1800 && this.joy > 0;
      stampPerson(g, c.x, c.y, size, { pose: glad || near ? "cheer" : i % 5 === 2 ? "sit" : "idle", t: t + i * 0.43, dir: s >= 0 && px(s) < c.x ? -1 : 1, cloak: c.cloak, seed: i, wise: 0.7 }, sharp(this.view.s));
    });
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

  private car(g: CanvasRenderingContext2D, x: number, y: number, a: number, color: string, alpha: number, z: number, scale: number, kind: string) {
    const c = this.stamps.get(`${color}${kind}`, 34, 20, scale, (q) => (q.translate(17, 10), body(q, color, kind)));
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.globalAlpha = alpha;
    g.drawImage(c, -17 * z, -10 * z, 34 * z, 20 * z);
    g.restore();
  }
}

/** Places beside the road where a few people can stand, by small groups. */
function seats(t: Track): CircuitDrawer["crowd"] {
  const out: CircuitDrawer["crowd"] = [];
  const cloaks = ["ivory", "crimson", "sage", "ember", "ink"] as const;
  const free = (x: number, y: number) => {
    if (x < 24 || y < 34 || x > TRACK_W - 24 || y > TRACK_H - 12) return false;
    for (let i = 0; i < t.n; i += 2) if (Math.hypot(t.x[i]! - x, t.y[i]! - y) < t.half + 15) return false;
    return true;
  };
  for (let k = 0; k < 7; k++) {
    const i = Math.floor((k / 7) * t.n + (k ? 9 : 0)) % t.n;
    for (const side of [1, -1]) {
      const r = side * (t.half + 22);
      const x = t.x[i]! - Math.sin(t.a[i]!) * r;
      const y = t.y[i]! + Math.cos(t.a[i]!) * r;
      if (!free(x, y)) continue;
      for (let q = 0; q < (k ? 2 : 4); q++) {
        const px = x + Math.cos(t.a[i]!) * q * 17;
        const py = y + Math.sin(t.a[i]!) * q * 17;
        if (free(px, py)) out.push({ x: px, y: py, cloak: cloaks[(k * 2 + q) % 5]! });
      }
      break;
    }
  }
  return out.sort((a, b) => a.y - b.y);
}

/** One car, pointing right, in a box of 34 by 20 around zero. */
function body(g: CanvasRenderingContext2D, color: string, kind: string) {
  g.beginPath();
  g.moveTo(14, 0);
  g.quadraticCurveTo(13, -5.4, 5, -6);
  g.lineTo(-9, -6.6);
  g.quadraticCurveTo(-12.5, -6.4, -12.5, 0);
  g.quadraticCurveTo(-12.5, 6.4, -9, 6.6);
  g.lineTo(5, 6);
  g.quadraticCurveTo(13, 5.4, 14, 0);
  g.closePath();
  if (kind === "hollow") {
    g.strokeStyle = color;
    g.lineWidth = 1.2;
    g.stroke();
    return;
  }
  g.fillStyle = "#0B0B0D";
  g.fillRect(-8.5, -7.8, 5, 15.6);
  g.fillRect(4, -7.4, 4.6, 14.8);
  g.fillStyle = color;
  g.fill();
  if (kind.startsWith("lead")) {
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
  g.fillStyle = "#FFF3D0";
  for (const y of [-4.6, 3]) g.fillRect(11, y, 2, 1.7);
  g.fillStyle = kind.endsWith("slow") ? "#FF5A63" : "#6B1220";
  for (const y of [-5.4, 3.2]) g.fillRect(-13, y, kind.endsWith("slow") ? 2.4 : 1.6, 2.2);
}
