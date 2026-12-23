import { BLOODY, COOL, WARM, type Named, type RoomArt } from "../art";
import { flicker, halo } from "../light";
import { backWall, banner, bone, candelabra, candelabraTips, candleStick, chain, cobweb, column, newel, sconce, skirting, skull, stair, vault } from "../parts";
import { arch, clamp, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../pen";
import { WAYS } from "../world";
import { ART as RELICS } from "../../secrets/art";
import type { Piece } from "../../secrets/art/kit";
import { BEASTS, beastOf, H as BEAST_H, W as BEAST_W } from "../../spells/bosses";
import { trophy } from "../../spells/bosses/trophies";
import type { Citadel, Foe } from "../state";
import { closed, flames, lampOf } from "./kit";

const Y = 330;
const CRYPT = WAYS.find((w) => w.id === "crypt")!;
const GATE = { x: 1606, w: 176, h: 208 };
const ALTAR = [
  [650, Y - 40],
  [730, Y - 40],
] as const;
const TIPS = [...candelabraTips(1392, Y - 7, 92, 3)] as const;
const TIPS2 = [...candelabraTips(1510, Y - 7, 92, 3)] as const;
/** Skulls that carry a candle. */
const WAX = [
  [790, Y - 9],
  [1052, Y - 9],
  [1212, Y - 9],
] as const;

const TORCH = [
  [830, 206],
  [1130, 196],
] as const;

/* ── The niches of the relics ── */
const NICHE = { x: 1212, w: 31, h: 40, cols: 4, rows: 3 };
export const niches = (ids: string[]) => ids.slice(0, NICHE.cols * NICHE.rows).map((id, i) => ({ id, x: NICHE.x + (i % NICHE.cols) * (NICHE.w + 4) + NICHE.w / 2, y: 252 - Math.floor(i / NICHE.cols) * (NICHE.h + 9) }));
const TONES: Record<string, string> = { void: "#141317", coal: "#2c2b31", stone: "#5a5860", iron: "#4a4b55", steel: "#8b8f9d", bone: "#d9d2c3", parchment: "#cfc3a8", wood: "#6a5445", brass: "#a58a5c", gold: "#d9b765", leather: "#6b4434", blood: "#a51f34", glass: "#8fa6b4", accent: "#d7263d", ember: "#ee8a3a", moon: "#b9c6ec", sage: "#7ea384" };
/** A relic of the reliquary, engraved again at the size of a niche. */
function relic(g: G, pieces: Piece[], x: number, y: number, s: number) {
  g.save();
  g.translate(x - 60 * s, y - 116 * s);
  g.scale(s, s);
  g.lineJoin = g.lineCap = "round";
  for (const p of pieces) {
    const c = TONES[p.k === "line" && !p.tone ? "void" : p.tone!] ?? T.stone;
    if (p.k === "bead") {
      fill(g, disc(p.x, p.y, p.r), c, "#141317", 1.4);
      continue;
    }
    const d = new Path2D(p.d);
    if (p.k === "body") {
      fill(g, d, c, "#141317", 4);
      hatch(g, d, [0, 0, 120, 120], { a: -0.9, gap: 6, w: 1.2, c: "#141317", alpha: 0.5 });
      g.strokeStyle = "#e6dfd1";
      g.lineWidth = 1.3;
      g.stroke(d);
    } else if (p.k === "flat") fill(g, d, c);
    else {
      if (p.k === "bar") ((g.strokeStyle = "#141317"), (g.lineWidth = p.w + 3), g.stroke(d));
      g.strokeStyle = c;
      g.lineWidth = Math.max(1.4, p.w);
      g.stroke(d);
    }
  }
  g.restore();
}
function wallOfNiches(g: G, ids: string[]) {
  const { x, w, h, cols, rows } = NICHE;
  const W = cols * (w + 4) + 8;
  fill(g, rect(x - 8, 252 - (rows - 1) * (h + 9) - h - 9, W + 4, rows * (h + 9) + 8), T.stone, T.joint, 1.5);
  masonry(g, x - 8, 252 - (rows - 1) * (h + 9) - h - 9, W + 4, rows * (h + 9) + 8, { row: 12, seed: 18, fill: "#48464d" });
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1.1;
  g.strokeRect(x - 6.5, 252 - (rows - 1) * (h + 9) - h - 7.500, W + 1, rows * (h + 9) + 5);
  for (let i = 0; i < cols * rows; i++) {
    const nx = x + (i % cols) * (w + 4);
    const ny = 252 - Math.floor(i / cols) * (h + 9);
    const p = arch(nx, ny, w, h, 0.62);
    fill(g, p, "#17151a", T.joint, 1.6);
    within(g, p, () => shade(g, nx, ny - h, w, h, "top", { gap: 2.2, w: 1.2, c: "#09080a" }));
    g.strokeStyle = T.stoneLit;
    g.lineWidth = 0.9;
    g.stroke(arch(nx - 1.5, ny, w + 3, h + 1.8, 0.62));
    fill(g, rect(nx - 2, ny, w + 4, 3), T.stoneLit, T.joint, 0.8);
    // Nothing there: a little dust, a thread.
    if (!ids[i]) stroke(g, [nx + 4, ny - 2, nx + 12, ny - 3, nx + 22, ny - 1.8], "#3a3840", 1);
  }
  for (const n of niches(ids)) relic(g, RELICS[n.id] ?? [], n.x, n.y - 1, 0.29);
}

/* ── The Grimoire ── */
function altar(g: G) {
  const x = 690;
  // Steps, then a lectern: a raven of iron, wings open, carries the book.
  fill(g, rect(x - 66, Y - 8, 132, 8), T.stone, T.joint, 1.2);
  fill(g, rect(x - 50, Y - 16, 100, 8), T.stone, T.joint, 1.2);
  for (const [w, y] of [[66, Y - 8], [50, Y - 16]] as const) stroke(g, [x - w + 1, y + 1, x + w - 1, y + 1], T.stoneLit, 1.1);
  for (const [ax] of ALTAR) {
    fill(g, rect(ax - 7, Y - 28, 14, 20), T.stone, T.joint, 1);
    candleStick(g, ax, Y - 28, 8, 6);
  }
  fill(g, poly([x - 14, Y - 16, x - 8, Y - 24, x + 8, Y - 24, x + 14, Y - 16]), T.iron, T.ironLit, 1);
  stroke(g, [x, Y - 22, x, Y - 48], T.joint, 9);
  stroke(g, [x, Y - 22, x, Y - 48], T.iron, 6.6);
  stroke(g, [x - 2, Y - 22, x - 2, Y - 48], T.ironLit, 0.9);
  for (const s of [-1, 1]) {
    const wing = new Path2D(`M${x} ${Y - 50} C${x + s * 12} ${Y - 66} ${x + s * 28} ${Y - 72} ${x + s * 40} ${Y - 74} L${x + s * 36} ${Y - 66} L${x + s * 33} ${Y - 67} L${x + s * 28} ${Y - 58} L${x + s * 24} ${Y - 60} L${x + s * 17} ${Y - 51} L${x + s * 12} ${Y - 52} L${x} ${Y - 42} Z`);
    fill(g, wing, "#23232a", T.ironLit, 1);
    for (let i = 0; i < 4; i++) stroke(g, [x + s * (5 + i * 7), Y - 52 - i * 4, x + s * (13 + i * 6.4), Y - 54 - i * 3.4], T.ironLit, 0.8);
  }
  fill(g, new Path2D(`M${x - 5} ${Y - 48} C${x - 7} ${Y - 58} ${x + 4} ${Y - 60} ${x + 5} ${Y - 53} L${x + 13} ${Y - 51} L${x + 4} ${Y - 48} Z`), "#23232a", T.ironLit, 1);
  g.fillStyle = T.crimson;
  g.fill(disc(x + 2, Y - 54, 1.3));
  // The book: open, heavy, its clasps hanging, a ribbon.
  const [bx, by] = [x, Y - 78];
  fill(g, new Path2D(`M${bx - 34} ${by + 4} L${bx} ${by + 10} L${bx + 34} ${by + 4} L${bx + 34} ${by + 9} L${bx} ${by + 15} L${bx - 34} ${by + 9} Z`), "#4a1420", T.joint, 1.2);
  for (const s of [-1, 1]) {
    const page = new Path2D(`M${bx} ${by + 9} C${bx + s * 9} ${by - 2} ${bx + s * 22} ${by - 4} ${bx + s * 32} ${by} L${bx + s * 32} ${by + 5} C${bx + s * 22} ${by + 2} ${bx + s * 9} ${by + 3} ${bx} ${by + 11} Z`);
    fill(g, page, "#ded3ba", T.joint, 1);
    for (let i = 0; i < 3; i++) stroke(g, [bx + s * (6 + i), by + 3.4 - i * 1.9 + 0.6, bx + s * 17, by - 0.6 + i * 1.2, bx + s * 29, by + 1.2 + i * 1.1], "#6b5436", 0.7);
    fill(g, rect(bx + s * 32 - 2, by + 3, 4, 6), T.brass, T.joint, 0.8);
  }
  fill(g, poly([bx - 1.5, by + 11, bx + 1.500, by + 11, bx + 3, by + 28, bx, by + 24, bx - 2, by + 28]), T.crimson, T.clothDark, 0.7);
  chain(g, bx - 34, by + 8, bx - 46, Y - 18, 10);
  chain(g, bx + 34, by + 8, bx + 46, Y - 18, 10);
}

/* ── The throne ── */
function throne(g: G, x: number) {
  fill(g, rect(x - 46, Y - 8, 92, 8), T.stone, T.joint, 1.2);
  stroke(g, [x - 45, Y - 7, x + 45, Y - 7], T.stoneLit, 1.1);
  const back = new Path2D(`M${x - 23} ${Y - 8} L${x - 23} ${Y - 104} L${x - 17} ${Y - 122} L${x - 11} ${Y - 106} Q${x} ${Y - 152} ${x + 11} ${Y - 106} L${x + 17} ${Y - 122} L${x + 23} ${Y - 104} L${x + 23} ${Y - 8} Z`);
  fill(g, back, "#4a3f47", T.joint, 1.6);
  hatch(g, back, [x, Y - 150, 24, 144], { a: 1.3, gap: 3.4, w: 0.9 });
  g.strokeStyle = T.woodLit;
  g.lineWidth = 1.2;
  g.stroke(back);
  const pad = arch(x - 14, Y - 48, 28, 60, 0.7);
  fill(g, pad, T.cloth, T.joint, 1.2);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) fill(g, disc(x - 6 + k * 12, Y - 90 + i * 12, 1.3), T.brassLit);
  fill(g, disc(x, Y - 122, 5), T.crimson, T.brassLit, 1.2);
  for (const s of [-1, 1]) {
    fill(g, poly([x + s * 21, Y - 46, x + s * 33, Y - 46, x + s * 33, Y - 8, x + s * 21, Y - 8]), "#3a3137", T.joint, 1.3);
    stroke(g, [x + s * 20, Y - 47, x + s * 36, Y - 47], T.woodLit, 2.4);
    skull(g, x + s * 31, Y - 48, 0.62, s as 1 | -1);
  }
  fill(g, rect(x - 21, Y - 40, 42, 9), T.cloth, T.joint, 1.2);
  stroke(g, [x - 20, Y - 39, x + 20, Y - 39], T.clothLit, 1);
  fill(g, rect(x - 21, Y - 31, 42, 23), "#2c252a", T.joint, 1.1);
}

