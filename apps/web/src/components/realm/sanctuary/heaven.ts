import { moonLitPath } from "../../../lib/moon";
import { halo } from "./light";
import { clamp, disc, hatch, lerp, mixHex, rng, within, type G, type Rand } from "./pen";
import type { Sky } from "./season";

/** What is behind the citadel: the sky, the real moon, three ranges of country, the weather. */
const TAU = Math.PI * 2;
export interface View {
  w: number;
  h: number;
  dpr: number;
  /** The point of the world at the centre of the screen, and the zoom. */
  x: number;
  y: number;
  z: number;
}

const tones = (s: Sky) => {
  const mix = (night: string, day: string, dawn: string, dusk: string) => {
    const hex = (c: string) => c;
    let c = mixHex(night, day, s.day);
    const to = (rgb: string, b: string, f: number) => {
      const [r, g, bl] = rgb.match(/\d+/g)!.map(Number) as [number, number, number];
      const q = [1, 3, 5].map((i) => parseInt(hex(b).slice(i, i + 2), 16)) as [number, number, number];
      return `rgb(${Math.round(lerp(r, q[0], f))},${Math.round(lerp(g, q[1], f))},${Math.round(lerp(bl, q[2], f))})`;
    };
    c = to(c, dawn, s.dawn * 0.75);
    return to(c, dusk, s.dusk * 0.8);
  };
  return {
    top: mix("#090a0e", "#34363c", "#14141a", "#100d12"),
    mid: mix("#11131b", "#55565b", "#3a2f30", "#2d161d"),
    low: mix("#232838", "#8b867d", "#96552f", "#7d1f2b"),
    far: mix("#1b1f2b", "#66656a", "#4d3631", "#431a22"),
    near: mix("#14161e", "#47474c", "#2f2526", "#271217"),
    wood: mix("#0e0f14", "#2c2c30", "#1b1719", "#170c10"),
    line: mix("#4a5470", "#a7a39a", "#a9785a", "#8c4048"),
  };
};
type Tones = ReturnType<typeof tones>;
const skyKey = (s: Sky) => [s.day, s.dawn, s.dusk].map((v) => Math.round(v * 12)).join() + s.frost;

/** A ridge that comes back to where it began after L. */
function ridge(seed: number, L: number, parts: [waves: number, height: number][]) {
  const r = rng(seed);
  const ph = parts.map(() => r() * TAU);
  return (x: number) => {
    let y = 0;
    parts.forEach(([n, h], i) => {
      const v = Math.sin((x / L) * TAU * n + ph[i]!);
      y += (1 - Math.abs(v)) * h; // sharp tops
    });
    return y;
  };
}

