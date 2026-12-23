import { HUNT_H, HUNT_W, RADIUS, SIGHT, type HuntFrame, type Rock } from "../sim/hunt";
import { C, lerp, lerpAngle, lineageColor, View, type Drawer, type DrawOptions } from "./base";

const RN = 9;

/** A clearing at night. The only light is what the hunters see: hidden behind a rock, a prey is safe. */
export class HuntDrawer implements Drawer {
  private view = new View();
  private rocks: Rock[] = [];
  private trails: number[][] = [];
  private epoch = -1;
  private stars: number[] = [];
  scene(s: unknown) {
    this.rocks = (s as { rocks: Rock[] }).rocks;
    // Grass tufts, always at the same places.
    this.stars = [];
    let v = 7;
    for (let i = 0; i < 260; i++) ((v = (v * 48271) % 2147483647), this.stars.push((v % 12000) / 10), (v = (v * 48271) % 2147483647), this.stars.push((v % 7200) / 10));
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: HuntFrame, f: HuntFrame, k: number, o: DrawOptions) {
    const a = fa.epoch === f.epoch ? fa : f;
    if (f.epoch !== this.epoch) ((this.epoch = f.epoch), (this.trails = Array.from(f.x, () => [])));
    this.view.fit(w, h, HUNT_W, HUNT_H, 0);
    const n = f.x.length;
    const X = Array.from({ length: n }, (_, i) => lerp(a.x[i]!, f.x[i]!, k));
    const Y = Array.from({ length: n }, (_, i) => lerp(a.y[i]!, f.y[i]!, k));
    const A = Array.from({ length: n }, (_, i) => lerpAngle(a.a[i]!, f.a[i]!, k));
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    this.view.apply(g);
    g.fillStyle = "#121316";
    g.beginPath();
    g.roundRect(0, 0, HUNT_W, HUNT_H, 14);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "#23272A";
    g.lineWidth = 1.6;
    g.lineCap = "round";
    g.beginPath();
    for (let i = 0; i < this.stars.length; i += 2) {
      const x = this.stars[i]!;
      const y = this.stars[i + 1]!;
      g.moveTo(x, y);
      g.lineTo(x - 2.5, y - 6);
      g.moveTo(x + 3, y);
      g.lineTo(x + 5, y - 5);
    }
    g.stroke();

    // Light cones, cut by the rocks. They add up where hunters look together.
    const cone = (i: number, fov: number, range: number, rgb: string, power: number) => {
      const grad = g.createRadialGradient(X[i]!, Y[i]!, 6, X[i]!, Y[i]!, range);
      grad.addColorStop(0, `rgba(${rgb},${power})`);
      grad.addColorStop(0.55, `rgba(${rgb},${power * 0.42})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(X[i]!, Y[i]!);
      const step = fov / (RN - 1);
      for (let r = 0; r < RN - 1; r++) {
        const d1 = f.sight[i * RN + r]!;
        const d2 = f.sight[i * RN + r + 1]!;
        for (let q = 0; q <= 4; q++) {
          const an = A[i]! - fov / 2 + (r + q / 4) * step;
          // Between two rays: straight when both are free, a step when one hits something.
          const d = Math.abs(d1 - d2) < 70 ? lerp(d1, d2, q / 4) : q < 2 ? d1 : d2;
          g.lineTo(X[i]! + Math.cos(an) * d, Y[i]! + Math.sin(an) * d);
        }
      }
      g.closePath();
      g.fill();
    };
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < f.hunters; i++) cone(i, SIGHT.hunter.fov, SIGHT.hunter.range, i === f.sel ? "240,140,120" : "215,60,70", i === f.sel ? 0.5 : 0.36);
    if (f.sel >= f.hunters) cone(f.sel, SIGHT.prey.fov, SIGHT.prey.range, "124,203,168", 0.32);
    g.globalCompositeOperation = "source-over";

    // Rocks: a lit rim on the side of the moon.
    for (const r of this.rocks) {
      g.fillStyle = "rgba(0,0,0,.35)";
      g.beginPath();
      g.ellipse(r.x + r.r * 0.24, r.y + r.r * 0.3, r.r * 1.08, r.r * 1.02, 0, 0, 7);
      g.fill();
      const rock = g.createRadialGradient(r.x - r.r * 0.45, r.y - r.r * 0.5, r.r * 0.1, r.x, r.y, r.r * 1.1);
      rock.addColorStop(0, "#4A494F");
      rock.addColorStop(0.7, "#2C2C31");
      rock.addColorStop(1, "#212125");
      g.fillStyle = rock;
      g.beginPath();
      g.arc(r.x, r.y, r.r, 0, 7);
      g.fill();
      g.strokeStyle = "rgba(242,237,227,.32)";
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(r.x, r.y, r.r - 1, Math.PI * 0.95, Math.PI * 1.75);
      g.stroke();
    }

    // Catches.
    for (let i = 0; i < f.kills.length; i += 3) {
      const age = f.t - f.kills[i + 2]!;
      const x = f.kills[i]!;
      const y = f.kills[i + 1]!;
      g.strokeStyle = C.crimson;
      g.globalAlpha = 0.5;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(x - 5, y - 5);
      g.lineTo(x + 5, y + 5);
      g.moveTo(x + 5, y - 5);
      g.lineTo(x - 5, y + 5);
      g.stroke();
      if (age < 0.8 && !o.still) {
        g.globalAlpha = 1 - age / 0.8;
        g.beginPath();
        g.arc(x, y, 10 + age * 70, 0, 7);
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    // Wakes.
    for (let i = 0; i < n; i++) {
      const t = (this.trails[i] ??= []);
      if (f.alive[i]) t.push(X[i]!, Y[i]!);
      else t.splice(0, 4);
      if (t.length > 56) t.splice(0, 2);
      g.strokeStyle = i < f.hunters ? C.crimsonLight : lineageColor(f.lineage[i]!);
      for (let q = 2; q < t.length; q += 2) {
        g.globalAlpha = (q / t.length) * 0.32;
        g.lineWidth = (q / t.length) * (i < f.hunters ? 8 : 5);
        g.beginPath();
        g.moveTo(t[q - 2]!, t[q - 1]!);
        g.lineTo(t[q]!, t[q + 1]!);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    const z = Math.max(1, 0.62 / this.view.s);
    for (let i = f.hunters; i < n; i++) if (f.alive[i]) this.prey(g, X[i]!, Y[i]!, A[i]!, lineageColor(f.lineage[i]!), z, o, i);
    for (let i = 0; i < f.hunters; i++) this.hunter(g, X[i]!, Y[i]!, A[i]!, f.fed[i]!, z);
    if (f.sel >= 0 && !o.mini) {
      const r = (f.sel < f.hunters ? RADIUS.hunter : RADIUS.prey) * z + 12;
      g.strokeStyle = C.ivory;
      g.lineWidth = 1.6;
      g.setLineDash([5, 6]);
      g.lineDashOffset = o.still ? 0 : -o.now / 60;
      g.beginPath();
      g.arc(X[f.sel]!, Y[f.sel]!, r, 0, 7);
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();
    g.restore();
  }
  private hunter(g: CanvasRenderingContext2D, x: number, y: number, a: number, fed: number, z: number) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const bump = fed < 0.4 ? 1 + (0.4 - fed) * 0.8 : 1;
    g.scale(z * bump, z * bump);
    g.fillStyle = C.crimson;
    g.strokeStyle = "#1A0A0D";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(18, 0);
    g.quadraticCurveTo(4, -5, -5, -13);
    g.quadraticCurveTo(-5, -5, -13, 0);
    g.quadraticCurveTo(-5, 5, -5, 13);
    g.quadraticCurveTo(4, 5, 18, 0);
    g.closePath();
    g.stroke();
    g.fill();
    g.fillStyle = C.ivory;
    g.beginPath();
    g.arc(6, -2.8, 1.7, 0, 7);
    g.arc(6, 2.8, 1.7, 0, 7);
    g.fill();
    g.restore();
  }
  private prey(g: CanvasRenderingContext2D, x: number, y: number, a: number, color: string, z: number, o: DrawOptions, i: number) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(z, z);
    g.fillStyle = color;
    g.strokeStyle = C.ink950;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(10, 0);
    g.bezierCurveTo(8, -8, -4, -8, -8, -2);
    const tail = o.still ? 0 : Math.sin(o.now / 90 + i * 2) * 3;
    g.lineTo(-15, tail);
    g.lineTo(-8, 2);
    g.bezierCurveTo(-4, 8, 8, 8, 10, 0);
    g.closePath();
    g.stroke();
    g.fill();
    g.fillStyle = C.ink950;
    g.beginPath();
    g.arc(4.5, -3.2, 1.5, 0, 7);
    g.arc(4.5, 3.2, 1.5, 0, 7);
    g.fill();
    g.restore();
  }
}
