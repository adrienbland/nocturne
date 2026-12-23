import { EMBERS, PALE, WARM, type Named, type RoomArt } from "../art";
import { halo } from "../light";
import { backWall, banner, candelabra, candelabraTips, chain, chair, cobweb, column, post, sconce, skirting, table, vault } from "../parts";
import { arch, clamp, disc, fill, hatch, poly, rect, rng, stroke, T, within, type G } from "../pen";
import type { Chest } from "../state";
import { closed, flames, lampOf, script } from "./kit";

const TIPS = candelabraTips(1556, -45, 16, 3);
const SCONCES = [
  [1452, -128],
  [1786, -142],
] as const;
const PAINT = { x: 1392, y0: -196, w: 62, h: 88 };

/** Two rows of chests on a stone shelf; past eight, a third. */
export function stow(chests: Chest[]) {
  const n = Math.min(12, chests.length);
  const per = n > 8 ? 4 : n > 3 ? Math.ceil(n / 2) : n;
  const w = per > 3 ? 40 : 48;
  return chests.slice(0, n).map((c, i) => {
    const line = Math.floor(i / Math.max(1, per));
    const k = i % Math.max(1, per);
    const inRow = Math.min(per, n - line * per);
    return { c, w, x: 1690 + (k - (inRow - 1) / 2) * (w + 7), y: -8 - line * 58 };
  });
}
/** An open chest and what is left in it; overdrawn, it lies empty, its lid torn off. */
function chest(g: G, x: number, y: number, w: number, c: Chest, seed: number) {
  const h = w * 0.5;
  const r = rng(seed);
  const l = x - w / 2;
  if (c.over) {
    fill(g, poly([l + 2, y - h, l - 3, y - h - 19, l + w - 14, y - h - 25, l + w - 10, y - h - 5]), "#3b2a26", T.joint, 1.3);
    stroke(g, [l + 1, y - h - 4, l + w - 12, y - h - 10], T.iron, 2.6);
  } else {
    // The lid, thrown back.
    const lid = new Path2D(`M${l + 1} ${y - h} L${l + 1} ${y - h - 10} Q${x} ${y - h - 25} ${l + w - 1} ${y - h - 10} L${l + w - 1} ${y - h} Z`);
    fill(g, lid, "#3a2c26", T.joint, 1.3);
    hatch(g, lid, [l, y - h - 26, w, 28], { a: 0.2, gap: 3.4, w: 0.7 });
    g.strokeStyle = T.woodLit;
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(l + 3, y - h - 10);
    g.quadraticCurveTo(x, y - h - 23, l + w - 3, y - h - 10);
    g.stroke();
    for (const k of [0.22, 0.78]) stroke(g, [l + w * k, y - h, l + w * k, y - h - 15.5], T.iron, 2.6);
  }
  // Coins, up to the brim and over it.
  const n = Math.round(c.part * 46);
  if (n) {
    const top = 3 + c.part * 12;
    const heap = new Path2D(`M${l + 3} ${y - h + 2} Q${x} ${y - h - top * 2} ${l + w - 3} ${y - h + 2} Z`);
    fill(g, heap, "#8b6f3c", T.joint, 0.8);
    for (let i = 0; i < n; i++) {
      const f = r() * 1.7 - 0.85;
      const cy = y - h + 1 - (1 - f * f) * top * r();
      fill(g, disc(x + (f * w) / 2, cy, 2.7, 1.5), r() > 0.35 ? "#d9b765" : "#f3dc9b", "#4b3a1a", 0.6);
    }
  } else {
    fill(g, rect(l + 3, y - h - 1, w - 6, 3), "#0e0c0d");
    if (!c.over) stroke(g, [l + 8, y - h + 0.4, l + 11, y - h + 0.4], "#f3dc9b", 1.2);
  }
  // The box.
  const box = rect(l, y - h, w, h);
  fill(g, box, "#5b4033", T.joint, 1.4);
  for (let i = 1; i < 3; i++) stroke(g, [l, y - h + (h * i) / 3, l + w, y - h + (h * i) / 3], T.joint, 1);
  stroke(g, [l + 1, y - h + 1, l + w - 1, y - h + 1], T.woodLit, 1.1);
  hatch(g, rect(x, y - h, w / 2, h), [x, y - h, w / 2, h], { a: 1.3, gap: 3.4, w: 0.7 });
  for (const k of [0.13, 0.87]) {
    fill(g, rect(l + w * k - 2.4, y - h, 4.8, h), T.iron, T.joint, 0.8);
    for (const q of [0.2, 0.8]) fill(g, disc(l + w * k, y - h + h * q, 1), T.ironLit);
  }
  fill(g, rect(x - 4, y - h + 1, 8, 9), c.over ? T.iron : T.brass, T.joint, 0.9);
  fill(g, disc(x, y - h + 4.6, 1.4), T.night);
  if (c.over) {
    // Sealed by the treasurer: a red cloth across it.
    fill(g, poly([l - 1, y - 6, l + w + 1, y - h + 3, l + w + 1, y - h + 8, l - 1, y - 1]), T.cloth, T.clothDark, 1);
    fill(g, disc(x, y - h / 2 + 0.5, 4.4), T.clothLit, T.clothDark, 1);
  }
}
/** The round door of the vault: bolts, a wheel, a crest of iron. */
function vaultDoor(g: G, x: number, y: number, R: number) {
  fill(g, disc(x, y, R + 13), T.stone, T.joint, 1.5);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    stroke(g, [x + Math.cos(a) * (R + 1), y + Math.sin(a) * (R + 1), x + Math.cos(a) * (R + 13), y + Math.sin(a) * (R + 13)], T.joint, 1.2);
  }
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1;
  g.stroke(disc(x, y, R + 11));
  const d = disc(x, y, R);
  fill(g, d, "#3a3c46", T.joint, 2);
  hatch(g, d, [x - R, y - R, 2 * R, 2 * R], { a: 0.9, gap: 3.6, w: 0.8, c: "#1d1e25" });
  for (const k of [0.92, 0.66, 0.3]) {
    g.strokeStyle = k === 0.66 ? T.brass : "#70727f";
    g.lineWidth = k === 0.66 ? 2 : 1.2;
    g.stroke(disc(x, y, R * k));
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    fill(g, disc(x + Math.cos(a) * R * 0.8, y + Math.sin(a) * R * 0.8, 3), "#8d909e", T.joint, 0.9);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    stroke(g, [x, y, x + Math.cos(a) * R * 0.52, y + Math.sin(a) * R * 0.52], T.joint, 5.4);
    stroke(g, [x, y, x + Math.cos(a) * R * 0.52, y + Math.sin(a) * R * 0.52], "#8d909e", 3.2);
    fill(g, disc(x + Math.cos(a) * R * 0.54, y + Math.sin(a) * R * 0.54, 4), T.brass, T.joint, 0.9);
  }
  fill(g, disc(x, y, R * 0.16), T.brass, T.joint, 1.1);
}
/** An ancestor. Nobody remembers which. */
function painting(g: G) {
  const { x, y0, w, h } = PAINT;
  chain(g, x - 16, y0 - 22, x - 22, y0 - 7);
  chain(g, x + 16, y0 - 22, x + 22, y0 - 7);
  fill(g, rect(x - w / 2 - 8, y0 - 8, w + 16, h + 16), T.brass, T.joint, 1.6);
  hatch(g, rect(x - w / 2 - 8, y0 - 8, w + 16, h + 16), [x - 50, y0 - 10, 100, h + 20], { a: 0.8, gap: 3, w: 0.7, c: "#5b4722" });
  g.strokeStyle = T.brassLit;
  g.lineWidth = 1.2;
  g.strokeRect(x - w / 2 - 6, y0 - 6, w + 12, h + 12);
  for (const sx of [-1, 1]) for (const sy of [0, 1]) fill(g, disc(x + sx * (w / 2 + 4), y0 - 4 + sy * (h + 8), 4.4), T.brassLit, T.joint, 0.9);
  const c = rect(x - w / 2, y0, w, h);
  fill(g, c, "#2a2320", T.joint, 1.2);
  within(g, c, () => {
    hatch(g, c, [x - w / 2, y0, w, h], { a: 1.1, gap: 3, w: 0.7, c: "#181312" });
    // Shoulders, a ruff, a long white face, a beard, a black hat.
    fill(g, new Path2D(`M${x - 34} ${y0 + h} C${x - 30} ${y0 + 58} ${x - 14} ${y0 + 56} ${x} ${y0 + 55} C${x + 14} ${y0 + 56} ${x + 30} ${y0 + 58} ${x + 34} ${y0 + h} Z`), "#4b1420", "#1a0a0d", 1);
    for (let i = 0; i < 7; i++) stroke(g, [x - 20 + i * 6.6, y0 + 62, x - 24 + i * 8, y0 + h], "#7e2434", 0.9);
    fill(g, disc(x, y0 + 57, 19, 6.4), T.bone, T.joint, 0.9);
    for (let i = -5; i <= 5; i++) stroke(g, [x + i * 1.6, y0 + 54, x + i * 3.5, y0 + 62], T.boneDark, 0.7);
    fill(g, new Path2D(`M${x - 11} ${y0 + 30} C${x - 13} ${y0 + 44} ${x - 7} ${y0 + 55} ${x} ${y0 + 57} C${x + 7} ${y0 + 55} ${x + 13} ${y0 + 44} ${x + 11} ${y0 + 30} C${x + 9} ${y0 + 20} ${x - 9} ${y0 + 20} ${x - 11} ${y0 + 30} Z`), "#c9bda6", T.joint, 1);
    hatch(g, new Path2D(`M${x + 2} ${y0 + 24} L${x + 12} ${y0 + 26} L${x + 10} ${y0 + 48} L${x + 2} ${y0 + 57} Z`), [x, y0 + 20, 14, 40], { a: 1.2, gap: 2.2, w: 0.7, c: "#6b5e4c" });
    fill(g, new Path2D(`M${x - 6} ${y0 + 46} Q${x} ${y0 + 43} ${x + 6} ${y0 + 46} L${x + 2} ${y0 + 66} L${x - 2} ${y0 + 66} Z`), "#ddd4c2", T.joint, 0.8);
    stroke(g, [x - 0.4, y0 + 35, x - 1.6, y0 + 42, x + 1.4, y0 + 42.6], "#54483a", 1);
    stroke(g, [x - 9, y0 + 31, x - 3, y0 + 32.4], "#3a3028", 1.6);
    stroke(g, [x + 9, y0 + 31, x + 3, y0 + 32.4], "#3a3028", 1.6);
    fill(g, new Path2D(`M${x - 19} ${y0 + 27} Q${x} ${y0 + 18} ${x + 19} ${y0 + 27} L${x + 12} ${y0 + 22} L${x + 9} ${y0 + 6} L${x - 9} ${y0 + 6} L${x - 12} ${y0 + 22} Z`), "#15141a", "#4c4a56", 0.9);
    stroke(g, [x - 11, y0 + 20, x + 11, y0 + 20], T.cloth, 2.6);
  });
  fill(g, rect(x - 15, y0 + h + 10, 30, 7), T.brass, T.joint, 0.9);
  script(g, x - 11, y0 + h + 15, 21, "#4b3a1a", 4, 2.6);
}
function scales(g: G, x: number, y: number, tilt: number) {
  stroke(g, [x, y, x, y - 32], T.brass, 2.4);
  fill(g, poly([x - 8, y, x - 3, y - 4, x + 3, y - 4, x + 8, y]), T.brass, T.joint, 0.9);
  fill(g, disc(x, y - 33, 2.4), T.brassLit, T.joint, 0.7);
  g.save();
  g.translate(x, y - 30);
  g.rotate(tilt);
  stroke(g, [-15, 0, 15, 0], T.brass, 2);
  g.restore();
  for (const s of [-1, 1]) {
    const px = x + s * 15 * Math.cos(tilt);
    const py = y - 30 + s * 15 * Math.sin(tilt);
    stroke(g, [px, py, px - 5, py + 13], T.brassLit, 0.7);
    stroke(g, [px, py, px + 5, py + 13], T.brassLit, 0.7);
    fill(g, new Path2D(`M${px - 7} ${py + 13} L${px + 7} ${py + 13} Q${px} ${py + 19} ${px - 7} ${py + 13} Z`), T.brass, T.joint, 0.8);
  }
}
function pile(g: G, x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    fill(g, disc(x + Math.sin(i * 2.3) * 0.8, y - i * 2.3, 4.6, 1.7), i % 3 ? "#d9b765" : "#f3dc9b", "#4b3a1a", 0.7);
  }
}

