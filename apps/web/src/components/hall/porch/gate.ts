import { heavens } from "../../realm/constellation/heavens";
import { arch, disc, fill, hatch, hole, masonry, poly, rect, rng, shade, stroke, within, type G } from "../../realm/sanctuary/pen";
import { GOLD, IRON, solid, type Metal } from "../hero";

/** The gate a friend comes to: what is behind it, its portcullis, then the wall with a hole in it. */
export const GATE_BOX = [0, 0, 1600, 900] as const;
/** The passage: left, foot, width, height. The portcullis is drawn on its own, to be lifted. */
export const PASS = [1010, 760, 280, 400] as const;
export const GRATE_BOX = [PASS[0], PASS[1] - PASS[3], PASS[2], PASS[3]] as const;
const LINE = "#08080a";
const CLOTH: Metal = { c: "#a51b32", lit: "#f06a7f", dark: "#4a0b16" };

function glow(g: G, x: number, y: number, r: number, c: string, sy = 1) {
  g.save();
  g.translate(x, y);
  g.scale(1, sy);
  const l = g.createRadialGradient(0, 0, 0, 0, 0, r);
  l.addColorStop(0, c);
  l.addColorStop(1, "transparent");
  g.globalCompositeOperation = "lighter";
  g.fillStyle = l;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}

/** Someone in the court, seen against the light. */
function guest(g: G, x: number, y: number, k: number, i: number) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  const c = ["#3a1530", "#1d2350", "#173c34", "#4a2a12"][i % 4]!;
  fill(g, new Path2D("M-24 0C-24 -40 -20 -62 -12 -74H12C20 -62 24 -40 24 0Z"), c, LINE, 3);
  fill(g, disc(0, -90, 15, 18), c, LINE, 3);
  if (i % 3 === 0) fill(g, poly([-20, -98, 0, -140, 20, -98]), c, LINE, 3);
  if (i % 3 === 1) for (const s of [-1, 1]) fill(g, poly([s * 8, -102, s * 24, -122, s * 16, -94]), "#e6d9bb", LINE, 2);
  stroke(g, [20, -50, 40, -78], c, 9);
  if (i % 2) stroke(g, [40, -30, 40, -136], "#cfc4a8", 4);
  g.restore();
}

export function drawBehind(g: G, open: boolean, players: number) {
  heavens(g, 1600, 760);
  // The moon, low over the hills on the left.
  glow(g, 660, 124, 320, "rgba(235,235,255,.42)");
  fill(g, disc(660, 124, 80), "#f2ede4");
  within(g, disc(660, 124, 80), () => {
    hatch(g, disc(628, 128, 80), [560, 30, 200, 190], { a: 0, gap: 6, w: 2.2, c: "#6b6690", alpha: 0.6 });
    for (const [x, y, r] of [[686, 98, 14], [648, 154, 19], [702, 146, 9]] as const) fill(g, disc(x, y, r), "rgba(120,112,150,.32)");
  });
  const r = rng(9);
  for (const [base, up, c] of [[620, 130, "#33285a"], [690, 100, "#211a40"], [748, 60, "#130f26"]] as const) {
    const pts = [-10, 900];
    for (let x = -10; x <= 1660; x += 60 + r() * 60) pts.push(x, base - r() * up);
    fill(g, poly([...pts, 1660, 900]), c);
  }
  // The court.
  const [x, y, w, h] = PASS;
  const l = g.createLinearGradient(0, y - h, 0, y);
  if (open) (l.addColorStop(0, "#7a2c1c"), l.addColorStop(0.55, "#f0953c"), l.addColorStop(1, "#ffd58a"));
  else (l.addColorStop(0, "#05050c"), l.addColorStop(1, "#14132a"));
  g.fillStyle = l;
  g.fillRect(x - 6, y - h - 6, w + 12, h + 12);
  if (!open) return;
  glow(g, x + w / 2, y - 130, 230, "rgba(255,240,190,.75)");
  // Another arch at the end of the court, with banners.
  fill(g, arch(x + 84, y - 60, 112, 190, 0.8), "#fff0c4", "#b06a28", 5);
  for (const bx of [x + 34, x + w - 62]) fill(g, poly([bx, y - 330, bx + 30, y - 330, bx + 30, y - 210, bx + 15, y - 228, bx, y - 210]), "#b81f36", "#6b1022", 3);
  fill(g, poly([x, y, x + 60, y - 64, x + w - 60, y - 64, x + w, y]), "#d98d45");
  const n = Math.min(8, players);
  for (let i = 0; i < n; i++) guest(g, x + w / 2 + (i - (n - 1) / 2) * Math.min(62, 230 / n) + (i % 2) * 6, y - 14 - (i % 2) * 26, 0.86 - (i % 2) * 0.12, i);
}