const L = 2400;
const HS = 620;
/** One strip of country, L wide, its base at HS. */
function strip(kind: "peaks" | "hills" | "forest", c: Tones, s: Sky): (g: G) => void {
  return (g) => {
    const r = rng(kind.length * 31);
    if (kind === "peaks") {
      const f = ridge(5, L, [
        [2, 190],
        [5, 110],
        [11, 42],
        [29, 14],
      ]);
      const y = (x: number) => HS - 90 - f(x);
      const p = new Path2D();
      p.moveTo(0, HS);
      for (let x = 0; x <= L; x += 4) p.lineTo(x, y(x));
      p.lineTo(L, HS);
      g.fillStyle = c.far;
      g.fill(p);
      within(g, p, () => {
        // Strokes run down the slope that turns its back to the moon.
        g.strokeStyle = c.near;
        for (let x = 0; x < L; x += 3.4) {
          const slope = y(x + 6) - y(x - 6);
          const deep = slope > 0 ? 40 + slope * 13 + r() * 40 : 8 + r() * 16;
          g.lineWidth = slope > 0 ? 1.35 : 0.7;
          g.beginPath();
          g.moveTo(x, y(x) + 1);
          g.quadraticCurveTo(x + deep * 0.1, y(x) + deep * 0.5, x + deep * 0.34, y(x) + deep);
          g.stroke();
        }
        if (s.frost) {
          g.strokeStyle = "rgba(222,228,244,.5)";
          for (let x = 0; x < L; x += 2.6) {
            const slope = y(x + 6) - y(x - 6);
            if (slope > 0 || y(x) > HS - 210) continue;
            g.lineWidth = 1.1;
            g.beginPath();
            g.moveTo(x, y(x));
            g.lineTo(x - 5 - r() * 8, y(x) + 12 + r() * 34);
            g.stroke();
          }
        }
      });
      g.strokeStyle = c.line;
      g.lineWidth = 1.3;
      g.beginPath();
      for (let x = 0; x <= L; x += 4) (x ? g.lineTo : g.moveTo).call(g, x, y(x));
      g.stroke();
    } else if (kind === "hills") {
      const f = ridge(9, L, [
        [3, 90],
        [7, 34],
        [17, 8],
      ]);
      const y = (x: number) => HS - 40 - f(((x % L) + L) % L);
      const p = new Path2D();
      p.moveTo(0, HS);
      for (let x = 0; x <= L; x += 5) p.lineTo(x, y(x));
      p.lineTo(L, HS);
      g.fillStyle = c.near;
      // Old towers and a village with a few lights.
      for (const [x, k] of [[330, 1.25], [980, 0.8], [1540, 1.5], [2080, 0.95]] as const) keep(g, x, y(x) + 6, k, c, r);
      g.fillStyle = c.near;
      g.fill(p);
      within(g, p, () => {
        g.strokeStyle = c.wood;
        for (let x = 0; x < L; x += 4.2) {
          const d = 14 + r() * 46;
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x, y(x) + 2);
          g.lineTo(x + d * 0.5, y(x) + d);
          g.stroke();
        }
      });
      g.strokeStyle = s.frost ? "rgba(214,222,242,.55)" : c.line;
      g.globalAlpha = 0.6;
      g.lineWidth = 1.2;
      g.beginPath();
      for (let x = 0; x <= L; x += 5) (x ? g.lineTo : g.moveTo).call(g, x, y(x));
      g.stroke();
      g.globalAlpha = 1;
    } else {
      const f = ridge(13, L, [
        [2, 34],
        [5, 18],
      ]);
      const y = (x: number) => HS - 12 - f(((x % L) + L) % L);
      for (let row = 0; row < 2; row++) {
        for (let x = 12; x < L - 12; x += 13 + r() * 15) {
          const h = (54 + r() * 62) * (row ? 0.8 : 1);
          fir(g, x, y(x) + 14 + row * 16, h, row ? c.wood : c.near, s.frost ? "rgba(206,214,236,.4)" : c.line, r, row ? 0.5 : 0.22);
        }
      }
      g.fillStyle = c.wood;
      const p = new Path2D();
      p.moveTo(0, HS);
      for (let x = 0; x <= L; x += 8) p.lineTo(x, y(x) + 24);
      p.lineTo(L, HS);
      g.fill(p);
    }
  };
}
function fir(g: G, x: number, y: number, h: number, c: string, line: string, r: Rand, a: number) {
  const w = h * 0.34;
  g.fillStyle = c;
  g.beginPath();
  g.moveTo(x, y - h);
  const n = 6;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    g.lineTo(x + w * f * (0.42 + r() * 0.12), y - h * (1 - f));
    g.lineTo(x + w * f * 0.26, y - h * (1 - f) + 2);
  }
  for (let i = n; i >= 1; i--) {
    const f = i / n;
    g.lineTo(x - w * f * 0.26, y - h * (1 - f) + 2);
    g.lineTo(x - w * f * (0.42 + r() * 0.12), y - h * (1 - f));
  }
  g.closePath();
  g.fill();
  g.globalAlpha = a;
  g.strokeStyle = line;
  g.lineWidth = 0.9;
  g.beginPath();
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    g.moveTo(x - w * f * 0.12, y - h * (1 - f) - h * 0.05);
    g.lineTo(x - w * f * 0.42, y - h * (1 - f));
  }
  g.stroke();
  g.globalAlpha = 1;
}
function keep(g: G, x: number, y: number, k: number, c: Tones, r: Rand) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = c.near;
  g.strokeStyle = c.line;
  g.lineWidth = 0.9;
  const tower = (tx: number, w: number, h: number, roof: number) => {
    g.beginPath();
    g.moveTo(tx - w / 2, 4);
    g.lineTo(tx - w / 2, -h);
    g.lineTo(tx - w / 2 - 2, -h - 3);
    if (roof) g.lineTo(tx, -h - roof);
    g.lineTo(tx + w / 2 + 2, -h - 3);
    g.lineTo(tx + w / 2, -h);
    g.lineTo(tx + w / 2, 4);
    g.closePath();
    g.fill();
    g.globalAlpha = 0.55;
    g.beginPath();
    g.moveTo(tx - w / 2, 0);
    g.lineTo(tx - w / 2, -h - 2);
    if (roof) g.lineTo(tx, -h - roof);
    g.stroke();
    g.globalAlpha = 1;
    if (r() < 0.75) ((g.fillStyle = "rgba(238,138,58,.85)"), g.fillRect(tx - 1, -h * (0.5 + r() * 0.3), 2, 4), (g.fillStyle = c.near));
  };
  tower(-26, 13, 40, 24);
  tower(-10, 20, 28, 0);
  tower(6, 15, 66, 36);
  tower(24, 17, 34, 18);
  tower(42, 11, 48, 28);
  g.fillRect(-34, -16, 84, 24);
  g.restore();
}

