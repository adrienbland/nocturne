import { typing } from "../alive";
import { INK, IVORY, SAGE } from "../palette";
import { clamp, easeBack, easeInOut, easeOut, mix } from "../stage";
import { chooseFigures } from "./figures";
import { HUES } from "./heavens";
import { colorOf, halo, lay, mist, signOf, stamp, type Sign, type Stamp } from "./glyphs";
import { PLATE } from "./layout";
import { figureLines, local, seedOf, type Local, type Model } from "./model";
import { angleOf, BAND, drawPlate, font, onArc, RING, type Cam, type PlateRegion } from "./plate";

/**
 * The sky itself: three canvases, one over the other. The plate (engraving), the stars (links,
 * names), and what lives (what is under the pointer, orphans that flicker, a line of light). Each is
 * drawn again only when it changes, and there is no loop once everything has settled.
 */
const TAU = Math.PI * 2;
const DAY = 86_400;

export interface SkyEvents {
  select(i: number | null): void;
  /** A double click: into the neighbourhood of the star. */
  dive(i: number): void;
  local(i: number | null): void;
  /** While the birth of the vault is played: how many notes are born, and whether it goes on. */
  time(rank: number | null, playing: boolean): void;
  moved(i: number, x: number, y: number): void;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
interface Flight {
  from: Cam;
  to: Cam;
  t: number;
  dur: number;
  bump: number;
}

export class Sky {
  private readonly cv: HTMLCanvasElement[] = [];
  private readonly g: CanvasRenderingContext2D[] = [];
  private readonly dirty = [true, true, true];
  private w = 1;
  private h = 1;
  private dpr = 1;
  private inset: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private mid = { x: 0, y: 0 };
  private cam: Cam = { x: 0, y: 0, k: 0.4 };
  private raf = 0;
  private last = 0;
  private life = 2;
  private dead = false;

  private m: Model | null = null;
  /** Places: at home, in the local view, and now. */
  private hx = new Float64Array(0);
  private hy = new Float64Array(0);
  private x = new Float64Array(0);
  private y = new Float64Array(0);
  private sx = new Float64Array(0);
  private sy = new Float64Array(0);
  private r = new Float32Array(0);
  private vis = new Float32Array(0);
  private want = new Float32Array(0);
  private lab = new Float32Array(0);
  private fresh = new Float32Array(0);
  private sign: Sign[] = [];
  private words: string[] = [];
  private wide = new Float32Array(0);
  /** Stars by importance, for the names; and the small first, for the drawing. */
  private rank: number[] = [];
  private order: number[] = [];
  private lone: number[] = [];
  private sized = 0;
  private grow = 1;
  private cutAt = new Int32Array(0);
  private cuts: Stamp[] = [];
  private born = new Int32Array(0);
  private bent = new Float32Array(0);
  private cross = new Uint8Array(0);
  private regions: PlateRegion[] = [];
  private figures: [number, number][][] = [];
  /** What is written on the sky now, and where: the same name is not written twice. */
  private spots = new Map<number, number[]>();
  private mask: Uint8Array | null = null;
  private today: number[] = [];

  private hover = -1;
  private picked = -1;
  private flight: Flight | null = null;
  private zoom: { k: number; x: number; y: number } | null = null;
  private glide: { vx: number; vy: number } | null = null;
  private opening = 1;
  private cursor: number | null = null;
  private playing = false;
  private around: (Local & { centre: number }) | null = null;
  private inside = 0;
  private depth = 1;
  private insideTo = 0;
  private path: number[] | null = null;
  private walked = 0;
  private springs = new Map<number, { x: number; y: number; vx: number; vy: number }>();
  private held: { i: number; dx: number; dy: number; lagX: number; lagY: number } | null = null;
  private traced = new Map<number, number>();
  private meteor: { t: number; to: number; dx: number; dy: number } | null = null;
  private meteorTimer = 0;
  private flicker = 0;
  /** What lies over the sky: no name goes under it. */
  private taken: number[][] = [];
  private readonly off: (() => void)[] = [];
  /** Average time of a drawing, for whoever measures. */
  readonly stats = { frames: 0, ms: 0, worst: 0 };

  constructor(
    private readonly root: HTMLElement,
    private readonly months: string[],
    private readonly on: SkyEvents,
  ) {
    for (let i = 0; i < 3; i++) {
      const c = document.createElement("canvas");
      c.setAttribute("aria-hidden", "true");
      c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transition:opacity .18s linear";
      root.append(c);
      this.cv.push(c);
      this.g.push(c.getContext("2d")!);
    }
    const seen = new ResizeObserver(() => this.resize());
    seen.observe(root);
    this.off.push(() => seen.disconnect());
    this.listen();
    const vis = () => (document.hidden ? this.sleep() : this.wakeLife());
    document.addEventListener("visibilitychange", vis);
    this.off.push(() => document.removeEventListener("visibilitychange", vis));
    // Names are drawn again once the typeface is there.
    void document.fonts?.load("500 12px Archivo").then(() => !this.dead && (this.measure(), this.redraw()));
    this.resize();
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.sleep();
    this.off.forEach((f) => f());
    this.cv.forEach((c) => c.remove());
  }

  /* ── What is shown ── */

  setModel(m: Model, x: Float64Array, y: Float64Array) {
    const had = this.m;
    const oldId = (i: number) => (had && i >= 0 ? had.stars[i]?.id : undefined);
    const keep = [oldId(this.hover), oldId(this.picked), oldId(this.around?.centre ?? -1)];
    const T = m.stars.length;
    this.m = m;
    this.hx = new Float64Array(T);
    this.hy = new Float64Array(T);
    this.hx.set(x.subarray(0, m.n));
    this.hy.set(y.subarray(0, m.n));
    this.orbit();
    this.x = Float64Array.from(this.hx);
    this.y = Float64Array.from(this.hy);
    this.sx = new Float64Array(T);
    this.sy = new Float64Array(T);
    this.vis = new Float32Array(T).fill(1);
    this.want = new Float32Array(T).fill(1);
    this.lab = new Float32Array(T);
    this.sign = m.stars.map(signOf);
    this.cutAt = new Int32Array(T).fill(-1);
    this.cuts = [];
    const now = Date.now() / 1000;
    this.fresh = Float32Array.from(m.stars, (s) => (s.item ? 0.9 : 0.46 + 0.54 * Math.exp(-Math.max(0, now - s.modified) / (75 * DAY))));
    const crowd = clamp((420 / Math.max(1, m.n)) ** 0.28, 0.66, 1.2);
    this.r = Float32Array.from(m.stars, (s) => (s.item ? 5.4 : (1.35 + 1.12 * Math.log2(1 + s.degree) + (s.hub ? 1.6 : 0) + (s.state === 1 || s.state === 3 ? 0.35 : 0)) * crowd));
    this.words = m.stars.map((s) => (s.title.length > 36 ? `${s.title.slice(0, 34).trimEnd()}…` : s.title));
    this.measure();
    const ids = m.stars.map((_, i) => i);
    this.rank = [...ids].sort((a, b) => Number(m.stars[b]!.hub) - Number(m.stars[a]!.hub) || m.stars[b]!.degree - m.stars[a]!.degree || a - b);
    this.order = [...ids].sort((a, b) => this.r[a]! - this.r[b]! || a - b);
    this.lone = ids.filter((i) => this.sign[i] === "orphan");
    this.born = new Int32Array(T);
    m.births.forEach((i, k) => (this.born[i] = k));
    const n = m.links.length / 2;
    this.bent = new Float32Array(n);
    this.cross = new Uint8Array(n);
    for (let l = 0; l < n; l++) {
      const a = m.links[l * 2]!;
      const b = m.links[l * 2 + 1]!;
      const crowd = Math.max(m.stars[a]!.degree, m.stars[b]!.degree) > 24;
      this.cross[l] = m.stars[a]!.group !== m.stars[b]!.group ? 1 : crowd ? 2 : 0;
      this.bent[l] = this.cross[l] === 1 ? (((a * 7 + b * 13) % 11) / 11 - 0.5) * 0.3 : (((a * 5 + b * 11) % 7) / 7 - 0.43) * 0.16;
    }
    this.today = m.stars.flatMap((s, i) => (s.kind === "note" && new Date(s.modified * 1000).toDateString() === new Date().toDateString() ? [i] : []));
    this.chart();
    const at = new Map(m.stars.map((s, i) => [s.id, i]));
    const again = (id: string | undefined) => (id === undefined ? -1 : (at.get(id) ?? -1));
    this.hover = again(keep[0]);
    this.picked = again(keep[1]);
    this.path = null;
    if (this.around) {
      const c = again(keep[2]);
      const { inside } = this;
      this.around = null;
      this.inside = this.insideTo = 0;
      if (c < 0) this.on.local(null);
      else (this.enter(c, this.depth), (this.inside = inside));
    }
    this.aim();
    this.vis.set(this.want);
    if (!had) this.jump(this.whole());
    this.wakeLife();
    this.redraw();
  }

