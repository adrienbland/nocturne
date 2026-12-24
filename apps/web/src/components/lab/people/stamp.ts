import { Stamps } from "../draw/base";
import { breath, drawPerson, type PersonLook, type Pose } from "./draw";

/**
 * The same little people, for crowds: each moment of each movement is painted once and stamped.
 * A walk is twelve pictures, which at this size nobody can tell from a continuous one.
 */

/** How long a movement lasts before it starts again, in seconds, and in how many pictures. */
const CYCLE: Record<Pose, [number, number]> = {
  idle: [(2 * Math.PI) / 1.9, 8],
  walk: [(2 * Math.PI) / 7.4, 14],
  run: [(2 * Math.PI) / 13, 12],
  think: [(2 * Math.PI) / 1.9, 8],
  cheer: [Math.PI / 5.2, 10],
  sleep: [(2 * Math.PI) / 1.9, 10],
  teach: [(2 * Math.PI) / 1.6, 12],
  push: [(2 * Math.PI) / 5.2, 12],
  kick: [Math.PI / 3, 14],
  hot: [(2 * Math.PI) / 13, 6],
  sit: [(2 * Math.PI) / 1.9, 8],
  write: [(2 * Math.PI) / 9, 6],
  slump: [(2 * Math.PI) / 1.9, 6],
  seek: [(2 * Math.PI) / 1.1, 16],
};
/** The box around a figure 100 high, with what it may carry overhead. */
const BOX = { x: 50, y: 138, w: 104, h: 148 };
const stamps = new Stamps(900);

/** `sharp`: screen points per unit of `size`. */
export function stampPerson(g: CanvasRenderingContext2D, x: number, y: number, size: number, p: PersonLook, sharp: number) {
  const [last, n] = CYCLE[p.pose];
  const t = p.t + (p.seed ?? 0) * 1.37;
  const i = p.t ? Math.floor((((t / last) % 1) + 1) * n) % n : 0;
  const blink = p.t > 0 && (t * 0.31 + (p.seed ?? 0) * 0.17) % 1 > 0.965;
  const wise = Math.round((p.wise ?? 0.6) * 4) / 4;
  const cloak = typeof p.cloak === "object" ? p.cloak.fill : (p.cloak ?? "ivory");
  const fine = size >= 26;
  const key = `${p.pose}${i}${blink ? "b" : ""}|${wise}|${cloak}|${p.hold ?? ""}${p.tint ?? ""}|${p.lit ? 1 : 0}${fine ? 1 : 0}`;
  const c = stamps.get(key, BOX.w, BOX.h, (size / 100) * sharp, (q) =>
    // Painted at 100 units; whether details show depends on the size it will have on the screen.
    (q.scale(fine ? 1 : 4, fine ? 1 : 4), drawPerson(q, fine ? BOX.x : BOX.x / 4, fine ? BOX.y : BOX.y / 4, fine ? 100 : 25, { ...p, t: p.t ? ((i + 0.5) / n) * last : 0, seed: 0, dir: 1, alpha: 1, wise, blink, bare: true })),
  );
  const k = size / 100;
  const d = p.dir ?? 1;
  const was = g.globalAlpha;
  if (p.alpha !== undefined) g.globalAlpha = was * p.alpha;
  if (d === 1) g.drawImage(c, x - BOX.x * k, y - BOX.y * k, BOX.w * k, BOX.h * k);
  else {
    g.save();
    g.translate(x, y);
    g.scale(Math.abs(d) < 0.15 ? 0.15 * (Math.sign(d) || 1) : d, 1);
    g.drawImage(c, -BOX.x * k, -BOX.y * k, BOX.w * k, BOX.h * k);
    g.restore();
  }
  g.globalAlpha = was;
  if (p.pose === "sleep" || p.pose === "hot") breath(g, x, y, size, p);
}
