import { EMBER, INK, IVORY, MAGIC } from "../../palette";
import { blob, cl, clipTo, curve, cut, fillIn, hatch, ink, inside, keep, lerp, line, oval, place, put, rim, rings, rough, solid, spike, tube, type Burin, type C, type P, type Place, type Tube } from "../ink";
import { blaze, coal } from "./fire";
import { track, type Beast, type Pose, type Stage } from "./kit";

const { sin, cos, PI, max } = Math;
const [, PALE] = MAGIC.forge;
const SKIN = "#19191C";
const LIT = "#CFC4B6";

const SIZE = [0.5, 0.66, 0.82, 0.95, 1.06] as const;
const FLOOR = 306;
/** It lies there; everything grows from this point of the ground. */
const HOME = 306;

const warm = (f: number) => (f < 0.25 ? "#8A3F1B" : f < 0.5 ? "#C4581E" : f < 0.75 ? EMBER : "#FFC27A");

interface Frame {
  at: Place;
  S: number;
  body: Tube;
  head: Place;
  headTurn: number;
  far: Place;
}
function frame(p: Pose, stage: Stage, t: number): Frame {
  const S = SIZE[stage];
  const at = place(HOME, FLOOR, 0, S);
  const b = p.breath!;
  const up = p.rear!;
  const go = p.lunge!;
  const wave = (k: number) => sin(t * 2.1 + k) * p.sway!;
  const curl = p.curl!;
  const spine: [number, number, number][] = [
    [lerp(-262, -238, curl) + 8 * wave(0), lerp(-96, -86, curl) + 6 * wave(0.4), 1],
    [lerp(-276, -262, curl) + 6 * wave(0.7), lerp(-78, -66, curl) + 5 * wave(1), 3.6],
    [lerp(-272, -266, curl) + 3 * wave(1.4), lerp(-46, -38, curl) + 3 * wave(1.8), 6.4],
    [lerp(-228, -232, curl), -28 + 2 * wave(2.4), 9.5],
    [-172, -21, 13],
    [-112, -31, 19],
    [-52, -40 - 5 * up, 26 + b * 1.6],
    [14, -42 - 16 * up, 28 + b * 2.6],
    [62 - 6 * up + 6 * go, -40 - 38 * up, 24.5 + b * 1.4],
    [lerp(98, 82, up) + 26 * go, lerp(-30, -96, up) + 8 * go, 20 + 5 * p.throat!],
    [lerp(126, 104, up) + 40 * go, lerp(-24, -132, up) + 22 * go, 18.5 + 3 * p.throat!],
  ];
  const body = tube(spine.map(([x, y, r]) => [...at(x, y), r * S] as [number, number, number]), 6);
  const [hx, hy] = spine[10]! as [number, number, number];
  const headTurn = lerp(0.08, -0.16, up) + p.nod!;
  return { at, S, body, head: inside(at, place(hx, hy, headTurn, 1)), headTurn, far: inside(at, place(26, -5, 0, 0.92)) };
}

