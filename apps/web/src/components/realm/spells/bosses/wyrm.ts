import { ball, cutLimb, cutPlate, gash, limb, on, shape, type Limb, type P } from "../ink";
import { belly, crest, dragonHead, scales } from "./dragon";
import { perch } from "./ground";
import { blend, GROUND, mix, open, type Draw } from "./types";

/** A broken column, fluted: what the wyrm has wound itself around. */
function column(g: CanvasRenderingContext2D) {
  const p = shape([[392, 96, 0], [410, 70], [438, 92, 0], [462, 60, 0], [486, 84], [508, 74, 0], [512, GROUND, 0], [388, GROUND, 0]]);
  cutPlate(g, p, { box: [384, 56, 516, GROUND], angle: Math.PI / 2, gap: 9, tone: (x, y) => (0.62 - Math.abs(x - 486) / 74) * (0.75 + 0.25 * Math.sin(y * 0.05 + x)), line: "#9A958D", fill: "#111114", rim: 1.2 });
  for (const [y, h, d] of [[GROUND - 24, 28, 14], [GROUND - 42, 16, 7]] as const)
    cutPlate(g, shape([[388 - d, y, 0], [512 + d, y, 0], [512 + d, y + h, 0], [388 - d, y + h, 0]]), { box: [370, y, 530, y + h], angle: 0, gap: 3.6, tone: ball(470, y + 6, 70, 22), line: "#9A958D", rim: 1.2 });
}

/** The wyrm: no wings, no legs, endless patience. */
export const wyrm: Draw = (g, m) => {
  const b = Math.sin(m.t * 0.95);
  const s = Math.sin(m.t * 0.61 + 2);
  perch(g, 4.2);
  const R = 34 + b * 0.8;
  const cut = (l: Limb, light = 1, line = "#F2EDE3") => {
    cutLimb(g, l, { light, line, gap: 3.7 });
    scales(g, l, 0.02, 0.98, 14);
  };
  // The half of each turn that passes behind the stone.
  cut(limb([[352, 500], [440, 520], [548, 474]], [R - 6, R - 8, R - 6], 6), 0.55, "#858078");
  cut(limb([[346, 374], [440, 392], [552, 344]], [R - 4, R - 7, R - 4], 6), 0.55, "#858078");
  cut(limb([[356, 246], [440, 262], [540, 214]], [R - 8, R - 11, R - 8], 6), 0.55, "#858078");
  column(g);

  // The tail trails on the ground, then the turns come round the front.
  const tail = limb([[720, 470 + s * 8], [776, 512 + s * 3], [736, 546], [640, 548], [540, 540], [420, 532], [346, 500], [352, 470]], [1.5, 7, 12, 18, 24, 30, R - 2, R - 6], 6);
  cut(tail);
  belly(g, tail, 0.45, 0.98, 12);
  crest(g, tail, 0.05, 0.85, 20, (f) => 8 + 8 * f, 1);
  const first = limb([[560, 486], [566, 452], [470, 424], [368, 412], [334, 380], [348, 352]], [R - 8, R, R + 2, R, R - 2, R - 7], 6);
  cut(first);
  belly(g, first, 0.12, 0.92, 13, "#0E0E10", 1);
  crest(g, first, 0.16, 0.86, 9, () => 15, 1);
  const calm: P[] = [[556, 352], [566, 316], [476, 292], [374, 280], [336, 242], [366, 190], [440, 150 - b * 2], [530, 112 - b * 3 + s * 3], [612, 110 + s * 4], [672, 146 + s * 4]];
  const back = blend(calm, [[556, 352], [566, 316], [476, 294], [372, 284], [322, 240], [326, 176], [372, 116], [448, 70], [530, 60], [594, 78]], m.recoil);
  const second = limb(blend(back, [[556, 352], [566, 316], [476, 292], [374, 278], [340, 234], [380, 176], [470, 146], [580, 160], [656, 214], [694, 288]], m.strike), [R - 10, R - 1, R + 1, R, R - 1, R - 3, R - 5, R - 7, 24, 20], 6);
  cutLimb(g, second, { gap: 3.6, glow: m.strike > 0.05 ? { from: 0.97 - m.strike * 0.42, to: 1, color: "#EE8A3A" } : undefined });
  scales(g, second, 0.04, 0.95, 13);
  belly(g, second, 0.08, 0.97, 12);
  // A mane rather than thorns: long, thin, laid back.
  crest(g, second, 0.42, 0.97, 24, (f) => 20 + 16 * Math.sin(f * 3) + 4 * Math.sin(m.t * 1.3 + f * 9), -1, "#D7263D");
  crest(g, second, 0.1, 0.5, 9, () => 15, 1);

  const e = second.k[second.k.length - 1]!;
  const a = mix(mix(0.4 + s * 0.04, -0.2, m.recoil), 0.86, m.strike);
  const h = dragonHead(g, e.x - 4, e.y, a, 138, { jaw: Math.max(m.strike, m.recoil * 0.75, m.rage * 0.35), rage: m.rage, fire: m.strike, broken: m.hp < 0.5 ? (m.hp < 0.2 ? 2 : 1) : 0, style: "wyrm" });

  let hurt: P = [476, 292];
  const sites: [Limb, number, number, number, number][] = [
    [second, 0.24, 0, 1.1, 27],
    [first, 0.5, -0.1, 1, 27],
    [second, 0.68, 0.1, 1.2, 23],
    [tail, 0.62, 0, 0.9, 22],
    [second, 0.47, 0.1, 1, 24],
    [first, 0.24, 0.2, 1.1, 20],
  ];
  sites.forEach(([l, f, u, an, len], i) => {
    const o = open(m.hp, i, sites.length);
    if (o <= 0) return;
    const q = on(l, f, u);
    hurt = [q.x, q.y];
    gash(g, q.x, q.y, Math.atan2(q.ty, q.tx) + an, len * (0.4 + 0.6 * o), Math.max(m.recoil, m.strike * 0.5));
  });
  return { mouth: h.mouth, aim: a + 0.1, hurt };
};
