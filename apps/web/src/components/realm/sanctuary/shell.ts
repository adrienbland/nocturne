import type { Frame, Light } from "./art";
import { COOL, EMBERS, WARM } from "./art";
import { flame } from "./light";
import { backWall, barrel, chain, column, crate, ladder, sconce, skull, stair, bone, cobweb } from "./parts";
import { arch, clamp, disc, fill, hatch, lerp, masonry, poly, rect, rng, shade, smooth, stroke, T, within, type G, type Rand } from "./pen";
import type { Sheet } from "./layers";
import type { Sky } from "./season";
import { CELL, DOORS, ROOMS, WAYS, type Box, type Door } from "./world";

/**
 * The body of the citadel: the cut through its walls (dark, hatched, edged with light, as in an
 * architect's section), the rock it stands on, its roofs, its doors and the ground around it.
 */
const TAU = Math.PI * 2;

/* ── Openings ── */

/** Where a ladder or a stair goes through a floor. */
export const HATCHES: Box[] = [
  { x0: 1050, x1: 1198, y0: -331, y1: -293 },
  { x0: 1046, x1: 1206, y0: -1, y1: 45 },
  { x0: 26, x1: 70, y0: -1, y1: 45 },
  { x0: 476, x1: 520, y0: -331, y1: -287 },
  { x0: 128, x1: 172, y0: -641, y1: -599 },
  { x0: 1088, x1: 1132, y0: -641, y1: -603 },
  { x0: 1740, x1: 1784, y0: -641, y1: -599 },
];
function doorway(d: Door): Path2D {
  const p = new Path2D();
  const w = d.x1 - d.x0;
  const rise = Math.min(18, w * 0.4);
  p.moveTo(d.x0 - 0.5, d.y);
  p.lineTo(d.x0 - 0.5, d.y - d.h + rise);
  p.quadraticCurveTo((d.x0 + d.x1) / 2, d.y - d.h - rise * 0.7, d.x1 + 0.5, d.y - d.h + rise);
  p.lineTo(d.x1 + 0.5, d.y);
  p.closePath();
  return p;
}
function openings(cell: boolean): Path2D[] {
  const list: Path2D[] = [];
  for (const r of ROOMS) if (r.id !== "roof") list.push(rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0));
  for (const d of DOORS) list.push(doorway(d));
  for (const h of HATCHES) list.push(rect(h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0));
  if (cell) {
    list.push(arch(CELL.x0, CELL.y1, CELL.x1 - CELL.x0, CELL.y1 - CELL.y0, 0.45));
    list.push(rect(1215, CELL.y1 - 88, 20, 88));
  }
  return list;
}

/* ── The cut ── */

const stoneMass = poly([-36, 2, -36, -640, 64, -640, 64, -1126, 516, -1126, 516, -640, 1836, -640, 1836, 2]);
const gardenWall = poly([2500, 2, 2500, -262, 2536, -262, 2536, 2]);
function ground(): Path2D {
  const r = rng(3);
  const p = new Path2D();
  p.moveTo(-840, 420);
  p.lineTo(-840, 0);
  for (let x = -800; x <= -40; x += 40) p.lineTo(x, (r() - 0.5) * 3);
  p.lineTo(-36, 0);
  p.lineTo(2536, 0);
  for (let x = 2560; x <= 3100; x += 40) p.lineTo(x, (r() - 0.5) * 3);
  p.lineTo(3100, 420);
  p.closePath();
  return p;
}
const earth = ground;