function moonFace(R: number, phase: number, dpr: number) {
  const c = document.createElement("canvas");
  const pad = 4;
  c.width = c.height = Math.ceil((R + pad) * 2 * dpr);
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  g.translate(pad, pad);
  const all = disc(R, R, R);
  g.fillStyle = "#1a1c24";
  g.fill(all);
  hatch(g, all, [0, 0, 2 * R, 2 * R], { a: 0, gap: R / 15, w: 0.6, c: "rgba(185,198,236,.22)" });
  g.strokeStyle = "rgba(185,198,236,.35)";
  g.lineWidth = 0.8;
  g.stroke(all);
  const lit = new Path2D(moonLitPath(phase, R));
  within(g, lit, () => {
    g.fillStyle = "#ece5d6";
    g.fillRect(0, 0, 2 * R, 2 * R);
    // Seas.
    const sea = new Path2D();
    for (const [x, y, a, b, t] of [
      [0.72, 0.62, 0.3, 0.22, 0.4],
      [1.12, 0.52, 0.2, 0.16, 0],
      [1.32, 0.78, 0.2, 0.2, 0.3],
      [0.55, 1.05, 0.22, 0.34, 0.2],
      [0.92, 1.36, 0.2, 0.14, 0.5],
      [1.5, 1.08, 0.13, 0.17, 0],
    ] as const) {
      const p = new Path2D();
      p.ellipse(x * R, y * R, a * R, b * R, t, 0, TAU);
      sea.addPath(p);
    }
    g.fillStyle = "rgba(143,136,123,.3)";
    g.fill(sea);
    hatch(g, sea, [0, 0, 2 * R, 2 * R], { a: 0.55, gap: Math.max(1.8, R / 26), w: 0.7, c: "rgba(84,80,74,.75)" });
    const r = rng(4);
    g.strokeStyle = "rgba(84,80,74,.75)";
    g.lineWidth = 0.7;
    for (let i = 0; i < 24; i++) {
      const a = r() * TAU;
      const d = Math.sqrt(r()) * R * 0.9;
      const q = (0.02 + r() * 0.055) * R;
      g.beginPath();
      g.arc(R + Math.cos(a) * d, R + Math.sin(a) * d, q, 0.6, 3.9);
      g.stroke();
    }
    // The limb turns away.
    g.strokeStyle = "rgba(60,58,56,.55)";
    for (let i = 0; i < 7; i++) {
      g.lineWidth = 1.1 - i * 0.13;
      g.beginPath();
      g.arc(R - i * R * 0.012, R - i * R * 0.012, R * (0.995 - i * 0.03), -0.35, 2.1);
      g.stroke();
    }
  });
  return c;
}

