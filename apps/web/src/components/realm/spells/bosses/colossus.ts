import { ball, cutLimb, cutPlate, gash, limb, on, shape, thorns, type P } from "../ink";
import { arc, rivets } from "./cloth";
import { perch } from "./ground";
import { mix, open, type Draw } from "./types";

/** A wheel of the machine: teeth, spokes, a hub; it turns as long as it lives. */
export function cog(g: CanvasRenderingContext2D, x: number, y: number, r: number, teeth: number, a: number, { light = 1, line = "#F2EDE3" }: { light?: number; line?: string } = {}) {
  const pts: [number, number, 0][] = [];
  for (let i = 0; i < teeth; i++)
    for (const [q, k] of [[-0.27, 0.86], [-0.17, 1], [0.17, 1], [0.27, 0.86]] as const) {
      const an = a + ((i + q) / teeth) * 6.2832;
      pts.push([x + Math.cos(an) * r * k, y + Math.sin(an) * r * k, 0]);
    }
  const p = new Path2D();
  pts.forEach(([u, v], i) => (i ? p.lineTo(u, v) : p.moveTo(u, v)));
  p.closePath();
  const tone = ball(x, y, r * 1.5);
  cutPlate(g, p, { box: [x - r, y - r, x + r, y + r], tone: (u, v) => tone(u, v) * light, angle: 0.8, gap: 3.4, line, rim: 1.4 });
  g.fillStyle = "#0E0E10";
  for (let i = 0; i < 5; i++) {
    const s = a + (i / 5) * 6.2832;
    g.beginPath();
    g.arc(x, y, r * 0.68, s + 0.17, s + 1.08);
    g.arc(x, y, r * 0.34, s + 0.95, s + 0.3, true);
    g.closePath();
    g.fill();
  }
  g.strokeStyle = line;
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(x, y, r * 0.2, 0, 7);
  g.stroke();
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.arc(x, y, r * 0.09, 0, 7);
  g.fill();
}