function massPaint(box: Box, cell: boolean) {
  return (g: G) => {
    const near = (x0: number, x1: number, y0: number, y1: number) => x1 > box.x0 && x0 < box.x1 && y1 > box.y0 && y0 < box.y1;
    const clipBox = rect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    g.save();
    g.clip(clipBox);
    const r = rng(17);
    const rock = earth();
    fill(g, rock, "#101013");
    within(g, rock, () => {
      // Beds of rock, broken, and what sleeps in them.
      g.lineCap = "round";
      for (let y = 12; y < 420; y += 15 + r() * 12) {
        let x = -840 + r() * 60;
        while (x < 3100) {
          const l = 30 + r() * 130;
          const c = r() < 0.2 ? "#3c3b42" : "#26262b";
          const y1 = y + Math.sin(x * 0.004) * 14;
          // Its own dice: the same bed on both sides of a tile.
          const q = rng(Math.floor(x * 7 + y * 131));
          if (near(x, x + l, y1 - 20, y1 + 20)) {
            stroke(g, [x, y1, x + l * 0.4, y1 + (q() - 0.5) * 5, x + l, y1 + (q() - 0.5) * 7], c, 0.8 + q() * 0.8);
            if (q() < 0.4) for (let k = 0; k < 7; k++) stroke(g, [x + k * 4, y1 + 2, x + k * 4 + 5, y1 + 8 + q() * 7], "#222227", 0.8);
          }
          x += l + r() * 50;
        }
      }
      for (let i = 0; i < 130; i++) {
        const x = -820 + r() * 3900;
        const y = 16 + r() * 380;
        const s = 5 + r() * 15;
        const p = poly([x - s, y, x - s * 0.5, y - s * 0.6, x + s * 0.5, y - s * 0.5, x + s, y + s * 0.1, x + s * 0.3, y + s * 0.6, x - s * 0.6, y + s * 0.5]);
        fill(g, p, "#19191d", "#34343a", 0.9);
        stroke(g, [x - s * 0.5, y - s * 0.6, x + s * 0.5, y - s * 0.5], "#4d4c54", 0.9);
      }
      if (near(1860, 2480, 40, 380)) fossil(g);
      roots(g, r);
    });
    // Grass, or what is left of it.
    g.strokeStyle = "#4a4d49";
    for (const [a, b] of [[-820, -96], [2590, 3080]] as const)
      for (let x = a; x < b; x += 5 + r() * 9) {
        const h = 3 + r() * 8;
        g.lineWidth = 0.9;
        g.beginPath();
        g.moveTo(x, 1);
        g.quadraticCurveTo(x + 1, -h * 0.6, x + (r() - 0.3) * 6, -h);
        g.stroke();
      }

    const wall = new Path2D(stoneMass);
    wall.addPath(gardenWall);
    fill(g, wall, T.cut);
    hatch(g, wall, [-36, -1126, 2572, 1128], { a: Math.PI / 4, gap: 6.4, w: 0.9, c: T.cutLine });
    // Big stones, only suggested, inside the thick of the walls.
    within(g, wall, () => {
      for (let i = 0; i < 230; i++) {
        const x = -36 + r() * 1872;
        const y = -1120 + r() * 1120;
        const s = 7 + r() * 13;
        fill(g, poly([x, y, x + s, y - 2, x + s * 1.2, y + s * 0.6, x + s * 0.3, y + s * 0.8, x - 3, y + s * 0.4]), "#17171b", "#2e2e34", 0.8);
      }
    });
    g.strokeStyle = "#6c6a70";
    g.lineWidth = 2.6;
    g.stroke(stoneMass);
    g.stroke(gardenWall);
    // Edges of what is cut out: the light runs along them. Then the openings themselves.
    const holes = openings(cell);
    g.strokeStyle = "#a9a396";
    g.lineWidth = 3.2;
    // The glasshouse has no ceiling to cut: only the two walls it leans on.
    const glass = ROOMS.filter((q) => q.id !== "roof").findIndex((q) => q.id === "garden");
    holes.forEach((h, i) => i !== glass && g.stroke(h));
    for (const x of [1836, 2500]) stroke(g, [x, -2, x, -244], "#a9a396", 3.2);
    // Arch stones over the doors.
    for (const d of DOORS) if (near(d.x0 - 20, d.x1 + 20, d.y - d.h - 40, d.y)) voussoirs(g, d);
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000";
    for (const h of holes) g.fill(h);
    g.globalCompositeOperation = "source-over";
    // The floors: one light line to walk on.
    for (const o of ROOMS) if (o.id !== "roof" && near(o.x0, o.x1, o.y1 - 4, o.y1 + 4)) stroke(g, [o.x0 - 2, o.y1 + 0.6, o.x1 + 2, o.y1 + 0.6], "#cfc9be", 1.7);
    for (const d of DOORS) stroke(g, [d.x0 - 2, d.y + 0.6, d.x1 + 2, d.y + 0.6], "#cfc9be", 1.7);
    // Grilles over the hatches: one walks on them, and sees through.
    for (const h of HATCHES) {
      const y = h.y0 + 1.4;
      stroke(g, [h.x0 - 3, y + 1, h.x1 + 3, y + 1], "#0c0c0e", 5);
      stroke(g, [h.x0 - 3, y, h.x1 + 3, y], "#8d8b90", 1.4);
      stroke(g, [h.x0 - 3, y + 3.4, h.x1 + 3, y + 3.4], "#4a4950", 1.4);
      for (let x = h.x0; x <= h.x1; x += 7) stroke(g, [x, y, x, y + 4], "#6c6a70", 1);
    }
    if (cell) stroke(g, [1214, CELL.y1 + 0.6, CELL.x1 + 1, CELL.y1 + 0.6], "#cfc9be", 1.7);
    g.restore();
  };
}
function voussoirs(g: G, d: Door) {
  const cx = (d.x0 + d.x1) / 2;
  const w = d.x1 - d.x0;
  const n = Math.max(5, Math.round(w / 12) | 1);
  const rise = Math.min(18, w * 0.4);
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    const x = lerp(d.x0, d.x1, f);
    const y = d.y - d.h + rise - Math.sin(f * Math.PI) * rise * 0.85;
    g.save();
    g.translate(x, y);
    g.rotate((f - 0.5) * 0.9);
    const key = i === (n - 1) / 2;
    fill(g, poly([-w / n / 2, 1, -w / n / 2 - 1, key ? -17 : -13, w / n / 2 + 1, key ? -17 : -13, w / n / 2, 1]), key ? "#4a484f" : "#2a292f", "#6c6a70", 0.9);
    g.restore();
  }
  if (w > 60) return;
  fill(g, disc(cx, d.y - d.h - 9, 2.6), T.cloth);
}
/** Something very old, under the garden. */
function fossil(g: G) {
  const c = "#6b665d";
  const spine: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const f = i / 40;
    spine.push([1960 + f * 420, 236 + Math.sin(f * 5.2) * 46 - f * 22]);
  }
  g.lineCap = "round";
  spine.forEach(([x, y], i) => {
    const s = 1 - Math.abs(i / 40 - 0.42) * 1.25;
    if (i % 1 === 0 && s > 0.05) {
      g.fillStyle = c;
      g.fill(disc(x, y, 2 + s * 3.4, 1.6 + s * 3));
      if (i > 5 && i < 28 && i % 2) {
        g.strokeStyle = c;
        g.lineWidth = 1.7;
        g.beginPath();
        g.moveTo(x, y);
        g.bezierCurveTo(x - 14 * s, y + 20 * s, x - 12 * s, y + 52 * s, x + 7 * s, y + 66 * s);
        g.stroke();
      }
      stroke(g, [x, y - 3, x - 2, y - 7 - s * 9], c, 1.3);
    }
  });
  // The skull, its jaw open.
  g.save();
  g.translate(1950, 232);
  fill(g, new Path2D("M12 4 C2 -16 -26 -17 -44 -8 L-74 -2 L-78 4 L-60 6 L-40 8 L-14 14 Z"), "#2a2826", c, 1.6);
  fill(g, new Path2D("M4 12 L-20 20 L-66 26 L-70 21 L-38 14 L-10 8 Z"), "#2a2826", c, 1.5);
  fill(g, disc(-20, -5, 6, 4.4), "#101013", c, 1.2);
  for (let i = 0; i < 7; i++) stroke(g, [-72 + i * 7, 5.4, -70 + i * 7, 11], c, 1.6);
  stroke(g, [-6, -13, 20, -34], c, 3);
  stroke(g, [-14, -15, 4, -40], c, 2.4);
  g.restore();
  // One wing, folded for ever.
  for (const [x, y] of [[2190, 330], [2230, 344], [2274, 340], [2306, 318]] as const) stroke(g, [2140, 210, 2210, 150, x, y], c, 1.4);
}
function roots(g: G, r: Rand) {
  for (const x0 of [-610, -250, 2690, 2900]) {
    const go = (x: number, y: number, a: number, l: number, w: number) => {
      if (w < 0.5 || l < 6) return;
      const x1 = x + Math.cos(a) * l;
      const y1 = y + Math.sin(a) * l;
      stroke(g, [x, y, x1, y1], "#34302c", w);
      go(x1, y1, a + (r() - 0.5) * 0.9, l * 0.84, w * 0.78);
      if (r() < 0.55) go(x1, y1, a + (r() - 0.5) * 1.8, l * 0.7, w * 0.6);
    };
    for (let i = 0; i < 4; i++) go(x0 + i * 6 - 9, 0, Math.PI / 2 + (i - 1.5) * 0.5, 22, 4);
  }
}