export const treasury: RoomArt = {
  dim: 0.98,
  key: (s) => s.treasury.chests.map((c) => `${Math.round(c.part * 12)}${c.over ? "x" : ""}`).join() + (s.treasury.days ?? "-"),
  back(g, s) {
    const m = s.treasury;
    backWall(g, 1330, -288, 470, 288, 41, { row: 23, fill: "#37343a", dado: 0 });
    vault(g, 1330, 1800, -288, -214, 2);
    for (const x of [1340, 1565, 1790]) column(g, x, -216, 0, 20);
    if (m.state === "sealed" || m.state === "mute") {
      painting(g);
      vaultDoor(g, 1690, -128, 50);
      skirting(g, 1330, 0, 470);
      return closed(g, "treasury", 1450, 1780);
    }
    vaultDoor(g, 1690, -150, 50);
    painting(g);
    banner(g, 1620, -200, 26, 74, "key");
    // The shelf of the chests, in two steps.
    const at = stow(m.chests);
    const lines = new Set(at.map((p) => p.y)).size;
    for (let i = lines - 1; i >= 0; i--) {
      const y = -8 - i * 58;
      fill(g, rect(1604, y, 172, 8), T.stone, T.joint, 1.3);
      stroke(g, [1605, y + 1, 1775, y + 1], T.stoneLit, 1.2);
      if (i > 0) for (const x of [1608, 1766]) post(g, x, y + 8, 7, 50, 2);
    }
    for (const p of [...at].reverse()) chest(g, p.x, p.y, p.w, p.c, Math.round(p.x + p.y));
    // The counting table: a scale, piles, a candelabra. One pile for each day the purse must last.
    table(g, 1478, -7, 94, 38, 9);
    chair(g, 1470, -7, 1, 64);
    candelabra(g, 1556, -45, 16, 3);
    scales(g, 1537, -45, m.attention ? 0.16 : 0.02);
    const days = m.days === null ? 0 : Math.min(8, m.days);
    for (let i = 0; i < days; i++) pile(g, 1487 + (i % 4) * 9.4, -46 - (i > 3 ? 0 : 1.6), i > 3 ? 1 + (i % 2) : 3 + ((i * 3) % 4));
    // Its feet in the dark: rolls, a coffer, a mouse hole.
    for (let i = 0; i < 4; i++) {
      fill(g, disc(1504 + i * 8, -12 - (i % 2) * 5, 3.6), T.bone, T.joint, 0.8);
      g.strokeStyle = T.boneDark;
      g.lineWidth = 0.7;
      g.stroke(disc(1504 + i * 8, -12 - (i % 2) * 5, 1.6));
    }
    fill(g, arch(1424, 0, 13, 15, 0.5), T.night, T.joint, 1.2);
    for (const [x, y] of SCONCES) sconce(g, x, y);
    skirting(g, 1330, 0, 470);
    cobweb(g, 1332, -210, 1, 34);
  },
  live(g, s, f) {
    // Its eyes. They follow, whatever the state of the room.
    const { x, y0 } = PAINT;
    const dx = clamp((f.hero.x - x) / 130, -1, 1);
    const near = Math.abs(f.hero.x - x) < 300 && f.hero.y > -20;
    for (const k of [-5.4, 5.4]) {
      fill(g, disc(x + k, y0 + 35, 2.7, 1.7), "#efe8d8", "#2a2320", 0.7);
      g.fillStyle = "#1a1210";
      g.fill(disc(x + k + (near ? dx * 1.5 : 0), y0 + 35.1, 1.15));
    }
    if ((f.t * 0.23) % 1 > 0.97) for (const k of [-5.4, 5.4]) fill(g, disc(x + k, y0 + 35, 2.9, 1.9), "#bcaf98");
    // The great book of accounts: shut, unless one has asked to see.
    if (s.treasury.state !== "open" && s.treasury.state !== "bare") return;
    if (f.open.ledger) {
      for (const d of [-1, 1]) {
        const p = new Path2D(`M1516 -48 Q${1516 + d * 9} -56 ${1516 + d * 19} -50 L${1516 + d * 19} -46.500 Q${1516 + d * 9} -52 1516 -45 Z`);
        fill(g, p, "#e6dcc4", T.joint, 0.9);
      }
      stroke(g, [1496, -45.500, 1536, -45.500], T.cloth, 2);
    } else {
      fill(g, rect(1501, -53, 30, 8), T.cloth, T.joint, 1.1);
      fill(g, rect(1504, -51, 27, 4), "#d8ccb2");
      stroke(g, [1502, -52.500, 1530, -52.500], T.clothLit, 0.8);
      fill(g, rect(1513, -54, 5, 9), T.brass, T.joint, 0.8);
    }
  },
  glow(g, s, f) {
    flames(g, TIPS, 3.8, f.t);
    flames(g, SCONCES.map(([x, y]) => [x, y - 14] as const), 5, f.t);
    // Gold answers the light.
    for (const p of stow(s.treasury.chests)) {
      if (p.c.part < 0.08) continue;
      halo(g, p.x, p.y - p.w * 0.6, 34, WARM, 0.22 * p.c.part + 0.08);
      for (let i = 0; i < Math.ceil(p.c.part * 4); i++) {
        const a = Math.sin(f.t * 1.1 + i * 2.7 + p.x) ** 14;
        if (a < 0.05) continue;
        const x = p.x + Math.sin(i * 12.9 + p.x) * p.w * 0.34;
        const y = p.y - p.w * 0.52 - (i % 3) * 3;
        stroke(g, [x - 5 * a, y, x + 5 * a, y], `rgba(255,244,210,${a})`, 0.9);
        stroke(g, [x, y - 5 * a, x, y + 5 * a], `rgba(255,244,210,${a})`, 0.9);
      }
    }
  },
  lights: () => [
    lampOf(TIPS, 185, 0.86),
    { x: 1452, y: -142, r: 170, c: WARM, a: 0.8, flame: 4 },
    { x: 1786, y: -154, r: 190, c: WARM, a: 0.82, flame: 9 },
    { x: 1690, y: -50, r: 130, c: EMBERS, a: 0.36 },
    { x: 1392, y: -150, r: 80, c: PALE, a: 0.3 },
  ],
  named(s): Named[] {
    return stow(s.treasury.chests).map((p) => ({ x: p.x, y: p.y - p.w * 0.5 - 24, r: p.w / 2 + 3, name: p.c.name, say: p.c.over ? "chestOver" : p.c.part < 0.02 ? "chestEmpty" : p.c.part < 0.34 ? "chestLow" : p.c.part < 0.8 ? "chestHalf" : "chestFull" }));
  },
};
