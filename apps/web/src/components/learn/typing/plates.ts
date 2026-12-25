import { GOLD, IRON, solid, type Metal } from "../../hall/hero";
import { disc, fill, hatch, poly, rect, stroke, within, type G } from "../../realm/sanctuary/pen";
import { drawKind, onWall } from "../languages/travel/kinds";
import type { Game } from "./plans";

/** What each challenge is, as a thing on a table: 320 by 200, like the exercises of the languages. */
const LINE = "#08080a";
const box: [number, number, number, number] = [0, 0, 320, 200];
const PAPER: Metal = { c: "#efe0ba", lit: "#fff9e6", dark: "#a08650" };
const WOOD: Metal = { c: "#7a4c2c", lit: "#cf9562", dark: "#331d10" };
const STONE: Metal = { c: "#5d6b86", lit: "#c3d0ea", dark: "#252d40" };
const at = (g: G, x: number, y: number, a: number, draw: () => void) => {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  draw();
  g.restore();
};
/** One card of the house: seen edge on, leaning. */
const leaf = (g: G, x: number, y: number, a: number, suit: string) =>
  at(g, x, y, a, () => {
    solid(g, rect(-9, -58, 18, 58), PAPER, { box: [-20, -70, 40, 80], cut: 4 });
    fill(g, poly([0, -40, 5, -31, 0, -22, -5, -31]), suit);
  });