/* ── Behind the bars ── */
const SW = 460;
const SH = Math.round((SW * BEAST_H) / BEAST_W);
/**
 * The horror of the boss, seen against its own dark. It is long to engrave (tens of milliseconds): its
 * poses are cut once, one now and then, and played forth and back.
 */
const POSES = 14;
const BEAT = 0.13;
let poses: HTMLCanvasElement[] = [];
let posesOf = "";
let cutAt = -9;
function shadow(foe: Foe, t: number): HTMLCanvasElement | null {
  const key = `${foe.id}|${foe.hp}|${foe.enraged}`;
  if (key !== posesOf) ((posesOf = key), (poses = []), (cutAt = -9));
  if (poses.length < POSES && Math.abs(t - cutAt) > 0.4) {
    cutAt = t;
    poses.push(cut(foe, 3 + poses.length * BEAT));
  }
  const n = poses.length;
  if (n < 2) return poses[0] ?? null;
  const k = Math.floor(t / BEAT) % (2 * n - 2);
  return poses[k < n ? k : 2 * n - 2 - k]!;
}
function cut(foe: Foe, t: number) {
  const c = Object.assign(document.createElement("canvas"), { width: SW, height: SH });
  const g = c.getContext("2d")!;
  // It looks at whoever comes in: to the left.
  const k = SW / BEAST_W;
  g.setTransform(-k, 0, 0, k, SW, 0);
  try {
    BEASTS[beastOf(foe.id, foe.stat)].draw(g, { t, hp: foe.hp, rage: foe.enraged ? 1 : 0, recoil: 0, strike: 0 });
  } catch {
    // A beast that cannot be drawn is still there, in the dark.
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = "source-atop";
  const dark = g.createLinearGradient(0, 0, 0, SH);
  dark.addColorStop(0, "rgba(12,9,13,.12)");
  dark.addColorStop(1, "rgba(12,9,13,.5)");
  g.fillStyle = dark;
  g.fillRect(0, 0, SW, SH);
  return c;
}
function gateBack(g: G) {
  const { x, w, h } = GATE;
  const p = arch(x - w / 2, Y, w, h, 0.62);
  fill(g, arch(x - w / 2 - 20, Y, w + 40, h + 24, 0.62), T.stone, T.joint, 1.8);
  // Stones of the arch.
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const cy = Y - h * 0.46;
    stroke(g, [x + Math.cos(a) * (w / 2 + 1), cy + Math.sin(a) * h * 0.5, x + Math.cos(a) * (w / 2 + 19), cy + Math.sin(a) * (h * 0.5 + 20)], T.joint, 1.3);
  }
  for (let i = 1; i < 6; i++) for (const s of [-1, 1]) stroke(g, [x + s * (w / 2), Y - i * 17, x + s * (w / 2 + 20), Y - i * 17], T.joint, 1.2);
  g.strokeStyle = T.stoneLit;
  g.lineWidth = 1.2;
  g.stroke(arch(x - w / 2 - 17, Y, w + 34, h + 20, 0.62));
  fill(g, p, "#151116", T.joint, 2);
  within(g, p, () => {
    masonry(g, x - w / 2, Y - h, w, h, { row: 15, seed: 6, fill: "#1b161c", line: "#0b090c", lit: "#3a3038" });
    shade(g, x - w / 2, Y - h, w, h, "top", { gap: 2.4, w: 2, c: "#080608", depth: 0.8 });
    for (let i = 0; i < 6; i++) bone(g, x - 70 + i * 25, Y - 4 - (i % 2) * 3, 15 + (i % 3) * 5, (i % 3) * 0.3 - 0.2);
    skull(g, x + 44, Y - 3, 0.95, -1);
    skull(g, x + 60, Y - 2, 0.8, 1);
  });
  skull(g, x, Y - h - 9, 1.15);
}
function bars(g: G) {
  const { x, w, h } = GATE;
  const p = arch(x - w / 2, Y, w, h, 0.62);
  within(g, p, () => {
    for (let i = 0; i <= 8; i++) {
      const bx = x - w / 2 + 8 + (i * (w - 16)) / 8;
      stroke(g, [bx, Y - h, bx, Y - 8], "#0d0c0f", 7);
      stroke(g, [bx, Y - h, bx, Y - 8], "#3b3c46", 4.8);
      stroke(g, [bx - 1.4, Y - h, bx - 1.4, Y - 9], "#8d909e", 0.9);
      fill(g, poly([bx - 3.4, Y - 9, bx + 3.4, Y - 9, bx, Y - 1]), "#3b3c46", "#8d909e", 0.8);
    }
    for (const f of [0.14, 0.36, 0.58, 0.8]) {
      const by = Y - h * f;
      stroke(g, [x - w / 2, by, x + w / 2, by], "#0d0c0f", 7);
      stroke(g, [x - w / 2, by, x + w / 2, by], "#3b3c46", 4.8);
      stroke(g, [x - w / 2, by - 1.4, x + w / 2, by - 1.4], "#8d909e", 0.9);
      for (let i = 0; i <= 8; i++) fill(g, disc(x - w / 2 + 8 + (i * (w - 16)) / 8, by, 3.2), "#565864", "#0d0c0f", 0.9);
    }
  });
}
/** Heads on the wall: what each beast left. The last ones first. */
export function wall(slain: Citadel["crypt"]["slain"]) {
  return slain
    .slice(-6)
    .reverse()
    .map((s, i) => ({ s, x: [1440, 1477, 1440, 1477, 1744, 1744][i]!, y: 112 + [0, 0, 37, 37, 6, 46][i]! }));
}

