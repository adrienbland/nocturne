import { LIFE_H, LIFE_W, type LifeFrame } from "../sim/life";
import { at, C, Layer, lerp, lerpAngle, ramp, sharp, Sheet, Stamps, View, type Drawer, type DrawOptions } from "./base";
import { leaves, flakes } from "./sky";

// Families drift around these rings: neighbours in colour are cousins.
const GRAZERS = ramp(["#F2EDE3", "#E8C47A", "#EE9A52", "#C9D98C", "#7CCBA8", "#8FC5D8", "#F2EDE3"], 96);
const HUNTERS = ramp(["#D7263D", "#F0707F", "#E2603A", "#F0A08A", "#D7263D"], 96);

/** A meadow seen from above, through its seasons. */
export class LifeDrawer implements Drawer {
  private view = new View();
  private fertile: { x: number; y: number; r: number }[] = [];
  private stamps = new Stamps(900);
  private soil = new Layer();
  /** The plants, painted again a few times per second: they do not move. */
  private green = new Layer();
  private greenAt = 0;
  private greenRev = 0;
  private steps: Sheet | null = null;
  private stepAt = 0;
  scene(s: unknown) {
    this.fertile = (s as { fertile: { x: number; y: number; r: number }[] }).fertile;
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, a: LifeFrame, f: LifeFrame, k: number, o: DrawOptions) {
    this.view.fit(w, h, LIFE_W, LIFE_H, 0);
    const v = this.view;
    if (o.mini) {
      // The gallery shows a closer corner of the meadow.
      const z = Math.max(w / LIFE_W, h / LIFE_H) * 1.5;
      v.s = z;
      v.ox = (w - LIFE_W * z) / 2;
      v.oy = (h - LIFE_H * z) / 2;
    }
    const before = new Map<number, number>();
    if (k < 1 && a !== f) for (let i = 0; i < a.id.length; i++) before.set(a.id[i]!, i);
    const pos = (i: number): [number, number, number] => {
      const j = before.get(f.id[i]!);
      if (j === undefined || Math.abs(a.x[j]! - f.x[i]!) > 200 || Math.abs(a.y[j]! - f.y[i]!) > 200) return [f.x[i]!, f.y[i]!, f.a[i]!];
      return [lerp(a.x[j]!, f.x[i]!, k), lerp(a.y[j]!, f.y[i]!, k), lerpAngle(a.a[j]!, f.a[i]!, k)];
    };
    if (f.sel >= 0 && !o.mini) {
      const [x, y] = pos(f.sel);
      v.follow(o.follow, w, h, x, y, Math.max(2.1, 640 / w + 1.1), o.dt);
    } else v.follow(false, w, h, 0, 0, 2, o.dt);
    const scale = sharp(v.s);

    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    v.apply(g);
    g.beginPath();
    g.rect(0, 0, LIFE_W, LIFE_H);
    g.clip();
    const summer = (f.season + 1) / 2;
    g.fillStyle = `rgb(${Math.round(16 + summer * 3)},${Math.round(18 + summer * 3)},${Math.round(22 - summer * 3)})`;
    g.fillRect(0, 0, LIFE_W, LIFE_H);
    const lush = Math.round(summer * 4) / 4;
    this.soil.draw(g, `${lush}`, 0, 0, LIFE_W, LIFE_H, Math.min(v.s, 0.6), (q) => this.ground(q, lush));
    if (!o.mini && !o.still) {
      this.steps ??= new Sheet(LIFE_W, LIFE_H, 0.8);
      if (o.now - this.stepAt > 260) {
        this.stepAt = o.now;
        this.steps.fade(0.02);
        const q = this.steps.g;
        q.fillStyle = f.season < -0.2 ? "rgba(200,212,240,.16)" : "rgba(5,8,7,.22)";
        q.beginPath();
        for (let i = 0; i < f.id.length; i++) (q.moveTo(f.x[i]! + 2, f.y[i]!), q.arc(f.x[i]!, f.y[i]!, f.meat[i] ? 2.4 : 1.6, 0, 7));
        q.fill();
      }
      this.steps.draw(g);
    }
    if (o.now - this.greenAt > 240 || o.still || !this.greenAt) ((this.greenAt = o.now), this.greenRev++);
    this.green.draw(g, `${this.greenRev}`, 0, 0, LIFE_W, LIFE_H, v.s, (q) => {
      for (let i = 0; i < f.plants.length; i += 3) {
        const kind = Math.min(3, Math.floor(f.plants[i + 2]! * 4));
        this.stamps.at(q, `plant${kind}`, f.plants[i]! - 10, f.plants[i + 1]! - 10, 20, 20, scale, (c) => plant(c, kind));
      }
    });
    for (let i = 0; i < f.marks.length; i += 4) {
      const age = (f.t - f.marks[i + 3]!) / 1.2;
      if (age < 0 || age > 1 || o.still) continue;
      const kind = f.marks[i]!;
      g.globalAlpha = (1 - age) * (kind === 1 ? 0.5 : 0.9);
      g.strokeStyle = kind === 0 ? C.ivory : kind === 2 ? C.crimson : C.ivoryLow;
      g.lineWidth = kind === 2 ? 3 : 1.6;
      g.beginPath();
      g.arc(f.marks[i + 1]!, f.marks[i + 2]!, 6 + age * (kind === 2 ? 26 : 18), 0, 7);
      g.stroke();
    }
    g.globalAlpha = 1;

    if (f.sel >= 0) {
      const [x, y] = pos(f.sel);
      g.fillStyle = "rgba(242,237,227,.05)";
      g.strokeStyle = "rgba(242,237,227,.55)";
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y, f.sight, 0, 7);
      g.fill();
      g.setLineDash([4, 7]);
      g.stroke();
      g.setLineDash([]);
    }
    const z = Math.max(1, 0.55 / v.s);
    for (const meat of [0, 1])
      for (let i = 0; i < f.id.length; i++) {
        if (f.meat[i] !== meat) continue;
        const [x, y, ang] = pos(i);
        const r = f.size[i]! * z;
        // Painted at one size for each shade and each beat of the tail, then stamped at the right one.
        const beat = o.still ? 0 : Math.round(Math.sin(o.now / (meat ? 95 : 120) + f.id[i]! * 1.7) * 2);
        const shade = Math.round(f.hue[i]! * 31);
        const c = this.stamps.get(`${meat}${shade}|${beat}`, 44, 28, Math.max(0.25, (scale * r) / 10), (q) => (q.translate(24, 14), animal(q, meat, at(meat ? HUNTERS : GRAZERS, shade / 31), (beat / 2) * 0.42)));
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.globalAlpha = 0.45 + 0.55 * Math.min(1, f.energy[i]! * 1.8);
        const m = r / 10;
        g.drawImage(c, -24 * m, -14 * m, 44 * m, 28 * m);
        g.restore();
      }
    // Winter falls like a veil.
    if (f.season < 0) {
      g.fillStyle = `rgba(143,168,232,${-f.season * 0.07})`;
      g.fillRect(0, 0, LIFE_W, LIFE_H);
    }
    g.restore();
    if (o.mini || o.still) return;
    if (f.season < -0.15) flakes(g, w, h, o.now / 1000, -f.season * 1.3);
    else if (f.season < 0.12 && f.season < a.season) leaves(g, w, h, o.now / 1000, 1);
  }

  private ground(g: CanvasRenderingContext2D, summer: number) {
    for (const p of this.fertile)
      for (const ox of [-LIFE_W, 0, LIFE_W])
        for (const oy of [-LIFE_H, 0, LIFE_H]) {
          const x = p.x + ox;
          const y = p.y + oy;
          if (x + p.r < 0 || y + p.r < 0 || x - p.r > LIFE_W || y - p.r > LIFE_H) continue;
          const m = g.createRadialGradient(x, y, 0, x, y, p.r * 1.15);
          m.addColorStop(0, `rgba(60,110,84,${0.16 + summer * 0.13})`);
          m.addColorStop(1, "rgba(60,110,84,0)");
          g.fillStyle = m;
          g.fillRect(x - p.r * 1.2, y - p.r * 1.2, p.r * 2.4, p.r * 2.4);
        }
  }
}

