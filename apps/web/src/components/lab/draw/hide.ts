import type { Pose } from "../people/draw";
import { stampPerson } from "../people/stamp";
import { CELL, CRATE_R, HIDE_H, HIDE_W, HOUSE_H, HOUSE_W, LANTERN, type HideFrame } from "../sim/hide";
import { C, font, halo, Layer, lerp, lerpAngle, sharp, Stamps, View, type Drawer, type DrawOptions } from "./base";

const WALL = 20; // how high walls stand on the picture
const STRIP = CELL + WALL;

/** A house seen from above at night. The floor only shows where a lantern falls on it. */
export class HideDrawer implements Drawer {
  private view = new View();
  private cells = "";
  private door: [number, number] = [0, 0];
  private epoch = -1;
  private turn: number[] = [];
  private floor = new Layer();
  private stamps = new Stamps(80);
  private rows: { c: HTMLCanvasElement; s: number } | null = null;
  private rev = 0;
  scene(s: unknown) {
    const h = s as { cells: string; door: [number, number] };
    this.cells = h.cells;
    this.rows = null;
    this.rev++;
    this.door = h.door;
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: HideFrame, f: HideFrame, k: number, o: DrawOptions) {
    const a = fa.epoch === f.epoch && fa.crates.length === f.crates.length ? fa : f;
    if (f.epoch !== this.epoch) ((this.epoch = f.epoch), (this.turn = []));
    const n = f.x.length;
    const X = (i: number) => lerp(a.x[i]!, f.x[i]!, k);
    const Y = (i: number) => lerp(a.y[i]!, f.y[i]!, k);
    const v = this.view;
    v.fit(w, h, HIDE_W, HIDE_H + WALL);
    v.oy += WALL * v.s;
    v.follow(o.follow, w, h, X(f.sel), Y(f.sel) - 10, Math.max(1.9, 560 / w + 1), o.dt);
    const t = o.still ? 0 : o.now / 1000;
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    v.apply(g);
    const scale = sharp(v.s);
    this.floor.draw(g, `${this.rev}`, 0, 0, HIDE_W, HIDE_H, v.s, (g) => this.boards(g));
    // Lanterns.
    g.globalCompositeOperation = "lighter";
    if (f.waiting <= 0)
      for (let i = 0; i < 2; i++) {
        const x = X(i);
        const y = Y(i);
        const an = lerpAngle(a.a[i]!, f.a[i]!, k);
        const grad = g.createRadialGradient(x, y, 4, x, y, f.range);
        grad.addColorStop(0, "rgba(238,170,90,.55)");
        grad.addColorStop(0.5, "rgba(238,138,58,.26)");
        grad.addColorStop(1, "rgba(238,138,58,.02)");
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(x, y);
        for (let r = 0; r < f.beams; r++) {
          const q = an - LANTERN.fov / 2 + (r / (f.beams - 1)) * LANTERN.fov;
          const d = f.light[i * f.beams + r]! + 3;
          g.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d);
        }
        g.closePath();
        g.fill();
      }
    g.globalCompositeOperation = "source-over";

