import { EMBERS, WARM, type Named, type RoomArt } from "../art";
import { dot, halo } from "../light";
import { backWall, barrel, beams, bone, cobweb, crate, ladder, plank, post, sack, sign, skirting } from "../parts";
import { arch, clamp, disc, fill, hatch, lerp, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../pen";
import type { Blade, Citadel } from "../state";
import { fire, logs } from "./fire";
import { closed, flames, lantern, rubble } from "./kit";

const HEARTH = { x: 150, w: 112 };
/** How hot it is: the commits of the day. Without any, a few embers under the ash. */
export const heatOf = (s: Citadel) => (s.forge.commits ? clamp(0.42 + s.forge.commits * 0.09) : 0);

/** The great hood, its throat going up through the vault. */
function hearth(g: G, cold: boolean) {
  const { x, w } = HEARTH;
  const hood = poly([x - w / 2 - 14, -122, x + w / 2 + 14, -122, x + 34, -226, x + 34, -290, x - 34, -290, x - 34, -226]);
  // The mouth, behind.
  fill(g, rect(x - w / 2, -124, w, 124), "#141012", T.joint, 1.4);
  within(g, rect(x - w / 2, -124, w, 124), () => {
    masonry(g, x - w / 2, -124, w, 124, { row: 11, seed: 4, fill: "#1d1718", line: "#0c090a", lit: "#3a2d2b" });
    shade(g, x - w / 2, -124, w, 100, "top", { gap: 2, w: 1.8, c: "#050405" });
  });
  masonry(g, x - w / 2 - 20, -130, 20, 130, { row: 17, seed: 8, fill: T.stone });
  masonry(g, x + w / 2, -130, 20, 130, { row: 17, seed: 9, fill: T.stone });
  for (const xx of [x - w / 2 - 20, x + w / 2]) {
    g.strokeStyle = T.joint;
    g.lineWidth = 1.4;
    g.strokeRect(xx, -130, 20, 130);
    stroke(g, [xx + 1.5, -129, xx + 1.5, 0], T.stoneLit, 1);
  }
  within(g, hood, () => masonry(g, x - 90, -292, 180, 172, { row: 14, seed: 12, fill: T.stone }));
  g.strokeStyle = T.joint;
  g.lineWidth = 1.6;
  g.stroke(hood);
  hatch(g, poly([x, -122, x + w / 2 + 14, -122, x + 34, -226, x + 34, -290, x, -290]), [x, -290, 90, 170], { a: 1.25, gap: 4, w: 0.9 });
  stroke(g, [x - w / 2 - 13, -123, x - 33, -226, x - 33, -288], T.stoneLit, 1.2);
  // The lintel: a beam of iron, rivets, an old word for fire.
  fill(g, rect(x - w / 2 - 22, -134, w + 44, 13), T.iron, T.joint, 1.3);
  stroke(g, [x - w / 2 - 21, -133, x + w / 2 + 21, -133], T.ironLit, 1.1);
  for (let i = 0; i <= 8; i++) fill(g, disc(x - w / 2 - 14 + (i * (w + 28)) / 8, -127.5, 1.9), T.ironLit, T.joint, 0.6);
  // The raised bed of coals.
  masonry(g, x - w / 2, -34, w, 34, { row: 11, seed: 15, fill: "#4a4247" });
  fill(g, rect(x - w / 2 - 4, -39, w + 8, 7), T.stone, T.joint, 1.2);
  stroke(g, [x - w / 2 - 3, -38, x + w / 2 + 3, -38], T.stoneLit, 1.2);
  const r = rng(3);
  for (let i = 0; i < 46; i++) {
    const f = r() * 2 - 1;
    const px = x + f * (w / 2 - 8);
    const py = -40 - r() * 9 * (1 - f * f);
    fill(g, disc(px, py, 2.4 + r() * 3.2, 2 + r() * 2), i % 3 ? "#1a1617" : "#2b2425", "#0a0809", 0.7);
  }
  if (!cold) logs(g, x, -42, 0.8);
  const nook = arch(x - 15, -4, 30, 24, 0.5);
  fill(g, nook, "#0f0c0d", T.joint, 1.2);
  for (let i = 0; i < 4; i++) stroke(g, [x - 11, -5 - i * 4, x + 11, -6 - i * 4], i % 2 ? T.woodLit : T.wood, 3);
}

/** A sword. (x, y) is its guard; `a` turns it, 0 points down. */
export function sword(g: G, x: number, y: number, l: number, a: number, o: { blade?: string; lit?: string; raw?: boolean; hot?: number; notch?: boolean } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const c = o.blade ?? "#7c7f8b";
  const p = poly([-2.7, 0, 2.7, 0, 2.2, l - 9, 0, l, -2.2, l - 9]);
  fill(g, p, c, T.joint, 1);
  if (o.hot) {
    g.save();
    g.clip(p);
    const h = g.createLinearGradient(0, 0, 0, l);
    h.addColorStop(0, "rgba(200,60,20,0)");
    h.addColorStop(1 - 0.75 * o.hot, "rgba(210,70,25,.5)");
    h.addColorStop(1, "#ffb45e");
    g.fillStyle = h;
    g.fillRect(-4, 0, 8, l);
    g.restore();
  }
  stroke(g, [-0.9, 2, -0.7, l - 10], o.lit ?? "#e4e6ee", 0.9);
  stroke(g, [0.8, 2, 0.6, l * 0.7], T.joint, 0.7);
  if (o.raw) {
    // Not finished: the tang is bare, the edge is rough.
    stroke(g, [0, 0, 0, -14], "#5c5e68", 2.6);
    for (let i = 0; i < 6; i++) stroke(g, [2.4, 6 + i * (l / 8), 1, 9 + i * (l / 8)], T.joint, 0.8);
  } else {
    fill(g, poly([-9, -1.6, 9, -1.6, 10.5, 2, -10.5, 2]), T.brass, T.joint, 0.9);
    fill(g, rect(-1.7, -14, 3.4, 13), T.cloth, T.joint, 0.8);
    for (let i = 0; i < 3; i++) stroke(g, [-1.7, -11 + i * 3.6, 1.7, -12.6 + i * 3.6], T.brassLit, 0.7);
    fill(g, disc(0, -16, 2.8), T.brass, T.joint, 0.8);
  }
  g.restore();
}
/** Clean blades hang on the rack; those being worked on wait, their point in the coals. */
const RACK = { x0: 366, x1: 466, y: -132 };
export function lay(blades: Blade[]) {
  const clean = blades.filter((b) => !b.dirty).slice(0, 14);
  const raw = blades.filter((b) => b.dirty).slice(0, 7);
  const two = clean.length > 7;
  return {
    clean: clean.map((b, i) => {
      const per = two ? Math.ceil(clean.length / 2) : clean.length;
      const k = i % per;
      return { b, x: lerp(RACK.x0, RACK.x1, per === 1 ? 0.5 : (k + 0.5) / per), y: RACK.y + (two && i >= per ? 62 : 0), l: two ? 40 : 66 };
    }),
    // The first is on the anvil.
    raw: raw.map((b, i) => (i === 0 ? { b, x: 312, y: -45, a: Math.PI / 2, l: 44 } : { b, x: HEARTH.x + 30 + i * 9 - 12, y: -78 + i * 3, a: 0.5 + i * 0.09, l: 44 })),
  };
}
function anvil(g: G) {
  // The stump, bound with iron.
  fill(g, poly([270, 0, 273, -20, 311, -20, 314, 0]), T.wood, T.joint, 1.3);
  for (const k of [278, 285, 293, 300, 306]) stroke(g, [k, -1, k + 0.6, -19], T.joint, 0.8);
  stroke(g, [272, -6, 313, -6], T.iron, 3.4);
  stroke(g, [273, -7, 312, -7], T.ironLit, 0.7);
  const p = new Path2D("M276 -20 L280 -27 C285 -30 285 -33 281 -36 L272 -38 L272 -43 L311 -43 C318 -43 325 -41 329 -38.500 C322 -36 313 -34 305 -33 C301 -31 301 -29 305 -27 L309 -20 Z");
  fill(g, p, "#3b3d46", T.joint, 1.4);
  hatch(g, p, [270, -43, 60, 24], { a: 1.3, gap: 2.8, w: 0.8 });
  stroke(g, [273, -42.4, 311, -42.4, 322, -40.6], "#c6c9d4", 1.4);
  fill(g, rect(276, -42.6, 3, 2.4), T.night);
}
function bellows(g: G, x: number, y: number, f: number) {
  // The lungs: two boards and a skin between them, a nozzle in the fire.
  const up = 9 + f * 8;
  fill(g, poly([x - 30, y - 3, x - 12, y - 6, x - 12, y + 2, x - 30, y + 1]), T.iron, T.ironLit, 0.9);
  const skin = new Path2D(`M${x - 13} ${y - 4} Q${x + 8} ${y - up - 8} ${x + 26} ${y - up} L${x + 26} ${y + 8} Q${x + 6} ${y + 9} ${x - 13} ${y + 1} Z`);
  fill(g, skin, "#5d3f33", T.joint, 1.1);
  for (let i = 0; i < 5; i++) stroke(g, [x - 8 + i * 8, y - 5 - (up * (i + 1)) / 6, x - 7 + i * 8, y + 5], T.joint, 1.1);
  g.save();
  g.translate(x - 13, y - 4);
  g.rotate(-Math.atan2(up - 4, 39));
  plank(g, 0, -4, 47, 5, 3);
  g.restore();
  plank(g, x - 13, y + 5, 45, 5, 4);
  for (const s of [x - 6, x + 22]) post(g, s, y + 9, 5, -y - 9, 4);
}
function tools(g: G) {
  plank(g, 236, -146, 108, 6, 2);
  const hook = (x: number) => stroke(g, [x, -141, x, -136, x + 2, -134], T.ironLit, 1.2);
  for (const x of [246, 262, 280, 298, 316, 332]) hook(x);
  // Tongs, hammers, a file, a horseshoe.
  for (const [x, l] of [[246, 40], [316, 34]] as const) {
    stroke(g, [x - 3, -134, x + 2, -134 + l * 0.62, x - 3, -134 + l], T.iron, 2.4);
    stroke(g, [x + 4, -134, x - 1, -134 + l * 0.62, x + 4, -134 + l], T.iron, 2.4);
    stroke(g, [x - 3.6, -134, x + 1.4, -134 + l * 0.62], T.ironLit, 0.8);
    fill(g, disc(x + 0.4, -134 + l * 0.62, 2), T.ironLit, T.joint, 0.6);
  }
  for (const [x, l, k] of [[262, 34, 1], [332, 26, 0.8]] as const) {
    stroke(g, [x, -134, x, -134 + l], T.wood, 3);
    stroke(g, [x - 0.8, -134, x - 0.8, -134 + l], T.woodLit, 0.7);
    fill(g, rect(x - 8 * k, -134 + l - 2, 16 * k, 9 * k), "#4a4c56", T.joint, 1);
    stroke(g, [x - 7 * k, -134 + l - 1, x + 7 * k, -134 + l - 1], "#c6c9d4", 0.9);
  }
  stroke(g, [280, -134, 280, -104], "#6a6c76", 3.4);
  stroke(g, [279, -132, 279, -106], "#c6c9d4", 0.7);
  g.strokeStyle = T.joint;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(298, -121, 9, 2.4, 0.74);
  g.stroke();
  g.strokeStyle = "#6a6c76";
  g.lineWidth = 3.4;
  g.stroke();
}

/** The arms of the house: a shield, a moon, two hammers. */
function arms(g: G, x: number, y: number) {
  for (const s of [-1, 1]) {
    g.save();
    g.translate(x, y + 4);
    g.rotate(s * 0.85);
    stroke(g, [0, 44, 0, -40], T.joint, 5);
    stroke(g, [0, 44, 0, -40], T.wood, 3.4);
    fill(g, rect(-10, -48, 20, 11), "#5a5c66", T.joint, 1);
    stroke(g, [-9, -47, 9, -47], "#c6c9d4", 0.9);
    g.restore();
  }
  const p = new Path2D(`M${x - 23} ${y - 28} Q${x} ${y - 22} ${x + 23} ${y - 28} C${x + 25} ${y + 4} ${x + 14} ${y + 22} ${x} ${y + 32} C${x - 14} ${y + 22} ${x - 25} ${y + 4} ${x - 23} ${y - 28} Z`);
  fill(g, p, T.cloth, T.joint, 2);
  hatch(g, p, [x, y - 30, 26, 64], { a: 1.2, gap: 3, w: 0.9, c: T.clothDark });
  g.strokeStyle = T.brass;
  g.lineWidth = 2;
  g.stroke(p);
  sign(g, x, y - 2, 11, "moon", T.brassLit);
}

export const forge: RoomArt = {
  dim: 0.96,
  key: (s) => s.forge.blades.map((b) => `${b.dirty ? 1 : 0}${b.ahead ? 1 : 0}`).join("") + (s.forge.broken ? "x" : "") + (s.forge.commits ? "h" : "c") + Math.min(9, s.forge.tasks),
  back(g, s) {
    const f = s.forge;
    backWall(g, 0, -288, 540, 288, 17, { row: 19, fill: "#3b3637" });
    // Soot above the fire.
    g.save();
    const soot = g.createRadialGradient(150, -170, 20, 150, -200, 170);
    soot.addColorStop(0, "rgba(8,6,6,.6)");
    soot.addColorStop(1, "rgba(8,6,6,0)");
    g.fillStyle = soot;
    g.fillRect(0, -288, 340, 230);
    g.restore();
    beams(g, 0, -288, 540, 74, 5);
    hearth(g, f.state === "sealed" || f.state === "mute");
    ladder(g, 498, 0, -330, { iron: true, over: 0 });
    ladder(g, 48, 0, -34, { iron: true, over: 6 });
    if (f.state === "sealed" || f.state === "mute") {
      anvil(g);
      skirting(g, 0, 0, 540);
      return closed(g, "forge", 226, 486);
    }
    tools(g);
    arms(g, 296, -212);
    anvil(g);
    const at = lay(f.blades);
    // The rack of finished work.
    post(g, RACK.x0 - 12, -150, 6, 150, 2);
    post(g, RACK.x1 + 6, -150, 6, 150, 3);
    plank(g, RACK.x0 - 16, RACK.y - 6, RACK.x1 - RACK.x0 + 32, 6, 6);
    if (at.clean.length > 7) plank(g, RACK.x0 - 16, RACK.y + 56, RACK.x1 - RACK.x0 + 32, 6, 7);
    plank(g, RACK.x0 - 16, -30, RACK.x1 - RACK.x0 + 32, 6, 8);
    for (const p of at.clean) {
      sword(g, p.x, p.y + 1, p.l, 0, { blade: "#8d91a0" });
      // Sharp, but not delivered yet: a red ribbon.
      if (p.b.ahead) {
        fill(g, new Path2D(`M${p.x + 2} ${p.y - 4} q9 2 7 12 l3 6 l-7 -1 q1 -10 -4 -13 Z`), T.clothLit, T.clothDark, 0.8);
      }
    }
    for (const p of at.raw.slice(1).reverse()) sword(g, p.x, p.y, p.l, p.a, { raw: true, blade: "#565862", hot: 0.9 });
    if (f.broken) {
      sword(g, 352, -4, 22, 1.2, { blade: "#6b4a4a" });
      fill(g, poly([326, -1, 340, -6, 342, -2, 330, 0]), "#6b4a4a", T.joint, 0.9);
    }
    barrel(g, 336, 0, 32, 40);
    fill(g, disc(336, -40, 13, 3), "#33404e", T.ironLit, 1);
    sack(g, 436, 0, 1);
    crate(g, 448, 0, 28, 24, 3);
    // What waits to be forged: bars, one for each open task, up to nine.
    for (let i = 0; i < Math.min(9, f.tasks); i++) fill(g, rect(380 + (i % 3) * 13 + Math.floor(i / 3) * 5, -5 - Math.floor(i / 3) * 5.4, 12, 5), "#5a5c66", T.joint, 0.8);
    for (let i = 0; i < 5; i++) bone(g, 82 + i * 5, -2 - (i % 2) * 2, 9, i);
    rubble(g, 214, 240, 0, 6, 8);
    skirting(g, 0, 0, 540);
    lantern(g, 428, -264, 1.15, { lit: true });
    cobweb(g, 540, -274, -1, 40);
  },
  live(g, s, f) {
    if (s.forge.state !== "open" && s.forge.state !== "bare") return;
    bellows(g, 214, -46, f.at("forge") === "bellows" ? Math.sin(f.t * 2.6) : -0.3);
    const raw = lay(s.forge.blades).raw[0];
    if (raw) sword(g, 300, -44.6, 40, Math.PI / 2, { raw: true, blade: "#6a5a58", hot: 0.55 + 0.35 * Math.sin(f.t * 0.7) });
  },
  glow(g, s, f) {
    const h = heatOf(s);
    const x = HEARTH.x;
    // Even cold, something stays alive under the ash.
    for (let i = 0; i < 14; i++) {
      const a = (0.18 + 0.7 * h) * (0.55 + 0.45 * Math.sin(f.t * 1.6 + i * 2.1));
      dot(g, x - 44 + i * 6.7, -42 - ((i * 13) % 6), 2.6, EMBER_TONES[i % 3]!, a, 1.8);
    }
    halo(g, x, -48, 90, EMBERS, 0.25 + h * 0.2);
    fire(g, x, -46, 1.22, f.t, h);
    flames(g, [[428, -241]], 4.6, f.t);
    const raw = lay(s.forge.blades).raw;
    if (raw[0]) {
      const k = 0.7 + 0.2 * Math.sin(f.t * 1.3);
      halo(g, 284, -46, 46, EMBERS, k);
      stroke(g, [274, -44.6, 296, -44.6], `rgba(255,120,40,${k})`, 3.4);
      stroke(g, [264, -44.6, 282, -44.6], `rgba(255,214,140,${k})`, 2.4);
    }
    if (f.at("forge") === "hammer") {
      // The blow falls at 0.72 of the beat of `acting("hammer")`: a sheaf of sparks.
      const k = ((((f.t + SMITH * 2.3) / 1.25) % 1) - 0.71 + 1) % 1;
      if (k < 0.42) {
        const q = k / 0.42;
        for (let i = 0; i < 16; i++) {
          const a = -Math.PI * (0.08 + (i / 16) * 0.84);
          const v = 26 + ((i * 29) % 34);
          const px = 298 + Math.cos(a) * v * q * 1.5;
          const py = -46 + Math.sin(a) * v * q * 1.5 + 46 * q * q;
          stroke(g, [px, py, px - Math.cos(a) * 5 * (1 - q), py - (Math.sin(a) + q * 1.4) * 5 * (1 - q)], `rgba(255,${200 - q * 90},110,${1 - q})`, 1.3);
        }
        halo(g, 298, -46, 60, EMBERS, (1 - q) * 0.9);
      }
    }
  },
  lights(s, f) {
    const h = heatOf(s);
    return [
      { x: HEARTH.x, y: -66, r: 130 + 230 * h, c: EMBERS, a: 0.45 + 0.55 * h, flame: 2 },
      { x: 428, y: -240, r: 220, c: WARM, a: 0.82, flame: 8 },
      ...(lay(s.forge.blades).raw.length ? [{ x: 312, y: -50, r: 80, c: EMBERS, a: 0.5 }] : []),
      ...(f.at("forge") === "hammer" ? [{ x: 298, y: -50, r: 140, c: EMBERS, a: Math.max(0, 0.7 - ((((f.t + SMITH * 2.3) / 1.25) % 1) - 0.71 + 1) % 1 * 2.4) }] : []),
    ];
  },
  named(s): Named[] {
    const l = lay(s.forge.blades);
    return [
      ...l.clean.map((p) => ({ x: p.x, y: p.y - 20, r: 12, name: p.b.name, say: p.b.ahead ? "bladeAhead" : "blade", n: p.b.ahead })),
      ...l.raw.map((p, i) => ({ x: i ? p.x : 306, y: i ? p.y - 22 : -62, r: i ? 8 : 26, name: p.b.name, say: "bladeRaw", n: p.b.dirty })),
      ...(s.forge.broken ? [{ x: 346, y: -30, r: 16, name: s.forge.broken, say: "bladeBroken" }] : []),
    ];
  },
};
/** The seed of the smith's gestures (lives.ts): the sparks follow the hammer. */
const SMITH = 2 * 1.31 + 0.4;
const EMBER_TONES = ["255,102,40", "255,130,40", "255,158,40"];