export const crypt: RoomArt = {
  dim: 0.92,
  key: (s) => `${s.crypt.slain.map((b) => b.id).join()}|${s.crypt.relics.join()}|${s.crypt.foe ? 1 : 0}`,
  back(g, s) {
    const c = s.crypt;
    backWall(g, 576, 44, 1224, 286, 91, { row: 24, fill: "#353139" });
    vault(g, 576, 1046, 44, 118, 3);
    masonry(g, 1046, 44, 160, 90, { seed: 13, row: 20 });
    vault(g, 1206, 1800, 44, 112, 3);
    for (const x of [586, 733, 890, 1206, 1404, 1790]) column(g, x, 112, x === 890 ? Y : Y, 22, { seed: 4 });
    // Under the stairs: a tomb, and its king of stone.
    stair(g, CRYPT, { solid: 32, seed: 11 });
    newel(g, 832, Y, 48);
    const tx = 1086;
    fill(g, rect(tx - 62, Y - 48, 124, 48), T.stone, T.joint, 1.5);
    for (let i = 0; i < 4; i++) {
      const a = arch(tx - 56 + i * 29, Y - 6, 24, 34, 0.6);
      fill(g, a, "#39363e", T.joint, 1);
      hatch(g, a, [tx - 56 + i * 29, Y - 42, 24, 38], { a: 0.9, gap: 3, w: 0.8 });
      fill(g, new Path2D(`M${tx - 48 + i * 29} ${Y - 7} l0 -13 q4 -7 8 0 l0 13 Z`), "#6c6970", T.joint, 0.8);
      fill(g, disc(tx - 44 + i * 29, Y - 26, 3), "#6c6970", T.joint, 0.8);
    }
    fill(g, rect(tx - 67, Y - 55, 134, 8), T.stoneLit, T.joint, 1.2);
    fill(g, new Path2D(`M${tx - 58} ${Y - 56} L${tx - 52} ${Y - 64} C${tx - 30} ${Y - 72} ${tx + 20} ${Y - 72} ${tx + 34} ${Y - 63} L${tx + 38} ${Y - 56} Z`), "#7c7980", T.joint, 1.2);
    for (let i = 0; i < 6; i++) stroke(g, [tx - 48 + i * 13, Y - 57, tx - 44 + i * 13, Y - 66], T.joint, 0.8);
    fill(g, disc(tx + 46, Y - 63, 8, 6.6), "#8a868e", T.joint, 1.1);
    for (const k of [-4, 0, 4]) fill(g, poly([tx + 46 + k - 2, Y - 69, tx + 46 + k, Y - 75, tx + 46 + k + 2, Y - 69]), T.brass, T.joint, 0.7);
    stroke(g, [tx - 20, Y - 71, tx + 24, Y - 71], T.ironLit, 2.4);
    stroke(g, [tx + 14, Y - 75, tx + 14, Y - 67], T.ironLit, 2);
    for (const [x, y] of TORCH) sconce(g, x, y);
    altar(g);
    banner(g, 690, 124, 34, 74, "eye");
    for (const [x, y] of WAX) {
      skull(g, x, y + 8, 0.95, x < 900 ? 1 : -1);
      candleStick(g, x, y - 8, 7, 5);
    }
    if (c.state === "mute" || c.state === "sealed") {
      gateBack(g);
      bars(g);
      wallOfNiches(g, []);
      skirting(g, 576, Y, 1224);
      return closed(g, "crypt", 1360, 1560, 150);
    }
    wallOfNiches(g, c.relics);
    gateBack(g);
    throne(g, 1452);
    candelabra(g, 1392, Y - 7, 92, 3);
    candelabra(g, 1510, Y - 7, 92, 3);
    for (const t of wall(c.slain)) {
      g.save();
      g.translate(t.x - 19, t.y - 4);
      g.scale(0.2, 0.2);
      trophy(g, BEASTS[beastOf(t.s.id, t.s.stat)].trophy);
      g.restore();
    }
    if (!c.slain.length) fill(g, disc(1458, 128, 2.4), T.ironLit, T.joint, 0.8);
    if (!c.foe) bars(g);
    chain(g, 1514, 92, 1706, 92, 9);
    const r = rng(8);
    for (let i = 0; i < 9; i++) bone(g, 1140 + r() * 60, Y - 9 - r() * 4, 9 + r() * 8, r() * 3);
    skirting(g, 576, Y, 1224);
    cobweb(g, 598, 114, 1, 54);
    cobweb(g, 1392, 110, -1, 44);
    cobweb(g, 1778, 114, -1, 62);
  },
  live(g, s, f) {
    const foe = s.crypt.foe;
    if (!foe || !f.sees(GATE.x, 100)) return;
    const { x, w, h } = GATE;
    within(g, arch(x - w / 2, Y, w, h, 0.62), () => {
      const c = shadow(foe, f.t);
      if (!c) return;
      const bw = 268;
      const bh = (bw * SH) / SW;
      const breath = Math.sin(f.t * 1.1) * 2;
      g.drawImage(c, x - bw / 2 - 4 + Math.sin(f.t * 0.35) * 6, Y - bh + 6 - breath, bw, bh + breath);
    });
    bars(g);
  },
  glow(g, s, f) {
    flames(g, TIPS, 4.2, f.t);
    flames(g, TIPS2, 4.2, f.t);
    flames(g, WAX.map(([x, y]) => [x, y - 18] as const), 3.6, f.t);
    flames(g, ALTAR.map(([x]) => [x, Y - 40] as const), 3.8, f.t);
    flames(g, TORCH.map(([x, y]) => [x, y - 14] as const), 5, f.t);
    // The Grimoire breathes; letters leave it.
    const k = 0.6 + 0.25 * Math.sin(f.t * 1.3);
    halo(g, 690, Y - 80, 70, BLOODY, k);
    for (let i = 0; i < 9; i++) {
      const p = (f.t * 0.11 + i * 0.111) % 1;
      const x = 690 + Math.sin(i * 2.4 + f.t * 0.5) * (10 + p * 22);
      const y = Y - 82 - p * 74;
      const a = Math.sin(p * Math.PI) * 0.85;
      g.strokeStyle = `rgba(247,178,124,${a})`;
      g.lineWidth = 1.1;
      g.beginPath();
      const z = 2.6 + (i % 3);
      if (i % 3 === 0) (g.moveTo(x, y - z), g.lineTo(x, y + z), g.moveTo(x - z * 0.6, y - z * 0.3), g.lineTo(x + z * 0.6, y + z * 0.3));
      else if (i % 3 === 1) (g.moveTo(x - z * 0.6, y + z), g.lineTo(x, y - z), g.lineTo(x + z * 0.6, y + z));
      else (g.arc(x, y, z * 0.7, 0.6, 5.2), g.moveTo(x, y), g.lineTo(x + z, y));
      g.stroke();
    }
    const foe = s.crypt.foe;
    if (foe) {
      const a = (foe.enraged ? 0.75 : 0.4) + 0.2 * Math.sin(f.t * (foe.enraged ? 3.4 : 1.1));
      halo(g, GATE.x - 18, Y - 92, foe.enraged ? 150 : 110, BLOODY, a);
    }
    for (const [i, n] of niches(s.crypt.relics).entries()) halo(g, n.x, n.y - 16, 22, WARM, 0.32 + 0.1 * Math.sin(f.t * 1.4 + i));
  },
  lights: (s, f) => [
    { x: 690, y: Y - 80, r: 170, c: BLOODY, a: 0.6 + 0.12 * Math.sin(f.t * 1.3) },
    { x: 690, y: Y - 52, r: 180, c: WARM, a: 0.72, flame: 3 },
    { x: 790, y: Y - 30, r: 110, c: WARM, a: 0.5, flame: 4 },
    { x: 1052, y: Y - 30, r: 130, c: WARM, a: 0.6, flame: 7 },
    { x: 830, y: 192, r: 190, c: WARM, a: 0.7, flame: 11 },
    { x: 1130, y: 182, r: 210, c: WARM, a: 0.76, flame: 13 },
    lampOf(TIPS, 170, 0.86),
    lampOf(TIPS2, 170, 0.86),
    ...(s.crypt.relics.length ? [{ x: 1278, y: 200, r: 120, c: WARM, a: 0.5, flame: 2 }] : [{ x: 1278, y: 200, r: 100, c: COOL, a: 0.24 }]),
    { x: GATE.x, y: Y - 90, r: 180, c: s.crypt.foe ? BLOODY : COOL, a: s.crypt.foe ? 0.5 + 0.16 * flicker(f.t, 1) * Math.sin(f.t * (s.crypt.foe.enraged ? 3.4 : 1.1)) : 0.3 },
    { x: 930, y: 150, r: 150, c: COOL, a: 0.2 },
  ],
  named: (s): Named[] => [
    ...(s.crypt.foe ? [{ x: GATE.x, y: Y - 196, r: 82, name: s.crypt.foe.title, say: s.crypt.foe.enraged ? "foeRage" : "foe", n: Math.round(clamp(s.crypt.foe.hp) * 100), m: s.crypt.foe.left }] : []),
    ...wall(s.crypt.slain).map((t) => ({ x: t.x, y: t.y + 8, r: 17, name: t.s.title, say: "slain" })),
    ...niches(s.crypt.relics).map((n) => ({ x: n.x, y: n.y - NICHE.h, r: 15, name: n.id, say: "relic" })),
  ],
};