export function drawGrate(g: G) {
  const [x, y, w, h] = PASS;
  for (let i = 0; i < 6; i++) {
    const bx = x + 18 + i * 46;
    solid(g, poly([bx, y - h, bx + 15, y - h, bx + 15, y - 30, bx + 7.5, y - 4, bx, y - 30]), IRON, { box: [x, y - h, w, h], cut: 4 });
  }
  for (let by = y - h + 26; by < y - 40; by += 66) {
    solid(g, rect(x, by, w, 14), IRON, { box: [x, y - h, w, h], cut: 4 });
    for (let i = 0; i < 6; i++) fill(g, disc(x + 25.5 + i * 46, by + 7, 5), "#c9ccd8", LINE, 2);
  }
}

function torch(g: G, x: number, y: number, lit: boolean) {
  if (lit) glow(g, x, y - 50, 230, "rgba(255,150,60,.55)");
  solid(g, poly([x - 9, y - 26, x + 9, y - 26, x + 5, y + 44, x - 5, y + 44]), { c: "#6b4730", lit: "#b98256", dark: "#2c1a10" }, { box: [x - 40, y - 60, 80, 120], cut: 4 });
  solid(g, poly([x - 17, y - 34, x + 17, y - 34, x + 11, y - 14, x - 11, y - 14]), IRON, { box: [x - 40, y - 60, 80, 120], cut: 4 });
  if (!lit) return;
  fill(g, new Path2D(`M${x} ${y - 108}C${x + 26} ${y - 74} ${x + 22} ${y - 40} ${x} ${y - 34}C${x - 22} ${y - 40} ${x - 25} ${y - 66} ${x - 9} ${y - 82}C${x - 8} ${y - 72} ${x - 3} ${y - 74} ${x} ${y - 108}Z`), "#ff9b3a", "#8a2f10", 2.4);
  fill(g, new Path2D(`M${x + 1} ${y - 76}C${x + 14} ${y - 58} ${x + 11} ${y - 40} ${x} ${y - 37}C${x - 11} ${y - 40} ${x - 12} ${y - 54} ${x + 1} ${y - 76}Z`), "#fff0b8");
}

