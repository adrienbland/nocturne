import { blob, burin, curve, hatch, line, mirror, oval, pmix, rim, solid, tube, type Burin, type C, type P } from "../creatures/ink";
import { fold } from "./model";

/**
 * The figures behind the constellations. The atlases of the 18th century put instruments in the
 * southern sky (the clock, the compasses, the furnace…): these are the ones of a student. Each is
 * cut once in a square of 200, kept as a picture, and laid under the stars.
 */
const IVORY = "#F2EDE3";
const INK = "#131316";

export type FigureId = "book" | "tower" | "hourglass" | "key" | "sword" | "lantern" | "compasses" | "serpent" | "raven" | "quill" | "scales" | "flask" | "moth" | "lyre" | "crown" | "armillary" | "anvil" | "moon";

const box = (x: number, y: number, w: number, h: number): P[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];
const at = (pts: readonly C[]) => curve(pts, true, 3);
const run = (pts: readonly C[]) => curve(pts, false, 3);

/** A lit form: cuts across it, a bright edge towards the moon. */
function body(b: Burin, p: readonly P[], o: { angle?: number; gap?: number; reach?: number; w?: number; bend?: number; shade?: number } = {}) {
  solid(b, p, {
    fill: INK,
    light: { color: IVORY, angle: o.angle ?? 0.35, gap: o.gap ?? 3.4, reach: o.reach ?? 0.5, w: o.w ?? 1.25, bend: o.bend ?? 0, alpha: 0.75 },
    edge: IVORY,
    edgeA: 0.75,
    rim: IVORY,
    rimW: 1.7,
  });
  if (o.shade) hatch(b, p, { angle: (o.angle ?? 0.35) + 1.1, gap: 5, reach: o.shade, w: 0.7, from: "shade", color: IVORY, alpha: 0.5 });
}
const thin = (b: Burin, p: readonly P[], w = 1, a = 0.8, close = false) => line(b.g, p, IVORY, w, a, close);
/** A round rod between two points. */
const rod = (b: Burin, x1: number, y1: number, x2: number, y2: number, r: number, r2 = r) => {
  const a = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  body(b, [[x1 + c * r, y1 + s * r], [x2 + c * r2, y2 + s * r2], [x2 - c * r2, y2 - s * r2], [x1 - c * r, y1 - s * r]], { angle: a, gap: 3.6, reach: 0.55, w: 1 });
};

