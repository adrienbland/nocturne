import { COOL, WARM, type Named, type RoomArt } from "../art";
import { halo } from "../light";
import { backWall, books, bookcase, chain, chair, cobweb, column, gothicWindow, hourglass, ladder, plank, post, sconce, skirting, skull, spine, vault, type Spine } from "../parts";
import { clamp, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../pen";
import type { Shelf } from "../state";
import { closed, flames, lantern, shaft, shaftLight, sheet } from "./kit";

const Y = -330;
const GAL = -470;
/** Three cases of five shelves: a unit has its shelf, or a part of one when there are many. */
const CASES = [592, 664, 736];
const CASE = { w: 64, h: 186, rows: 5 };
interface Place {
  unit: Shelf;
  x: number;
  y: number;
  w: number;
}
export function shelve(units: Shelf[]): Place[] {
  const rows = CASES.length * CASE.rows;
  const per = Math.max(1, Math.ceil(units.length / rows));
  const cell = CASE.w - 12;
  const used = Math.ceil(units.length / per);
  // Spread over the three cases, from the shelf at the height of the eyes.
  const share = CASES.map((_, c) => Math.floor(used / 3) + (c < used % 3 ? 1 : 0));
  const slots: [number, number][] = [];
  for (let c = 0; c < 3; c++) for (const k of ORDER.slice(0, share[c]).sort()) slots.push([c, k]);
  return units.slice(0, rows * 4).flatMap((unit, i) => {
    const at = slots[Math.floor(i / per)];
    if (!at) return [];
    return [{ unit, x: CASES[at[0]]! + 6 + ((i % per) * cell) / per, y: shelfY(at[1]), w: cell / per }];
  });
}
/** From the top: the second, the third, the first, then the low ones. */
const ORDER = [1, 2, 0, 3, 4];
const shelfY = (k: number) => Y - (CASE.h / CASE.rows) * (CASE.rows - 1 - k) - 1;
/** On the shelves without books: what a librarian keeps and should not. */
function curios(g: G, x: number, y: number, seed: number) {
  const r = rng(seed);
  let xx = x + 8 + r() * 6;
  for (let i = 0; i < 2; i++) {
    const k = Math.floor(r() * 5);
    if (k === 0) skull(g, xx + 6, y - 1.5, 0.8, 1);
    else if (k === 1) {
      const b = new Path2D(`M${xx + 2} ${y} q-5 -9 2 -14 l0 -6 l5 0 l0 6 q7 5 2 14 Z`);
      fill(g, b, "#3e5148", T.joint, 1);
      stroke(g, [xx + 2, y - 11, xx + 1.4, y - 5], "#a9c4b0", 1);
      fill(g, rect(xx + 4.4, y - 22, 4.4, 3), T.woodLit, T.joint, 0.7);
    } else if (k === 2) {
      fill(g, rect(xx, y - 12, 18, 12), T.wood, T.joint, 1);
      stroke(g, [xx, y - 8, xx + 18, y - 8], T.brass, 1.4);
      fill(g, disc(xx + 9, y - 7, 1.8), T.brassLit);
    } else if (k === 3) {
      for (let q = 0; q < 3; q++) fill(g, disc(xx + 4 + q * 5, y - 3 - (q % 2) * 0.1, 2.8), T.bone, T.joint, 0.8);
      fill(g, disc(xx + 6.5, y - 7.4, 2.8), T.bone, T.joint, 0.8);
    } else hourglass(g, xx + 7, y, 19, 0.4, T.boneDark);
    xx += 24 + r() * 4;
  }
}
/** As many books as there are files and notes, up to a full shelf. */
function row(p: Place): Spine[] {
  const r = rng(p.unit.id.split("").reduce((n, c) => n * 31 + c.charCodeAt(0), 7) & 0xffff);
  const list: Spine[] = [];
  let w = 0;
  const full = p.w - 4;
  for (let i = 0; i < p.unit.weight && w < full; i++) {
    const b = spine(r, 28);
    b.w = Math.min(b.w, full - w);
    if (b.w < 2.5) break;
    if (p.unit.done) b.band = "#f0d79a";
    w += b.w;
    list.push(b);
  }
  // The last one leans on the others when there is room.
  const last = list.at(-1);
  if (last && w < full - 9 && list.length > 1) last.lean = -0.2;
  return list;
}

/** A stand of votive lights: a cup for each card, lit when the card is due. */
const RACK = { x: 822, w: 80, tiers: 4, per: 9 };
export const votives = (n: number): [number, number][] =>
  Array.from({ length: Math.min(n, RACK.tiers * RACK.per) }, (_, i) => {
    const tier = Math.floor(i / RACK.per);
    // From the middle outwards: seven candles make a small round group.
    const k = i % RACK.per;
    const off = Math.ceil(k / 2) * (k % 2 ? -1 : 1);
    return [RACK.x + RACK.w / 2 + off * 8.6, Y - 47 - tier * 11];
  });
function rack(g: G) {
  const { x, w } = RACK;
  for (const s of [x + 4, x + w - 9]) {
    post(g, s, Y - 88, 5, 88, 4);
    fill(g, poly([s - 5, Y, s - 1, Y - 6, s + 6, Y - 6, s + 10, Y]), T.wood, T.joint, 1);
  }
  stroke(g, [x + 8, Y - 14, x + w - 8, Y - 14], T.iron, 3);
  for (let t = RACK.tiers - 1; t >= 0; t--) {
    const y = Y - 40 - t * 11;
    fill(g, rect(x - 2 + t * 0.5, y, w + 4 - t, 5), T.iron, T.joint, 1);
    stroke(g, [x - 1, y + 0.8, x + w + 1, y + 0.8], T.ironLit, 0.8);
    for (let k = 0; k < RACK.per; k++) {
      const cx = x + w / 2 + (k - 4) * 8.6;
      fill(g, poly([cx - 2.8, y - 4.4, cx + 2.8, y - 4.4, cx + 2, y, cx - 2, y]), t % 2 ? "#6e1b2a" : "#8a2636", T.joint, 0.7);
    }
  }
  // A money box, for the souls of lazy students.
  fill(g, rect(x + w / 2 - 9, Y - 30, 18, 12), T.wood, T.joint, 1);
  stroke(g, [x + w / 2 - 4, Y - 27, x + w / 2 + 4, Y - 27], T.night, 1.6);
}

/** Pigeonholes and their scrolls, under the gallery. */
function scrolls(g: G, x: number, y: number, w: number, h: number) {
  fill(g, rect(x, y, w, h), "#1d1916", T.joint, 1.3);
  const s = 20;
  const r = rng(14);
  within(g, rect(x, y, w, h), () => {
    for (let i = -8; i < 14; i++) {
      for (const d of [1, -1]) {
        stroke(g, [x + i * s, y, x + i * s + d * h, y + h], T.joint, 4);
        stroke(g, [x + i * s, y, x + i * s + d * h, y + h], T.wood, 2.6);
      }
    }
    for (let j = 0; j < h / s; j++)
      for (let i = 0; i < w / s; i++) {
        const cx = x + i * s + (j % 2 ? 0 : s / 2) + 0;
        const cy = y + j * s + s / 2;
        const n = Math.floor(r() * 3.4);
        for (let k = 0; k < n; k++) {
          const px = cx + (k - (n - 1) / 2) * 5;
          const py = cy + 3 + (k % 2 ? 0 : 1.6);
          fill(g, disc(px, py, 2.7), T.bone, T.joint, 0.7);
          g.strokeStyle = T.boneDark;
          g.lineWidth = 0.6;
          g.stroke(disc(px, py, 1.2));
        }
      }
  });
  for (const [px, py, pw, ph] of [[x - 4, y - 4, w + 8, 5], [x - 4, y + h - 1, w + 8, 5]] as const) plank(g, px, py, pw, ph, 3);
  for (const px of [x - 4, x + w - 1]) post(g, px, y - 4, 5, h + 8, 5);
}
function globe(g: G, x: number, y: number) {
  fill(g, poly([x - 12, y, x - 3, y - 7, x + 3, y - 7, x + 12, y]), T.wood, T.joint, 1);
  post(g, x - 2, y - 26, 4, 20, 2);
  g.strokeStyle = T.brass;
  g.lineWidth = 2.6;
  g.beginPath();
  g.arc(x, y - 43, 20, 0.2, Math.PI + 0.6);
  g.stroke();
  const b = disc(x, y - 43, 16);
  fill(g, b, "#43505f", T.joint, 1.1);
  within(g, b, () => {
    fill(g, new Path2D(`M${x - 14} ${y - 50} q8 -8 14 -2 q-1 6 4 8 q-6 9 -12 5 q-6 -2 -6 -11 Z M${x + 4} ${y - 34} q8 -5 12 1 l0 8 l-12 0 Z`), "#a08c66", T.joint, 0.8);
    hatch(g, b, [x, y - 60, 18, 34], { a: 1.1, gap: 2.8, w: 0.8 });
    g.strokeStyle = "rgba(242,237,227,.4)";
    g.lineWidth = 0.7;
    g.stroke(disc(x, y - 43, 7, 16));
    stroke(g, [x - 16, y - 43, x + 16, y - 43], "rgba(242,237,227,.4)", 0.7);
  });
}

/** The balcony of the high shelves. */
function gallery(g: G) {
  // Its cases first, against the wall.
  const r = rng(88);
  for (const [x, w] of [[1064, 34], [1126, 86]] as const) {
    bookcase(g, x, GAL, w, 92, 3, { crown: false });
    for (let k = 0; k < 3; k++) {
      const list: Spine[] = [];
      let used = 0;
      while (used < w - 14) {
        const b = spine(r, 23);
        if (used + b.w > w - 9) break;
        used += b.w;
        list.push(b);
      }
      books(g, x + 6, GAL - k * (92 / 3) - 1, list, r);
    }
  }
  // Brackets, boards, a rail with quatrefoils.
  for (const x of [1026, 1118, 1202]) {
    const p = new Path2D(`M${x} ${GAL + 44} L${x} ${GAL + 8} L${x - 34} ${GAL + 8} Q${x - 5} ${GAL + 14} ${x} ${GAL + 44} Z`);
    fill(g, p, T.wood, T.joint, 1.2);
    hatch(g, p, [x - 34, GAL + 8, 34, 36], { a: 0.7, gap: 3, w: 0.7 });
  }
  plank(g, 1010, GAL, 206, 9, 5);
  stroke(g, [1010, GAL + 9, 1216, GAL + 9], T.joint, 1.6);
  // Along the wall side the rail is behind those who walk.
  for (let x = 1064; x <= 1210; x += 18) {
    post(g, x, GAL - 32, 3.6, 32, 2);
    if (x < 1200) {
      g.strokeStyle = T.woodLit;
      g.lineWidth = 1;
      g.stroke(disc(x + 10.6, GAL - 14, 5));
      g.stroke(disc(x + 10.6, GAL - 14, 1.8));
    }
  }
  plank(g, 1060, GAL - 36, 156, 5, 2);
}

export const library: RoomArt = {
  dim: 1.08,
  key: (s) => s.library.shelves.map((u) => `${u.weight}${u.done ? "d" : ""}`).join() + s.library.inbox + (s.library.exam ? s.library.exam.days : "-"),
  back(g, s) {
    const lib = s.library;
    backWall(g, 576, -604, 640, 274, 9, { dado: 0 });
    vault(g, 576, 1012, -604, -536, 2);
    masonry(g, 1012, -604, 204, 90, { seed: 31, row: 18 });
    shade(g, 1012, -604, 10, 270, "left", { gap: 1.8, w: 1.2 });
    column(g, 812, -536, Y, 16);
    column(g, 1012, -536, Y, 15);
    gothicWindow(g, 910, -424, 66, 146);
    if (lib.state === "sealed" || lib.state === "mute") {
      for (const x of CASES) bookcase(g, x, Y, CASE.w, CASE.h, CASE.rows);
      gallery(g);
      ladder(g, 1040, Y, GAL, { over: 34 });
      ladder(g, 1110, GAL, -640, { over: 0 });
      skirting(g, 576, Y, 474);
      return closed(g, "library", 576, 1040);
    }
    for (const x of CASES) bookcase(g, x, Y, CASE.w, CASE.h, CASE.rows);
    const places = shelve(lib.shelves);
    for (const p of places) {
      books(g, p.x, p.y, row(p), rng(Math.round(p.x + p.y)));
      // Its plate, on the edge of the board; gilded once the unit is done.
      const gold = p.unit.done;
      fill(g, rect(p.x + p.w / 2 - 6, p.y + 1, 12, 3.6), gold ? "#f0d79a" : T.brass, T.joint, 0.6);
      if (gold) for (const k of [-1, 1]) stroke(g, [p.x + p.w / 2 + k * 8, p.y + 5, p.x + p.w / 2 + k * 11, p.y - 1], "#f0d79a", 1);
    }
    CASES.forEach((x, c) => {
      for (let k = 0; k < CASE.rows; k++) if (!places.some((p) => p.x >= x && p.x < x + CASE.w && Math.abs(p.y - shelfY(k)) < 1) && (c * 5 + k * 3) % 4 !== 1) curios(g, x, shelfY(k), c * 9 + k + 3);
    });
    chain(g, 685, -596, 685, -582);
    lantern(g, 685, -582, 1.1, { lit: true });
    scrolls(g, 1070, -448, 120, 92);
    gallery(g);
    ladder(g, 1040, Y, GAL, { over: 34 });
    ladder(g, 1110, GAL, -640, { over: 0 });
    rack(g);
    chair(g, 910, Y - 7, 1, 66);
    // The hourglass of the next exam, on a pillar of its own.
    fill(g, poly([938, Y, 942, Y - 9, 982, Y - 9, 986, Y]), T.stone, T.joint, 1);
    column(g, 962, Y - 56, Y - 8, 17);
    if (!lib.exam) hourglass(g, 962, Y - 56, 62, 0, "transparent");
    globe(g, 1000, Y);
    // What waits to be put away: one sheet each, up to a small ruin.
    const n = Math.min(14, lib.inbox);
    const r = rng(6);
    for (let i = 0; i < n; i++) sheet(g, 795 + r() * 16, Y - 5 - i * 1.7, 20, 4, (r() - 0.5) * 0.4, i, { lines: 0 });
    skirting(g, 576, Y, 474);
    sconce(g, 1206, -404);
    cobweb(g, 1216, -604, -1, 42);
  },
  live(g, s, f) {
    const { exam, state } = s.library;
    if (exam && state === "open") {
      // Thirty days fill it.
      hourglass(g, 962, Y - 56, 62, clamp(exam.days / 30), exam.days <= 7 ? T.crimson : "#c9a565");
      if (exam.days > 0) stroke(g, [962, Y - 87, 962, Y - 87 + 22 * clamp(exam.days / 30) + 3], exam.days <= 7 ? T.crimson : "#c9a565", 1.1);
    }
    // One book stands out by a finger. It moves when the wall has opened.
    g.save();
    g.translate(1184, GAL - 32);
    if (f.open.cell) g.rotate(0.42);
    fill(g, rect(-4, -23, 8, 23), "#a51f34", T.night, 1);
    stroke(g, [-2.6, -22, -2.6, -1], T.clothLit, 1);
    g.fillStyle = T.brassLit;
    g.fillRect(-2.8, -18, 5.6, 1.3);
    g.fillRect(-2.8, -7, 5.6, 1.3);
    g.fill(disc(0, -12.5, 1.5));
    g.restore();
  },
  glow(g, s, f) {
    shaft(g, f.sky, 910, -424, 66, 146, Y - 3);
    const lit = votives(s.library.due);
    if (lit.length) halo(g, RACK.x + RACK.w / 2, Y - 62, 60 + lit.length * 2.2, WARM, 0.35 + Math.min(0.4, lit.length * 0.02));
    lit.forEach(([x, y], i) => votive(g, x, y, f.t, i));
    flames(g, [[1206, -418]], 5, f.t);
    flames(g, [[685, -558]], 4.4, f.t);
  },
  lights: (s, f) => {
    const n = Math.min(36, s.library.due);
    return [
      { x: 862, y: Y - 62, r: 60 + 170 * clamp(n / 14), c: WARM, a: n ? 0.6 + 0.3 * clamp(n / 14) : 0, flame: n ? 4 : undefined },
      { x: 1206, y: -418, r: 170, c: WARM, a: 0.8, flame: 7 },
      { x: 685, y: -556, r: 200, c: WARM, a: 0.62, flame: 9 },
      shaftLight(f.sky, 910, -424, Y),
      { x: 962, y: Y - 80, r: 70, c: COOL, a: 0.2 },
    ];
  },
  named(s): Named[] {
    const l = s.library;
    return [
      ...shelve(l.shelves).map((p) => ({ x: p.x + p.w / 2, y: p.y - 24, r: Math.max(16, p.w / 2 + 6), name: p.unit.title || p.unit.label, say: p.unit.weight ? "unit" : "unitBare", n: p.unit.weight })),
      ...(l.exam ? [{ x: 962, y: Y - 122, r: 24, name: l.exam.title, say: l.exam.days > 0 ? "exam" : "examToday", n: l.exam.days }] : []),
    ];
  },
};
/** The small lights of the cards: a drop of gold each, cheap enough to be forty. */
function votive(g: G, x: number, y: number, t: number, i: number) {
  const h = 6.4 + Math.sin(t * 7.1 + i * 1.9) * 0.8 + Math.sin(t * 3.1 + i) * 0.7;
  g.fillStyle = "#ffbe6b";
  g.beginPath();
  g.moveTo(x, y + 1);
  g.quadraticCurveTo(x - 3.1, y - 1.5, x + Math.sin(t * 2.7 + i) * 0.7, y - h);
  g.quadraticCurveTo(x + 3.1, y - 1.5, x, y + 1);
  g.fill();
  g.fillStyle = "#fff7e4";
  g.fill(disc(x, y - 1, 1.1, 1.8));
}
