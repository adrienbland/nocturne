import type { Frame } from "../sim/core";

/** The palette of the canvases: the hub's ink, ivory and crimson, plus their warm and cool neighbours. */
export const C = {
  ink950: "#0E0E10",
  ink900: "#17171A",
  ink850: "#1D1D21",
  ink800: "#26262B",
  ink700: "#2C2C31",
  ink600: "#3A3A40",
  ivory: "#F2EDE3",
  ivoryDim: "#B5B0A8",
  ivoryLow: "#6B6760",
  crimson: "#D7263D",
  crimsonLight: "#F0707F",
  crimsonDark: "#4A0F18",
  ember: "#EE8A3A",
  gold: "#E8C47A",
  sage: "#7CCBA8",
  sageDark: "#2C5C48",
  blue: "#8FA8E8",
} as const;

/** One colour per family. */
export const LINEAGE = ["#E5475B", "#EE8A3A", "#7CCBA8", "#E8C47A", "#8FA8E8", "#F2EDE3", "#C97B5A", "#58AFA6"];
export const lineageColor = (l: number) => LINEAGE[l % LINEAGE.length]!;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** A colour ramp prepared once, read by position (0 to 1). */
export function ramp(stops: string[], n = 64): string[] {
  const c = stops.map(rgb);
  return Array.from({ length: n }, (_, i) => {
    const p = (i / (n - 1)) * (c.length - 1);
    const k = Math.min(c.length - 2, Math.floor(p));
    const f = p - k;
    return `rgb(${[0, 1, 2].map((q) => Math.round(c[k]![q]! + (c[k + 1]![q]! - c[k]![q]!) * f)).join(",")})`;
  });
}
export const at = (r: string[], v: number) => r[Math.max(0, Math.min(r.length - 1, Math.round(v * (r.length - 1))))]!;

export interface DrawOptions {
  /** Small picture in the gallery: fewer details, thicker lines. */
  mini: boolean;
  /** Camera on the leader. */
  follow: boolean;
  /** What the maze shows: value, visits. */
  layer: string;
  /** Milliseconds, for what moves by itself. */
  now: number;
  /** Seconds since the last picture. */
  dt: number;
  still: boolean;
  /** Words written in the picture. */
  words: Record<string, string>;
}

export interface Drawer {
  scene(s: unknown): void;
  draw(g: CanvasRenderingContext2D, w: number, h: number, a: Frame, b: Frame, k: number, o: DrawOptions): void;
  /** From the canvas to the world. */
  world(x: number, y: number): [number, number];
}

export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const lerpAngle = (a: number, b: number, k: number) => a + (b - a - 2 * Math.PI * Math.round((b - a) / (2 * Math.PI))) * k;

/** Fits a world in the canvas, or follows a point of it. */
export class View {
  s = 1;
  ox = 0;
  oy = 0;
  private cx = NaN;
  private cy = NaN;
  private z = 0;
  fit(w: number, h: number, ww: number, wh: number, pad = 0) {
    // A stage that has no size yet must not turn the world inside out.
    this.s = Math.max(1e-4, Math.min((w - pad * 2) / ww, (h - pad * 2) / wh));
    this.ox = (w - ww * this.s) / 2;
    this.oy = (h - wh * this.s) / 2;
  }
  /** Eased zoom on a point; call after `fit`. */
  follow(on: boolean, w: number, h: number, x: number, y: number, zoom: number, dt: number) {
    const e = 1 - Math.exp(-dt * 3.5);
    this.z += ((on ? 1 : 0) - this.z) * e;
    if (this.z < 0.002) {
      this.z = 0;
      this.cx = NaN;
      return;
    }
    if (Number.isNaN(this.cx)) ((this.cx = x), (this.cy = y));
    if (Math.hypot(this.cx - x, this.cy - y) > 600) ((this.cx = x), (this.cy = y));
    this.cx += (x - this.cx) * e;
    this.cy += (y - this.cy) * e;
    const s = this.s * (1 + (zoom - 1) * this.z);
    this.ox = lerp(this.ox, w / 2 - this.cx * s, this.z);
    this.oy = lerp(this.oy, h / 2 - this.cy * s, this.z);
    this.s = s;
  }
  apply(g: CanvasRenderingContext2D) {
    g.translate(this.ox, this.oy);
    g.scale(this.s, this.s);
  }
  world(x: number, y: number): [number, number] {
    return [(x - this.ox) / this.s, (y - this.oy) / this.s];
  }
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
};
/** Screen points per unit of the world. */
export const sharp = (scale: number) => scale * Math.min(2, window.devicePixelRatio || 1);
/** A few fixed sizes, so that a slow zoom does not repaint everything at each picture. */
const level = (s: number) => 1.3 ** Math.ceil(Math.log(s) / Math.log(1.3) - 0.05);

