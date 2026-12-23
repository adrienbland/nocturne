import { LIFE_H, LIFE_W, type LifeFrame } from "../sim/life";
import { at, C, lerp, lerpAngle, ramp, View, type Drawer, type DrawOptions } from "./base";

// Families drift around these rings: neighbours in colour are cousins.
const GRAZERS = ramp(["#F2EDE3", "#E8C47A", "#EE9A52", "#C9D98C", "#7CCBA8", "#8FC5D8", "#F2EDE3"], 96);
const HUNTERS = ramp(["#D7263D", "#F0707F", "#E2603A", "#F0A08A", "#D7263D"], 96);

/** A meadow seen from above, through its seasons. */
export class LifeDrawer implements Drawer {
  private view = new View();
  private fertile: { x: number; y: number; r: number }[] = [];
  private sprites: HTMLCanvasElement[] = [];
  private spriteScale = 0;
  scene(s: unknown) {
    this.fertile = (s as { fertile: { x: number; y: number; r: number }[] }).fertile;
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }

  /** Plants are many: drawn once per size, then stamped. */
  private plants(scale: number, dpr: number) {
    if (Math.abs(scale - this.spriteScale) < 0.01) return;
    this.spriteScale = scale;
    this.sprites = [0.3, 0.55, 0.8, 1].map((z, i) => {
      const c = document.createElement("canvas");
      const px = Math.ceil(20 * scale * dpr) + 2;
      c.width = c.height = px;
      const g = c.getContext("2d")!;
      g.translate(px / 2, px / 2);
      g.scale(scale * dpr * z, scale * dpr * z);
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
      return c;
    });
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
    const dpr = g.getTransform().a || 1;
    this.plants(v.s, dpr);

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
    for (let i = 0; i < f.plants.length; i += 3) {
      const s = this.sprites[Math.min(3, Math.floor(f.plants[i + 2]! * 4))]!;
      const d = s.width / dpr / v.s;
      g.drawImage(s, f.plants[i]! - d / 2, f.plants[i + 1]! - d / 2, d, d);
    }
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
        const swing = o.still ? 0 : Math.sin(o.now / (meat ? 95 : 120) + f.id[i]! * 1.7) * 0.42;
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        g.globalAlpha = 0.45 + 0.55 * Math.min(1, f.energy[i]! * 1.8);
        g.fillStyle = at(meat ? HUNTERS : GRAZERS, f.hue[i]!);
        g.strokeStyle = "rgba(10,11,13,.85)";
        g.lineWidth = 1.6;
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
        g.restore();
      }
    // Winter falls like a veil.
    if (f.season < 0) {
      g.fillStyle = `rgba(143,168,232,${-f.season * 0.07})`;
      g.fillRect(0, 0, LIFE_W, LIFE_H);
    }
    g.restore();
  }
}
