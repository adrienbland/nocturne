import { COOL, PALE, WARM, type Named, type RoomArt } from "../art";
import { halo } from "../light";
import { barrel, chain, crate, post, skirting } from "../parts";
import { arch, clamp, disc, fill, hatch, hole, lerp, masonry, mixHex, poly, rect, rng, shade, stroke, T, type G, type Rand } from "../pen";
import type { Plant } from "../state";
import { closed, flames, lantern, rubble } from "./kit";

const X0 = 1836;
const X1 = 2500;
const TOP = -400;
/** Where the glass begins, and where the roof does. */
const SILL = -96;
const EAVE = -246;
const LAMPS = [
  [1966, -226],
  [2250, -226],
] as const;

/** Beds of stone along the wall: one place for each habit. */
export function plot(plants: Plant[]) {
  const n = Math.min(14, plants.length);
  const x0 = 1890;
  const x1 = 2336;
  return plants.slice(0, n).map((p, i) => ({ p, x: n === 1 ? 2080 : lerp(x0, x1, (i + 0.5) / n), k: n > 9 ? 0.74 : n > 6 ? 0.88 : 1 }));
}
/** 0 a seed, 1 a plant that has lived for two months. */
export const grown = (streak: number) => clamp(Math.log1p(streak) / Math.log1p(66));