/** A splayed leg: shoulder, elbow, wrist, and four round fingers. `s` scales. */
function leg(b: Burin, f: Frame, x: number, y: number, bend: number, back: boolean, near: boolean, plant: number) {
  const { S } = f;
  const o = near ? f.at : f.far;
  const elbow: P = [x + (back ? -26 : 20) * bend, y + 14];
  const wrist: P = [x + (back ? -6 : 34) + plant, -7];
  const t = tube([[x, y, 13.5], [elbow[0], elbow[1], 9.6], [(elbow[0] + wrist[0]) / 2 + 2, (elbow[1] + wrist[1]) / 2 + 3, 7.4], [wrist[0], wrist[1], 6.4]].map(([a, c, r]) => [...o(a!, c!), r! * S] as [number, number, number]), 5);
  // fingers first, the hand over them
  for (let i = 0; i < 4; i++) {
    const a = -0.42 + i * 0.36;
    const l = 21 - (i === 0 || i === 3 ? 5 : 0);
    const q: P = [wrist[0] + cos(a) * l, wrist[1] + 2 + sin(a) * l * 0.42];
    const m: P = [wrist[0] + cos(a) * l * 0.55, wrist[1] + sin(a) * l * 0.2 - 2.4];
    const toe = tube([[wrist[0], wrist[1], 4], [m[0], m[1], 3], [q[0], q[1], 3.9]].map(([a1, c, r]) => [...o(a1!, c!), r! * S] as [number, number, number]), 4);
    solid(b, toe.outline, { fill: near ? SKIN : "#141416", light: near ? { color: LIT, angle: 1.4, gap: 2.4, w: 1.2, reach: 0.4, alpha: 0.8 } : undefined, edge: near ? "#8F8579" : "#4A4642", edgeA: 0.9, rim: near ? IVORY : undefined, rimW: 1.1 });
  }
  solid(b, t.outline, { fill: near ? SKIN : "#141416", edge: near ? "#8F8579" : "#4A4642", edgeA: 0.7 });
  rings(b, t, { gap: 2.9, w: 1.7, reach: 0.72, color: near ? LIT : "#6B6760", alpha: near ? 0.85 : 0.6 });
  if (near) rim(b, t.outline, IVORY, 1.6, 0.9, 0.15);
  const c = t.at(0.34, -0.1);
  patch(b, c[0], c[1], 5.6 * S, 0.5, x * 1.7, 0.4, near ? 1 : 0.4);
}

/** A blotch of its skin: solid where it is hot, cut in lines. */
function patch(b: Burin, x: number, y: number, r: number, turn: number, seed: number, heat: number, alpha = 1) {
  const { g } = b;
  const n = 9;
  const pts = blob(Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * PI;
    const l = r * (0.72 + 0.5 * rough(seed + i * 2.3));
    const px = cos(a) * l * 1.5;
    const py = sin(a) * l * 0.78;
    return [x + px * cos(turn) - py * sin(turn), y + px * sin(turn) + py * cos(turn)] as C;
  }), 4);
  fillIn(g, pts, warm(heat), alpha);
  hatch(b, pts, { angle: turn + 1.2, gap: 2.3, w: 1.1, reach: 0.62, from: "shade", color: "#3A1712", alpha: 0.8 * alpha });
  line(g, pts, INK, 1.2, 0.8 * alpha, true);
}

function gills(b: Burin, head: Place, t: number) {
  const { g } = b;
  for (let i = 0; i < 3; i++) {
    const a = -2.75 + i * 0.36 + 0.06 * sin(t * 2 + i);
    const base = head(-8 + i * 2, -10 + i * 7);
    const tip = head(-8 + i * 2 + cos(a) * 42, -10 + i * 7 + sin(a) * 42);
    g.beginPath();
    spike(g, base[0], base[1], tip[0], tip[1], 4, 3);
    ink(g, "#C4581E");
    g.beginPath();
    for (let j = 1; j < 12; j++) {
      const f = j / 12;
      const x = lerp(base[0], tip[0], f);
      const y = lerp(base[1], tip[1], f) + 6 * f * (1 - f);
      for (const s of [-1, 1]) spike(g, x, y, x + cos(a + s * 0.9) * 8 * (1.1 - f), y + sin(a + s * 0.9) * 8 * (1.1 - f), 1.4);
    }
    ink(g, EMBER, 0.95);
  }
}

