import type { Frame } from "../art";
import { halo } from "../light";
import { arch, disc, dry, easel, fill, hatch, rect, rng, shade, stroke, T, within, type G, type Plate } from "../pen";
import { skull } from "../parts";

/** A hearth and its fire: used by the hall and by the forge, at two sizes. */
export const FIRE = { w: 84, h: 78 };

/** The chimney breast, its mouth black with soot, its logs. The fire stands at (x, y - 12). */
export function fireBack(g: G, x: number, y: number, k = 1) {
  const w = FIRE.w * k;
  const h = FIRE.h * k;
  fill(g, rect(x - w * 0.72, y - h * 1.16, w * 1.44, h * 1.16), T.stone, T.joint, 1.4);
  hatch(g, rect(x - w * 0.72, y - h * 1.16, w * 1.44, h * 1.16), [x - w, y - h * 1.2, w * 2, h * 1.2], { a: 0.8, gap: 4, w: 0.7 });
  const mouth = arch(x - w / 2, y, w, h, 0.34);
  fill(g, mouth, "#131012", T.joint, 2);
  within(g, mouth, () => {
    for (let i = 0; i < 7; i++) stroke(g, [x - w / 2, y - 10 - i * 10 * k, x + w / 2, y - 10 - i * 10 * k], "#241d1e", 1);
    shade(g, x - w / 2, y - h, w, h, "top", { gap: 2, w: 1.6, c: "#050405", depth: 0.7 });
  });
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1.2;
  g.stroke(arch(x - w / 2 - 4, y, w + 8, h + 5, 0.34));
  // Voussoirs.
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    const cx = x + Math.cos(a) * (w / 2 + 2);
    const cy = y - h * 0.62 + Math.sin(a) * h * 0.4;
    stroke(g, [cx, cy, cx + Math.cos(a) * 9, cy + Math.sin(a) * 9], T.joint, 1.1);
  }
  // The shelf, and what watches from it.
  fill(g, rect(x - w * 0.8, y - h * 1.24, w * 1.6, 8), T.stone, T.joint, 1.2);
  stroke(g, [x - w * 0.8 + 1, y - h * 1.24 + 1, x + w * 0.8 - 1, y - h * 1.24 + 1], T.bone, 1.1);
  skull(g, x, y - h * 1.24 - 1, 0.75);
  logs(g, x, y, k);
}
export function logs(g: G, x: number, y: number, k = 1) {
  const r = rng(9);
  for (const [dx, dy, l, a] of [[-26, -4, 52, 0.06], [-22, -10, 44, -0.16], [-16, -15, 36, 0.22]] as const) {
    g.save();
    g.translate(x + dx * k, y + dy * k);
    g.rotate(a);
    fill(g, rect(0, -4 * k, l * k, 8 * k), T.woodDark, T.joint, 1.1);
    for (let i = 0; i < 5; i++) stroke(g, [4 + r() * 6, -3 + r() * 6, l * k * (0.5 + r() * 0.5), -3 + r() * 6], T.wood, 0.7);
    fill(g, disc(l * k, 0, 2.6 * k, 4 * k), T.woodLit, T.joint, 0.8);
    g.restore();
  }
  for (const s of [-1, 1]) {
    stroke(g, [x + s * 33 * k, y, x + s * 33 * k, y - 20 * k], T.iron, 3.4);
    fill(g, disc(x + s * 33 * k, y - 22 * k, 3.4), T.iron, T.ironLit, 0.9);
  }
}
/**
 * The fire itself: tongues that rise and break, sparks. `heat` 0 to 1. Three seconds of it are drawn
 * once, end meeting beginning, then shown like a film.
 */
