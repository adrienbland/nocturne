import type { RpgStat } from "@nocturne/shared";
import { disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, within, type G } from "../../realm/sanctuary/pen";

/**
 * Where the fight takes place: one den for each attribute. In all four the light is a great round thing
 * behind the beast, so that it stands out against it, and the left side stays dark for the words.
 */
export const DEN_BOX = [0, 0, 1600, 760] as const;
const GROUND = 640;
/** The centre of the light, behind the beast. */
const LX = 1090;
const LY = 330;
const LINE = "#08080a";

function glow(g: G, x: number, y: number, r: number, c: string, a = 1) {
  const l = g.createRadialGradient(x, y, 0, x, y, r);
  l.addColorStop(0, c);
  l.addColorStop(1, "transparent");
  g.save();
  g.globalAlpha = a;
  g.globalCompositeOperation = "lighter";
  g.fillStyle = l;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
/** The floor: slabs seen from the front, lit in the middle by what is behind. */
function floor(g: G, c: string, lit: string, dark: string, seed = 3) {
  const r = rng(seed);
  g.fillStyle = c;
  g.fillRect(0, GROUND, 1600, 120);
  for (let row = 0, y = GROUND; row < 4; row++) {
    const h = 18 + row * 11;
    stroke(g, [0, y, 1600, y], dark, 2.4, 1.2, r);
    stroke(g, [500 - row * 60, y + 2, 1600, y + 2], lit, 1.2, 1, r);
    for (let x = -60 + r() * 60; x < 1660; x += 90 + r() * 70 + row * 26) {
      const slant = (x - LX) * 0.13 * ((h + 4) / 40);
      stroke(g, [x, y, x + slant, y + h], dark, 2);
    }
    y += h;
  }
  hatch(g, rect(0, GROUND, 1600, 120), [0, GROUND, 1600, 120], { a: 0.04, gap: 6, w: 1, c: dark, alpha: 0.6 });
}
/** The dark of the left side, where the words are, and of the edges. */
function dusk(g: G, c: string) {
  const l = g.createLinearGradient(0, 0, 900, 0);
  l.addColorStop(0, c);
  l.addColorStop(0.5, `${c}cc`);
  l.addColorStop(1, `${c}00`);
  g.fillStyle = l;
  g.fillRect(0, 0, 1600, 760);
  const t = g.createLinearGradient(0, 0, 0, 760);
  t.addColorStop(0, `${c}b0`);
  t.addColorStop(0.3, `${c}00`);
  t.addColorStop(0.86, `${c}00`);
  t.addColorStop(1, c);
  g.fillStyle = t;
  g.fillRect(0, 0, 1600, 760);
}
function candle(g: G, x: number, y: number, h: number, w = 13) {
  glow(g, x, y - h - 14, 90, "rgba(255,170,80,.42)");
  fill(g, poly([x - w / 2, y, x - w / 2, y - h, x + w / 2, y - h - 3, x + w / 2, y]), "#e6d9bb", LINE, 1.6);
  shade(g, x, y - h, w / 2, h, "right", { gap: 1.6, w: 1.2, c: "#8b7a56" });
  fill(g, new Path2D(`M${x} ${y - h - 32} C${x + 10} ${y - h - 16} ${x + 7} ${y - h - 4} ${x} ${y - h - 3} C${x - 7} ${y - h - 4} ${x - 8} ${y - h - 14} ${x} ${y - h - 32}Z`), "#ffb14e");
  fill(g, new Path2D(`M${x} ${y - h - 20} C${x + 5} ${y - h - 11} ${x + 3} ${y - h - 5} ${x} ${y - h - 5} C${x - 3} ${y - h - 5} ${x - 4} ${y - h - 11} ${x} ${y - h - 20}Z`), "#fff2cf");
}
function chain(g: G, x: number, y0: number, y1: number, k = 1, c = "#8d8b90") {
  for (let y = y0, i = 0; y < y1; y += 15 * k, i++) {
    g.lineWidth = 6.4 * k;
    g.strokeStyle = LINE;
    const p = i % 2 ? rect(x - 1.2 * k, y, 2.4 * k, 18 * k) : disc(x, y + 9 * k, 5.6 * k, 10 * k);
    g.stroke(p);
    g.lineWidth = 3 * k;
    g.strokeStyle = c;
    g.stroke(p);
  }
}

/** Arcana: the reading room under the moon, whose shelves nobody has opened for a century. */
function library(g: G) {
  masonry(g, 0, 0, 1600, GROUND, { seed: 21, row: 42, fill: "#1c2030", line: "#0b0d15", lit: "#4a5472", w: 1.6 });
  // The round window, and the moon in it.
  const eye = disc(LX, LY, 262);
  fill(g, disc(LX, LY, 292), "#39405a", LINE, 4);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    stroke(g, [LX + Math.cos(a) * 263, LY + Math.sin(a) * 263, LX + Math.cos(a) * 291, LY + Math.sin(a) * 291], "#0e111c", 2.4);
  }
  g.strokeStyle = "#8894bd";
  g.lineWidth = 2;
  g.stroke(disc(LX, LY, 288));
  within(g, eye, () => {
    const s = g.createRadialGradient(LX, LY, 20, LX, LY, 270);
    s.addColorStop(0, "#aab8ea");
    s.addColorStop(0.55, "#5567a8");
    s.addColorStop(1, "#1f2a52");
    g.fillStyle = s;
    g.fillRect(LX - 270, LY - 270, 540, 540);
    fill(g, disc(LX, LY - 10, 142), "#eef1ff");
    hatch(g, disc(LX, LY - 10, 142), [LX - 150, LY - 160, 300, 300], { a: 0, gap: 7, w: 2.2, c: "#a4b0dc", fade: 1.02 });
    for (const [x, y, r] of [[-50, -40, 34], [40, 20, 42], [-30, 60, 24], [66, -60, 18]] as const) hatch(g, disc(LX + x, LY - 10 + y, r), [LX + x - r, LY + y - r - 10, r * 2, r * 2], { a: 0.5, gap: 4.5, w: 1.8, c: "#7f8cc0" });
  });
  // Its lead: eight petals.
  for (const [w, c] of [[13, LINE], [7, "#2a3047"], [2, "#7a86b0"]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(LX + Math.cos(a) * 168, LY + Math.sin(a) * 168);
      g.lineTo(LX + Math.cos(a) * 262, LY + Math.sin(a) * 262);
      g.stroke();
      g.stroke(disc(LX + Math.cos(a + 0.39) * 214, LY + Math.sin(a + 0.39) * 214, 36));
    }
    g.stroke(disc(LX, LY, 170));
  }
  glow(g, LX, LY, 520, "rgba(130,155,235,.5)");
  // The shelves, taller than anyone, on both sides.
  const r = rng(8);
  const SPINES = ["#6d1a2a", "#3f4a70", "#b9ab8c", "#2a2d3c", "#7a6238", "#8d2438", "#4c5a4c", "#d8cdb4", "#33395a"];
  const shelf = (x: number, w: number) => {
    fill(g, rect(x, 40, w, GROUND - 40), "#17131a", LINE, 3);
    for (let y = 56; y < GROUND - 20; y += 92) {
      let bx = x + 14;
      while (bx < x + w - 24) {
        if (r() < 0.12) {
          bx += 14 + r() * 30;
          continue;
        }
        const bw = 9 + r() * 15;
        const bh = 50 + r() * 26;
        const lean = r() < 0.12 ? 9 : 0;
        const c = SPINES[Math.floor(r() * SPINES.length)]!;
        fill(g, poly([bx, y + 80, bx + lean, y + 80 - bh, bx + bw + lean, y + 80 - bh, bx + bw, y + 80]), c, LINE, 1.6);
        stroke(g, [bx + 2 + lean * 0.9, y + 84 - bh, bx + 2, y + 78], "rgba(255,255,255,.28)", 1.2);
        for (const f of [0.2, 0.76]) stroke(g, [bx + lean * (1 - f) + 2, y + 80 - bh * (1 - f), bx + bw + lean * (1 - f) - 2, y + 80 - bh * (1 - f)], "rgba(0,0,0,.5)", 2);
        bx += bw + 1 + lean;
      }
      fill(g, rect(x, y + 80, w, 11), "#4b382c", LINE, 1.8);
      stroke(g, [x + 3, y + 82, x + w - 3, y + 82], "#a07e5e", 1.4);
    }
    for (const px of [x, x + w - 13]) {
      fill(g, rect(px, 30, 13, GROUND - 30), "#54402f", LINE, 1.8);
      stroke(g, [px + 3, 32, px + 3, GROUND], "#a5835f", 1.4);
    }
    fill(g, poly([x - 14, 42, x + w + 14, 42, x + w + 2, 14, x - 2, 14]), "#5c4633", LINE, 2.4);
  };
  shelf(20, 270);
  shelf(330, 270);
  shelf(1420, 220);
  // The ladder someone left.
  for (const [w, c] of [[11, LINE], [6, "#7d6248"]] as const) {
    stroke(g, [560, GROUND, 652, 70], c, w);
    stroke(g, [618, GROUND, 706, 70], c, w);
    for (let i = 1; i < 11; i++) stroke(g, [560 + i * 8.3, GROUND - i * 52, 618 + i * 8, GROUND - i * 52], c, w * 0.8);
  }
  floor(g, "#1d2130", "#7f8dbd", "#0a0c14");
  // Books in piles, and what lights them.
  const pile = (x: number, n: number, seed: number) => {
    const q = rng(seed);
    let y = GROUND + 44;
    for (let i = 0; i < n; i++) {
      const w = 86 + q() * 44;
      const h = 13 + q() * 9;
      const dx = (q() - 0.5) * 26;
      fill(g, rect(x + dx - w / 2, y - h, w, h), SPINES[Math.floor(q() * SPINES.length)]!, LINE, 2);
      fill(g, rect(x + dx - w / 2 + w - 14, y - h + 3, 14, h - 6), "#d9cfb6", LINE, 1);
      stroke(g, [x + dx - w / 2 + 3, y - h + 2, x + dx + w / 2 - 18, y - h + 2], "rgba(255,255,255,.35)", 1.4);
      y -= h;
    }
    return y;
  };
  candle(g, 700, pile(700, 7, 5), 38);
  candle(g, 1530, pile(1524, 5, 9), 52);
  pile(790, 3, 12);
  candle(g, 1448, GROUND + 60, 30);
  dusk(g, "#0a0b12");
}

