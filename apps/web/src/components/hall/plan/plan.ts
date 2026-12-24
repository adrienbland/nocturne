import type { RoomId } from "../../realm/sanctuary/world";
import { arch, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, within, type G } from "../../realm/sanctuary/pen";

/**
 * The citadel cut open, in the same units as the scene one walks in (sanctuary/world.ts), so that a
 * place on the plan is the same place under the feet. Each cell holds what one sees when its door opens.
 */
export const PLAN_BOX = [-190, -1440, 2840, 1850] as const;
const LINE = "#09090b";
type B = readonly [x: number, y: number, w: number, h: number];
const CELL: Record<Exclude<RoomId, "roof" | "garden">, B> = {
  hall: [576, -294, 640, 294],
  library: [576, -604, 640, 274],
  forge: [0, -288, 540, 288],
  tower: [100, -1090, 380, 450],
  treasury: [1330, -288, 470, 288],
  laboratory: [0, -600, 540, 270],
  scriptorium: [1330, -600, 470, 270],
  crypt: [576, 44, 1224, 286],
  dungeon: [0, 44, 540, 286],
};

function glow(g: G, x: number, y: number, r: number, c: string) {
  const l = g.createRadialGradient(x, y, 0, x, y, r);
  l.addColorStop(0, c);
  l.addColorStop(1, "transparent");
  g.save();
  g.globalCompositeOperation = "lighter";
  g.fillStyle = l;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
/** A room: its wall, its floor, the light in it, then what stands there. */
function cell(g: G, [x, y, w, h]: B, wall: string, line: string, lit: string, lamp: string, at: number, draw: () => void) {
  const r = rect(x, y, w, h);
  within(g, r, () => {
    masonry(g, x, y, w, h, { seed: Math.round(x + y * 3), row: 32, fill: wall, line, lit, w: 1.8 });
    glow(g, x + w * at, y + h * 0.45, w * 0.62, lamp);
    draw();
    fill(g, rect(x, y + h - 9, w, 9), "#2a272d", LINE, 2);
    shade(g, x, y, w, 40, "top", { gap: 4, w: 3, c: LINE });
  });
}
function flame(g: G, x: number, y: number, k = 1) {
  glow(g, x, y - 16 * k, 80 * k, "rgba(255,170,80,.5)");
  fill(g, rect(x - 4 * k, y, 8 * k, 22 * k), "#e6d9bb", LINE, 1.6);
  fill(g, new Path2D(`M${x} ${y - 26 * k} C${x + 9 * k} ${y - 12 * k} ${x + 6 * k} ${y} ${x} ${y} C${x - 6 * k} ${y} ${x - 8 * k} ${y - 10 * k} ${x} ${y - 26 * k}Z`), "#ffc266");
}
function win(g: G, x: number, y: number, w: number, h: number, c: string, lead: string) {
  const a = arch(x, y, w, h, 0.7);
  fill(g, arch(x - 8, y + 6, w + 16, h + 14, 0.7), "#5b5760", LINE, 3);
  fill(g, a, c, LINE, 3);
  within(g, a, () => {
    for (let i = -8; i < 12; i++) {
      stroke(g, [x + i * 13, y, x + i * 13 + h * 0.6, y - h], lead, 2);
      stroke(g, [x + i * 13 + h * 0.6, y, x + i * 13, y - h], lead, 2);
    }
    stroke(g, [x + w / 2, y, x + w / 2, y - h], LINE, 4);
  });
}
const SPINES = ["#8d2438", "#4a5a8a", "#cdbf9f", "#2f3345", "#93743f", "#b03048", "#5c6e5c"];
function books(g: G, x: number, y: number, w: number, seed: number, high = 40) {
  const r = rng(seed);
  for (let bx = x; bx < x + w - 12; ) {
    const bw = 8 + r() * 9;
    const bh = high * (0.66 + r() * 0.34);
    fill(g, rect(bx, y - bh, bw, bh), SPINES[Math.floor(r() * SPINES.length)]!, LINE, 1.6);
    bx += bw + (r() < 0.1 ? 12 : 0.6);
  }
  fill(g, rect(x - 8, y, w + 16, 9), "#6b4a33", LINE, 2);
  stroke(g, [x - 6, y + 2, x + w + 6, y + 2], "#c4966c", 1.4);
}
function gear(g: G, x: number, y: number, R: number, n: number, c: string) {
  const p = new Path2D();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const s = Math.PI / (n * 2.4);
    const q = i % 2 ? R : R * 1.14;
    p[i ? "lineTo" : "moveTo"](x + Math.cos(a - s) * q, y + Math.sin(a - s) * q);
    p.lineTo(x + Math.cos(a + s) * q, y + Math.sin(a + s) * q);
  }
  p.closePath();
  p.arc(x, y, R * 0.72, 0, Math.PI * 2, true);
  g.fillStyle = c;
  g.fill(p, "evenodd");
  g.strokeStyle = LINE;
  g.lineWidth = 2.6;
  g.stroke(p);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    stroke(g, [x, y, x + Math.cos(a) * R * 0.76, y + Math.sin(a) * R * 0.76], LINE, R * 0.2);
    stroke(g, [x, y, x + Math.cos(a) * R * 0.76, y + Math.sin(a) * R * 0.76], c, R * 0.13);
  }
  fill(g, disc(x, y, R * 0.24), "#e2c27c", LINE, 2.4);
}