function headOf(b: Burin, f: Frame, p: Pose, stage: Stage) {
  const { g } = b;
  const at = f.head;
  const { S } = f;
  const H = [1.3, 1.14, 1.06, 1.03, 1.02][stage]!;
  const h = inside(at, place(0, 0, 0, H));
  const open = p.jaw!;
  const upper = inside(h, place(2, 6, -0.3 * open));
  const lower = inside(h, place(2, 6, 0.5 * open));
  // horns behind
  if (stage >= 3) {
    const l = stage === 4 ? 1 : 0.62;
    for (const [dx, dy, near] of [[8, 1, 0], [0, 0, 1]] as const) {
      const horn = tube([[-2 + dx, -26 + dy, 6.4], [-20 * l + dx, -42 * l - 6 + dy, 5.4], [-46 * l + dx, -50 * l - 4 + dy, 3.6], [-70 * l + dx, -42 * l - 4 + dy, 0.6]].map(([x, y, r]) => [...upper(x! - 2, y! - 6), r! * S * H] as [number, number, number]), 6);
      solid(b, horn.outline, { fill: near ? "#2A2724" : "#1A1817", edge: "#8F8579", edgeA: 0.7 });
      rings(b, horn, { gap: 3.2, w: 1.7, reach: 0.7, color: near ? "#E6DFD1" : "#6B6760", alpha: 0.9, bow: 0.5 });
      if (near) rim(b, horn.outline, IVORY, 1.5, 0.9);
    }
  }
  // inside of the mouth
  if (open > 0.03) {
    const mouth = blob([...put(upper, [[4, 0], [30, 0], [56, -3], [68, -6]]), ...put(lower, [[66, 0], [46, 4], [22, 6], [2, 4]])], 4);
    fillIn(g, mouth, "#4A1410");
    hatch(b, mouth, { angle: f.headTurn + 0.1, gap: 3, w: 2.2, reach: 0.85, from: "shade", color: p.fire! > 0.05 ? EMBER : "#7C2A14", alpha: 0.95 });
    const tongue = tube([[...lower(6, 2), 5 * S], [...lower(28, 1 - 3 * open), 4.4 * S], [...lower(50, 0), 2 * S]], 5);
    solid(b, tongue.outline, { fill: p.fire! > 0.05 ? "#FFD9A0" : "#8A2C1C", edge: INK });
  }
  // lower jaw
  const jaw = blob(put(lower, [[-16, 0], [2, 0], [26, 2], [48, 0], [67, -3], [71, 2], [62, 9], [38, 14], [12, 16], [-14, 12]]), 6);
  solid(b, jaw, { fill: "#1D1D20", light: { color: LIT, angle: 1.2, gap: 2.8, w: 1.3, reach: 0.3, alpha: 0.6 }, shade: { color: INK, angle: 1.9, gap: 3, w: 1.6, reach: 0.5 }, edge: "#8F8579", edgeA: 0.8 });
  if (stage >= 3) teeth(b, lower, [[62, -3], [52, -1], [42, 1]], -1, S * (stage === 4 ? 1.25 : 1));
  // skull
  const skull = blob(put(upper, [[-26, 8], [-28, -8], [-18, -20], [-2, -24], [10, -33], [22, -36], [33, -31], [42, -23], [56, -18], [67, -13], [75, -6], [74, 0], [66, 2], [48, 1], [26, 3], [4, 3], [-8, 12]]), 6);
  solid(b, skull, { fill: "#1F1F23", light: { color: LIT, angle: 1.25, gap: 2.7, w: 1.6, reach: 0.38, alpha: 0.9, bend: 0.1 }, shade: { color: INK, angle: 1.9, gap: 3, w: 1.8, reach: 0.34, alpha: 0.9 }, edge: "#A89F93", edgeA: 0.8, rim: IVORY, rimW: 2.4 });
  if (stage >= 3) teeth(b, upper, [[66, 1], [56, 1], [46, 1], [36, 2]], 1, S * (stage === 4 ? 1.35 : 1));
  // the smile: the line of the lip, going up at its corner
  g.beginPath();
  const lip = curve(put(upper, [[74, 1], [58, 3], [38, 3], [16, 5], [2, 4], [-7, -3]]), false, 5);
  for (let i = 0; i + 1 < lip.length; i++) cut(g, lip[i]![0], lip[i]![1], lip[i + 1]![0], lip[i + 1]![1], 1.5);
  ink(g, INK);
  g.beginPath();
  for (let i = 0; i + 1 < lip.length; i++) cut(g, lip[i]![0], lip[i]![1] - 1.6, lip[i + 1]![0], lip[i + 1]![1] - 1.6, 0.6);
  ink(g, IVORY, 0.75);
  // blotches of the head
  const heat = cl(0.32 + p.glow! * 0.68);
  const c1 = upper(-10, -10);
  patch(b, c1[0], c1[1], 6.6 * S * H, f.headTurn - 0.3, 5.1, heat);
  const c2 = upper(47, -15);
  patch(b, c2[0], c2[1], 4 * S * H, f.headTurn + 0.4, 8.8, heat);
  // pores
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const q = upper(-20 + 80 * rough(i * 3.7), -14 + 14 * rough(i * 7.1));
    g.moveTo(q[0] + 0.9, q[1]);
    g.arc(q[0], q[1], 0.9 * S, 0, 7);
  }
  ink(g, INK, 0.9);
  // nostril
  const n = upper(66, -10);
  fillIn(g, oval(n[0], n[1], 2.6 * S * H, 1.5 * S * H, f.headTurn + 0.5, 10), INK);
  g.beginPath();
  const n1 = upper(62, -12.5);
  const n2 = upper(70, -11);
  cut(g, n1[0], n1[1], n2[0], n2[1], 0.8, -1);
  ink(g, IVORY, 0.9);
  // the eye, under its heavy brow
  const e = (x: number, y: number) => upper(22 + x, -22 + y);
  const r = stage === 0 ? 11 : 9.6;
  const eye = Array.from({ length: 24 }, (_, i) => e(r * cos((i / 24) * 2 * PI), r * sin((i / 24) * 2 * PI)));
  fillIn(g, Array.from({ length: 24 }, (_, i) => e((r + 3) * cos((i / 24) * 2 * PI), (r + 3) * sin((i / 24) * 2 * PI))), INK);
  fillIn(g, eye, p.glow! > 0.5 ? "#FFC27A" : EMBER);
  clipTo(g, eye, () => {
    g.beginPath();
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 2 * PI;
      const q0 = e(cos(a) * r, sin(a) * r);
      const q1 = e(cos(a) * r * 0.45, sin(a) * r * 0.45);
      spike(g, q0[0], q0[1], q1[0], q1[1], 1.5);
    }
    ink(g, "#8A3F1B", 0.9);
    const w = (stage === 0 ? 5 : 2.3) + 2 * p.pupil!;
    fillIn(g, Array.from({ length: 16 }, (_, i) => e(1 + w * cos((i / 16) * 2 * PI), r * 0.86 * sin((i / 16) * 2 * PI))), "#060607");
    fillIn(g, Array.from({ length: 10 }, (_, i) => e(-3.2 + 2 * cos((i / 10) * 2 * PI), -4 + 2 * sin((i / 10) * 2 * PI))), "#FFFFFF");
    const lid = cl(max(p.lid!, stage ? 0.16 : 0));
    const y = -r + 2 * r * lid;
    const lower2 = put(e, [[-r - 2, y - 2], [-4, y + 2], [4, y + 1.4], [r + 2, y - 2]]);
    const edge = curve(lower2, false, 5);
    fillIn(g, [...edge, e(r + 3, -r - 3), e(-r - 3, -r - 3)], "#26262A");
    g.beginPath();
    for (let i = -4; i <= 4; i++) {
      const q0 = e(i * 2.6, -r - 2);
      const q1 = e(i * 2.4, y - 1);
      spike(g, q0[0], q0[1], q1[0], q1[1], 1.2);
    }
    ink(g, LIT, 0.7);
    line(g, edge, IVORY, 1.5);
  });
  g.beginPath();
  const br = curve(put(upper, [[6, -28], [14, -35], [25, -36], [35, -28]]), false, 5);
  for (let i = 0; i + 1 < br.length; i++) cut(g, br[i]![0], br[i]![1], br[i + 1]![0], br[i + 1]![1], 2);
  ink(g, IVORY);
  if (stage === 4) {
    // an old blow over the eye, and the ring of a master
    g.beginPath();
    for (const [x1, y1, x2, y2] of [[36, -40, 47, -10], [41, -40, 51, -14]] as const) {
      const q0 = upper(x1, y1 + 6);
      const q1 = upper(x2, y2 + 4);
      cut(g, q0[0], q0[1], q1[0], q1[1], 1.7, 1);
    }
    ink(g, INK);
    const ring = Array.from({ length: 20 }, (_, i) => upper(70 + 6 * cos((i / 20) * 2 * PI), 3 + 7 * sin((i / 20) * 2 * PI)));
    line(g, ring, INK, 4.4, 1, true);
    line(g, ring, "#E6C08A", 2.2, 1, true);
  }
  return { mouth: upper(40, 3 + 8 * open), dir: f.headTurn + 0.08 };
}
function teeth(b: Burin, at: Place, list: readonly (readonly [number, number])[], s: number, k: number) {
  b.g.beginPath();
  list.forEach(([x, y], i) => {
    const p = at(x, y);
    const q = at(x - 1.5, y + s * (i === 0 ? 9 : 6) * k);
    spike(b.g, p[0], p[1], q[0], q[1], 3.6 * k, 0.4);
  });
  ink(b.g, IVORY);
}