function cloudSprite(seed: number, w: number, h: number, s: Sky, dpr: number) {
  const c = document.createElement("canvas");
  c.width = w * dpr;
  c.height = h * dpr;
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const r = rng(seed);
  const p = new Path2D();
  const base = h * 0.78;
  p.moveTo(w * 0.04, base);
  let x = w * 0.04;
  while (x < w * 0.94) {
    const b = Math.min(w * 0.96 - x, 22 + r() * 46);
    const mid = Math.sin((x / w) * Math.PI);
    p.quadraticCurveTo(x + b * 0.5, base - mid * h * (0.62 + r() * 0.36), x + b, base - mid * h * 0.2);
    x += b;
  }
  p.quadraticCurveTo(w, base, w * 0.93, base);
  p.closePath();
  const t = tones(s);
  g.globalAlpha = 0.6;
  g.fillStyle = t.mid;
  g.fill(p);
  g.globalAlpha = 1;
  // Long level strokes, closer at the foot: the way a sky is cut in copper.
  within(g, p, () => {
    g.strokeStyle = t.line;
    let y = base;
    let gap = 2;
    while (y > 0) {
      g.lineWidth = 0.9;
      g.globalAlpha = clamp(0.2 + (y / h) * 0.55);
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = r() * w;
        g.moveTo(a, y + r());
        g.lineTo(a + w * (0.1 + r() * 0.25), y + r());
      }
      g.stroke();
      y -= gap;
      gap *= 1.09;
    }
  });
  g.strokeStyle = t.line;
  g.globalAlpha = 0.6;
  g.lineWidth = 1;
  g.stroke(p);
  return c;
}

export class Heaven {
  private strips = new Map<string, HTMLCanvasElement>();
  private key = "";
  private face: { c: HTMLCanvasElement; id: string } | null = null;
  private clouds: { c: HTMLCanvasElement; x: number; y: number; v: number; w: number; h: number; p: number }[] = [];
  private stars = (() => {
    const r = rng(77);
    return Array.from({ length: 260 }, () => ({ x: r(), y: r() * r() * 1.1, m: Math.pow(r(), 3), k: r() * 9 }));
  })();
  private flakes = (() => {
    const r = rng(99);
    return Array.from({ length: 190 }, () => ({ x: r(), y: r(), d: 0.35 + r() * 0.65, k: r() * TAU, s: r() }));
  })();

  private refresh(sky: Sky, dpr: number) {
    const id = skyKey(sky) + dpr;
    if (id === this.key) return;
    this.key = id;
    const c = tones(sky);
    const q = Math.min(1.5, dpr);
    for (const kind of ["peaks", "hills", "forest"] as const) {
      const s = this.strips.get(kind) ?? document.createElement("canvas");
      s.width = L * q;
      s.height = HS * q;
      const g = s.getContext("2d")!;
      g.setTransform(q, 0, 0, q, 0, 0);
      strip(kind, c, sky)(g);
      this.strips.set(kind, s);
    }
    const r = rng(21);
    this.clouds = Array.from({ length: 7 }, (_, i) => {
      const w = 260 + r() * 320;
      const h = 34 + r() * 44;
      return { c: cloudSprite(i + 3, w, h, sky, q), x: r(), y: 0.08 + r() * 0.5, v: 2 + r() * 3.4, w, h, p: 0.04 + r() * 0.06 };
    });
  }

  /** Where the moon is on the screen, and its size. */
  moonAt(v: View, sky: Sky) {
    const high = clamp((-v.y - 250) / 700);
    const R = clamp(Math.min(v.w, v.h) * 0.085, 30, 64) * (1 + 0.55 * high);
    return { x: v.w * (0.14 + 0.74 * sky.moonX) - (v.x - 900) * 0.035 * v.z, y: v.h * (0.6 - 0.44 * sky.moonY) - (v.y + 560) * 0.05 * v.z, R };
  }

