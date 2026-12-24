import { disc, fill, poly, rect, stroke, within, type G } from "../../realm/sanctuary/pen";
import { GOLD, IRON, LEATHER, solid, STEEL, type Metal } from "../hero";

/** A step is a weapon on the rack: the heavier the blow, the bigger the arm. Drawn lying, its point to the right. */
export const ARM_BOX = [0, -46, 440, 92] as const;
export const ARMS = ["dagger", "sword", "axe", "halberd", "zweihander"] as const;
export type Arm = (typeof ARMS)[number];
/** What each weighs when it is chosen by hand. */
export const WEIGHT: Record<Arm, number> = { dagger: 10, sword: 25, axe: 40, halberd: 60, zweihander: 100 };
export const armOf = (damage: number): Arm => (damage <= 14 ? "dagger" : damage <= 32 ? "sword" : damage <= 50 ? "axe" : damage <= 80 ? "halberd" : "zweihander");

const LINE = "#0a0a0c";
const box: [number, number, number, number] = [0, -60, 460, 120];
const WOOD: Metal = { c: "#6b4a33", lit: "#c4966c", dark: "#2c1c12" };
const BLADE: Metal = { c: "#9097a8", lit: "#ffffff", dark: "#3b3f4d" };
const o = (cut = 5) => ({ cut, gap: 3, line: 2.2, box });

function grip(g: G, x: number, w: number, h: number) {
  const p = rect(x, -h / 2, w, h);
  solid(g, p, LEATHER, o(2));
  within(g, p, () => {
    for (let i = x - 4; i < x + w + 8; i += 9) stroke(g, [i, h, i + 8, -h], "#1d110b", 2.6);
  });
}
const pommel = (g: G, x: number, r: number) => (solid(g, disc(x, 0, r), GOLD, o(4)), fill(g, disc(x, 0, r * 0.42), "#a01c31", LINE, 1.4), fill(g, disc(x - r * 0.12, -r * 0.14, r * 0.14), "#ffd6dc"));
/** A straight blade from x to `end`, with its groove. */
function blade(g: G, x: number, end: number, h: number) {
  const p = poly([x, -h / 2, end - h * 1.5, -h / 2.4, end, 0, end - h * 1.5, h / 2.4, x, h / 2]);
  solid(g, p, BLADE, { ...o(0), a: 0, gap: 3.2 });
  within(g, p, () => {
    g.fillStyle = "rgba(38,40,54,.42)";
    g.fillRect(x, 1, end - x, h);
    stroke(g, [x + 8, -0.5, end - (end - x) * 0.34, -0.5], "#2b2e3a", 2.6);
    stroke(g, [x, -h / 2 + 2.2, end - h * 1.5, -h / 2.4 + 2], "#fff", 1.6);
  });
}

export function drawArm(g: G, arm: Arm) {
  g.lineJoin = g.lineCap = "round";
  if (arm === "dagger") {
    pommel(g, 18, 10);
    grip(g, 26, 48, 13);
    solid(g, new Path2D("M74 -24 C84 -20 84 20 74 24 L88 24 C96 12 96 -12 88 -24Z"), GOLD, o());
    blade(g, 91, 208, 20);
  } else if (arm === "sword") {
    pommel(g, 18, 12);
    grip(g, 28, 62, 14);
    solid(g, new Path2D("M90 -34 C98 -22 96 -8 92 0 C96 8 98 22 90 34 L106 34 C108 14 108 -14 106 -34Z"), GOLD, o());
    blade(g, 107, 318, 24);
  } else if (arm === "axe") {
    const shaft = poly([8, -6, 300, -7, 300, 7, 8, 6]);
    solid(g, shaft, WOOD, o(1));
    grip(g, 16, 58, 15);
    const head = new Path2D("M242 -10 C240 -22 222 -34 206 -42 C236 -50 296 -50 324 -42 C308 -34 294 -22 292 -10Z");
    solid(g, head, STEEL, o());
    stroke(g, [210, -42.500, 320, -42.500], "#eef2ff", 3);
    solid(g, poly([246, 8, 288, 8, 280, 38, 267, 26, 254, 38]), STEEL, o());
    solid(g, rect(240, -13, 54, 26), IRON, o(2));
    for (const x of [252, 282]) fill(g, disc(x, 0, 3.4), "#e2cd9f", LINE, 1.4);
    solid(g, poly([298, -8, 326, 0, 298, 8]), IRON, o(2));
  } else if (arm === "halberd") {
    solid(g, poly([4, -5, 352, -6, 352, 6, 4, 5]), WOOD, o(1));
    for (const x of [70, 150]) solid(g, rect(x, -7.500, 9, 15), GOLD, o(1));
    solid(g, poly([336, -8, 356, -10, 432, 0, 356, 10, 336, 8]), BLADE, o(3));
    stroke(g, [350, 0, 424, 0], "#2b2e3a", 2);
    solid(g, new Path2D("M296 -8 C292 -24 284 -34 270 -42 C296 -46 336 -44 352 -30 C338 -26 332 -16 332 -8Z"), STEEL, o());
    solid(g, new Path2D("M300 8 C302 22 296 34 280 42 C306 42 326 30 328 8Z"), STEEL, o());
    solid(g, rect(292, -11, 46, 22), IRON, o(2));
    for (const x of [304, 326]) fill(g, disc(x, 0, 3), "#e2cd9f", LINE, 1.2);
    // The tuft under the iron.
    solid(g, poly([288, -10, 262, -15, 270, -4, 254, 1, 270, 5, 262, 16, 288, 10]), { c: "#8c1a2c", lit: "#e0647a", dark: "#3c0a14" }, o(2));
  } else {
    pommel(g, 18, 13);
    grip(g, 30, 92, 15);
    solid(g, new Path2D("M122 -44 C136 -30 128 -10 124 0 C128 10 136 30 122 44 L142 44 C146 16 146 -16 142 -44Z"), GOLD, o());
    solid(g, rect(142, -9, 34, 18), LEATHER, o(2));
    solid(g, new Path2D("M176 -15 C166 -26 160 -32 152 -34 C166 -38 182 -32 194 -16 L194 16 C182 32 166 38 152 34 C160 32 166 26 176 15Z"), STEEL, o());
    blade(g, 180, 432, 32);
    // What is written on it still burns.
    for (const [c, w] of [["#7a2c0c", 4.4], ["#ffb45a", 2]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      for (const d of ["M206 -7 V9 M206 -3 l8 6", "M226 -7 V9 M226 -7 l8 5 l-8 5", "M246 9 V-7 l9 16 V-7", "M268 -7 l9 16 M277 -7 l-9 16", "M290 9 V-7 M290 1 h8 M298 -7 V9"]) g.stroke(new Path2D(d));
    }
  }
}