const GREEN = ["#5d8264", "#7ea384", "#24372b"] as const;
const DEAD = ["#7a6749", "#a48f68", "#2c241a"] as const;
interface Tone {
  leaf: string;
  lit: string;
  line: string;
}
function leaf(g: G, x: number, y: number, l: number, a: number, w: number, c: Tone) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const p = new Path2D(`M0 0 C${l * 0.3} ${-w} ${l * 0.75} ${-w * 0.8} ${l} 0 C${l * 0.75} ${w * 0.7} ${l * 0.3} ${w} 0 0 Z`);
  fill(g, p, c.leaf, c.line, 0.9);
  stroke(g, [l * 0.08, 0, l * 0.88, 0], c.lit, 0.8);
  g.restore();
}
/** A stem as a curve; gives back points along it. */
function stem(g: G, x: number, y: number, h: number, lean: number, c: Tone, w = 2.4) {
  const at = (f: number): [number, number] => [x + lean * f * f, y - h * f + Math.abs(lean) * 0.3 * f * f * f];
  const pts: number[] = [];
  for (let i = 0; i <= 10; i++) pts.push(...at(i / 10));
  g.lineCap = "round";
  stroke(g, pts, c.line, w + 1.6);
  stroke(g, pts, c.leaf, w);
  stroke(g, pts.map((v, i) => (i % 2 ? v : v - w * 0.24)), c.lit, 0.7);
  return at;
}
type Kind = (g: G, x: number, y: number, k: number, d: number, open: boolean, c: Tone, r: Rand) => void;
/** Six plants, two for each virtue at most: always the same for the same habit. `k` is their age, `d` how dry they are, `open` whether they flower today. */
const KINDS: Record<"oak" | "thistle" | "lily" | "foxglove" | "fern" | "rose", Kind> = {
  // The oak of those who lift stones.
  oak(g, x, y, k, d, open, c, r) {
    const h = 20 + 92 * k;
    const at = stem(g, x, y, h, d * 12, { ...c, leaf: "#5b4a3c", lit: "#8a7768", line: "#1b1512" }, 2 + 5 * k);
    const n = Math.round(3 + k * 9);
    for (let i = 0; i < n; i++) {
      const f = 0.42 + (0.58 * i) / n;
      const [px, py] = at(f);
      const s = i % 2 ? 1 : -1;
      const l = (1.2 - f) * 40 * k + 7;
      stroke(g, [px, py, px + s * l, py - l * 0.55 + d * 14], "#1b1512", 2.6);
      stroke(g, [px, py, px + s * l, py - l * 0.55 + d * 14], "#5b4a3c", 1.5);
      const m = d > 0.7 ? 1 : 5;
      for (let q = 0; q < m; q++) {
        const e = 0.45 + (q / m) * 0.6;
        const lx = px + s * l * e;
        const ly = py + (-l * 0.55 + d * 14) * e;
        fill(g, disc(lx + (r() - 0.5) * 9, ly + (r() - 0.5) * 8, 5 + r() * 3.4 * k, 4 + r() * 2.6), q % 2 ? c.leaf : mixHex(hex(c.leaf), hex(c.lit), 0.45), c.line, 0.9);
      }
      if (open && i % 3 === 0) fill(g, disc(px + s * l, py - l * 0.55 + 6, 2.4, 3.2), T.brass, T.joint, 0.8);
    }
  },
  // The thistle: quick, sharp.
  thistle(g, x, y, k, d, open, c) {
    const n = 1 + Math.round(k * 3);
    for (let i = 0; i < n; i++) {
      const o = i - (n - 1) / 2;
      const at = stem(g, x + o * 5, y, 24 + 62 * k - Math.abs(o) * 11, o * 11 + d * 22, c, 2.2);
      for (let q = 1; q < 4; q++) {
        const [px, py] = at(q * 0.24);
        for (const s of [-1, 1]) {
          const l = 13 * (0.6 + k * 0.7);
          fill(g, poly([px, py, px + s * l * 0.4, py - 5 + d * 5, px + s * l * 0.5, py - 1, px + s * l, py - 6 + d * 12, px + s * l * 0.6, py + 3]), c.leaf, c.line, 0.8);
        }
      }
      const [tx, ty] = at(1);
      fill(g, disc(tx, ty - 2, 4.6, 5.2), c.leaf, c.line, 1);
      for (let q = -2; q <= 2; q++) stroke(g, [tx - 4, ty - 2 + q * 1.7, tx + 4, ty - 2 - q * 1.7], c.line, 0.6);
      const f = open ? 1 : 0.45;
      for (let q = -4; q <= 4; q++) stroke(g, [tx + q * 0.7, ty - 6, tx + q * 2.1 * f, ty - 9 - 7 * f + Math.abs(q)], d > 0.4 ? DEAD[1] : q % 2 ? "#c05a78" : "#e58ea4", 1.2);
    }
  },
  // The night lily: it lasts.
  lily(g, x, y, k, d, open, c) {
    for (let i = 0; i < 4 + k * 5; i++) {
      const s = i % 2 ? 1 : -1;
      leaf(g, x, y, 24 + k * 30 - i * 2, -Math.PI / 2 + s * (0.3 + i * 0.13 + d * 0.8), 4.6, c);
    }
    const n = 1 + Math.round(k * 2);
    for (let i = 0; i < n; i++) {
      const o = i - (n - 1) / 2;
      const at = stem(g, x, y, 30 + 66 * k - Math.abs(o) * 14, o * 21 + d * 26, c, 2);
      const [tx, ty] = at(1);
      const w = open ? 13 : 5;
      const pale = d > 0.4 ? DEAD[1] : "#e9e4f2";
      for (const [q, l] of [[-1, 0.9], [1, 0.9], [-0.45, 1.1], [0.45, 1.1], [0, 1.16]] as const) {
        const p = new Path2D(`M${tx} ${ty + 3} C${tx + q * w * 0.3 - 3} ${ty - 6} ${tx + q * w - 2} ${ty - 9 * l} ${tx + q * w * 1.15} ${ty - 15 * l} C${tx + q * w * 0.9 + 3} ${ty - 8 * l} ${tx + q * w * 0.4 + 3} ${ty - 4} ${tx} ${ty + 3} Z`);
        fill(g, p, pale, "#4a4658", 0.9);
      }
      if (open && d < 0.4) for (const q of [-1, 0, 1]) (stroke(g, [tx, ty - 1, tx + q * 4, ty - 13], T.brassLit, 0.9), fill(g, disc(tx + q * 4, ty - 13.6, 1.3), T.brassLit));
    }
  },
  // The foxglove, for those who read.
  foxglove(g, x, y, k, d, open, c) {
    for (let i = 0; i < 6; i++) leaf(g, x, y, 17 + k * 12, -Math.PI / 2 + (i - 2.5) * 0.48 + d * 0.5, 5, c);
    const n = k > 0.55 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const at = stem(g, x + (j ? 9 : -2), y, (32 + 84 * k) * (j ? 0.72 : 1), (j ? 11 : -3) + d * 26, c, 2.4);
      const m = Math.round(4 + k * 10);
      for (let i = 0; i < m; i++) {
        const f = 0.36 + (0.62 * i) / m;
        const [px, py] = at(f);
        const s = i % 2 ? 1 : -1;
        const z = (1.16 - f) * 1.25 * (open ? 1 : 0.62);
        const p = new Path2D(`M${px} ${py} q${s * 7 * z} ${-1 * z} ${s * 10 * z} ${8 * z} l${-s * 2 * z} ${3 * z} l${-s * 6 * z} ${0.6 * z} q${-s * 1 * z} ${-6 * z} ${-s * 2 * z} ${-11.6 * z} Z`);
        fill(g, p, d > 0.4 ? DEAD[0] : j ? "#8d6a94" : "#a27aa6", "#2d1f33", 0.9);
        if (open && z > 0.5) fill(g, disc(px + s * 7 * z, py + 9 * z, 2.7 * z, 1.4 * z), "#efe0ea", "#2d1f33", 0.5);
      }
    }
  },
  // The fern of quiet people: it unrolls.
  fern(g, x, y, k, d, open, c) {
    const n = Math.round(4 + k * 6);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) / n;
      const h = (30 + 62 * k) * (1 - Math.abs(o) * 0.5);
      const at = stem(g, x + o * 8, y, h, o * 105 * (0.5 + k * 0.6) + d * 14, c, 1.5);
      const m = Math.round(7 + k * 6);
      for (let q = 2; q < m; q++) {
        const f = q / m;
        const [px, py] = at(f);
        const l = Math.sin(f * Math.PI * 0.92) * (9 + 8 * k);
        for (const s of [-1, 1]) leaf(g, px, py, l, (s > 0 ? -0.35 : Math.PI + 0.35) + o * 0.9 + d * s * 0.9, 2.3, c);
      }
      const [tx, ty] = at(1);
      g.strokeStyle = c.lit;
      g.lineWidth = 1.6;
      g.beginPath();
      for (let q = 0; q < 16; q++) g.lineTo(tx + Math.cos(q * 0.62) * (5.4 - q * 0.32), ty + Math.sin(q * 0.62) * (5.4 - q * 0.32) - 2);
      g.stroke();
      if (open && i % 2) fill(g, disc(tx, ty - 9, 1.4), T.brassLit);
    }
  },
  // The rose climbs an iron arch: it wants to be seen.
  rose(g, x, y, k, d, open, c, r) {
    const h = 30 + 88 * k;
    for (const s of [-1, 1]) stroke(g, [x + s * 12, y, x + s * 12, y - h * 0.78], T.iron, 2.4);
    g.strokeStyle = T.iron;
    g.lineWidth = 2.4;
    g.beginPath();
    g.arc(x, y - h * 0.78, 12, Math.PI, 0);
    g.stroke();
    for (let q = 1; q < 4; q++) stroke(g, [x - 12, y - (h * 0.78 * q) / 4, x + 12, y - (h * 0.78 * q) / 4], T.iron, 1.6);
    const n = Math.round(5 + k * 13);
    const pts: number[] = [];
    for (let i = 0; i <= n * 2; i++) {
      const f = i / (n * 2);
      pts.push(x + Math.sin(f * 7.4) * 14, y - h * f * (1 - d * 0.12));
    }
    stroke(g, pts, c.line, 3.6);
    stroke(g, pts, c.leaf, 2);
    for (let i = 1; i <= n; i++) {
      const px = pts[i * 4 - 2] ?? x;
      const py = pts[i * 4 - 1] ?? y;
      const s = i % 2 ? 1 : -1;
      leaf(g, px, py, 10, s > 0 ? -0.4 + d : Math.PI + 0.4 - d, 3.6, c);
      leaf(g, px, py, 8, s > 0 ? -1.2 + d : Math.PI + 1.2 - d, 3, c);
      if (i % 2 === 0 || k < 0.3) {
        const R = (open ? 5.6 : 3.2) * (0.8 + r() * 0.4);
        const rx = px + s * -5;
        const ry = py - 3 + d * 7;
        fill(g, disc(rx, ry, R), d > 0.4 ? "#6b3f36" : T.cloth, "#2a0710", 1);
        g.strokeStyle = d > 0.4 ? DEAD[1] : "#f0707f";
        g.lineWidth = 0.9;
        for (const [q, a] of [[0.72, 0.4], [0.46, 2.4], [0.2, 4]] as const) (g.beginPath(), g.arc(rx, ry, R * q, a, a + 3.6), g.stroke());
      }
    }
  },
};
const SEEDS: Record<Plant["stat"], (keyof typeof KINDS)[]> = { arcana: ["foxglove", "fern"], forge: ["oak", "thistle"], dominion: ["rose", "thistle"], vitality: ["lily", "oak"] };
const hex = (c: string) => (c.startsWith("#") ? c : `#${c.match(/\d+/g)!.map((v) => (+v).toString(16).padStart(2, "0")).join("")}`);