const INSIDE: Record<keyof typeof CELL, (g: G) => void> = {
  hall: (g) =>
    cell(g, CELL.hall, "#241d2b", "#0e0b12", "#6a5a78", "rgba(150,120,210,.34)", 0.62, () => {
      // Open on the night: today's balcony.
      const a = arch(690, -34, 420, 246, 0.36);
      fill(g, arch(676, -34, 448, 262, 0.36), "#5b5760", LINE, 4);
      fill(g, a, "#14152b", LINE, 3);
      within(g, a, () => {
        for (let i = 0, r = rng(4); i < 50; i++) fill(g, disc(690 + r() * 420, -280 + r() * 170, 1 + r() * 1.8), "#e8e4ff");
        glow(g, 960, -160, 220, "rgba(190,196,255,.5)");
        fill(g, disc(960, -160, 72), "#efe9dc");
        hatch(g, disc(960, -160, 72), [880, -240, 160, 160], { a: 0, gap: 6, w: 2, c: "#a9a3b4" });
        fill(g, poly([690, -80, 760, -122, 830, -84, 900, -130, 980, -90, 1050, -126, 1110, -84, 1110, -30, 690, -30]), "#1f1d38");
        for (const x of [908, 934, 970, 1000]) fill(g, poly([x, -60, x, -128 - (x % 7) * 5, x + 9, -150 - (x % 7) * 5, x + 18, -128 - (x % 7) * 5, x + 18, -60]), "#0d0c17");
      });
      for (let x = 604; x < 1200; x += 34) fill(g, new Path2D(`M${x} -14 C${x + 14} -30 ${x + 2} -40 ${x + 9} -54 H${x + 17} C${x + 24} -40 ${x + 12} -30 ${x + 26} -14Z`), "#8d8692", LINE, 2);
      fill(g, rect(576, -64, 640, 12), "#a59da9", LINE, 2.4);
      fill(g, rect(576, -16, 640, 9), "#a59da9", LINE, 2.4);
      for (const x of [632, 1160]) flame(g, x, -92, 1.2);
    }),
  library: (g) =>
    cell(g, CELL.library, "#2c1c22", "#120a0d", "#7c5562", "rgba(255,150,90,.32)", 0.66, () => {
      for (const x of [612, 1108]) win(g, x, -400, 74, 158, "#9c1f38", "#4a0c1a");
      for (let i = 0; i < 3; i++) {
        books(g, 722, -520 + i * 62, 150, 3 + i);
        books(g, 914, -520 + i * 62, 158, 13 + i);
      }
      for (const x of [706, 888, 1082]) fill(g, rect(x, -590, 11, 260), "#54402f", LINE, 2.4);
      fill(g, rect(836, -372, 190, 12), "#7a5538", LINE, 2.6);
      for (const x of [852, 1002]) fill(g, rect(x, -362, 9, 34), "#5a3d29", LINE, 2);
      fill(g, new Path2D("M876 -376 C896 -392 916 -388 930 -378 C944 -388 964 -392 984 -376 L980 -396 C964 -408 944 -404 930 -394 C916 -404 896 -408 880 -396Z"), "#efe4c8", LINE, 2);
      flame(g, 1010, -396);
    }),
  forge: (g) =>
    cell(g, CELL.forge, "#2b1a14", "#110a07", "#84523a", "rgba(255,110,40,.5)", 0.5, () => {
      fill(g, poly([206, -288, 334, -288, 372, -180, 168, -180]), "#5c4a48", LINE, 3);
      hatch(g, poly([270, -288, 334, -288, 372, -180, 270, -180]), [270, -288, 110, 110], { a: 1, gap: 6, w: 1.8, c: "#1d1413" });
      fill(g, rect(152, -186, 236, 22), "#7a6460", LINE, 3);
      for (const x of [168, 336]) fill(g, rect(x, -166, 36, 158), "#4f3e3c", LINE, 3);
      fill(g, rect(204, -164, 132, 156), "#1a0905", LINE, 3);
      within(g, rect(204, -164, 132, 156), () => {
        glow(g, 270, -30, 150, "rgba(255,140,40,.95)");
        for (const [h, c, n] of [[126, "#d4501a", 5], [88, "#ff9130", 6], [50, "#ffe08a", 7]] as const) for (let i = 0; i < n; i++) {
          const x = 206 + ((i + 0.5) / n) * 128;
          const t = h * (0.7 + ((i * 37) % 10) / 24);
          fill(g, new Path2D(`M${x - 17} -8 C${x - 20} ${-t * 0.5} ${x + 8} ${-t * 0.5} ${x} ${-t} C${x + 20} ${-t * 0.6} ${x + 6} ${-t * 0.3} ${x + 17} -8Z`), c);
        }
      });
      fill(g, poly([54, -104, 150, -104, 160, -92, 122, -80, 112, -60, 128, -44, 76, -44, 90, -60, 82, -80, 38, -94]), "#7f828e", LINE, 3);
      stroke(g, [58, -101, 148, -101], "#f1f4ff", 2.6);
      fill(g, rect(70, -44, 62, 36), "#5d3d29", LINE, 3);
      gear(g, 452, -196, 44, 10, "#8a6536");
      gear(g, 500, -122, 28, 8, "#6d6f79");
      for (let i = 0; i < 4; i++) stroke(g, [416 + i * 30, -70, 416 + i * 30, -14], i % 2 ? "#a9adba" : "#c4966c", 7);
      fill(g, rect(400, -72, 122, 9), "#6b4a33", LINE, 2);
    }),
  tower: (g) =>
    cell(g, CELL.tower, "#1c222b", "#0a0d12", "#54667e", "rgba(110,190,255,.28)", 0.5, () => {
      fill(g, rect(100, -944, 380, 12), "#59412f", LINE, 2.4);
      fill(g, rect(100, -794, 380, 12), "#59412f", LINE, 2.4);
      // The lamp room at the top.
      glow(g, 290, -1012, 190, "rgba(255,206,120,.7)");
      fill(g, poly([254, -944, 262, -1052, 318, -1052, 326, -944]), "#ffd98a", LINE, 3);
      for (const x of [272, 290, 308]) stroke(g, [x, -944, x, -1052], "#8a5c1e", 3);
      fill(g, poly([246, -1050, 334, -1050, 290, -1084]), "#8a6536", LINE, 3);
      gear(g, 220, -866, 52, 12, "#a87c34");
      gear(g, 326, -880, 40, 10, "#7f828e");
      gear(g, 400, -844, 34, 9, "#a87c34");
      for (let i = 0; i < 4; i++) {
        fill(g, rect(136 + i * 54, -762, 44, 112), "#2b3440", LINE, 3);
        for (let k = 0; k < 6; k++) {
          stroke(g, [142 + i * 54, -748 + k * 17, 166 + i * 54, -748 + k * 17], "#55677e", 3);
          fill(g, disc(173 + i * 54, -748 + k * 17, 3), (i + k) % 5 ? "#7ee0a0" : "#ff5a6a");
        }
      }
      fill(g, new Path2D("M392 -650 V-752 a18 18 0 0 1 36 0 V-650Z"), "#6b4a2a", LINE, 3);
      fill(g, rect(405, -748, 10, 84), "#0e1218");
      fill(g, rect(405, -706, 10, 42), "#e2364c");
      fill(g, disc(410, -662, 10), "#e2364c", LINE, 2);
    }),
  treasury: (g) =>
    cell(g, CELL.treasury, "#2c2316", "#110d07", "#8a6f42", "rgba(255,196,90,.42)", 0.36, () => {
      const [x, y] = [1486, -140];
      fill(g, disc(x, y, 122), "#3b3a42", LINE, 4);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        fill(g, disc(x + Math.cos(a) * 110, y + Math.sin(a) * 110, 5), "#c9b27a", LINE, 1.6);
      }
      fill(g, disc(x, y, 94), "#5b5a66", LINE, 3);
      hatch(g, disc(x, y, 94), [x - 94, y - 94, 188, 188], { a: 0.8, gap: 7, w: 2, c: "#25242b" });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        stroke(g, [x, y, x + Math.cos(a) * 60, y + Math.sin(a) * 60], LINE, 13);
        stroke(g, [x, y, x + Math.cos(a) * 60, y + Math.sin(a) * 60], "#d9ac52", 8);
        fill(g, disc(x + Math.cos(a) * 62, y + Math.sin(a) * 62, 9), "#ffe08a", LINE, 2.4);
      }
      g.strokeStyle = "#d9ac52";
      g.lineWidth = 7;
      g.stroke(disc(x, y, 44));
      fill(g, disc(x, y, 17), "#ffe08a", LINE, 3);
      const r = rng(6);
      const heap = Array.from({ length: 170 }, () => {
        const u = r() * 2 - 1;
        const t = Math.cos((u * Math.PI) / 2) * 92;
        return [1712 + u * 92, -10 - r() * t] as const;
      }).sort((a, b) => a[1] - b[1]);
      for (const [cx, cy] of heap) fill(g, disc(cx, cy, 11, 5.5), r() < 0.35 ? "#ffe08a" : r() < 0.6 ? "#d9a441" : "#8f6423", LINE, 1.4);
    }),
  laboratory: (g) =>
    cell(g, CELL.laboratory, "#161d38", "#080b17", "#4c5f9c", "rgba(110,140,255,.42)", 0.44, () => {
      // The machine of the heavens.
      const [x, y] = [226, -470];
      for (const [rx, ry, a] of [[132, 46, -0.35], [100, 88, 0.5], [60, 104, 0.1]] as const) {
        for (const [w, c] of [[8, LINE], [4.5, "#d9ac52"]] as const) {
          g.strokeStyle = c;
          g.lineWidth = w;
          g.beginPath();
          g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
          g.stroke();
        }
      }
      glow(g, x, y, 110, "rgba(255,214,130,.8)");
      fill(g, disc(x, y, 28), "#ffe9ae", LINE, 2.6);
      for (const [dx, dy, q, c] of [[-124, 44, 13, "#d7465a"], [62, -74, 16, "#7fa2ff"], [88, 46, 11, "#8fd3a8"], [-30, -98, 9, "#efe4c8"]] as const) fill(g, disc(x + dx, y + dy, q), c, LINE, 2.4);
      fill(g, poly([214, -372, 238, -372, 256, -338, 196, -338]), "#8a6536", LINE, 3);
      stroke(g, [226, -442, 226, -370], "#d9ac52", 7);
      fill(g, rect(366, -396, 150, 10), "#7a5538", LINE, 2.4);
      for (const lx of [380, 496]) fill(g, rect(lx, -388, 8, 50), "#5a3d29", LINE, 2);
      for (const [fx, c, k] of [[396, "#62e0a4", 1], [440, "#ff6a88", 1.25], [488, "#8aa8ff", 0.95]] as const) {
        glow(g, fx, -424, 58, `${c}88`);
        const p = new Path2D(`M${fx - 7 * k} ${-396 - 62 * k} H${fx + 7 * k} V${-396 - 34 * k} L${fx + 22 * k} -398 H${fx - 22 * k} L${fx - 7 * k} ${-396 - 34 * k}Z`);
        fill(g, p, "#d8e2ff66", LINE, 2.6);
        within(g, p, () => fill(g, rect(fx - 30, -396 - 24 * k, 60, 30), c));
      }
    }),
  scriptorium: (g) =>
    cell(g, CELL.scriptorium, "#1c2a2e", "#0a1113", "#567a80", "rgba(150,220,230,.28)", 0.4, () => {
      for (const [x, k, c] of [[1408, 1, "#3f6fc2"], [1514, 0.84, "#a13a68"], [1604, 0.92, "#2f8a72"]] as const) {
        const y = -408;
        fill(g, poly([x - 26 * k, -338, x + 26 * k, -338, x + 6, -356, x + 4, y + 40 * k, x - 4, y + 40 * k, x - 6, -356]), "#8a6536", LINE, 2.6);
        for (const [w, cc] of [[8, LINE], [4.6, "#d9ac52"]] as const) {
          g.strokeStyle = cc;
          g.lineWidth = w;
          g.beginPath();
          g.arc(x, y - 14, 56 * k, -1.2, 1.9);
          g.stroke();
        }
        const o = disc(x, y - 14, 46 * k);
        fill(g, o, c, LINE, 3);
        within(g, o, () => {
          fill(g, poly([x - 40 * k, y - 40 * k, x - 8 * k, y - 52 * k, x + 8 * k, y - 24 * k, x - 14 * k, y - 8 * k, x - 34 * k, y - 14 * k]), "#eadfbe", LINE, 1.6);
          fill(g, poly([x + 6 * k, y - 4 * k, x + 34 * k, y - 16 * k, x + 38 * k, y + 14 * k, x + 14 * k, y + 28 * k]), "#eadfbe", LINE, 1.6);
          for (const q of [-0.5, 0, 0.5]) stroke(g, [x - 50 * k, y - 14 + q * 46 * k, x + 50 * k, y - 14 + q * 46 * k], "rgba(0,0,0,.28)", 1.6);
        });
      }
      // The machine that writes.
      fill(g, rect(1660, -384, 124, 11), "#7a5538", LINE, 2.4);
      for (const x of [1672, 1762]) fill(g, rect(x, -374, 9, 38), "#5a3d29", LINE, 2);
      fill(g, rect(1698, -470, 50, 52), "#efe4c8", LINE, 2.4);
      for (let i = 0; i < 4; i++) stroke(g, [1706, -458 + i * 10, 1736 - (i % 2) * 10, -458 + i * 10], "#8a7f6c", 2);
      fill(g, poly([1676, -384, 1770, -384, 1758, -426, 1688, -426]), "#8c1a2c", LINE, 3);
      for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) fill(g, disc(1692 + i * 12.5 + (k % 2) * 4, -416 + k * 11, 4), "#efe4c8", LINE, 1.2);
      books(g, 1352, -536, 180, 41, 34);
      books(g, 1572, -536, 200, 42, 34);
    }),
  crypt: (g) =>
    cell(g, CELL.crypt, "#2a151b", "#10070a", "#81485a", "rgba(230,60,80,.3)", 0.3, () => {
      // The great hall: the throne under its pennons, then the dens.
      for (const [x, c, d] of [[812, "#8c1a2c", 128], [868, "#4a3a86", 104], [1016, "#1f6a56", 104], [1072, "#a86a1f", 128]] as const) {
        const p = poly([x - 22, 50, x + 22, 50, x + 22, 50 + d, x, 50 + d - 20, x - 22, 50 + d]);
        fill(g, p, c, LINE, 2.8);
        stroke(g, [x - 17, 52, x - 17, 50 + d - 6], "#e2cd9f", 2.4);
        stroke(g, [x + 17, 52, x + 17, 50 + d - 6], "#e2cd9f", 2.4);
      }
      for (const [w, y] of [[300, 316], [230, 300]] as const) fill(g, rect(942 - w / 2, y, w, 18), "#6b666e", LINE, 2.6);
      fill(g, poly([900, 300, 884, 132, 908, 150, 942, 96, 976, 150, 1000, 132, 984, 300]), "#a87c34", LINE, 3.4);
      fill(g, poly([914, 292, 906, 168, 942, 128, 978, 168, 970, 292]), "#a01c31", LINE, 2.6);
      for (const y of [176, 206, 236]) for (const x of [926, 942, 958]) fill(g, disc(x, y, 3), "#fbe7b4");
      fill(g, rect(892, 236, 22, 66), "#c8953c", LINE, 2.6);
      fill(g, rect(970, 236, 22, 66), "#c8953c", LINE, 2.6);
      fill(g, rect(906, 252, 72, 20), "#c22a40", LINE, 2.6);
      for (const [x, c] of [[618, "#d9ac52"], [682, "#8fa8e8"], [746, "#d7465a"]] as const) {
        fill(g, rect(x - 20, 258, 40, 64), "#77727c", LINE, 2.6);
        fill(g, rect(x - 26, 250, 52, 11), "#a9a2ae", LINE, 2.4);
        glow(g, x, 222, 46, `${c}99`);
        fill(g, poly([x, 200, x + 17, 222, x, 248, x - 17, 222]), c, LINE, 2.6);
        stroke(g, [x - 8, 219, x, 206], "#fff", 2);
      }
      for (let i = 0; i < 4; i++) {
        const x = 1168 + i * 154;
        const a = arch(x, 322, 128, 218, 0.6);
        fill(g, arch(x - 9, 322, 146, 234, 0.6), "#5b4a52", LINE, 3);
        fill(g, a, "#0c0709", LINE, 3);
        within(g, a, () => {
          glow(g, x + 64, 210, 80, "rgba(215,38,61,.42)");
          for (const s of [-1, 1]) fill(g, poly([x + 64 + s * 15 - 10, 200, x + 64 + s * 15 + 10, 200 + s * 4, x + 64 + s * 15, 210]), i % 2 ? "#ffb14e" : "#ff4a5e");
          if (i % 2) fill(g, poly([x + 30, 180, x + 44, 140, x + 54, 176, x + 74, 176, x + 86, 140, x + 98, 180, x + 92, 196, x + 36, 196]), "#1e1417");
        });
        for (let b = 1; b < 5; b++) {
          stroke(g, [x + b * 25.600, 322, x + b * 25.600, 104], LINE, 9);
          stroke(g, [x + b * 25.600, 322, x + b * 25.600, 104], "#77737e", 5);
        }
        for (const y of [190, 262]) (stroke(g, [x, y, x + 128, y], LINE, 10), stroke(g, [x, y, x + 128, y], "#77737e", 6));
      }
    }),
  dungeon: (g) =>
    cell(g, CELL.dungeon, "#1b2420", "#090e0c", "#56705f", "rgba(120,230,160,.24)", 0.55, () => {
      for (const x of [40, 400]) {
        fill(g, arch(x, 322, 96, 170, 0.6), "#0a0f0d", LINE, 3);
        for (let b = 0; b < 5; b++) (stroke(g, [x + 8 + b * 20, 322, x + 8 + b * 20, 170], LINE, 8), stroke(g, [x + 8 + b * 20, 322, x + 8 + b * 20, 170], "#7f8b85", 4.4));
      }
      // The pot, and the web round it.
      glow(g, 270, 262, 130, "rgba(255,190,70,.5)");
      const p = new Path2D("M222 214 C196 250 206 322 244 322 H296 C334 322 344 250 318 214 Z");
      fill(g, p, "#c8953c", LINE, 3.4);
      hatch(g, p, [200, 210, 140, 116], { a: 1.1, gap: 7, w: 2, c: "#5a3b12" });
      fill(g, disc(270, 212, 52, 13), "#ffd77a", LINE, 3.2);
      fill(g, new Path2D("M300 214 C306 236 300 252 306 268 C312 252 318 236 314 212Z"), "#ffd77a", LINE, 2);
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (0.02 + i * 0.12);
        stroke(g, [540, 44, 540 - Math.cos(a - 0.1) * 230, 44 + Math.sin(a) * 200], "rgba(230,240,234,.5)", 1.6);
      }
      for (let k = 1; k < 6; k++) {
        const pts: number[] = [];
        for (let i = 0; i < 9; i++) {
          const a = Math.PI * (0.02 + i * 0.12);
          pts.push(540 - Math.cos(a - 0.1) * k * 40, 44 + Math.sin(a) * k * 35);
        }
        stroke(g, pts, "rgba(230,240,234,.5)", 1.4);
      }
      for (const [x, y] of [[146, 150], [180, 210]] as const) {
        fill(g, disc(x, y, 12, 9), "#0a0f0d", "#7ee0a0", 1.4);
        for (const s of [-1, 1]) for (const q of [-8, 0, 8]) stroke(g, [x, y, x + s * 15, y + q - 4, x + s * 22, y + q + 8], "#7ee0a0", 1.6);
      }
    }),
};

