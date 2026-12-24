import type { RpgStat } from "@nocturne/shared";
import { disc, fill, hatch, poly, rect, stroke, within, type G } from "../realm/sanctuary/pen";
import { ageOf } from "../realm/creatures/beasts/ages";

/**
 * The one who stands in the hall. Each piece they wear is forged by an attribute, and there are five of
 * each (the ages of the beasts): the head by arcana, the blade and the hands by the forge, the plates by
 * dominion, the cape and the heart by vitality. Feet at y 0, about 500 units high, 150 on each side.
 */
export type Kit = Record<RpgStat, number>;
export const kitOf = (stats: Record<RpgStat, number>): Kit => ({ arcana: ageOf(stats.arcana).stage, forge: ageOf(stats.forge).stage, dominion: ageOf(stats.dominion).stage, vitality: ageOf(stats.vitality).stage });
export const HERO_BOX = [-170, -548, 340, 560] as const;
/** Where each piece can be touched: x, y, half-width, half-height, on the right of the axis for the blade. */
export const PARTS: Record<RpgStat, readonly [number, number, number, number]> = { arcana: [0, -444, 44, 54], dominion: [0, -338, 82, 44], forge: [0, -150, 40, 122], vitality: [84, -170, 34, 130] };

const LINE = "#0a0a0c";
export interface Metal {
  c: string;
  lit: string;
  dark: string;
  trim?: string;
}
export const CLOTH: Metal = { c: "#4a4139", lit: "#94826f", dark: "#231e1a" };
export const LEATHER: Metal = { c: "#684733", lit: "#c0906a", dark: "#2f1f16" };
export const IRON: Metal = { c: "#6c6e79", lit: "#d3d6e0", dark: "#2b2c34" };
export const STEEL: Metal = { c: "#4a4d5a", lit: "#c2c8da", dark: "#1b1c24", trim: "#c8a562" };
export const NIGHT: Metal = { c: "#26272f", lit: "#8f97b0", dark: "#0c0c11", trim: "#edcd84" };
const METALS = [CLOTH, LEATHER, IRON, STEEL, NIGHT] as const;
export const GOLD: Metal = { c: "#b48f4c", lit: "#fbe7b4", dark: "#543d18" };

const flip = (p: Path2D) => {
  const q = new Path2D();
  q.addPath(p, new DOMMatrix([-1, 0, 0, 1, 0, 0]));
  return q;
};
const moved = (p: Path2D, dx: number, dy: number) => {
  const q = new Path2D();
  q.addPath(p, new DOMMatrix([1, 0, 0, 1, dx, dy]));
  return q;
};
/** A volume cut in one matter: light on its upper left edge, cuts on its other side. */
export function solid(g: G, p: Path2D, m: Metal, o: { cut?: number; line?: number; gap?: number; a?: number; box?: [number, number, number, number] } = {}) {
  fill(g, p, m.c);
  const box = o.box ?? [-190, -560, 380, 580];
  within(g, p, () => {
    within(g, moved(p, o.cut ?? 9, 3), () => hatch(g, p, box, { a: o.a ?? 0.95, gap: o.gap ?? 3, w: 1.1, c: m.dark, alpha: 0.85 }));
    g.lineJoin = "round";
    g.strokeStyle = m.dark;
    g.lineWidth = 7;
    g.stroke(moved(p, -2.6, -2.6));
    g.strokeStyle = m.lit;
    g.lineWidth = 2.2;
    g.stroke(moved(p, 2, 2));
  });
  g.lineJoin = "round";
  g.strokeStyle = LINE;
  g.lineWidth = o.line ?? 2.2;
  g.stroke(p);
}
const both = (g: G, p: Path2D, m: Metal, o?: Parameters<typeof solid>[3]) => (solid(g, flip(p), m, o), solid(g, p, m, o));
const trim = (g: G, p: Path2D, c: string | undefined, w = 2.4) => {
  if (!c) return;
  for (const q of [p, flip(p)]) {
    g.lineCap = "round";
    g.strokeStyle = LINE;
    g.lineWidth = w + 1.8;
    g.stroke(q);
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke(q);
  }
};
const P = (d: string) => new Path2D(d);
const rivet = (g: G, x: number, y: number, c = "#e2cd9f", r = 2.2) => (fill(g, disc(x, y, r), c, LINE, 1), fill(g, disc(x - 0.7, y - 0.7, r * 0.35), "#fff"));