  /** Where the regions are now, their figures and their lines. */
  private chart() {
    const m = this.m!;
    const chosen = chooseFigures(m.regions.map((r) => ({ path: r.path, folders: [...new Set(r.members.map((i) => m.stars[i]!.folder))].slice(0, 12), seed: seedOf(r.path) })));
    this.regions = m.regions.map((r, g) => {
      let x = 0;
      let y = 0;
      for (const i of r.members) (x += this.hx[i]!), (y += this.hy[i]!);
      x /= r.members.length;
      y /= r.members.length;
      const far = r.members.map((i) => Math.hypot(this.hx[i]! - x, this.hy[i]! - y)).sort((a, b) => a - b);
      const rad = Math.max(74, (far[Math.floor(far.length * 0.92)] ?? 0) + 14);
      return { x, y, r: rad, figure: chosen[g]!, turn: (seedOf(`${r.path}!`) - 0.5) * 0.5, name: r.name, whole: r.whole, hue: HUES[g % HUES.length]! };
    });
    this.figures = m.regions.map((_, g) => figureLines(m, g, this.hx, this.hy));
  }

  /** The things of the layers walk on the band around the sky, each near the notes that name it. */
  private orbit() {
    const m = this.m!;
    const R = (BAND[0] + BAND[1]) / 2;
    const at = m.stars.slice(m.n).map((s, k) => {
      const i = m.n + k;
      let x = 0;
      let y = 0;
      for (const o of m.near[i]!) (x += this.hx[o]!), (y += this.hy[o]!);
      return { i, a: x || y ? Math.atan2(y, x) : s.seed * TAU - Math.PI };
    });
    at.sort((a, b) => a.a - b.a || a.i - b.i);
    const gap = Math.min(0.085, (TAU / Math.max(1, at.length)) * 0.94);
    for (let it = 0; it < 200; it++)
      for (let k = 0; k < at.length && at.length > 1; k++) {
        const p = at[k]!;
        const q = at[(k + 1) % at.length]!;
        const d = q.a - p.a + (k + 1 === at.length ? TAU : 0);
        if (d < gap) (p.a -= (gap - d) / 2), (q.a += (gap - d) / 2);
      }
    for (const { i, a } of at) (this.hx[i] = Math.cos(a) * R), (this.hy[i] = Math.sin(a) * R);
  }

  private measure() {
    const g = this.g[1]!;
    if (!this.m) return;
    this.wide = Float32Array.from(this.words, (w, i) => (this.type(g, i), g.measureText(w).width));
  }
  private type(g: CanvasRenderingContext2D, i: number) {
    const s = this.m!.stars[i]!;
    if (s.hub) font(g, 680, 12.5, "expanded");
    else font(g, 480, 12, "normal", 0.1);
  }

  /** Which stars should be seen, from the filter, the time and the local view. */
  private aim() {
    const m = this.m;
    if (!m) return;
    for (let i = 0; i < m.stars.length; i++) {
      let v = this.mask && !this.mask[i] ? 0.13 : 1;
      if (this.around && this.insideTo === 1) v = this.around.at.has(i) ? 1 : 0;
      this.want[i] = v;
    }
  }
  setLife(l: number) {
    this.life = l;
    this.wakeLife();
    this.redraw();
  }
  setInsets(i: Insets) {
    if (Object.keys(i).every((k) => i[k as keyof Insets] === this.inset[k as keyof Insets])) return;
    // Where the camera is, or where it is already going.
    const to = this.flight?.to ?? this.cam;
    const all = this.whole();
    const whole = !this.m || (Math.abs(to.k / all.k - 1) < 0.02 && Math.hypot(to.x - all.x, to.y - all.y) < 30);
    this.inset = i;
    this.cover();
    if (this.around && this.insideTo === 1) this.fly(this.near(), 700);
    else if (whole) this.fly(this.whole(), 420);
    this.wake(0, 1, 2);
  }
  /** Looks again at what is laid over the sky (tools, legend, rule). */
  cover() {
    const b = this.root.getBoundingClientRect();
    this.taken = [...this.root.querySelectorAll("[data-over]")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => [r.left - b.left, r.top - b.top, r.right - b.left, r.bottom - b.top]);
    this.wake(1);
  }
  filter(mask: Uint8Array | null) {
    this.mask = mask;
    this.aim();
    this.wake(1, 2);
  }

  /* ── The camera ── */

  private middle() {
    const { inset: s } = this;
    return { x: s.left + (this.w - s.left - s.right) / 2, y: s.top + (this.h - s.top - s.bottom) / 2 };
  }
  /** The whole plate in sight. On a tall screen its sides may leave the window a little. */
  private whole(): Cam {
    const { inset: s } = this;
    const wide = this.w - s.left - s.right;
    // The sheet of a phone covers the plate, it does not make it smaller.
    const high = this.h - s.top - Math.min(s.bottom, 90);
    const k = Math.max(0.05, Math.min(wide / (2 * RING[1] + 40), high / (2 * RING[1] + 40)) * (wide < high * 0.8 ? 1.24 : 1));
    // Then its top is what is seen, under the tools.
    const seen = this.h - s.top - s.bottom;
    return { x: 0, y: 2 * RING[1] * k > seen + 60 ? (seen / 2 - 10) / k - RING[1] : 0, k };
  }
  /** The whole neighbourhood of a star in sight. */
  private near(): Cam {
    const { centre, at } = this.around!;
    const r = Math.max(170, ...[...at.values()].map((p) => Math.hypot(p.x, p.y)));
    const s = this.inset;
    const small = this.w < 600;
    return { x: this.hx[centre]!, y: this.hy[centre]!, k: clamp(Math.min((this.w - s.left - s.right) * (small ? 1.35 : 1), this.h - s.top - s.bottom) / (2 * r + (small ? 40 : 150)), 0.3, 1.9) };
  }
  private jump(to: Cam) {
    this.cam = { ...to };
    this.mid = this.middle();
    this.flight = this.zoom = this.glide = null;
    this.wake(0, 1, 2);
  }
  private fly(to: Cam, dur = 900) {
    if (this.life === 0) return this.jump(to);
    this.zoom = this.glide = null;
    const far = (Math.hypot(to.x - this.cam.x, to.y - this.cam.y) * Math.min(to.k, this.cam.k)) / Math.min(this.w, this.h);
    this.flight = { from: { ...this.cam }, to, t: 0, dur: dur * (0.75 + Math.min(0.6, far * 0.35)), bump: clamp(far - 0.45, 0, 1.1) * 0.75 };
    this.wake(0, 1, 2);
  }
  fit() {
    this.fly(this.whole());
  }
  zoomBy(f: number, at = this.middle()) {
    const [lo, hi] = this.limits();
    this.flight = this.glide = null;
    this.zoom = { k: clamp((this.zoom?.k ?? this.cam.k) * f, lo, hi), x: at.x, y: at.y };
    if (this.life === 0) (this.scale(this.zoom.k, at.x, at.y), (this.zoom = null));
    this.wake(0, 1, 2);
  }
  private limits(): [number, number] {
    return [this.whole().k * 0.7, 6];
  }
  private scale(k: number, x: number, y: number) {
    const wx = this.cam.x + (x - this.mid.x) / this.cam.k;
    const wy = this.cam.y + (y - this.mid.y) / this.cam.k;
    this.cam = { k, x: wx - (x - this.mid.x) / k, y: wy - (y - this.mid.y) / k };
    this.fence();
  }
  private fence() {
    const d = Math.hypot(this.cam.x, this.cam.y);
    const most = this.around ? 5000 : RING[1] + 120;
    if (d > most) (this.cam.x *= most / d), (this.cam.y *= most / d);
  }
  flyTo(i: number) {
    if (this.around && !this.around.at.has(i)) this.leave();
    const x = this.around ? this.localPlace(i)[0] : this.hx[i]!;
    const y = this.around ? this.localPlace(i)[1] : this.hy[i]!;
    this.fly({ x, y, k: Math.max(this.cam.k, this.whole().k * 3.1, 1.15) });
  }

