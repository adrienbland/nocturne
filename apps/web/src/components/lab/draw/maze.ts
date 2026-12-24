import type { MazeFrame, MazeScene } from "../sim/maze";
import { MAZE_H, MAZE_W, T } from "../sim/maze";
import { stampPerson } from "../people/stamp";
import { at, C, halo, Layer, lerp, ramp, sharp, View, type Drawer, type DrawOptions } from "./base";

const GOOD = ramp(["#19191D", "#33201C", "#6B2F1C", "#B4541F", "#EE8A3A", "#F4C584"]);
const BAD = ramp(["#19191D", "#1B2836", "#2A4A68", "#4C7DAA"]);
const SEEN = ramp(["#19191D", "#22352D", "#2F5F4B", "#4FA884", "#A9E2C8"]);
const Q = 40;

/** The maze as a warm relief: the closer to the reward, the hotter the square; needles show what it would do. */
export class MazeDrawer implements Drawer {
  private view = new View();
  private w = MAZE_W;
  private trail: { x: number; y: number }[] = [];
  private epoch = -1;
  /** Squares and needles change with what is learned: painted again a few times per second, not at every picture. */
  private warm = new Layer();
  private warmAt = -1e9;
  private warmRev = 0;
  private layerName = "";
  private mass = new Layer();
  private turn = 1;
  private burst: { x: number; y: number; good: boolean; at: number } | null = null;
  scene(s: unknown) {
    this.w = (s as MazeScene).w;
  }
  world(x: number, y: number): [number, number] {
    const [a, b] = this.view.world(x, y);
    return [a / Q, b / Q];
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: MazeFrame, f: MazeFrame, k: number, o: DrawOptions) {
    const W = this.w;
    const H = MAZE_H;
    this.view.fit(w, h, W * Q, H * Q, o.mini ? 6 : 10);
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    this.view.apply(g);
    if (o.now - this.warmAt > 180 || o.layer !== this.layerName || o.still) ((this.warmAt = o.now), (this.layerName = o.layer), this.warmRev++);
    this.warm.draw(g, `${this.warmRev}`, 0, 0, W * Q, H * Q, this.view.s, (g) => this.squares(g, f, o));
    let key = 7;
    for (const c of f.cells) key = (Math.imul(key, 31) + (c === T.wall ? 1 : 0)) | 0;
    this.mass.draw(g, String(key), -4, -4, W * Q + 8, H * Q + 8, this.view.s, (g) => this.walls(g, f));
    // Best known path.
    if (f.path.length > 2 && o.layer !== "visits") {
      const p = new Path2D();
      f.path.forEach((c, i) => {
        const x = ((c % W) + 0.5) * Q;
        const y = (((c / W) | 0) + 0.5) * Q;
        if (i) p.lineTo(x, y);
        else p.moveTo(x, y);
      });
      g.lineJoin = "round";
      g.lineCap = "round";
      g.lineWidth = 6;
      g.strokeStyle = "rgba(14,14,16,.45)";
      g.stroke(p);
      g.lineWidth = 2.6;
      g.strokeStyle = C.ivory;
      g.setLineDash([1, 9]);
      g.lineDashOffset = o.still ? 0 : -(o.now / 45) % 10;
      g.stroke(p);
      g.setLineDash([]);
    }

    for (let i = 0; i < W * H; i++) {
      const cx = ((i % W) + 0.5) * Q;
      const cy = (((i / W) | 0) + 0.5) * Q;
      if (f.cells[i] === T.reward) {
        const beat = o.still ? 0 : Math.sin(o.now / 420) * 1.6;
        g.fillStyle = "#17171A";
        g.beginPath();
        g.roundRect(cx - Q / 2 + 1.5, cy - Q / 2 + 1.5, Q - 3, Q - 3, 5);
        g.fill();
        g.fillStyle = C.gold;
        g.beginPath();
        for (let s = 0; s < 16; s++) {
          const r = s % 2 ? 7.5 : 14.5 + beat;
          const an = (s / 16) * Math.PI * 2 + (o.still ? 0 : o.now / 4000);
          g.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r);
        }
        g.closePath();
        g.fill();
        g.fillStyle = "#FFF6E0";
        g.beginPath();
        g.arc(cx, cy, 4.5, 0, 7);
        g.fill();
      } else if (f.cells[i] === T.trap) {
        g.fillStyle = "#2A0E12";
        g.beginPath();
        g.roundRect(cx - Q / 2 + 1.5, cy - Q / 2 + 1.5, Q - 3, Q - 3, 5);
        g.fill();
        g.fillStyle = C.crimson;
        for (let s = 0; s < 3; s++) {
          g.beginPath();
          g.moveTo(cx - 15 + s * 10, cy + 11);
          g.lineTo(cx - 10 + s * 10, cy - 10 + (s % 2) * 4);
          g.lineTo(cx - 5 + s * 10, cy + 11);
          g.fill();
        }
      }
    }
    // Start.
    const sx = ((f.start % W) + 0.5) * Q;
    const sy = (((f.start / W) | 0) + 0.5) * Q;
    g.strokeStyle = C.ivory;
    g.lineWidth = 2;
    g.setLineDash([4, 4]);
    g.beginPath();
    g.arc(sx, sy, 14, 0, 7);
    g.stroke();
    g.setLineDash([]);