const LOOP = 3;
const SHOTS = 30;
const FILM = { w: 150, h: 130, x: 75, y: 100 };
const films = new Map<string, Plate>();
export function fire(g: G, x: number, y: number, k: number, { t, behind }: Pick<Frame, "t" | "behind">, heat: number) {
  if (heat <= 0.02) return;
  halo(g, x, y - 12 * k, 105 * k * (0.6 + heat * 0.5), [1, 0.5, 0.18], 0.55 * heat);
  const hot = Math.max(1, Math.round(heat * 6)) / 6;
  let film = films.get(`${hot}`);
  const z = 1.6;
  if (!film) {
    const { c, g: q } = easel(FILM.w * z * 6, FILM.h * z * 5, true);
    q.globalCompositeOperation = "lighter";
    for (let i = 0; i < SHOTS; i++) {
      q.setTransform(z, 0, 0, z, (i % 6) * FILM.w * z, Math.floor(i / 6) * FILM.h * z);
      q.save();
      q.beginPath();
      q.rect(0, 0, FILM.w, FILM.h);
      q.clip();
      burning(q, FILM.x, FILM.y, 1, (i / SHOTS) * LOOP, hot);
      q.restore();
    }
    films.set(`${hot}`, (film = dry(c)));
  }
  const i = Math.floor(((t + x * 0.01) * SHOTS) / LOOP) % SHOTS;
  const [w, h] = [FILM.w * z, FILM.h * z];
  const box = { x0: x - FILM.x * k, x1: x + (FILM.w - FILM.x) * k, y0: y - FILM.y * k, y1: y + (FILM.h - FILM.y) * k };
  const shown = film;
  behind(box, (q) => q.drawImage(shown, (i % 6) * w, Math.floor(i / 6) * h, w, h, box.x0, box.y0, FILM.w * k, FILM.h * k), g);
}
/** Every wave comes back to its start at the end of the loop. */
const wave = (speed: number) => (Math.max(1, Math.round((speed * LOOP) / (Math.PI * 2))) * Math.PI * 2) / LOOP;
function burning(g: G, x: number, y: number, k: number, t: number, heat: number) {
  const n = 7;
  for (const [c, w, h, sh] of [["rgba(170,42,20,.75)", 1.25, 1.16, 0], ["#e5702a", 0.95, 0.9, 1.7], ["#ffb45e", 0.62, 0.64, 3.1], ["#fff0cf", 0.3, 0.34, 4.4]] as const) {
    g.fillStyle = c;
    g.beginPath();
    const W = 30 * k * w * (0.55 + heat * 0.45);
    g.moveTo(x - W, y + 6 * k);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const px = x - W + 2 * W * f;
      const tall = Math.sin(f * Math.PI) * 0.75 + 0.3;
      const lick = 0.62 + 0.38 * Math.sin(t * wave(5.2 + i * 0.9) + i * 2.3 + sh) * Math.sin(t * wave(2.1) + i * 1.1 + sh);
      const top = y - 44 * k * h * tall * lick * (0.35 + heat * 0.75);
      const sway = Math.sin(t * wave(3.3) + i + sh) * 5 * k;
      g.quadraticCurveTo(px - (W / n) * 0.9, y - 5 * k, px + sway, top);
      g.quadraticCurveTo(px + (W / n) * 0.5, y - 10 * k * tall, x - W + (2 * W * (i + 1)) / n, y + 2 * k);
    }
    g.lineTo(x + W, y + 6 * k);
    g.closePath();
    g.fill();
  }
  // Embers under the logs, and sparks.
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `rgba(255,${120 + ((i * 41) % 80)},50,${0.4 + 0.4 * Math.sin(t * wave(2.2) + i * 1.9)})`;
    g.fill(disc(x - 26 * k + i * 6.4 * k, y + 8 * k + ((i * 7) % 3), 2.2 * k));
  }
  const m = Math.round(8 * heat);
  for (let i = 0; i < m; i++) {
    const p = (((1 + (i % 3 === 0 ? 1 : 0)) * t) / LOOP + i * 0.137) % 1;
    g.fillStyle = `rgba(255,190,110,${(1 - p) * 0.9})`;
    g.fill(disc(x + Math.sin(t * wave(2.1) + i * 2.6) * 13 * k + (((i * 53) % 40) - 20) * k * (0.5 + p * 0.5), y - 14 * k - p * 62 * k, 1.1 * (1 - p * 0.5) * k));
  }
}
