import { cutLimb, gash, limb, on, rnd, thorns, type P } from "../ink";
import { belly, claws, crest, dragonHead, scales } from "./dragon";
import { perch } from "./ground";
import { GROUND, mix, open, type Draw } from "./types";

/** Where each head looks out from, back to front; the leader comes last. [shoulder, knee of the neck, nape, head's angle, size] */
const HEADS: [P, P, P, number, number, number][] = [
  [[470, 330], [500, 170], [452, 76], -0.35, 84, 0.62],
  [[520, 330], [600, 200], [640, 92], -0.18, 88, 0.72],
  [[440, 340], [392, 210], [352, 150], 0.1, 88, 1],
  [[540, 360], [650, 280], [716, 216], 0.12, 96, 1],
  [[500, 350], [560, 226], [544, 158], 0.28, 118, 1],
];
/** The order they fall in. */
const FALL = [0, 2, 1, 3];

/** The hydra: five heads on one bad temper. A neck is cut each time a fifth of it is gone. */
export const hydra: Draw = (g, m) => {
  const b = Math.sin(m.t * 1.02);
  const dy = b * 2.6;
  // Tail and body, a heavy lizard.
  const body = limb([[60, 430 + b * 4], [44, 510], [104, 550], [190, 520], [272, 446], [372, 398 - dy * 0.5], [470, 384 - dy], [548, 372 - dy], [590, 360 - dy]], [1.5, 8, 16, 28, 50, 72 + b, 80 + b * 2, 60, 28], 7);

  cutLimb(g, limb([[540, 410], [600, 452], [582, 516], [598, GROUND - 12]], [30, 29, 14, 13]), { line: "#858078", light: 0.8 });
  claws(g, 606, GROUND - 2, 42, 0.75);
  cutLimb(g, limb([[300, 430], [254, 474], [280, 520], [268, GROUND - 12]], [30, 27, 13, 12]), { line: "#858078", light: 0.7 });
  claws(g, 276, GROUND - 2, 38, 0.7);
  perch(g, 1.7);

  let mouth: P = [700, 200];
  let aim = 0.6;
  let hurt: P = [470, 380];
  const neck = (i: number) => {
    const [a, k, h, ang, size, light] = HEADS[i]!;
    const order = FALL.indexOf(i);
    // The leader never falls: it is the last thing left.
    const cut = order < 0 ? 0 : open(m.hp, order, 5);
    const lead = i === 4;
    const sway = Math.sin(m.t * (0.62 + i * 0.11) + i * 1.9);
    const st = m.strike * (lead ? 1 : i === 3 ? 0.75 : 0.3);
    const line = light < 0.9 ? "#8F8A82" : "#F2EDE3";
    const knee: P = [k[0] + sway * 5 - m.recoil * 46 + st * 56, k[1] + b * 2 + m.recoil * 12 + st * 46];
    const nape: P = [h[0] + sway * 11 - m.recoil * 84 + st * (lead ? 122 : 40), h[1] + Math.cos(m.t * 0.8 + i) * 5 - m.recoil * 16 + st * (lead ? 150 : 74)];
    const top = i < 2 ? 17 : 21;
    if (cut >= 0.5) {
      // A stump, still smoking.
      const p: P = [mix(a[0], knee[0], 0.62) + sway * 2, mix(a[1], knee[1], 0.62)];
      const l = limb([a, [mix(a[0], p[0], 0.5) + 5, mix(a[1], p[1], 0.5)], p], [top + 15, top + 9, top + 6], 5);
      cutLimb(g, l, { line, light });
      scales(g, l, 0.1, 0.85, 11);
      const e = l.k[l.k.length - 1]!;
      const an = Math.atan2(e.ty, e.tx);
      g.save();
      g.translate(e.x, e.y);
      g.rotate(an);
      g.fillStyle = "#0E0E10";
      g.fillRect(-1, -e.r - 3, e.r + 6, e.r * 2 + 6);
      thorns(g, Array.from({ length: 7 }, (_, j) => ({ p: [-6, -e.r + 3 + (j * (e.r * 2 - 6)) / 6] as P, a: (rnd(i * 9 + j) - 0.5) * 0.5, h: 10 + 12 * rnd(i * 5 + j), w: 4.4 })), light < 0.9 ? "#6B6760" : "#CFC9BE");
      g.beginPath();
      g.ellipse(-3, 0, 6.5, e.r * 0.86, 0, 0, 7);
      g.fillStyle = "#4A0F18";
      g.fill();
      g.strokeStyle = "#D7263D";
      g.lineWidth = 2;
      g.stroke();
      g.restore();
      hurt = [e.x, e.y];
      return;
    }
    const l = limb([a, knee, nape, [nape[0] + 34 + st * 12, nape[1] + 2 + st * 30]], [top + 15, top + 5, top, top - 3], 5);
    cutLimb(g, l, { line, light, glow: lead && st > 0.05 ? { from: 1 - st * 0.55, to: 1, color: "#EE8A3A" } : undefined });
    scales(g, l, 0.12, 0.9, 11);
    belly(g, l, 0.05, 0.95, 11);
    crest(g, l, 0.2, 0.92, 9, (f) => 7 + 7 * f, -1, light < 0.9 ? "#6B6760" : "#CFC9BE");
    const e = l.k[l.k.length - 1]!;
    const an = ang + sway * 0.06 - m.recoil * 0.5 + st * 0.62;
    const r = dragonHead(g, e.x - 2, e.y, an, size, { jaw: Math.max(st, m.recoil * 0.8, (i % 2 ? 0.34 : 0.16) + m.rage * 0.35), rage: m.rage, fire: lead ? st : 0, light, style: "hydra" });
    if (lead) ((mouth = r.mouth), (aim = an + 0.1));
  };
  neck(0);
  neck(1);
  neck(2);

  cutLimb(g, body, { gap: 3.8 });
  scales(g, body, 0.2, 0.96, 15);
  belly(g, body, 0.3, 0.97, 14);
  crest(g, body, 0.05, 0.7, 20, (f) => 9 + 19 * Math.sin(f * 2.9));
  neck(3);
  neck(4);

  // The near legs carry the weight.
  cutLimb(g, limb([[318, 408], [368, 474], [330, 524], [344, GROUND - 8]], [26, 38, 17, 14]), {});
  claws(g, 352, GROUND + 6, 48);
  cutLimb(g, limb([[474, 396], [440, 468], [470, 522], [464, GROUND - 8]], [26, 34, 17, 14]), {});
  claws(g, 474, GROUND + 6, 48);

  ([[0.62, 0.05, 1, 32], [0.47, -0.1, 0.8, 28], [0.78, 0.35, 1.3, 26]] as const).forEach(([f, u, a, len], i) => {
    const o = open(m.hp, i, 3);
    if (o <= 0) return;
    const q = on(body, f, u);
    gash(g, q.x, q.y, Math.atan2(q.ty, q.tx) + a, len * (0.4 + 0.6 * o), Math.max(m.recoil, m.strike * 0.5));
    if (!FALL.some((_, j) => open(m.hp, j, 5) >= 0.5)) hurt = [q.x, q.y];
  });
  return { mouth, aim, hurt };
};