  paint(g: G, v: View, sky: Sky, t: number) {
    this.refresh(sky, v.dpr);
    const c = tones(sky);
    const bg = g.createLinearGradient(0, 0, 0, v.h);
    bg.addColorStop(0, c.top);
    bg.addColorStop(0.55, c.mid);
    bg.addColorStop(1, c.low);
    g.fillStyle = bg;
    g.fillRect(0, 0, v.w, v.h);

    // Stars, a few of which tremble.
    const dim = 1 - Math.max(sky.day, sky.dawn * 0.7);
    if (dim > 0.03 && sky.weather !== "rain") {
      g.fillStyle = "#e9e6de";
      const sx = v.x * 0.02 * v.z;
      const sy = (v.y + 400) * 0.03 * v.z;
      for (const s of this.stars) {
        const x = (((s.x * v.w * 1.2 - sx) % (v.w * 1.2)) + v.w * 1.2) % (v.w * 1.2);
        const y = s.y * v.h * 0.95 - sy;
        if (x > v.w || y < 0 || y > v.h) continue;
        g.globalAlpha = dim * (0.24 + 0.7 * s.m) * (s.m > 0.4 ? 0.72 + 0.28 * Math.sin(t * (1 + s.k * 0.2) + s.k) : 1);
        const r = 0.5 + s.m * 0.9;
        if (s.m > 0.72) {
          // The bright ones have four rays.
          g.beginPath();
          g.moveTo(x, y - r * 4);
          g.quadraticCurveTo(x, y, x + r * 4, y);
          g.quadraticCurveTo(x, y, x, y + r * 4);
          g.quadraticCurveTo(x, y, x - r * 4, y);
          g.quadraticCurveTo(x, y, x, y - r * 4);
          g.fill();
        } else g.fillRect(x - r / 2, y - r / 2, r, r);
      }
      g.globalAlpha = 1;
    }

    const m = this.moonAt(v, sky);
    const id = `${Math.round(m.R)}|${sky.phase.toFixed(3)}|${v.dpr}`;
    if (this.face?.id !== id) this.face = { c: moonFace(Math.round(m.R), sky.phase, v.dpr), id };
    if (sky.moon > 0.02) halo(g, m.x, m.y, m.R * 4.4, [0.8, 0.85, 1], 0.55 * sky.moon);
    g.globalAlpha = lerp(1, 0.3, sky.day) * (sky.weather === "rain" ? 0.5 : 1);
    const side = Math.round(m.R) + 4;
    g.drawImage(this.face.c, m.x - side, m.y - side, side * 2, side * 2);
    g.globalAlpha = 1;
    if (sky.day > 0.1) {
      // By day the sun is a pale coin behind the haze.
      const f = clamp((sky.hour - sky.rise) / (sky.set - sky.rise));
      const x = v.w * (0.1 + 0.8 * f);
      const y = v.h * (0.55 - 0.42 * Math.sin(f * Math.PI)) - (v.y + 560) * 0.05 * v.z;
      halo(g, x, y, m.R * 4, [1, 0.94, 0.82], 0.55 * sky.day);
      g.globalAlpha = 0.85 * sky.day;
      g.fillStyle = "#e9dfca";
      g.fill(disc(x, y, m.R * 0.52));
      g.globalAlpha = 1;
    }

    for (const k of this.clouds) {
      const span = v.w + k.w * 2;
      const x = ((((k.x * span + t * k.v - v.x * k.p * v.z) % span) + span) % span) - k.w;
      g.globalAlpha = 0.75;
      g.drawImage(k.c, x, k.y * v.h - (v.y + 400) * k.p * v.z, k.w, k.h);
    }
    g.globalAlpha = 1;

    // The country, further and further: each strip moves less than the one before it.
    this.country(g, v, "peaks", 0.12, 40, 0.92);
    this.mist(g, v, t, 0.2, c, 0.5);
    this.country(g, v, "hills", 0.24, 70, 0.95);
    this.mist(g, v, t * 1.4 + 40, 0.34, c, 0.42);
    this.country(g, v, "forest", 0.46, 96, 1);
    this.weather(g, v, sky, t, 0);
  }

  private country(g: G, v: View, kind: string, p: number, base: number, k: number) {
    const s = this.strips.get(kind)!;
    const z = Math.pow(v.z, 0.3 + 0.7 * p) * k;
    // The horizon is a little under the ground of the citadel, and goes down as one climbs.
    const y = v.h * 0.5 + (base - v.y * p - 60 * (1 - p)) * z + v.h * 0.16;
    const w = L * z;
    let x = (((v.w / 2 - v.x * p * v.z) % w) + w) % w;
    x -= w;
    for (; x < v.w; x += w) if (x + w > 0) g.drawImage(s, x, y - HS * z, w + 0.5, HS * z);
    if (y < v.h) {
      g.fillStyle = "#0c0d11";
      if (kind === "forest") g.fillRect(0, y - 1, v.w, v.h - y + 2);
    }
  }
  private mist(g: G, v: View, t: number, p: number, c: Tones, a: number) {
    const y = v.h * 0.66 - v.y * p * 0.5 * v.z;
    const m = g.createLinearGradient(0, y - 130, 0, y + 120);
    m.addColorStop(0, c.low.replace("rgb", "rgba").replace(")", ",0)"));
    m.addColorStop(0.6, c.low.replace("rgb", "rgba").replace(")", `,${a})`));
    m.addColorStop(1, c.low.replace("rgb", "rgba").replace(")", ",0)"));
    g.fillStyle = m;
    g.beginPath();
    g.moveTo(0, y + 130);
    for (let x = 0; x <= v.w + 40; x += 40) g.lineTo(x, y - 90 + Math.sin((x + t * 9 + v.x * p) * 0.006) * 26 + Math.sin((x - t * 5) * 0.013) * 12);
    g.lineTo(v.w, y + 130);
    g.fill();
  }

