import { ball, cutLimb, cutPlate, gash, limb, polar, shape, thorns, type P } from "../ink";
import { arc, drape, tongue } from "./cloth";
import { mix, open, type Draw } from "./types";
import { MAGIC } from "../../palette";

const [MOON, PALE] = MAGIC.arcana;

/** A hand of bones: five fingers from the wrist, spread by `grip` (0 closed). */
export function boneHand(g: CanvasRenderingContext2D, x: number, y: number, a: number, size: number, grip: number, line = "#F2EDE3") {
  const palm = limb([[x, y], polar([x, y], a, size * 0.42)], [size * 0.13, size * 0.2], 3);
  cutLimb(g, palm, { gap: 2.8, line, gapInk: 3 });
  for (let i = 0; i < 5; i++) {
    const s = i - 2;
    const from = polar([x, y], a + s * 0.28, size * (i === 4 ? 0.2 : 0.42));
    const a1 = a + s * (0.2 + grip * 0.17);
    const m = polar(from, a1, size * (i === 4 ? 0.2 : 0.32));
    const e = polar(m, a1 + (i === 4 ? -0.3 : 0.62 * (1 - grip) + 0.1), size * 0.3);
    cutLimb(g, limb([from, m, e], [size * 0.055, size * 0.062, size * 0.03], 3), { gap: 2.8, line, gapInk: 2.5 });
    const n = Math.atan2(e[1] - m[1], e[0] - m[0]);
    thorns(g, [{ p: e, a: n, h: size * 0.17, w: size * 0.032, bend: 0.2 }], line, "");
  }
}

/** A skull looking right, `size` high, on its neck at (x, y). */
function skull(g: CanvasRenderingContext2D, x: number, y: number, a: number, size: number, m: { jaw: number; rage: number; t: number; hp: number }) {
  const k = size / 120;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  // The jaw drops when it speaks.
  g.save();
  g.translate(2, -34);
  g.rotate(m.jaw * 0.34);
  const jaw = shape([[-8, -8], [6, 0], [16, 16], [48, 18, 0], [52, 26], [46, 36], [22, 38], [4, 26], [-8, 8]]);
  cutPlate(g, jaw, { box: [-10, -8, 54, 40], tone: ball(34, 14, 34, 28), angle: -0.5, gap: 2.9, rim: 1, turned: a });
  thorns(g, Array.from({ length: 6 }, (_, i) => ({ p: [18 + i * 5.7, 18] as P, a: -1.57, h: 7, w: 2.4 })), "#F2EDE3");
  g.restore();
  const head = shape([[-36, -50], [-46, -82], [-32, -116], [4, -130], [38, -118], [52, -92], [50, -74], [58, -58], [54, -44], [52, -28, 0], [20, -26, 0], [12, -34], [-6, -26], [-24, -34]]);
  const dome = ball(8, -84, 52, 50);
  const face = ball(38, -50, 34, 32);
  cutPlate(g, head, { box: [-48, -132, 60, -24], tone: (u, v) => Math.max(dome(u, v), face(u, v) * 0.9), angle: -0.75, gap: 3, rim: 1.4, turned: a });
  thorns(g, Array.from({ length: 6 }, (_, i) => ({ p: [21 + i * 5.7, -27] as P, a: 1.57, h: 8, w: 2.5 })), "#F2EDE3");
  // Sockets, nose, the hollow of the cheek and the seam of the bone.
  g.fillStyle = "#0E0E10";
  for (const [cx, cy, rx, ry, r] of [[14, -68, 14, 13, 0.2], [44, -68, 8.5, 12, -0.1]] as const) (g.beginPath(), g.ellipse(cx, cy, rx, ry, r, 0, 7), g.fill());
  g.beginPath();
  g.moveTo(35, -50);
  g.lineTo(42, -38);
  g.lineTo(31, -38);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-8, -46);
  g.quadraticCurveTo(8, -44, 14, -32);
  g.quadraticCurveTo(-2, -34, -8, -46);
  g.fill();
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-6, -126);
  for (let i = 1; i < 8; i++) g.lineTo(-6 - i * 4 + (i % 2 ? 4 : 0), -126 + i * 8);
  if (m.hp < 0.5) (g.moveTo(26, -126), g.lineTo(20, -110), g.lineTo(28, -100), g.lineTo(18, -88), g.lineTo(22, -82));
  g.stroke();
  // Two cold flames look out.
  const s = 0.8 + m.rage * 0.5;
  tongue(g, 15, -62, 19 * s, m.t, MOON, PALE);
  tongue(g, 44, -62, 16 * s, m.t + 1, MOON, PALE);
  // A crown of iron thorns; one point falls with the first half of its life.
  const pts: { p: P; a: number; h: number; w: number; bend?: number }[] = [];
  arc(6, -104, 46, 13, Math.PI, 0, 7).forEach(([u, v], i) => (m.hp >= 0.5 || i !== 4) && (m.hp >= 0.25 || i !== 1) && pts.push({ p: [u, v - 10], a: -1.57 + (i - 3) * 0.1, h: i % 2 ? 40 : 62, w: 6.4 }));
  g.save();
  thorns(g, pts, "#9A958D");
  const band = shape([[-42, -112], [6, -128], [52, -112], [53, -96, 0], [6, -112], [-42, -96, 0]]);
  cutPlate(g, band, { box: [-44, -130, 54, -94], tone: ball(26, -112, 40, 16), angle: 1.4, gap: 3, line: "#CFC9BE", rim: 1.2, turned: a });
  g.fillStyle = "#D7263D";
  g.beginPath();
  g.moveTo(28, -124);
  g.lineTo(34, -115);
  g.lineTo(28, -106);
  g.lineTo(22, -115);
  g.closePath();
  g.fill();
  g.restore();
  g.restore();
}