const DRAW: Record<Exclude<Game, "dictation">, [readonly [string, string], (g: G) => void]> = {
  perfect: [
    ["#7a2238", "#2d0a14"],
    (g) => {
      const red = "#d7263c";
      for (const x of [104, 160, 216]) (leaf(g, x - 17, 186, 0.27, red), leaf(g, x + 17, 186, -0.27, LINE));
      for (const x of [132, 188]) solid(g, rect(x - 30, 122, 60, 8), PAPER, { box, cut: 3 });
      for (const x of [132, 188]) (leaf(g, x - 16, 122, 0.27, LINE), leaf(g, x + 16, 122, -0.27, red));
      solid(g, rect(130, 58, 60, 8), PAPER, { box, cut: 3 });
      leaf(g, 144, 58, 0.27, red);
      leaf(g, 176, 58, -0.27, LINE);
    },
  ],
  survival: [
    ["#1f5a68", "#0a252d"],
    (g) => {
      const glass = new Path2D("M118 34H202C202 74 172 86 168 100C172 114 202 126 202 166H118C118 126 148 114 152 100C148 86 118 74 118 34Z");
      fill(g, glass, "#cfe9f2", LINE, 3);
      within(g, glass, () => {
        fill(g, poly([110, 62, 210, 62, 168, 98, 152, 98]), "#e9b44a");
        fill(g, new Path2D("M112 168C130 138 190 138 208 168Z"), "#e9b44a", "#8a5a14", 2);
        stroke(g, [160, 96, 160, 150], "#e9b44a", 4);
        hatch(g, glass, box, { a: 0.8, gap: 7, w: 1.6, c: "#8a5a14", alpha: 0.35 });
        stroke(g, [128, 42, 132, 66, 146, 84], "#ffffff", 4);
      });
      for (const y of [20, 166]) solid(g, rect(100, y, 120, 15), GOLD, { box, cut: 5 });
      for (const x of [107, 205]) solid(g, rect(x, 35, 8, 131), GOLD, { box, cut: 3 });
    },
  ],
  ghost: [
    ["#453a86", "#17133a"],
    (g) => {
      const body = new Path2D("M104 184C96 96 112 26 164 26C216 26 230 96 220 184C210 170 202 170 194 184C186 170 176 170 168 184C160 170 150 170 142 184C134 170 114 170 104 184Z");
      g.shadowColor = "#a9c2ff";
      g.shadowBlur = 26;
      fill(g, body, "#e8eeff");
      g.shadowBlur = 0;
      solid(g, body, { c: "#e3eaff", lit: "#ffffff", dark: "#8b97d4" }, { box, cut: 16, gap: 5 });
      for (const x of [144, 182]) fill(g, disc(x, 82, 9, 14), LINE);
      fill(g, disc(163, 116, 9, 12), LINE);
      for (const [y, w] of [[60, 44], [96, 58], [132, 36]] as const) stroke(g, [84, y, 84 - w, y], "#a9b8f5", 4);
    },
  ],
  blind: [
    ["#5a2a58", "#1f0c20"],
    (g) => {
      const face = new Path2D("M92 60C92 22 228 22 228 60C230 122 206 184 160 188C114 184 90 122 92 60Z");
      solid(g, face, { c: "#e6cba2", lit: "#fff3dc", dark: "#a37b48" }, { box, cut: 15, gap: 5 });
      const band = new Path2D("M84 70C120 84 200 84 236 70L238 108C200 124 120 124 82 108Z");
      solid(g, band, { c: "#a51b32", lit: "#f06a7f", dark: "#4a0b16" }, { box, cut: 8 });
      fill(g, new Path2D("M236 78C258 66 276 80 284 66C284 96 262 96 238 96Z"), "#a51b32", LINE, 3);
      fill(g, new Path2D("M236 94C254 100 262 120 278 118C262 138 246 122 236 106Z"), "#7e1226", LINE, 3);
      stroke(g, [162, 122, 156, 142, 166, 144], LINE, 3);
      stroke(g, [144, 160, 160, 165, 178, 158], LINE, 3.6);
    },
  ],
  rhythm: [
    ["#8a4a1c", "#331708"],
    (g) => {
      const body = poly([134, 26, 186, 26, 220, 186, 100, 186]);
      solid(g, body, WOOD, { box, cut: 14 });
      fill(g, poly([142, 40, 178, 40, 196, 140, 124, 140]), "#f3e4bf", LINE, 3);
      for (let i = 0; i < 7; i++) stroke(g, [152 - i, 52 + i * 12, 168 + i, 52 + i * 12], "#8a6a34", 2.4);
      at(g, 160, 150, 0.42, () => {
        stroke(g, [0, 0, 0, -134], LINE, 7);
        stroke(g, [0, 0, 0, -134], "#d3d6e0", 3.4);
        solid(g, poly([-13, -100, 13, -100, 9, -78, -9, -78]), GOLD, { box: [-20, -120, 40, 60], cut: 5 });
      });
      solid(g, rect(112, 142, 96, 14), GOLD, { box, cut: 5 });
      solid(g, rect(92, 180, 136, 13), WOOD, { box, cut: 5 });
      for (const r of [92, 108]) {
        g.beginPath();
        g.arc(160, 150, r + 40, -1.02, -0.76);
        g.strokeStyle = "#f0cf8c";
        g.lineWidth = 3;
        g.stroke();
      }
    },
  ],
  climb: [
    ["#2a6a8e", "#0d2636"],
    (g) => {
      fill(g, disc(236, 48, 20), "#f7e3a6", LINE, 2.4);
      solid(g, poly([20, 206, 96, 104, 150, 206]), STONE, { box, cut: 18 });
      solid(g, poly([70, 206, 172, 36, 292, 206]), STONE, { box, cut: 34 });
      fill(g, poly([172, 36, 200, 76, 186, 72, 178, 88, 166, 72, 152, 80, 148, 76]), "#f4f8ff", LINE, 2.6);
      const way = [92, 194, 142, 176, 118, 156, 170, 140, 146, 118, 184, 106, 164, 88, 172, 42];
      stroke(g, way, LINE, 6);
      g.setLineDash([8, 6]);
      stroke(g, way, "#f0cf8c", 3.4);
      g.setLineDash([]);
      stroke(g, [172, 38, 172, 6], LINE, 6);
      fill(g, poly([174, 6, 208, 15, 174, 25]), "#d7263c", LINE, 2.6);
    },
  ],
  memory: [
    ["#1f5c4a", "#08241c"],
    (g) => {
      at(g, 130, 104, -0.12, () => {
        solid(g, rect(-52, -74, 104, 148), PAPER, { box: [-60, -90, 120, 180] });
        for (let i = 0; i < 9; i++) {
          g.globalAlpha = 1 - i / 9;
          stroke(g, [-38, -54 + i * 14, 38 - (i % 3) * 14, -54 + i * 14], "#5c4524", 5);
        }
        g.globalAlpha = 1;
      });
      // The letters which leave the page.
      g.font = "800 26px Archivo, sans-serif";
      g.textAlign = "center";
      ([["a", 196, 128, 1], ["e", 218, 98, 0.85], ["s", 240, 122, 0.7], ["i", 236, 68, 0.55], ["r", 264, 88, 0.42], ["n", 262, 44, 0.3]] as const).forEach(([c, x, y, o]) => {
        g.globalAlpha = o;
        g.strokeStyle = LINE;
        g.lineWidth = 5;
        g.strokeText(c, x, y);
        g.fillStyle = "#fbe7b4";
        g.fillText(c, x, y);
      });
      g.globalAlpha = 1;
    },
  ],
};
export const drawGame = (game: Game) => (game === "dictation" ? drawKind("dictation") : (g: G) => onWall(g, DRAW[game][0], DRAW[game][1]));

/* ---- The writing machine of the session, in 760 by 440, and its carriage in 640 by 92. ---- */
export const BODY_BOX = [0, 0, 760, 440] as const;
export const CARRIAGE_BOX = [0, 0, 640, 92] as const;
const ENAMEL: Metal = { c: "#7d1b2f", lit: "#ff8a9d", dark: "#390914" };
const RUBBER: Metal = { c: "#30323c", lit: "#9aa0b4", dark: "#101117" };
/** The end of the type bars, a half circle of them. */
export const BARS = 26;
export const barAt = (i: number): [number, number] => {
  const a = Math.PI * (0.06 + (0.88 * i) / (BARS - 1));
  return [380 - Math.cos(a) * 146, 66 + Math.sin(a) * 78];
};