/** Small pictures painted once per size, then stamped: a crowd costs no more than its number. */
export class Stamps {
  private made = new Map<string, HTMLCanvasElement>();
  constructor(private max = 400) {}
  /** The picture `key`, a box of `w` by `h` in the units of `paint`, ready for `scale` screen points per unit. */
  get(key: string, w: number, h: number, scale: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const s = Math.min(8, level(scale));
    const k = `${key}|${s.toFixed(2)}`;
    let c = this.made.get(k);
    if (!c) {
      if (this.made.size >= this.max) for (const old of [...this.made.keys()].slice(0, this.max >> 2)) this.made.delete(old);
      c = canvas(w * s, h * s);
      const q = c.getContext("2d")!;
      q.scale(s, s);
      paint(q);
      this.made.set(k, c);
    }
    return c;
  }
  at(g: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, scale: number, paint: (g: CanvasRenderingContext2D) => void) {
    g.drawImage(this.get(key, w, h, scale, paint), x, y, w, h);
  }
}

const HALOS = new Map<string, HTMLCanvasElement>();
/** A soft light, stamped instead of computed: `rgb` as "238,138,58". */
export function halo(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, power: number) {
  let c = HALOS.get(rgb);
  if (!c) {
    c = canvas(128, 128);
    const q = c.getContext("2d")!;
    const f = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 8; i++) f.addColorStop(i / 8, `rgba(${rgb},${(1 - i / 8) ** 1.7})`);
    q.fillStyle = f;
    q.fillRect(0, 0, 128, 128);
    HALOS.set(rgb, c);
  }
  const was = g.globalAlpha;
  g.globalAlpha = was * Math.min(1, power);
  g.drawImage(c, x - r, y - r, r * 2, r * 2);
  g.globalAlpha = was;
}

/** A sheet that keeps what is drawn on it: tyre marks, trodden grass. In the units of the world. */
export class Sheet {
  readonly c: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  constructor(
    readonly w: number,
    readonly h: number,
    scale = 1,
  ) {
    this.c = canvas(w * scale, h * scale);
    this.g = this.c.getContext("2d")!;
    this.g.scale(scale, scale);
  }
  /** Everything on it pales a little. */
  fade(k: number) {
    this.g.save();
    this.g.globalCompositeOperation = "destination-out";
    this.g.fillStyle = `rgba(0,0,0,${k})`;
    this.g.fillRect(0, 0, this.w, this.h);
    this.g.restore();
  }
  clear() {
    this.g.clearRect(0, 0, this.w, this.h);
  }
  draw(g: CanvasRenderingContext2D) {
    g.drawImage(this.c, 0, 0, this.w, this.h);
  }
}

/** What does not move, painted once in the units of the world and then stamped: a phone draws the rest at ease. */
export class Layer {
  private c: HTMLCanvasElement | null = null;
  private key = "";
  draw(g: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, scale: number, paint: (g: CanvasRenderingContext2D) => void) {
    // Never more than nine million points.
    const s = Math.min(level(sharp(scale)), Math.sqrt(9e6 / (w * h)));
    const k = `${key}|${s.toFixed(3)}|${x}|${y}|${w}|${h}`;
    if (k !== this.key || !this.c) {
      this.key = k;
      this.c ??= document.createElement("canvas");
      this.c.width = Math.ceil(w * s);
      this.c.height = Math.ceil(h * s);
      const q = this.c.getContext("2d")!;
      q.scale(s, s);
      q.translate(-x, -y);
      paint(q);
    }
    g.drawImage(this.c, x, y, w, h);
  }
}

export const DISPLAY = "850 100px Archivo, 'Arial Black', sans-serif";
export const font = (px: number, weight = 800) => `${weight} ${px}px Archivo, "Arial Black", sans-serif`;
export const mono = (px: number) => `500 ${px}px "JetBrains Mono Variable", ui-monospace, monospace`;
const FORMATS = Array.from({ length: 4 }, (_, d) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const num = (v: number, d = 1) => FORMATS[d]!.format(+v.toFixed(d) || 0);