const hash = (id: string) => id.split("").reduce((n, q) => (n * 33 + q.charCodeAt(0)) & 0xffff, 5);

function drawPlant(g: G, p: Plant, x: number, y: number, k: number) {
  const age = grown(p.streak);
  const d = p.dry;
  const mix = (i: 0 | 1 | 2) => hex(mixHex(GREEN[i], DEAD[i], clamp(d * 1.25)));
  const c: Tone = { leaf: mix(0), lit: mix(1), line: mix(2) };
  const r = rng(hash(p.id));
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  if (p.streak === 0 && d < 0.05) {
    // Just sown: two leaves.
    stem(g, 0, 0, 11, 1, c, 1.6);
    leaf(g, 1, -10, 9, -0.6, 3, c);
    leaf(g, 0, -10, 9, Math.PI + 0.6, 3, c);
  } else KINDS[SEEDS[p.stat]?.[hash(p.id) % 2] ?? "oak"](g, 0, 0, Math.max(age, d > 0.05 ? 0.24 : 0), d, p.today && d < 0.3, c, r);
  if (d > 0.4) for (let i = 0; i < 6; i++) leaf(g, -20 + r() * 40, 9 + r() * 2, 7, r() * 3, 2.4, c);
  g.restore();
}

/** The iron of the glasshouse: uprights, a pointed roof, tracery. */
function frame(g: G) {
  const bays = 6;
  const w = (X1 - X0) / bays;
  const bar = (pts: number[], t = 5) => {
    stroke(g, pts, T.joint, t + 2);
    stroke(g, pts, "#41454a", t);
    stroke(g, pts.map((v, i) => (i % 2 ? v : v - t * 0.28)), "#8b9290", 0.9);
  };
  const thin = (pts: number[]) => (stroke(g, pts, T.joint, 2.4), stroke(g, pts, "#565b5e", 1.3));
  const mid = (X0 + X1) / 2;
  const roof = (x: number) => lerp(EAVE, TOP + 6, 1 - Math.abs(x - mid) / (mid - X0));
  for (let i = 0; i < bays; i++) {
    const x = X0 + i * w;
    for (let k = 1; k < 4; k++) thin([x + (w * k) / 4, SILL, x + (w * k) / 4, EAVE + (k === 2 ? 0 : 14)]);
    for (const y of [-146, -196]) thin([x, y, x + w, y]);
    // Two lancets and a ring over each bay.
    for (const k of [0, 1]) {
      g.strokeStyle = T.joint;
      g.lineWidth = 3.4;
      const a = arch(x + (w * k) / 2 + 3, -196, w / 2 - 6, 46, 0.8);
      g.stroke(a);
      g.strokeStyle = "#6d7375";
      g.lineWidth = 1.7;
      g.stroke(a);
    }
    for (let k = 1; k < 3; k++) thin([x + (w * k) / 3, EAVE, x + (w * k) / 3 + (mid - x - (w * k) / 3) * 0.25, roof(x + (w * k) / 3 + (mid - x - (w * k) / 3) * 0.25)]);
  }
  for (let i = 0; i <= bays; i++) {
    const x = X0 + i * w;
    bar([x, 0, x, EAVE], 6);
    if (i > 0 && i < bays) bar([x, EAVE, x, roof(x)], 4);
  }
  for (const f of [0.34, 0.68]) thin([X0 + (mid - X0) * f, lerp(EAVE, TOP, f), X1 - (mid - X0) * f, lerp(EAVE, TOP, f)]);
  bar([X0, EAVE, X1, EAVE], 6);
  bar([X0, EAVE, mid, TOP + 6, X1, EAVE], 7);
  // Crockets of iron under the ridge.
  for (let i = 1; i < 22; i++) {
    const f = i / 22;
    const x = lerp(X0, X1, f);
    const y = roof(x);
    fill(g, disc(x, y + 8, 2.2), "#41454a", "#8b9290", 0.7);
  }
}
/** Ivy that has come in through a broken pane. */
function ivy(g: G, x: number, y: number, l: number, seed: number, dir: number) {
  const r = rng(seed);
  let px = x;
  let py = y;
  const pts = [px, py];
  for (let i = 0; i < l; i++) ((px += dir * (2 + r() * 7) + (r() - 0.5) * 5), (py += 5 + r() * 8), pts.push(px, py));
  stroke(g, pts, "#1a261e", 2.6);
  stroke(g, pts, "#4a6650", 1.3);
  const c: Tone = { leaf: "#3f5b47", lit: "#7ea384", line: "#18231b" };
  for (let i = 2; i < pts.length; i += 2) for (let k = 0; k < 2; k++) leaf(g, pts[i]!, pts[i + 1]!, 6 + r() * 6, r() * 6.3, 3.6, c);
}
function well(g: G, x: number) {
  fill(g, disc(x, -40, 33, 7), "#0c1016", T.joint, 1.2);
  masonry(g, x - 34, -40, 68, 40, { row: 11, seed: 6, fill: T.stone });
  shade(g, x, -40, 34, 40, "right", { gap: 2, w: 1.1, fade: 1.14 });
  g.strokeStyle = T.joint;
  g.lineWidth = 1.4;
  g.strokeRect(x - 34, -40, 68, 40);
  fill(g, rect(x - 38, -45, 76, 7), T.stone, T.joint, 1.2);
  stroke(g, [x - 37, -44, x + 37, -44], T.stoneLit, 1.2);
  for (const s of [-1, 1]) post(g, x + s * 30 - 3, -118, 6, 74, 3);
  fill(g, poly([x - 44, -114, x, -146, x + 44, -114, x + 38, -110, x, -136, x - 38, -110]), T.wood, T.joint, 1.3);
  stroke(g, [x - 42, -115, x, -145, x + 42, -115], T.woodLit, 1);
  stroke(g, [x - 30, -96, x + 34, -96], T.woodDark, 7);
  stroke(g, [x - 30, -98, x + 34, -98], T.woodLit, 0.9);
  for (let i = 0; i < 6; i++) stroke(g, [x - 8 + i * 3, -100, x - 7 + i * 3, -92], T.bone, 1.6);
  stroke(g, [x, -92, x, -60], T.bone, 1.1);
  g.strokeStyle = T.ironLit;
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(x, -56, 7, Math.PI, 0);
  g.stroke();
  fill(g, poly([x - 8, -57, x + 8, -57, x + 6, -44, x - 6, -44]), T.wood, T.joint, 1);
  stroke(g, [x - 7.6, -53, x + 7.6, -53], T.iron, 1.8);
}