/** The forge: the mouth of a furnace as high as a house, and what feeds it. */
function furnace(g: G) {
  const r = rng(4);
  masonry(g, 0, 0, 1600, GROUND, { seed: 6, row: 52, fill: "#241914", line: "#0c0705", lit: "#6e4630", w: 2 });
  // Pipes along the wall.
  for (const [y, w] of [[96, 34], [150, 18]] as const) {
    fill(g, rect(0, y, 1600, w), "#3b2f2c", LINE, 2.6);
    stroke(g, [0, y + 5, 1600, y + 5], "#9a7a66", 2);
    hatch(g, rect(0, y + w * 0.5, 1600, w * 0.5), [0, y, 1600, w], { a: 0, gap: 3, w: 1.4, c: "#120b09" });
    for (let x = 70; x < 1600; x += 210) fill(g, rect(x, y - 5, 20, w + 10), "#574038", LINE, 2);
  }
  // The mouth.
  fill(g, disc(LX, LY, 306), "#3a2f2f", LINE, 4);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    fill(g, disc(LX + Math.cos(a) * 286, LY + Math.sin(a) * 286, 9), "#8a6a58", LINE, 2);
    fill(g, disc(LX + Math.cos(a) * 286 - 2, LY + Math.sin(a) * 286 - 3, 3), "#e6bfa2");
  }
  g.strokeStyle = "#b58a6e";
  g.lineWidth = 2;
  g.stroke(disc(LX, LY, 302));
  const mouth = disc(LX, LY, 264);
  fill(g, mouth, "#1b0a05", LINE, 4);
  within(g, mouth, () => {
    const f = g.createRadialGradient(LX, LY + 150, 20, LX, LY + 40, 330);
    f.addColorStop(0, "#fff3c4");
    f.addColorStop(0.24, "#ffc252");
    f.addColorStop(0.52, "#f0701c");
    f.addColorStop(0.8, "#93280c");
    f.addColorStop(1, "#38100a");
    g.fillStyle = f;
    g.fillRect(LX - 270, LY - 270, 540, 540);
    // Flames cut one behind the other.
    for (const [n, h, c, a] of [[11, 330, "#d4501a", 0.55], [13, 240, "#ff9130", 0.6], [16, 150, "#ffd77a", 0.75]] as const) {
      g.globalAlpha = a;
      for (let i = 0; i < n; i++) {
        const x = LX - 270 + (i / (n - 1)) * 540;
        const t = h * (0.6 + r() * 0.5);
        const w = 640 / n;
        fill(g, new Path2D(`M${x - w * 0.6} ${LY + 280} C${x - w * 0.7} ${LY + 280 - t * 0.5} ${x + w * 0.35} ${LY + 280 - t * 0.55} ${x + (r() - 0.5) * 40} ${LY + 280 - t} C${x + w * 0.7} ${LY + 280 - t * 0.6} ${x + w * 0.2} ${LY + 280 - t * 0.35} ${x + w * 0.6} ${LY + 280}Z`), c);
      }
      g.globalAlpha = 1;
    }
  });
  // Its grate.
  for (const [w, c] of [[17, LINE], [10, "#33282a"], [2.4, "#a87c5c"]] as const) for (let i = -2; i <= 2; i++) stroke(g, [LX + i * 96 + (w < 3 ? -3 : 0), LY - Math.sqrt(264 ** 2 - (i * 96) ** 2), LX + i * 96 + (w < 3 ? -3 : 0), LY + Math.sqrt(264 ** 2 - (i * 96) ** 2)], c, w);
  glow(g, LX, LY + 60, 620, "rgba(255,120,40,.5)");
  // Wheels that turn nothing any more.
  const wheel = (x: number, y: number, R: number, n: number, c: string) => {
    const p = new Path2D();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const s = Math.PI / n;
      for (const [d, q] of [[-0.52, R], [-0.3, R * 1.13], [0.3, R * 1.13], [0.52, R]] as const) p[i || d > -0.5 ? "lineTo" : "moveTo"](x + Math.cos(a + s * d) * q, y + Math.sin(a + s * d) * q);
    }
    p.closePath();
    fill(g, p, c, LINE, 3);
    hatch(g, p, [x - R * 1.2, y - R * 1.2, R * 2.4, R * 2.4], { a: 0.8, gap: 6, w: 1.6, c: "#120a08" });
    fill(g, disc(x, y, R * 0.74), "#160f0d", LINE, 3);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      stroke(g, [x, y, x + Math.cos(a) * R * 0.8, y + Math.sin(a) * R * 0.8], LINE, 17);
      stroke(g, [x, y, x + Math.cos(a) * R * 0.8, y + Math.sin(a) * R * 0.8], c, 12);
    }
    fill(g, disc(x, y, R * 0.24), "#9a7350", LINE, 3);
    g.strokeStyle = "#e0ad7c";
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(x, y, R * 0.97, -0.9, 0.9);
    g.stroke();
  };
  wheel(110, 470, 118, 16, "#4a3730");
  wheel(306, 340, 84, 12, "#59412f");
  wheel(1500, 200, 104, 14, "#4a3730");
  for (const [x, y, k] of [[470, 300, 1.5], [600, 210, 1.2], [760, 150, 1], [1420, 330, 1.4]] as const) {
    chain(g, x, -10, y, k, "#a08574");
    g.strokeStyle = LINE;
    g.lineWidth = 13 * k;
    const hook = new Path2D(`M${x} ${y} v${12 * k} a${13 * k} ${13 * k} 0 1 1 ${-20 * k} ${8 * k}`);
    g.stroke(hook);
    g.strokeStyle = "#8d7466";
    g.lineWidth = 8 * k;
    g.stroke(hook);
  }
  floor(g, "#241813", "#ff9a55", "#0d0705", 9);
  // The channel the metal runs in, and the coal.
  const run = poly([0, 716, 640, 700, 1040, 676, 1160, 676, 760, 716, 0, 742]);
  fill(g, run, "#ff8a2a", LINE, 3);
  fill(g, poly([0, 723, 650, 708, 1060, 680, 1130, 680, 740, 712, 0, 735]), "#ffe09a");
  glow(g, 700, 700, 420, "rgba(255,120,40,.35)");
  for (let i = 0; i < 60; i++) {
    const x = 1340 + r() * 260;
    const y = GROUND + 50 - Math.sin(((x - 1340) / 260) * Math.PI) * 70 * r() - r() * 16;
    const s = 10 + r() * 14;
    fill(g, poly([x - s, y, x - s * 0.5, y - s * 0.8, x + s * 0.6, y - s * 0.7, x + s, y + s * 0.1, x + s * 0.3, y + s * 0.7, x - s * 0.7, y + s * 0.6]), r() < 0.2 ? "#d4501a" : "#231c1d", LINE, 1.8);
    stroke(g, [x - s * 0.5, y - s * 0.8, x + s * 0.6, y - s * 0.7], "#a08a80", 1.2);
  }
  dusk(g, "#0d0806");
}