const DRAW: Record<FigureId, (b: Burin) => void> = {
  book(b) {
    // cover, then the block of pages, then the two pages that bow
    body(b, at([[-98, -40, 1], [98, -40, 1], [98, 62, 1], [10, 66, 1], [0, 74], [-10, 66, 1], [-98, 62, 1]]), { angle: 1.2, reach: 0.2 });
    for (const s of [-1, 1]) {
      for (let k = 3; k > 0; k--) body(b, at([[0, -34 + k * 2, 1], [s * 40, -52 + k * 3], [s * (90 + k * 1.5), -44 + k * 4, 1], [s * (90 + k * 1.5), 46 + k * 4, 1], [s * 40, 40 + k * 4], [0, 58 + k * 3, 1]]), { reach: 0 });
      body(b, at([[0, -36, 1], [s * 34, -56], [s * 90, -46, 1], [s * 90, 46, 1], [s * 34, 38], [0, 58, 1]]), { angle: 1.45, gap: 3.2, reach: s < 0 ? 0.2 : 0.42 });
      for (let k = 0; k < 8; k++) {
        const y = -34 + k * 10;
        const e = k === 7 ? 48 : k % 3 === 2 ? 66 : 78;
        thin(b, run([[s * 12, y + 3], [s * 36, y - 8], [s * e, y - 4 + (e - 78) * 0.04]]), k === 0 ? 2 : 1.1, 0.95);
      }
    }
    body(b, at([[4, -30, 1], [12, -34, 1], [15, 80, 1], [9, 72, 1], [3, 82, 1]]), { reach: 0.8, gap: 2.4 });
  },
  tower(b) {
    const wall = (x: number, y: number, w: number, h: number, n: number, flare = 0) => {
      const t = w / (2 * n - 1);
      const top: P[] = [];
      for (let i = 0; i < 2 * n - 1; i++) {
        const u = i % 2 ? y + 7 : y;
        top.push([x + i * t, u], [x + (i + 1) * t, u]);
      }
      body(b, [...top, [x + w, y + 18], [x + w - flare, y + 25], [x + w - flare + 1, y + h], [x + flare - 1, y + h], [x + flare, y + 25], [x, y + 18]], { angle: 0.06, gap: 3.6, reach: 0.42 });
      thin(b, [[x, y + 18], [x + w, y + 18]]);
    };
    // the hill
    body(b, at([[-100, 96, 1], [-78, 78], [-40, 70], [0, 72], [44, 68], [82, 80], [100, 96, 1]]), { angle: 1.1, reach: 0.5 });
    body(b, [[-20, -48], [0, -100], [20, -48]], { angle: 0.1, reach: 0.5, gap: 3 });
    wall(-84, 6, 34, 72, 3, 4);
    wall(52, 14, 32, 64, 3, 4);
    wall(-54, 26, 110, 48, 9);
    wall(-32, -50, 64, 128, 4, 6);
    for (const [x, y] of [[-2.5, -14], [-69, 40], [66, 46], [-2.5, 14]] as const) (b.g.fillStyle = IVORY), b.g.fillRect(x, y, 4, 13);
    body(b, at([[-13, 78, 1], [-13, 52], [0, 38, 1], [13, 52], [13, 78, 1]]), { angle: 1.57, gap: 4.4, reach: 1, w: 0.9 });
    thin(b, [[0, -100], [0, -112]], 1.4);
    body(b, at([[0, -112, 1], [22, -108], [12, -104], [22, -99], [0, -101, 1]]), { reach: 0.6, gap: 2.4 });
  },
  hourglass(b) {
    for (const x of [-46, 46]) rod(b, x, -76, x, 76, 4);
    const glass = mirror([[0, -76, 1], [34, -76, 1], [33, -46], [16, -16], [4, 0], [16, 16], [33, 46], [34, 76, 1], [0, 76, 1]]);
    body(b, at(glass), { angle: 0.25, reach: 0.22, gap: 4 });
    body(b, at([[-27, -38, 1], [0, -34], [27, -38, 1], [14, -16], [2, -2, 1], [-2, -2, 1], [-14, -16]]), { angle: 0, gap: 2.4, reach: 1, w: 1.5 });
    body(b, at([[-33, 74, 1], [-18, 58], [0, 40], [18, 58], [33, 74, 1]]), { angle: 0, gap: 2.4, reach: 1, w: 1.5 });
    thin(b, [[0, -2], [0, 42]], 1.4);
    for (const s of [-1, 1]) {
      body(b, box(-58, s * 82 - 6, 116, 12), { angle: 1.57, gap: 4, reach: 0.7 });
      body(b, box(-50, s * 94 - 5, 100, 10), { angle: 1.57, gap: 4, reach: 0.5 });
    }
  },
  key(b) {
    body(b, box(-6, -34, 12, 126), { angle: 0, gap: 3.6, reach: 0.6 });
    body(b, [[6, 44], [36, 44], [36, 58], [26, 58], [26, 64], [36, 64], [36, 84], [22, 84], [22, 76], [6, 76]], { reach: 0.5 });
    body(b, box(-12, -38, 24, 9), { angle: 1.57, reach: 0.8 });
    body(b, box(-10, -24, 20, 5), { angle: 1.57, reach: 0.8 });
    for (const [x, y] of [[0, -82], [-24, -56], [24, -56]] as const) {
      body(b, oval(x, y, 20), { reach: 0.6, bend: 0.12 });
      body(b, oval(x, y, 10), { reach: 0 });
    }
    body(b, oval(0, -62, 8), { reach: 1, gap: 2.4 });
  },
  sword(b) {
    body(b, [[-10, -40], [-7.5, 78], [0, 104], [7.5, 78], [10, -40]], { angle: 0.5, gap: 4, reach: 0.42 });
    thin(b, [[0, -38], [0, 86]], 1.3, 0.9);
    body(b, at([[-54, -34], [-46, -46], [-20, -46], [0, -52], [20, -46], [46, -46], [54, -34], [44, -40], [16, -36], [0, -34], [-16, -36], [-44, -40]]), { angle: 1.4, reach: 0.7 });
    rod(b, 0, -50, 0, -88, 6, 5);
    for (let k = 0; k < 6; k++) thin(b, [[-6, -54 - k * 6], [6, -58 - k * 6]], 1.6);
    body(b, oval(0, -96, 10), { reach: 0.7, bend: 0.15 });
  },
  lantern(b) {
    thin(b, oval(0, -86, 13), 3, 1, true);
    body(b, at([[-30, -48, 1], [-14, -62], [-6, -74, 1], [6, -74, 1], [14, -62], [30, -48, 1]]), { angle: 0.2, reach: 0.6 });
    body(b, box(-40, -48, 80, 8), { angle: 1.57, reach: 0.7 });
    body(b, [[-34, -40], [34, -40], [42, 60], [-42, 60]], { reach: 0 });
    // the light: rays from the flame, cut by the frame
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * 6.283;
      thin(b, [[Math.cos(a) * 15, 16 + Math.sin(a) * 20], [Math.cos(a) * (k % 2 ? 27 : 33), 14 + Math.sin(a) * (k % 2 ? 34 : 42)]], 1.1, 0.8);
    }
    body(b, at([[0, -16, 1], [10, 8], [9, 24], [0, 30], [-9, 24], [-10, 8]]), { angle: 0, gap: 2, reach: 1, w: 1.7 });
    body(b, box(-7, 32, 14, 28), { angle: 0, reach: 0.6 });
    for (const s of [-1, 1]) rod(b, s * 34, -40, s * 42, 60, 3);
    rod(b, 0, -40, 0, -22, 1.6);
    body(b, box(-50, 60, 100, 9), { angle: 1.57, reach: 0.7 });
    body(b, at([[-42, 69, 1], [42, 69, 1], [54, 86, 1], [-54, 86, 1]]), { angle: 1.4, reach: 0.5 });
  },
  compasses(b) {
    for (const s of [-1, 1]) {
      body(b, [[s * 2, -76], [s * 13, -70], [s * 50, 44], [s * 58, 98], [s * 40, 48]], { angle: 0.3 * s, reach: 0.55 });
      body(b, [[s * 38, 40], [s * 51, 36], [s * 53, 44], [s * 41, 48]], { reach: 0.8, gap: 2.4 });
    }
    const arc = (r: number) => Array.from({ length: 25 }, (_, i): P => [Math.sin(-0.78 + i * 0.065) * r, -70 + Math.cos(-0.78 + i * 0.065) * r]);
    thin(b, arc(92), 1.6, 1);
    thin(b, arc(100), 1.6, 1);
    arc(92).forEach((p, i) => thin(b, [p, arc(i % 6 === 0 ? 112 : 100)[i]!], 1.1));
    body(b, oval(0, -74, 14), { reach: 0.6, bend: 0.14 });
    body(b, oval(0, -74, 5), { reach: 0 });
    rod(b, 0, -88, 0, -102, 4);
  },
  serpent(b) {
    const t = tube([[78, 86, 0.4], [34, 92, 5], [-22, 84, 9], [-62, 58, 12], [-48, 26, 13], [4, 12, 13], [54, -6, 13], [66, -40, 12.5], [32, -66, 11], [-12, -58, 9], [-40, -52, 9]], 3);
    body(b, t.outline, { reach: 0 });
    // scales: rings that bow, on the lit side only
    for (let u = 0.04; u < 0.96; u += 0.0135) {
      const p = [-0.95, -0.4, 0.15].map((v, i) => t.at(u + i * 0.004, v));
      thin(b, run(p.map((q) => [q[0], q[1]] as C)), 1.2, 0.8);
    }
    const head = at([[-36, -62], [-54, -68], [-76, -60], [-92, -48], [-90, -42], [-70, -40], [-50, -42], [-36, -44]]);
    body(b, head, { angle: 0.7, reach: 0.45, gap: 2.6 });
    b.g.fillStyle = IVORY;
    b.g.beginPath();
    b.g.ellipse(-66, -57, 3.6, 2.1, -0.3, 0, 7);
    b.g.fill();
    thin(b, run([[-91, -45], [-101, -42], [-108, -47]]), 1.3);
    thin(b, run([[-101, -42], [-108, -37]]), 1.3);
  },
  raven(b) {
    // branch, tail, legs, body, wing, beak
    body(b, tube([[-90, 84, 5], [-30, 76, 7], [30, 82, 6], [94, 70, 3]], 3).outline, { angle: 1.2, reach: 0.6 });
    for (let k = 0; k < 4; k++) body(b, at([[36 + k * 3, 30 - k * 3, 1], [74 + k * 6, 62 + k * -5], [92 + k * 3, 96 - k * 9, 1], [80 + k * 4, 92 - k * 9, 1], [40, 46, 1]]), { angle: 0.85, gap: 3, reach: 0.5 });
    for (const x of [-10, 10]) rod(b, x, 46, x - 4, 76, 2.4);
    body(b, at([[-50, -44], [-34, -62], [-10, -60], [4, -40], [30, -16], [48, 20], [38, 50], [4, 58], [-26, 44], [-40, 14], [-44, -14], [-52, -30]]), { angle: 0.9, gap: 3.2, reach: 0.4, shade: 0.25 });
    // hackles
    for (let k = 0; k < 9; k++) thin(b, [[-44 + k * 1.5, -20 + k * 5], [-34 + k * 2, -8 + k * 5.5]], 1.3);
    const wing = at([[-14, -28], [8, -26], [30, -4], [52, 34], [72, 70, 1], [46, 58], [18, 40], [-6, 12], [-18, -12]]);
    body(b, wing, { angle: 0.82, gap: 5, reach: 0.25 });
    for (let k = 0; k < 7; k++) thin(b, run([[-10 + k * 6, -14 + k * 7], [14 + k * 6, 6 + k * 8], [34 + k * 6, 34 + k * 5.5]]), 1.4, 0.95);
    body(b, at([[-52, -48, 1], [-70, -52], [-94, -36, 1], [-72, -36], [-50, -32, 1]]), { angle: 0.2, gap: 2.4, reach: 0.45 });
    thin(b, run([[-90, -37], [-70, -42], [-50, -40]]), 1.1);
    b.g.fillStyle = IVORY;
    b.g.beginPath();
    b.g.arc(-40, -46, 3.4, 0, 7);
    b.g.fill();
  },
  quill(b) {
    const shaft = run([[-52, 84], [-20, 26], [18, -36], [70, -98]]);
    for (let i = 0; i < 74; i++) {
      const f = 0.3 + (i / 74) * 0.66;
      const q = f * (shaft.length - 1);
      const p = pmix(shaft[Math.floor(q)]!, shaft[Math.min(shaft.length - 1, Math.floor(q) + 1)]!, q % 1);
      const w = Math.sin(((f - 0.27) / 0.72) * Math.PI) ** 0.55;
      const torn = i % 17 === 9 ? 0.55 : 1;
      thin(b, run([[p[0], p[1]], [p[0] - 13 * w, p[1] - 12 * w], [p[0] - 20 * w * torn, p[1] - 30 * w * torn]]), 0.95, 0.8);
      thin(b, run([[p[0], p[1]], [p[0] + 15 * w, p[1] - 5 * w], [p[0] + 25 * w * torn, p[1] - 17 * w * torn]]), 0.95, 0.5);
    }
    thin(b, shaft, 3, 1);
    body(b, at([[-52, 60, 1], [-14, 60, 1], [-14, 66, 1], [-8, 74], [-6, 96, 1], [-62, 96, 1], [-60, 74], [-52, 66, 1]]), { angle: 0.1, reach: 0.5 });
    thin(b, run([[-2, 96], [30, 88], [58, 94], [90, 82]]), 1.3);
  },
  scales(b) {
    rod(b, 0, -80, 0, 84, 4.5);
    body(b, at([[-36, 96, 1], [-24, 86], [24, 86], [36, 96, 1]]), { angle: 1.5, reach: 0.7 });
    body(b, tube([[-78, -52, 2], [-40, -70, 4], [0, -66, 5], [40, -62, 4], [78, -72, 2]], 3).outline, { angle: 1.5, reach: 0.8, gap: 2.6 });
    body(b, oval(0, -86, 9), { reach: 0.7, bend: 0.14 });
    for (const [x, y, d] of [[-78, -52, 44], [78, -72, 34]] as const) {
      for (const s of [-24, 0, 24]) thin(b, [[x, y], [x + s, y + 72]], 1.1);
      body(b, at([[x - 30, y + 72, 1], [x + 30, y + 72, 1], [x + 17, y + 87], [x, y + 91], [x - 17, y + 87]]), { angle: 0.1, reach: 0.6, gap: 3 });
      if (d === 44) body(b, box(x - 16, y + 60, 32, 12), { angle: 1.57, reach: 0.8 });
      else body(b, oval(x, y + 62, 10), { reach: 0.7 });
    }
  },
  flask(b) {
    const glass = at(mirror([[0, -92, 1], [15, -92, 1], [12, -84], [12, -30], [40, 2], [56, 40], [42, 76], [0, 90]]));
    body(b, glass, { reach: 0.16, gap: 4 });
    body(b, at([[-53, 30, 1], [-26, 25], [0, 31], [26, 27], [53, 30, 1], [54, 46], [40, 74], [0, 86], [-40, 74], [-54, 46]]), { angle: 0, gap: 3, reach: 0.8, w: 1.4 });
    for (const [x, y, r] of [[-14, 14, 5], [8, 6, 3.5], [-2, -14, 3], [22, 16, 4], [3, -46, 2.5]] as const) thin(b, oval(x, y, r), 1.3, 1, true);
    body(b, at([[-11, -104, 1], [11, -104, 1], [9, -86, 1], [-9, -86, 1]]), { angle: 1.5, reach: 0.8 });
    thin(b, oval(0, 92, 40, 7), 1.6, 0.9, true);
  },
  moth(b) {
    for (const s of [-1, 1]) {
      const m = (p: readonly C[]): C[] => p.map(([x, y, c]) => [x * s, y, c] as C);
      const hind = at(m([[6, 4], [36, 6], [62, 28], [60, 60], [38, 74], [18, 56], [6, 26]]));
      body(b, hind, { angle: s > 0 ? 0.8 : 2.3, gap: 3, reach: 0.4 });
      for (let k = 0; k < 6; k++) thin(b, run(m([[8, 14 + k * 3], [24 + k * 3, 24 + k * 6], [60 - k * 7, 34 + k * 8]])), 1);
      const fore = at(m([[5, -14], [24, -48], [62, -76], [100, -78, 1], [96, -46], [84, -18], [52, 6], [20, 12]]));
      body(b, fore, { angle: s > 0 ? 0.5 : 2.6, gap: 3, reach: 0.34 });
      for (let k = 0; k < 7; k++) thin(b, run(m([[8, -10 + k * 2], [36 + k, -36 + k * 6], [96 - k * 6, -72 + k * 12]])), 1.1);
      thin(b, run(m([[84, -72], [80, -44], [66, -12]])), 2.2);
      body(b, oval(s * 56, -34, 10, 9), { reach: 0.8, gap: 2.2 });
      thin(b, oval(s * 56, -34, 5), 2, 1, true);
      const feeler = run(m([[3, -30], [14, -54], [34, -72]]));
      thin(b, feeler, 1.6);
      feeler.forEach((p, i) => i % 2 && i > 3 && thin(b, [p, [p[0] + s * 6, p[1] + 3]], 0.9));
    }
    body(b, at(mirror([[0, -34], [7, -28], [9, -10], [7, 14], [6, 44], [0, 62]])), { angle: 0, gap: 3, reach: 0.9, w: 1.6 });
  },
  lyre(b) {
    for (const s of [-1, 1])
      body(b, tube([[s * 14, 70, 7], [s * 48, 40, 8], [s * 46, -6, 6], [s * 30, -44, 5], [s * 44, -78, 5], [s * 66, -84, 3.5], [s * 66, -68, 1.5]], 3).outline, { angle: 0.4, reach: 0.55 });
    body(b, tube([[-52, -56, 3], [0, -58, 5], [52, -56, 3]], 3).outline, { angle: 1.5, reach: 0.8 });
    for (let k = -3; k <= 3; k++) {
      thin(b, [[k * 7, -56], [k * 5, 56]], 1.2, 1);
      body(b, oval(k * 7, -60, 2.5, 4), { reach: 0 });
    }
    body(b, at([[-30, 58, 1], [30, 58, 1], [24, 78], [0, 86], [-24, 78]]), { angle: 0.1, reach: 0.6 });
    body(b, at([[-36, 98, 1], [-22, 86], [22, 86], [36, 98, 1]]), { angle: 1.5, reach: 0.6 });
  },
  crown(b) {
    body(b, oval(0, 40, 74, 17), { reach: 0.2, angle: 1.5 });
    body(b, [[-74, 38], [-90, -34], [-52, 0], [-34, -56], [0, -8], [34, -56], [52, 0], [90, -34], [74, 38], [50, 51], [0, 57], [-50, 51]], { angle: 1.35, gap: 3.4, reach: 0.4 });
    body(b, run([[-76, 34], [-40, 48], [0, 52], [40, 48], [76, 34]]).concat(run([[80, 54], [40, 68], [0, 72], [-40, 68], [-80, 54]])), { angle: 1.57, gap: 4.4, reach: 0.8 });
    for (const [x, y] of [[-90, -40], [-34, -63], [34, -63], [90, -40], [0, -14]] as const) body(b, oval(x, y, 7), { reach: 0.8, gap: 2.2 });
    for (const x of [-46, 0, 46]) body(b, [[x, 50 - Math.abs(x) * 0.1], [x + 8, 60 - Math.abs(x) * 0.1], [x, 70 - Math.abs(x) * 0.1], [x - 8, 60 - Math.abs(x) * 0.1]], { reach: 0.9, gap: 2 });
  },
  armillary(b) {
    const ring = (rx: number, ry: number, turn: number, w: number) => {
      const o = oval(0, -14, rx, ry, turn, 60);
      const i = oval(0, -14, rx - w, Math.max(1, ry - w * (ry / rx + 0.25)), turn, 60);
      thin(b, o, 1.6, 1, true);
      thin(b, i, 1.2, 0.9, true);
      o.forEach((p, k) => k % 2 === 0 && thin(b, [p, i[k]!], 1, 0.75));
    };
    ring(78, 78, 0, 8);
    ring(74, 24, -0.4, 7);
    ring(74, 14, 0.32, 5);
    ring(26, 74, 0.32, 6);
    body(b, oval(0, -14, 15), { reach: 0.65, bend: 0.16 });
    rod(b, -26, 60, 26, -88, 1.8);
    body(b, at([[-8, 66, 1], [8, 66, 1], [6, 82], [30, 98, 1], [-30, 98, 1], [-6, 82]]), { angle: 0.1, reach: 0.6 });
  },
  anvil(b) {
    body(b, at([[-96, -28, 1], [-62, -38], [-34, -40, 1], [76, -40, 1], [76, -14, 1], [40, -8], [24, 10], [24, 34], [48, 48], [52, 62, 1], [-52, 62, 1], [-48, 48], [-24, 34], [-24, 10], [-44, -6], [-72, -14]]), { angle: 0.25, gap: 3.2, reach: 0.4 });
    thin(b, [[-34, -34], [76, -34]], 1.2);
    body(b, box(-60, 62, 120, 30), { angle: 1.57, gap: 5, reach: 0.6 });
    rod(b, -46, -58, 52, -88, 4.5);
    body(b, [[34, -104], [58, -111], [74, -64], [50, -57]], { angle: 1.2, reach: 0.6 });
    for (const [x, y] of [[-6, -52], [8, -60], [-20, -50], [-34, -72], [4, -74]] as const) thin(b, [[x, y], [x * 1.25, y * 1.1]], 1.6);
  },
  moon(b) {
    body(b, at([[24, -84], [-24, -74], [-62, -34], [-66, 16], [-36, 62], [14, 82], [62, 66], [20, 56], [-12, 24], [-18, -20], [-2, -58]]), { angle: 0.35, gap: 3, reach: 0.55, bend: 0.06, shade: 0.2 });
    for (const [x, y, r] of [[-44, -12, 7], [-34, 24, 5], [-6, 56, 6], [-26, -50, 5]] as const) thin(b, oval(x, y, r), 1.3, 1, true);
    for (const [x, y, r] of [[48, -34, 15], [74, 14, 9], [22, 6, 7]] as const) {
      const star = Array.from({ length: 16 }, (_, i): P => [x + Math.cos((i * Math.PI) / 8) * (i % 2 ? r * 0.32 : i % 4 ? r * 0.6 : r), y + Math.sin((i * Math.PI) / 8) * (i % 2 ? r * 0.32 : i % 4 ? r * 0.6 : r)]);
      body(b, star, { reach: 0.7, gap: 2 });
      rim(b, star, IVORY, 1.4);
    }
  },
};