export const garden: RoomArt = {
  dim: 1.5,
  key: (s) => s.garden.plants.map((p) => `${p.id}${p.streak}${p.today ? "t" : ""}${Math.round(p.dry * 6)}`).join(),
  back(g, s) {
    // Glass: the night comes in everywhere above the low wall.
    g.fillStyle = "rgba(150,176,168,.075)";
    g.fillRect(X0, TOP, X1 - X0, SILL - TOP);
    const r = rng(77);
    for (let i = 0; i < 26; i++) {
      const x = X0 + r() * (X1 - X0);
      const y = TOP + r() * 280;
      stroke(g, [x, y, x + 16 + r() * 22, y - 26 - r() * 22], "rgba(226,236,232,.16)", 1 + r() * 1.6);
    }
    // Beyond the pointed roof there is no glasshouse: only the sky.
    const mid = (X0 + X1) / 2;
    for (const p of [poly([X0, TOP - 2, mid, TOP - 2, mid, TOP + 4, X0, EAVE]), poly([X1, TOP - 2, mid, TOP - 2, mid, TOP + 4, X1, EAVE])]) hole(g, p);
    masonry(g, X0, SILL, X1 - X0, -SILL, { row: 19, seed: 51, fill: "#3b3f40" });
    shade(g, X0, SILL, X1 - X0, 26, "top", { gap: 2.4, w: 1.4, fade: 1.2, alpha: 0.7 });
    fill(g, rect(X0, SILL - 6, X1 - X0, 8), T.stone, T.joint, 1.2);
    stroke(g, [X0, SILL - 5, X1, SILL - 5], T.stoneLit, 1.2);
    frame(g);
    for (const [x, y, l, q, d] of [[1842, -240, 13, 3, 0.2], [1866, -260, 8, 5, 0.6], [2494, -240, 15, 7, -0.3], [2466, -262, 9, 9, -0.7], [2168, -388, 9, 4, 0.2]] as const) ivy(g, x, y, l, q, d);
    well(g, 2392);
    const shut = s.garden.state === "mute" || s.garden.state === "sealed";
    // The long bed: a trough of carved stone.
    const bed = (x0: number, x1: number) => {
      fill(g, new Path2D(`M${x0 + 4} -34 Q${(x0 + x1) / 2} -45 ${x1 - 4} -34 L${x1 - 4} -28 L${x0 + 4} -28 Z`), "#33291f", T.joint, 1);
      for (let i = 0; i < (x1 - x0) / 5; i++) fill(g, disc(x0 + 8 + r() * (x1 - x0 - 16), -35 - r() * 3, 1.5 + r() * 1.6, 1.2), "#4d3f30", "#1b150f", 0.5);
      fill(g, rect(x0, -30, x1 - x0, 24), "#55565a", T.joint, 1.3);
      stroke(g, [x0 + 1, -29, x1 - 1, -29], T.stoneLit, 1.4);
      const n = Math.max(2, Math.round((x1 - x0) / 26));
      for (let i = 0; i < n; i++) {
        const w = (x1 - x0 - 8) / n;
        const a = arch(x0 + 6 + i * w, -8, w - 4, 16, 0.4);
        fill(g, a, "#3b3c41", T.joint, 0.9);
        hatch(g, a, [x0 + i * w, -26, w, 20], { a: 0.9, gap: 2.8, w: 0.7 });
      }
      for (const x of [x0 + 6, x1 - 18]) fill(g, rect(x, -7, 12, 7), T.stone, T.joint, 1);
    };
    bed(1872, 2106);
    bed(2122, 2352);
    if (shut) {
      skirting(g, X0, 0, X1 - X0);
      return closed(g, "garden", 1860, 2340, -220, 0);
    }
    for (const q of plot(s.garden.plants)) {
      drawPlant(g, q.p, q.x, -36, q.k);
      // Its name on a slate.
      stroke(g, [q.x + 15 * q.k, -34, q.x + 15 * q.k, -46], T.wood, 1.8);
      fill(g, rect(q.x + 9 * q.k, -52, 13, 8), q.p.today ? "#e6dcc4" : "#4b4e55", T.joint, 0.8);
      stroke(g, [q.x + 11 * q.k, -48.5, q.x + 9 * q.k + 10, -48.500], q.p.today ? T.cloth : T.bone, 0.9);
    }
    crate(g, 2446, 0, 34, 26, 5);
    for (const [x, h] of [[2452, 9], [2464, 12], [2474, 8]] as const) {
      fill(g, poly([x - 4, -26, x + 4, -26, x + 5.400, -26 - h, x - 5.400, -26 - h]), "#8c4f34", T.joint, 0.9);
      stroke(g, [x - 5, -26 - h + 1, x + 5, -26 - h + 1], "#c98663", 1);
    }
    barrel(g, 1856, 0, 26, 34);
    // Tools against the wall.
    stroke(g, [2360, -2, 2352, -78], T.wood, 3);
    fill(g, new Path2D("M2346 -78 L2358 -80 L2357 -94 Q2350 -100 2345 -92 Z"), T.iron, T.ironLit, 0.9);
    for (const [x, y] of LAMPS) (chain(g, x, EAVE + 2, x, y), lantern(g, x, y, 1, { lit: true }));
    rubble(g, 2360, 2440, 0, 5, 4);
    skirting(g, X0, 0, X1 - X0);
  },
  live(g, _, f) {
    // A moth of the lamp, by night; a butterfly by day.
    for (let i = 0; i < 3; i++) {
      const [lx, ly] = LAMPS[i % 2]!;
      const x = lx + Math.sin(f.t * 1.7 + i * 2) * 22 + Math.sin(f.t * 4.1 + i) * 7;
      const y = ly + 26 + Math.cos(f.t * 2.1 + i * 1.4) * 13;
      const o = Math.abs(Math.sin(f.t * 13 + i));
      fill(g, new Path2D(`M${x} ${y} l${-4 * o} -4 l${-1 * o} 5 Z M${x} ${y} l${4 * o} -4 l${1 * o} 5 Z`), T.bone);
    }
  },
  glow(g, s, f) {
    flames(g, LAMPS.map(([x, y]) => [x, y + 20] as const), 4.2, f.t);
    // What has been watered today holds a little light.
    for (const q of plot(s.garden.plants)) {
      if (!q.p.today) continue;
      const h = 46 + grown(q.p.streak) * 80 * q.k;
      halo(g, q.x, -30 - h * 0.6, 42, WARM, 0.2 + 0.06 * Math.sin(f.t * 1.2 + q.x));
      for (let i = 0; i < 3; i++) {
        const a = 0.5 + 0.5 * Math.sin(f.t * 1.5 + i * 2.2 + q.x);
        g.fillStyle = `rgba(240,248,255,${0.75 * a})`;
        g.fill(disc(q.x + Math.sin(i * 7.7 + q.x) * 13, -46 - (h * (i + 1)) / 4, 1.2));
      }
    }
    if (f.sky.day < 0.3)
      for (let i = 0; i < 12; i++) {
        const x = lerp(1880, 2470, ((i * 0.381 + f.t * 0.006 * (1 + (i % 3))) % 1 + 1) % 1);
        const y = -60 - (i % 5) * 32 + Math.sin(f.t * 0.8 + i * 1.7) * 16;
        const a = Math.max(0, Math.sin(f.t * 1.3 + i * 2.4));
        g.fillStyle = `rgba(214,236,150,${0.22 * a})`;
        g.fill(disc(x, y, 5));
        g.fillStyle = `rgba(236,250,190,${a})`;
        g.fill(disc(x, y, 1.3));
      }
    // At midnight the moon comes to drink.
    if (f.sky.hour >= 23.5 || f.sky.hour < 1) halo(g, 2392, -46, 60, COOL, 0.6 + 0.2 * Math.sin(f.t));
  },
  lights: (_, f) => [
    { x: 1966, y: -196, r: 260, c: WARM, a: 0.95, flame: 3 },
    { x: 2250, y: -196, r: 270, c: WARM, a: 0.95, flame: 6 },
    { x: 2392, y: -120, r: 170, c: COOL, a: 0.2 + f.sky.moon * 0.3 },
    { x: 2170, y: -340, r: 340, c: PALE, a: 0.34 + 0.4 * f.sky.day },
    { x: 1950, y: -340, r: 260, c: COOL, a: 0.3 },
    { x: 2400, y: -330, r: 240, c: COOL, a: 0.3 },
  ],
  named: (s): Named[] => plot(s.garden.plants).map((q) => ({ x: q.x, y: -44 - (36 + grown(q.p.streak) * 78) * q.k, r: 22, name: q.p.name, say: q.p.dry > 0.6 ? "plantDead" : q.p.dry > 0.05 ? "plantDry" : q.p.streak ? (q.p.today ? "plantToday" : "plantWaits") : "plantSeed", n: q.p.streak })),
};