/** Dominion: the great hall of someone who lost. The rose has fallen in, the evening comes through. */
function ruin(g: G) {
  const r = rng(14);
  const s = g.createLinearGradient(0, 0, 0, GROUND);
  s.addColorStop(0, "#2a0d18");
  s.addColorStop(0.5, "#7a1d30");
  s.addColorStop(0.85, "#d8674e");
  s.addColorStop(1, "#f0a56a");
  g.fillStyle = s;
  g.fillRect(0, 0, 1600, GROUND);
  // The sun going down behind what is left of the town.
  fill(g, disc(LX, LY + 70, 170), "#ffd9a0");
  hatch(g, disc(LX, LY + 70, 170), [LX - 180, LY - 110, 360, 360], { a: 0, gap: 9, w: 3.4, c: "#e8784e", fade: 0.98 });
  for (let i = 0; i < 9; i++) stroke(g, [420 + r() * 500, 120 + i * 44, 900 + r() * 700, 120 + i * 44], "rgba(255,190,130,.3)", 2 + r() * 3, 3, r);
  let x = 640;
  const town = new Path2D(`M640 ${GROUND}`);
  while (x < 1600) {
    const w = 30 + r() * 60;
    const h = 40 + r() * 110;
    town.lineTo(x, GROUND - h);
    if (r() < 0.4) (town.lineTo(x + w / 2, GROUND - h - 60), town.lineTo(x + w, GROUND - h));
    else (town.lineTo(x + w * 0.6, GROUND - h + r() * 16), town.lineTo(x + w, GROUND - h * 0.7));
    x += w;
  }
  town.lineTo(1600, GROUND);
  town.closePath();
  fill(g, town, "#4a1424");
  // The wall that still stands, open where the rose was.
  const wall = new Path2D();
  wall.rect(0, 0, 1600, GROUND);
  const breach = new Path2D(`M770 ${GROUND} L752 520 L786 470 L760 390 L796 300 L800 220 L856 130 L940 70 L1010 78 L1070 34 L1160 60 L1236 74 L1300 150 L1364 210 L1350 300 L1392 380 L1362 470 L1404 540 L1390 ${GROUND} Z`);
  wall.addPath(breach);
  g.save();
  g.clip(wall, "evenodd");
  masonry(g, 0, 0, 1600, GROUND, { seed: 31, row: 46, fill: "#2c2129", line: "#0f0a0e", lit: "#7c5560", w: 1.9 });
  const sh = g.createRadialGradient(LX, LY + 40, 250, LX, LY + 40, 700);
  sh.addColorStop(0, "rgba(255,150,100,.34)");
  sh.addColorStop(1, "rgba(12,6,10,.4)");
  g.fillStyle = sh;
  g.fillRect(0, 0, 1600, GROUND);
  g.restore();
  g.strokeStyle = LINE;
  g.lineWidth = 9;
  g.stroke(breach);
  g.strokeStyle = "#ffb98a";
  g.lineWidth = 2.6;
  g.stroke(breach);
  // Shards of the tracery.
  for (const p of [[752, 520, 850, 505, 800, 545], [796, 300, 890, 270, 868, 300, 810, 330], [1236, 74, 1210, 190, 1190, 150, 1170, 62], [1392, 380, 1300, 400, 1320, 420, 1370, 440], [940, 70, 985, 160, 1000, 120, 1010, 78]] as const) fill(g, poly([...p]), "#33262f", LINE, 3);
  // Columns, whole or broken.
  const column = (cx: number, top: number, w: number) => {
    const p = top > 0 ? poly([cx - w / 2, GROUND, cx - w / 2, top + 26, cx - w * 0.2, top, cx + w * 0.1, top + 34, cx + w / 2, top + 14, cx + w / 2, GROUND]) : rect(cx - w / 2, -5, w, GROUND + 5);
    fill(g, p, "#4a3a44", LINE, 3);
    within(g, p, () => {
      for (let i = 1; i < 6; i++) stroke(g, [cx - w / 2 + (i * w) / 6, 0, cx - w / 2 + (i * w) / 6, GROUND], "#1b1319", 3);
      shade(g, cx - w / 2, 0, w * 0.6, GROUND, "left", { gap: 3, w: 2.4, c: "#120c11" });
      stroke(g, [cx + w / 2 - 4, 0, cx + w / 2 - 4, GROUND], "#f3a27c", 3);
    });
    fill(g, rect(cx - w * 0.7, GROUND - 26, w * 1.4, 28), "#584652", LINE, 3);
    stroke(g, [cx - w * 0.7 + 4, GROUND - 23, cx + w * 0.7 - 4, GROUND - 23], "#c08a80", 2);
  };
  column(150, 0, 92);
  column(420, 0, 92);
  column(676, 300, 84);
  column(1500, 0, 92);
  // Banners torn long ago.
  const flag = (fx: number, w: number, h: number) => {
    fill(g, rect(fx - 12, 60, w + 24, 9), "#8a6a48", LINE, 2.4);
    const p = poly([fx, 68, fx + w, 68, fx + w, 68 + h * 0.86, fx + w * 0.86, 68 + h * 0.7, fx + w * 0.7, 68 + h, fx + w * 0.5, 68 + h * 0.74, fx + w * 0.36, 68 + h * 0.95, fx + w * 0.2, 68 + h * 0.66, fx, 68 + h * 0.84]);
    fill(g, p, "#7c1628", LINE, 3);
    within(g, p, () => {
      for (let i = 0; i < 4; i++) stroke(g, [fx + 14 + (i * w) / 4, 68, fx + 8 + (i * w) / 4, 68 + h], i % 2 ? "#d14a60" : "#3c0a14", 5);
      stroke(g, [fx + 5, 68, fx + 5, 68 + h], "#c8a562", 3);
      stroke(g, [fx + w - 5, 68, fx + w - 5, 68 + h], "#c8a562", 3);
    });
  };
  flag(232, 110, 330);
  flag(520, 96, 250);
  floor(g, "#2b1f26", "#ffa97c", "#0f090d", 5);
  // Blocks, and the blades of those who came before.
  for (const [bx, by, w, h] of [[640, GROUND + 26, 96, 56], [716, GROUND + 40, 60, 40], [1400, GROUND + 22, 110, 62], [1506, GROUND + 48, 74, 44]] as const) {
    const p = poly([bx, by, bx + 8, by - h, bx + w * 0.7, by - h - 8, bx + w, by - h * 0.5, bx + w - 4, by]);
    fill(g, p, "#4f3e49", LINE, 3);
    hatch(g, p, [bx, by - h - 10, w, h + 10], { a: 1, gap: 6, w: 1.8, c: "#1a1218" });
    stroke(g, [bx + 8, by - h, bx + w * 0.7, by - h - 8], "#f0a884", 2.4);
  }
  for (const [sx, a, k] of [[800, -0.18, 1], [1372, 0.22, 1.15], [858, 0.12, 0.8]] as const) {
    g.save();
    g.translate(sx, GROUND + 34);
    g.rotate(a);
    g.scale(k, k);
    fill(g, poly([-6, 0, -6, -104, 6, -104, 6, 0]), "#a59aa6", LINE, 2.4);
    stroke(g, [2, -2, 2, -104], "#fff", 1.6);
    fill(g, rect(-26, -112, 52, 9), "#a5813f", LINE, 2.4);
    fill(g, rect(-4, -144, 8, 32), "#4b2a22", LINE, 2);
    fill(g, disc(0, -148, 7), "#d9b566", LINE, 2.4);
    g.restore();
  }
  dusk(g, "#10070b");
}