/** The folds of a cloth: long strokes from the shoulder to the hem, dark then lit. */
function folds(g: G, p: Path2D, list: readonly (readonly [number, number, number, number])[], dark: string, lit: string) {
  within(g, p, () => {
    for (const [x0, y0, x1, y1] of list) {
      const q = P(`M${x0} ${y0} C${x0 + (x1 - x0) * 0.2} ${y0 + (y1 - y0) * 0.4} ${x1 - (x1 - x0) * 0.1} ${y0 + (y1 - y0) * 0.6} ${x1} ${y1}`);
      g.strokeStyle = dark;
      g.lineWidth = 7;
      g.stroke(q);
      g.strokeStyle = lit;
      g.lineWidth = 1.6;
      g.stroke(moved(q, -4.2, 0));
    }
  });
}

function cape(g: G, v: number) {
  const w = 92 + v * 12;
  const c = ["#3a3432", "#40282a", "#7c1628", "#9c1c33", "#a81f38"][v]!;
  const dark = ["#1b1817", "#1b0f11", "#38080f", "#450a15", "#4a0b17"][v]!;
  const lit = ["#7e736d", "#8a5a5c", "#d14a60", "#e8687c", "#f07f90"][v]!;
  const low = v === 0 ? -64 : v === 1 ? -26 : -4;
  const hem = v === 0 ? `L${w} ${low} L${w - 13} ${low - 26} L${w - 24} ${low + 12} L${w - 42} ${low - 18} L${w - 56} ${low + 20} L20 ${low - 8} L0 ${low + 8} L-22 ${low - 14} L${56 - w} ${low + 16} L${42 - w} ${low - 22} L${24 - w} ${low + 10} L${12 - w} ${low - 20} L${-w} ${low - 2}` : `L${w} ${low} C${w - 22} ${low + 9} ${w - 40} ${low - 6} ${w - 58} ${low + 5} C20 ${low + 9} -20 ${low + 9} ${58 - w} ${low + 5} C${40 - w} ${low - 6} ${22 - w} ${low + 9} ${-w} ${low}`;
  // The outline is closed by hand: down the left, along the hem, up the right.
  const q = P(`M20 -398 C54 -396 78 -376 84 -340 C92 -250 ${w - 2} -130 ${w} ${low} ${hem.slice(hem.indexOf(" ", hem.indexOf(" ") + 1) + 1)} C${-w + 2} -130 -92 -250 -84 -340 C-78 -376 -54 -396 -20 -398 Z`);
  fill(g, q, c);
  folds(g, q, [[-60, -390, -w * 0.88, 0], [-46, -390, -w * 0.62, 0], [-30, -390, -w * 0.34, 0], [30, -390, w * 0.3, 0], [48, -390, w * 0.58, 0], [66, -386, w * 0.84, 0]], dark, lit);
  within(g, q, () => {
    hatch(g, rect(30, -400, 150, 420), [30, -400, 150, 420], { a: 1.5, gap: 4, w: 1, c: dark, alpha: 0.7 });
    if (v >= 3) {
      // A border of gold, and moons sown along it.
      g.strokeStyle = LINE;
      g.lineWidth = 17;
      g.stroke(q);
      g.strokeStyle = "#c8a562";
      g.lineWidth = 12;
      g.stroke(q);
      g.strokeStyle = "#7a5a26";
      g.lineWidth = 6;
      g.stroke(q);
    }
  });
  g.strokeStyle = LINE;
  g.lineWidth = 2.4;
  g.stroke(q);
}