function draw(b: Burin, p: Pose, stage: Stage, t: number) {
  const { g } = b;
  const f = frame(p, stage, t);
  const { S, body } = f;
  const heat = cl(0.32 + p.glow! * 0.68);
  // the coals it lies on answer to its heat
  embers(b, p.glow!, t, false);
  leg(b, f, -86, -22, 0.9, true, false, 4);
  leg(b, f, 66, -26 - 26 * p.rear!, 0.8, false, false, 6 - 8 * p.rear!);
  // the crest stands behind the back
  if (stage >= 1) {
    const n = 25;
    const tall = [0, 5, 11, 17, 25][stage]! * (1 + 0.35 * p.crest!);
    for (let i = 0; i < n; i++) {
      const u = 0.16 + (0.72 * i) / (n - 1);
      const hump = sin(PI * cl((u - 0.1) / 0.82)) ** 0.7;
      const l = tall * hump * (0.8 + 0.4 * rough(i)) * S;
      const q0 = body.at(u - 0.016, -0.9);
      const q2 = body.at(u + 0.02, -0.9);
      const a = body.turn(u) - PI / 2 - 0.75 + 0.35 * p.crest! + 0.05 * sin(t * 3 + i);
      const m = body.at(u, -1);
      const tip: C = [m[0] + cos(a) * l, m[1] + sin(a) * l, 1];
      const fin = curve([[q0[0], q0[1], 1], [lerp(q0[0], tip[0], 0.55) - 1.5, lerp(q0[1], tip[1], 0.5) + 1], tip, [lerp(q2[0], tip[0], 0.45), lerp(q2[1], tip[1], 0.45)], [q2[0], q2[1], 1]], true, 4);
      if (stage === 4) fillIn(g, fin, warm(cl(heat - 0.12 + 0.2 * rough(i))));
      else fillIn(g, fin, "#2C2724");
      g.beginPath();
      spike(g, q0[0], q0[1], tip[0], tip[1], 2.2, 0.6);
      ink(g, stage === 4 ? "#FFD9A0" : IVORY, 0.9);
      line(g, fin, INK, 1, 0.8, true);
    }
  }
  if (stage === 0) gills(b, inside(f.head, place(0, 0, 0, 1.3)), t);
  // the body
  fillIn(g, body.outline, SKIN);
  rings(b, body, { gap: 3.5, w: 2.1, reach: 0.4, color: LIT, alpha: 0.85, bow: 0.3 });
  rings(b, body, { gap: 3.5, w: 2, reach: 0.22, color: "#6B6358", alpha: 0.75, from: "shade", bow: 0.3 });
  // folds of the flank
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const u = 0.44 + i * 0.045;
    const q0 = body.at(u, 0.05 + 0.1 * rough(i));
    const q1 = body.at(u + 0.006, 0.86);
    cut(g, q0[0], q0[1], q1[0], q1[1], 2.2, 3);
  }
  ink(g, INK, 0.9);
  clipTo(g, body.outline, () => {
    for (let i = 0; i < 17; i++) {
      const u = 0.1 + i * 0.05;
      const row = i % 2 ? 0.12 : -0.42;
      const q = body.at(u, row + 0.12 * (rough(i * 3) - 0.5));
      patch(b, q[0], q[1], body.thick(u) * (0.27 + 0.13 * rough(i * 5)), body.turn(u) + 0.3 * (rough(i) - 0.5), i * 3.3, cl(heat + 0.22 * sin(t * 2.4 - i * 0.7) * p.glow!));
    }
  });
  line(g, body.outline, "#A89F93", 0.8, 0.45, true);
  rim(b, body.outline, IVORY, 2.6, 0.95, 0.12);
  // the light of its own fire, under the throat and along the ground
  if (p.fire! > 0.03) {
    const own = { ...b, lx: 0.86, ly: 0.5 };
    rim(own, body.outline, EMBER, 3.4 * p.fire!, 0.95, 0.25);
  }
  if (stage === 4) {
    // scars of the flank
    g.beginPath();
    for (let i = 0; i < 3; i++) {
      const q0 = body.at(0.5 + i * 0.022, -0.35);
      const q1 = body.at(0.535 + i * 0.022, 0.4);
      cut(g, q0[0], q0[1], q1[0], q1[1], 1.8, 2);
    }
    ink(g, IVORY, 0.95);
  }
  leg(b, f, -68, -22, 1, true, true, 0);
  leg(b, f, 44, -26 - 24 * p.rear!, 1, false, true, 6);
  const { mouth, dir } = headOf(b, f, p, stage);
  // the throat fills with light before the fire
  if (p.throat! > 0.05) {
    const o: P[] = [];
    for (let i = 0; i <= 8; i++) o.push(body.at(0.86 + 0.13 * (i / 8), 0.35));
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const q0 = body.at(0.84 + i * 0.022, 0.2);
      const q1 = body.at(0.85 + i * 0.022, 0.95);
      cut(g, q0[0], q0[1], q1[0], q1[1], 2.6 * p.throat! * S, 2);
    }
    ink(g, warm(p.throat!), 0.95);
  }
  if (p.fire! > 0.02) blaze(b, mouth[0], mouth[1], dir, t, p.fire!, (stage === 0 ? 120 : 236) * (0.45 + 0.55 * S), (stage === 0 ? 22 : 40) * (0.4 + 0.6 * S));
  // a thread of smoke when it sleeps, or after the fire
  if (p.smoke! > 0.03) {
    g.beginPath();
    const q = f.head(72, -14);
    for (let k = 0; k < 2; k++) {
      let x = q[0] + k * 3;
      let y = q[1];
      for (let i = 0; i < 12; i++) {
        const nx = q[0] + k * 3 + sin(t * 1.4 - i * 0.62 + k) * (1.5 + i * 0.95);
        const ny = q[1] - i * 6.5;
        if (i) cut(g, x, y, nx, ny, 1.2 * (1 - i / 12));
        x = nx;
        y = ny;
      }
    }
    ink(g, "#B5B0A8", 0.6 * p.smoke!);
  }
  embers(b, p.glow!, t, true);
}

