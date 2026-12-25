import { burn, dry, easel, type Easel, type G, type Plate } from "./pen";
import type { Box } from "./world";

/** A still drawing kept as a picture: made again only when its key or the size on screen changes. */
export interface Sheet {
  id: string;
  box: Box;
  key: string;
  paint(g: G): void;
}
interface Kept {
  plate: Plate;
  area: number;
  key: string;
  used: number;
}
const SCALES = [0.4, 0.6, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
/** Pixels kept at most, all sheets together: about 180 MB. */
const ROOM = 44e6;

export class Sheets {
  private kept = new Map<string, Kept>();
  private clock = 0;
  /** Sheets still to be made as they should be. */
  late = 0;
  private spent = 0;
  constructor(private most: number) {}

  /** A new frame: at most `ms` are spent engraving during it. */
  begin(ms: number) {
    this.clock++;
    this.late = 0;
    this.spent = ms;
  }

  /**
   * Draws a sheet; the context is in the units of the world, `scale` is pixels per unit where the camera
   * is going: nothing is engraved for a size that only passes. Each size is kept, so that the plan and
   * the rooms do not chase each other; another size stands in until the right one is ready.
   */
  draw(g: G, s: Sheet, scale: number) {
    const want = Math.min(this.most, SCALES.find((v) => v >= scale * 0.92) ?? 3);
    const id = `${s.id}@${want}`;
    let k = this.kept.get(id);
    if (!k || k.key !== s.key) {
      if (this.spent > 0) {
        const t = performance.now();
        k = this.make(s, want, id, k);
        this.spent -= performance.now() - t;
      } else {
        this.late++;
        if (!k) for (const v of SCALES) k = this.kept.get(`${s.id}@${v}`) ?? k;
      }
    }
    if (!k) return;
    k.used = this.clock;
    const { x0, x1, y0, y1 } = s.box;
    g.drawImage(k.plate, x0, y0, x1 - x0, y1 - y0);
  }
  private make(s: Sheet, scale: number, id: string, old?: Kept): Kept {
    const w = Math.ceil((s.box.x1 - s.box.x0) * scale);
    const h = Math.ceil((s.box.y1 - s.box.y0) * scale);
    const { c, g } = easel(w, h, true);
    g.setTransform(w / (s.box.x1 - s.box.x0), 0, 0, h / (s.box.y1 - s.box.y0), 0, 0);
    g.translate(-s.box.x0, -s.box.y0);
    s.paint(g);
    // Engraved by the processor, then handed over once to the graphics card, where it is shown from.
    const up = easel(w, h);
    up.g.drawImage(c, 0, 0);
    burn(old?.plate);
    const k: Kept = { plate: dry(up.c), area: w * h, key: s.key, used: this.clock };
    this.kept.set(id, k);
    this.trim();
    return k;
  }
  private trim() {
    let all = 0;
    for (const k of this.kept.values()) all += k.area;
    if (all < ROOM) return;
    for (const [id, k] of [...this.kept].sort((a, b) => a[1].used - b[1].used)) {
      if (k.used >= this.clock - 1 || all < ROOM * 0.8) break;
      all -= k.area;
      burn(k.plate);
      this.kept.delete(id);
    }
  }
  get pixels() {
    let all = 0;
    for (const k of this.kept.values()) all += k.area;
    return all;
  }
  drop() {
    for (const k of this.kept.values()) burn(k.plate);
    this.kept.clear();
  }
}

interface Held {
  canvas: Easel;
  plate: Plate | undefined;
  g: G;
  box: Box;
  scale: number;
  key: string;
  /** When it is to be drawn again, and how many times a second. */
  due: number;
  hz: number;
  used: number;
  /** Where somebody who moves about was drawn. */
  at?: Box;
}
/**
 * Small movements are held drawings, like in a film made by hand: a dozen pictures a second, each kept
 * on its own canvas and shown in every frame. Hatching is hundreds of short strokes, which the processor
 * draws three times faster than a graphics card: `pen` canvases stay on its side, lights do not. They take turns, so that no frame pays for all of them.
 * What moves across the screen (the camera, the player, the place of each person) stays at full speed.
 */
export class Living {
  private kept = new Map<string, Held>();
  private turn = new Set<string>();
  private t = 0;
  private all = false;
  constructor(private most: number) {}

  /** A new frame at `t` seconds, `dt` after the last one. `all`: everything is drawn again. */
  begin(t: number, dt: number, all: boolean) {
    const live: [string, Held][] = [];
    let rate = 0;
    for (const e of this.kept) {
      if (e[1].used >= this.t) (live.push(e), (rate += e[1].hz));
      else if (t - e[1].used > 5) (burn(e[1].plate), this.kept.delete(e[0]));
    }
    this.t = t;
    this.all = all;
    this.turn.clear();
    if (all) return;
    live.sort((a, b) => a[1].due - b[1].due);
    // A slow machine gets fewer pictures of the small things, never a slower walk.
    for (const [id, k] of live.slice(0, Math.min(3, Math.ceil(rate * dt)))) if (k.due <= t) this.turn.add(id);
  }

  /** Draws `paint` (in the units of the world) as it was a moment ago. `follow`: at the place its owner has now. `pen`: strokes, not light. */
  draw(g: G, id: string, box: Box, scale: number, settled: boolean, hz: number, key: string, paint: (g: G) => void, o: { follow?: boolean; pen?: boolean } = {}) {
    const want = Math.min(this.most, SCALES.find((v) => v >= scale * 0.92) ?? 3);
    let k = this.kept.get(id);
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    if (!k || this.all || this.turn.has(id) || k.key !== key || (settled && k.scale !== want)) {
      if (!k) {
        const { c, g: q } = easel(w * want, h * want, o.pen);
        k = { canvas: c, plate: undefined, g: q, box, scale: 0, key, due: 0, hz, used: 0 };
        this.kept.set(id, k);
      }
      const cw = Math.ceil(w * want);
      const ch = Math.ceil(h * want);
      if (k.canvas.width !== cw || k.canvas.height !== ch) ((k.canvas.width = cw), (k.canvas.height = ch));
      const q = k.g;
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.globalCompositeOperation = "source-over";
      q.globalAlpha = 1;
      q.clearRect(0, 0, cw, ch);
      q.setTransform(cw / w, 0, 0, ch / h, 0, 0);
      q.translate(-box.x0, -box.y0);
      q.save();
      paint(q);
      q.restore();
      if (k.plate !== k.canvas) burn(k.plate);
      Object.assign(k, { plate: dry(k.canvas), box, scale: want, key, hz, due: this.t + 1 / hz });
    }
    k.used = this.t;
    const at = o.follow ? box : k.box;
    k.at = o.follow ? box : undefined;
    g.drawImage(k.plate!, at.x0, at.y0, w, h);
  }
  private aside?: { c: Easel; g: G };
  /**
   * Lights are laid over the picture once everybody is in it: one that stands behind them has to leave
   * their shape dark. Draws `paint` in `box` that way when somebody of this frame passes there.
   */
  behind(g: G, box: Box, scale: number, paint: (g: G) => void) {
    const near = [...this.kept.values()].filter(({ used, at }) => used === this.t && at && at.x0 < box.x1 && at.x1 > box.x0 && at.y0 < box.y1 && at.y1 > box.y0);
    if (!near.length) return paint(g);
    const [w, h] = [box.x1 - box.x0, box.y1 - box.y0];
    this.aside ??= easel(1, 1);
    const { c, g: q } = this.aside;
    c.width = Math.ceil(w * scale);
    c.height = Math.ceil(h * scale);
    q.setTransform(c.width / w, 0, 0, c.height / h, 0, 0);
    q.translate(-box.x0, -box.y0);
    paint(q);
    q.globalCompositeOperation = "destination-out";
    for (const { plate, at } of near) if (plate) q.drawImage(plate, at!.x0, at!.y0, at!.x1 - at!.x0, at!.y1 - at!.y0);
    g.drawImage(c, box.x0, box.y0, w, h);
  }
  drop() {
    for (const k of this.kept.values()) burn(k.plate);
    this.kept.clear();
  }
}