  /* ── Selection, local view, path, time ── */

  select(i: number | null, fly = false) {
    this.picked = i ?? -1;
    if (i !== null && fly) this.flyTo(i);
    this.wake(0, 1, 2);
  }
  private localPlace(i: number): [number, number] {
    const a = this.around!;
    const p = a.at.get(i);
    return p ? [this.hx[a.centre]! + p.x, this.hy[a.centre]! + p.y] : [this.hx[i]!, this.hy[i]!];
  }
  /** Enters the neighbourhood of a star; its notes come around it in circles. */
  enter(i: number, depth: number): number {
    const m = this.m!;
    const from = this.around;
    // From one local view to another, the places of now are where the flight begins.
    if (from && from.centre !== i) this.inside = 0;
    this.around = { ...local(m, i, depth, (o) => Math.atan2(this.hy[o]! - this.hy[i]!, this.hx[o]! - this.hx[i]!)), centre: i };
    this.insideTo = 1;
    if (from && from.centre === i) this.inside = Math.min(this.inside, 0.55);
    this.picked = i;
    this.cursor = null;
    this.path = null;
    this.aim();
    this.depth = depth;
    this.fly(this.near(), 1100);
    if (this.life === 0) this.inside = 1;
    this.on.local(i);
    this.wake(0, 1, 2);
    return this.around.more;
  }
  leave() {
    if (!this.around) return;
    this.insideTo = 0;
    if (this.life === 0) (this.inside = 0), (this.around = null);
    this.aim();
    this.on.local(null);
    this.wake(0, 1, 2);
  }
  /** A line of light along these stars, and the sky moved so that all of it is seen. */
  show(path: number[] | null) {
    if (!path && !this.path) return;
    this.leave();
    this.path = path;
    this.walked = this.life === 0 ? 1 : 0;
    if (path?.length) {
      this.picked = -1;
      const xs = path.map((i) => this.hx[i]!);
      const ys = path.map((i) => this.hy[i]!);
      const s = this.inset;
      const edge = this.w < 600 ? 84 : 130;
      const k = Math.min((this.w - s.left - s.right - edge) / (Math.max(...xs) - Math.min(...xs) + 1), (this.h - s.top - s.bottom - edge) / (Math.max(...ys) - Math.min(...ys) + 1));
      this.fly({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, k: clamp(k, this.whole().k * 0.6, 1.6) });
    }
    this.wake(0, 1, 2);
  }
  /** Shows the sky as it was when `rank` notes were born; null: now. */
  setTime(rank: number | null) {
    this.playing = false;
    this.cursor = rank;
    this.on.time(rank, false);
    this.wake(1, 2);
  }
  play(on: boolean) {
    const n = this.m?.n ?? 0;
    if (on && (this.cursor === null || this.cursor >= n)) this.cursor = 0;
    if (on && this.around) this.leave();
    this.playing = on && n > 0;
    this.on.time(this.cursor, this.playing);
    this.wake(1, 2);
  }
  /** The atlas opens: today's hand goes round once and lights the stars it passes. */
  unfold() {
    if (this.life === 0) return;
    this.opening = 0;
    this.jump(this.whole());
  }
  skip() {
    if (this.opening < 1) (this.opening = 1), this.wake(0, 1, 2);
  }
  /** The constellation is whole for the first time: its lines are drawn once more. */
  complete(g: number) {
    if (this.life > 0) this.traced.set(g, 0);
    this.wake(1);
  }
  /** Another star, the nearest in a direction. */
  step(dx: number, dy: number): number | null {
    const m = this.m;
    if (!m) return null;
    const from = this.picked;
    const x = from >= 0 ? this.x[from]! : this.cam.x;
    const y = from >= 0 ? this.y[from]! : this.cam.y;
    let best = -1;
    let score = Infinity;
    for (let i = 0; i < m.stars.length; i++) {
      if (i === from || this.want[i]! < 0.5 || (this.cursor !== null && this.born[i]! > this.cursor)) continue;
      const ax = this.x[i]! - x;
      const ay = this.y[i]! - y;
      const d = Math.hypot(ax, ay);
      const along = ax * dx + ay * dy;
      if (from >= 0 && along < d * 0.45) continue;
      const s = from >= 0 ? d * (2.2 - along / d) : d;
      if (s < score) (score = s), (best = i);
    }
    return best >= 0 ? best : null;
  }
  /** Brings a star into the window if it is out of it. */
  reveal(i: number) {
    const x = (this.x[i]! - this.cam.x) * this.cam.k + this.mid.x;
    const y = (this.y[i]! - this.cam.y) * this.cam.k + this.mid.y;
    const s = this.inset;
    if (x < s.left + 60 || y < s.top + 40 || x > this.w - s.right - 60 || y > this.h - s.bottom - 40) this.fly({ x: this.x[i]!, y: this.y[i]!, k: this.cam.k }, 500);
  }
  center() {
    return this.cam;
  }

  /* ── Hands ── */

