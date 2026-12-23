import { ball, cutLimb, cutPlate, gash, limb, polar, shape, thorns, web, type P } from "../ink";
import { drape } from "./cloth";
import { boneHand } from "./lich";
import { mix, open, type Draw } from "./types";

/** A bat, wings at `f` (-1 down, 1 up); used by the count and by those he sends. */
export function bat(g: CanvasRenderingContext2D, x: number, y: number, s: number, f: number, a = 0, fill = "#17171A", line = "#CFC9BE") {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(s, s);
  g.beginPath();
  for (const d of [-1, 1]) {
    const w = (u: number, v: number): P => [d * u, v - f * u * 0.55];
    g.moveTo(0, -3);
    const p = [w(9, -5), w(17, -9), w(27, 0), w(20, 0.5), w(16, 5), w(10, 2), w(5, 7)];
    g.quadraticCurveTo(...w(5, -2), ...p[0]!);
    g.lineTo(...p[1]!);
    g.quadraticCurveTo(...w(24, -6), ...p[2]!);
    g.quadraticCurveTo(...w(22, -2), ...p[3]!);
    g.quadraticCurveTo(...w(17, 1), ...p[4]!);
    g.quadraticCurveTo(...w(13, 1), ...p[5]!);
    g.quadraticCurveTo(...w(7, 3), ...p[6]!);
    g.lineTo(0, 4);
    g.closePath();
  }
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = 0.9 / Math.max(0.5, s * 0.6);
  g.stroke();
  g.beginPath();
  g.moveTo(-3.4, 1);
  g.quadraticCurveTo(-4, -5, -3.6, -9);
  g.lineTo(-1, -6);
  g.lineTo(1, -6);
  g.lineTo(3.6, -9);
  g.quadraticCurveTo(4, -5, 3.4, 1);
  g.quadraticCurveTo(2, 9, 0, 11);
  g.quadraticCurveTo(-2, 9, -3.4, 1);
  g.fill();
  g.stroke();
  g.fillStyle = "#D7263D";
  g.fillRect(-2, -3.4, 1.3, 1.3);
  g.fillRect(0.7, -3.4, 1.3, 1.3);
  g.restore();
}

/** His face in profile, looking right. */
function face(g: CanvasRenderingContext2D, x: number, y: number, a: number, k: number, m: { jaw: number; rage: number }) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  // The jaw, narrow, then the profile: brow, hooked nose, a lip over two fangs.
  g.save();
  g.translate(2, -26);
  g.rotate(m.jaw * 0.36);
  g.fillStyle = "#4A0F18";
  g.beginPath();
  g.moveTo(4, -10);
  g.lineTo(42, -6);
  g.lineTo(38, 8);
  g.lineTo(6, 8);
  g.fill();
  const jaw = shape([[-14, -16], [4, -2], [28, 1], [43, -2, 0], [46, 6], [40, 13], [49, 20], [38, 30], [20, 26], [-6, 8]]);
  cutPlate(g, jaw, { box: [-16, -18, 52, 32], tone: ball(26, 8, 34, 24), angle: -0.9, gap: 2.7, rim: 1.2, turned: a });
  g.restore();
  const head = shape([[-34, -40], [-46, -76], [-34, -110], [2, -122], [34, -112], [46, -94], [45, -80, 0], [52, -74], [68, -50, 0], [60, -45], [49, -44], [51, -36], [46, -29, 0], [30, -28], [8, -22], [-12, -20]]);
  const skullT = ball(6, -78, 54, 48);
  const cheek = ball(30, -48, 30, 26);
  cutPlate(g, head, { box: [-48, -124, 70, -18], tone: (u, v) => Math.max(skullT(u, v) * 0.95, cheek(u, v)), angle: -0.8, gap: 2.7, rim: 1.5, turned: a });
  // Fangs.
  thorns(g, [{ p: [41, -30], a: 1.62, h: 15, w: 2.7 }, { p: [30, -29], a: 1.6, h: 10, w: 2.2 }], "#F2EDE3");
  // The sunken cheek, the fold by the nose, the nostril.
  g.strokeStyle = "#0E0E10";
  g.lineCap = "round";
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(8, -56);
  g.quadraticCurveTo(18, -44, 16, -30);
  g.moveTo(50, -52);
  g.quadraticCurveTo(40, -46, 40, -36);
  g.stroke();
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.ellipse(56, -50, 3.6, 1.8, -0.4, 0, 7);
  g.fill();
  // The eye under a hard brow.
  g.beginPath();
  g.moveTo(14, -78);
  g.quadraticCurveTo(30, -90, 46, -76);
  g.quadraticCurveTo(38, -62, 22, -64);
  g.closePath();
  g.fill();
  const e = 0.6 + m.rage * 0.4;
  const glow = g.createRadialGradient(34, -72, 1, 34, -72, 15);
  glow.addColorStop(0, "#D7263D");
  glow.addColorStop(1, "#D7263D00");
  g.globalAlpha = 0.6 * e;
  g.fillStyle = glow;
  g.fillRect(18, -88, 32, 32);
  g.globalAlpha = 1;
  g.fillStyle = "#D7263D";
  g.beginPath();
  g.moveTo(25, -73);
  g.quadraticCurveTo(34, -80, 43, -71);
  g.quadraticCurveTo(34, -66, 25, -73);
  g.fill();
  g.fillStyle = "#FFE2BF";
  g.beginPath();
  g.arc(36, -72.6, 1.8, 0, 7);
  g.fill();
  g.strokeStyle = "#F2EDE3";
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(12, -86);
  g.quadraticCurveTo(30, -94, 48, -80 + m.rage * 2);
  g.stroke();
  // Hair drawn back from a point on the brow.
  const hair = shape([[34, -104, 0], [22, -122], [-6, -134], [-40, -118], [-62, -84], [-66, -44], [-58, -18, 0], [-46, -30], [-38, -14, 0], [-30, -40], [-18, -62], [-2, -74, 0], [2, -96], [16, -104]]);
  cutPlate(g, hair, { box: [-68, -136, 36, -12], tone: (u, v) => 0.12 + 0.55 * Math.max(0, Math.sin(u * 0.16 + v * 0.13)) * (v < -84 ? 1 : 0.5), angle: 2.3, gap: 3, fill: "#0F0F12", line: "#CFC9BE", rim: 1.4, turned: a });
  // The pointed ear.
  cutPlate(g, shape([[-16, -50], [-22, -70], [-34, -104, 0], [-8, -86], [2, -64], [-6, -46]]), { box: [-36, -106, 4, -44], tone: ball(-8, -68, 22, 34), angle: -0.6, gap: 2.8, rim: 1.3, turned: a });
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-22, -88);
  g.quadraticCurveTo(-10, -72, -10, -56);
  g.stroke();
  g.restore();
}