/** What the name of a folder calls for. */
const HINTS: [RegExp, FigureId][] = [
  [/secur|crypt|chiffr|acces|password/, "key"],
  [/math|algebr|geometr|statist/, "compasses"],
  [/exam|annale|controle|partiel|droit/, "scales"],
  [/astro|ciel|espace|physique/, "armillary"],
  [/journal|journaux|daily|quotidien|agenda|calendr/, "hourglass"],
  [/homelab|serveur|server|infra|docker|reseau|network|admin/, "tower"],
  [/langue|language|anglais|english|allemand|espagnol|vocab/, "raven"],
  [/lab|chimie|science|\bia\b|modele|experien/, "flask"],
  [/log|dev|code|projet|project|forge|git|logiciel/, "anvil"],
  [/entrepris|travail|work|stage|alternan|metier|boulot/, "crown"],
  [/captur|inbox|idee|idea|vrac/, "moth"],
  [/lectur|livre|reading|article|ecrit/, "quill"],
  [/perso|musique|loisir|sante|sport/, "lyre"],
  [/jeu|game|rpg|quete/, "sword"],
  [/template|modele|ressourc|archive/, "lantern"],
  [/cours|ecole|school|etude|bloc|prosit|chapitre|semestre|module|unite/, "book"],
];
const ORDER: FigureId[] = ["serpent", "raven", "moon", "lantern", "sword", "moth", "key", "lyre", "armillary", "quill", "flask", "crown", "compasses", "hourglass", "scales", "anvil", "tower", "book"];