    // The traveller and its lantern: green light when it tries something at random.
    const same = fa.epoch === f.epoch;
    const e = k * k * (3 - 2 * k);
    const from = same ? fa.at : f.at;
    const x = lerp((from % W) + 0.5, (f.at % W) + 0.5, e) * Q;
    const y = lerp(((from / W) | 0) + 0.5, ((f.at / W) | 0) + 0.5, e) * Q;
    if (f.epoch !== this.epoch) ((this.trail = []), (this.epoch = f.epoch));
    const back = this.trail.at(-1);
    if (!back || Math.hypot(back.x - x, back.y - y) > 9) this.trail.push({ x, y });
    if (this.trail.length > 26) this.trail.shift();
    g.fillStyle = C.ivory;
    this.trail.forEach((t, i) => {
      g.globalAlpha = (i / this.trail.length) * 0.3;
      g.beginPath();
      g.ellipse(t.x + (i % 2 ? 4 : -4), t.y + 9, 3, 1.8, 0, 0, 7);
      g.fill();
    });
    g.globalAlpha = 1;
    const dx = (f.at % W) - (from % W);
    if (dx) this.turn = Math.sign(dx);
    const moving = from !== f.at && k < 0.98;
    halo(g, x, y, 62, f.exploring ? "124,203,168" : "238,150,70", 0.42);
    const big = 50 * Math.max(1, Math.min(1.5, 0.62 / this.view.s));
    stampPerson(g, x, y + 15, big, { pose: f.event > 0 ? "cheer" : f.event < 0 ? "slump" : moving ? "walk" : "seek", t: o.still ? 0 : o.now / 1000, dir: this.turn, cloak: f.exploring ? "sage" : "ivory", hold: f.event ? null : "lantern", wise: 0.7 }, sharp(this.view.s));

    if (f.event && (!this.burst || this.burst.at < o.now - 700)) this.burst = { x: ((f.eventAt % W) + 0.5) * Q, y: (((f.eventAt / W) | 0) + 0.5) * Q, good: f.event > 0, at: o.now };
    if (this.burst && !o.still) {
      const p = (o.now - this.burst.at) / 700;
      if (p < 1) {
        g.strokeStyle = this.burst.good ? C.gold : C.crimsonLight;
        g.globalAlpha = 1 - p;
        g.lineWidth = 4 * (1 - p) + 1;
        g.beginPath();
        g.arc(this.burst.x, this.burst.y, 14 + p * 52, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
      }
    }
    g.restore();
  }

  private squares(g: CanvasRenderingContext2D, f: MazeFrame, o: DrawOptions) {
    const W = this.w;
    const H = MAZE_H;
    let most = 1;
    for (const v of f.visits) if (v > most) most = v;

    for (let i = 0; i < W * H; i++) {
      const x = i % W;
      const y = (i / W) | 0;
      if (f.cells[i] === T.wall) continue;
      const q = [f.q[i * 4]!, f.q[i * 4 + 1]!, f.q[i * 4 + 2]!, f.q[i * 4 + 3]!];
      const v = Math.max(...q);
      const color =
        o.layer === "visits"
          ? at(SEEN, Math.log1p(f.visits[i]!) / Math.log1p(most))
          : v >= 0
            ? at(GOOD, Math.pow(Math.min(1, v), 0.8))
            : at(BAD, Math.min(1, Math.sqrt(-v) * 1.3));
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(x * Q + 1.5, y * Q + 1.5, Q - 3, Q - 3, 5);
      g.fill();
      // Needle: the best way out of here, sharper when the square is sure of itself.
      if (f.cells[i] === T.free && o.layer !== "visits" && !(q[0] === q[1] && q[1] === q[2] && q[2] === q[3])) {
        const best = q.indexOf(v);
        const rest = (q.reduce((s, c) => s + c, 0) - v) / 3;
        const sure = Math.min(1, Math.abs(v - rest) * 9 + 0.25);
        g.save();
        g.translate((x + 0.5) * Q, (y + 0.5) * Q);
        g.rotate((best * Math.PI) / 2);
        g.globalAlpha = 0.25 + sure * 0.6;
        g.strokeStyle = v > 0.45 ? "#2A0E12" : C.ivory;
        g.lineWidth = 2;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        g.moveTo(-5, 2.5);
        g.lineTo(0, -3.5);
        g.lineTo(5, 2.5);
        g.stroke();
        g.restore();
      }
    }
  }
  private walls(g: CanvasRenderingContext2D, f: MazeFrame) {
    const W = this.w;
    const H = MAZE_H;
    const wall = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && f.cells[y * W + x] === T.wall;
    // Walls: one solid mass with a lit upper edge.
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!wall(x, y)) continue;
        const r = (a: boolean, b: boolean) => (a || b ? 0 : 7);
        const up = wall(x, y - 1);
        const dn = wall(x, y + 1);
        const lf = wall(x - 1, y);
        const rt = wall(x + 1, y);
        g.fillStyle = "#38373D";
        g.beginPath();
        g.roundRect(x * Q - (lf ? 1 : -2), y * Q - (up ? 1 : -2), Q + (lf ? 1 : -2) + (rt ? 1 : -2), Q + (up ? 1 : -2) + (dn ? 1 : -2), [r(up, lf), r(up, rt), r(dn, rt), r(dn, lf)]);
        g.fill();
        if (!up) {
          g.strokeStyle = "rgba(242,237,227,.34)";
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(x * Q + (lf ? 0 : 8), y * Q + 2.6);
          g.lineTo((x + 1) * Q - (rt ? 0 : 8), y * Q + 2.6);
          g.stroke();
        }
      }
  }
}