/** The clockwork colossus: a furnace somebody gave arms to. */
export const colossus: Draw = (g, m) => {
  // The machine has a beat rather than a breath: it settles in small steps.
  const beat = m.t * 1.4;
  const b = Math.sin(beat) * 0.7 + Math.sin(beat * 2) * 0.3;
  const y = b * 3 + m.recoil * 6;
  const lean = -m.recoil * 0.09 + m.strike * 0.1;
  const turn = m.t * 0.5 * (0.35 + 0.65 * m.hp) + m.strike * 1.6 - m.recoil;
  perch(g, 7.7);
  // Legs: columns with a knee.
  const leg = (x: number, light: number, line: string) => {
    cutLimb(g, limb([[x, 420 + y], [x + 16, 474 + y * 0.6], [x + 2, 532]], [40, 31, 36], 6), { light, line });
    cutPlate(g, shape([[x - 46, 556, 0], [x - 40, 522], [x + 6, 512], [x + 58, 528], [x + 74, 556, 0]]), { box: [x - 48, 508, x + 76, 560], tone: (u, v) => ball(x + 14, 548, 66, 40)(u, v) * light, angle: 0.05, line, rim: 1.5 });
    cutPlate(g, shape(arc(x + 18, 474 + y * 0.6, 26, 26, 0, 5.5, 8).map(([u, v]) => [u, v])), { box: [x - 10, 446, x + 46, 504], tone: (u, v) => ball(x + 18, 474, 27)(u, v) * light, line, gap: 3.2 });
  };
  leg(520, 0.7, "#9A958D");
  leg(376, 1, "#F2EDE3");
  g.save();
  g.translate(440, 440 + y);
  g.rotate(lean);
  g.translate(-440, -440);

  // Chimneys, and the breath of the furnace above them.
  for (const [x, h, i] of [[338, 128, 0], [378, 100, 1]] as const) {
    const cut = m.hp < 0.4 && i === 1;
    cutLimb(g, limb([[x, 230], [x - 6, cut ? 178 : h]], [17, 14], 6), { light: 0.85, line: "#CFC9BE", gap: 4.4 });
    if (!cut) cutPlate(g, shape([[x - 25, h - 8, 0], [x + 13, h - 8, 0], [x + 11, h + 8, 0], [x - 23, h + 8, 0]]), { box: [x - 26, h - 10, x + 14, h + 10], tone: ball(x, h, 24, 14), angle: 0, gap: 3, rim: 1.2 });
    g.strokeStyle = "#6B6760";
    g.lineCap = "round";
    for (let j = 0; j < 5; j++) {
      const f = (m.t * 0.12 + j / 5 + i * 0.37) % 1;
      g.globalAlpha = Math.sin(f * 3.14) * 0.7;
      g.lineWidth = 1 + 2.4 * Math.sin(f * 3.14);
      const px = x - 8 - f * 46 + Math.sin(f * 7 + j) * 9;
      const py = (cut ? 170 : h - 14) - f * 90;
      const rr = 7 + f * 17;
      g.beginPath();
      g.arc(px, py, rr, 2.4 + j, 5.6 + j);
      g.stroke();
      g.beginPath();
      g.arc(px + 5, py + 3, rr * 0.55, 2 + j, 4.9 + j);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // The far arm.
  const fe: P = [622 + m.strike * 26, 330 - m.strike * 20];
  const fh: P = [660 + m.strike * 40, 420 - m.strike * 84 + b * 3];
  cutLimb(g, limb([[556, 262], fe, fh], [32, 26, 27], 6), { light: 0.7, line: "#9A958D" });
  cog(g, fe[0], fe[1], 34, 11, -turn * 1.7, { light: 0.7, line: "#9A958D" });
  cutPlate(g, shape([[fh[0] - 32, fh[1] - 22], [fh[0] + 6, fh[1] - 34], [fh[0] + 44, fh[1] - 14], [fh[0] + 46, fh[1] + 30], [fh[0] + 4, fh[1] + 42], [fh[0] - 34, fh[1] + 24]]), { box: [fh[0] - 38, fh[1] - 38, fh[0] + 50, fh[1] + 46], tone: (u, v) => ball(fh[0] + 6, fh[1], 46)(u, v) * 0.75, line: "#9A958D" });
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 3;
  g.beginPath();
  for (const v of [-10, 6, 22]) (g.moveTo(fh[0] + 10, fh[1] + v), g.lineTo(fh[0] + 46, fh[1] + v));
  g.stroke();

  // The boiler.
  const trunk = shape([[316, 252], [340, 200], [420, 176], [504, 184], [566, 222], [584, 300], [566, 392], [520, 446], [438, 458], [356, 442], [316, 384], [302, 316]]);
  const vol = ball(458, 316, 150, 148);
  cutPlate(g, trunk, { box: [298, 172, 588, 462], tone: vol, angle: 0.08, gap: 4, rim: 2.2 });
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 3.4;
  g.beginPath();
  g.moveTo(306, 282);
  g.quadraticCurveTo(440, 250, 582, 288);
  g.moveTo(312, 402);
  g.quadraticCurveTo(440, 438, 562, 398);
  g.moveTo(368, 190);
  g.quadraticCurveTo(352, 226, 350, 264);
  g.stroke();
  rivets(g, [...arc(444, 430, 126, -156, 0.35, 2.8, 15), ...arc(438, 386, 122, 42, 0.35, 2.8, 13)], 2.8);

  // Its heart: a round door, bars, and the fire behind.
  const [hx, hy, hr] = [484, 344, 56];
  const heat = Math.max(0.35 + 0.12 * b, m.rage * 0.8, m.strike);
  cutPlate(g, shape(arc(hx, hy, hr + 15, hr + 15, 0, 5.76, 12).map(([u, v]) => [u, v])), { box: [hx - 74, hy - 74, hx + 74, hy + 74], tone: ball(hx, hy, hr + 18), angle: 0.8, gap: 3.4, rim: 1.8 });
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.arc(hx, hy, hr, 0, 7);
  g.fill();
  g.save();
  g.clip();
  const c = g.createRadialGradient(hx, hy + 26, 4, hx, hy + 10, hr * 1.1);
  c.addColorStop(0, "#FFE2BF");
  c.addColorStop(0.28, "#EE8A3A");
  c.addColorStop(0.72, "#7C1423");
  c.addColorStop(1, "#0E0E10");
  g.globalAlpha = 0.35 + heat * 0.65;
  g.fillStyle = c;
  g.fillRect(hx - hr, hy - hr, hr * 2, hr * 2);
  g.globalAlpha = 1;
  for (let i = 0; i < 7; i++) {
    const fx = hx - 42 + i * 14;
    const h = (26 + 20 * Math.sin(i * 2.1 + m.t * 2.3) + heat * 26) * (1 - Math.abs(i - 3) / 6);
    g.fillStyle = i % 2 ? "#F7B27C" : "#EE8A3A";
    g.beginPath();
    g.moveTo(fx - 9, hy + hr);
    g.quadraticCurveTo(fx - 8, hy + hr - h * 0.6, fx + Math.sin(m.t * 3 + i) * 5, hy + hr - h - 12);
    g.quadraticCurveTo(fx + 9, hy + hr - h * 0.5, fx + 9, hy + hr);
    g.fill();
  }
  g.restore();
  // The bars lift when it breathes out.
  g.save();
  g.beginPath();
  g.arc(hx, hy, hr, 0, 7);
  g.clip();
  g.translate(0, -m.strike * hr * 1.75);
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 11;
  g.beginPath();
  for (let i = 0; i < 5; i++) (g.moveTo(hx - 44 + i * 22, hy - hr), g.lineTo(hx - 44 + i * 22, hy + hr));
  g.moveTo(hx - hr, hy + 8);
  g.lineTo(hx + hr, hy + 8);
  g.stroke();
  g.strokeStyle = "#CFC9BE";
  g.lineWidth = 1.5;
  g.beginPath();
  for (let i = 0; i < 5; i++) (g.moveTo(hx - 40 + i * 22, hy - hr), g.lineTo(hx - 40 + i * 22, hy + hr));
  g.stroke();
  g.restore();
  rivets(g, arc(hx, hy, hr + 8, hr + 8, 0, 5.76, 12), 2.6);

  // An open flank where the wheels show.
  const flank = shape(arc(364, 340, 36, 50, 0, 5.6, 9).map(([u, v]) => [u, v]));
  g.fillStyle = "#0E0E10";
  g.fill(flank);
  g.strokeStyle = "#9A958D";
  g.lineWidth = 1.6;
  g.stroke(flank);
  g.save();
  g.clip(flank);
  cog(g, 352, 322, 29, 10, turn, { light: 0.9, line: "#CFC9BE" });
  cog(g, 384, 364, 24, 8, -turn * 1.25 + 0.3, { light: 0.9, line: "#CFC9BE" });
  cog(g, 344, 380, 17, 7, turn * 1.7, { light: 0.7, line: "#9A958D" });
  g.restore();

  // The head: a bell with one glass eye.
  g.save();
  // Sunk between the shoulders: it has no neck to turn, so the whole of it turns.
  g.translate(500, 212);
  g.rotate(Math.sin(m.t * 0.4) * 0.04 - m.recoil * 0.25 + m.strike * 0.12 + 0.06);
  g.scale(0.86, 0.86);
  const bell = shape([[-52, -12, 0], [-50, -52], [-28, -86], [12, -94], [48, -72], [62, -34], [66, -8, 0], [8, 2]]);
  cutPlate(g, bell, { box: [-54, -96, 68, 4], tone: ball(12, -40, 60, 58), angle: 0.05, gap: 3.6, rim: 1.9 });
  cutPlate(g, shape([[-58, -18, 0], [70, -14, 0], [72, 4, 0], [-58, 2, 0]]), { box: [-60, -20, 74, 6], tone: (u) => 0.25 + (u + 58) / 180, angle: 1.5, gap: 3.4, rim: 1.4 });
  rivets(g, [[-46, -8], [-24, -7], [-2, -6], [20, -6], [42, -5], [62, -4]], 2.4);
  // Spikes along the bell, lost one by one.
  thorns(g, [[-40, -68, 24], [-20, -88, 32], [6, -95, 40], [32, -84, 30], [52, -62, 20]].filter((_, i) => m.hp > [0.2, 0.8, 0, 0.6, 0.4][i]!).map(([u, v, h]) => ({ p: [u!, v!] as P, a: Math.atan2(v! + 30, u! - 6), h: h!, w: 7 })), "#CFC9BE");
  const ex = 32;
  const ey = -46;
  cutPlate(g, shape(arc(ex, ey, 25, 26, 0, 5.6, 9).map(([u, v]) => [u, v])), { box: [ex - 28, ey - 28, ex + 28, ey + 28], tone: ball(ex, ey, 27), gap: 3, rim: 1.6 });
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.arc(ex, ey, 17, 0, 7);
  g.fill();
  const eye = 0.55 + 0.45 * Math.max(m.rage, m.strike);
  const lens = g.createRadialGradient(ex + 2, ey, 1, ex + 2, ey, 16);
  lens.addColorStop(0, "#FFE2BF");
  lens.addColorStop(0.3, "#EE8A3A");
  lens.addColorStop(1, "#7C142300");
  g.globalAlpha = eye;
  g.fillStyle = lens;
  g.fillRect(ex - 16, ey - 16, 34, 32);
  g.globalAlpha = 1;
  g.fillStyle = "#0E0E10";
  g.fillRect(ex - 17, ey - 18, 34, 7 + m.rage * 5);
  if (m.hp < 0.5) {
    g.strokeStyle = "#F2EDE3";
    g.lineWidth = 1.1;
    g.beginPath();
    g.moveTo(ex - 13, ey - 6);
    g.lineTo(ex - 2, ey + 1);
    g.lineTo(ex + 4, ey - 5);
    g.lineTo(ex + 15, ey + 5);
    g.moveTo(ex - 2, ey + 1);
    g.lineTo(ex + 1, ey + 14);
    g.stroke();
  }
  g.restore();

  // The near arm, its wheel at the shoulder, a fist like an anvil.
  const ne: P = [300 - m.recoil * 14 + m.strike * 90, 392 - m.strike * 20];
  const nh: P = [340 - m.recoil * 30 + m.strike * 190, 484 - m.strike * 14 + b * 4];
  const arm = limb([[330, 270], ne, nh], [38, 30, 32], 6);
  cutLimb(g, arm, {});
  const pq = on(arm, 0.3);
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 8;
  g.beginPath();
  const pr = on(arm, 0.72, 0.7);
  g.moveTo(pq.x - 22, pq.y);
  g.lineTo(pr.x, pr.y);
  g.stroke();
  g.strokeStyle = "#F2EDE3";
  g.lineWidth = 3;
  g.stroke();
  cog(g, ne[0], ne[1], 40, 12, turn * 1.4 + 0.2);
  const f = (u: number, v: number): [number, number] => [nh[0] + u, nh[1] + v];
  const fist = shape([f(-46, -26), f(-10, -44), f(44, -32), f(62, 4), f(48, 42), f(-6, 50), f(-48, 30)]);
  cutPlate(g, fist, { box: [nh[0] - 52, nh[1] - 48, nh[0] + 66, nh[1] + 54], tone: ball(nh[0] + 8, nh[1] + 2, 60, 54), angle: 0.2, gap: 3.7, rim: 2 });
  thorns(g, [-16, 4, 24].map((v) => ({ p: [nh[0] + 56, nh[1] + v] as P, a: 0.1, h: 22, w: 7 })), "#CFC9BE");
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 3.4;
  g.beginPath();
  for (const v of [-14, 6, 25]) (g.moveTo(nh[0] + 12, nh[1] + v), g.lineTo(nh[0] + 58, nh[1] + v + 2));
  g.moveTo(nh[0] + 12, nh[1] - 30);
  g.lineTo(nh[0] + 12, nh[1] + 42);
  g.stroke();
  cog(g, 326, 262, 54, 15, -turn);

  const sites: [number, number, number, number][] = [[430, 296, 0.8, 34], [546, 256, 1, 26], [420, 416, 0.5, 30], [390, 226, 0.7, 26], [540, 416, 1.2, 24], [446, 222, 0.4, 22]];
  let hurt: P = [430, 296];
  sites.forEach(([u, v, a, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    hurt = [u, v];
    gash(g, u, v, a, len * (0.4 + 0.6 * o), Math.max(m.recoil, heat * 0.7), "#C4581E", "#FFE2BF");
  });
  g.restore();
  return { mouth: [mix(hx, hx + 26, m.strike), hy + y + 6], aim: 0.95, hurt: [hurt[0], hurt[1] + y] };
};