function legs(g: G, d: number) {
  const m = METALS[d]!;
  const cloth: Metal = { c: "#2f2c31", lit: "#6f6a72", dark: "#141216" };
  both(g, P("M6 -236 L42 -236 C48 -190 46 -150 42 -120 L14 -120 C10 -160 8 -200 6 -236 Z"), cloth, { cut: 14 });
  both(g, P("M12 -122 H43 C46 -90 42 -56 38 -24 H16 C12 -56 10 -90 12 -122 Z"), d >= 2 ? m : LEATHER, { cut: 12 });
  both(g, P("M14 -30 H40 C46 -20 58 -10 58 0 H8 C8 -12 10 -20 14 -30 Z"), d >= 2 ? m : LEATHER, { cut: 14 });
  if (d >= 2) {
    both(g, P("M10 -126 C14 -142 40 -142 46 -126 L42 -108 L28 -100 L14 -108 Z"), m, { cut: 12 });
    for (const y of [-20, -11]) trim(g, P(`M${14 - y * 0.05} ${y} Q32 ${y - 6} ${46 - y * 0.1 + (y > -15 ? 6 : 0)} ${y}`), m.dark, 1.4);
    trim(g, P("M28 -98 V-32"), m.trim ?? m.lit, 1.4);
    if (m.trim) trim(g, P("M12 -124 Q28 -138 44 -124"), m.trim, 2);
  } else for (const y of [-104, -86, -68, -50]) trim(g, P(`M13 ${y} L41 ${y + 9}`), "#2b1c14", 2);
}

function torso(g: G, d: number, v: number) {
  const m = METALS[d]!;
  // The tabard, under the belt.
  const tab = P("M-25 -240 H25 L31 -104 L0 -84 L-31 -104 Z");
  const red: Metal = v >= 2 ? { c: "#8c1a2c", lit: "#e0647a", dark: "#430a15" } : { c: "#54292c", lit: "#a06a6b", dark: "#271114" };
  solid(g, tab, red, { cut: 22, gap: 4 });
  if (d >= 1) trim(g, P("M22 -238 L27 -106 L0 -89"), d >= 3 ? "#c8a562" : "#8f7a55", 1.8);
  if (d >= 2) {
    // Tassets: plates over the thighs.
    for (const k of [0, 1, 2].slice(0, d - 1)) both(g, P(`M${16 + k * 2} ${-238 + k * 19} L${48 + k * 3} ${-240 + k * 19} L${54 + k * 3} ${-212 + k * 19} L${24 + k * 2} ${-206 + k * 19} Z`), m, { cut: 16 });
    if (m.trim) trim(g, P(`M24 ${-206 + (d - 2) * 19} L${54 + (d - 2) * 3} ${-212 + (d - 2) * 19}`), m.trim, 2);
  }
  const chest = P("M-56 -376 C-64 -334 -52 -282 -42 -238 H42 C52 -282 64 -334 56 -376 C34 -392 -34 -392 -56 -376 Z");
  solid(g, chest, m, { cut: 46, gap: 3.4 });
  within(g, chest, () => {
    if (d === 0) for (const y of [-352, -330, -308, -286, -264]) (stroke(g, [-7, y, 7, y - 9], "#cdbfa8", 1.8), stroke(g, [7, y, -7, y - 9], "#cdbfa8", 1.8));
    if (d === 1) for (let j = 0; j < 7; j++) for (let i = -3; i <= 3; i++) rivet(g, i * 15 + (j % 2 ? 7 : 0), -364 + j * 19, "#c9a877", 2);
    if (d >= 2) {
      // The ridge of the breastplate and its ribs, gathered at the waist.
      stroke(g, [0, -388, 0, -238], m.dark, 3);
      stroke(g, [-2.4, -388, -2.4, -238], m.lit, 1.6);
      for (const s of [-1, 1]) for (let i = 1; i <= (d >= 3 ? 4 : 2); i++) {
        const q = P(`M${s * i * 11} -374 C${s * i * 13} -320 ${s * i * 9} -280 ${s * i * 5} -240`);
        g.strokeStyle = m.dark;
        g.lineWidth = 2.6;
        g.stroke(q);
        g.strokeStyle = m.lit;
        g.lineWidth = 1;
        g.stroke(moved(q, -2, 0));
      }
    }
  });
  if (m.trim) (trim(g, P("M0 -372 C20 -373 38 -378 52 -372"), m.trim, 2.6), trim(g, P("M0 -262 C18 -262 32 -266 46 -262"), m.trim, 2));
  // The belt.
  solid(g, rect(-45, -250, 90, 15), d >= 3 ? { ...LEATHER, c: "#3a2620" } : LEATHER, { cut: 40 });
  fill(g, rect(-11, -253, 22, 21), GOLD.c, LINE, 2);
  fill(g, rect(-5.500, -247.500, 11, 10), "#2f1f16", LINE, 1.2);
  stroke(g, [-10, -252, 10, -252], GOLD.lit, 1.4);
}