/** The bed of coals; what is in front of the beast is drawn after it. */
function embers(b: Burin, glow: number, t: number, front: boolean) {
  keep(b, front ? "coals" : "coals behind", "", [0, FLOOR - 24, 560, 60], (b) => coals(b, front, () => 0, true));
  coals(b, front, (x, i) => {
    const close = cl(1 - Math.abs(x - HOME) / 300);
    return cl(close * (0.3 + 0.8 * glow) + 0.14 * sin(t * 1.7 + i * 2.2) * close);
  }, false);
}
function coals(b: Burin, front: boolean, heat: (x: number, i: number) => number, body: boolean) {
  for (let i = 0; i < 38; i++) {
    const near = i % 2 === 1;
    if (near !== front) continue;
    const x = 22 + 500 * ((i + 0.5 * rough(i * 3)) / 38);
    const y = FLOOR + (front ? 12 : 1) + 6 * rough(i * 7);
    coal(b, x, y, (front ? 13 : 11) + 6 * rough(i * 5), i * 11.3, heat(x, i), body);
  }
}

function scene(b: Burin) {
  const { g } = b;
  // the anvil, at the far right, and the blade that waits for the fire
  const at = place(612, FLOOR + 14, 0, 1);
  const anvil = curve(put(at, [[-92, -92, 1], [-60, -96], [-34, -99, 1], [66, -99, 1], [66, -82, 1], [44, -76], [26, -58], [26, -36], [48, -20], [56, -14, 1], [56, 0, 1], [-46, 0, 1], [-46, -14, 1], [-36, -20], [-16, -36], [-16, -56], [-34, -72], [-62, -78]]), true, 6);
  solid(b, anvil, { fill: "#18181B", light: { color: "#B5B0A8", angle: 0.12, gap: 3.6, w: 1.8, reach: 0.3, alpha: 0.7 }, shade: { color: "#54545C", angle: 0.12, gap: 3.6, w: 1.2, reach: 0.3, alpha: 0.6 }, edge: "#8F8579", edgeA: 0.7, rim: IVORY, rimW: 2 });
  g.beginPath();
  for (let i = 0; i < 20; i++) {
    const q = at(-28 + 90 * rough(i * 2.7), -97 + 12 * rough(i * 5.3));
    cut(g, q[0], q[1], q[0] + 5, q[1] + 0.4, 0.8);
  }
  ink(g, INK, 0.9);
  // the hammer leans on it
  const h = place(692, FLOOR + 12, 0.24, 1);
  const shaft = curve(put(h, [[-3, 0, 1], [-2.6, -104, 1], [3, -104, 1], [3.6, 0, 1]]), true, 3);
  solid(b, shaft, { fill: "#201C19", light: { color: "#8F8579", angle: PI / 2 + 0.32, gap: 2, w: 1, reach: 0.8, alpha: 0.6 }, rim: IVORY, rimW: 1.2 });
  const iron = curve(put(h, [[-25, -124, 1], [22, -124, 1], [27, -119, 1], [27, -103, 1], [22, -98, 1], [-25, -98, 1]]), true, 3);
  solid(b, iron, { fill: "#232327", light: { color: "#CFC9BE", angle: 1.9, gap: 3, w: 1.5, reach: 0.5, alpha: 0.8 }, edge: "#8F8579", rim: IVORY, rimW: 1.8 });
  // smoke-blackened stones behind
  g.beginPath();
  for (let r = 0; r < 5; r++)
    for (let i = 0; i < 9; i++) {
      const x = -30 + i * 96 + (r % 2) * 48;
      const y = 30 + r * 48;
      if (rough(r * 9 + i) < 0.35) continue;
      cut(g, x + 6, y, x + 88, y + 1, 0.55);
      cut(g, x, y + 4, x, y + 44, 0.55);
    }
  ink(g, "#54545C", 0.42);
}