/** A plant in a box of 20 by 20, from sprout (0) to full grown (3). */
function plant(g: CanvasRenderingContext2D, i: number) {
  const z = [0.3, 0.55, 0.8, 1][i]!;
  g.translate(10, 10);
  g.scale(z, z);
  g.fillStyle = ["#2C5C48", "#357257", "#43906D", "#5CB48D"][i]!;
  for (let l = 0; l < 3; l++) {
    g.save();
    g.rotate((l * Math.PI * 2) / 3 + i * 0.7);
    g.beginPath();
    g.ellipse(0, -4.6, 2.5, 4.8, 0, 0, 7);
    g.fill();
    g.restore();
  }
  g.fillStyle = i > 2 ? "#CFEBDD" : "#7CCBA8";
  g.beginPath();
  g.arc(0, 0, 1.5, 0, 7);
  g.fill();
}
/** An animal ten units long in front, looking right. */
function animal(g: CanvasRenderingContext2D, meat: number, color: string, swing: number) {
  const r = 10;
  g.fillStyle = color;
  g.strokeStyle = "rgba(10,11,13,.85)";
  g.lineWidth = 1.9;
  g.beginPath();
  if (meat) {
    g.moveTo(r * 1.7, 0);
    g.quadraticCurveTo(r * 0.5, -r * 0.55, -r * 0.35, -r * 0.95);
    g.quadraticCurveTo(-r * 0.45, -r * 0.3, -r * 1.1, 0);
    g.lineTo(-r * 2.1, swing * r * 1.6);
    g.lineTo(-r * 0.95, r * 0.28);
    g.quadraticCurveTo(-r * 0.45, r * 0.3, -r * 0.35, r * 0.95);
    g.quadraticCurveTo(r * 0.5, r * 0.55, r * 1.7, 0);
  } else {
    g.moveTo(r * 1.1, 0);
    g.bezierCurveTo(r * 0.9, -r * 0.95, -r * 0.6, -r * 0.9, -r * 0.95, -r * 0.12);
    g.lineTo(-r * 1.7, swing * r * 1.2);
    g.lineTo(-r * 0.95, r * 0.12);
    g.bezierCurveTo(-r * 0.6, r * 0.9, r * 0.9, r * 0.95, r * 1.1, 0);
  }
  g.closePath();
  g.stroke();
  g.fill();
  g.fillStyle = meat ? C.ivory : C.ink950;
  g.beginPath();
  g.arc(r * 0.5, -r * 0.32, r * 0.15, 0, 7);
  g.arc(r * 0.5, r * 0.32, r * 0.15, 0, 7);
  g.fill();
}
