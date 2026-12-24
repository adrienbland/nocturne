import { ball, cutLimb, cutPlate, gash, limb, on, polar, shape, thorns, type P } from "../ink";
import { arc, drape, rivets } from "./cloth";
import { mix, open, W, type Draw } from "./types";

const WATER = 512;

/** The black water he stands in: rings around him, and what he drags on it. */
function water(g: CanvasRenderingContext2D, t: number, stir: number) {
  g.save();
  g.beginPath();
  // A pool, not a sheet: its edge is round, so that it can lie on any ground.
  g.ellipse(W / 2, WATER + 36, 436, 50, 0, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = "#0E0E10";
  g.globalAlpha = 0.86;
  g.fillRect(0, WATER - 20, W, 110);
  g.globalAlpha = 1;
  for (let i = 0; i < 10; i++) {
    const y = WATER + 4 + i * i * 0.72 + i * 2;
    const half = 250 + i * 18;
    const p = new Path2D();
    const up: P[] = [];
    const down: P[] = [];
    for (let x = 450 - half; x <= 450 + half; x += 14) {
      const e = 1 - ((x - 450) / half) ** 2;
      const q = Math.sin(x * 0.034 + t * 0.8 + i * 1.7) * Math.sin(x * 0.011 - t * 0.5 + i);
      const w = Math.max(0, 0.25 + q * 1.6 * (1 + stir)) * e;
      const yy = y + Math.sin(x * 0.03 + t + i) * (1.2 + stir * 4);
      up.push([x, yy - w]);
      down.push([x, yy + w]);
    }
    up.forEach(([x, yy], j) => (j ? p.lineTo(x, yy) : p.moveTo(x, yy)));
    down.reverse().forEach(([x, yy]) => p.lineTo(x, yy));
    g.fillStyle = i < 3 ? "#CFC9BE" : i < 6 ? "#858078" : "#3F3F46";
    g.fill(p);
  }
  g.restore();
}

/** The great helm, looking right: a barrel of iron, a slit, holes to breathe that no longer serve. */
function helm(g: CanvasRenderingContext2D, x: number, y: number, a: number, k: number, m: { rage: number; hp: number; strike: number }) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  // Antlers of drowned wood.
  const antler = (s: number, light: number, cut: boolean) => {
    const main = limb([[s * 22 + 4, -106], [s * 54, -140], [s * 66, -184], cut ? [s * 62, -196] : [s * 46, -226]], [7.5, 6.5, 5, cut ? 5 : 1], 5);
    const line = light < 1 ? "#858078" : "#CFC9BE";
    cutLimb(g, main, { light, line, gap: 3.2 });
    for (const [f, da, len] of [[0.35, -0.95 * s, 40], [0.62, 0.95 * s, 34], [0.78, -0.8 * s, 24]] as const) {
      if (cut && f > 0.6) continue;
      const q = on(main, f);
      const an = Math.atan2(q.ty, q.tx) + da;
      cutLimb(g, limb([[q.x, q.y], polar([q.x, q.y], an, len * 0.6), polar([q.x, q.y], an - da * 0.5, len)], [4.4, 3.4, 0.8], 4), { light, line, gap: 3.2, gapInk: 3 });
    }
  };
  antler(-1, 0.7, m.hp < 0.25);
  const back = shape([[-52, -88], [-44, -112], [-6, -124], [34, -118], [54, -96], [58, -60], [62, -18, 0], [40, -4], [-10, 2], [-48, -10, 0], [-54, -48]]);
  cutPlate(g, back, { box: [-56, -126, 64, 4], tone: (u, v) => ball(14, -62, 60, 86)(u, v) * (v > -70 ? 0.9 : 1.05), angle: 0.06, gap: 3.4, rim: 1.6, turned: a });
  // The ridge down the face, the slit, the breaths.
  const ridge = shape([[24, -118, 0], [36, -118, 0], [44, -62], [48, -6, 0], [34, -3, 0], [30, -62]]);
  cutPlate(g, ridge, { box: [22, -120, 50, 0], tone: () => 0.75, angle: 1.45, gap: 3.4, rim: 1.4, gapInk: 3.4, turned: a });
  const slit = shape([[-8, -76, 0], [28, -72], [58, -78, 0], [59, -65, 0], [30, -59], [-8, -64, 0]]);
  g.fillStyle = "#0E0E10";
  g.fill(slit);
  g.save();
  g.clip(slit);
  const e = 0.55 + 0.45 * Math.max(m.rage, m.strike);
  const c = g.createRadialGradient(20, -68, 1, 20, -68, 44);
  c.addColorStop(0, "#D7263D");
  c.addColorStop(1, "#D7263D00");
  g.globalAlpha = 0.55 * e;
  g.fillStyle = c;
  g.fillRect(-20, -90, 90, 40);
  g.globalAlpha = 1;
  g.fillStyle = "#F0707F";
  for (const ex of [14, 47]) (g.beginPath(), g.ellipse(ex, -68.5, 6.4 * e + 1.5, 2.6, 0.05, 0, 7), g.fill());
  g.restore();
  g.strokeStyle = "#CFC9BE";
  g.lineWidth = 1.4;
  g.stroke(slit);
  g.fillStyle = "#0E0E10";
  g.beginPath();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) (g.moveTo(8 + i * 8, -44 + j * 11), g.arc(5 + i * 8, -44 + j * 11, 2.5, 0, 7));
  g.fill();
  rivets(g, [[-40, -90], [-42, -62], [-40, -30], [-18, -108], [8, -112], [54, -46], [54, -22]]);
  if (m.hp < 0.5) {
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 3.4;
    g.beginPath();
    g.moveTo(-14, -120);
    g.lineTo(-6, -104);
    g.lineTo(-16, -94);
    g.lineTo(-6, -78);
    g.stroke();
    g.strokeStyle = "#D7263D";
    g.lineWidth = 1.3;
    g.stroke();
  }
  antler(1, 1, m.hp < 0.6);
  g.restore();
}

