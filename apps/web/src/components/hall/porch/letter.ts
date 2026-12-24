import { disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, within, type G } from "../../realm/sanctuary/pen";
import { GOLD, IRON, solid, type Metal } from "../hero";

/** A letter someone sent, on a table at night: the room, then the envelope, its flap and its seal, each apart. */
export const ROOM_BOX = [0, 0, 1600, 900] as const;
/** Where the envelope stands in the room; its parts are in its own units, from its upper left corner. */
export const ENVELOPE = [820, 330, 600, 390] as const;
export const BODY_BOX = [0, 0, 600, 390] as const;
export const FLAP_BOX = [0, 0, 600, 250] as const;
export const SEAL_BOX = [-80, -80, 160, 160] as const;
const LINE = "#08080a";
const PAPER: Metal = { c: "#e4d3ab", lit: "#fff6dc", dark: "#8a7242" };
const WOOD: Metal = { c: "#6b4730", lit: "#b98256", dark: "#2c1a10" };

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

export function drawRoom(g: G, state: "here" | "gone" | "badKey") {
  const lit = state !== "gone";
  masonry(g, 0, 0, 1600, 720, { row: 48, seed: 31, fill: "#2f2a4a", line: "#131024", lit: "#5a5480", w: 2.4 });
  if (lit) (glow(g, 1500, 380, 760, "rgba(255,160,80,.5)"), glow(g, 1120, 520, 520, "rgba(255,190,120,.22)"));
  shade(g, 0, 0, 1600, 130, "top", { gap: 6, w: 4, c: "#0a0816" });
  // The table.
  fill(g, rect(0, 700, 1600, 210), "#6b4430", LINE, 4);
  stroke(g, [0, 704, 1600, 704], "#c98a5a", 4);
  const r = rng(4);
  for (let i = 0; i < 11; i++) stroke(g, [0, 722 + i * 18, 1600, 722 + i * 18 + r() * 6], "#432818", 2.4, 2, r);
  if (lit) glow(g, 1240, 760, 620, "rgba(255,190,110,.4)", 0.4);
  // The candle, on a saucer.
  solid(g, disc(1506, 716, 74, 15), GOLD, { box: [1420, 690, 170, 50], cut: 4 });
  fill(g, new Path2D("M1482 712V458Q1494 446 1506 452Q1520 442 1532 460V712Z"), "#eadcbb", LINE, 3.5);
  shade(g, 1512, 460, 18, 250, "right", { gap: 3, w: 1.8, c: "#8b7a56" });
  fill(g, new Path2D("M1482 470C1474 500 1476 534 1484 540C1490 520 1486 500 1494 474Z"), "#fbf2da", LINE, 2.4);
  stroke(g, [1507, 454, 1507, 434], LINE, 4);
  if (lit) {
    glow(g, 1507, 400, 230, "rgba(255,190,90,.7)");
    fill(g, new Path2D("M1507 330C1538 378 1532 432 1507 438C1482 432 1474 392 1507 330Z"), "#ffa940", "#8a2f10", 3);
    fill(g, new Path2D("M1507 372C1522 398 1520 432 1507 434C1494 432 1492 404 1507 372Z"), "#fff2c4");
  } else for (const k of [0, 1]) stroke(g, [1507, 428 - k * 6, 1518, 396, 1498, 362, 1514, 326, 1502, 290], "rgba(210,205,235,.4)", 5 - k * 2, 3, r);
  // An inkwell and its quill.
  solid(g, new Path2D("M716 712C704 676 714 650 730 644V630H782V644C798 650 808 676 796 712Z"), { c: "#27305c", lit: "#8ea2e0", dark: "#0c1026" }, { box: [690, 610, 130, 110] });
  solid(g, new Path2D("M756 640C742 560 700 500 650 452C652 520 690 590 752 646Z"), { c: "#e9e4d8", lit: "#ffffff", dark: "#8d8775" }, { box: [640, 440, 130, 220] });
  stroke(g, [660, 466, 758, 646], "#8d8775", 3);
  if (state === "gone") {
    // What is left of it.
    fill(g, disc(1120, 716, 250, 26), "rgba(0,0,0,.45)");
    fill(g, new Path2D("M900 722C930 690 990 680 1030 664C1070 636 1130 640 1170 662C1230 676 1310 692 1340 722Z"), "#26242c", LINE, 4);
    for (let i = 0; i < 90; i++) {
      const x = 930 + r() * 380;
      const y = 676 + r() * 42;
      fill(g, disc(x, y, 3 + r() * 9, 2 + r() * 4), r() < 0.5 ? "#3b3843" : "#5a5662");
    }
    for (const [x, y, k, a] of [[980, 688, 1, -0.3], [1180, 672, 1.3, 0.25], [1080, 660, 0.9, 0.1]] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.scale(k, k);
      const scrap = poly([-44, 0, -36, -34, -14, -28, 6, -46, 22, -30, 46, -36, 40, 4]);
      solid(g, scrap, PAPER, { box: [-60, -60, 120, 80], cut: 4 });
      within(g, scrap, () => hatch(g, rect(-60, -60, 120, 36), [-60, -60, 120, 36], { a: 0.2, gap: 3, w: 2, c: "#241a10" }));
      g.restore();
    }
    for (let i = 0; i < 12; i++) (glow(g, 960 + r() * 330, 690 + r() * 24, 16, "rgba(255,110,50,.8)"));
  } else {
    fill(g, disc(1120, 722, 300, 22), "rgba(0,0,0,.5)");
    if (state === "badKey") {
      g.save();
      g.translate(960, 800);
      g.rotate(-0.12);
      g.lineWidth = 26;
      g.strokeStyle = LINE;
      g.stroke(disc(0, 0, 30));
      g.lineWidth = 16;
      g.strokeStyle = "#8a8d99";
      g.stroke(disc(0, 0, 30));
      solid(g, poly([28, -9, 116, -9, 104, 0, 118, 9, 28, 9]), IRON, { box: [20, -30, 120, 60], cut: 3 });
      g.translate(168, 22);
      g.rotate(0.5);
      solid(g, poly([-34, -9, 60, -9, 60, 34, 46, 34, 46, 16, 36, 16, 36, 28, 22, 28, 22, 9, -24, 9]), IRON, { box: [-40, -20, 120, 70], cut: 3 });
      g.restore();
    }
  }
  const d = g.createLinearGradient(0, 0, 780, 0);
  d.addColorStop(0, "rgba(9,8,20,.92)");
  d.addColorStop(0.62, "rgba(9,8,20,.66)");
  d.addColorStop(1, "rgba(9,8,20,0)");
  g.fillStyle = d;
  g.fillRect(0, 0, 780, 900);
}
export function drawBody(g: G) {
  const all = rect(4, 4, 592, 382);
  fill(g, all, "#c9b482", LINE, 5);
  // What is inside, seen when the flap is up.
  fill(g, rect(14, 10, 572, 220), "#7c1628");
  for (let i = 0; i < 12; i++) stroke(g, [14 + i * 52, 10, 40 + i * 52, 230], "#a51b32", 4);
  fill(g, rect(40, 20, 520, 240), "#fff8e4", LINE, 3);
  for (let i = 0; i < 5; i++) stroke(g, [76, 52 + i * 26, 520 - (i % 3) * 60, 52 + i * 26], "#b39c68", 4);
  solid(g, poly([4, 4, 300, 214, 4, 386]), PAPER, { box: [0, 0, 600, 390] });
  solid(g, poly([596, 4, 300, 214, 596, 386]), { ...PAPER, c: "#d6c294" }, { box: [0, 0, 600, 390] });
  solid(g, poly([4, 386, 262, 186, 300, 172, 338, 186, 596, 386]), { ...PAPER, c: "#efe0ba" }, { box: [0, 0, 600, 390] });
}
export function drawFlap(g: G) {
  solid(g, new Path2D("M4 4H596L330 226Q300 248 270 226Z"), { ...PAPER, c: "#f3e6c4" }, { box: [0, 0, 600, 250] });
}
/** The seal, whole or one half of it. */
export function drawSeal(g: G, half: -1 | 0 | 1) {
  const wax: Metal = { c: "#b01c34", lit: "#ff8a9c", dark: "#4a0713" };
  const draw = () => {
    solid(g, new Path2D("M2 -70C26 -74 34 -58 52 -50C72 -40 66 -18 72 0C74 22 60 34 50 50C36 68 16 64 -2 72C-24 70 -36 60 -50 50C-68 36 -66 18 -72 0C-72 -24 -58 -34 -48 -50C-34 -64 -16 -64 2 -70Z"), wax, { box: [-80, -80, 160, 160] });
    g.lineWidth = 5;
    g.strokeStyle = wax.dark;
    g.stroke(disc(2, 2, 46));
    g.lineWidth = 2.4;
    g.strokeStyle = wax.lit;
    g.stroke(disc(0, 0, 46));
    fill(g, new Path2D("M10 -32A33 33 0 1 0 28 22A26 26 0 1 1 10 -32Z"), wax.dark);
  };
  if (!half) return draw();
  const crack = [4, -80, -8, -44, 10, -20, -8, 8, 12, 36, -2, 80];
  within(g, poly(half < 0 ? [...crack, -80, 80, -80, -80] : [...crack, 80, 80, 80, -80]), draw);
}