/** The porter: asleep on a stool while the gate is shut, lantern up when it is not. */
function porter(g: G, up: boolean) {
  g.save();
  g.translate(872, 800);
  if (up) {
    glow(g, 88, -170, 170, "rgba(255,206,120,.6)");
    stroke(g, [24, -124, 84, -186], "#7c1628", 20);
    solid(g, new Path2D("M-52 0C-50 -70 -36 -130 -20 -150H24C40 -128 50 -66 52 0Z"), CLOTH, { box: [-80, -220, 180, 230] });
    solid(g, new Path2D("M0 -222C32 -222 36 -178 28 -150C16 -138 -14 -138 -26 -150C-36 -178 -30 -222 0 -222Z"), CLOTH, { box: [-80, -240, 180, 230] });
    fill(g, disc(6, -176, 16, 21), "#0c070a", LINE, 2);
    for (const x of [0, 13]) fill(g, disc(x, -178, 2.8), "#ffe9b0");
    stroke(g, [86, -192, 88, -176], LINE, 3);
    solid(g, poly([72, -176, 104, -176, 108, -132, 68, -132]), GOLD, { box: [60, -190, 60, 70], cut: 3 });
    fill(g, rect(76, -170, 24, 32), "#fff0b8", LINE, 2);
  } else {
    for (const x of [-30, 34]) stroke(g, [x, 0, x * 0.8, -46], "#5a3826", 9);
    fill(g, rect(-44, -54, 92, 13), "#7a5136", LINE, 3);
    solid(g, new Path2D("M-54 -6C-58 -60 -46 -112 -22 -128C16 -138 52 -108 54 -60C62 -40 74 -18 76 -4C40 6 -20 4 -54 -6Z"), CLOTH, { box: [-80, -220, 180, 230] });
    solid(g, new Path2D("M20 -166C50 -164 54 -120 42 -102C26 -92 0 -98 -8 -112C-14 -138 -2 -168 20 -166Z"), CLOTH, { box: [-80, -220, 180, 230] });
    fill(g, disc(30, -126, 14, 18), "#0c070a", LINE, 2);
    g.fillStyle = "#cdd4f6";
    g.font = "700 34px Archivo, sans-serif";
    g.fillText("z", 62, -166);
    g.font = "700 24px Archivo, sans-serif";
    g.fillText("z", 86, -196);
  }
  g.restore();
}

