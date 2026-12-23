import { cutLimb, gash, limb, on, web, type P } from "../ink";
import { belly, claws, crest, dragonHead, scales } from "./dragon";
import { blend, GROUND, mix, open, type Draw } from "./types";
import { perch } from "./ground";

/** The wyvern: two legs, two wings, a neck like a question. */
export const wyvern: Draw = (g, m) => {
  const b = Math.sin(m.t * 1.15);
  const s = Math.sin(m.t * 0.73 + 1);
  const calm: P[] = [
    [96, 470 + s * 5],
    [70, 520 + s * 3],
    [130, 548],
    [216, 520],
    [290, 452],
    [376, 384 + b * 1.5],
    [462, 330 - b * 3],
    [530, 262 - b * 3],
    [560, 188 - b * 2 + s * 2],
    [606, 142 + s * 3],
    [664, 146 + s * 4],
  ];
  const back = blend(calm, [[90, 440], [60, 500], [120, 545], [210, 520], [284, 458], [360, 396], [430, 330], [476, 250], [480, 170], [512, 112], [570, 92]], m.recoil);
  const spine = blend(back, [[80, 440], [54, 500], [118, 545], [208, 512], [288, 440], [380, 376], [474, 330], [556, 286], [620, 262], [676, 290], [716, 344]], m.strike);
  const r = [1.5, 6, 12, 22, 38, 54 + b * 1.2, 58 + b * 2.6, 40 + b, 29, 24, 20];
  const body = limb(spine, r, 6);
  const sh = on(body, 0.6, -0.3);
  const lift = b * 6 + m.recoil * -46 + m.strike * 16;

  // Behind everything: the far wing, dimmer.
  const fw: P = [mix(600, 560, m.recoil), 66 - lift];
  const far: P[] = [[770 - m.recoil * 40, 20 - lift * 1.3], [822 - m.recoil * 40, 118 - lift], [752 - m.recoil * 30, 196 - lift * 0.6], [560, 296]];
  web(g, fw, far, { line: "#6B6760", fill: "#120E10", edge: "#6B1220", light: 0.7, vein: 12, sag: 0.26 });
  for (const p of far.slice(0, 3)) cutLimb(g, limb([fw, [(fw[0] + p[0]) / 2 + 6, (fw[1] + p[1]) / 2 - 12], p], [6, 4, 1], 8), { line: "#858078", light: 0.8, gapInk: 3 });
  cutLimb(g, limb([[sh.x + 20, sh.y], [548, 172 - lift * 0.5], fw], [17, 11, 7], 8), { line: "#858078", light: 0.8 });

  // The far leg.
  cutLimb(g, limb([[430, 408], [494, 452], [474, 512], [488, GROUND - 14]], [20, 25, 11, 10]), { line: "#858078", light: 0.75 });
  claws(g, 494, GROUND - 2, 34, 0.75);
  perch(g, 0.3);

  const fire = Math.max(m.strike, m.rage * 0.3);
  cutLimb(g, body, { gap: 3.7, glow: m.strike > 0.05 ? { from: 0.97 - m.strike * 0.42, to: 1, color: "#EE8A3A" } : undefined });
  scales(g, body, 0.38, 0.9, 13);
  belly(g, body, 0.34, 0.97, 12);
  crest(g, body, 0.06, 0.95, 26, (f) => 8 + 17 * Math.sin(Math.min(1, f * 1.15) * Math.PI) ** 0.8);

  const head = body.k[body.k.length - 1]!;
  const a = mix(mix(0.34 + s * 0.03, -0.3, m.recoil), 0.78, m.strike);
  const h = dragonHead(g, head.x - 4, head.y, a, 142, { jaw: Math.max(m.strike, m.recoil * 0.8, m.rage * 0.35 + (m.rage ? 0.05 * b : 0)), rage: m.rage, fire: m.strike, broken: m.hp < 0.5 ? (m.hp < 0.2 ? 2 : 1) : 0 });

  // The near leg.
  cutLimb(g, limb([[340, 384], [404, 456], [368, 520], [384, GROUND - 10]], [22, 33, 14, 11]), {});
  claws(g, 390, GROUND + 4, 42);

  // The near wing, over the back.
  const wr: P = [mix(300, 330, m.recoil), 64 - lift];
  const tips: P[] = [[78, 18 - lift * 1.6], [22, 150 - lift * 1.4], [66, 286 - lift], [178, 372 - lift * 0.5], [318, 402]];
  const torn: [number, number, number][] = [];
  if (m.hp < 0.72) torn.push([1, 0.66, 17]);
  if (m.hp < 0.45) torn.push([2, 0.52, 14], [0, 0.74, 13]);
  if (m.hp < 0.2) torn.push([2, 0.82, 20], [3, 0.7, 13]);
  web(g, wr, tips, { fill: "#1C0F13", edge: "#D7263D", torn });
  for (const p of tips.slice(0, 4)) cutLimb(g, limb([wr, [(wr[0] + p[0]) / 2, (wr[1] + p[1]) / 2 - 16], p], [8, 5.5, 1.2], 8), { gapInk: 3 });
  cutLimb(g, limb([[sh.x - 6, sh.y + 12], [mix(392, 400, m.recoil), 196 - lift * 0.5], wr], [12, 19, 9.5], 7), {});
  crest(g, limb([[wr[0], wr[1]], [wr[0] + 14, wr[1] - 26]], [6, 1]), 0, 0.2, 2, () => 22, 1, "#F2EDE3");

  const sites: [number, number, number, number][] = [
    [0.56, 0.1, 0.9, 32],
    [0.47, -0.25, 1.2, 30],
    [0.73, 0.05, 1.1, 24],
    [0.36, 0, 0.8, 24],
    [0.63, 0.45, 0.5, 26],
    [0.85, -0.05, 1.3, 19],
  ];
  let hurt: P = [on(body, 0.56).x, on(body, 0.56).y];
  sites.forEach(([f, u, an, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    const q = on(body, f, u);
    hurt = [q.x, q.y];
    gash(g, q.x, q.y, Math.atan2(q.ty, q.tx) + an, len * (0.4 + 0.6 * o), Math.max(m.recoil, fire * 0.5));
  });
  return { mouth: h.mouth, aim: a + 0.12, hurt };
};