/** The cut, in pieces small enough to be kept. */
const TILES: Box[] = [];
for (let y = -1130; y < 400; y += 383) for (let x = -820; x < 3080; x += 520) {
  const b = { x0: x, x1: x + 520, y0: y, y1: Math.min(400, y + 383) };
  // Only where there is something to cut.
  if (b.y1 > -4 || (b.x1 > -40 && b.x0 < 1838 && b.y1 > -644) || (b.x1 > 62 && b.x0 < 518) || (b.x1 > 2498 && b.x0 < 2538 && b.y1 > -264)) TILES.push(b);
}
export const massSheets = (cell: boolean): Sheet[] =>
  TILES.map((box, i) => {
    const mine = box.x1 > 1200 && box.x0 < 1340 && box.y1 > -600 && box.y0 < -460;
    return { id: `mass${i}`, box, key: mine && cell ? "open" : "", paint: massPaint(box, mine && cell) };
  });

/** Through the thick of a floor: the wall behind, and the ladder or the stair that goes on. */
export const wellSheets: Sheet[] = HATCHES.map((h, i) => ({
  id: `well${i}`,
  box: h,
  key: "",
  paint(g) {
    const w = h.x1 - h.x0;
    masonry(g, h.x0, h.y0, w, h.y1 - h.y0, { row: 15, seed: 41 + i, fill: T.wallDeep });
    shade(g, h.x0, h.y0, w, h.y1 - h.y0, "top", { gap: 1.8, w: 1.4 });
    const way = WAYS.find((v) => v.x1 > h.x0 && v.x1 < h.x1 && Math.abs(v.y1 - h.y0) < 8);
    if (!way) return;
    if (way.kind === "stair") stair(g, way, { solid: way.id === "grand" ? 34 : 32, seed: way.id === "grand" ? 3 : 11 });
    else ladder(g, way.x1, way.y0, way.y1, { iron: way.id === "trap" || way.id === "soot", over: 0 });
  },
}));

/* ── The passages, behind the doors ── */

export const passageSheet = (d: Door): Sheet => ({
  id: `door-${d.id}`,
  box: { x0: d.x0 - 2, x1: d.x1 + 2, y0: d.y - d.h - 12, y1: d.y + 2 },
  key: "",
  paint(g) {
    const w = d.x1 - d.x0;
    within(g, doorway(d), () => {
      backWall(g, d.x0 - 2, d.y - d.h - 12, w + 4, d.h + 14, d.x0 + 9, { row: 15, fill: T.wallDeep });
      if (w > 60) {
        g.strokeStyle = T.stone;
        g.lineWidth = 5;
        const a = arch(d.x0 + 20, d.y, w - 40, d.h - 14, 0.5);
        fill(g, a, "#232228");
        hatch(g, a, [d.x0, d.y - d.h, w, d.h], { a: 0.8, gap: 3.4, w: 1, c: T.joint });
        g.stroke(a);
        g.strokeStyle = T.stoneLit;
        g.lineWidth = 1;
        g.stroke(arch(d.x0 + 17, d.y, w - 34, d.h - 11, 0.5));
        sconce(g, (d.x0 + d.x1) / 2, d.y - 58);
      }
    });
  },
});

/** Oak and iron, turning on its hinges: `o` 0 shut (seen by its edge), 1 against the wall. */
export function drawDoor(g: G, d: Door, o: number) {
  const h = d.h - 12;
  const leaves = d.x1 - d.x0 > 60 ? ([[d.x0 + 3, 1], [d.x1 - 3, -1]] as const) : ([[d.x0 + 4, 1]] as const);
  for (const [hx, s] of leaves) {
    const w = 5 + o * 29;
    const p = new Path2D();
    const drop = 7 * o;
    p.moveTo(hx, d.y);
    p.lineTo(hx, d.y - h);
    p.quadraticCurveTo(hx + s * w * 0.5, d.y - h - 4 * o, hx + s * w, d.y - h + drop + 2);
    p.lineTo(hx + s * w, d.y - drop * 0.3);
    p.closePath();
    fill(g, p, T.wood, "#17171a", 1.6);
    if (o > 0.15)
      within(g, p, () => {
        for (let i = 1; i < 4; i++) stroke(g, [hx + (s * w * i) / 4, d.y, hx + (s * w * i) / 4, d.y - h], T.joint, 1.1);
        for (const f of [0.2, 0.52, 0.84]) {
          stroke(g, [hx, d.y - h * f, hx + s * w * 0.92, d.y - h * f + drop * (f - 0.4)], "#1b1b1f", 4.4);
          stroke(g, [hx, d.y - h * f - 1, hx + s * w * 0.9, d.y - h * f + drop * (f - 0.4) - 1], T.ironLit, 0.8);
        }
        g.strokeStyle = T.brassLit;
        g.lineWidth = 1.6 * o;
        g.stroke(disc(hx + s * w * 0.8, d.y - h * 0.42, 2.6 * o, 3.6));
      });
    stroke(g, [hx + s * 1.2, d.y - 2, hx + s * 1.2, d.y - h + 2], T.woodLit, 1);
  }
}

/* ── Roofs and yards ── */