function shoulders(g: G, d: number) {
  const m = METALS[d]!;
  if (d === 0) return both(g, P("M34 -388 C62 -392 84 -372 86 -334 L54 -340 C52 -362 46 -376 34 -388 Z"), CLOTH, { cut: 16 });
  const n = Math.min(3, d);
  for (let k = n - 1; k >= 0; k--) both(g, P(`M${44 + k * 5} ${-352 + k * 17} C${58 + k * 3} ${-364 + k * 14} ${92 + k * 2 + d * 2} ${-360 + k * 14} ${98 + k * 1.5 + d * 3} ${-326 + k * 16} L${90 + d * 2} ${-314 + k * 16} C${80} ${-334 + k * 16} 62 ${-340 + k * 16} ${50 + k * 4} ${-332 + k * 17} Z`), m, { cut: 18 });
  const cap = P(`M36 -378 C46 -${398 + d * 3} 84 -${400 + d * 4} ${96 + d * 4} -352 C82 -364 58 -362 46 -346 C42 -356 38 -368 36 -378 Z`);
  both(g, cap, m, { cut: 22 });
  trim(g, P(`M47 -347 C58 -362 82 -364 ${95 + d * 4} -353`), m.trim ?? (d === 1 ? "#c9a877" : undefined), 2.6);
  for (const s of [-1, 1]) for (const [x, y] of [[56, -372], [74, -374]] as const) rivet(g, s * x, y, m.trim ?? "#d9d4c8", 2.4);
  // The last one carries a tower: its crenels stand on the shoulder.
  if (d === 4) both(g, P("M50 -388 L48 -414 H56 V-407 H63 V-416 H71 V-407 H78 V-412 H86 L88 -382 C76 -394 62 -396 50 -388 Z"), GOLD, { cut: 16 });
}
function arms(g: G, d: number, f: number) {
  const sleeve: Metal = d >= 2 ? METALS[d]! : { c: "#3a3539", lit: "#857d86", dark: "#19161a" };
  const hand = METALS[f]!;
  both(g, P("M58 -350 C80 -352 92 -330 94 -300 L92 -272 L68 -272 C66 -300 62 -326 58 -350 Z"), sleeve, { cut: 14 });
  both(g, P("M94 -292 C98 -276 90 -258 78 -254 L22 -240 L16 -262 L66 -282 C74 -292 86 -298 94 -292 Z"), sleeve, { cut: 6, a: 0.3 });
  // Vambraces of the forge.
  both(g, P("M70 -284 L78 -256 L24 -240 L15 -264 Z"), hand, { cut: 6, a: 0.3 });
  if (f >= 2) (both(g, P("M80 -300 L100 -290 L96 -262 L78 -258 L70 -278 Z"), hand, { cut: 10 }), trim(g, P("M72 -281 L79 -258"), hand.trim ?? hand.lit, 2));
  if (f >= 3) trim(g, P("M22 -262 L28 -242"), hand.trim, 2.4);
}
function hands(g: G, f: number) {
  const m = f === 0 ? { c: "#a98a6e", lit: "#e8cdae", dark: "#5b4431" } : METALS[f]!;
  for (const [s, y] of [[-1, -248], [1, -262]] as const) {
    const p = P(`M${s * 24} ${y - 9} C${s * 14} ${y - 17} ${-s * 9} ${y - 15} ${-s * 13} ${y - 6} C${-s * 15} ${y + 3} ${-s * 9} ${y + 10} ${s * 2} ${y + 11} L${s * 24} ${y + 11} Z`);
    solid(g, p, m, { cut: 10, gap: 2.4 });
    for (let k = 0; k < 4; k++) stroke(g, [-s * 11 + s * k * 6.4, y - 8, -s * 12 + s * k * 6.4, y + 7], m.dark, 1.6);
    if (f >= 2) for (let k = 0; k < 3; k++) rivet(g, -s * 8 + s * k * 7, y - 9, m.trim ?? m.lit, 1.7);
  }
}
function blade(g: G, f: number) {
  if (f === 0) {
    solid(g, poly([-5, 4, 5, 4, 4, -352, -4, -356]), LEATHER, { cut: 4 });
    for (const y of [-330, -210, -60]) (stroke(g, [-5, y, 5, y - 5], "#d9c9a8", 2), stroke(g, [-5, y + 6, 5, y + 1], "#d9c9a8", 2));
    return;
  }
  const w = 9 + f * 2.6;
  const from = -224;
  const to = f === 1 ? -44 : -2;
  const b = poly([-w, from, w, from, w * 0.8, to - 34, 0, to, -w * 0.8, to - 34]);
  if (f === 4) {
    const l = g.createRadialGradient(0, -110, 4, 0, -110, 130);
    l.addColorStop(0, "rgba(255,150,60,.5)");
    l.addColorStop(1, "rgba(255,120,40,0)");
    g.fillStyle = l;
    g.fillRect(-90, -240, 180, 250);
  }
  fill(g, b, f === 4 ? "#3a3c48" : "#8d919d");
  within(g, b, () => {
    fill(g, poly([0, from, w, from, w, to, 0, to]), f === 4 ? "#1f2029" : "#565a66");
    hatch(g, rect(0, from, w, 230), [0, from, w, 230], { a: 0.9, gap: 3.4, w: 0.9, c: "#22242b" });
    stroke(g, [-w + 2, from, -w * 0.8 + 2, to - 34, 0, to], "#fbfbff", 2.4);
    stroke(g, [0, from, 0, to - 12], "#e8ebf4", 1.4);
    if (f >= 2) (stroke(g, [-2.4, from, -2.4, to - 70], "#30323b", 3), stroke(g, [-4.4, from, -4.4, to - 70], "#d9dce6", 1));
  });
  g.strokeStyle = LINE;
  g.lineWidth = 2.4;
  g.stroke(b);
  if (f >= 3) {
    // Runes cut in the steel; hot on the last one.
    const c = f === 4 ? "#ffb65c" : "#c8a562";
    for (let k = 0; k < 7; k++) {
      const y = -204 + k * 21;
      const s = [[0, 0, 0, 12, 4, 8], [-3, 0, 3, 6, -3, 12], [0, 0, 0, 12], [-3, 12, 0, 0, 3, 12], [-3, 0, 3, 0, -3, 12, 3, 12], [0, 12, 0, 4, 4, 0], [-3, 2, 3, 10]][k]!;
      stroke(g, s.map((v, i) => (i % 2 ? v + y : v)), f === 4 ? "#8a2c10" : "#1b1c24", 4);
      stroke(g, s.map((v, i) => (i % 2 ? v + y : v)), c, 1.9);
    }
  }
  if (f === 4)
    for (const [x, y, h] of [[-15, -40, 40], [16, -70, 46], [-18, -110, 34], [19, -140, 38], [-15, -180, 30], [12, -26, 30]] as const) {
      const q = P(`M${x} ${y} C${x - 9} ${y - h * 0.4} ${x + 3} ${y - h * 0.5} ${x - 1} ${y - h} C${x + 12} ${y - h * 0.6} ${x + 11} ${y - h * 0.2} ${x} ${y} Z`);
      fill(g, q, "#ee7a2c", "#5a1c0a", 1.4);
      fill(g, P(`M${x} ${y - 3} C${x - 4} ${y - h * 0.3} ${x + 2} ${y - h * 0.4} ${x + 1} ${y - h * 0.62} C${x + 7} ${y - h * 0.4} ${x + 6} ${y - h * 0.2} ${x} ${y - 3} Z`), "#ffdf96");
    }
  const guard = 26 + f * 6;
  solid(g, P(`M${-guard} -226 L${-guard - 3} -236 L-9 -232 H9 L${guard + 3} -236 L${guard} -226 L9 -218 H-9 Z`), f >= 3 ? GOLD : IRON, { cut: guard });
  for (const s of [-1, 1]) solid(g, disc(s * guard, -231, 5 + f * 0.5), f >= 3 ? GOLD : IRON, { cut: 4 });
  solid(g, disc(0, -286, 8 + f * 0.8), f >= 3 ? GOLD : IRON, { cut: 5 });
  if (f >= 3) fill(g, disc(0, -286, 4), "#d7263d", LINE, 1.2);
}