/** The strigoi: the oldest guest of the house. His cloak is not a cloak. */
export const strigoi: Draw = (g, m) => {
  const b = Math.sin(m.t * 0.8);
  const s = Math.sin(m.t * 0.53 + 2);
  const spread = mix(0.42 + b * 0.02, 1, m.strike) + m.recoil * 0.18;
  const y = b * 4 - m.recoil * 12 - m.strike * 10;
  g.strokeStyle = "#3F3F46";
  g.lineWidth = 1.3;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const w = 190 - i * 25;
    g.moveTo(446 - w, 556 + i * 6);
    g.lineTo(446 + w, 556 + i * 6);
  }
  g.stroke();
  // Those who follow him everywhere.
  for (let i = 0; i < 6; i++) {
    const p = m.t * (0.22 + i * 0.03) + i * 1.9;
    const lost = m.hp < 0.15 + i * 0.13;
    if (lost) continue;
    bat(g, 450 + Math.cos(p) * (250 + i * 22), 120 + Math.sin(p * 1.3) * 60 + i * 13, 0.8 + (i % 3) * 0.32, Math.sin(m.t * 5 + i * 2), Math.sin(p) * 0.3, "#141417", "#858078");
  }
  g.save();
  g.translate(-m.recoil * 30, y);

  // The great cloak: two wings that remember being arms.
  const wing = (d: 1 | -1, light: number, line: string, edge: string) => {
    const q = (u: number, v: number): P => [450 + d * u, v];
    const wr = q(mix(110, 222, spread), mix(190, 84, spread));
    const tips = [q(mix(150, 396, spread), mix(330, 70, spread)), q(mix(196, 412, spread), mix(440, 220, spread)), q(mix(190, 338, spread), mix(530, 372, spread)), q(mix(126, 210, spread), mix(566, 486, spread)), q(mix(20, 40, spread), 548)];
    const torn: [number, number, number][] = m.hp < 0.7 ? [[1, 0.7, 13], ...(m.hp < 0.4 ? ([[2, 0.6, 15], [0, 0.72, 10]] as [number, number, number][]) : [])] : [];
    web(g, wr, tips, { fill: d > 0 ? "#170D10" : "#1C0F13", line, edge, light, vein: 8, sag: 0.16, torn: d < 0 ? torn : [] });
    for (const p of tips.slice(0, 4)) cutLimb(g, limb([wr, [(wr[0] + p[0]) / 2 + d * 9, (wr[1] + p[1]) / 2 - 8], p], [6, 4.5, 1], 7), { line, light, gapInk: 3 });
    cutLimb(g, limb([q(34, 212), q(mix(80, 132, spread), mix(204, 168, spread)), wr], [16, 12, 8], 6), { line, light });
    thorns(g, [{ p: wr, a: -1.57 + d * 0.3, h: 30, w: 5, bend: d * 0.4 }], line);
  };
  wing(1, 0.75, "#9A958D", "#8C1828");
  wing(-1, 1, "#E6DFD1", "#D7263D");

  // The coat, long and narrow, and the waistcoat's crimson.
  drape(g, { left: [[398, 210], [404, 300], [392, 400], [364 + s * 5, 540]], right: [[506, 210], [496, 300], [510, 400], [548 + s * 7, 536]], folds: 4, shift: 1 + m.t * 0.15, rags: 14, seed: 3, light: 0.9, fill: "#101013" });
  const vest = shape([[440, 206, 0], [494, 206, 0], [490, 300], [482, 372, 0], [464, 392, 0], [446, 370, 0], [440, 300]]);
  cutPlate(g, vest, { box: [438, 204, 496, 394], tone: (u, v) => ball(476, 280, 40, 120)(u, v), angle: -0.9, gap: 4, line: "#D7263D", fill: "#1C0F13", rim: 1.4 });
  g.fillStyle = "#F2EDE3";
  g.beginPath();
  for (let i = 0; i < 5; i++) (g.moveTo(470, 262 + i * 24), g.arc(467, 262 + i * 24, 3, 0, 7));
  g.fill();
  // A jabot of lace, a stone at its knot.
  for (let i = 3; i >= 0; i--) {
    const w = 13 + i * 5;
    cutPlate(g, shape([[468 - w * 0.5, 206 + i * 12, 0], [470 + w * 0.6, 206 + i * 12, 0], [474 + w, 226 + i * 13], [468 + w * 0.3, 232 + i * 13], [466 - w * 0.3, 234 + i * 13], [462 - w, 226 + i * 13]]), { box: [440, 200, 500, 280], tone: (u) => 0.55 + 0.45 * Math.sin(u * 0.5), angle: 1.35, gap: 3, rim: 1.2, gapInk: 3 });
  }
  g.fillStyle = "#D7263D";
  g.beginPath();
  g.ellipse(470, 206, 6, 7.5, 0, 0, 7);
  g.fill();

  // The far side of the collar, the head, the near side.
  const col = (pts: [number, number, 0?][], light: number) => cutPlate(g, shape(pts), { box: [340, 60, 580, 250], tone: (u, v) => (0.12 + (1 - Math.min(1, Math.abs(v - 150) / 120)) * 0.6) * light * (0.6 + 0.4 * Math.sin(u * 0.2)), angle: 1.2, gap: 3.6, fill: "#2A0E12", line: "#D7263D", rim: 1.8 });
  col([[486, 214, 0], [520, 176], [548, 96, 0], [540, 170], [522, 226, 0]], 0.7);
  const hx = 452 + m.strike * 12;
  cutLimb(g, limb([[450, 218], [454, 176]], [20, 17], 4), {});
  face(g, hx, 208, s * 0.025 - m.recoil * 0.3 + m.strike * 0.14 + 0.02, 1.06, { jaw: Math.max(m.strike, m.recoil * 0.7, m.rage * 0.4), rage: Math.max(m.rage, m.strike) });
  col([[470, 236, 0], [424, 206], [384, 150], [352, 66, 0], [350, 150], [376, 222], [430, 262, 0]], 1);

  // One hand, long as a promise.
  const hand: P = [mix(556, 628, m.strike) - m.recoil * 26, mix(318, 262, m.strike) + b * 4];
  const el: P = [(486 + hand[0]) / 2 + 2, mix(356, 316, m.strike)];
  cutLimb(g, limb([[414, 240], [mix(430, 470, m.strike), 326], el, hand], [19, 19, 15, 11], 5), { fill: "#101013" });
  cutPlate(g, shape([[hand[0] - 20, hand[1] - 14], [hand[0] + 2, hand[1] - 16], [hand[0] + 6, hand[1] + 10], [hand[0] - 4, hand[1] + 22, 0], [hand[0] - 12, hand[1] + 12], [hand[0] - 22, hand[1] + 20, 0]]), { box: [hand[0] - 26, hand[1] - 20, hand[0] + 10, hand[1] + 26], tone: () => 0.8, angle: 1.3, gap: 3, rim: 1, gapInk: 3 });
  boneHand(g, hand[0], hand[1], mix(-0.2, 0.42, m.strike), 82, 0.3 + 0.7 * m.strike);
  const tip = polar(hand, mix(-0.2, 0.42, m.strike), 70);

  const sites: [number, number, number, number][] = [[430, 316, 1, 30], [436, 402, 0.8, 26], [500, 440, 1.2, 26], [416, 468, 0.8, 26], [480, 316, 0.6, 22], [414, 276, 1.1, 20]];
  let hurt: P = [430, 316];
  sites.forEach(([u, v, a, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    hurt = [u, v];
    gash(g, u, v, a, len * (0.4 + 0.6 * o), Math.max(m.recoil, m.strike * 0.5));
  });
  g.restore();
  return { mouth: [tip[0] - m.recoil * 30, tip[1] + y], aim: 0.8, hurt: [hurt[0] - m.recoil * 30, hurt[1] + y] };
};