/** Slates in rows, each a small tongue. */
function slates(g: G, shape: Path2D, box: Box, row: number, r: Rand, o: { c?: string; lit?: string } = {}) {
  fill(g, shape, o.c ?? "#202127");
  within(g, shape, () => {
    let k = 0;
    for (let y = box.y0; y < box.y1 + row; y += row, k++) {
      for (let x = box.x0 - row + (k % 2) * row * 0.5; x < box.x1 + row; x += row) {
        const v = r();
        g.strokeStyle = v > 0.82 ? (o.lit ?? "#8f94a6") : "#3d3f49";
        g.lineWidth = v > 0.82 ? 1.2 : 0.9;
        g.beginPath();
        g.moveTo(x, y - row * 0.6);
        g.lineTo(x, y);
        g.quadraticCurveTo(x + row / 2, y + row * 0.5, x + row, y);
        g.stroke();
      }
    }
  });
}
/** What the frost leaves lies on what is flat. */
export function whitecap(g: G, x0: number, x1: number, y: number, h = 5, seed = 1) {
  const r = rng(seed + Math.round(x0));
  const p = new Path2D();
  p.moveTo(x0, y + 1.5);
  let x = x0;
  p.lineTo(x0, y - h * 0.4);
  while (x < x1) {
    const b = Math.min(x1 - x, 9 + r() * 22);
    p.quadraticCurveTo(x + b / 2, y - h * (0.8 + r() * 0.7), x + b, y - h * (0.4 + r() * 0.3));
    x += b;
  }
  p.lineTo(x1, y + 1.5);
  // Its lower lip hangs a little.
  while (x > x0) {
    const b = Math.min(x - x0, 10 + r() * 20);
    p.quadraticCurveTo(x - b / 2, y + 1 + r() * h * 0.8, x - b, y + 1);
    x -= b;
  }
  fill(g, p, "#dfe3ee", "#8f99b4", 0.8);
}
function finial(g: G, x: number, y: number, s = 1) {
  stroke(g, [x, y + 6, x, y - 26 * s], "#8d8b90", 2.2 * s);
  fill(g, disc(x, y - 6 * s, 4 * s), T.brass, "#17171a", 1);
  stroke(g, [x - 7 * s, y - 16 * s, x + 7 * s, y - 16 * s], "#8d8b90", 1.8 * s);
}
function crockets(g: G, x0: number, y0: number, x1: number, y1: number, n: number) {
  for (let i = 1; i < n; i++) {
    const x = lerp(x0, x1, i / n);
    const y = lerp(y0, y1, i / n);
    const s = Math.sign(x0 - x1) || 1;
    g.strokeStyle = "#a9a7ab";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + s * 6, y - 1, x + s * 6, y - 6);
    g.quadraticCurveTo(x + s * 3, y - 7, x + s * 3, y - 4);
    g.stroke();
  }
}
/** Teeth of stone along a wall walk. */
function parapet(g: G, x0: number, x1: number, y: number, seed: number, frost: number) {
  const r = rng(seed);
  const h = 30;
  masonry(g, x0, y - h, x1 - x0, h, { row: 11, seed, fill: "#2f2e35", line: "#17171a", lit: "#8a8890" });
  stroke(g, [x0, y - h, x1, y - h], "#a9a7ab", 1.4);
  const n = Math.round((x1 - x0) / 44);
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * w + 5;
    const mh = 22 + (r() < 0.12 ? -8 : 0);
    masonry(g, x, y - h - mh, w - 16, mh, { row: 11, seed: seed + i, fill: "#33323a", line: "#17171a", lit: "#8a8890" });
    g.strokeStyle = "#a9a7ab";
    g.lineWidth = 1.2;
    g.strokeRect(x, y - h - mh, w - 16, mh);
    fill(g, poly([x - 3, y - h - mh, x + (w - 16) / 2, y - h - mh - 8, x + w - 13, y - h - mh]), "#3d3c44", "#a9a7ab", 1.1);
    // An arrow slit.
    if (i % 2) stroke(g, [x + (w - 16) / 2, y - h - mh + 6, x + (w - 16) / 2, y - h - 3], "#0e0e10", 2.6);
    if (frost) whitecap(g, x - 4, x + w - 12, y - h - mh - 3, 5, i);
  }
}
function gargoyle(g: G, x: number, y: number, dir: 1 | -1, k = 1) {
  g.save();
  g.translate(x, y);
  g.scale(dir * k, k);
  const p = new Path2D("M0 6 L0 -10 C10 -16 22 -18 32 -16 C36 -24 42 -27 45 -34 C48 -28 50 -25 53 -24 C62 -25 70 -20 74 -14 L66 -12 L75 -9 C70 -4 60 -3 54 -5 C48 2 34 4 24 3 C16 6 8 8 0 6 Z");
  fill(g, p, "#2f2e35", "#a9a7ab", 1.4);
  hatch(g, p, [0, -30, 80, 40], { a: 1.1, gap: 3, w: 1, c: "#17171a" });
  // Its wing, folded, and an eye.
  const w = new Path2D("M10 -10 C6 -30 12 -46 26 -52 C24 -42 28 -34 36 -28 C30 -28 28 -22 30 -14 C22 -18 16 -14 10 -10 Z");
  fill(g, w, "#26252b", "#a9a7ab", 1.2);
  stroke(g, [12, -12, 24, -48], "#6c6a70", 0.9);
  stroke(g, [18, -14, 30, -32], "#6c6a70", 0.9);
  fill(g, disc(58, -17, 1.9), T.crimson);
  g.restore();
}

function towerRoof(g: G, sky: Sky) {
  const r = rng(41);
  // Corbels under the eaves.
  for (let x = 46; x < 536; x += 26) fill(g, new Path2D(`M${x} -1126 l18 0 l0 8 q-9 12 -18 0 z`), "#3a3941", "#8a8890", 1);
  fill(g, rect(30, -1136, 520, 11), "#3a3941", "#a9a7ab", 1.2);
  const cone = new Path2D("M36 -1136 C130 -1176 238 -1300 290 -1424 C342 -1300 450 -1176 544 -1136 Z");
  slates(g, cone, { x0: 30, x1: 550, y0: -1424, y1: -1130 }, 15, r);
  within(g, cone, () => {
    shade(g, 290, -1430, 260, 300, "right", { gap: 3, w: 1.7, fade: 1.045, c: "#0e0e10" });
    if (sky.frost) for (let i = 0; i < 46; i++) ((x) => whitecap(g, x, x + 14 + r() * 36, -1140 - r() * 210, 4, i))(60 + r() * 280);
  });
  g.strokeStyle = "#a9a7ab";
  g.lineWidth = 1.7;
  g.stroke(cone);
  // Dormers with a light.
  for (const [x, y] of [[196, -1206], [372, -1206]] as const) {
    fill(g, poly([x - 17, y + 24, x - 17, y - 8, x, y - 34, x + 17, y - 8, x + 17, y + 24]), "#2a2930", "#a9a7ab", 1.3);
    fill(g, arch(x - 8, y + 20, 16, 34), "#0e0e10", "#6c6a70", 1.2);
    stroke(g, [x, y + 18, x, y - 12], "#6c6a70", 1.2);
    crockets(g, x, y - 34, x - 17, y - 8, 3);
    if (sky.frost) whitecap(g, x - 12, x + 12, y - 20, 3, x);
  }
  finial(g, 290, -1424, 1.5);
}

