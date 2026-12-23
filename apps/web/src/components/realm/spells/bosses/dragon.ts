import { ball, cutLimb, cutPlate, limb, on, polar, rnd, shape, thorns, type Knot, type Limb, type P } from "../ink";

/** What the dragons share: the head, the claws, the crest. Drawn looking right. */

export interface Skull {
  /** 0 shut, 1 wide open. */
  jaw: number;
  rage: number;
  eye?: string;
  /** Light of the fire in the throat, 0 to 1. */
  fire?: number;
  fireColor?: string;
  light?: number;
  /** Broken horns, 0 to 2. */
  broken?: number;
  style?: "wyvern" | "wyrm" | "hydra";
}

/** A dragon's head, `size` long, its neck joint at (x, y). Returns where the mouth is. */
export function dragonHead(g: CanvasRenderingContext2D, x: number, y: number, a: number, size: number, { jaw, rage, eye = "#D7263D", fire = 0, fireColor = "#EE8A3A", light = 1, broken = 0, style = "wyvern" }: Skull): { mouth: P; eye: P } {
  const k = size / 110;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  const line = light < 1 ? "#9A958D" : "#F2EDE3";
  const horn = (pts: P[], r: number[], cutAt: number, dim = 1) => {
    const l = limb(pts.slice(0, cutAt), r.slice(0, cutAt), 4);
    cutLimb(g, l, { gap: 3.4, bow: 0.5, light: dim * light, line, gapInk: 4 });
    if (cutAt < pts.length) {
      const e = l.k[l.k.length - 1]!;
      g.fillStyle = line;
      g.beginPath();
      for (let i = 0; i < 5; i++) {
        const u = -1 + i / 2;
        const j = i % 2 ? 5 : 0;
        g[i ? "lineTo" : "moveTo"](e.x - e.ty * e.r * u + e.tx * j, e.y + e.tx * e.r * u + e.ty * j);
      }
      g.fill();
    }
  };
  // Far horn, then the lower jaw behind the skull.
  if (style === "wyrm") {
    horn([[8, -16], [-14, -40], [-20, -66], [-8, -88]], [6, 5, 3.4, 0.8], broken > 1 ? 3 : 4, 0.6);
  } else horn([[14, -20], [-16, -36], [-46, -44], [-74, -38]], [7, 6, 4, 0.8], broken > 1 ? 3 : 4, 0.6);

  const open = jaw * 0.62;
  g.save();
  g.translate(12, 8);
  g.rotate(open);
  // The tongue and the lower teeth.
  if (jaw > 0.12) {
    const curl = Math.sin(jaw * 3) * 4;
    g.strokeStyle = "#7C1423";
    g.lineWidth = 5;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(14, -1);
    g.quadraticCurveTo(44, -8 - curl, 74, -3 - open * 14);
    g.stroke();
  }
  const low: { p: P; a: number; h: number; w: number; bend?: number }[] = [];
  for (let i = 0; i < 6; i++) low.push({ p: [30 + i * 9.4, 2.5 - (i > 4 ? 1.5 : 0)], a: -Math.PI / 2 - 0.12, h: i === 5 ? 12 : 4.5 + 3 * rnd(i + 3), w: i === 5 ? 2.7 : 1.9, bend: -0.12 });
  thorns(g, low, line);
  const mandible = shape([[-16, -4], [6, 4], [34, 2.5], [70, 1], [82, -6], [86, 2, 0], [74, 13], [48, 14], [26, 20], [6, 22], [-12, 12]]);
  cutPlate(g, mandible, { box: [-16, -8, 88, 24], tone: (u, v) => (0.55 - Math.abs(v - 5) / 16) * light * (u > 10 ? 1 : 0.5), angle: 0.05, gap: 3.1, line, rim: 0.7, turned: a + open });
  // Thorns under the chin.
  thorns(g, [[10, 20, 11], [27, 18, 8], [46, 13.5, 6]].map(([u, v, h]) => ({ p: [u!, v!] as P, a: 2.2, h: h!, w: 3, bend: 0.3 })), "#CFC9BE");
  g.restore();

  // The throat, seen when the jaw drops.
  if (jaw > 0.1) {
    g.fillStyle = fire > 0.05 ? fireColor : "#4A0F18";
    g.globalAlpha = fire > 0.05 ? 0.35 + fire * 0.65 : 1;
    g.beginPath();
    g.moveTo(10, 4);
    g.lineTo(54, 2);
    g.quadraticCurveTo(30, 14 + open * 22, 12 + Math.cos(open) * 24, 8 + Math.sin(open) * 24);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }
  // Upper teeth hang before the skull's lip.
  const up: { p: P; a: number; h: number; w: number; bend?: number }[] = [];
  for (let i = 0; i < 8; i++) up.push({ p: [31 + i * 8.6, 4.4 - i * 0.3], a: Math.PI / 2 + 0.1, h: i === 6 ? 15 : i === 2 ? 10 : 4 + 3 * rnd(i), w: i === 6 ? 3.1 : i === 2 ? 2.7 : 2, bend: 0.16 });
  thorns(g, up, line);

  // The skull: cheek, brow, bridge, nostril, beak.
  const skull =
    style === "wyrm"
      ? shape([[-20, -14], [-6, -27], [20, -31], [36, -27], [50, -17], [74, -15], [90, -21], [102, -13], [106, 2, 0], [94, 7], [76, 4], [52, 5], [30, 5], [10, 14], [-14, 16]])
      : style === "hydra"
        ? shape([[-20, -13], [-4, -24], [18, -28], [40, -22], [64, -15], [86, -13], [99, -6], [100, 4, 0], [82, 6], [58, 4], [32, 5], [8, 15], [-14, 15]])
        : shape([[-20, -15], [-8, -28], [16, -34], [37, -31], [47, -20], [70, -17], [88, -20], [103, -9], [109, 9, 0], [97, 5], [78, 4], [54, 5], [31, 5], [11, 15], [-13, 17]]);
  const cheek = ball(4, -6, 34, 26);
  const snout = ball(66, -8, 52, 20, 0.06);
  cutPlate(g, skull, { box: [-22, -36, 110, 18], tone: (u, v) => Math.max(cheek(u, v), snout(u, v) * 0.92) * light, angle: -0.95, gap: 2.9, line, rim: 1.1, turned: a });
  // Drawn by hand over the ribbons: the brow, the lip, the jaw's muscle, the nostril.
  g.strokeStyle = "#0E0E10";
  g.lineCap = "round";
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(12, 6);
  g.quadraticCurveTo(26, -4, 24, -14);
  g.moveTo(48, -14);
  g.quadraticCurveTo(68, -9, 84, -11);
  g.stroke();
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.ellipse(93, -9, 5.2, 2.4, 0.5, 0, 7);
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(86, -15);
  g.quadraticCurveTo(95, -17, 100, -9);
  g.moveTo(30, 4.4);
  g.quadraticCurveTo(62, 1.4, 96, 5);
  g.stroke();

  // The eye, sunk under its brow.
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.moveTo(24, -15);
  g.quadraticCurveTo(36, -28, 52, -14);
  g.quadraticCurveTo(38, -7, 24, -15);
  g.fill();
  const hot = 0.5 + rage * 0.5;
  if (rage > 0.02 || fire > 0.05) {
    const r = 13 + 9 * Math.max(rage, fire);
    const glow = g.createRadialGradient(38, -16, 1, 38, -16, r);
    glow.addColorStop(0, eye);
    glow.addColorStop(1, `${eye}00`);
    g.globalAlpha = 0.35 * hot;
    g.fillStyle = glow;
    g.fillRect(38 - r, -16 - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }
  g.fillStyle = eye;
  g.beginPath();
  g.moveTo(28, -15.4);
  g.quadraticCurveTo(37, -23 + (1 - hot) * 2.5, 48, -13.6);
  g.quadraticCurveTo(38, -9.6, 28, -15.4);
  g.fill();
  g.fillStyle = "#FFE2BF";
  g.beginPath();
  g.ellipse(39.4, -15.2, 1.2, 3.4, 0.15, 0, 7);
  g.fill();
  // The brow falls over it: the angrier, the lower.
  g.fillStyle = "#141417";
  g.strokeStyle = line;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(16, -26);
  g.quadraticCurveTo(34, -29, 53, -16 + rage * 2);
  g.quadraticCurveTo(38, -21 + rage * 2.4, 20, -19 + rage);
  g.closePath();
  g.fill();
  g.stroke();

  // The near horn, and the frill of the cheek.
  if (style === "wyrm") {
    horn([[2, -20], [-22, -42], [-30, -72], [-14, -100]], [8, 7, 4.6, 0.8], broken > 0 ? 3 : 4);
    // Whiskers, the old kind's.
    g.strokeStyle = line;
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(94, -4);
    g.bezierCurveTo(118, 6, 104, 34, 124, 46);
    g.moveTo(84, -2);
    g.bezierCurveTo(100, 14, 82, 40, 98, 58);
    g.stroke();
  } else if (style === "hydra") {
    thorns(g, [[-6, -22, 26, 3.5], [-14, -12, 22, 3.7], [-15, 2, 16, 4]].map(([u, v, h, b]) => ({ p: [u!, v!] as P, a: b! - 0.1, h: h!, w: 4.4, bend: 0.12 })), "#CFC9BE");
  } else {
    horn([[6, -24], [-26, -44], [-62, -52], [-94, -42]], [9.5, 8, 5, 0.8], broken > 0 ? 3 : 4);
    thorns(g, [[-12, 4, 24, 2.75], [-7, 12, 19, 2.4], [2, 15, 13, 2.1]].map(([u, v, h, b]) => ({ p: [u!, v!] as P, a: b!, h: h!, w: 4.2, bend: -0.12 })), "#CFC9BE");
  }
  g.restore();
  const m = { x: 86 * k, y: (6 + open * 16) * k };
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { mouth: [x + c * m.x - s * m.y, y + s * m.x + c * m.y], eye: [x + c * 38 * k + s * 16 * k, y + s * 38 * k - c * 16 * k] };
}

/** Spines along the back of a limb (`side` -1 is above when it runs to the right). */
export function crest(g: CanvasRenderingContext2D, l: Limb, from: number, to: number, n: number, h: (f: number) => number, side = -1, fill = "#CFC9BE") {
  const list: Parameters<typeof thorns>[1] = [];
  for (let i = 0; i < n; i++) {
    const f = from + ((to - from) * i) / (n - 1);
    const q = on(l, f, side * 0.93);
    const hh = h(i / (n - 1));
    list.push({ p: [q.x, q.y], a: Math.atan2(q.ty, q.tx) + side * 2.05, h: hh, w: hh * 0.3, bend: side * 0.35 });
  }
  thorns(g, list, fill);
}

/** Plates of the belly: broad scutes on the side away from the crest. */
export function belly(g: CanvasRenderingContext2D, l: Limb, from: number, to: number, gap: number, color = "#0E0E10", side = 1) {
  g.strokeStyle = color;
  g.lineWidth = 1.6;
  g.beginPath();
  const n = Math.floor(((to - from) * l.len) / gap);
  let first: Knot | null = null;
  for (let i = 0; i <= n; i++) {
    const f = from + ((to - from) * i) / n;
    const a = on(l, f, side * 0.28);
    const b = on(l, f, side * 0.98);
    g.moveTo(a.x, a.y);
    g.quadraticCurveTo((a.x + b.x) / 2 + a.tx * a.r * 0.3, (a.y + b.y) / 2 + a.ty * a.r * 0.3, b.x, b.y);
    if (first) {
      g.moveTo(first.x, first.y);
      g.lineTo(a.x, a.y);
    }
    first = a;
  }
  g.stroke();
}

/** A foot with claws, set at an ankle, flat on the ground at `y`. */
export function claws(g: CanvasRenderingContext2D, x: number, y: number, size: number, light = 1) {
  const line = light < 1 ? "#6B6760" : "#F2EDE3";
  for (const [dx, a] of [[-0.5, 2.7], [0.1, 0.42], [0.45, 0.22], [0.8, 0.05]] as const) {
    const l = limb([[x, y - size * 0.55], polar([x + dx * size * 0.35, y - size * 0.42], a, size * 0.42), [x + dx * size * 0.75 + (a > 2 ? -size * 0.5 : size * 0.42), y - size * 0.1]], [size * 0.2, size * 0.19, size * 0.1], 3);
    cutLimb(g, l, { gap: 3, light, line, gapInk: 3 });
    const e = l.k[l.k.length - 1]!;
    thorns(g, [{ p: [e.x - e.tx * 2, e.y], a: a > 2 ? 2.7 : 0.35, h: size * 0.36, w: size * 0.09, bend: a > 2 ? -0.4 : 0.4 }], line);
  }
}

/** Scales, a few rows near the light. */
export function scales(g: CanvasRenderingContext2D, l: Limb, from: number, to: number, size: number, color = "#0E0E10", u0 = -0.75, u1 = 0.25) {
  g.strokeStyle = color;
  g.lineWidth = 1.2;
  g.beginPath();
  const rows = Math.max(2, Math.round((on(l, (from + to) / 2).r * (u1 - u0)) / (size * 0.95)));
  const n = Math.floor(((to - from) * l.len) / size);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < rows; j++) {
      const q = on(l, from + ((to - from) * (i + (j % 2 ? 0.5 : 0))) / n, u0 + ((u1 - u0) * (j + 0.5)) / rows);
      if (q.r < size) continue;
      const nx = -q.ty * size * 0.52;
      const ny = q.tx * size * 0.52;
      g.moveTo(q.x - nx, q.y - ny);
      g.quadraticCurveTo(q.x - nx * 0.8 - q.tx * size * 0.62, q.y - ny * 0.8 - q.ty * size * 0.62, q.x - q.tx * size * 0.72, q.y - q.ty * size * 0.72);
      g.quadraticCurveTo(q.x + nx * 0.8 - q.tx * size * 0.62, q.y + ny * 0.8 - q.ty * size * 0.62, q.x + nx, q.y + ny);
    }
  g.stroke();
}