  /** What falls or floats, `near` 0 behind the citadel, 1 in front (only out of doors: the caller clips). */
  weather(g: G, v: View, sky: Sky, t: number, near: 0 | 1) {
    const kind = sky.weather;
    if (kind === "clear") return;
    const par = near ? 1.15 : 0.6;
    const n = Math.min(this.flakes.length, Math.round((v.w * v.h) / 5200)) * (near ? 0.5 : 1);
    const ox = v.x * par * v.z;
    const oy = v.y * par * v.z;
    const W = v.w + 60;
    const H = v.h + 60;
    for (let i = 0; i < n; i++) {
      const f = this.flakes[(i * 7 + near * 3) % this.flakes.length]!;
      const wrap = (a: number, m: number) => (((a % m) + m) % m) - 30;
      if (kind === "flakes") {
        const x = wrap(f.x * W * 3 + t * -9 * f.d + Math.sin(t * 0.7 + f.k) * 16 - ox, W);
        const y = wrap(f.y * H * 3 + t * 34 * f.d - oy, H);
        g.globalAlpha = 0.3 + f.d * 0.6;
        g.fillStyle = "#eef0f6";
        g.beginPath();
        g.arc(x, y, (0.7 + f.s * 1.3) * f.d * (near ? 1.5 : 1), 0, TAU);
        g.fill();
      } else if (kind === "rain") {
        const x = wrap(f.x * W * 3 - t * 90 * f.d - ox, W);
        const y = wrap(f.y * H * 3 + t * 640 * f.d - oy, H);
        g.globalAlpha = 0.16 + f.d * 0.2;
        g.strokeStyle = "#b9c6ec";
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 3, y + 17 * f.d);
        g.stroke();
      } else if (kind === "leaves" || kind === "petals") {
        if (i % 4) continue;
        const x = wrap(f.x * W * 3 - t * 26 * f.d + Math.sin(t * 0.9 + f.k) * 40 - ox, W);
        const y = wrap(f.y * H * 3 + t * 27 * f.d - oy, H);
        g.save();
        g.translate(x, y);
        g.rotate(f.k + t * (0.6 + f.s));
        g.scale(1, Math.abs(Math.sin(t * 1.7 + f.k)) * 0.8 + 0.2);
        g.globalAlpha = 0.85;
        g.fillStyle = kind === "petals" ? "#e8c9c6" : ["#a5482a", "#7a2434", "#b07a34"][i % 3]!;
        const q = (kind === "petals" ? 2.2 : 4) * (0.7 + f.d * 0.6);
        g.beginPath();
        g.moveTo(-q, 0);
        g.quadraticCurveTo(0, -q * 0.9, q, 0);
        g.quadraticCurveTo(0, q * 0.9, -q, 0);
        g.fill();
        g.restore();
      } else if (kind === "fireflies") {
        if (i % 5) continue;
        const x = wrap(f.x * W * 3 + Math.sin(t * 0.4 + f.k) * 60 - ox, W);
        const y = v.h * 0.45 + f.y * v.h * 0.5 + Math.sin(t * 0.6 + f.k * 2) * 22;
        const a = Math.max(0, Math.sin(t * 1.3 + f.k * 3));
        halo(g, x, y, 13, [0.96, 0.8, 0.4], a);
        g.globalAlpha = a;
        g.fillStyle = "#fff0b8";
        g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }
    g.globalAlpha = 1;
  }
}