function belfry(g: G, sky: Sky) {
  const r = rng(43);
  const piers = [
    [1420, 1460],
    [1660, 1700],
  ] as const;
  const top = -1000;
  // The front, pierced by one great arch: the sky is behind the bell.
  const front = new Path2D();
  front.rect(1420, top, 280, 360);
  const gate = arch(1460, -639, 200, 300, 0.72);
  front.addPath(gate);
  g.save();
  g.clip(front, "evenodd");
  masonry(g, 1420, top, 280, 362, { row: 19, seed: 8, fill: "#2f2e35", line: "#17171a", lit: "#8a8890" });
  shade(g, 1660, top, 40, 360, "right", { gap: 2.4, w: 1.6, fade: 1.1, c: "#0e0e10" });
  shade(g, 1420, top, 280, 60, "top", { gap: 2.6, w: 1.5, fade: 1.12, c: "#0e0e10" });
  g.restore();
  for (const [k, c, w] of [[0, "#17171a", 11], [0, "#4a484f", 8], [-3, "#a9a7ab", 1.2]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke(arch(1460 + k, -639, 200 - k * 2, 300 - k, 0.72));
  }
  g.strokeStyle = "#a9a7ab";
  g.lineWidth = 1.4;
  g.strokeRect(1420, top, 280, 360);
  for (const [a, b] of piers) {
    // Buttresses in three set-offs.
    fill(g, poly([a - 14, -640, a - 14, -760, a - 8, -776, a - 8, -880, a, -900, a, -640]), "#34333b", "#a9a7ab", 1.2);
    fill(g, poly([b + 14, -640, b + 14, -760, b + 8, -776, b + 8, -880, b, -900, b, -640]), "#232228", "#8a8890", 1.2);
    hatch(g, rect(b, -900, 14, 260), [b, -900, 14, 260], { a: 0.8, gap: 3, w: 1, c: "#0e0e10" });
  }
  // Openings above, then the cornice.
  for (const x of [1500, 1560, 1620]) {
    fill(g, arch(x - 13, -958, 26, 34, 0.8), "#0e0e10", "#8a8890", 1.4);
    for (let k = 0; k < 4; k++) stroke(g, [x - 11, -964 - k * 6, x + 11, -961 - k * 6], "#4a484f", 2);
  }
  fill(g, rect(1408, top - 10, 304, 11), "#3a3941", "#a9a7ab", 1.2);
  if (sky.frost) whitecap(g, 1406, 1714, top - 9, 5, 4);
  const spire = poly([1424, top - 10, 1560, -1236, 1696, top - 10]);
  slates(g, spire, { x0: 1420, x1: 1700, y0: -1240, y1: top }, 14, r);
  within(g, spire, () => {
    shade(g, 1560, -1240, 140, 240, "right", { gap: 2.8, w: 1.7, fade: 1.06, c: "#0e0e10" });
    if (sky.frost) for (let i = 0; i < 20; i++) ((x) => whitecap(g, x, x + 12 + r() * 30, top - 16 - r() * 120, 4, i))(1440 + r() * 110);
  });
  g.strokeStyle = "#a9a7ab";
  g.lineWidth = 1.6;
  g.stroke(spire);
  crockets(g, 1424, top - 10, 1560, -1236, 11);
  crockets(g, 1696, top - 10, 1560, -1236, 11);
  finial(g, 1560, -1236, 1.2);
  for (const x of [1424, 1696]) {
    fill(g, poly([x - 9, top - 10, x - 9, top - 34, x, top - 72, x + 9, top - 34, x + 9, top - 10]), "#33323a", "#a9a7ab", 1.2);
    crockets(g, x - 9, top - 34, x, top - 72, 4);
  }
  // The beam the bell hangs from.
  fill(g, rect(1452, -892, 216, 12), T.wood, "#17171a", 1.2);
  stroke(g, [1452, -891, 1668, -891], T.woodLit, 1);
}

/** A bare tree, or one in leaf: limbs that fork until they are twigs. */
export function tree(g: G, x: number, y: number, h: number, seed: number, sky: Sky, o: { lean?: number; leaves?: boolean } = {}) {
  const r = rng(seed);
  const tips: number[] = [];
  const go = (x0: number, y0: number, a: number, l: number, w: number, deep: number) => {
    const x1 = x0 + Math.cos(a) * l;
    const y1 = y0 + Math.sin(a) * l;
    const mx = (x0 + x1) / 2 + (r() - 0.5) * l * 0.3;
    const my = (y0 + y1) / 2 + (r() - 0.5) * l * 0.2;
    const p = new Path2D();
    p.moveTo(x0, y0);
    p.quadraticCurveTo(mx, my, x1, y1);
    g.lineCap = "round";
    g.strokeStyle = "#8a8890";
    g.lineWidth = w + 1.6;
    if (w > 2) g.stroke(p);
    g.strokeStyle = w > 2 ? "#1c1b20" : "#55535b";
    g.lineWidth = w;
    g.stroke(p);
    if (sky.frost && Math.abs(Math.cos(a)) > 0.45 && w > 1) {
      g.strokeStyle = "#dfe3ee";
      g.lineWidth = Math.min(2.6, w * 0.5 + 0.6);
      g.save();
      g.translate(0, -w * 0.5 - 0.6);
      g.stroke(p);
      g.restore();
    }
    if (deep === 0 || l < 5) return void tips.push(x1, y1);
    const n = r() < 0.32 ? 3 : 2;
    for (let i = 0; i < n; i++) go(x1, y1, a + (i - (n - 1) / 2) * (0.55 + r() * 0.5) + (r() - 0.5) * 0.4 - Math.cos(a) * 0.05, l * (0.66 + r() * 0.18), w * 0.66, deep - 1);
  };
  go(x, y, -Math.PI / 2 + (o.lean ?? 0), h * 0.3, h * 0.07, 6);
  const leafy = o.leaves ?? (sky.season === "summer" || sky.season === "spring" || (sky.season === "autumn" && sky.feast !== "hallows"));
  if (leafy) {
    const colors = sky.season === "autumn" ? ["#7a3420", "#8c5a28", "#5e2028"] : sky.season === "spring" ? ["#6e5a5c", "#8a7470", "#4b5a4a"] : ["#2f443a", "#3a5447", "#25372f"];
    for (let i = 0; i < tips.length; i += 2) for (let k = 0; k < 3; k++) {
      g.fillStyle = colors[Math.floor(r() * 3)]!;
      const q = 2 + r() * 3.2;
      g.beginPath();
      g.ellipse(tips[i]! + (r() - 0.5) * 16, tips[i + 1]! + (r() - 0.5) * 14, q, q * 0.55, r() * 3, 0, TAU);
      g.fill();
    }
  }
}
export function tomb(g: G, x: number, y: number, w: number, h: number, kind: number, frost: number, a = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const p = kind === 0 ? arch(-w / 2, 2, w, h, 0.5) : kind === 1 ? poly([-w * 0.18, 2, -w * 0.18, -h * 0.5, -w / 2, -h * 0.5, -w / 2, -h * 0.74, -w * 0.18, -h * 0.74, -w * 0.18, -h, w * 0.18, -h, w * 0.18, -h * 0.74, w / 2, -h * 0.74, w / 2, -h * 0.5, w * 0.18, -h * 0.5, w * 0.18, 2]) : poly([-w / 2, 2, -w / 2, -h * 0.84, -w * 0.3, -h, w * 0.34, -h * 0.94, w / 2, -h * 0.78, w / 2, 2]);
  fill(g, p, "#3b3a42", "#a9a7ab", 1.3);
  hatch(g, p, [0, -h, w / 2, h + 2], { a: 1.1, gap: 2.8, w: 1, c: "#1a1a1e" });
  if (kind === 0) for (let i = 0; i < 3; i++) stroke(g, [-w * 0.28, -h * 0.62 + i * 6, w * 0.24 - i * 3, -h * 0.62 + i * 6], "#17171a", 1.2);
  if (frost) whitecap(g, -w * 0.42, w * 0.42, kind === 0 ? -h * 0.9 : -h * 0.98, 4, x);
  g.restore();
}
function fence(g: G, x0: number, x1: number, y: number, h: number) {
  for (let x = x0; x <= x1; x += 12) {
    stroke(g, [x, y, x, y - h], "#1a1a1e", 3.2);
    stroke(g, [x - 0.7, y, x - 0.7, y - h], "#8a8890", 0.9);
    fill(g, poly([x - 3, y - h, x, y - h - 9, x + 3, y - h]), "#1a1a1e", "#a9a7ab", 0.9);
  }
  for (const f of [0.16, 0.82]) (stroke(g, [x0 - 4, y - h * f, x1 + 4, y - h * f], "#1a1a1e", 3.4), stroke(g, [x0 - 4, y - h * f - 1, x1 + 4, y - h * f - 1], "#8a8890", 0.9));
}
function lampPost(g: G, x: number, y: number) {
  stroke(g, [x, y, x, y - 104], "#17171a", 5);
  stroke(g, [x - 1.4, y, x - 1.4, y - 104], "#8a8890", 1);
  fill(g, poly([x - 9, y, x - 5, y - 8, x + 5, y - 8, x + 9, y]), "#26262b", "#8a8890", 1);
  fill(g, poly([x - 9, y - 126, x + 9, y - 126, x + 6, y - 104, x - 6, y - 104]), "rgba(238,138,58,.35)", "#a9a7ab", 1.4);
  fill(g, poly([x - 11, y - 126, x, y - 138, x + 11, y - 126]), "#26262b", "#a9a7ab", 1.2);
  stroke(g, [x, y - 126, x, y - 104], "#8a8890", 1);
}
export function pumpkin(g: G, x: number, y: number, s: number, seed = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  for (const [dx, w] of [[-8, 8], [8, 8], [-4, 8], [4, 8], [0, 8]] as const) fill(g, disc(dx, -10, w, 10.5), "#a8541f", "#4a2008", 1.1);
  stroke(g, [-12, -14, -10, -17], "#f7b27c", 1.4);
  stroke(g, [0, -20, 2, -26], "#4b5a3a", 3);
  g.fillStyle = "#ffcf8a";
  const p = seed % 2 ? "M-8 -11 L-3 -14 L-3 -9.500 Z M3 -14 L8 -11 L3 -9.500 Z M-9 -6 L-5 -5 L-3 -7 L0 -4.500 L3 -7 L5 -5 L9 -6 Q0 3 -9 -6 Z" : "M-8 -14 L-2.500 -10 L-8 -9 Z M8 -14 L2.500 -10 L8 -9 Z M-8 -5 Q0 -9 8 -5 Q4 -3 3 -5 L1 -3 L-1 -5 L-3 -3 Z";
  g.fill(new Path2D(p));
  g.restore();
}

const PUMPKINS = [[-62, 0, 1.15], [-92, 0, 0.8], [2562, 0, 1.1], [2586, 0, 0.7], [540, -640, 0.9], [1392, -640, 1]] as const;
export const LAMPS = [[-300, 0], [2700, 0]] as const;

export function outsideSheets(sky: Sky): Sheet[] {
  const k = `${sky.frost}${sky.season}${sky.feast}`;
  return [
    {
      id: "west",
      box: { x0: -820, x1: -34, y0: -660, y1: 6 },
      key: k,
      paint(g) {
        // Buttresses hold the west wall.
        for (const [x, w, h] of [[-36, 62, 300], [-36, 34, 560]] as const) {
          const p = poly([x + 2, 2, x - w, 2, x - w, -h * 0.5, x - w * 0.7, -h * 0.58, x - w * 0.7, -h * 0.86, x + 2, -h]);
          g.save();
          g.clip(p);
          masonry(g, x - w, -h, w + 4, h + 4, { row: 18, seed: h, fill: "#2c2b32", line: "#17171a", lit: "#8a8890" });
          g.restore();
          g.strokeStyle = "#a9a7ab";
          g.lineWidth = 1.5;
          g.stroke(p);
          if (sky.frost) whitecap(g, x - w - 2, x - w * 0.7, -h * 0.53, 4, h);
        }
        gargoyle(g, -34, -622, -1, 1.05);
        tree(g, -610, 2, 250, 5, sky, { lean: 0.12 });
        tree(g, -230, 2, 190, 12, sky, { lean: -0.14 });
        fence(g, -800, -664, 2, 58);
        fence(g, -556, -520, 2, 58);
        tomb(g, -520, 1, 26, 40, 1, sky.frost, -0.07);
        tomb(g, -470, 1, 34, 48, 0, sky.frost, 0.03);
        tomb(g, -420, 1, 28, 34, 2, sky.frost, 0.09);
        tomb(g, -376, 1, 22, 42, 1, sky.frost, 0.05);
        skull(g, -446, -1, 0.62);
        lampPost(g, -300, 1);
        // A step and a lantern hook by the door.
        fill(g, rect(-78, -5, 44, 7), "#3a3941", "#a9a7ab", 1.1);
        if (sky.frost) {
          whitecap(g, -820, -84, 1, 4.6, 2);
          whitecap(g, -78, -36, -5, 3, 3);
        }
        if (sky.feast === "hallows") for (const [x, y, s] of PUMPKINS) if (x < 0) pumpkin(g, x, y + 1, s, Math.round(x));
      },
    },
    {
      id: "east",
      box: { x0: 2534, x1: 3080, y0: -420, y1: 6 },
      key: k,
      paint(g) {
        lampPost(g, 2700, 1);
        // Cypresses.
        for (const [x, h, sd] of [[2620, 190, 4], [2800, 240, 7], [2868, 172, 9]] as const) {
          const r = rng(sd);
          const p = new Path2D();
          p.moveTo(x, -h);
          p.bezierCurveTo(x + h * 0.13, -h * 0.66, x + h * 0.15, -h * 0.2, x + 5, -8);
          p.lineTo(x - 5, -8);
          p.bezierCurveTo(x - h * 0.15, -h * 0.2, x - h * 0.13, -h * 0.66, x, -h);
          stroke(g, [x, 1, x, -14], "#2f2925", 6);
          fill(g, p, "#1b221f", "#7f8f86", 1.2);
          within(g, p, () => {
            for (let i = 0; i < 90; i++) {
              const yy = -r() * h;
              const xx = x + (r() - 0.5) * h * 0.26;
              g.strokeStyle = r() < 0.3 ? "#5e7268" : "#0f1412";
              g.lineWidth = 1.1;
              g.beginPath();
              g.moveTo(xx, yy);
              g.quadraticCurveTo(xx + 3, yy - 8, xx + (x - xx) * 0.3, yy - 17);
              g.stroke();
            }
            if (sky.frost) for (let i = 0; i < 9; i++) whitecap(g, x - h * 0.1 + r() * 8, x + r() * h * 0.08, -h * (0.12 + i * 0.09), 4, i);
          });
        }
        // An angel without a face, and a bench to wait beside it.
        g.save();
        g.translate(2960, 1);
        fill(g, rect(-26, -30, 52, 30), "#33323a", "#a9a7ab", 1.3);
        hatch(g, rect(0, -30, 26, 30), [0, -30, 26, 30], { a: 0.9, gap: 3, w: 1, c: "#17171a" });
        for (const s of [-1, 1]) {
          const wing = new Path2D(`M${s * 6} -92 C${s * 26} -128 ${s * 46} -118 ${s * 42} -92 C${s * 40} -70 ${s * 28} -50 ${s * 18} -40 C${s * 20} -60 ${s * 12} -74 ${s * 6} -80 Z`);
          fill(g, wing, "#3b3a42", "#a9a7ab", 1.3);
          for (let i = 0; i < 5; i++) stroke(g, [s * (10 + i * 2), -84 + i * 5, s * (39 - i * 3), -94 + i * 11], "#6c6a70", 1);
        }
        fill(g, new Path2D("M-13 -30 C-17 -56 -10 -78 0 -84 C10 -78 17 -56 13 -30 Z"), "#45444c", "#c9c3b8", 1.4);
        hatch(g, new Path2D("M-13 -30 C-17 -56 -10 -78 0 -84 C10 -78 17 -56 13 -30 Z"), [0, -84, 17, 54], { a: 1.5, gap: 3, w: 1, c: "#17171a" });
        fill(g, new Path2D("M-8 -84 C-10 -100 10 -102 9 -86 C6 -78 -4 -78 -8 -84 Z"), "#45444c", "#c9c3b8", 1.4);
        fill(g, disc(1, -89, 5, 6), "#17171a");
        g.restore();
        fill(g, rect(2876, -20, 52, 6), "#3a3941", "#a9a7ab", 1.2);
        for (const x of [2882, 2916]) fill(g, rect(x, -14, 7, 15), "#33323a", "#8a8890", 1);
        if (sky.frost) (whitecap(g, 2540, 3080, 1, 4.6, 5), whitecap(g, 2874, 2930, -20, 4, 6), whitecap(g, 2930, 2990, -30, 4, 6));
        if (sky.feast === "hallows") for (const [x, y, s] of PUMPKINS) if (x > 2500) pumpkin(g, x, y + 1, s, x);
      },
    },
    { id: "towerRoof", box: { x0: 20, x1: 560, y0: -1476, y1: -1112 }, key: k, paint: (g) => towerRoof(g, sky) },
    {
      id: "walk",
      box: { x0: -40, x1: 64, y0: -712, y1: -636 },
      key: k,
      paint: (g) => parapet(g, -36, 64, -640, 3, sky.frost),
    },
    {
      id: "terrace",
      box: { x0: 514, x1: 1412, y0: -712, y1: -636 },
      key: k,
      paint(g) {
        parapet(g, 516, 1412, -640, 5, sky.frost);
        if (sky.feast === "hallows") for (const [x, y, s] of PUMPKINS) if (y < 0 && x < 1412) pumpkin(g, x, y + 1, s, x);
      },
    },
    {
      id: "belfry",
      box: { x0: 1396, x1: 1842, y0: -1280, y1: -636 },
      key: k,
      paint(g) {
        parapet(g, 1716, 1836, -640, 9, sky.frost);
        belfry(g, sky);
      },
    },
    { id: "gargoyle", box: { x0: 1834, x1: 1930, y0: -700, y1: -600 }, key: k, paint: (g) => gargoyle(g, 1835, -622, 1, 1.05) },
  ];
}

/** The great bell, swinging; `a` radians. */
export function bell(g: G, x: number, y: number, a: number) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  stroke(g, [0, -8, 0, 8], T.iron, 8);
  const p = new Path2D("M-13 6 C-15 -4 15 -4 13 6 C17 28 22 40 34 56 L-34 56 C-22 40 -17 28 -13 6 Z");
  fill(g, p, "#7a6238", "#17171a", 1.6);
  within(g, p, () => {
    shade(g, 6, -4, 30, 62, "right", { gap: 2.2, w: 1.6, fade: 1.12, c: "#2f2413" });
    for (const yy of [14, 44, 48]) stroke(g, [-34, yy, 34, yy], "#2f2413", 1.3);
    stroke(g, [-10, 6, -13, 26, -24, 50], T.brassLit, 1.8);
  });
  g.strokeStyle = T.brassLit;
  g.lineWidth = 1.2;
  g.stroke(p);
  // The clapper comes late.
  g.rotate(-a * 1.7);
  stroke(g, [0, 40, 0, 62], T.iron, 3.4);
  fill(g, disc(0, 64, 5.4), T.iron, T.ironLit, 1);
  g.restore();
}

