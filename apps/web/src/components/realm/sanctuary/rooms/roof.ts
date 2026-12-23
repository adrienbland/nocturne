import type { Named, RoomArt } from "../art";
import { COOL, WARM } from "../art";
import { halo } from "../light";
import { chain, crate, ladder, plank, post } from "../parts";
import { arch, clamp, disc, fill, hatch, lerp, masonry, poly, rect, rng, shade, stroke, T, type G } from "../pen";
import type { Sky } from "../season";
import { whitecap } from "../shell";
import { flames, garland, bulbs, lantern, sheet, sparks } from "./kit";

const Y = -640;
/** Out of doors everything is painted at its night tones: no dark is laid on it. */
const N = { wood: "#2d2926", woodLit: "#7d7065", stone: "#26262b", stoneLit: "#8a8890", iron: "#1b1b20", ironLit: "#8d8b90", brass: "#7a6238", brassLit: "#e2cd9f", cloth: "#7c1626", clothLit: "#f0707f" };
const SCOPE = { x: 760, y: Y - 52 };
const STRING = [520, -742, 640, -738, 900, -700, 1130, -704, 1392, -738];

/** A chimney; its smoke comes from the forge. */
const STACKS = [
  { x: 612, h: 62, w: 34 },
  { x: 1236, h: 78, w: 44 },
];
function stack(g: G, x: number, h: number, w: number, frost: number) {
  masonry(g, x - w / 2, Y - h, w, h, { row: 12, seed: x, fill: N.stone, line: "#121215", lit: "#6c6a70" });
  shade(g, x, Y - h, w / 2, h, "right", { gap: 2.2, w: 1.1, c: "#0e0e10", fade: 1.16 });
  g.strokeStyle = "#a9a7ab";
  g.lineWidth = 1.3;
  g.strokeRect(x - w / 2, Y - h, w, h);
  fill(g, rect(x - w / 2 - 5, Y - h - 6, w + 10, 7), N.stone, "#a9a7ab", 1.2);
  for (const k of [-0.24, 0.24]) {
    fill(g, poly([x + k * w - 6, Y - h - 6, x + k * w - 4.500, Y - h - 20, x + k * w + 4.5, Y - h - 20, x + k * w + 6, Y - h - 6]), "#3a2a24", "#a9a7ab", 1);
  }
  if (frost) whitecap(g, x - w / 2 - 5, x + w / 2 + 5, Y - h - 6, 5, x);
}
/** The orrery: seven rings, and the moon tonight where it is. */
function orrery(g: G, x: number, t: number) {
  fill(g, poly([x - 20, Y, x - 12, Y - 8, x + 12, Y - 8, x + 20, Y]), N.stone, N.stoneLit, 1.1);
  stroke(g, [x, Y - 8, x, Y - 48], "#121215", 6);
  stroke(g, [x, Y - 8, x, Y - 48], N.brass, 4);
  stroke(g, [x - 1.2, Y - 8, x - 1.2, Y - 48], N.brassLit, 0.8);
  const cy = Y - 74;
  for (const [r, tilt, v] of [[27, 0.35, 0.21], [21, -0.55, -0.33], [15, 1.15, 0.5]] as const) {
    g.save();
    g.translate(x, cy);
    g.rotate(tilt + Math.sin(t * v * 0.4) * 0.1);
    for (const [w, c] of [[3.4, "#121215"], [1.9, N.brass], [0.6, N.brassLit]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.stroke(disc(0, 0, r, r * 0.42));
    }
    fill(g, disc(Math.cos(t * v) * r, Math.sin(t * v) * r * 0.42, 2.8), "#cfc9be", "#121215", 0.8);
    g.restore();
  }
  fill(g, disc(x, cy, 6), N.brassLit, "#121215", 1);
}
/** Brass and leather, on three feet; `a` is where it looks. */
function telescope(g: G, a: number) {
  const { x, y } = SCOPE;
  for (const [dx, w] of [[-17, 3.4], [1, 3], [17, 3.4]] as const) {
    stroke(g, [x, y, x + dx, Y], "#121215", w + 1.8);
    stroke(g, [x, y, x + dx, Y], N.wood, w);
    stroke(g, [x - 0.8, y, x + dx - 0.8, Y], N.woodLit, 0.8);
  }
  stroke(g, [x - 9, Y - 24, x + 9, Y - 24], N.ironLit, 1.4);
  fill(g, disc(x, y, 6), N.iron, N.ironLit, 1.1);
  g.save();
  g.translate(x, y - 4);
  g.rotate(a);
  const tube = (x0: number, x1: number, r: number, c: string) => {
    fill(g, rect(x0, -r, x1 - x0, r * 2), c, "#121215", 1.2);
    stroke(g, [x0 + 1, -r + 1.500, x1 - 1, -r + 1.5], c === N.brass ? N.brassLit : "#c98663", 1.1);
    shade(g, x0, 0, x1 - x0, r, "bottom", { gap: 1.8, w: 0.9, c: "#121215" });
  };
  tube(-38, -26, 3.4, N.brass);
  tube(-26, -4, 5, "#4a2a20");
  tube(-4, 34, 6.8, "#4a2a20");
  tube(34, 52, 8.6, N.brass);
  for (const k of [-26, -4, 34, 50]) tube(k - 1.6, k + 1.6, k > 30 ? 9.6 : k > -10 ? 7.8 : 5.8, N.brass);
  fill(g, disc(52, 0, 2, 8), "#b9c6ec", "#121215", 0.9);
  // The finder.
  fill(g, rect(2, -13, 24, 4), N.brass, "#121215", 0.8);
  g.restore();
}
/** Where the moon is, seen from the roof: the angle of the tube. */
const aim = (sky: Sky) => (sky.moonX < 0.02 || sky.moonX > 0.98 ? -0.7 : -Math.PI + lerp(0.5, Math.PI - 0.5, 1 - clamp(sky.moonX)) < -Math.PI / 2 ? -1.35 : -lerp(0.35, 1.3, clamp(sky.moonY)));
/** The writing table of the one who watches: a map of the sky under two stones. */
function desk(g: G) {
  const x = 812;
  for (const k of [x + 4, x + 58]) stroke(g, [k, Y - 30, k + (k < x + 20 ? -4 : 4), Y], "#121215", 6), stroke(g, [k, Y - 30, k + (k < x + 20 ? -4 : 4), Y], N.wood, 4.2);
  fill(g, rect(x, Y - 35, 64, 6), N.wood, "#121215", 1.2);
  stroke(g, [x + 1, Y - 34, x + 63, Y - 34], N.woodLit, 1);
  fill(g, new Path2D(`M${x + 8} ${Y - 36} L${x + 50} ${Y - 36} L${x + 54} ${Y - 22} L${x + 12} ${Y - 22} Z`), "#27304a", "#b9c6ec", 0.9);
  const r = rng(5);
  for (let i = 0; i < 12; i++) fill(g, disc(x + 14 + r() * 36, Y - 34 + r() * 10, 0.9), "#f2ede3");
  stroke(g, [x + 18, Y - 26, x + 27, Y - 32, x + 38, Y - 28, x + 46, Y - 32], "#b9c6ec", 0.6);
  fill(g, disc(x + 9, Y - 38, 4, 3), N.stone, N.stoneLit, 0.9);
}
/** A mast and its flag. */
function mast(g: G, x: number, h: number) {
  stroke(g, [x, Y, x, Y - h], "#121215", 6);
  stroke(g, [x, Y, x, Y - h], N.wood, 4);
  stroke(g, [x - 1.2, Y, x - 1.2, Y - h], N.woodLit, 0.9);
  fill(g, disc(x, Y - h - 4, 4), N.brass, N.brassLit, 0.9);
  fill(g, rect(x - 7, Y - 9, 14, 9), N.stone, N.stoneLit, 1);
}
function flag(g: G, x: number, y: number, l: number, h: number, t: number, k: number) {
  const wave = (f: number) => Math.sin(f * 6 - t * 3.4 + k) * 5.500 * f + Math.sin(f * 11 - t * 5.1 + k) * 2 * f;
  const n = 14;
  const p = new Path2D();
  p.moveTo(x, y);
  for (let i = 1; i <= n; i++) p.lineTo(x - (l * i) / n, y + wave(i / n) + (i / n) * 5);
  p.lineTo(x - l * 0.78, y + h * 0.5 + wave(0.8) + 4);
  for (let i = n; i >= 0; i--) p.lineTo(x - (l * i) / n, y + h + wave(i / n) + (i / n) * 3);
  p.closePath();
  fill(g, p, N.cloth, N.clothLit, 1.1);
  for (let i = 1; i < 7; i++) {
    const f = i / 7;
    stroke(g, [x - l * f * 0.94, y + 2 + wave(f) + f * 5, x - l * f * 0.94 + 1.500, y + h - 2 + wave(f) + f * 3], i % 2 ? "#4a0d18" : "#b8354a", 1.2);
  }
}
/** A house for the doves: they carry what the wires do not. */
function dovecote(g: G, x: number, frost: number) {
  post(g, x - 3, Y - 58, 6, 58, 4, N.wood);
  fill(g, rect(x - 19, Y - 92, 38, 34), N.wood, "#121215", 1.2);
  hatch(g, rect(x, Y - 92, 19, 34), [x, Y - 92, 19, 34], { a: 1.2, gap: 3, w: 0.8, c: "#121215" });
  for (const dx of [-10, 8]) for (const dy of [-82, -68]) (fill(g, arch(x + dx - 4, Y + dy + 6, 8, 10, 0.5), "#0e0e10", N.woodLit, 0.8), stroke(g, [x + dx - 5, Y + dy + 7, x + dx + 5, Y + dy + 7], N.woodLit, 1.2));
  fill(g, poly([x - 26, Y - 90, x, Y - 114, x + 26, Y - 90]), N.stone, N.stoneLit, 1.2);
  if (frost) whitecap(g, x - 24, x + 24, Y - 92, 4, 3);
}

export const roof: RoomArt = {
  key: (_, sky) => `${sky.frost}${sky.feast}`,
  back(g, _, sky) {
    for (const s of STACKS) stack(g, s.x, s.h, s.w, sky.frost);
    mast(g, 566, 116);
    mast(g, 1366, 124);
    dovecote(g, 1312, sky.frost);
    desk(g);
    crate(g, 900, Y, 32, 24, 3);
    sheet(g, 916, Y - 27, 18, 4, 0.05, 3, { lines: 0 });
    for (const x of [1110, 1762]) {
      // The trap, thrown open, and the head of its ladder.
      ladder(g, x, Y, Y - 1, { over: 26 });
      fill(g, poly([x + 17, Y - 1, x + 21, Y - 1, x + 34, Y - 38, x + 29, Y - 40]), N.wood, N.woodLit, 1.1);
    }
    post(g, 1000, Y - 86, 5, 86, 2, N.wood);
    stroke(g, [1002, Y - 82, 1026, Y - 82], N.wood, 4);
    lantern(g, 1024, Y - 80, 1.1, { lit: true });
    post(g, 1462, Y - 70, 4, 70, 3, N.wood);
    plank(g, 1452, Y - 72, 26, 4, 3, N.wood);
    if (sky.feast === "yule") garland(g, STRING, 26, 7);
    else if (sky.feast === "saint-jean") for (let i = 0; i + 3 < STRING.length; i += 2) chain(g, STRING[i]!, STRING[i + 1]!, STRING[i + 2]!, STRING[i + 3]!, 20);
  },
  live(g, s, f) {
    const { sky, t } = f;
    // Smoke, when something burns below.
    const burn = s.forge.state === "open" && (s.forge.commits > 0 || !!s.forge.busy);
    for (const [i, c] of STACKS.entries()) {
      if (i === 0 && !burn) continue;
      for (let k = 0; k < 9; k++) {
        const p = (t * 0.085 + k / 9 + i * 0.3) % 1;
        const x = c.x - 6 - p * p * 70 + Math.sin(t * 0.7 + k * 1.9) * 7 * p;
        const y = Y - c.h - 22 - p * 108;
        g.strokeStyle = `rgba(190,190,204,${Math.sin(p * Math.PI) * 0.34})`;
        g.lineWidth = 1.2;
        const r = 4 + p * 17;
        g.beginPath();
        g.arc(x, y, r, 0.4 + k, 3.6 + k);
        g.stroke();
        g.beginPath();
        g.arc(x + r * 0.3, y + r * 0.2, r * 0.6, 2.4 + k, 5.4 + k);
        g.stroke();
      }
    }
    flag(g, 566, Y - 113, 52, 30, t, 0);
    flag(g, 1366, Y - 121, 58, 32, t, 2.1);
    orrery(g, 970, t);
    telescope(g, aim(sky) + Math.sin(t * 0.13) * 0.03);
  },
  glow(g, _, f) {
    flames(g, [[1024, Y - 58]], 4.6, f.t);
    halo(g, 1024, Y - 58, 90, WARM, 0.5);
    if (f.sky.day < 0.5) halo(g, 970, Y - 74, 40, COOL, 0.3 + 0.1 * Math.sin(f.t));
    if (f.sky.feast === "yule") sparks(g, ROOF_BULBS, f.t, "255,206,140", 1.9);
    if (f.sky.feast === "saint-jean") for (const [x, y] of ROOF_BULBS) (halo(g, x, y + 4, 15, WARM, 0.6), sparks(g, [[x, y + 4]], f.t));
  },
  lights: () => [],
  named: (): Named[] => [],
};
const ROOF_BULBS = bulbs(STRING, 26, 30);