/** One figure for each region, no two alike while there are enough of them. */
export function chooseFigures(regions: { path: string; folders: string[]; seed: number }[]): FigureId[] {
  const taken = new Set<FigureId>();
  const out = new Array<FigureId | null>(regions.length).fill(null);
  const words = (s: string) => fold(s).replace(/[_/.-]+/g, " ");
  const claim = (i: number, text: string) => {
    if (out[i]) return;
    const f = HINTS.find(([re, id]) => !taken.has(id) && re.test(text))?.[1];
    if (f) taken.add((out[i] = f));
  };
  regions.forEach((r, i) => claim(i, words(r.path.slice(r.path.lastIndexOf("/") + 1))));
  regions.forEach((r, i) => r.path && claim(i, words(`${r.path} ${r.folders.join(" ")}`)));
  return out.map((f, i) => {
    if (f) return f;
    const start = Math.floor(regions[i]!.seed * ORDER.length);
    const free = ORDER.map((_, k) => ORDER[(start + k) % ORDER.length]!).find((x) => !taken.has(x)) ?? ORDER[start]!;
    taken.add(free);
    return free;
  });
}

const SIZE = 620;
const pictures = new Map<string, HTMLCanvasElement>();
/** The figure as a picture (a square of 230 units around its centre). */
export function figure(id: FigureId, close = false): HTMLCanvasElement {
  // Seen from close, cut again on a larger plate: an engraving is never blurred.
  const key = `${id}/${close}`;
  let c = pictures.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  const size = close ? SIZE * 2 : SIZE;
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const k = size / FIGURE_BOX;
  g.setTransform(k, 0, 0, k, size / 2, size / 2);
  DRAW[id](burin(g, -2.3, k));
  if (close) for (const old of [...pictures.keys()].filter((n) => n.endsWith("/true")).slice(0, -3)) pictures.delete(old);
  pictures.set(key, c);
  return c;
}
export const FIGURE_BOX = 236;
export const FIGURES = Object.keys(DRAW) as FigureId[];