/** The drowned knight: he kept his oath at the bottom of a lake. */
export const knight: Draw = (g, m) => {
  const b = Math.sin(m.t * 0.85);
  const s = Math.sin(m.t * 0.5 + 1);
  const y = b * 3 + m.recoil * 10;
  const lean = -m.recoil * 0.1 + m.strike * 0.12;
  g.save();
  g.beginPath();
  g.rect(-100, -200, W + 200, WATER + 206);
  g.clip();
  g.translate(430, 540 + y);
  g.rotate(lean);
  g.translate(-430, -540);

  // A cloak of weeds behind.
  drape(g, { left: [[318, 214], [262, 300], [222, 420], [196 + s * 6, 540]], right: [[470, 214], [500, 300], [520, 420], [540, 540]], folds: 5, shift: 0.6 + m.t * 0.12, light: 0.5, line: "#858078", seed: 6 });
  // The far arm rests on nothing.
  const far = limb([[540, 262], [618, 322], [628 + s * 4, 410], [612 + s * 6, 486]], [36, 29, 23, 18], 6);
  cutLimb(g, far, { light: 0.7, line: "#9A958D" });
  cutPlate(g, shape([[516, 236], [560, 212], [610, 240], [622, 290], [588, 306], [530, 296]]), { box: [510, 206, 626, 308], tone: (u, v) => ball(560, 258, 62, 52)(u, v) * 0.75, angle: 0.5, line: "#9A958D", rim: 1.3 });

  // Tassets, waist, breastplate.
  drape(g, { left: [[362, 440], [344, 500], [326, 560]], right: [[524, 440], [546, 500], [560, 560]], folds: 4, shift: 2, light: 0.8 });
  const chest = shape([[352, 250], [386, 214], [454, 204], [528, 216], [560, 262], [556, 340], [530, 424], [528, 452, 0], [448, 466], [362, 452, 0], [358, 420], [340, 330]]);
  cutPlate(g, chest, { box: [336, 200, 564, 470], tone: (u, v) => ball(478, 322, 104, 136)(u, v) * (1 + 0.12 * Math.sin(v * 0.05)), angle: 0.12, gap: 3.9, rim: 2 });
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(470, 208);
  g.quadraticCurveTo(486, 330, 462, 460);
  for (const v of [386, 414, 440]) (g.moveTo(352, v - 8), g.quadraticCurveTo(450, v + 20, 544, v - 10));
  g.stroke();
  rivets(g, [...arc(450, 262, 92, 40, 0.3, 2.84, 9), [364, 396], [536, 392], [366, 424], [530, 420]]);
  // His arms: a tower drowned under two waves.
  g.strokeStyle = "#F2EDE3";
  g.fillStyle = "#0E0E10";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(500, 296);
  g.lineTo(500, 276);
  g.lineTo(507, 276);
  g.lineTo(507, 282);
  g.lineTo(514, 282);
  g.lineTo(514, 276);
  g.lineTo(521, 276);
  g.lineTo(521, 282);
  g.lineTo(528, 282);
  g.lineTo(528, 276);
  g.lineTo(535, 276);
  g.lineTo(533, 330);
  g.lineTo(502, 332);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  for (const v of [312, 324]) (g.moveTo(492, v), g.quadraticCurveTo(504, v - 9, 516, v), g.quadraticCurveTo(528, v + 9, 542, v - 2));
  g.stroke();

  // Gorget, then the helm.
  cutPlate(g, shape([[392, 222], [410, 192], [462, 184], [512, 194], [530, 224], [462, 244]]), { box: [388, 182, 534, 246], tone: ball(478, 210, 66, 34), angle: 0.05, gap: 3.4, rim: 1.4 });
  helm(g, 456, 206, s * 0.02 - m.recoil * 0.22 + m.strike * 0.1, 1.12, m);

  // The sword: planted in front of him; raised when he strikes, and brought down on what is under.
  const up = m.strike < 0.5 ? m.strike * 2 : 1;
  const down = m.strike < 0.5 ? 0 : (m.strike - 0.5) * 2;
  const fist: P = [mix(mix(612, 520, up), 690, down) - m.recoil * 30, mix(mix(330, 118, up), 372, down) + b * 2 - m.recoil * 16];
  const dir = mix(mix(Math.PI / 2, -1.2, up), 0.62, down);
  g.save();
  g.translate(fist[0], fist[1]);
  g.rotate(dir);
  const L = 330;
  const blade = shape([[26, -15, 0], [L - 60, -11, 0], [L, 0, 0], [L - 60, 11, 0], [26, 15, 0]]);
  cutPlate(g, blade, { box: [20, -16, L, 16], tone: (u, v) => (v < 0 === Math.cos(dir) > 0 ? 0.92 : 0.22) * (0.8 + 0.2 * Math.sin(u * 0.05)), angle: 1.2, gap: 3.6, rim: 1.2, turned: dir + lean });
  // Notches of older fights.
  g.fillStyle = "#0E0E10";
  for (const [u, v, r] of [[110, -14, 6], [178, 13, 7], [226, -12, 4]] as const) (g.beginPath(), g.moveTo(u - r, v), g.lineTo(u, v * 0.45), g.lineTo(u + r, v), g.fill());
  cutLimb(g, limb([[20, -62], [14, -30], [16, 0], [14, 30], [20, 62]], [5, 8, 10, 8, 5], 4), { gap: 3.2 });
  cutLimb(g, limb([[14, 0], [-46, 0]], [8, 7], 4), { gap: 5, line: "#CFC9BE" });
  cutPlate(g, shape(arc(-56, 0, 15, 15, 0, 5.5, 8).map(([u, v]) => [u, v])), { box: [-72, -16, -40, 16], tone: ball(-56, 0, 15), gap: 3, turned: dir });
  g.restore();

  // The near arm, iron over iron.
  const sh: P = [366, 270];
  const el: P = [mix(mix(436, 402, up), 520, down) - m.recoil * 10, mix(mix(400, 170, up), 372, down)];
  const arm = limb([sh, el, fist], [36, 29, 20], 6);
  cutLimb(g, arm, {});
  for (const f of [0.62, 0.74, 0.86]) {
    const q = on(arm, f);
    g.save();
    g.translate(q.x, q.y);
    g.rotate(Math.atan2(q.ty, q.tx));
    cutPlate(g, shape([[-13, -q.r - 5, 0], [11, -q.r - 3, 0], [15, 0], [11, q.r + 3, 0], [-13, q.r + 5, 0], [-9, 0]]), { box: [-16, -q.r - 6, 16, q.r + 6], tone: (_, v) => 0.35 - v / 60, angle: 1.57, gap: 3.2, rim: 1.4, turned: Math.atan2(q.ty, q.tx) });
    g.restore();
  }
  cutPlate(g, shape(arc(fist[0], fist[1], 25, 23, 0, 5.6, 9).map(([u, v]) => [u, v])), { box: [fist[0] - 28, fist[1] - 26, fist[0] + 28, fist[1] + 26], tone: ball(fist[0], fist[1], 26), gap: 3.2 });
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 2.4;
  g.beginPath();
  for (let i = -1; i < 3; i++) (g.moveTo(fist[0] + 4, fist[1] + i * 9 - 6), g.lineTo(fist[0] + 24, fist[1] + i * 9 - 4));
  g.stroke();
  for (const [dx, dy, r] of [[0, 34, 38], [-6, 14, 46], [-14, -10, 52]] as const)
    cutPlate(g, shape([[sh[0] - r + dx, sh[1] + 12 + dy], [sh[0] - r * 0.8 + dx, sh[1] - r * 0.62 + dy], [sh[0] + dx + 6, sh[1] - r * 0.86 + dy], [sh[0] + r * 0.9 + dx, sh[1] - r * 0.3 + dy], [sh[0] + r + dx, sh[1] + 16 + dy, 0], [sh[0] + dx, sh[1] + 30 + dy]]), {
      box: [sh[0] - r - 20, sh[1] - r - 14, sh[0] + r + 14, sh[1] + 68],
      tone: ball(sh[0] + dx + 6, sh[1] + dy, r * 1.15, r * 0.95),
      angle: 0.3,
      gap: 3.4,
      rim: 1.7,
    });
  thorns(g, [{ p: [sh[0] - 22, sh[1] - 50], a: -2.05, h: 46, w: 9, bend: 0.2 }, { p: [sh[0] + 14, sh[1] - 56], a: -1.6, h: 34, w: 7.5, bend: 0.2 }], "#CFC9BE");
  // Weeds hang from him, and a chain.
  g.strokeStyle = "#4F5B54";
  g.lineWidth = 3;
  g.beginPath();
  for (const [u, v, l] of [[330, 312, 120], [404, 236, 90], [420, 238, 150], [540, 250, 96], [388, 460, 70], [596, 300, 80]] as const) (g.moveTo(u, v), g.bezierCurveTo(u - 8 + s * 5, v + l * 0.4, u + 12 - s * 6, v + l * 0.7, u - 3 + s * 9, v + l));
  g.stroke();
  g.strokeStyle = "#CFC9BE";
  g.lineWidth = 1.8;
  for (let i = 0; i < 13; i++) {
    const f = i / 12;
    g.beginPath();
    g.ellipse(352 + f * 184, 330 + Math.sin(f * 3.14) * 78 - f * 34, 9, i % 2 ? 3 : 5.4, 0.55 - f * 1.5, 0, 7);
    g.stroke();
  }

  const sites: [number, number, number, number][] = [[446, 330, 0.9, 38], [510, 392, 0.7, 30], [392, 380, 1.1, 30], [360, 272, 0.4, 28], [560, 262, 1, 24], [470, 262, 0.6, 26]];
  let hurt: P = [446, 330];
  sites.forEach(([u, v, a, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    hurt = [u, v];
    gash(g, u, v, a, len * (0.4 + 0.6 * o), Math.max(m.recoil, m.strike * 0.5));
  });
  g.restore();
  water(g, m.t, Math.max(m.recoil, m.strike));
  return { mouth: [mix(720, 830, down), mix(420, 500, down)], aim: 0.9, hurt: [hurt[0], hurt[1] + y] };
};