  private hit(px: number, py: number, reach: number): number {
    const m = this.m;
    if (!m || this.opening < 1) return -1;
    let best = -1;
    let d = Infinity;
    for (let i = 0; i < m.stars.length; i++) {
      if (this.want[i]! < 0.5 || (this.cursor !== null && this.born[i]! > this.cursor && i < m.n)) continue;
      const x = (this.x[i]! - this.cam.x) * this.cam.k + this.mid.x;
      const y = (this.y[i]! - this.cam.y) * this.cam.k + this.mid.y;
      const q = Math.hypot(x - px, y - py) - this.size(i);
      if (q < reach && q < d) (d = q), (best = i);
    }
    return best;
  }
  private listen() {
    const { root } = this;
    const at = (e: PointerEvent | WheelEvent) => {
      const b = root.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const down = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let star = -1;
    let hold = 0;
    let trail: { x: number; y: number; t: number }[] = [];
    let before = { t: 0, i: -2, x: 0, y: 0 };
    const listen = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      root.addEventListener(k, f, o);
      this.off.push(() => root.removeEventListener(k, f, o));
    };
    const grab = (i: number) => {
      this.held = { i, dx: 0, dy: 0, lagX: 0, lagY: 0 };
      this.springs.clear();
      for (const o of this.m!.near[i]!) if (this.want[o]! > 0.5) this.springs.set(o, { x: 0, y: 0, vx: 0, vy: 0 });
      this.hover = i;
      this.wake(1, 2);
    };
    listen("pointerdown", (e) => {
      if (e.button > 0 || (e.target as Element).closest("[data-over]")) return;
      root.setPointerCapture(e.pointerId);
      const p = at(e);
      down.set(e.pointerId, p);
      this.flight = this.glide = this.zoom = null;
      this.skip();
      moved = 0;
      trail = [{ ...p, t: e.timeStamp }];
      clearTimeout(hold);
      if (down.size > 1) return void (star = -1);
      star = this.hit(p.x, p.y, e.pointerType === "touch" ? 20 : 7);
      // A finger moves the sky; kept still on a star, it takes the star.
      if (e.pointerType === "touch" && star >= 0 && star < (this.m?.n ?? 0)) hold = window.setTimeout(() => down.size === 1 && moved < 8 && (navigator.vibrate?.(12), grab(star)), 380);
    });
    listen("pointermove", (e) => {
      const p = at(e);
      const was = down.get(e.pointerId);
      if (!was) {
        if (e.pointerType === "touch" || (e.target as Element).closest("[data-over]")) return;
        const i = this.hit(p.x, p.y, 7);
        if (i !== this.hover) {
          this.hover = i;
          root.style.cursor = i >= 0 ? "pointer" : "";
          this.wake(2);
        }
        return;
      }
      const dx = p.x - was.x;
      const dy = p.y - was.y;
      if (down.size === 2) {
        const other = [...down.entries()].find(([id]) => id !== e.pointerId)![1];
        const a = Math.hypot(was.x - other.x, was.y - other.y);
        const b = Math.hypot(p.x - other.x, p.y - other.y);
        const [lo, hi] = this.limits();
        this.cam.x -= dx / 2 / this.cam.k;
        this.cam.y -= dy / 2 / this.cam.k;
        if (a > 1) this.scale(clamp((this.cam.k * b) / a, lo, hi), (p.x + other.x) / 2, (p.y + other.y) / 2);
        moved = 99;
        down.set(e.pointerId, p);
        return this.wake(0, 1, 2);
      }
      moved += Math.hypot(dx, dy);
      down.set(e.pointerId, p);
      if (moved < 5) return;
      if (!this.held && e.pointerType !== "touch" && star >= 0 && star < this.m!.n) grab(star);
      if (this.held) {
        const { i } = this.held;
        const wx = dx / this.cam.k;
        const wy = dy / this.cam.k;
        this.held.dx += wx;
        this.held.dy += wy;
        if (this.around) {
          const q = this.around.at.get(i);
          if (q) (q.x += wx), (q.y += wy);
        } else (this.hx[i]! += wx), (this.hy[i]! += wy);
        return this.wake(1, 2);
      }
      clearTimeout(hold);
      root.style.cursor = "grabbing";
      this.cam.x -= dx / this.cam.k;
      this.cam.y -= dy / this.cam.k;
      this.fence();
      trail.push({ ...p, t: e.timeStamp });
      if (trail.length > 6) trail.shift();
      this.wake(0, 1, 2);
    });
    const up = (e: PointerEvent) => {
      if (!down.delete(e.pointerId)) return;
      clearTimeout(hold);
      root.style.cursor = "";
      if (this.held) {
        const { i } = this.held;
        this.held = null;
        if (!this.around) {
          const d = Math.hypot(this.hx[i]!, this.hy[i]!);
          if (d > PLATE * 0.98) (this.hx[i]! *= (PLATE * 0.98) / d), (this.hy[i]! *= (PLATE * 0.98) / d);
          this.on.moved(i, this.hx[i]!, this.hy[i]!);
        }
        if (moved >= 5) return this.wake(1, 2);
      }
      if (down.size || e.type === "pointercancel") return;
      if (moved < 5) {
        // The first of two taps may already have moved the sky: the place of the hand counts, not the star.
        const p = at(e);
        const double = e.timeStamp - before.t < 340 && Math.hypot(p.x - before.x, p.y - before.y) < 24;
        const first = double ? before.i : star;
        before = { t: double ? 0 : e.timeStamp, i: star, ...p };
        if (double && first >= 0) return this.on.dive(first);
        if (double) return this.zoomBy(2, p);
        // A click on the empty sky takes nothing away from a path being read.
        return this.on.select(star >= 0 ? star : null);
      }
      const a = trail[0]!;
      const b = trail[trail.length - 1]!;
      const t = Math.max(8, b.t - a.t);
      if (this.life > 0 && e.timeStamp - b.t < 60 && Math.hypot(b.x - a.x, b.y - a.y) > 8) this.glide = { vx: ((b.x - a.x) / t) * 1000, vy: ((b.y - a.y) / t) * 1000 };
      this.wake(0, 1, 2);
    };
    listen("pointerup", up);
    listen("pointercancel", up);
    listen("pointerleave", () => this.hover >= 0 && !this.held && ((this.hover = -1), this.wake(2)));
    listen(
      "wheel",
      (e) => {
        if ((e.target as Element).closest("[data-over]")) return;
        e.preventDefault();
        this.skip();
        this.zoomBy(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 18 : 1), -260, 260) * (e.ctrlKey ? 0.009 : 0.0017)), at(e));
      },
      { passive: false },
    );
  }

  /* ── Time ── */

  private resize() {
    const b = this.root.getBoundingClientRect();
    if (!b.width || !b.height) return;
    const whole = this.m && Math.abs(this.cam.k / this.whole().k - 1) < 0.02;
    this.w = b.width;
    this.h = b.height;
    // Three times the points of a large screen would cost more than they show.
    this.dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(9_000_000 / (b.width * b.height)));
    this.cutAt.fill(-1);
    for (const c of this.cv) (c.width = Math.round(b.width * this.dpr)), (c.height = Math.round(b.height * this.dpr));
    this.mid = this.middle();
    if (whole) this.cam = this.whole();
    this.redraw();
  }
  private redraw() {
    this.wake(0, 1, 2);
  }
  private wake(...layers: number[]) {
    for (const l of layers) this.dirty[l] = true;
    if (this.raf || this.dead) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  private sleep() {
    clearInterval(this.flicker);
    clearTimeout(this.meteorTimer);
    this.flicker = this.meteorTimer = 0;
  }
  /** Orphans flicker four times a second, on the canvas of what lives only; a shooting star now and then. */
  private wakeLife() {
    this.sleep();
    if (this.dead || document.hidden || !this.m) return;
    if (this.life === 2 && this.m.stars.some((s) => s.orphan)) this.flicker = window.setInterval(() => this.twinkle(), 250);
    if (this.life === 2 && this.today.length) {
      const next = (ms: number) => {
        this.meteorTimer = window.setTimeout(() => {
          if (!typing() && this.opening === 1 && !this.around && !this.path && this.cursor === null) {
            const to = this.today[Math.floor(Math.random() * this.today.length)]!;
            const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
            this.meteor = { t: 0, to, dx: Math.cos(a), dy: Math.sin(a) };
            this.wake(2);
          }
          next(55_000 + Math.random() * 80_000);
        }, ms);
      };
      next(9_000 + Math.random() * 6_000);
    }
  }

  /** One step of the flicker: only the orphans in sight are touched, and nothing while something else is looked at. */
  private twinkle() {
    if (this.raf || this.hover >= 0 || this.picked >= 0 || this.path || this.meteor || this.cursor !== null || this.opening < 1) return;
    const g = this.g[2]!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.orphans(g, performance.now() / 1000, 1, true);
    g.globalAlpha = 1;
  }
  private orphans(g: CanvasRenderingContext2D, now: number, dim: number, alone = false) {
    const { sx, sy, w, h } = this;
    const m = this.m!;
    for (const i of this.lone) {
      if (this.vis[i]! < 0.02 || sx[i]! < -9 || sy[i]! < -9 || sx[i]! > w + 9 || sy[i]! > h + 9) continue;
      const s = m.stars[i]!.seed * 40;
      const f = this.cursor === null ? 1 : clamp(this.grown(i));
      const mark = stamp("orphan", m.stars[i]!.kind, this.size(i), this.dpr);
      const { half } = mark;
      if (alone) g.clearRect(sx[i]! - half - 1, sy[i]! - half - 1, half * 2 + 2, half * 2 + 2);
      g.globalAlpha = dim * this.vis[i]! * f * (0.5 + 0.26 * Math.sin(now * 0.9 + s) + 0.16 * Math.sin(now * 2.3 + s * 1.7));
      lay(g, mark, sx[i]!, sy[i]!);
    }
  }

  private readonly frame = (now: number) => {
    this.raf = 0;
    if (this.dead) return;
    const began = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const more = this.advance(dt);
    const lit = this.hover >= 0 ? this.hover : this.picked;
    const quiet = this.path ? 0.3 : lit >= 0 && !this.around ? (this.hover >= 0 ? 0.3 : 0.5) : 1;
    this.cv[1]!.style.opacity = String(quiet);
    this.cv[0]!.style.opacity = String(quiet < 1 ? 0.55 + quiet * 0.3 : 1);
    // Close to the stars, what is written over them needs a darker ground.
    const near = String(this.cam.k > this.whole().k * 1.25 || this.inside > 0.5 || this.path !== null);
    if (this.root.dataset.near !== near) (this.root.dataset.near = near), this.cover();
    if (this.dirty[0]) this.plate();
    if (this.dirty[1]) this.stars();
    else if (this.dirty[2]) this.project();
    if (this.dirty[2]) this.living(now / 1000);
    this.dirty.fill(false);
    const ms = performance.now() - began;
    this.stats.frames++;
    this.stats.ms += ms;
    this.stats.worst = Math.max(this.stats.worst, ms);
    if (more) this.wake();
  };

  /** Moves everything that moves; true while something is not at its place. */
  private advance(dt: number): boolean {
    const m = this.m;
    if (!m) return false;
    let more = false;
    const go = (...l: number[]) => ((more = true), l.forEach((k) => (this.dirty[k] = true)));
    const still = this.life === 0;

    const mid = this.middle();
    if (Math.hypot(mid.x - this.mid.x, mid.y - this.mid.y) > 0.3) {
      const f = still ? 1 : 1 - Math.exp(-dt * 11);
      this.mid = { x: mix(this.mid.x, mid.x, f), y: mix(this.mid.y, mid.y, f) };
      go(0, 1, 2);
    }
    if (this.flight) {
      const f = this.flight;
      f.t += (dt * 1000) / f.dur;
      const e = easeInOut(f.t);
      const a = Math.log(f.from.k);
      const b = Math.log(f.to.k);
      const k = Math.exp(mix(a, b, e) - f.bump * Math.sin(Math.PI * e));
      // In places of the screen rather than of the sky: no rush while the camera is close.
      const u = Math.abs(b - a) > 0.05 ? (1 / f.from.k - 1 / Math.exp(mix(a, b, e))) / (1 / f.from.k - 1 / f.to.k) : e;
      this.cam = f.t >= 1 ? { ...f.to } : { k, x: mix(f.from.x, f.to.x, u), y: mix(f.from.y, f.to.y, u) };
      if (f.t >= 1) this.flight = null;
      go(0, 1, 2);
    } else if (this.zoom) {
      const z = this.zoom;
      const k = this.cam.k * (z.k / this.cam.k) ** (1 - Math.exp(-dt * 15));
      const there = Math.abs(k / z.k - 1) < 0.0015;
      this.scale(there ? z.k : k, z.x, z.y);
      if (there) this.zoom = null;
      go(0, 1, 2);
    } else if (this.glide) {
      const v = this.glide;
      this.cam.x -= (v.vx * dt) / this.cam.k;
      this.cam.y -= (v.vy * dt) / this.cam.k;
      this.fence();
      const f = Math.exp(-dt * 4.2);
      v.vx *= f;
      v.vy *= f;
      if (Math.hypot(v.vx, v.vy) < 9) this.glide = null;
      go(0, 1, 2);
    }

    if (this.opening < 1) (this.opening = Math.min(1, this.opening + dt / 2.7)), go(0, 1, 2);
    if (this.playing && this.cursor !== null) {
      // Slower at the first stars, which are few and alone.
      const all = clamp(m.n / 14, 9, 26);
      const f = this.cursor / m.n;
      this.cursor = Math.min(m.n + 30, this.cursor + (dt * m.n * (0.35 + 1.3 * Math.min(1, f * 4))) / all);
      if (this.cursor >= m.n + 30) (this.playing = false), (this.cursor = null);
      this.on.time(this.cursor === null ? null : Math.min(m.n, this.cursor), this.playing);
      go(1, 2);
    }
    // While the vault is born again, each figure comes out of the dark with its stars.
    this.regions.forEach((r, g) => {
      const all = m.regions[g]!.members;
      const now = this.cursor === null ? 1 : Math.round(10 * clamp((all.reduce((n, i) => n + Number(this.born[i]! < this.cursor!), 0) / all.length) * 1.6)) / 10;
      if (r.shown !== now) (r.shown = now), (this.dirty[0] = true);
    });
    if (this.inside !== this.insideTo) {
      this.inside = still ? this.insideTo : clamp(this.inside + (this.insideTo > this.inside ? dt : -dt) / 0.95);
      if (this.inside === 0) this.around = null;
      go(0, 1, 2);
    }
    if (this.path && this.walked < 1) (this.walked = Math.min(1, this.walked + dt / (0.5 + 0.34 * this.path.length))), go(2);
    for (const [g, t] of this.traced) {
      if (t >= 1) this.traced.delete(g);
      else this.traced.set(g, t + dt / 2.2);
      go(1);
    }
    if (this.meteor) {
      this.meteor.t += dt;
      if (this.meteor.t > 2) this.meteor = null;
      go(2);
    }
    if (this.held) {
      const h = this.held;
      const f = 1 - Math.exp(-dt * 7);
      h.lagX += (h.dx - h.lagX) * f;
      h.lagY += (h.dy - h.lagY) * f;
      if (Math.hypot(h.dx - h.lagX, h.dy - h.lagY) > 0.3) go(1, 2);
    }
    // Threads: neighbours are pulled a little, and come back when the star is let go.
    let calm = true;
    for (const [i, s] of this.springs) {
      const pull = this.held ? 0.3 / (1 + m.stars[i]!.degree * 0.12) : 0;
      const tx = this.held ? this.held.dx * pull : 0;
      const ty = this.held ? this.held.dy * pull : 0;
      s.vx += ((tx - s.x) * 130 - s.vx * 13) * dt;
      s.vy += ((ty - s.y) * 130 - s.vy * 13) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (Math.abs(tx - s.x) + Math.abs(ty - s.y) + (Math.abs(s.vx) + Math.abs(s.vy)) * 0.05 > 0.15) calm = false;
    }
    if (this.springs.size) {
      if (!calm) go(1, 2);
      else if (!this.held) this.springs.clear();
    }

    const f = still ? 1 : 1 - Math.exp(-dt * 9);
    for (let i = 0; i < this.vis.length; i++) {
      const d = this.want[i]! - this.vis[i]!;
      if (Math.abs(d) < 0.01) this.vis[i] = this.want[i]!;
      else (this.vis[i]! += d * f), go(1, 2);
    }

    const e = this.around ? easeInOut(this.inside) : 0;
    for (let i = 0; i < this.x.length; i++) {
      let x = this.hx[i]!;
      let y = this.hy[i]!;
      if (e > 0 && this.around!.at.has(i)) {
        const [lx, ly] = this.localPlace(i);
        x = mix(x, lx, e);
        y = mix(y, ly, e);
      }
      const s = this.springs.get(i);
      this.x[i] = x + (s?.x ?? 0);
      this.y[i] = y + (s?.y ?? 0);
    }
    return more || (this.held !== null && !calm);
  }

  /* ── Drawing ── */

  /** Radius on the screen: the sky opens faster than the stars grow. */
  private size(i: number): number {
    if (this.cam.k !== this.sized) (this.sized = this.cam.k), (this.grow = clamp((this.cam.k / 0.4) ** 0.44, 0.82, 2.5));
    return this.r[i]! * this.grow;
  }
  /** The sign of a star at its size of now; looked for again only when it changes. */
  private mark(i: number, r: number): Stamp {
    const q = Math.round(r * 2);
    if (this.cutAt[i] === q) return this.cuts[i]!;
    this.cutAt[i] = q;
    return (this.cuts[i] = stamp(this.sign[i]!, this.m!.stars[i]!.kind, r, this.dpr));
  }
  /** 0 before its birth or the passage of the hand, 1 when it shines; goes past 1 as it lights up. */
  private grown(i: number): number {
    if (this.opening < 1) {
      const a = Math.atan2(this.y[i]!, this.x[i]!);
      const f = (((a - this.dawn) % TAU) + TAU) % TAU;
      return easeBack((this.opening - (f / TAU) * 0.93) / 0.07);
    }
    if (this.cursor !== null && i < this.m!.n) {
      const f = (this.cursor - this.born[i]!) / Math.max(3, this.m!.n * 0.014);
      return f <= 0 ? 0 : easeBack(f);
    }
    return 1;
  }
  private readonly dawn = angleOf(new Date());

  private plate() {
    const g = this.g[0]!;
    const p = this.picked >= 0 ? this.m?.stars[this.picked] : undefined;
    const e = this.around ? easeInOut(this.inside) : 0;
    drawPlate(g, this.cam, this.w, this.h, this.mid, {
      regions: this.regions,
      months: this.months,
      open: this.opening,
      alpha: 1 - e,
      band: Boolean(this.m && this.m.stars.length > this.m.n),
      dates: p?.kind === "note" ? [{ at: new Date(p.born * 1000), color: IVORY }, { at: new Date(p.modified * 1000), color: colorOf.revise }] : [],
    }, this.dpr);
    if (e > 0) this.circles(g, e);
  }
  /** The small plate of a star looked at alone: one graduated circle for each step. */
  private circles(g: CanvasRenderingContext2D, e: number) {
    const a = this.around!;
    const k = this.cam.k;
    const cx = (this.hx[a.centre]! - this.cam.x) * k + this.mid.x;
    const cy = (this.hy[a.centre]! - this.cam.y) * k + this.mid.y;
    g.setTransform(this.dpr, 0, 0, this.dpr, this.dpr * cx, this.dpr * cy);
    g.strokeStyle = IVORY;
    a.rings.slice(1).forEach((ring, d) => {
      const r = ring * k * (0.7 + 0.3 * e);
      g.globalAlpha = e * (0.62 - d * 0.12);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.stroke();
      g.globalAlpha *= 0.75;
      g.beginPath();
      const n = d === 0 ? 72 : 120;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        const l = i % (n / 12) === 0 ? 11 : i % 2 ? 4 : 6.5;
        g.moveTo(Math.cos(t) * (r - l), Math.sin(t) * (r - l));
        g.lineTo(Math.cos(t) * r, Math.sin(t) * r);
      }
      g.stroke();
    });
    g.globalAlpha = e * 0.1;
    g.beginPath();
    const far = (a.rings[a.rings.length - 1] ?? 0) * k;
    for (let i = 0; i < 12; i++) (g.moveTo(Math.cos((i * TAU) / 12) * 34, Math.sin((i * TAU) / 12) * 34), g.lineTo(Math.cos((i * TAU) / 12) * far, Math.sin((i * TAU) / 12) * far));
    g.stroke();
    g.globalAlpha = 1;
  }

  private project() {
    const { x: cx, y: cy, k } = this.cam;
    for (let i = 0; i < this.x.length; i++) {
      this.sx[i] = (this.x[i]! - cx) * k + this.mid.x;
      this.sy[i] = (this.y[i]! - cy) * k + this.mid.y;
    }
  }

  private stars() {
    const m = this.m;
    const g = this.g[1]!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    if (!m) return;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.project();
    const { sx, sy, vis, w, h } = this;
    const deep = clamp(Math.log2(this.cam.k / 0.4) / 2.6);
    const inLocal = this.around ? this.inside : 0;
    const moving = this.opening < 1 || this.cursor !== null;
    const grow = moving ? Float32Array.from(sx, (_, i) => this.grown(i)) : null;
    const seen = (i: number) => vis[i]! > 0.5 && (!grow || grow[i]! > 0.6);

    // Links, in three weights: inside a figure, from one to another, and the threads of the layers.
    g.strokeStyle = IVORY;
    g.lineCap = "round";
    const out = (a: number, b: number) => (sx[a]! < 0 && sx[b]! < 0) || (sy[a]! < 0 && sy[b]! < 0) || (sx[a]! > w && sx[b]! > w) || (sy[a]! > h && sy[b]! > h);
    const dragged = this.held?.i ?? -1;
    // Thousands of threads together must stay a haze behind the stars.
    const haze = mix(Math.min(1, (1500 / (this.cross.length + 1)) ** 0.75), 1, Math.max(deep, inLocal));
    for (const kind of [1, 2, 0]) {
      const alpha = mix(kind === 1 ? mix(0.035, 0.09, deep) : kind === 2 ? mix(0.05, 0.1, deep) : mix(0.075, 0.3, deep), 0.24, inLocal) * haze;
      // Too faint to be seen: not drawn.
      if (alpha < 0.012) continue;
      g.globalAlpha = alpha;
      g.lineWidth = 0.8 + deep * 0.3;
      let n = 0;
      g.beginPath();
      for (let l = 0; l < this.cross.length; l++) {
        if (this.cross[l] !== kind) continue;
        const a = m.links[l * 2]!;
        const b = m.links[l * 2 + 1]!;
        if (a === dragged || b === dragged || !seen(a) || !seen(b) || out(a, b)) continue;
        g.moveTo(sx[a]!, sy[a]!);
        const q = this.bent[l]!;
        if (q && !inLocal) g.quadraticCurveTo((sx[a]! + sx[b]!) / 2 - (sy[b]! - sy[a]!) * q, (sy[a]! + sy[b]!) / 2 + (sx[b]! - sx[a]!) * q, sx[b]!, sy[b]!);
        else g.lineTo(sx[b]!, sy[b]!);
        // One path of thousands of strokes costs far more than many short ones.
        if (++n % 200 === 0) (g.stroke(), g.beginPath());
      }
      g.stroke();
    }
    if (m.stars.length > m.n) {
      g.beginPath();
      for (let i = m.n; i < m.stars.length; i++) for (const o of m.near[i]!) if (seen(i) && seen(o) && !out(i, o)) (g.moveTo(sx[i]!, sy[i]!), g.lineTo(sx[o]!, sy[o]!));
      g.globalAlpha = 0.16;
      g.setLineDash([1.5, 5]);
      g.stroke();
      g.setLineDash([]);
    }

    // The figure of each constellation: solid for what is mastered, still dotted for the rest.
    if (inLocal < 1)
      this.figures.forEach((lines, r) => {
        const region = m.regions[r]!;
        const shown = lines.filter(([a, b]) => seen(a) && seen(b));
        const done = Math.round(region.mastered * lines.length);
        const tracing = this.traced.get(r);
        const draw = (list: [number, number][], part = 1) => {
          g.beginPath();
          list.forEach(([a, b], n) => {
            const f = clamp(part * list.length - n);
            const dx = sx[b]! - sx[a]!;
            const dy = sy[b]! - sy[a]!;
            const d = Math.hypot(dx, dy);
            const ra = this.size(a) + 5;
            const rb = this.size(b) + 5;
            if (f <= 0 || d < ra + rb + 4) return;
            g.moveTo(sx[a]! + (dx / d) * ra, sy[a]! + (dy / d) * ra);
            g.lineTo(mix(sx[a]! + (dx / d) * ra, sx[b]! - (dx / d) * rb, f), mix(sy[a]! + (dy / d) * ra, sy[b]! - (dy / d) * rb, f));
          });
          g.stroke();
        };
        g.lineWidth = 1.25;
        g.strokeStyle = region.whole ? SAGE : this.regions[r]!.hue;
        g.globalAlpha = (region.whole ? 0.95 : 0.9) * (1 - inLocal);
        draw(shown.slice(0, done), tracing ?? 1);
        g.strokeStyle = this.regions[r]!.hue;
        g.globalAlpha = 0.72 * (1 - inLocal);
        g.setLineDash([5, 4]);
        draw(shown.slice(done));
        g.setLineDash([]);
      });

    const boxes: number[][] = [...this.taken];
    if (inLocal < 1) this.names(g, boxes, (1 - inLocal) * (this.opening < 1 ? clamp((this.opening - 0.75) * 4) : 1));

    // Stars, the small ones first.
    const living = this.flickering();
    for (const i of this.order) {
      const v = vis[i]!;
      const f = grow ? grow[i]! : 1;
      if (v < 0.02 || f <= 0 || (living && this.sign[i] === "orphan")) continue;
      const x = sx[i]!;
      const y = sy[i]!;
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      const r = this.size(i);
      const light = this.fresh[i]!;
      if (light > 0.983 && v > 0.5 && !m.stars[i]!.item) {
        const q = r * 4.6 * f;
        g.globalAlpha = v * 0.8;
        lay(g, mist(this.dpr), x, y, q);
      }
      const s = this.mark(i, r);
      g.globalAlpha = v * mix(light, 1, inLocal * 0.6) * (this.sign[i] === "orphan" ? 0.8 : 1);
      lay(g, s, x, y, s.half * f);
    }

    // Names: as many as the zoom gives room for.
    const most = Math.round(mix(0, this.w < 600 ? 34 : 90, clamp((deep - 0.1) * 1.9)) * (this.picked >= 0 || this.path ? 0.3 : 1) + inLocal * 60);
    const placed = moving ? new Map<number, number[]>() : this.place(g, this.rank, most, boxes, (i) => vis[i]! > 0.5 && (deep > 0.34 || inLocal > 0 || m.stars[i]!.hub || m.stars[i]!.degree > 7));
    this.spots = placed;
    const rate = this.life === 0 ? 1 : 0.22;
    let fading = false;
    for (const i of this.rank) {
      const to = placed.get(i);
      const a = this.lab[i]!;
      const next = to ? Math.min(1, a + rate) : 0;
      if (next !== a) (this.lab[i] = next), (fading ||= next < 1);
      if (to && next > 0) this.name(g, i, to[0]!, to[1]!, next * mix(0.62 + 0.38 * this.fresh[i]!, 1, inLocal));
    }
    g.globalAlpha = 1;
    if (fading) queueMicrotask(() => this.wake(1));
  }
  private name(g: CanvasRenderingContext2D, i: number, x: number, y: number, a: number) {
    this.type(g, i);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    g.globalAlpha = a;
    g.strokeStyle = INK;
    g.lineWidth = 3.5;
    g.strokeText(this.words[i]!, x, y);
    g.fillStyle = IVORY;
    g.fillText(this.words[i]!, x, y);
  }

  /** Room for the names: right of the star, left, under, over; nothing over another one. */
  private place(g: CanvasRenderingContext2D, list: Iterable<number>, most: number, boxes: number[][], ok: (i: number) => boolean) {
    const out = new Map<number, number[]>();
    const { sx, sy } = this;
    const s = this.inset;
    let tries = 0;
    for (const i of list) {
      if (out.size >= most || tries > most * 6) break;
      const x = sx[i]!;
      const y = sy[i]!;
      if (x < s.left || y < s.top || x > this.w - s.right || y > this.h - s.bottom || !ok(i)) continue;
      tries++;
      const r = this.size(i) + 6;
      const wide = this.wide[i]!;
      for (const [lx, ly] of [[x + r, y], [x - r - wide, y], [x - wide / 2, y + r + 6], [x - wide / 2, y - r - 6]] as const) {
        const b = [lx - 4, ly - 8, lx + wide + 4, ly + 8];
        if (b[0]! < 4 || b[2]! > this.w - 4) continue;
        if (boxes.some((o) => b[0]! < o[2]! && b[2]! > o[0]! && b[1]! < o[3]! && b[3]! > o[1]!)) continue;
        boxes.push(b);
        out.set(i, [lx, ly]);
        break;
      }
    }
    g.globalAlpha = 1;
    return out;
  }

  /** Names of the constellations, along the circles of the plate. */
  private names(g: CanvasRenderingContext2D, boxes: number[][], alpha: number) {
    const { k } = this.cam;
    const cx = this.mid.x - this.cam.x * k;
    const cy = this.mid.y - this.cam.y * k;
    this.regions.forEach((r, n) => {
      if (!this.m!.regions[n]!.members.some((i) => this.want[i]! > 0.5 && (this.cursor === null || this.born[i]! < this.cursor))) return;
      const size = clamp(r.r * k * 0.13, 9.5, 24);
      const big = r.r * k;
      const a = alpha * 0.92 * clamp((980 - big) / 420) * clamp((big - 26) / 14);
      if (a < 0.02) return;
      font(g, 420, size, "expanded");
      // The engraver leaves the metal bare around a name.
      g.strokeStyle = "#0a0a22";
      g.lineWidth = size * 0.4;
      g.lineJoin = "round";
      g.fillStyle = this.m!.regions[n]!.whole ? colorOf.mastered : this.regions[n]!.hue;
      g.globalAlpha = a;
      const gap = size * 0.2;
      const d = Math.hypot(r.x, r.y);
      const wide = g.measureText(r.name).width + gap * r.name.length;
      if (d < r.r * 0.9 || d * k < wide * 0.75) {
        const x = cx + r.x * k;
        const y = cy + (r.y - r.r) * k - size * 0.3;
        (g as { letterSpacing?: string }).letterSpacing = `${gap}px`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.strokeText(r.name, x + gap / 2, y);
        g.fillText(r.name, x + gap / 2, y);
        boxes.push([x - wide / 2, y - size * 0.7, x + wide / 2, y + size * 0.7]);
        return;
      }
      const angle = Math.atan2(r.y, r.x);
      // On the outer side, unless that is out of the plate.
      const rr = d + r.r + size / k > PLATE * 0.985 ? d - r.r * 0.98 : d + r.r * 0.98;
      const x = cx + Math.cos(angle) * rr * k;
      const y = cy + Math.sin(angle) * rr * k;
      if (x < -wide || y < -wide || x > this.w + wide || y > this.h + wide) return;
      onArc(g, r.name, cx, cy, rr * k, angle, gap, true);
      const parts = Math.max(2, Math.ceil(wide / 26));
      for (let i = 0; i <= parts; i++) {
        const t = angle + ((i / parts - 0.5) * wide) / (rr * k);
        const bx = cx + Math.cos(t) * rr * k;
        const by = cy + Math.sin(t) * rr * k;
        boxes.push([bx - size * 0.7, by - size * 0.7, bx + size * 0.7, by + size * 0.7]);
      }
    });
  }

  private flickering() {
    return this.flicker !== 0 && this.opening === 1;
  }

  private living(now: number) {
    const g = this.g[2]!;
    const m = this.m;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    if (!m || this.opening < 1) return;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const { sx, sy } = this;
    const lit = this.hover >= 0 ? this.hover : this.picked;
    const dim = this.path ? 0.3 : lit >= 0 && !this.around ? 0.45 : 1;
    const put = (i: number, alpha = 1, grow = 1) => {
      g.globalAlpha = alpha;
      lay(g, stamp(this.sign[i]!, m.stars[i]!.kind, this.size(i) * grow, this.dpr), sx[i]!, sy[i]!);
    };

    if (this.flickering()) this.orphans(g, now, dim);

    // Births: a ring that opens around each new star.
    if (this.cursor !== null) {
      const span = Math.max(5, m.n * 0.035);
      g.strokeStyle = IVORY;
      for (let k = Math.max(0, Math.floor(this.cursor - span)); k < Math.min(m.n, this.cursor); k++) {
        const i = m.births[k]!;
        const f = (this.cursor - k) / span;
        if (this.vis[i]! < 0.5) continue;
        g.globalAlpha = (1 - f) * 0.85;
        g.lineWidth = 1.4 * (1 - f) + 0.3;
        g.beginPath();
        g.arc(sx[i]!, sy[i]!, this.size(i) + 26 * easeOut(f), 0, 7);
        g.stroke();
        const q = 44 * (1 - f);
        g.drawImage(halo(), sx[i]! - q, sy[i]! - q, q * 2, q * 2);
      }
    }

    if (this.path) this.light(g, put);
    else if (lit >= 0 && (this.cursor === null || lit >= m.n || this.born[lit]! < this.cursor)) this.lit(g, lit, put);

    if (this.meteor) this.fall(g);
    g.globalAlpha = 1;
  }

  /** What is under the pointer, or picked: its threads, its neighbours and their names. */
  private lit(g: CanvasRenderingContext2D, i: number, put: (i: number, a?: number, grow?: number) => void) {
    const m = this.m!;
    const { sx, sy } = this;
    const near = m.near[i]!.filter((o) => this.vis[o]! > 0.5 && (this.cursor === null || o >= m.n || this.born[o]! < this.cursor));
    const color = colorOf[this.sign[i]!];
    const h = this.held?.i === i ? this.held : null;
    g.strokeStyle = color;
    g.lineWidth = 1.2;
    g.lineCap = "round";
    g.beginPath();
    for (const o of near) {
      g.moveTo(sx[i]!, sy[i]!);
      // A thread keeps a little behind the hand that pulls it.
      if (h) {
        const late = 0.55;
        g.quadraticCurveTo((sx[i]! + sx[o]!) / 2 - (h.dx - h.lagX) * this.cam.k * late, (sy[i]! + sy[o]!) / 2 - (h.dy - h.lagY) * this.cam.k * late + 5, sx[o]!, sy[o]!);
      } else g.lineTo(sx[o]!, sy[o]!);
    }
    g.globalAlpha = near.length > 60 ? 0.35 : 0.62;
    g.stroke();
    const q = this.size(i) * 7 + 14;
    g.globalAlpha = 0.9;
    g.drawImage(halo(), sx[i]! - q, sy[i]! - q, q * 2, q * 2);
    for (const o of near) put(o, 1);
    put(i, 1, 1.2);
    if (i === this.picked) {
      // The mark of a chart: a circle cut in four.
      const r = this.size(i) * 1.6 + 9;
      g.globalAlpha = 1;
      g.strokeStyle = IVORY;
      g.lineWidth = 1.3;
      for (let k = 0; k < 4; k++) (g.beginPath(), g.arc(sx[i]!, sy[i]!, r, k * (TAU / 4) + 0.28, (k + 1) * (TAU / 4) - 0.28), g.stroke());
    }
    if (this.around && this.hover < 0) return;
    const by = [...near].sort((a, b) => m.stars[b]!.degree - m.stars[a]!.degree);
    const boxes = [...this.taken, [sx[i]! - 5, sy[i]! - 5, sx[i]! + 5, sy[i]! + 5], ...near.map((o) => [sx[o]! - 4, sy[o]! - 4, sx[o]! + 4, sy[o]! + 4])];
    this.call(g, [i, ...by], this.w < 600 ? 14 : 30, boxes);
  }

  /** Names on the canvas of what lives. Those the sky already names keep their name where it is. */
  private call(g: CanvasRenderingContext2D, list: number[], most: number, boxes: number[][]) {
    const names = new Map<number, number[]>();
    for (const o of list) {
      const s = this.spots.get(o);
      if (s) names.set(o, s), boxes.push([s[0]! - 4, s[1]! - 8, s[0]! + this.wide[o]! + 4, s[1]! + 8]);
    }
    for (const [o, s] of this.place(g, list, most, boxes, (o) => !names.has(o))) names.set(o, s);
    for (const [o, s] of names) this.name(g, o, s[0]!, s[1]!, 1);
  }

  /** From one note to another: a line of light that walks from star to star. */
  private light(g: CanvasRenderingContext2D, put: (i: number, a?: number, grow?: number) => void) {
    const path = this.path!;
    const { sx, sy } = this;
    const reach = easeInOut(this.walked) * (path.length - 1);
    const trace = () => {
      g.beginPath();
      g.moveTo(sx[path[0]!]!, sy[path[0]!]!);
      for (let k = 1; k < path.length; k++) {
        const f = clamp(reach - k + 1);
        if (f <= 0) break;
        const a = path[k - 1]!;
        const b = path[k]!;
        g.lineTo(mix(sx[a]!, sx[b]!, f), mix(sy[a]!, sy[b]!, f));
      }
      g.stroke();
    };
    g.lineCap = g.lineJoin = "round";
    g.strokeStyle = "#F7B27C";
    for (const [lw, a] of [[13, 0.06], [7, 0.12], [3, 0.4]] as const) ((g.lineWidth = lw), (g.globalAlpha = a), trace());
    g.strokeStyle = "#FFF9EE";
    g.lineWidth = 1.5;
    g.globalAlpha = 1;
    trace();
    const on = path.filter((_, k) => k <= reach + 0.02);
    for (const i of on) {
      const q = this.size(i) * 5 + 14;
      g.globalAlpha = 0.9;
      g.drawImage(halo(), sx[i]! - q, sy[i]! - q, q * 2, q * 2);
      put(i, 1, 1.25);
    }
    if (this.walked < 1) {
      const k = Math.min(path.length - 2, Math.floor(reach));
      const f = reach - k;
      const x = mix(sx[path[k]!]!, sx[path[k + 1] ?? path[k]!]!, f);
      const y = mix(sy[path[k]!]!, sy[path[k + 1] ?? path[k]!]!, f);
      g.drawImage(halo(), x - 30, y - 30, 60, 60);
    }
    this.call(g, on, 40, [...this.taken, ...on.map((o) => [sx[o]! - 7, sy[o]! - 7, sx[o]! + 7, sy[o]! + 7])]);
  }

  /** A note was changed today: a shooting star falls on it. */
  private fall(g: CanvasRenderingContext2D) {
    const { t, to, dx, dy } = this.meteor!;
    const x = this.sx[to]!;
    const y = this.sy[to]!;
    const far = Math.max(260, Math.min(this.w, this.h) * 0.62);
    const f = easeOut(t / 0.95) ** 0.9;
    const head = far * (1 - f);
    const tail = Math.min(far, head + 170 * Math.sin(Math.PI * clamp(t / 1.05)));
    if (t < 1.05) {
      const s = g.createLinearGradient(x + dx * head, y + dy * head, x + dx * tail, y + dy * tail);
      s.addColorStop(0, "rgba(255,249,238,.95)");
      s.addColorStop(1, "rgba(242,237,227,0)");
      const [nx, ny] = [-dy * 1.3, dx * 1.3];
      g.fillStyle = s;
      g.globalAlpha = 1;
      g.beginPath();
      g.moveTo(x + dx * head + nx, y + dy * head + ny);
      g.lineTo(x + dx * tail, y + dy * tail);
      g.lineTo(x + dx * head - nx, y + dy * head - ny);
      g.closePath();
      g.fill();
    }
    if (t > 0.8) {
      const u = (t - 0.8) / 1.2;
      g.globalAlpha = 1 - u;
      g.strokeStyle = IVORY;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y, this.size(to) + 34 * easeOut(u), 0, 7);
      g.stroke();
      const q = 60 * (1 - u);
      g.drawImage(halo(), x - q, y - q, q * 2, q * 2);
    }
  }

  /** The view as a picture, with its name in the corner. */
  async picture(title: string, line: string): Promise<Blob | null> {
    const c = document.createElement("canvas");
    c.width = this.cv[0]!.width;
    c.height = this.cv[0]!.height;
    const g = c.getContext("2d")!;
    g.fillStyle = INK;
    g.fillRect(0, 0, c.width, c.height);
    for (const l of this.cv) {
      g.globalAlpha = Number(l.style.opacity || 1);
      g.drawImage(l, 0, 0);
    }
    g.globalAlpha = 1;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.fillStyle = IVORY;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    font(g, 850, 26, "expanded", -0.5);
    g.fillText(title, 28, this.h - 50);
    font(g, 380, 14, "expanded");
    g.globalAlpha = 0.8;
    g.fillText(line, 28, this.h - 28);
    return new Promise((done) => c.toBlob(done, "image/png"));
  }
}
