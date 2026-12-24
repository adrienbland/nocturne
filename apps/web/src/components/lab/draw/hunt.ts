import { HUNT_H, HUNT_W, RADIUS, SIGHT, type HuntFrame, type Rock } from "../sim/hunt";
import { C, halo, Layer, lerp, lerpAngle, lineageColor, sharp, Sheet, Stamps, View, type Drawer, type DrawOptions } from "./base";
import { fireflies } from "./sky";

const RN = 9;

/** A clearing at night. The only light is what the hunters see: hidden behind a rock, a prey is safe. */
export class HuntDrawer implements Drawer {
  private view = new View();
  private rocks: Rock[] = [];
  private trails: number[][] = [];
  private epoch = -1;
  private stars: number[] = [];
  private meadow = new Layer();
  private stones = new Layer();
  private stamps = new Stamps();
  /** Footprints in the wet grass. */
  private steps: Sheet | null = null;
  private stepAt = 0;
  private rev = 0;
  scene(s: unknown) {
    this.rocks = (s as { rocks: Rock[] }).rocks;
    this.rev++;
    this.steps?.clear();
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
    if (f.epoch !== this.epoch) ((this.epoch = f.epoch), (this.trails = Array.from(f.x, () => [])), this.steps?.fade(0.35));
    this.view.fit(w, h, HUNT_W, HUNT_H, 0);
    const n = f.x.length;
    const X = Array.from({ length: n }, (_, i) => lerp(a.x[i]!, f.x[i]!, k));
    const Y = Array.from({ length: n }, (_, i) => lerp(a.y[i]!, f.y[i]!, k));
    const A = Array.from({ length: n }, (_, i) => lerpAngle(a.a[i]!, f.a[i]!, k));
    const eye = f.sel >= 0 ? f.sel : 0;
    this.view.follow(o.follow, w, h, X[eye]!, Y[eye]!, Math.max(1.9, 560 / w + 1), o.dt);
    const scale = sharp(this.view.s);
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    this.view.apply(g);
    this.meadow.draw(g, "meadow", 0, 0, HUNT_W, HUNT_H, this.view.s, (g) => this.grass(g));
    if (!o.mini) {
      this.steps ??= new Sheet(HUNT_W, HUNT_H);
      if (o.now - this.stepAt > 130 && !o.still) {
        this.stepAt = o.now;
        const q = this.steps.g;
        q.fillStyle = "rgba(4,5,6,.3)";
        for (let i = 0; i < n; i++) {
          if (!f.alive[i]) continue;
          const side = (Math.floor(o.now / 130) + i) % 2 ? 3.4 : -3.4;
          q.beginPath();
          q.ellipse(X[i]! - Math.sin(A[i]!) * side, Y[i]! + Math.cos(A[i]!) * side, 2.6, 1.6, A[i]!, 0, 7);
          q.fill();
        }
      }
      this.steps.draw(g);
      if (!o.still) fireflies(g, HUNT_W, HUNT_H, o.now / 1000, 26);
    }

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
        for (let q = 0; q <= 4; q += 2) {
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

    this.stones.draw(g, `${this.rev}`, 0, 0, HUNT_W, HUNT_H, this.view.s, (g) => this.boulders(g));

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

    // Wakes: three strokes each, thinner towards the past.
    g.lineCap = "round";
    g.lineJoin = "round";
    for (let i = 0; i < n; i++) {
      const t = (this.trails[i] ??= []);
      if (!o.still) {
        if (f.alive[i]) t.push(X[i]!, Y[i]!);
        else t.splice(0, 4);
        if (t.length > 72) t.splice(0, t.length - 72);
      }
      g.strokeStyle = i < f.hunters ? C.crimsonLight : lineageColor(f.lineage[i]!);
      const third = Math.ceil(t.length / 6) * 2;
      for (let q = 0; q < 3 && t.length > 6; q++) {
        g.globalAlpha = 0.07 + q * 0.09;
        g.lineWidth = (q + 1) * (i < f.hunters ? 2.4 : 1.6);
        g.beginPath();
        g.moveTo(t[q * third]!, t[q * third + 1]!);
        for (let c = q * third + 4; c < Math.min(t.length, (q + 1) * third + 2); c += 4) g.lineTo(t[c]!, t[c + 1]!);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    const z = Math.max(1, 0.62 / this.view.s);
    const beat = o.still ? 0 : o.now;
    const stamp = (i: number, key: string, size: number, paint: (g: CanvasRenderingContext2D) => void) => {
      const c = this.stamps.get(key, 44, 36, scale * size, (q) => (q.translate(22, 18), paint(q)));
      g.save();
      g.translate(X[i]!, Y[i]!);
      g.rotate(A[i]!);
      g.drawImage(c, -22 * size, -18 * size, 44 * size, 36 * size);
      g.restore();
    };
    for (let i = f.hunters; i < n; i++) {
      if (!f.alive[i]) continue;
      // A tail that beats, faster when it runs.
      const tail = Math.round(Math.sin(beat / 90 + i * 2) * 3);
      const color = lineageColor(f.lineage[i]!);
      stamp(i, `p${color}${tail}`, z, (q) => prey(q, color, tail));
      if (!o.mini && f.scared[i]) this.alarm(g, X[i]!, Y[i]! - 15 * z);
    }
    for (let i = 0; i < f.hunters; i++) {
      const fed = f.fed[i]!;
      stamp(i, "hunter", z * (fed < 0.4 ? 1 + (0.4 - fed) * 0.8 : 1), hunter);
      if (!o.mini && fed < 1.4) halo(g, X[i]!, Y[i]!, 26 * z, "240,112,127", 0.3 * (1 - fed / 1.4));
    }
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
  }
  /** Somebody has seen a hunter: a small mark above it. */
  private alarm(g: CanvasRenderingContext2D, x: number, y: number) {
    g.fillStyle = C.ivory;
    g.fillRect(x - 1.1, y - 7, 2.2, 5);
    g.fillRect(x - 1.1, y - 0.8, 2.2, 2.2);
  }

  private grass(g: CanvasRenderingContext2D) {
    g.fillStyle = "#121316";
    g.beginPath();
    g.roundRect(0, 0, HUNT_W, HUNT_H, 14);
    g.fill();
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

  }
  private boulders(g: CanvasRenderingContext2D) {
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
  }
}

function hunter(g: CanvasRenderingContext2D) {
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
}
function prey(g: CanvasRenderingContext2D, color: string, tail: number) {
  g.fillStyle = color;
  g.strokeStyle = C.ink950;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(10, 0);
  g.bezierCurveTo(8, -8, -4, -8, -8, -2);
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
}
