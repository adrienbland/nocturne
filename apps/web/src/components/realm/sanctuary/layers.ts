import type { G } from "./pen";
import type { Box } from "./world";

/** A still drawing kept as a picture: made again only when its key or the size on screen changes. */
export interface Sheet {
  id: string;
  box: Box;
  key: string;
  paint(g: G): void;
}
interface Kept {
  canvas: HTMLCanvasElement;
  key: string;
  scale: number;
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

  /** Draws a sheet; the context is in the units of the world, `scale` is pixels per unit. */
  draw(g: G, s: Sheet, scale: number, settled: boolean) {
    const want = Math.min(this.most, SCALES.find((v) => v >= scale * 0.92) ?? 3);
    let k = this.kept.get(s.id);
    if (!k || k.key !== s.key || (settled && k.scale !== want)) {
      if (this.spent > 0) {
        const t = performance.now();
        k = this.make(s, want, k);
        this.spent -= performance.now() - t;
      } else this.late++;
    }
    if (!k) return;
    k.used = this.clock;
    const { x0, x1, y0, y1 } = s.box;
    g.drawImage(k.canvas, x0, y0, x1 - x0, y1 - y0);
  }
  private make(s: Sheet, scale: number, old?: Kept): Kept {
    const w = Math.ceil((s.box.x1 - s.box.x0) * scale);
    const h = Math.ceil((s.box.y1 - s.box.y0) * scale);
    const canvas = old?.canvas ?? document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d")!;
    g.setTransform(w / (s.box.x1 - s.box.x0), 0, 0, h / (s.box.y1 - s.box.y0), 0, 0);
    g.translate(-s.box.x0, -s.box.y0);
    s.paint(g);
    const k: Kept = { canvas, key: s.key, scale, used: this.clock };
    this.kept.set(s.id, k);
    this.trim();
    return k;
  }
  private trim() {
    let all = 0;
    for (const k of this.kept.values()) all += k.canvas.width * k.canvas.height;
    if (all < ROOM) return;
    for (const [id, k] of [...this.kept].sort((a, b) => a[1].used - b[1].used)) {
      if (k.used >= this.clock - 1 || all < ROOM * 0.8) break;
      all -= k.canvas.width * k.canvas.height;
      k.canvas.width = k.canvas.height = 0;
      this.kept.delete(id);
    }
  }
  get pixels() {
    let all = 0;
    for (const k of this.kept.values()) all += k.canvas.width * k.canvas.height;
    return all;
  }
  drop() {
    for (const k of this.kept.values()) k.canvas.width = k.canvas.height = 0;
    this.kept.clear();
  }
}