export function drawCarriage(g: G) {
  const b: [number, number, number, number] = [0, 0, 640, 92];
  // The lever which brings it back.
  stroke(g, [44, 44, 18, 22, 6, 4], LINE, 11);
  stroke(g, [44, 44, 18, 22, 6, 4], "#d3d6e0", 5.5);
  for (const [x, w] of [[14, 24], [602, 24]] as const) {
    solid(g, rect(x, 24, w, 46), RUBBER, { box: b, cut: 6 });
    for (let y = 30; y < 68; y += 6) stroke(g, [x + 2, y, x + w - 2, y], LINE, 1.6);
  }
  solid(g, rect(36, 32, 16, 30), GOLD, { box: b, cut: 4 });
  solid(g, rect(588, 32, 16, 30), GOLD, { box: b, cut: 4 });
  solid(g, rect(50, 18, 540, 54), RUBBER, { box: b, cut: 12, a: 0, gap: 5 });
  stroke(g, [60, 28, 580, 28], "#c6cbe0", 3);
  // The rule and its two small wheels hold the sheet.
  stroke(g, [74, 38, 566, 38], LINE, 7);
  stroke(g, [74, 38, 566, 38], "#e6c987", 3.4);
  for (const x of [170, 470]) solid(g, disc(x, 38, 10), RUBBER, { box: b, cut: 4 });
  solid(g, rect(60, 72, 520, 14), IRON, { box: b, cut: 4 });
  for (let x = 72; x < 576; x += 10) stroke(g, [x, 74, x, x % 50 === 22 ? 83 : 79], LINE, 1.6);
}

export function drawMachine(g: G) {
  const b: [number, number, number, number] = [0, 0, 760, 440];
  for (const x of [66, 640]) solid(g, rect(x, 408, 54, 24), RUBBER, { box: b, cut: 8 });
  // The back, its shoulders, and the basket of the letters.
  const back = new Path2D("M112 40C112 16 132 10 160 10H600C628 10 648 16 648 40L668 196H92Z");
  solid(g, back, ENAMEL, { box: b, cut: 20, gap: 4 });
  const basket = new Path2D("M214 40H546C552 122 486 172 380 172C274 172 208 122 214 40Z");
  fill(g, basket, "#0b0a0e", LINE, 4);
  within(g, basket, () => {
    for (let i = 0; i < BARS; i++) {
      const [x, y] = barAt(i);
      stroke(g, [x, y, 380 + (x - 380) * 0.3, 40 + (y - 66) * 0.2], LINE, 6);
      stroke(g, [x, y, 380 + (x - 380) * 0.3, 40 + (y - 66) * 0.2], i % 2 ? "#8d93a8" : "#b9bfd4", 2.6);
      fill(g, disc(x, y, 5), "#d8b468", LINE, 1.6);
    }
  });
  g.strokeStyle = "#e6c987";
  g.lineWidth = 3;
  g.stroke(basket);
  // The two spools, and the ribbon between them.
  for (const s of [-1, 1]) {
    const x = 380 + s * 226;
    stroke(g, [x, 44, 380 + s * 120, 24, 380 + s * 26, 18], LINE, 13);
    stroke(g, [x, 44, 380 + s * 120, 24, 380 + s * 26, 18], "#d7263c", 7);
    solid(g, disc(x, 74, 46), IRON, { box: b, cut: 10 });
    fill(g, disc(x, 74, 33), "#141318", LINE, 3);
    for (let i = 0; i < 5; i++) stroke(g, [x, 74, x + Math.cos(i * 1.2566) * 32, 74 + Math.sin(i * 1.2566) * 32], "#c8a562", 5);
    fill(g, disc(x, 74, 9), "#fbe7b4", LINE, 2.6);
  }
  solid(g, rect(368, 10, 8, 26), IRON, { box: b, cut: 3 });
  solid(g, rect(384, 10, 8, 26), IRON, { box: b, cut: 3 });
  // The deck where the keys stand.
  const deck = new Path2D("M96 184H664L742 396C746 412 736 420 722 420H38C24 420 14 412 18 396Z");
  solid(g, deck, ENAMEL, { box: b, cut: 18, gap: 4 });
  const well = new Path2D("M116 206H644L708 392C710 400 706 404 698 404H62C54 404 50 400 52 392Z");
  fill(g, well, "#120d12", LINE, 4);
  within(g, well, () => hatch(g, well, b, { a: 0.7, gap: 7, w: 1.6, c: "#3a2630", alpha: 0.8 }));
  g.strokeStyle = "#e6c987";
  g.lineWidth = 2.6;
  g.stroke(well);
  solid(g, rect(306, 178, 148, 26), GOLD, { box: b, cut: 6 });
  g.fillStyle = "#2a1d0e";
  g.font = "800 17px Archivo, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("Nocturne", 380, 192);
}
