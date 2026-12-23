import { EMBERS, WARM, type RoomArt } from "../art";
import { halo } from "../light";
import { arcade, backWall, banner, candelabra, candelabraTips, chair, chandelier, chandelierTips, cobweb, column, gothicWindow, hourglass, newel, plank, post, rose, sconce, skirting, stair, table, vault } from "../parts";
import { clamp, disc, fill, hatch, lerp, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../pen";
import { pumpkin } from "../shell";
import { WAYS } from "../world";
import { fire, fireBack } from "./fire";
import { armour, bulbs, flames, garland, lampOf, shaft, shaftLight, sheet, sparks } from "./kit";

const GRAND = WAYS.find((w) => w.id === "grand")!;
const CROWN = chandelierTips(808, -186, 104);
const TABLE = candelabraTips(944, -44, 20, 3);
const SCONCES = [
  [758, -122],
  [1200, -150],
] as const;
/** The rail of the great stair carries the garland. */
const RAIL = [826, -44, 916, -126, 1006, -209, 1096, -291, 1174, -362];
const TREE = { x: 786, h: 166 };
const TOP = [584, -212, 653, -214, 731, -212, 808, -214, 886, -212];

/** A fir from the forest, dressed: candles, apples, bones, and a star of iron. */
function fir(g: G, x: number, y: number, h: number) {
  const r = rng(12);
  fill(g, poly([x - 17, y, x - 13, y - 20, x + 13, y - 20, x + 17, y]), T.wood, T.joint, 1.2);
  for (const k of [-15, -7]) stroke(g, [x - 15.500, y + k, x + 15.500, y + k], T.ironLit, 2);
  stroke(g, [x, y - 18, x, y - h + 20], T.woodDark, 7);
  const rows = 11;
  for (let i = 0; i < rows; i++) {
    const f = i / rows;
    const by = lerp(y - 30, y - h + 16, f);
    const w = lerp(64, 9, Math.pow(f, 0.86));
    const drop = lerp(22, 12, f);
    const p = new Path2D();
    p.moveTo(x, by - drop * 1.25);
    p.bezierCurveTo(x - w * 0.3, by - drop * 0.6, x - w * 0.7, by - drop * 0.1, x - w, by + 6);
    const n = Math.max(3, Math.round(w / 9));
    for (let k = 0; k <= n * 2; k++) {
      const px = x - w + (w * k) / n;
      const bow = Math.sin((k / (n * 2)) * Math.PI) * 7;
      p.lineTo(px + (r() - 0.5) * 2, by + 5 + bow + (k % 2 ? -7 : 0));
    }
    p.bezierCurveTo(x + w * 0.7, by - drop * 0.1, x + w * 0.3, by - drop * 0.6, x, by - drop * 1.25);
    p.closePath();
    fill(g, p, i % 2 ? "#2c4435" : "#263b2f", "#101a14", 1.1);
    within(g, p, () => {
      // The needles: short strokes that leave the trunk.
      for (const [c, a, lw] of [["#5f8469", 0.85, 0.8], ["#101a14", 1, 0.9]] as const) {
        g.globalAlpha = a;
        g.strokeStyle = c;
        g.lineWidth = lw;
        g.beginPath();
        for (let k = 0; k < w * 1.1; k++) {
          const nx = (r() * 2 - 1) * w;
          const ny = by - drop + r() * (drop + 14);
          const s = nx < 0 ? -1 : 1;
          g.moveTo(nx + x, ny);
          g.lineTo(nx + x + s * (4 + r() * 4), ny + 5 + r() * 3);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    });
  }
  // Beads of bone and apples.
  for (const f of [0.16, 0.36, 0.56, 0.75]) {
    const by = lerp(y - 30, y - h + 16, f);
    const w = lerp(60, 11, f);
    g.fillStyle = T.bone;
    for (let k = 0; k <= 22; k++) {
      const q = k / 22;
      g.fill(disc(x - w + 2 * w * q, by - 3 + Math.sin(q * Math.PI) * 14 - f * 3, 1.5));
    }
  }
  for (const [dx, f, c] of BALLS) {
    const by = lerp(y - 26, y - h + 16, f);
    fill(g, disc(x + dx, by + 6, 4.6), c, "#1a0a0d", 0.9);
    g.fillStyle = "rgba(255,240,220,.85)";
    g.fill(disc(x + dx - 1.5, by + 4.4, 1.2));
    stroke(g, [x + dx, by + 1.6, x + dx, by - 1.6], T.brassLit, 0.9);
  }
  // The star: eight points, like the moon's halo.
  const s = new Path2D();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const l = i % 2 ? 4 : i % 4 ? 9 : 15;
    s.lineTo(x + Math.cos(a) * l, y - h - 2 + Math.sin(a) * l);
  }
  s.closePath();
  fill(g, s, T.brassLit, T.joint, 1);
  // What has been laid under it.
  for (const [dx, w, hh, c, rib] of [[-62, 26, 18, T.cloth, T.brassLit], [-33, 18, 26, "#38465c", T.bone], [30, 30, 15, "#5a5049", T.clothLit], [40, 16, 11, T.clothDark, T.bone]] as const) {
    const yy = c === T.clothDark ? y - 15 : y;
    fill(g, rect(x + dx, yy - hh, w, hh), c, T.joint, 1.1);
    hatch(g, rect(x + dx + w * 0.55, yy - hh, w * 0.45, hh), [x + dx, yy - hh, w, hh], { a: 1.2, gap: 2.6, w: 0.7 });
    stroke(g, [x + dx + w / 2, yy - hh, x + dx + w / 2, yy], rib, 2);
    stroke(g, [x + dx, yy - hh * 0.55, x + dx + w, yy - hh * 0.55], rib, 2);
    g.strokeStyle = rib;
    g.lineWidth = 1.6;
    g.stroke(disc(x + dx + w / 2 - 3.4, yy - hh - 2, 3.4, 2.2));
    g.stroke(disc(x + dx + w / 2 + 3.4, yy - hh - 2, 3.4, 2.2));
  }
}
const BALLS: [number, number, string][] = [[-44, 0.1, T.clothLit], [-16, 0.06, T.brass], [22, 0.12, T.clothLit], [47, 0.08, T.brass], [-34, 0.3, T.brass], [6, 0.28, T.clothLit], [38, 0.32, "#b9c6ec"], [-20, 0.48, "#b9c6ec"], [22, 0.5, T.clothLit], [-10, 0.68, T.clothLit], [12, 0.72, T.brass], [0, 0.86, T.clothLit]];
const CANDLES = BALLS.map(([dx, f], i): [number, number] => [TREE.x + dx * 0.72 + (i % 2 ? 9 : -9), lerp(-34, -TREE.h + 22, f + 0.07)]);

/** The notice board of the day: a sheet for each contract, a seal on what is kept. */
function notices(g: G, open: number, done: number) {
  const [x, y, w, h] = [584, -118, 56, 60];
  for (const s of [x + 3, x + w - 8]) post(g, s, y - 4, 5, 118 + 4, 3);
  fill(g, rect(x, y, w, h), "#5b4b3e", T.joint, 1.3);
  hatch(g, rect(x, y, w, h), [x, y, w, h], { a: 0.8, gap: 4, w: 0.6 });
  plank(g, x - 4, y - 7, w + 8, 7, 4);
  fill(g, poly([x - 7, y - 7, x + w / 2, y - 22, x + w + 7, y - 7]), T.wood, T.joint, 1.1);
  stroke(g, [x - 6, y - 8, x + w / 2, y - 21, x + w + 6, y - 8], T.woodLit, 1);
  plank(g, x - 2, y + h, w + 4, 5, 9);
  const n = Math.min(6, open + done);
  for (let i = 0; i < n; i++) {
    const cols = n > 3 ? 3 : n;
    const cx = x + (w * ((i % 3) + 0.5)) / Math.max(1, cols);
    sheet(g, cx, y + 5 + Math.floor(i / 3) * 27, 15, n > 3 ? 23 : 36, ((i * 37) % 7) * 0.02 - 0.06, i + 3, { seal: i < done });
  }
}

export const hall: RoomArt = {
  dim: 1.12,
  key: (s) => `${s.hall.open}.${s.hall.done}`,
  back(g, s, sky) {
    backWall(g, 576, -294, 640, 294, 4, { dado: 86 });
    arcade(g, 742, -2, 134, 80, 6);
    vault(g, 576, 1041, -294, -206, 3);
    // The stairwell: the wall goes on up, into the dark of the first floor.
    masonry(g, 1041, -294, 175, 80, { seed: 21, row: 19 });
    shade(g, 1041, -294, 10, 294, "left", { gap: 1.8, w: 1.2 });
    for (const x of [586, 731, 886]) column(g, x, -210, 0, 19);
    column(g, 1041, -294, -120, 15);
    gothicWindow(g, 653, -138, 52, 120);
    rose(g, 963, -236, 27, 10);
    banner(g, 1120, -282, 38, 92, "sword");
    // The great hearth, under the stair.
    fireBack(g, 1090, 0);
    stair(g, GRAND, { solid: 34, seed: 3 });
    newel(g, 822, 0, 50);
    newel(g, 1180, -330 + 62, 40);
    armour(g, 1002, -7, 1, 84);
    // A table against the wall, two chairs, what is left of a meal.
    table(g, 900, -7, 82, 38, 6);
    chair(g, 890, -7, 1, 60);
    candelabra(g, 944, -44, 20, 3);
    fill(g, poly([912, -45, 910, -56, 915, -60, 920, -56, 918, -45]), T.brass, T.joint, 0.9);
    fill(g, disc(972, -47, 8, 2.6), T.ironLit, T.joint, 0.8);
    fill(g, disc(970, -51, 3.4), T.cloth, T.clothDark, 0.8);
    fill(g, disc(976, -50, 3.2), "#6b7f4c", T.joint, 0.8);
    skirting(g, 576, 0, 640);
    chandelier(g, 808, -286, -186, 104);
    notices(g, s.hall.state === "mute" ? 0 : s.hall.open, s.hall.done);
    for (const [x, y] of SCONCES) sconce(g, x, y);
    // The stone on which the hourglass stands.
    fill(g, poly([676, 0, 680, -9, 720, -9, 724, 0]), T.stone, T.joint, 1);
    fill(g, rect(686, -34, 28, 25), T.stone, T.joint, 1);
    shade(g, 700, -34, 14, 25, "right", { gap: 1.8 });
    fill(g, rect(680, -40, 40, 6), T.stoneLit, T.joint, 1);
    // A red runner, from the gate of the treasury to the foot of the stairs.
    g.fillStyle = T.cloth;
    g.fillRect(588, -2.6, 238, 2.6);
    stroke(g, [588, -2.7, 826, -2.7], T.clothLit, 0.8);
    for (const x of [588, 826]) for (let k = 0; k < 4; k++) stroke(g, [x, -2.4 + k * 0.7, x + (x < 700 ? -5 : 5), -2.2 + k * 0.8], T.brass, 0.7);

    if (sky.feast === "yule") {
      garland(g, TOP, 20, 3);
      garland(g, RAIL, 13, 5);
      fir(g, TREE.x, 0, TREE.h);
    } else if (sky.feast === "hallows") {
      cobweb(g, 596, -206, 1, 58);
      cobweb(g, 876, -206, -1, 46);
      cobweb(g, 1032, -150, -1, 40);
      pumpkin(g, 772, 0, 1, 2);
      pumpkin(g, 800, 0, 0.62, 5);
      pumpkin(g, 747, 0, 0.5, 9);
      pumpkin(g, 925, -45, 0.42, 7);
    }
  },
  live(g, s, f) {
    const focus = s.hall.focus;
    const left = focus ? clamp((focus.ends - Date.now()) / (focus.minutes * 60_000)) : 0.02;
    hourglass(g, 700, -40, 66, left);
    if (focus) {
      stroke(g, [700, -73, 700, lerp(-46, -58, 1 - left)], T.crimson, 1.3);
      // A grain or two, on the way.
      const k = (f.t * 1.6) % 1;
      g.fillStyle = T.clothLit;
      g.fill(disc(700 + Math.sin(f.t * 9) * 1.4, -70 + k * 14, 0.9));
    }
  },
  glow(g, s, f) {
    shaft(g, f.sky, 653, -138, 52, 120, -4);
    fire(g, 1090, -12, 1, f.t, 0.8);
    flames(g, CROWN, 4.2, f.t);
    flames(g, TABLE, 3.6, f.t);
    flames(g, SCONCES.map(([x, y]) => [x, y - 14] as const), 5, f.t);
    if (s.hall.focus) halo(g, 700, -72, 52, [0.95, 0.2, 0.28], 0.5 + 0.12 * Math.sin(f.t * 2));
    if (f.sky.feast === "yule") {
      sparks(g, YULE, f.t);
      for (const [x, y] of CANDLES) halo(g, x, y, 13, WARM, 0.55 + 0.2 * Math.sin(f.t * 2.1 + x));
      sparks(g, CANDLES, f.t * 1.3, "255,226,170", 1.9);
      halo(g, TREE.x, -TREE.h - 2, 40, WARM, 0.8);
    }
  },
  lights: (s, f) => [
    lampOf(CROWN, 250, 0.78),
    lampOf(TABLE, 120, 0.6),
    ...SCONCES.map(([x, y], i) => ({ x, y: y - 12, r: 128, c: WARM, a: 0.62, flame: i + 2 })),
    { x: 1090, y: -34, r: 190, c: EMBERS, a: 0.95, flame: 6 },
    shaftLight(f.sky, 653, -138, 0),
    ...(s.hall.focus ? [{ x: 700, y: -70, r: 90, c: [1, 0.36, 0.4] as const, a: 0.5 }] : []),
    ...(f.sky.feast === "yule" ? [{ x: TREE.x, y: -96, r: 190, c: WARM, a: 0.72, flame: 11 }] : []),
  ],
};
const YULE: [number, number][] = [...bulbs(TOP, 20), ...bulbs(RAIL, 13)];