/** Vitality: the graves under the largest moon there ever was. */
function graves(g: G) {
  const r = rng(27);
  const s = g.createLinearGradient(0, 0, 0, GROUND);
  s.addColorStop(0, "#071312");
  s.addColorStop(0.6, "#143330");
  s.addColorStop(1, "#3f6b5c");
  g.fillStyle = s;
  g.fillRect(0, 0, 1600, GROUND);
  for (let i = 0; i < 120; i++) fill(g, disc(r() * 1600, r() * 330, 0.8 + r() * 1.6), "rgba(226,245,232,.8)");
  glow(g, LX, LY - 20, 560, "rgba(170,225,190,.46)");
  const moon = disc(LX, LY - 20, 268);
  fill(g, moon, "#e4eed6", "#0b1a18", 3);
  hatch(g, moon, [LX - 270, LY - 290, 540, 540], { a: 0, gap: 8, w: 2.6, c: "#a9bf9f", fade: 1.012 });
  for (const [x, y, q] of [[-96, -70, 58], [66, -110, 34], [90, 30, 74], [-50, 90, 44], [-160, 40, 26], [20, -10, 22]] as const) {
    hatch(g, disc(LX + x, LY - 20 + y, q, q * 0.86), [LX + x - q, LY + y - q - 20, q * 2, q * 2], { a: 0.35, gap: 6, w: 2.4, c: "#7f9d80" });
  }
  // Hills, and pines on them.
  for (const [y, c, n, h] of [[540, "#214640", 34, 60], [590, "#12302c", 26, 96]] as const) {
    const hill = new Path2D(`M0 ${y + 20} C300 ${y - 50} 560 ${y + 34} 820 ${y} S1300 ${y - 46} 1600 ${y + 16} V${GROUND + 4} H0Z`);
    fill(g, hill, c);
    for (let i = 0; i < n; i++) {
      const x = (i / n) * 1640 + r() * 30;
      const t = h * (0.6 + r() * 0.7);
      const b = y + 26;
      const p = new Path2D(`M${x} ${b - t}`);
      for (let k = 1; k <= 5; k++) (p.lineTo(x + t * 0.055 * k, b - t + (t * k) / 5), p.lineTo(x + t * 0.03 * k, b - t + (t * k) / 5));
      p.lineTo(x, b + 6);
      for (let k = 5; k >= 1; k--) (p.lineTo(x - t * 0.03 * k, b - t + (t * k) / 5), p.lineTo(x - t * 0.055 * k, b - t + (t * k) / 5));
      p.closePath();
      fill(g, p, c);
    }
  }
  for (const y of [520, 566, 604]) {
    const m = g.createLinearGradient(0, y - 20, 0, y + 26);
    m.addColorStop(0, "transparent");
    m.addColorStop(0.5, "rgba(196,226,206,.24)");
    m.addColorStop(1, "transparent");
    g.fillStyle = m;
    g.fillRect(0, y - 20, 1600, 46);
  }
  // Trees that died standing.
  const limb = (x: number, y: number, a: number, l: number, w: number) => {
    if (w < 1.6) return;
    const x1 = x + Math.cos(a) * l;
    const y1 = y + Math.sin(a) * l;
    const p = poly([x - Math.sin(a) * w, y + Math.cos(a) * w, x + Math.sin(a) * w, y - Math.cos(a) * w, x1 + Math.sin(a) * w * 0.66, y1 - Math.cos(a) * w * 0.66, x1 - Math.sin(a) * w * 0.66, y1 + Math.cos(a) * w * 0.66]);
    fill(g, p, "#1b2322");
    stroke(g, [x + Math.sin(a) * w * 0.7, y - Math.cos(a) * w * 0.7, x1 + Math.sin(a) * w * 0.5, y1 - Math.cos(a) * w * 0.5], "rgba(190,222,200,.5)", Math.min(2.4, w * 0.2));
    limb(x1, y1, a - 0.18 - r() * 0.5, l * (0.68 + r() * 0.16), w * 0.66);
    if (w > 2.6) limb(x1, y1, a + 0.24 + r() * 0.55, l * (0.6 + r() * 0.2), w * 0.56);
  };
  limb(150, GROUND + 20, -1.5, 130, 26);
  limb(560, GROUND + 14, -1.72, 96, 17);
  limb(1500, GROUND + 20, -1.66, 124, 24);
  // The ground, grass cut in it.
  const soil = new Path2D(`M0 ${GROUND - 6} C260 ${GROUND - 28} 500 ${GROUND + 12} 800 ${GROUND - 4} S1340 ${GROUND - 14} 1600 ${GROUND - 2} V760 H0Z`);
  fill(g, soil, "#152522", LINE, 3);
  hatch(g, soil, [0, GROUND - 30, 1600, 160], { a: 0.06, gap: 8, w: 2, c: "#070f0e" });
  for (let i = 0; i < 420; i++) {
    const x = r() * 1600;
    const y = GROUND + r() * 100;
    stroke(g, [x, y, x + (r() - 0.5) * 9, y - 7 - r() * 13], r() < 0.3 ? "#8fb49a" : "#37554d", 1.5);
  }
  // Stones, leaning.
  const tomb = (x: number, y: number, w: number, h: number, a: number, cross = false) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const p = cross ? new Path2D(`M${-w * 0.16} 0 V${-h * 0.56} H${-w / 2} V${-h * 0.78} H${-w * 0.16} V${-h} H${w * 0.16} V${-h * 0.78} H${w / 2} V${-h * 0.56} H${w * 0.16} V0Z`) : new Path2D(`M${-w / 2} 0 V${-h * 0.62} C${-w / 2} ${-h} ${w / 2} ${-h} ${w / 2} ${-h * 0.62} V0Z`);
    fill(g, p, "#586b66", LINE, 3);
    within(g, p, () => {
      shade(g, -w / 2, -h, w, h, "left", { gap: 3, w: 2.4, c: "#182321", fade: 1.16 });
      g.strokeStyle = "#dcecdd";
      g.lineWidth = 4;
      g.translate(-1, 1);
      g.stroke(p);
      g.translate(1, -1);
      if (!cross) for (const k of [0.62, 0.5, 0.38]) stroke(g, [-w * 0.26, -h * k, w * 0.26, -h * k], "#22302d", 3);
    });
    g.strokeStyle = LINE;
    g.lineWidth = 3;
    g.stroke(p);
    g.restore();
  };
  tomb(330, GROUND + 30, 84, 118, -0.06);
  tomb(690, GROUND + 26, 66, 92, 0.1);
  tomb(770, GROUND + 52, 62, 104, -0.09, true);
  tomb(1404, GROUND + 34, 70, 116, 0.08, true);
  tomb(1560, GROUND + 60, 90, 112, -0.05);
  // The railing.
  for (const [w, c] of [[8, LINE], [4.4, "#33403d"]] as const) {
    stroke(g, [0, GROUND - 2, 260, GROUND - 2], c, w);
    stroke(g, [0, GROUND - 60, 260, GROUND - 60], c, w);
    for (let x = 8; x < 260; x += 24) stroke(g, [x, GROUND + 10, x, GROUND - 88], c, w);
  }
  dusk(g, "#060e0d");
}

export const DENS: Record<RpgStat, (g: G) => void> = { arcana: library, forge: furnace, dominion: ruin, vitality: graves };