function head(g: G, a: number, v: number) {
  const hood: Metal = [{ c: "#4b443e", lit: "#9c8d7d", dark: "#221e1b" }, { c: "#3d3a45", lit: "#8e8a9c", dark: "#1a181f" }, { c: "#2f3040", lit: "#8088a8", dark: "#13131b" }, { c: "#2f3040", lit: "#8088a8", dark: "#13131b" }, { c: "#23243a", lit: "#8b97c8", dark: "#0d0d18" }][a]!;
  if (a === 4) {
    // The halo: a ring of fine rays behind the head.
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 2;
      const r = i % 5 === 0 ? 84 : i % 2 ? 66 : 73;
      stroke(g, [Math.cos(t) * 54, -444 + Math.sin(t) * 54, Math.cos(t) * r, -444 + Math.sin(t) * r], i % 5 === 0 ? "#edcd84" : "#8f7a55", i % 5 === 0 ? 2 : 1.1);
    }
  }
  const out = P("M-42 -384 C-54 -430 -40 -486 0 -502 C40 -486 54 -430 42 -384 C24 -372 -24 -372 -42 -384 Z");
  solid(g, out, hood, { cut: 40, gap: 3.6 });
  within(g, out, () => {
    for (const s of [-1, 1]) {
      const q = P(`M${s * 5} -498 C${s * 36} -470 ${s * 40} -420 ${s * 30} -380`);
      g.strokeStyle = hood.dark;
      g.lineWidth = 3;
      g.stroke(q);
      g.strokeStyle = hood.lit;
      g.lineWidth = 1.2;
      g.stroke(moved(q, -2.6, 0));
    }
  });
  const face = P("M-25 -394 C-32 -436 -22 -468 0 -476 C22 -468 32 -436 25 -394 C12 -386 -12 -386 -25 -394 Z");
  fill(g, face, "#050506", LINE, 2.4);
  const glow = a >= 3 ? "#ffd27a" : a >= 1 ? "#b9c6ec" : "#f2ede3";
  if (a >= 2) {
    // Bone, then steel: the mask, and the closed helm.
    const m: Metal = a === 2 ? { c: "#d6cbb5", lit: "#fffaf0", dark: "#7d725f" } : a === 3 ? STEEL : NIGHT;
    const mask = a === 2 ? P("M-20 -456 C-12 -466 12 -466 20 -456 C26 -432 16 -406 0 -392 C-16 -406 -26 -432 -20 -456 Z") : P("M-25 -458 C-14 -474 14 -474 25 -458 C31 -428 22 -400 0 -380 C-22 -400 -31 -428 -25 -458 Z");
    solid(g, mask, m, { cut: 20, gap: 2.8 });
    for (const s of [-1, 1]) {
      const eye = a === 2 ? P(`M${s * 3.500} -436 C${s * 7} -442 ${s * 15} -442 ${s * 18} -437 C${s * 14} -430 ${s * 7} -430 ${s * 3.500} -436 Z`) : P(`M${s * 3} -438 L${s * 21} -444 L${s * 20} -437 L${s * 4} -431 Z`);
      fill(g, eye, "#050506", LINE, 1.6);
      fill(g, disc(s * (a === 2 ? 10.500 : 11), -437, a === 2 ? 2.6 : 2.2, a === 2 ? 2.6 : 1.6), glow);
    }
    stroke(g, [0, -462, 0, -396], m.dark, 2.4);
    stroke(g, [-1.8, -462, -1.8, -396], m.lit, 1.1);
    if (a >= 3) for (const s of [-1, 1]) for (const y of [-420, -413, -406]) stroke(g, [s * 5, y, s * 13, y - 3], "#050506", 2.2);
    if (m.trim) trim(g, P("M0 -478 C14 -474 22 -466 27 -456"), m.trim, 2.6);
  } else {
    // Only two eyes, under the hood.
    for (const s of [-1, 1]) (fill(g, disc(s * 9, -434, 6), a ? "rgba(185,198,236,.22)" : "rgba(242,237,227,.16)"), fill(g, P(`M${s * 4.500} -434 Q${s * 9} -439 ${s * 14} -435 Q${s * 9} -431 ${s * 4.500} -434 Z`), glow));
    stroke(g, [-12, -404, 0, -400, 12, -404], "#2f2a28", 1.6);
  }
  const star = (x: number, y: number, r: number, c: string) => fill(g, P(`M${x} ${y - r} L${x + r * 0.24} ${y - r * 0.24} L${x + r * 0.8} ${y} L${x + r * 0.24} ${y + r * 0.24} L${x} ${y + r} L${x - r * 0.24} ${y + r * 0.24} L${x - r * 0.8} ${y} L${x - r * 0.24} ${y - r * 0.24} Z`), c, LINE, 1.6);
  if (a >= 1 && a < 4) (trim(g, P("M0 -474 C16 -468 28 -458 36 -442"), a >= 3 ? "#c8a562" : "#c2c8da", 3), star(0, -476, a >= 3 ? 17 : 12, a >= 3 ? "#fbe7b4" : "#dfe6ff"));
  if (a === 4) {
    solid(g, P("M-33 -468 L-40 -506 L-23 -488 L-13 -520 L0 -492 L13 -520 L23 -488 L40 -506 L33 -468 C16 -480 -16 -480 -33 -468 Z"), GOLD, { cut: 30 });
    for (const [x, y] of [[-40, -508], [-13, -522], [13, -522], [40, -508]] as const) rivet(g, x, y, "#fbe7b4", 3.4);
    star(0, -498, 18, "#dfe6ff");
  }
  // The collar, and the brooch that holds the cape: a drop of blood, larger as the heart is stronger.
  if (v >= 3) {
    const fur = P("M-58 -384 C-46 -400 -26 -396 0 -374 C26 -396 46 -400 58 -384 C54 -362 28 -350 0 -346 C-28 -350 -54 -362 -58 -384 Z");
    solid(g, fur, { c: "#d9d0c0", lit: "#fffaf0", dark: "#8f8675" }, { cut: 40, gap: 4 });
    for (const [x, y] of [[-42, -380], [-26, -368], [-10, -358], [12, -358], [28, -369], [44, -380], [-34, -364], [36, -364]] as const) fill(g, P(`M${x} ${y - 4} l2.400 6 l-2.400 4 l-2.400 -4 Z`), "#1b1716");
  } else both(g, P("M2 -374 C22 -386 40 -394 52 -386 C48 -370 24 -358 2 -352 Z"), hood, { cut: 18 });
  const r = 6 + v * 1.7;
  if (v >= 2) {
    const l = g.createRadialGradient(0, -350, 1, 0, -350, 20 + v * 9);
    l.addColorStop(0, "rgba(255,70,90,.55)");
    l.addColorStop(1, "rgba(255,60,80,0)");
    g.fillStyle = l;
    g.fillRect(-60, -410, 120, 120);
  }
  solid(g, disc(0, -350, r + 4), v >= 2 ? GOLD : IRON, { cut: 6 });
  fill(g, P(`M0 ${-350 - r * 1.15} C${r * 0.3} ${-350 - r * 0.4} ${r * 0.8} ${-350} ${r * 0.8} ${-350 + r * 0.3} A${r * 0.8} ${r * 0.8} 0 0 1 ${-r * 0.8} ${-350 + r * 0.3} C${-r * 0.8} -350 ${-r * 0.3} ${-350 - r * 0.4} 0 ${-350 - r * 1.15} Z`), "#d7263d", LINE, 1.4);
  fill(g, disc(-r * 0.3, -350, r * 0.2), "#ffc9cf");
}

export function drawHero(g: G, k: Kit) {
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  // The shadow on the floor.
  const s = g.createRadialGradient(0, 0, 10, 0, 0, 150);
  s.addColorStop(0, "rgba(0,0,0,.75)");
  s.addColorStop(1, "rgba(0,0,0,0)");
  g.save();
  g.scale(1, 0.12);
  g.fillStyle = s;
  g.fillRect(-160, -160, 320, 320);
  g.restore();
  cape(g, k.vitality);
  legs(g, k.dominion);
  torso(g, k.dominion, k.vitality);
  arms(g, k.dominion, k.forge);
  shoulders(g, k.dominion);
  blade(g, k.forge);
  hands(g, k.forge);
  head(g, k.arcana, k.vitality);
  g.restore();
}
