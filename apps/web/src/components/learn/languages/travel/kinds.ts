import { arch, disc, fill, hatch, poly, rect, stroke, within, type G } from "../../../realm/sanctuary/pen";
import { GOLD, IRON, solid, type Metal } from "../../../hall/hero";

/** What each exercise is, as a thing one takes along: drawn in 320 by 200. */
export const KIND_BOX = [0, 0, 320, 200] as const;
export type Kind = "cards" | "mistakes" | "reading" | "grammar" | "verbs" | "dictation" | "talk" | "dialogue" | "placement" | "surprise";
const LINE = "#08080a";
const PAPER: Metal = { c: "#efe0ba", lit: "#fff9e6", dark: "#a08650" };
const WOOD: Metal = { c: "#6b4730", lit: "#b98256", dark: "#2c1a10" };
const RED: Metal = { c: "#a51b32", lit: "#f06a7f", dark: "#4a0b16" };
const box: [number, number, number, number] = [0, 0, 320, 200];
const WALL: Record<Kind, [string, string]> = {
  cards: ["#1f3a68", "#0e1c38"],
  mistakes: ["#5a1c38", "#260c1a"],
  reading: ["#5c3b1c", "#26170a"],
  grammar: ["#1d5148", "#0b2621"],
  verbs: ["#463a86", "#1b1640"],
  dictation: ["#6b3f1a", "#2c1908"],
  talk: ["#702545", "#2e0d1c"],
  dialogue: ["#702545", "#2e0d1c"],
  placement: ["#205a72", "#0c2733"],
  surprise: ["#4b2a7a", "#1b0f33"],
};
const at = (g: G, x: number, y: number, a: number, draw: () => void) => {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  draw();
  g.restore();
};
function gear(g: G, x: number, y: number, r: number, n: number, m: Metal, a = 0) {
  const pts: number[] = [];
  for (let i = 0; i < n * 4; i++) {
    const q = a + (i / (n * 4)) * Math.PI * 2;
    const d = i % 4 < 2 ? r : r * 0.8;
    pts.push(x + Math.cos(q) * d, y + Math.sin(q) * d);
  }
  solid(g, poly(pts), m, { box, cut: 6 });
  fill(g, disc(x, y, r * 0.5), LINE);
  fill(g, disc(x, y, r * 0.24), m.lit, LINE, 2.4);
  for (let i = 0; i < 4; i++) stroke(g, [x, y, x + Math.cos(a + (i * Math.PI) / 2) * r * 0.6, y + Math.sin(a + (i * Math.PI) / 2) * r * 0.6], m.c, r * 0.13);
}
const words = (g: G, text: string, x: number, y: number, size: number, c: string) => {
  g.fillStyle = c;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${size}px Archivo, sans-serif`;
  g.fillText(text, x, y);
};
/** A die seen from a corner: three faces, each lit its own way. */
function die(g: G, x: number, y: number, r: number, a: number, m: Metal, faces: [number, number, number]) {
  const pips: Record<number, [number, number][]> = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
  const [w, h] = [r * 0.866, r * 0.5];
  at(g, x, y, a, () => {
    // Each face is a square laid by its two edges (u, v), from the shared corner in the middle.
    ([[-w, -h, w, -h, m.lit], [-w, -h, 0, r, m.c], [w, -h, 0, r, m.dark]] as const).forEach(([ux, uy, vx, vy, c], i) => {
      fill(g, poly([0, 0, ux, uy, ux + vx, uy + vy, vx, vy]), c, LINE, 4);
      for (const [p, q] of pips[faces[i]!]!) {
        const [s, t] = [0.5 + p * 0.26, 0.5 + q * 0.26];
        fill(g, disc(ux * s + vx * t, uy * s + vy * t, r * 0.085), i === 2 ? "#fff4d6" : LINE);
      }
    });
    stroke(g, [-w, -h + 3, -w, r - h - 3], "#fff9e6", 1.6);
  });
}
const DRAW: Record<Exclude<Kind, "dialogue">, (g: G) => void> = {
  cards(g) {
    for (const [a, c] of [[-0.3, "#d7263c"], [-0.08, "#2c5fa8"], [0.16, "#23776a"]] as const)
      at(g, 160 + a * 150, 190, a, () => {
        solid(g, rect(-44, -142, 88, 128), PAPER, { box: [-60, -160, 120, 160] });
        fill(g, rect(-34, -132, 68, 40), c, LINE, 2);
        for (let i = 0; i < 4; i++) stroke(g, [-32, -78 + i * 13, 30 - (i % 2) * 16, -78 + i * 13], "#a08650", 3);
      });
  },
  mistakes(g) {
    solid(g, disc(160, 92, 66, 74), GOLD, { box });
    const glass = disc(160, 92, 52, 60);
    fill(g, glass, "#a9d4ec", LINE, 3);
    within(g, glass, () => {
      hatch(g, glass, box, { a: 0.8, gap: 9, w: 3, c: "#e8f6ff", alpha: 0.6 });
      for (const p of [[170, 30, 150, 78, 176, 100, 158, 156], [150, 78, 104, 66], [176, 100, 216, 84], [160, 118, 112, 138], [176, 100, 206, 138]]) (stroke(g, p, LINE, 4.4), stroke(g, p.map((v) => v + 1.5), "#ffffff", 1.6));
    });
    solid(g, poly([150, 162, 170, 162, 176, 198, 144, 198]), GOLD, { box, cut: 4 });
  },
  reading(g) {
    solid(g, new Path2D("M52 172L60 60C94 44 132 50 160 68C188 50 226 44 260 60L268 172C228 158 188 162 160 180C132 162 92 158 52 172Z"), RED, { box });
    for (const s of [-1, 1]) {
      const p = new Path2D(`M160 170C${160 + s * 28} 150 ${160 + s * 64} 146 ${160 + s * 98} 156L${160 + s * 92} 54C${160 + s * 62} 42 ${160 + s * 26} 48 160 64Z`);
      fill(g, p, s < 0 ? "#fbf0d2" : "#e2d2a8", LINE, 2.4);
      for (let i = 0; i < 6; i++) stroke(g, [160 + s * 18, 78 + i * 13, 160 + s * (78 - (i % 3) * 12), 71 + i * 13], "#a08650", 2.6);
    }
    fill(g, poly([154, 62, 170, 62, 170, 196, 162, 184, 154, 196]), "#d7a848", LINE, 2);
  },
  grammar(g) {
    gear(g, 122, 112, 66, 12, GOLD, 0.1);
    gear(g, 218, 74, 42, 9, IRON, 0.22);
    gear(g, 224, 154, 34, 8, RED, 0);
  },
  verbs(g) {
    // A wheel with its persons round it.
    solid(g, disc(160, 104, 84), WOOD, { box });
    fill(g, disc(160, 104, 68), "#2a1c12", LINE, 3);
    const c = ["#d7263c", "#e0a03c", "#23776a", "#2c5fa8", "#7a5bd0", "#c2567f"];
    c.forEach((k, i) => {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const p = new Path2D();
      p.moveTo(160, 104);
      p.arc(160, 104, 66, a, a + Math.PI / 3);
      p.closePath();
      fill(g, p, k, LINE, 2.6);
      words(g, String(i + 1), 160 + Math.cos(a + Math.PI / 6) * 44, 104 + Math.sin(a + Math.PI / 6) * 44, 24, "#fff8e8");
    });
    solid(g, disc(160, 104, 15), GOLD, { box, cut: 4 });
    solid(g, poly([148, 4, 172, 4, 160, 38]), GOLD, { box, cut: 3 });
  },
  dictation(g) {
    // The horn of a gramophone.
    solid(g, rect(74, 150, 150, 36), WOOD, { box });
    solid(g, disc(148, 148, 62, 11), IRON, { box, cut: 4 });
    solid(g, new Path2D("M120 142C104 100 126 84 156 82L176 98C150 100 136 112 140 142Z"), GOLD, { box });
    solid(g, new Path2D("M154 84C196 78 214 46 226 10L286 92C250 88 206 98 176 104Z"), GOLD, { box });
    g.save();
    g.translate(256, 51);
    g.rotate(0.94);
    solid(g, disc(0, 0, 53, 20), GOLD, { box: [-80, -60, 160, 120] });
    fill(g, disc(0, 0, 42, 13), "#3a2810", LINE, 3);
    g.restore();
    for (const [x, y] of [[60, 40], [92, 74], [40, 86]] as const) (fill(g, disc(x, y, 9, 7), "#fff0c4", LINE, 2), stroke(g, [x + 8, y, x + 8, y - 30, x + 20, y - 24], "#fff0c4", 3.4));
  },
  talk(g) {
    const bubble = (x: number, y: number, w: number, h: number, c: string, s: number) => fill(g, new Path2D(`M${x} ${y + 16}Q${x} ${y} ${x + 16} ${y}H${x + w - 16}Q${x + w} ${y} ${x + w} ${y + 16}V${y + h - 16}Q${x + w} ${y + h} ${x + w - 16} ${y + h}H${x + w / 2 + 14}L${x + w / 2 + s * 34} ${y + h + 32}L${x + w / 2 - 14} ${y + h}H${x + 16}Q${x} ${y + h} ${x} ${y + h - 16}Z`), c, LINE, 4);
    bubble(30, 24, 148, 86, "#f4e8cd", -1);
    bubble(146, 78, 146, 80, "#d7263c", 1);
    words(g, "?", 104, 69, 58, "#7c1424");
    for (let i = 0; i < 3; i++) stroke(g, [172, 100 + i * 18, 262 - i * 20, 100 + i * 18], "#ffe3e6", 6);
  },
  surprise(g) {
    die(g, 122, 100, 70, -0.16, PAPER, [5, 3, 1]);
    die(g, 232, 132, 46, 0.3, RED, [2, 6, 3]);
  },
  placement(g) {
    // A stair with its flag.
    ["A1", "A2", "B1", "B2", "C1"].forEach((l, i) => {
      const x = 34 + i * 50;
      const y = 164 - i * 27;
      solid(g, rect(x, y, 50, 200 - y), { c: "#7d7894", lit: "#cfc9e6", dark: "#2c2840" }, { box, cut: 5 });
      words(g, l, x + 25, y + 20, 17, "#17142a");
    });
    stroke(g, [262, 58, 262, 4], LINE, 7);
    stroke(g, [262, 58, 262, 4], "#d8b468", 3.6);
    fill(g, poly([264, 6, 312, 16, 264, 32]), "#d7263c", LINE, 3);
  },
};
/** The wall and its niche behind any plate, then what stands in it. */
export function onWall(g: G, [a, b]: readonly [string, string], draw: (g: G) => void) {
  const l = g.createRadialGradient(160, 80, 10, 160, 100, 210);
  l.addColorStop(0, a);
  l.addColorStop(1, b);
  g.fillStyle = l;
  g.fillRect(0, 0, 320, 200);
  const niche = arch(40, 230, 240, 222, 0.6);
  within(g, niche, () => hatch(g, niche, [40, 0, 240, 230], { a: 0.8, gap: 8, w: 2, c: b, alpha: 0.6 }));
  g.lineJoin = "round";
  draw(g);
}
export const drawKind = (kind: Kind) => (g: G) => onWall(g, WALL[kind], DRAW[kind === "dialogue" ? "talk" : kind]);
