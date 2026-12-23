import { COOL, WARM, type Named, type RoomArt } from "../art";
import { flicker, halo } from "../light";
import { arcade, backWall, books, bookcase, chain, chair, cobweb, column, gothicWindow, ladder, plank, post, sconce, skirting, spine, vault, type Spine } from "../parts";
import { clamp, disc, fill, hatch, lerp, poly, rect, rng, shade, stroke, T, type G } from "../pen";
import type { Citadel } from "../state";
import { closed, flames, lantern, script, shaft, shaftLight } from "./kit";

const Y = -330;
const SCONCES = [
  [1344, -428],
  [1738, -432],
] as const;

/** A tall sheet for each language learnt; what is due hangs from it as small seals. */
export function scrolls(s: Citadel["scriptorium"]) {
  const n = Math.min(5, s.languages.length);
  const x0 = 1396;
  const x1 = 1512;
  return s.languages.slice(0, n).map((l, i) => ({ l, x: n === 1 ? 1454 : lerp(x0, x1, i / (n - 1)), w: n > 3 ? 24 : 32 }));
}
function scroll(g: G, x: number, y: number, w: number, h: number, name: string, due: number, done: boolean, seed: number) {
  stroke(g, [x - 6, y - 8, x, y - 16, x + 6, y - 8], T.bone, 0.9);
  fill(g, rect(x - w / 2 - 5, y - 8, w + 10, 6), T.wood, T.joint, 1);
  for (const s of [-1, 1]) fill(g, disc(x + s * (w / 2 + 6), y - 5, 3), T.brass, T.joint, 0.8);
  const p = new Path2D(`M${x - w / 2} ${y - 3} L${x + w / 2} ${y - 3} L${x + w / 2 - 1} ${y + h} Q${x} ${y + h + 5} ${x - w / 2 + 1} ${y + h} Z`);
  fill(g, p, "#d6caae", T.joint, 1.1);
  shade(g, x + w * 0.2, y - 3, w * 0.3, h + 6, "right", { gap: 2, w: 0.6, c: "#8f846c", fade: 1.3 });
  // Its initial, painted.
  fill(g, rect(x - w / 2 + 4, y + 2, 15, 17), done ? "#2f4b3e" : T.cloth, "#4b3a1a", 0.9);
  g.fillStyle = T.brassLit;
  g.font = "700 15px 'Cormorant Garamond', Georgia, serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText((name[0] ?? "?").toUpperCase(), x - w / 2 + 11.6, y + 11.6);
  for (let i = 0; i < 3; i++) script(g, x - w / 2 + 21, y + 7 + i * 5, w - 25, "#4b4238", seed + i, 3);
  for (let i = 0; i < Math.floor((h - 26) / 5.4); i++) script(g, x - w / 2 + 4, y + 26 + i * 5.4, w - 8, "#4b4238", seed * 5 + i, 3);
  fill(g, rect(x - w / 2 - 3, y + h, w + 6, 5), T.wood, T.joint, 1);
  const n = Math.min(6, Math.ceil(due / 4));
  for (let i = 0; i < n; i++) {
    const sx = x + (i - (n - 1) / 2) * 5.6;
    stroke(g, [sx, y + h + 5, sx, y + h + 11 + (i % 2) * 4], T.clothLit, 1);
    fill(g, disc(sx, y + h + 13 + (i % 2) * 4, 2.6), T.cloth, T.clothDark, 0.7);
  }
}
/** The writing desk: a slope, an open book as large as a door, ink, feathers. */
function desk(g: G) {
  for (const x of [1444, 1494]) {
    post(g, x, Y - 44, 6, 37, 3);
    fill(g, rect(x - 3, Y - 12, 12, 5), T.wood, T.joint, 1);
  }
  stroke(g, [1446, Y - 18, 1498, Y - 18], T.woodDark, 4);
  fill(g, poly([1438, Y - 42, 1506, Y - 60, 1506, Y - 44, 1438, Y - 36]), T.wood, T.joint, 1.3);
  stroke(g, [1439, Y - 42, 1506, Y - 60], T.woodLit, 1.3);
  hatch(g, poly([1438, Y - 42, 1506, Y - 60, 1506, Y - 44, 1438, Y - 36]), [1438, Y - 60, 70, 24], { a: 1.3, gap: 4, w: 0.7 });
  g.save();
  g.translate(1470, Y - 51.5);
  g.rotate(-0.26);
  fill(g, new Path2D("M0 -1 C-9 -8 -22 -7 -28 -3 L-28 1 C-20 -2 -9 -2 0 2 C9 -2 20 -2 28 1 L28 -3 C22 -7 9 -8 0 -1 Z"), "#e6dcc4", T.joint, 1);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) stroke(g, [s * 5, -3 + i * 1.6, s * 24, -4 + i * 1.6], "#4b4238", 0.7);
  g.restore();
  // The horn of ink, and feathers.
  fill(g, new Path2D(`M1500 ${Y - 60} q-1 -9 3 -10 l4 0 q4 1 3 10 Z`), "#20222e", T.ironLit, 0.9);
  for (const [a, l] of [[0.3, 27], [0.06, 24]] as const) {
    g.save();
    g.translate(1505, Y - 69);
    g.rotate(a);
    stroke(g, [0, 2, 0, -l], T.bone, 0.9);
    fill(g, new Path2D(`M0 ${-l * 0.3} C5 ${-l * 0.5} 5 ${-l * 0.9} 0 ${-l - 3} C-4 ${-l * 0.9} -4 ${-l * 0.5} 0 ${-l * 0.3} Z`), "#ddd6c8", T.joint, 0.8);
    g.restore();
  }
}
/** The press: two uprights, a screw, a plate. It comes down when someone writes. */
const PRESS = { x: 1650, w: 74 };
function press(g: G) {
  const { x, w } = PRESS;
  for (const s of [-1, 1]) {
    post(g, x + (s * w) / 2 - 6, Y - 130, 12, 130, 5);
    fill(g, rect(x + (s * w) / 2 - 11, Y - 10, 22, 10), T.wood, T.joint, 1.1);
    fill(g, poly([x + (s * w) / 2 - 7, Y - 130, x + (s * w) / 2, Y - 145, x + (s * w) / 2 + 7, Y - 130]), T.wood, T.joint, 1);
  }
  fill(g, rect(x - w / 2 - 8, Y - 128, w + 16, 17), T.wood, T.joint, 1.3);
  stroke(g, [x - w / 2 - 7, Y - 127, x + w / 2 + 7, Y - 127], T.woodLit, 1.1);
  hatch(g, rect(x - w / 2 - 8, Y - 128, w + 16, 17), [x - 50, Y - 128, 100, 17], { a: 0.1, gap: 4, w: 0.6 });
  arcade(g, x - 30, Y - 113, 60, 12, 5);
  // The bed, with the type set.
  plank(g, x - w / 2 - 14, Y - 40, w + 28, 9, 4);
  fill(g, rect(x - w / 2 + 6, Y - 46, w - 12, 6), "#3d3f49", T.joint, 1);
  for (let i = 0; i < 14; i++) stroke(g, [x - w / 2 + 10 + i * 4.1, Y - 46, x - w / 2 + 10 + i * 4.1, Y - 41], T.ironLit, 0.8);
  for (const s of [-1, 1]) stroke(g, [x + s * (w / 2 + 6), Y - 32, x + s * (w / 2 + 6), Y], T.woodDark, 5);
  // Its crank.
  fill(g, disc(x + w / 2 + 14, Y - 35, 6), T.iron, T.ironLit, 1);
  stroke(g, [x + w / 2 + 14, Y - 35, x + w / 2 + 24, Y - 27], T.iron, 3);
  // Two balls of ink.
  for (const [dx, dy] of [[-28, -9], [-14, -8]] as const) {
    fill(g, disc(x + dx, Y + dy, 7), "#1a1b22", T.ironLit, 0.9);
    stroke(g, [x + dx, Y + dy - 7, x + dx + 2, Y + dy - 17], T.wood, 2.6);
  }
}