    // Row by row, so that walls hide what is behind them.
    const size = 46 * Math.min(1.6, Math.max(1, 0.62 / v.s));
    const row: (() => void)[][] = Array.from({ length: HOUSE_H }, () => []);
    const put = (y: number, paint: () => void) => row[Math.max(0, Math.min(HOUSE_H - 1, Math.floor(y / CELL)))]!.push(paint);
    for (let c = 0; c < f.crates.length; c += 2) {
      const x = lerp(a.crates[c]!, f.crates[c]!, k);
      const y = lerp(a.crates[c + 1]!, f.crates[c + 1]!, k);
      put(y, () => this.stamps.at(g, "crate", x - 20, y - 26, 40, 48, scale, (q) => (q.translate(20, 26), crate(q, 0, 0))));
    }
    const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => Y(p) - Y(q));
    for (const i of order) {
      const x = X(i);
      const y = Y(i);
      const seeker = i < 2;
      const out = f.found[i]! >= 0;
      const speed = f.v[i]!;
      const c = Math.cos(f.a[i]!);
      this.turn[i] = Math.abs(c) > 0.25 ? Math.sign(c) : (this.turn[i] ?? 1);
      const pose: Pose = out ? (f.found[i]! < 1 ? "slump" : "sit") : seeker && f.waiting > 0 ? "think" : speed > 85 ? "run" : speed > 14 ? "walk" : seeker ? "seek" : "idle";
      put(y, () => {
        if (i === f.sel && !o.mini) {
          g.strokeStyle = C.ember;
          g.lineWidth = 1.8;
          g.beginPath();
          g.ellipse(x, y + 7, 17, 7, 0, 0, 7);
          g.stroke();
        }
        stampPerson(g, x, y + 9, size, { pose, t: t + i * 0.53, dir: this.turn[i], cloak: seeker ? "crimson" : "ivory", hold: seeker && f.waiting <= 0 && !out ? "lantern" : null, seed: i, wise: 0.6, alpha: out ? 0.4 : 1, lit: i === f.sel && !o.mini }, scale);
        if (seeker && !out && f.waiting <= 0) halo(g, x + (this.turn[i] ?? 1) * 10, y - 12, 30, "238,150,70", 0.4);
        if (!out && f.lit[i]! > 0) {
          // The light is on it: the ring closes, then it is found.
          g.strokeStyle = C.ember;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(x, y - size - 4, 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f.lit[i]!);
          g.stroke();
        }
        if (out && f.found[i]! < 0.7 && !o.still) {
          g.strokeStyle = C.ember;
          g.globalAlpha = 1 - f.found[i]! / 0.7;
          g.lineWidth = 2.5;
          g.beginPath();
          g.arc(x, y - 12, 14 + f.found[i]! * 60, 0, 7);
          g.stroke();
          g.globalAlpha = 1;
        }
      });
    }
    const strips = this.walls(scale);
    for (let y = 0; y < HOUSE_H; y++) {
      for (const paint of row[y]!) paint();
      const top = y * STRIP * strips.s;
      g.drawImage(strips.c, 0, top, HIDE_W * strips.s, STRIP * strips.s, 0, y * CELL - WALL, HIDE_W, STRIP);
    }
    if (f.waiting > 0) {
      const left = Math.ceil(f.waiting);
      g.font = font(o.mini ? 78 : 58, 850);
      g.textAlign = "center";
      g.textBaseline = "middle";
      const p = left - f.waiting;
      g.globalAlpha = o.still ? 1 : 1 - p * 0.6;
      g.strokeStyle = C.ink950;
      g.lineWidth = 9;
      g.lineJoin = "round";
      g.fillStyle = C.crimsonLight;
      const x = this.door[0] + 8;
      const y = this.door[1] - 86;
      g.strokeText(String(left), x, y);
      g.fillText(String(left), x, y);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  private boards(g: CanvasRenderingContext2D) {
    // Floorboards.
    g.fillStyle = "#1A191B";
    g.fillRect(0, 0, HIDE_W, HIDE_H);
    g.strokeStyle = "#222124";
    g.lineWidth = 1.2;
    g.beginPath();
    for (let y = CELL / 2; y < HIDE_H; y += CELL / 2) (g.moveTo(0, y), g.lineTo(HIDE_W, y));
    for (let j = 0; j < HOUSE_H * 2; j++) for (let x = ((j * 97) % 160) + 20; x < HIDE_W; x += 160) (g.moveTo(x, (j * CELL) / 2), g.lineTo(x, ((j + 1) * CELL) / 2));
    g.stroke();
    // The mat where the seekers count.
    g.strokeStyle = C.crimson;
    g.globalAlpha = 0.55;
    g.lineWidth = 2;
    g.strokeRect(this.door[0] - 22, this.door[1] - 34, 44, 68);
    g.globalAlpha = 1;
    // The moon through the windows of the top wall.
    g.fillStyle = "rgba(143,168,232,.05)";
    for (let x = 3; x < HOUSE_W - 3; x += 6) {
      g.beginPath();
      g.moveTo(x * CELL, CELL);
      g.lineTo((x + 2) * CELL, CELL);
      g.lineTo((x + 3.4) * CELL, CELL * 5);
      g.lineTo((x + 1.4) * CELL, CELL * 5);
      g.fill();
    }
  }

  /** Every row of walls on its own strip, so that people can stand between two of them. */
  private walls(scale: number) {
    const s = Math.min(1.3 ** Math.ceil(Math.log(scale) / Math.log(1.3) - 0.05), Math.sqrt(9e6 / (HIDE_W * HOUSE_H * STRIP)));
    if (this.rows?.s === s) return this.rows;
    const c = document.createElement("canvas");
    c.width = Math.ceil(HIDE_W * s);
    c.height = Math.ceil(HOUSE_H * STRIP * s);
    const g = c.getContext("2d")!;
    g.scale(s, s);
    const wall = (x: number, y: number) => x < 0 || y < 0 || x >= HOUSE_W || y >= HOUSE_H || this.cells[y * HOUSE_W + x] === "1";
    for (let y = 0; y < HOUSE_H; y++) {
      const py = y * STRIP;
      for (let x = 0; x < HOUSE_W; x++) {
        if (!wall(x, y)) continue;
        const front = !wall(x, y + 1);
        // Runs of wall are drawn at once.
        let end = x + 1;
        while (end < HOUSE_W && wall(end, y) && !wall(end, y + 1) === front) end++;
        const ww = (end - x) * CELL;
        g.fillStyle = "#333238";
        g.fillRect(x * CELL, py, ww + 0.4, CELL + 0.4);
        if (front) {
          g.fillStyle = "#232227";
          g.fillRect(x * CELL, py + CELL, ww + 0.4, WALL);
          g.fillStyle = "rgba(242,237,227,.2)";
          g.fillRect(x * CELL, py + CELL - 1, ww + 0.4, 1.4);
        }
        x = end - 1;
      }
      g.fillStyle = "rgba(242,237,227,.13)";
      for (let x = 0; x < HOUSE_W; x++) if (wall(x, y) && !wall(x, y - 1) && y) g.fillRect(x * CELL, py, CELL + 0.4, 1.2);
    }
    return (this.rows = { c, s });
  }
}

function crate(g: CanvasRenderingContext2D, x: number, y: number) {
  const r = CRATE_R;
  g.fillStyle = "rgba(0,0,0,.4)";
  g.fillRect(x - r + 3, y - r * 0.4 + 4, r * 2, r * 1.4);
  g.fillStyle = "#6E4A2A";
  g.fillRect(x - r, y - r * 0.2, r * 2, r * 1.2);
  g.fillStyle = "#94683F";
  g.fillRect(x - r, y - r * 1.5, r * 2, r * 1.3);
  g.strokeStyle = "#3B2614";
  g.lineWidth = 1.6;
  g.strokeRect(x - r, y - r * 1.5, r * 2, r * 2.5);
  g.beginPath();
  g.moveTo(x - r, y - r * 0.2);
  g.lineTo(x + r, y - r * 0.2);
  g.moveTo(x - r * 0.33, y - r * 1.5);
  g.lineTo(x - r * 0.33, y - r * 0.2);
  g.moveTo(x + r * 0.33, y - r * 1.5);
  g.lineTo(x + r * 0.33, y - r * 0.2);
  g.stroke();
}