/** The lich: a king who would not stop reading. */
export const lich: Draw = (g, m) => {
  const b = Math.sin(m.t * 0.9);
  const s = Math.sin(m.t * 0.57 + 1);
  const y = -14 + b * 6 - m.recoil * 10;
  const x = -m.recoil * 34 + m.strike * 16;
  // Its shadow on the ground, for it does not touch it.
  g.strokeStyle = "#3F3F46";
  g.lineWidth = 1.4;
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const w = 210 - i * 24 + b * 8;
    g.moveTo(440 - w, 548 + i * 6);
    g.lineTo(440 + w, 548 + i * 6);
  }
  g.stroke();

  g.save();
  g.translate(x, y);
  // The far sleeve and the staff, a crescent at its head.
  const hand: P = [280 + s * 3 - m.recoil * 12, 256 - m.recoil * 8];
  const staff = limb([[hand[0] + 34, 548], [hand[0] + 6, 300], [hand[0] - 14, 96]], [5, 5.5, 6], 7);
  cutLimb(g, staff, { line: "#CFC9BE", gap: 3.4 });
  g.save();
  g.translate(hand[0] - 20, 58);
  g.rotate(-0.16);
  const moon = new Path2D("M10 -44 A 44 44 0 1 0 42 14 A 35 35 0 1 1 10 -44 Z");
  cutPlate(g, moon, { box: [-50, -50, 50, 50], tone: (u, v) => 0.95 - Math.hypot(u - 10, v + 10) / 120, angle: 0.4, gap: 3, line: PALE, rim: 1.2 });
  tongue(g, 6, 14, 26 + m.strike * 16, m.t, MOON, PALE);
  g.restore();

  drape(g, { left: [[352, 214], [262, 246], [212, 330], [226, 408 + b * 4]], right: [[430, 236], [352, 290], [300, 350], [292, 420 + b * 4]], folds: 3, shift: m.t * 0.35, rags: 20, light: 0.62, line: "#B5B0A8", seed: 5 });
  boneHand(g, hand[0] - 14, hand[1] + 26, -1.05, 62, 0.1, "#CFC9BE");

  // The robe.
  const sway = s * 9;
  drape(g, {
    left: [[388, 196], [350, 268], [330, 372], [288 + sway * 0.5, 470], [236 + sway, 526]],
    right: [[510, 196], [534, 268], [546, 372], [588 + sway * 0.6, 470], [622 + sway, 520]],
    folds: 5,
    shift: m.t * 0.28,
    rags: 34,
    seed: 2,
    fill: "#131318",
  });
  // The stole that falls from the neck, with the marks of the four stats' forgotten names.
  const stole = shape([[430, 212, 0], [474, 212, 0], [484, 330], [480, 452, 0], [456, 474, 0], [432, 452, 0], [424, 330]]);
  cutPlate(g, stole, { box: [420, 208, 488, 476], tone: (u) => 0.16 + (u - 424) / 130, angle: 0, gap: 4, line: MOON, fill: "#101018", rim: 1.6 });
  g.strokeStyle = PALE;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const cy = 252 + i * 42;
    g.moveTo(454, cy - 12);
    g.lineTo(454, cy + 12);
    if (i % 2) (g.moveTo(444, cy - 5), g.lineTo(464, cy + 5));
    else (g.moveTo(462, cy), g.arc(454, cy, 8, 0, 7));
  }
  g.stroke();

  // Collar bones and a spine, then the head.
  cutLimb(g, limb([[448, 214], [456, 186], [462, 160]], [12, 9, 10], 4), { gap: 5 });
  drape(g, { left: [[404, 176], [372, 206], [360, 246]], right: [[508, 178], [534, 208], [544, 246]], folds: 3, shift: 1, rags: 12, light: 0.95, seed: 9, fill: "#131318" });
  skull(g, 462, 180, -m.recoil * 0.32 + m.strike * 0.16 + s * 0.025, 160, { jaw: Math.max(m.strike, m.recoil * 0.8, m.rage * 0.3), rage: Math.max(m.rage, m.strike), t: m.t, hp: m.hp });

  // The near arm, offering its fire.
  const palm: P = [mix(662, 700, m.strike) - m.recoil * 60, mix(292, 258, m.strike) + b * 4 - m.recoil * 40];
  const elbow: P = [(530 + palm[0]) / 2 - 8, (244 + palm[1]) / 2 + 42];
  cutLimb(g, limb([elbow, [(elbow[0] + palm[0]) / 2, (elbow[1] + palm[1]) / 2 + 4], palm], [9, 8, 6.5], 4), { gap: 3 });
  drape(g, {
    left: [[492, 208], [520, 282], [548, 356], [566 + sway, 432]],
    right: [[540, 218], [584, 262], [622, 300], [646 + sway, 402]],
    folds: 3.2,
    shift: m.t * 0.4 + 2,
    rags: 26,
    seed: 4,
    fill: "#131318",
  });
  boneHand(g, palm[0], palm[1], mix(-0.55, 0.5, m.strike), 74, 0.55 + 0.45 * m.strike);
  const orb: P = [palm[0] + mix(30, 62, m.strike), palm[1] - mix(52, -22, m.strike)];
  tongue(g, orb[0], orb[1] + 14, 46 + m.strike * 26 + m.rage * 10, m.t, MOON, PALE);

  const sites: [number, number, number, number][] = [[520, 330, 1.1, 32], [398, 300, 0.7, 28], [560, 452, 1.2, 28], [366, 410, 1, 30], [500, 262, 0.5, 22], [610, 338, 1.4, 20]];
  let hurt: P = [470, 320];
  sites.forEach(([u, v, a, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    hurt = [u, v];
    gash(g, u, v, a, len * (0.4 + 0.6 * o), Math.max(m.recoil, m.strike * 0.6), "#5B6CA8", PALE);
  });
  g.restore();
  return { mouth: [orb[0] + x, orb[1] + y], aim: 0.85, hurt: [hurt[0] + x, hurt[1] + y] };
};