export function drawWall(g: G, state: "shut" | "waking" | "open") {
  const lit = state !== "shut";
  const [x, y, w, h] = PASS;
  const stone = { fill: "#4b4766", line: "#1b182c", lit: "#7d779e" };
  // The curtain wall, then the two towers and the gatehouse between them.
  const merlons = (x0: number, x1: number, top: number, s: number) => {
    for (let a = x0; a < x1 - s * 0.5; a += s * 1.7) (fill(g, rect(a, top - s * 1.05, s, s * 1.1), stone.fill, LINE, 4), stroke(g, [a + 3, top - s * 1.02, a + s - 3, top - s * 1.02], stone.lit, 3));
  };
  for (const [a, b, top] of [[1330, 1640, 470]] as const) {
    merlons(a, b, top, 40);
    masonry(g, a, top, b - a, 330, { row: 38, seed: 3, w: 2.2, ...stone });
  }
  merlons(980, 1330, 272, 40);
  masonry(g, 980, 272, 340, 528, { row: 40, seed: 8, w: 2.4, ...stone });
  for (const [cx, seed] of [[946, 21], [1354, 22]] as const) {
    const tw = 158;
    fill(g, poly([cx - tw / 2 - 26, 196, cx, 28, cx + tw / 2 + 26, 196]), "#8f1d34", LINE, 5);
    within(g, poly([cx - tw / 2 - 26, 196, cx, 28, cx + tw / 2 + 26, 196]), () => {
      for (let ty = 70; ty < 200; ty += 26) stroke(g, [cx - 120, ty, cx + 120, ty], "#4a0b16", 3);
      hatch(g, rect(cx, 20, 130, 180), [cx, 20, 130, 180], { gap: 6, w: 2, c: "#3a0711", alpha: 0.75 });
      stroke(g, [cx - 4, 34, cx - tw / 2 - 18, 194], "#f06a7f", 4);
    });
    stroke(g, [cx, 30, cx, -4], LINE, 6);
    masonry(g, cx - tw / 2, 196, tw, 604, { row: 36, seed, w: 2.4, ...stone });
    shade(g, cx + tw / 2 - 52, 196, 52, 604, "right", { gap: 5, w: 2.4, c: "#100e1e" });
    g.lineWidth = 5;
    g.strokeStyle = LINE;
    g.strokeRect(cx - tw / 2, 196, tw, 606);
    solid(g, rect(cx - tw / 2 - 10, 190, tw + 20, 20), { c: "#645f80", lit: "#a9a3c6", dark: "#2a2740" }, { box: [cx - 100, 180, 200, 40] });
    for (const wy of [330, 520]) {
      fill(g, arch(cx - 24, wy, 48, 86, 0.8), "#2b2840", LINE, 4);
      const pane = arch(cx - 15, wy - 6, 30, 70, 0.8);
      if (lit) glow(g, cx, wy - 40, 90, "rgba(255,180,80,.5)");
      fill(g, pane, lit ? "#ffcf70" : "#0b0a18", LINE, 3);
      stroke(g, [cx, wy - 6, cx, wy - 74], LINE, 3);
    }
  }
  // The arch of the gate and its keystone, a moon.
  fill(g, arch(x - 30, y + 4, w + 60, h + 40, 0.82), "#6b6688", LINE, 5);
  within(g, arch(x - 30, y + 4, w + 60, h + 40, 0.82), () => {
    for (let i = 0; i < 9; i++) for (const s of [0, 1]) stroke(g, s ? [x + w - 4, y - i * 44, x + w + 34, y - i * 44] : [x - 34, y - i * 44, x + 4, y - i * 44], "#24213a", 3);
    stroke(g, [x - 24, y, x - 24, y - 200], "#b1abd0", 3);
  });
  const pass = arch(x, y + 2, w, h, 0.82);
  hole(g, pass);
  if (state === "open") glow(g, x + w / 2, y - 60, 380, "rgba(255,170,80,.34)");
  g.lineWidth = 6;
  g.strokeStyle = LINE;
  g.stroke(pass);
  solid(g, disc(x + w / 2, y - h - 14, 34), GOLD, { box: [x, y - h - 70, w, 100], cut: 5 });
  fill(g, new Path2D(`M${x + w / 2 + 6} ${y - h - 36}A22 22 0 1 0 ${x + w / 2 + 16} ${y - h + 4}A17 17 0 1 1 ${x + w / 2 + 6} ${y - h - 36}Z`), "#2a1c08");
  // Banners on the towers, torches on both sides.
  torch(g, 946, 640, lit);
  torch(g, 1354, 640, lit);
  // The road.
  const road = poly([0, 800, 860, 772, 1000, 762, 1300, 762, 1440, 782, 1600, 790, 1600, 900, 0, 900]);
  fill(g, road, "#1c1932", LINE, 4);
  const way = poly([x - 4, 760, x + w + 4, 760, x + w - 20, 900, x - 420, 900]);
  fill(g, way, "#3b3654", LINE, 4);
  within(g, way, () => {
    const r = rng(5);
    for (let row = 0, yy = 764; row < 6; row++) {
      const s = 14 + row * 6;
      for (let a = 560 + r() * 30; a < 1330; a += s * 2.6) fill(g, disc(a, yy + s * 0.6, s * 1.2, s * 0.55), row % 2 ? "#4b4668" : "#443f60", "#1b182c", 2.4);
      yy += s * 1.25;
    }
    if (lit) glow(g, x + w / 2, 760, 420, state === "open" ? "rgba(255,180,90,.6)" : "rgba(255,170,80,.2)", 0.5);
  });
  for (let i = 0; i < 90; i++) {
    const r = rng(i + 60);
    const gx = r() * 760;
    const gy = 812 + r() * 80;
    stroke(g, [gx, gy, gx + (r() - 0.5) * 10, gy - 8 - r() * 14], r() < 0.5 ? "#3b3a66" : "#2a2750", 2.4);
  }
  porter(g, lit);
  // The dark of the left side, for the words.
  const d = g.createLinearGradient(0, 0, 820, 0);
  d.addColorStop(0, "rgba(7,7,22,.82)");
  d.addColorStop(0.5, "rgba(7,7,22,.4)");
  d.addColorStop(1, "rgba(7,7,22,0)");
  g.fillStyle = d;
  g.fillRect(0, 0, 820, 900);
}
