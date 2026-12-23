import { EMBERS, WARM, type Named, type RoomArt } from "../art";
import { halo } from "../light";
import { backWall, bone, chain, cobweb, column, ladder, sconce, skirting, skull, table } from "../parts";
import { arch, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../pen";
import type { Citadel } from "../state";
import { closed, flames, rubble } from "./kit";

const Y = 330;
const HONEY = [1, 0.66, 0.2] as const;
/** Two cells on the right: those who took the bait. */
const CELLS = [
  { x: 402, w: 58 },
  { x: 476, w: 58 },
];
const POT = { x: 300, y: Y - 46 };

function cell(g: G, x: number, w: number) {
  const p = arch(x - w / 2, Y - 7, w, 118, 0.5);
  fill(g, arch(x - w / 2 - 8, Y - 7, w + 16, 128, 0.5), T.stone, T.joint, 1.4);
  hatch(g, arch(x - w / 2 - 8, Y - 7, w + 16, 128, 0.5), [x - 40, Y - 140, 80, 134], { a: 0.9, gap: 4, w: 0.7 });
  fill(g, p, "#0c0b0e", T.joint, 1.8);
  within(g, p, () => {
    masonry(g, x - w / 2, Y - 126, w, 120, { row: 13, seed: x, fill: "#17151a", line: "#0a090b", lit: "#2f2b33" });
    shade(g, x - w / 2, Y - 126, w, 120, "top", { gap: 2.4, w: 1.8, c: "#070608" });
    for (let i = 0; i < 26; i++) stroke(g, [x - w / 2 + i * 2.4, Y - 8, x - w / 2 + i * 2.4 + (i % 3) * 3 - 3, Y - 12 - (i % 4)], "#6f6140", 0.9);
  });
}
function cellBars(g: G, x: number, w: number) {
  within(g, arch(x - w / 2, Y - 7, w, 118, 0.5), () => {
    for (let i = 0; i < 6; i++) {
      const bx = x - w / 2 + 5 + i * ((w - 10) / 5);
      stroke(g, [bx, Y - 126, bx, Y - 7], "#0d0c0f", 5.4);
      stroke(g, [bx, Y - 126, bx, Y - 7], "#44454f", 3.6);
      stroke(g, [bx - 1, Y - 126, bx - 1, Y - 7], "#8d909e", 0.8);
    }
    for (const y of [Y - 38, Y - 88]) {
      stroke(g, [x - w / 2, y, x + w / 2, y], "#0d0c0f", 5.4);
      stroke(g, [x - w / 2, y, x + w / 2, y], "#44454f", 3.6);
    }
    fill(g, rect(x + w / 2 - 17, Y - 66, 13, 15), T.iron, T.ironLit, 1);
    fill(g, disc(x + w / 2 - 10.5, Y - 60, 1.7), T.night);
    stroke(g, [x + w / 2 - 10.5, Y - 60, x + w / 2 - 10.500, Y - 55], T.night, 1.4);
  });
}
/** The trap: a pot of honey on its stone, under a cage that waits. */
function pot(g: G) {
  const { x, y } = POT;
  fill(g, poly([x - 40, Y, x - 34, Y - 10, x + 34, Y - 10, x + 40, Y]), T.stone, T.joint, 1.2);
  fill(g, rect(x - 26, Y - 46, 52, 36), T.stone, T.joint, 1.3);
  masonry(g, x - 26, Y - 46, 52, 36, { row: 12, seed: 3, fill: T.stone });
  fill(g, rect(x - 31, Y - 50, 62, 6), T.stoneLit, T.joint, 1.1);
  const p = new Path2D(`M${x - 14} ${y - 42} C${x - 32} ${y - 32} ${x - 28} ${y - 6} ${x - 15} ${y - 4} L${x + 15} ${y - 4} C${x + 28} ${y - 6} ${x + 32} ${y - 32} ${x + 14} ${y - 42} Z`);
  fill(g, p, "#8c4f34", T.joint, 1.6);
  hatch(g, p, [x, y - 42, 34, 40], { a: 1.2, gap: 3, w: 0.9, c: "#3b1f14" });
  stroke(g, [x - 21, y - 31, x - 23, y - 18, x - 17, y - 9], "#d08d68", 1.4);
  fill(g, rect(x - 17, y - 48, 34, 7), "#a0603f", T.joint, 1.2);
  // It has run over.
  fill(g, new Path2D(`M${x - 15} ${y - 48} Q${x} ${y - 53} ${x + 15} ${y - 48} L${x + 15} ${y - 40} q-1 6 -4 0 l-2 -3 q-1 17 -5 14 q-3 -2 -2 -14 q-2 -3 -5 0 q-1 8 -4 7 q-3 -1 -2 -9 l-6 -1 Z`), "#e39a2d", "#6b3d10", 1);
  stroke(g, [x - 11, y - 48, x + 2, y - 49.500], "#ffe3a3", 1.2);
  fill(g, rect(x - 10, y - 26, 20, 11), "#d6caae", T.joint, 0.9);
  stroke(g, [x - 7, y - 22, x + 7, y - 22], "#4b4238", 1);
  stroke(g, [x - 7, y - 19, x + 3, y - 19], "#4b4238", 1);
  // The spoon.
  stroke(g, [x + 5, y - 49, x + 19, y - 72], T.wood, 3);
  stroke(g, [x + 4.4, y - 50, x + 18, y - 72], T.woodLit, 0.8);
}
function cage(g: G, x: number, y: number, a: number) {
  chain(g, x, 46, x, y - 62);
  g.save();
  g.translate(x, y - 62);
  g.rotate(a);
  g.strokeStyle = "#0d0c0f";
  for (const [w, c] of [[4.6, "#0d0c0f"], [2.8, "#50525e"]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    for (const k of [-1, -0.62, -0.22, 0.22, 0.62, 1]) {
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(k * 26, 6, k * 40, 20, k * 40, 34);
      g.lineTo(k * 40, 62);
      g.stroke();
    }
    g.stroke(disc(0, 34, 40, 6));
    g.stroke(disc(0, 61, 40, 6));
  }
  fill(g, disc(0, 0, 5), T.iron, T.ironLit, 1);
  for (const k of [-1, -0.62, -0.22, 0.22, 0.62, 1]) fill(g, poly([k * 40 - 2.6, 62, k * 40 + 2.6, 62, k * 40, 71]), "#50525e", "#a9a7ab", 0.7);
  g.restore();
}
/** Scratches on the wall: five by five, those of today. */
function tally(g: G, x: number, y: number, n: number) {
  const m = Math.min(60, n);
  const r = rng(5);
  for (let i = 0; i < m; i++) {
    const five = Math.floor(i / 5);
    const bx = x + (five % 4) * 25;
    const by = y + Math.floor(five / 4) * 19;
    if (i % 5 === 4) stroke(g, [bx - 2, by + 11, bx + 17, by + 2], T.bone, 1.3, 1, r);
    else stroke(g, [bx + (i % 5) * 4.4, by + r() * 1.500, bx + (i % 5) * 4.4 + r() * 1.500, by + 12], T.bone, 1.3, 1, r);
  }
}

export const dungeon: RoomArt = {
  dim: 0.88,
  key: (s) => `${s.dungeon.today}|${s.dungeon.inside > 0}|${s.dungeon.total > 0}`,
  back(g, s) {
    const d = s.dungeon;
    backWall(g, 0, 44, 540, 286, 107, { row: 23, fill: "#353236" });
    // A low vault, one great arch.
    for (const [a, w] of [[0, 180], [180, 180], [360, 180]] as const) {
      const p = new Path2D(`M${a} 128 Q${a + w / 2} 26 ${a + w} 128 L${a + w} 42 L${a} 42 Z`);
      fill(g, p, "#26242a", T.joint, 1.4);
      hatch(g, p, [a, 42, w, 90], { a: 0.5, gap: 4, w: 1 });
      g.strokeStyle = T.stone;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(a, 128);
      g.quadraticCurveTo(a + w / 2, 26, a + w, 128);
      g.stroke();
      g.strokeStyle = T.stoneLit;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(a, 124);
      g.quadraticCurveTo(a + w / 2, 22, a + w, 124);
      g.stroke();
    }
    for (const x of [180, 360]) column(g, x, 122, x === 180 ? Y : 170, 20);
    ladder(g, 48, Y, 0, { iron: true, over: 0 });
    // Water comes through the wall.
    for (const [x, y, l] of [[108, 150, 92], [226, 130, 60], [512, 140, 40]] as const) for (let i = 0; i < 4; i++) stroke(g, [x + i * 3, y + i * 9, x + i * 3 + (i % 2), y + l - i * 6], i % 2 ? "#4f5a58" : "#1d2322", 1.2);
    for (const c of CELLS) cell(g, c.x, c.w);
    if (d.state === "sealed" || d.state === "mute") {
      for (const c of CELLS) cellBars(g, c.x, c.w);
      skirting(g, 0, Y, 540);
      return closed(g, "dungeon", 92, 356, 90);
    }
    pot(g);
    tally(g, 206, 176, d.today);
    // Irons on the wall, one with its old owner.
    for (const x of [96, 142]) (chain(g, x, 168, x + 2, 206), (g.strokeStyle = "#50525e"), (g.lineWidth = 3), g.stroke(disc(x + 2, 212, 6)));
    skull(g, 92, Y - 9, 1, 1);
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = T.bone;
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(110, Y - 14 - i * 5, 9 - i, -0.3, 3.3);
      g.stroke();
    }
    bone(g, 118, Y - 8, 24, -0.1);
    bone(g, 114, Y - 9, 20, 0.12);
    // The jailer's bench, cards, a jug.
    table(g, 126, Y - 7, 44, 26, 3);
    fill(g, new Path2D(`M146 ${Y - 33} q-4 -9 1 -14 l8 0 q5 5 1 14 Z`), "#6a4a3c", T.joint, 1);
    for (const [x, a] of [[132, -0.2], [139, 0.1]] as const) (g.save(), g.translate(x, Y - 34), g.rotate(a), fill(g, rect(-3, -1, 7, 2), T.bone, T.joint, 0.6), g.restore());
    sconce(g, 164, 196);
    sconce(g, 440, 176);
    rubble(g, 200, 250, Y, 7, 12);
    rubble(g, 340, 370, Y, 5, 14);
    skirting(g, 0, Y, 540);
    cobweb(g, 540, 62, -1, 58);
  },
  live(g, s, f) {
    const d = s.dungeon;
    if (d.state !== "open" && d.state !== "bare") return;
    cage(g, POT.x, 156, Math.sin(f.t * 0.9) * 0.03);
    // Someone got in: hands on the bars, eyes behind.
    if (d.inside)
      for (const [i, c] of CELLS.entries()) {
        if (i >= d.inside) break;
        const k = Math.sin(f.t * 0.6 + i * 2) * 3;
        fill(g, new Path2D(`M${c.x - 14 + k} ${Y - 8} C${c.x - 20 + k} ${Y - 50} ${c.x - 8 + k} ${Y - 74} ${c.x + k} ${Y - 74} C${c.x + 8 + k} ${Y - 74} ${c.x + 20 + k} ${Y - 50} ${c.x + 14 + k} ${Y - 8} Z`), "#1d1b21", "#6c6a70", 1);
      }
    for (const c of CELLS) cellBars(g, c.x, c.w);
    if (d.inside)
      for (const [i, c] of CELLS.entries()) {
        if (i >= d.inside) break;
        for (const x of [-13, 9]) for (let q = 0; q < 3; q++) stroke(g, [c.x + x + q * 2.4, Y - 50, c.x + x + q * 2.4, Y - 43], T.bone, 2);
      }
    // Flies: one for each visit of the day, a dozen at most.
    g.fillStyle = "#17171a";
    for (let i = 0; i < Math.min(12, d.today); i++) {
      const a = f.t * (1.7 + (i % 4) * 0.4) + i * 2.1;
      const x = POT.x + Math.cos(a) * (18 + (i % 5) * 6) + Math.sin(a * 2.7) * 6;
      const y = POT.y - 58 + Math.sin(a * 1.3) * 12;
      fill(g, disc(x, y, 1.7, 1.3), "#17171a", "#a9a396", 0.6);
      const o = Math.sin(f.t * 40 + i) * 2;
      stroke(g, [x, y, x - 2.4, y - 2 - o], "rgba(230,230,240,.8)", 0.8);
      stroke(g, [x, y, x + 2.4, y - 2 - o], "rgba(230,230,240,.8)", 0.8);
    }
    // A drop falls, every few seconds.
    const p = (f.t * 0.45) % 1;
    if (p < 0.4) fill(g, disc(262, 88 + (p / 0.4) ** 2 * 236, 1.2, 2), "#b9c6ec");
    else if (p < 0.5) {
      g.strokeStyle = `rgba(185,198,236,${(0.5 - p) * 8})`;
      g.lineWidth = 1;
      g.stroke(disc(262, Y - 7, (p - 0.4) * 70, (p - 0.4) * 14));
    }
  },
  glow(g, s, f) {
    flames(g, [[164, 182], [440, 162]], 5, f.t);
    halo(g, POT.x, POT.y - 42, 62, HONEY, 0.5 + 0.08 * Math.sin(f.t * 1.7));
    const d = s.dungeon;
    for (const [i, c] of CELLS.entries()) {
      // Eyes, now and then: someone, or only a rat.
      const real = i < d.inside;
      const seen = real ? Math.sin(f.t * 1.9 + i * 3) > -0.92 : Math.sin(f.t * 0.23 + i * 2.2) > 0.86;
      if (!seen) continue;
      const k = real ? Math.sin(f.t * 0.6 + i * 2) * 3 : 6;
      const y = real ? Y - 62 : Y - 14;
      g.fillStyle = real ? "#f0707f" : "#ee8a3a";
      for (const x of real ? [-4, 4] : [-2, 2]) g.fill(disc(c.x + x + k, y, real ? 1.8 : 1.1));
    }
  },
  lights: (): ReturnType<RoomArt["lights"]> => [
    { x: 164, y: 184, r: 190, c: WARM, a: 0.84, flame: 3 },
    { x: 440, y: 164, r: 190, c: WARM, a: 0.82, flame: 6 },
    { x: POT.x, y: POT.y - 30, r: 130, c: HONEY, a: 0.6 },
    { x: 48, y: 90, r: 120, c: EMBERS, a: 0.3 },
  ],
  named: (s: Citadel): Named[] => [
    ...(s.dungeon.total ? [{ x: POT.x, y: POT.y - 86, r: 44, name: "", say: s.dungeon.today ? "potToday" : "pot", n: s.dungeon.today || s.dungeon.total, m: s.dungeon.total }] : []),
    ...(s.dungeon.inside ? [{ x: 440, y: Y - 140, r: 60, name: "", say: "inside", n: s.dungeon.inside }] : []),
  ],
};