export const scriptorium: RoomArt = {
  dim: 1.02,
  key: (s) => s.scriptorium.languages.map((l) => `${l.name}${Math.ceil(l.due / 4)}${l.done}`).join() + Math.min(7, s.scriptorium.runs),
  back(g, s) {
    const d = s.scriptorium;
    backWall(g, 1330, -600, 470, 270, 71, { row: 21, fill: "#3a3739", dado: 66 });
    vault(g, 1330, 1800, -600, -532, 3);
    for (const x of [1340, 1487, 1643, 1790]) column(g, x, -532, x === 1340 || x === 1790 ? Y : -470, 14);
    gothicWindow(g, 1566, -428, 50, 126);
    ladder(g, 1762, Y, -640, { over: 0 });
    if (d.state === "sealed" || d.state === "mute") {
      desk(g);
      press(g);
      skirting(g, 1330, Y, 470);
      return closed(g, "scriptorium", 1380, 1740);
    }
    // A line across the room for what hangs from it.
    stroke(g, [1348, -536, 1384, -531, 1454, -528, 1522, -532], T.bone, 1);
    scrolls(d).forEach(({ l, x, w }, i) => scroll(g, x, -512, w, 88, l.name, l.due, l.done, i * 7 + 3));
    if (!d.languages.length) scroll(g, 1454, -512, 32, 60, " ", 0, false, 2);
    // A low case of dictionaries.
    bookcase(g, 1346, Y, 76, 62, 2, { crown: false });
    const r = rng(27);
    for (let k = 0; k < 2; k++) {
      const list: Spine[] = [];
      let used = 0;
      while (used < 60) (list.push({ ...spine(r, 25), w: 6 + r() * 4 }), (used += list.at(-1)!.w));
      books(g, 1352, Y - k * 31 - 1, list, r);
    }
    chair(g, 1430, Y - 7, 1, 58);
    desk(g);
    press(g);
    // Sheets drying: one for each exercise of the day.
    const x0 = 1700;
    stroke(g, [1691, -478, 1720, -473, 1748, -478], T.bone, 1);
    for (let i = 0; i < Math.min(7, d.runs); i++) {
      const x = x0 + (i % 4) * 13;
      const y = -475 + (i > 3 ? 31 : 0);
      const p = poly([x - 5, y, x + 5, y + 0.6, x + 5.6, y + 24, x - 4.4, y + 25]);
      fill(g, p, "#e2d8c0", T.joint, 0.9);
      for (let q = 0; q < 5; q++) stroke(g, [x - 3, y + 5 + q * 3.6, x + 3 - (q % 2) * 2, y + 5 + q * 3.6], "#4b4238", 0.7);
      stroke(g, [x, y - 3, x, y + 3], T.wood, 2);
    }
    if (d.runs > 4) stroke(g, [1691, -447, 1720, -443, 1748, -447], T.bone, 1);
    // What has been thrown on the floor.
    for (let i = 0; i < 5; i++) {
      const x = 1530 + r() * 60;
      fill(g, poly([x - 4, Y - 7, x - 2, Y - 12, x + 3, Y - 13, x + 5, Y - 8]), "#d6caae", T.joint, 0.8);
    }
    for (const [x, y] of SCONCES) sconce(g, x, y);
    chain(g, 1487, -568, 1487, -556);
    skirting(g, 1330, Y, 470);
    lantern(g, 1722, -566, 0.95, { lit: true });
    cobweb(g, 1332, -532, 1, 30);
  },
  live(g, s, f) {
    const d = s.scriptorium;
    if (d.state !== "open" && d.state !== "bare") return;
    // The screw and its plate: slow, and only when there has been typing today.
    const c = (f.t * 0.28) % 1;
    const down = d.runs ? clamp(Math.sin(c * Math.PI * 2) * 1.6, 0, 1) : 0;
    const { x, w } = PRESS;
    const y = Y - 64 + down * 15;
    stroke(g, [x, Y - 111, x, y - 6], T.joint, 11);
    stroke(g, [x, Y - 111, x, y - 6], "#6d6a74", 8.4);
    for (let q = Y - 109; q < y - 8; q += 4) stroke(g, [x - 4.2, q + ((down * 12) % 4), x + 4.2, q - 2.4 + ((down * 12) % 4)], T.joint, 1.1);
    fill(g, rect(x - w / 2 + 8, y - 6, w - 16, 8), T.wood, T.joint, 1.1);
    stroke(g, [x - w / 2 + 9, y - 5, x + w / 2 - 9, y - 5], T.woodLit, 1);
    fill(g, rect(x - w / 2 + 11, y + 2, w - 22, 3.4), T.iron, T.ironLit, 0.7);
    // The bar one pulls.
    const a = -0.35 + down * 0.8;
    stroke(g, [x, Y - 88, x + Math.cos(a) * 46, Y - 88 + Math.sin(a) * 14], T.joint, 6);
    stroke(g, [x, Y - 88, x + Math.cos(a) * 46, Y - 88 + Math.sin(a) * 14], T.wood, 4);
    fill(g, disc(x + Math.cos(a) * 46, Y - 88 + Math.sin(a) * 14, 4), T.brass, T.joint, 0.9);
  },
  glow(g, _, f) {
    shaft(g, f.sky, 1566, -428, 50, 126, Y - 3);
    flames(g, SCONCES.map(([x, y]) => [x, y - 14] as const), 4.8, f.t);
    flames(g, [[1722, -545]], 4, f.t);
    halo(g, 1470, Y - 54, 44, WARM, 0.3 * flicker(f.t, 2));

  },
  lights: (_, f) => [
    { x: 1344, y: -440, r: 190, c: WARM, a: 0.82, flame: 2 },
    { x: 1722, y: -544, r: 170, c: WARM, a: 0.7, flame: 7 },
    { x: 1738, y: -444, r: 170, c: WARM, a: 0.7, flame: 4 },
    { x: 1472, y: -408, r: 150, c: WARM, a: 0.62, flame: 9 },
    shaftLight(f.sky, 1566, -428, Y),
    { x: 1640, y: -390, r: 120, c: COOL, a: 0.26 },
  ],
  named: (s): Named[] => [
    ...scrolls(s.scriptorium).map(({ l, x, w }) => ({ x, y: -534, r: w / 2 + 6, name: l.name, say: l.due ? "langDue" : l.done ? "langDone" : "lang", n: l.due })),
    ...(s.scriptorium.wpm ? [{ x: 1650, y: -486, r: 34, name: "", say: "press", n: Math.round(s.scriptorium.wpm), m: s.scriptorium.runs }] : []),
  ],
};