function garden(g: G) {
  const [x0, x1] = [1836, 2500];
  const glass = new Path2D(`M${x0} 0 V-190 C${x0 + 20} -330 ${x0 + 180} -400 ${(x0 + x1) / 2} -402 C${x1 - 180} -400 ${x1 - 20} -330 ${x1} -190 V0Z`);
  fill(g, glass, "#123026", LINE, 5);
  within(g, glass, () => {
    glow(g, 2168, -160, 330, "rgba(130,240,170,.42)");
    const r = rng(12);
    for (let i = 0; i < 9; i++) {
      const x = 1890 + i * 70;
      const h = 90 + r() * 150;
      stroke(g, [x, -34, x + 6, -h * 0.5, x - 4, -h], "#2f7a4c", 6);
      for (let k = 0; k < 6; k++) {
        const y = -40 - (k / 6) * h;
        const s = k % 2 ? 1 : -1;
        fill(g, new Path2D(`M${x} ${y} C${x + s * 14} ${y - 22} ${x + s * 38} ${y - 24} ${x + s * 46} ${y - 8} C${x + s * 32} ${y + 4} ${x + s * 14} ${y + 6} ${x} ${y}Z`), k % 3 ? "#3f9a5c" : "#74c97e", LINE, 1.8);
      }
      if (i % 2 === 0) for (const [dx, dy] of [[0, 0], [-12, 9], [12, 9], [0, -13]] as const) fill(g, disc(x - 4 + dx, -h - 4 + dy, 9), i % 4 ? "#f1c6d0" : "#e2364c", LINE, 1.8);
      fill(g, poly([x - 24, -38, x + 24, -38, x + 18, -8, x - 18, -8]), "#a2583a", LINE, 2.6);
    }
  });
  for (let i = 0; i <= 8; i++) {
    const x = x0 + (i / 8) * (x1 - x0);
    const e = 1 - ((x - 2168) / 332) ** 2;
    const y = -196 - Math.max(0, e) ** 0.55 * 206;
    stroke(g, [x, 0, x, y], LINE, 9);
    stroke(g, [x, 0, x, y], "#a9c4b4", 4.6);
  }
  for (const [w, c] of [[11, LINE], [6, "#a9c4b4"]] as const) {
    stroke(g, [x0, -190, x1, -190], c, w);
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke(glass);
  }
  fill(g, rect(x0 - 4, -10, x1 - x0 + 8, 12), "#5b6a62", LINE, 2.6);
}