/** The blade on the anvil, as hot as the fire made it. */
function blade(b: Burin, heat: number) {
  const at = place(612, FLOOR + 14 - 99, 0, 1);
  const steel = curve(put(at, [[-104, -5, 1], [30, -9, 1], [58, -7, 1], [58, -1, 1], [30, 0, 1], [-90, 0, 1]]), true, 3);
  fillIn(b.g, steel, "#2C2C31");
  if (heat > 0.02) {
    const hot = curve(put(at, [[-104, -5, 1], [lerp(-104, 14, heat), -8.4, 1], [lerp(-104, 4, heat), 0, 1], [-90, 0, 1]]), true, 3);
    fillIn(b.g, hot, heat > 0.7 ? "#FFD9A0" : heat > 0.4 ? EMBER : "#8A3F1B");
  }
  hatch(b, steel, { angle: 1.9, gap: 4, w: 1, reach: 0.8, color: heat > 0.3 ? "#FFF3DC" : "#9A958D", alpha: 0.7 });
  rim(b, steel, heat > 0.4 ? PALE : IVORY, 1.6);
}

export const salamander: Beast = {
  w: 760,
  h: 360,
  light: -2.1,
  rest: { breath: 0, curl: 1, rear: 0, lunge: 0, nod: 0, sway: 0.25, jaw: 0, lid: 0.86, pupil: 0, glow: 0.12, crest: 0, throat: 0, fire: 0, smoke: 1, heat: 0 },
  lasts: 6.2,
  peak: 3.1,
  stir: (f) => ({ breath: 1.6 * sin(PI * f), glow: 0.12 + 0.3 * sin(PI * f), jaw: f > 0.4 && f < 0.75 ? 0.16 * sin(((f - 0.4) / 0.35) * PI) : 0, sway: 0.25 + 0.6 * sin(PI * f) }),
  act: (t) => ({
    breath: track(t, [[0.5, 0], [1.9, 2.2], [2.15, 2.4], [2.6, -0.6], [4.2, -0.8], [5.4, 0]]),
    curl: track(t, [[0.4, 1], [1.8, 0], [4.4, 0.1], [6, 1]]),
    rear: track(t, [[0.4, 0], [1.2, 0.72], [1.95, 1.08], [2.25, 0.82], [4.2, 0.78], [6, 0]]),
    lunge: track(t, [[1.2, 0], [1.95, -0.45], [2.25, 1], [4, 0.86], [4.8, 0]]),
    nod: track(t, [[0.4, 0], [1.3, 0.05], [1.95, -0.3], [2.2, 0.16], [2.9, 0.08], [3.6, 0.2], [4.4, 0.05], [6, 0]]),
    sway: track(t, [[0.4, 0.25], [1.5, 1.3], [4, 1.1], [6, 0.25]]),
    jaw: track(t, [[0.9, 0], [1.05, 0.12], [1.25, 0], [2, 0], [2.2, 1.05], [4, 0.95], [4.4, 0.1], [4.6, 0]]),
    lid: track(t, [[0.1, 0.86], [0.4, 0.3], [0.55, 0.7], [0.9, 0.1], [2.1, 0.35], [4.1, 0.3], [4.6, 0.12], [5.2, 0.12], [6.1, 0.86]]),
    pupil: track(t, [[0.8, 1], [1.6, 0], [4.6, 0], [5.4, 1]]),
    glow: track(t, [[0.4, 0.12], [1.9, 1], [4.1, 0.9], [6.1, 0.12]]),
    crest: track(t, [[0.6, 0], [1.9, 1], [4.1, 1], [5.6, 0]]),
    throat: track(t, [[1.1, 0], [1.95, 1], [2.3, 0.55], [4, 0.4], [4.3, 0]]),
    fire: track(t, [[2.12, 0], [2.4, 1], [3.7, 1], [4.15, 0]]),
    smoke: track(t, [[0.2, 1], [0.7, 0], [4.2, 0], [4.6, 1.5], [6.2, 1]]),
    heat: track(t, [[2.5, 0], [3.5, 1], [4.2, 0.9], [6.2, 0.1]]),
  }),
  scene,
  draw: (b, p, stage, t) => {
    blade(b, stage > 1 ? p.heat! : 0); // the young ones do not reach it
    draw(b, p, stage, t);
  },
};