/* ── Lights of the outside ── */
export function outsideGlow(g: G, f: Frame) {
  for (const [x, y] of LAMPS) flame(g, x, y - 110, 7, f.t, x);
  if (f.sky.feast === "hallows") for (const [x, y, s] of PUMPKINS) flame(g, x, y - 7 * s, 3.4 * s, f.t, x);
  for (const x of [196, 372]) {
    // Someone is up under the roof.
    const a = smooth(0.3, 0.8, Math.sin(f.t * 0.05 + x)) * (1 - f.sky.day);
    if (a > 0.05) ((g.globalAlpha = a * 0.8), (g.fillStyle = "#ee8a3a"), g.fill(arch(x - 7, -1187, 14, 32)), (g.globalAlpha = 1));
  }
}
export const passageLights = (d: Door): Light[] => (d.x1 - d.x0 > 60 ? [{ x: (d.x0 + d.x1) / 2, y: d.y - 72, r: 120, c: WARM, a: 0.85, flame: d.x0 }] : [{ x: (d.x0 + d.x1) / 2, y: d.y - 40, r: 70, c: d.id === "gate" || d.id === "garden-out" ? COOL : EMBERS, a: 0.34 }]);

/* ── The hidden cell ── */
export const cellSheet: Sheet = {
  id: "cell",
  box: { x0: 1214, x1: 1322, y0: CELL.y0 - 4, y1: CELL.y1 + 2 },
  key: "",
  paint(g) {
    backWall(g, 1214, CELL.y0 - 4, 108, CELL.y1 - CELL.y0 + 6, 66, { row: 13, fill: "#322a2d" });
    // A coffin set upright, its lid beside it.
    const c = poly([1262, -471, 1257, -545, 1268, -566, 1292, -566, 1303, -545, 1298, -471]);
    fill(g, c, "#1c1210", T.woodLit, 2.4);
    hatch(g, c, [1256, -567, 48, 97], { a: 1.5, gap: 3, w: 1.1, c: T.clothDark });
    within(g, c, () => shade(g, 1256, -567, 48, 40, "top", { gap: 2, w: 1.6, fade: 1.2, c: "#0b0b0d" }));
    fill(g, poly([1306, -471, 1312, -548, 1317, -552, 1320, -471]), T.woodDark, T.woodLit, 1.2);
    cobweb(g, 1234, CELL.y0 + 22, 1, 26);
    stroke(g, [1240, -470, 1240, -496], T.iron, 3);
    fill(g, poly([1233, -496, 1247, -496, 1244, -491, 1236, -491]), T.iron, T.ironLit, 0.8);
    fill(g, rect(1238, -507, 4, 11), T.bone, T.joint, 0.7);
  },
};
/** The one who sleeps there. `awake` 0 to 1. */
export function sleeper(g: G, t: number, awake: number) {
  g.save();
  g.translate(1280, -472);
  const b = Math.sin(t * 0.7) * 0.6;
  // A long pale face, a high collar, hands crossed.
  fill(g, new Path2D("M-13 0 L-15 -52 C-14 -62 -8 -64 0 -64 C8 -64 14 -62 15 -52 L13 0 Z"), "#26252c", "#8a8890", 1.2);
  fill(g, poly([-16, -56, -10, -80, -2, -64, 0, -54]), T.cloth, "#f0707f", 1);
  fill(g, poly([16, -56, 10, -80, 2, -64, 0, -54]), T.cloth, "#f0707f", 1);
  fill(g, new Path2D("M-7.500 -76 C-8 -90 8 -90 7.500 -76 C7 -68 3 -62 0 -61 C-3 -62 -7 -68 -7.500 -76 Z"), "#cfc9be", "#17171a", 1);
  fill(g, new Path2D("M-8 -78 C-9 -92 9 -92 8 -78 C5 -85 2 -84 0 -80 C-2 -84 -5 -85 -8 -78 Z"), "#17171a", "#6c6a70", 0.8);
  const o = clamp(awake);
  g.fillStyle = "#d7263d";
  g.strokeStyle = "#3f3f46";
  g.lineWidth = 1.2;
  for (const x of [-3.2, 3.2]) {
    if (o < 0.1) (g.beginPath(), g.moveTo(x - 1.8, -74), g.quadraticCurveTo(x, -73, x + 1.8, -74), g.stroke());
    else g.fill(disc(x, -74.5, 1.5, 1.7 * o));
  }
  stroke(g, [-2.4, -67, 2.4, -67], "#6b1220", 1);
  if (o > 0.5) (stroke(g, [-1.6, -67, -1.2, -65], "#fffaf0", 1), stroke(g, [1.6, -67, 1.2, -65], "#fffaf0", 1));
  fill(g, disc(-3.4, -40 + b, 4.4, 2.8), "#cfc9be", "#17171a", 0.8);
  fill(g, disc(3.4, -42 + b, 4.4, 2.8), "#cfc9be", "#17171a", 0.8);
  g.restore();
}
export { barrel, bone, chain, column, crate };
export const WAY = (id: string) => WAYS.find((w) => w.id === id)!;
