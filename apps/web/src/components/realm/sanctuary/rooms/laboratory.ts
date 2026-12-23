import { COOL, WARM, type Named, type RoomArt } from "../art";
import { flicker, halo } from "../light";
import { backWall, beams, chain, cobweb, column, ladder, plank, post, sconce, skirting, skull, table } from "../parts";
import { arch, clamp, disc, fill, hatch, hole, poly, rect, shade, stroke, T, within, type G } from "../pen";
import type { Citadel } from "../state";
import { drawPerson, type Cloak } from "../../../lab/people/draw";
import { closed, flames, rubble, shaftLight, sheet } from "./kit";

const Y = -330;
/** Copper green, the only colour of this room besides fire. */
const VERDIGRIS = [0.5, 0.86, 0.72] as const;
const LIQ = "#6fc4a4";
const BLOOD = "#d7465a";
const TRAINEES: Cloak[] = ["crimson", "sage", "ivory", "ember"];
const DOME = { x: 392, w: 118, h: 104, y: Y - 40 };

/** Glass: a shape, what it holds up to a height, a gleam. */
function vessel(g: G, p: Path2D, box: [number, number, number, number], level: number, c: string) {
  fill(g, p, "rgba(206,220,232,.12)");
  within(g, p, () => {
    const [x, y, w, h] = box;
    g.fillStyle = c;
    g.globalAlpha *= 0.86;
    g.fillRect(x, y + h * (1 - level), w, h * level);
    g.globalAlpha /= 0.86;
    stroke(g, [x, y + h * (1 - level), x + w, y + h * (1 - level)], "rgba(255,255,255,.6)", 0.9);
    shade(g, x + w * 0.6, y, w * 0.4, h, "right", { gap: 1.9, w: 0.7, c: "rgba(10,16,16,.6)", fade: 1.2 });
  });
  g.strokeStyle = "#c8d2d2";
  g.lineWidth = 1.2;
  g.stroke(p);
}
const FLASK = (x: number, y: number, r: number) => new Path2D(`M${x - 3} ${y - r * 2 - 9} L${x - 3} ${y - r * 1.9} A${r} ${r} 0 1 0 ${x + 3} ${y - r * 1.9} L${x + 3} ${y - r * 2 - 9} Z`);
/** The great still: an athanor, a cucurbit, its beak, a coil, the flask that receives. */
function still(g: G) {
  table(g, 180, Y - 7, 100, 38, 12);
  // The oven under the first flask.
  const o = arch(188, Y - 45, 34, 30, 0.42);
  fill(g, o, "#6a4a3c", T.joint, 1.3);
  hatch(g, o, [188, Y - 76, 34, 32], { a: 0.2, gap: 5, w: 0.8 });
  hatch(g, o, [205, Y - 76, 18, 32], { a: 1.3, gap: 3, w: 0.7 });
  fill(g, arch(196, Y - 45, 18, 16, 0.5), "#120d0c", T.joint, 1.2);
  // Beak and coil.
  const tube = new Path2D(`M205 ${Y - 118} C206 ${Y - 134} 224 ${Y - 134} 236 ${Y - 118} L244 ${Y - 104}`);
  for (const [w, c] of [[6.5, "#c8d2d2"], [4.4, "#26302f"]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke(tube);
  }
  for (let i = 0; i < 5; i++) {
    g.strokeStyle = "#b4663e";
    g.lineWidth = 2.6;
    g.beginPath();
    g.ellipse(250, Y - 100 + i * 7, 9, 3.4, 0.16, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = "#f0b48e";
    g.lineWidth = 0.7;
    g.beginPath();
    g.ellipse(250, Y - 101 + i * 7, 9, 3.4, 0.16, 3.3, 5);
    g.stroke();
  }
  post(g, 266, Y - 122, 3.6, 77, 3);
  stroke(g, [250, Y - 108, 267, Y - 108], T.iron, 2);
  // Small ones.
  vessel(g, new Path2D(`M224 ${Y - 45} L224 ${Y - 62} L222 ${Y - 64} L232 ${Y - 64} L230 ${Y - 62} L230 ${Y - 45} Z`), [222, Y - 64, 10, 19], 0.5, BLOOD);
  for (const [x, c] of [[270, "#c9a565"], [276, LIQ]] as const) vessel(g, new Path2D(`M${x - 2.6} ${Y - 45} L${x - 2.6} ${Y - 60} L${x + 2.6} ${Y - 60} L${x + 2.6} ${Y - 45} Z`), [x - 3, Y - 60, 6, 15], 0.6, c);
}
/** On the shelf, one jar for each brain that has learnt: it glows, it thinks. */
export const jars = (n: number) => Array.from({ length: Math.min(12, n) }, (_, i) => ({ x: 184 + (i % 6) * 27, y: i < 6 ? -476 : -518 }));
function brain(g: G, x: number, y: number, s: number) {
  const p = new Path2D(`M${x - 6 * s} ${y + 2 * s} C${x - 9 * s} ${y - 3 * s} ${x - 5 * s} ${y - 8 * s} ${x} ${y - 7 * s} C${x + 5 * s} ${y - 9 * s} ${x + 9 * s} ${y - 3 * s} ${x + 6 * s} ${y + 2 * s} C${x + 4 * s} ${y + 5 * s} ${x - 3 * s} ${y + 5 * s} ${x - 6 * s} ${y + 2 * s} Z`);
  fill(g, p, "#c98f8a", "#4a2424", 0.9);
  g.strokeStyle = "#7c4442";
  g.lineWidth = 0.8;
  for (const [a, b, c, d] of [[-4, -2, 0, -5], [-3, 2, 1, -1], [2, 1, 5, -3], [0, -6, 0, 3]] as const) {
    g.beginPath();
    g.moveTo(x + a * s, y + b * s);
    g.quadraticCurveTo(x + (a + 1.6) * s, y + (d - 1) * s, x + c * s, y + d * s);
    g.stroke();
  }
}
/** A drawing of a man in a circle, and the wheels of his joints: the plan of the automata. */
function plan(g: G, x: number, y: number) {
  sheet(g, x, y, 60, 74, 0.02, 3, { lines: 0 });
  g.save();
  g.translate(x, y + 36);
  g.strokeStyle = "#6b5436";
  g.lineWidth = 0.9;
  g.stroke(disc(0, 2, 24));
  g.strokeRect(-18, -19, 36, 42);
  g.stroke(disc(0, -13, 4.4));
  for (const p of [[0, -8, 0, 8], [-22, -3, 0, -5, 22, -3], [-19, -13, 0, -5, 19, -13], [-8, 25, 0, 8, 8, 25], [-15, 21, 0, 8, 15, 21]]) stroke(g, p, "#6b5436", 1);
  for (const [a, b] of [[-10, -4], [10, -4], [-4, 16], [4, 16], [0, 8]] as const) g.stroke(disc(a, b, 2));
  g.restore();
  for (let i = 0; i < 4; i++) stroke(g, [x - 24, y + 65 + i * 2, x - 6 + i * 6, y + 65 + i * 2], "#6b5436", 0.6);
}
/** The arena under its bell of glass, where the small ones learn to walk. */
function arena(g: G) {
  const { x, w, y } = DOME;
  // Its table: heavy, turned legs, drawers.
  fill(g, rect(x - w / 2 - 8, y - 1, w + 16, 9), T.wood, T.joint, 1.3);
  stroke(g, [x - w / 2 - 7, y, x + w / 2 + 7, y], T.woodLit, 1.2);
  fill(g, rect(x - w / 2, y + 8, w, 12), T.woodDark, T.joint, 1.1);
  for (const k of [-1, 0, 1]) {
    g.strokeStyle = T.joint;
    g.strokeRect(x + k * 38 - 16, y + 10, 32, 8);
    fill(g, disc(x + k * 38, y + 14, 1.7), T.brass, T.joint, 0.6);
  }
  for (const s of [-1, 1]) {
    post(g, x + s * (w / 2 - 6) - 4, y + 20, 8, 20, 4);
    fill(g, disc(x + s * (w / 2 - 6), y + 27, 5.4, 4), T.wood, T.joint, 0.9);
  }
  // Ground of sand, a small hill, a flag.
  g.fillStyle = "#6e6048";
  g.fill(new Path2D(`M${x - w / 2 + 4} ${y - 1} L${x - w / 2 + 4} ${y - 5} L${x + 14} ${y - 5} Q${x + 26} ${y - 14} ${x + 40} ${y - 6} L${x + w / 2 - 4} ${y - 5} L${x + w / 2 - 4} ${y - 1} Z`));
  stroke(g, [x - w / 2 + 4, y - 5, x + 14, y - 5, x + 26, y - 11, x + 40, y - 6, x + w / 2 - 4, y - 5], "#c9b083", 1);
  stroke(g, [x + 46, y - 6, x + 46, y - 26], T.bone, 1.2);
  fill(g, poly([x + 46, y - 26, x + 36, y - 22, x + 46, y - 18]), T.cloth, T.clothDark, 0.8);
}
function dome(g: G) {
  const { x, w, h, y } = DOME;
  const p = new Path2D(`M${x - w / 2} ${y - 2} L${x - w / 2} ${y - h * 0.5} C${x - w / 2} ${y - h * 0.9} ${x - w * 0.26} ${y - h} ${x} ${y - h} C${x + w * 0.26} ${y - h} ${x + w / 2} ${y - h * 0.9} ${x + w / 2} ${y - h * 0.5} L${x + w / 2} ${y - 2}`);
  g.fillStyle = "rgba(196,216,222,.07)";
  g.fill(p);
  g.strokeStyle = "#a9b6ba";
  g.lineWidth = 1.7;
  g.stroke(p);
  g.strokeStyle = "rgba(240,248,250,.55)";
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(x - w / 2 + 7, y - 16);
  g.lineTo(x - w / 2 + 7, y - h * 0.5);
  g.quadraticCurveTo(x - w / 2 + 8, y - h * 0.78, x - w * 0.24, y - h * 0.91);
  g.stroke();
  for (let i = 0; i < 6; i++) stroke(g, [x + w / 2 - 5 - i * 2.2, y - 12, x + w / 2 - 5 - i * 2.2, y - h * 0.55 + i * 5], "rgba(200,214,218,.3)", 0.7);
  fill(g, disc(x, y - h - 4, 4.6), T.brass, T.joint, 1);
  fill(g, rect(x - 6, y - h - 1, 12, 4), T.brass, T.joint, 0.9);
}
/** An automaton hung to dry: brass skull, ribs of springs, a hand that opens alone. */
function automaton(g: G, x: number, y: number) {
  chain(g, x, y - 30, x, y);
  g.save();
  g.translate(x, y);
  fill(g, new Path2D("M-7 2 C-9 -1 -7 14 -4 16 L4 16 C7 14 9 -1 7 2 C5 -3 -5 -3 -7 2 Z"), T.brass, T.joint, 1.1);
  for (const s of [-1, 1]) fill(g, disc(s * 3.2, 7, 1.9), T.night, T.brassLit, 0.7);
  stroke(g, [-3, 13, 3, 13], T.joint, 1);
  for (let i = 0; i < 4; i++) stroke(g, [-1.500, 17 + i * 1.6, 1.500, 17.600 + i * 1.6], T.ironLit, 1);
  for (let i = 0; i < 5; i++) {
    g.strokeStyle = i % 2 ? T.brass : T.ironLit;
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(0, 28 + i * 5, 10 - i * 0.9, 3, 0, 0.3, Math.PI - 0.3);
    g.stroke();
  }
  stroke(g, [0, 24, 0, 56], "#6d6a74", 3);
  fill(g, disc(0, 58, 5.4), T.brass, T.joint, 1);
  for (const s of [-1, 1]) {
    fill(g, disc(s * 11, 26, 3.4), T.brass, T.joint, 0.9);
    stroke(g, [s * 11, 26, s * 15, 42, s * 13, 58], T.joint, 4);
    stroke(g, [s * 11, 26, s * 15, 42, s * 13, 58], "#6d6a74", 2.4);
    fill(g, disc(s * 15, 42, 2.6), T.brass, T.joint, 0.8);
    for (const k of [-2, 0, 2]) stroke(g, [s * 13, 58, s * 13 + k, 65], T.ironLit, 1);
    stroke(g, [s * 3, 60, s * 5, 78, s * 4, 94], T.joint, 4.4);
    stroke(g, [s * 3, 60, s * 5, 78, s * 4, 94], "#6d6a74", 2.8);
    fill(g, disc(s * 5, 78, 3), T.brass, T.joint, 0.8);
    fill(g, poly([s * 4 - 2, 94, s * 4 + s * 7, 97, s * 4 - 2, 98]), T.iron, T.ironLit, 0.7);
  }
  g.restore();
}
/** The work of the retort. */
const POT = { x: 205, y: Y - 90, r: 15 };

export const laboratory: RoomArt = {
  dim: 1,
  key: (s) => `${s.laboratory.brains}.${s.laboratory.records}`,
  back(g, s) {
    const lab = s.laboratory;
    backWall(g, 0, -600, 540, 270, 63, { row: 20, fill: "#33363a" });
    beams(g, 0, -600, 540, 70, 21);
    column(g, 112, -578, Y, 17);
    column(g, 470, -578, Y, 17);
    // An eye of glass on the west.
    fill(g, disc(56, -500, 41), T.stone, T.joint, 1.5);
    hatch(g, disc(56, -500, 41), [14, -542, 84, 84], { a: 0.8, gap: 3.2, w: 0.8 });
    hole(g, disc(56, -500, 31));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      stroke(g, [56 + Math.cos(a) * 9, -500 + Math.sin(a) * 9, 56 + Math.cos(a) * 31, -500 + Math.sin(a) * 31], T.iron, 3);
    }
    g.strokeStyle = T.iron;
    g.lineWidth = 3;
    g.stroke(disc(56, -500, 9));
    g.stroke(disc(56, -500, 21));
    g.strokeStyle = T.stoneLit;
    g.lineWidth = 1.2;
    g.stroke(disc(56, -500, 33));
    ladder(g, 150, Y, -640, { over: 0 });
    ladder(g, 498, Y, -330 - 34, { iron: true, over: 0 });
    if (lab.state === "sealed" || lab.state === "mute") {
      still(g);
      skirting(g, 0, Y, 474);
      return closed(g, "laboratory", 176, 460);
    }
    // Two shelves: brains on them, or the empty jars that wait.
    for (const y of [-476, -518]) {
      plank(g, 168, y, 170, 6, 3);
      for (const x of [176, 322]) fill(g, poly([x, y + 6, x + 8, y + 6, x + 4, y + 16]), T.iron, T.ironLit, 0.7);
    }
    const full = jars(lab.brains);
    const all = jars(12);
    all.forEach((j, i) => {
      const lit = i < full.length;
      if (!lit && i % 3 === 2) return skull(g, j.x, j.y - 1.5, 0.72, i % 2 ? 1 : -1);
      const w = lit ? 9.5 : 7;
      const h = lit ? 27 : 19;
      vessel(g, new Path2D(`M${j.x - w} ${j.y} L${j.x - w} ${j.y - h + 4} Q${j.x - w} ${j.y - h} ${j.x - w + 3} ${j.y - h} L${j.x + w - 3} ${j.y - h} Q${j.x + w} ${j.y - h} ${j.x + w} ${j.y - h + 4} L${j.x + w} ${j.y} Z`), [j.x - w, j.y - h, w * 2, h], lit ? 0.86 : 0.12, lit ? "#3e7a68" : "#6b6250");
      fill(g, rect(j.x - w + 1, j.y - h - 3.5, w * 2 - 2, 4), T.brass, T.joint, 0.8);
      if (lit) brain(g, j.x, j.y - 12, 1);
    });
    plan(g, 436, -556);
    automaton(g, 362, -552);
    still(g);
    arena(g);
    // A cup for each record held.
    for (let i = 0; i < Math.min(5, lab.records); i++) {
      const x = 306 - i * 11;
      fill(g, new Path2D(`M${x - 4} ${Y - 7} L${x + 4} ${Y - 7} L${x + 1.4} ${Y - 10} L${x + 1.4} ${Y - 15} C${x + 6} ${Y - 17} ${x + 5.500} ${Y - 22} ${x + 5.500} ${Y - 26} L${x - 5.500} ${Y - 26} C${x - 5.500} ${Y - 22} ${x - 6} ${Y - 17} ${x - 1.4} ${Y - 15} L${x - 1.4} ${Y - 10} Z`), T.brass, T.joint, 0.9);
      stroke(g, [x - 3.4, Y - 24, x - 2.6, Y - 18], T.brassLit, 1);
    }
    sconce(g, 126, -424);
    sconce(g, 456, -424);
    rubble(g, 20, 90, Y, 7, 3);
    // Barrel of coal, a coil of wire.
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = "#b4663e";
      g.lineWidth = 2;
      g.stroke(disc(60, Y - 5 - i * 4, 15 - i, 4));
    }
    skirting(g, 0, Y, 474);
    cobweb(g, 540, -588, -1, 44);
  },
  live(g, s, f) {
    const lab = s.laboratory;
    if (lab.state !== "open" && lab.state !== "bare") return;
    const hot = !!lab.training;
    // The flask over the oven: its liquid climbs with the training that runs.
    const level = hot ? 0.28 + 0.6 * clamp(lab.training!.progress) : 0.3;
    const p = FLASK(POT.x, POT.y + POT.r, POT.r);
    vessel(g, p, [POT.x - POT.r, POT.y - POT.r, POT.r * 2, POT.r * 2], level, hot ? LIQ : "#45695d");
    if (hot)
      within(g, p, () => {
        for (let i = 0; i < 9; i++) {
          const k = (f.t * (0.5 + (i % 3) * 0.17) + i * 0.21) % 1;
          g.strokeStyle = "rgba(230,255,244,.8)";
          g.lineWidth = 0.8;
          g.stroke(disc(POT.x + Math.sin(i * 5.1 + f.t) * 8, POT.y + POT.r - 2 - k * (POT.r * 2 - 2) * level, 1.2 + (i % 3) * 0.8));
        }
      });
    vessel(g, FLASK(250, Y - 45, 9), [240, Y - 66, 20, 21], hot ? 0.24 + 0.5 * lab.training!.progress : 0.2, hot ? LIQ : "#45695d");
    if (hot) {
      const k = (f.t * 0.9) % 1;
      g.fillStyle = LIQ;
      g.fill(disc(250, Y - 70 + k * k * 13, 1.5, 2));
    }
    // The trainees.
    const { x, w, y } = DOME;
    const n = lab.brains || hot ? Math.min(4, 1 + lab.brains) : 0;
    for (let i = 0; i < n; i++) {
      const v = 9 + i * 2.4;
      const span = w - 34;
      const q = (f.t * v + i * 41) % (span * 2);
      const px = x - span / 2 + (q < span ? q : span * 2 - q);
      const hill = Math.max(0, 1 - Math.abs(px - (x + 26)) / 13) * 6;
      const cheer = hot && i === 0 && Math.sin(f.t * 0.5) > 0.96;
      drawPerson(g, px, y - 5 - hill, 23, { pose: cheer ? "cheer" : hot ? "run" : "walk", t: f.t * (0.8 + i * 0.12), dir: q < span ? 1 : -1, cloak: TRAINEES[i], wise: hot ? lab.training!.progress : 0.8, seed: i });
    }
  },
  front(g, s) {
    if (s.laboratory.state === "open" || s.laboratory.state === "bare") dome(g);
  },
  glow(g, s, f) {
    const lab = s.laboratory;
    flames(g, [[126, -438], [456, -438]], 5, f.t);
    const k = flicker(f.t, 3);
    halo(g, 205, Y - 50, lab.training ? 40 : 18, WARM, 0.7 * k);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? "#ffcf8a" : "#ee8a3a";
      g.fill(disc(199 + i * 3, Y - 48 - Math.abs(Math.sin(f.t * 6 + i)) * 4, 1.8, 3));
    }
    if (lab.training) {
      halo(g, POT.x, POT.y, 54, VERDIGRIS, 0.55 + 0.1 * Math.sin(f.t * 2.4));
      halo(g, 250, Y - 54, 30, VERDIGRIS, 0.4);
    }
    // They think, each at its own pace.
    jars(lab.brains).forEach((j, i) => {
      const a = 0.5 + 0.5 * Math.sin(f.t * (0.7 + i * 0.13) + i * 2.1);
      halo(g, j.x, j.y - 13, 24, VERDIGRIS, 0.24 + 0.34 * a);
      if (a > 0.9) stroke(g, [j.x - 4, j.y - 15, j.x - 1, j.y - 18, j.x + 1, j.y - 13, j.x + 5, j.y - 16], `rgba(222,255,240,${(a - 0.9) * 9})`, 0.9);
    });
  },
  lights: (s, f) => [
    { x: 126, y: -436, r: 180, c: WARM, a: 0.8, flame: 5 },
    { x: 456, y: -436, r: 200, c: WARM, a: 0.85, flame: 8 },
    { x: 205, y: Y - 56, r: s.laboratory.training ? 170 : 90, c: s.laboratory.training ? VERDIGRIS : WARM, a: 0.6, flame: 2 },
    { x: 392, y: Y - 80, r: 120, c: COOL, a: 0.42 },
    ...(s.laboratory.brains ? [{ x: 184 + Math.min(5, s.laboratory.brains - 1) * 13, y: -490, r: 70 + 12 * s.laboratory.brains, c: VERDIGRIS, a: 0.45 }] : []),
    shaftLight(f.sky, 56, -470, Y, 0.8),
  ],
  named(s: Citadel): Named[] {
    const lab = s.laboratory;
    return [
      ...(lab.training ? [{ x: 210, y: Y - 128, r: 40, name: lab.training.name, say: "training", n: Math.round(lab.training.progress * 100) }] : []),
      ...(lab.brains ? [{ x: 392, y: Y - 150, r: 54, name: "", say: "brains", n: lab.brains, m: lab.records }] : []),
    ];
  },
};