export function plan(g: G) {
  // The night.
  const s = g.createLinearGradient(0, -1440, 0, 0);
  s.addColorStop(0, "#0c0d1e");
  s.addColorStop(0.6, "#2a1c3a");
  s.addColorStop(1, "#5c2a40");
  g.fillStyle = s;
  g.fillRect(-190, -1440, 2840, 1440);
  const r = rng(19);
  for (let i = 0; i < 260; i++) fill(g, disc(-190 + r() * 2840, -1440 + r() * 900, 1 + r() * 2.6), "rgba(240,236,255,.85)");
  glow(g, 2210, -1050, 470, "rgba(214,206,255,.46)");
  fill(g, disc(2210, -1050, 170), "#ece4d2", LINE, 3);
  hatch(g, disc(2210, -1050, 170), [2030, -1230, 360, 360], { a: 0, gap: 11, w: 4, c: "#b1a6ac", fade: 1.02 });
  for (const [x, y, q] of [[-50, -40, 40], [54, 30, 52], [-40, 70, 28], [70, -70, 24]] as const) hatch(g, disc(2210 + x, -1050 + y, q), [2210 + x - q, -1050 + y - q, q * 2, q * 2], { a: 0.4, gap: 8, w: 3.4, c: "#8d8290" });
  for (const [y, c, a] of [[-300, "#3a2140", 190], [-150, "#241630", 130]] as const) {
    const m = new Path2D(`M-190 0 V${y}`);
    for (let x = -190; x <= 2650; x += 110) m.lineTo(x, y - r() * a + (x % 220 ? 40 : 0));
    m.lineTo(2650, 0);
    m.closePath();
    fill(g, m, c);
  }
  // The rock it stands on.
  g.fillStyle = "#1a1518";
  g.fillRect(-190, 0, 2840, 410);
  for (let i = 0; i < 90; i++) {
    const x = -190 + r() * 2840;
    const y = 20 + r() * 380;
    const w = 30 + r() * 90;
    const p = poly([x, y, x + w * 0.4, y - 12 - r() * 14, x + w, y - 4, x + w * 0.9, y + 20 + r() * 16, x + w * 0.2, y + 24]);
    fill(g, p, r() < 0.5 ? "#241d21" : "#2d2529", "#0d0a0c", 2.4);
  }
  stroke(g, [-190, 2, 2650, 2], "#8a6f7c", 5, 5, r);
  // Trees and graves outside.
  for (const x of [-150, -96, 2566, 2622]) fill(g, poly([x - 20, 0, x, -160 - ((x + 200) % 60), x + 20, 0]), "#160f1e", LINE, 2.4);
  for (const x of [-46, 2536]) fill(g, new Path2D(`M${x - 13} 0 V-34 a13 13 0 0 1 26 0 V0Z`), "#5b5760", LINE, 2.6);

  // The walls, cut.
  const shell = (x: number, y: number, w: number, h: number) => {
    fill(g, rect(x, y, w, h), "#121116", LINE, 5);
    hatch(g, rect(x, y, w, h), [x, y, w, h], { a: 0.8, gap: 12, w: 2.6, c: "#38343d" });
    g.strokeStyle = "#c9bfb2";
    g.lineWidth = 3.4;
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  };
  // The roofs behind the terrace.
  for (const [x, w, h] of [[640, 90, 250], [1010, 120, 330], [1660, 100, 280]] as const) {
    fill(g, rect(x, -640 - h, w, h), "#3b3242", LINE, 3.4);
    hatch(g, rect(x + w / 2, -640 - h, w / 2, h), [x, -640 - h, w, h], { a: 1.2, gap: 8, w: 2.4, c: "#17121c" });
    fill(g, poly([x - 16, -640 - h, x + w + 16, -640 - h, x + w / 2, -780 - h]), "#7c1f38", LINE, 3.4);
    hatch(g, poly([x + w / 2, -640 - h, x + w + 16, -640 - h, x + w / 2, -780 - h]), [x, -790 - h, w + 20, 150], { a: 1.2, gap: 8, w: 2.6, c: "#35101c" });
    for (const y of [60, 130]) fill(g, new Path2D(`M${x + w / 2 - 9} ${-640 - h + y + 20} v-20 a9 11 0 0 1 18 0 v20Z`), "#ffcf7a", LINE, 2.4);
  }
  // The rose window tower's glass: the telescope and the first constellation.
  const pts = [1180, -1010, 1260, -1090, 1352, -1040, 1438, -1120, 1540, -1060, 1500, -950];
  stroke(g, pts, "rgba(226,205,159,.85)", 3);
  for (let i = 0; i < pts.length; i += 2) (glow(g, pts[i]!, pts[i + 1]!, 34, "rgba(255,240,200,.8)"), fill(g, disc(pts[i]!, pts[i + 1]!, 7), "#fff6dd"));
  g.save();
  g.translate(842, -724);
  g.rotate(-0.62);
  fill(g, rect(-30, -19, 128, 38), "#a87c34", LINE, 3.4);
  fill(g, rect(92, -25, 58, 50), "#d9ac52", LINE, 3.4);
  fill(g, rect(-62, -12, 36, 24), "#8a6536", LINE, 3);
  stroke(g, [-24, -14, 90, -14], "#fff0c0", 3);
  g.restore();
  for (const dx of [-46, 0, 46]) (stroke(g, [842, -720, 842 + dx, -646], LINE, 13), stroke(g, [842, -720, 842 + dx, -646], "#6b4a33", 7));
  // The bell.
  fill(g, new Path2D("M1512 -646 V-860 C1512 -900 1610 -900 1610 -860 V-646 H1586 V-850 C1586 -872 1536 -872 1536 -850 V-646Z"), "#5b5262", LINE, 3.4);
  fill(g, new Path2D("M1561 -858 C1580 -852 1580 -812 1592 -786 H1530 C1542 -812 1542 -852 1561 -858Z"), "#d9a441", LINE, 3);

  shell(-36, -640, 612, 1010);
  shell(540, -640, 1296, 1010);
  shell(64, -1126, 452, 500);
  fill(g, poly([40, -1126, 540, -1126, 290, -1420]), "#8c2340", LINE, 5);
  hatch(g, poly([290, -1420, 540, -1126, 290, -1126]), [290, -1420, 260, 300], { a: 1.1, gap: 11, w: 3.4, c: "#3c0f1e" });
  for (const y of [-1180, -1240, -1300, -1360]) stroke(g, [290 - (y + 1420) * 0.85, y, 290 + (y + 1420) * 0.85, y], "#4a1224", 4);
  stroke(g, [290, -1420, 48, -1130], "#ff9ab0", 3.4);
  // The battlements of the terrace.
  for (let x = 540; x < 1836; x += 58) fill(g, rect(x, -676, 34, 38), "#4a4350", LINE, 3);
  for (const id of Object.keys(CELL) as (keyof typeof CELL)[]) {
    INSIDE[id](g);
    const [x, y, w, h] = CELL[id];
    g.strokeStyle = LINE;
    g.lineWidth = 9;
    g.strokeRect(x, y, w, h);
    g.strokeStyle = "#e6dccb";
    g.lineWidth = 3.6;
    g.strokeRect(x - 3, y - 3, w + 6, h + 6);
  }
  garden(g);
  // The doors between them.
  for (const [x, y, w] of [[540, 0, 36], [1216, 0, 114], [1800, 0, 36], [540, -330, 36], [1216, -330, 114], [480, -640, 36], [540, 330, 36]] as const) {
    fill(g, rect(x - 3, y - 112, w + 6, 112), "#2a1c14", LINE, 3);
    glow(g, x + w / 2, y - 50, 70, "rgba(255,190,110,.3)");
  }
  fill(g, rect(-39, -126, 42, 126), "#6b4a33", LINE, 3);
}
