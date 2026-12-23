import { moonPhase } from "../../../../lib/moon";
import { moonEngraving } from "../../../Etching";
import { CRIMSON, INK, IVORY } from "../../palette";
import { blob, cl, clipTo, coat, curve, cut, fillIn, hatch, ink, inside, keep, lerp, line, near, oval, place, put, rim, rough, shaggy, solid, spike, star, tube, type Burin, type C, type P, type Place, type Tube } from "../ink";
import { track, type Beast, type Pose, type Stage } from "./kit";

const { sin, cos, PI, abs, hypot } = Math;
const PELT = "#202024";
const FAR = "#17171A";
const HAIR = "#E6DFD1";

const SIZE = [0.52, 0.68, 0.81, 0.9, 0.98] as const;
const HEAD = [1.42, 1.14, 1.04, 1, 1] as const;
const MANE = [0.5, 0.7, 1, 1.25, 1.6] as const;
const FLOOR = 362;
const HOME = 292;

type Knob = readonly [number, number, number];
const limb = (at: Place, S: number, k: readonly Knob[], step = 7, caps = true) => tube(k.map(([x, y, r]) => [...at(x, y), r * S] as [number, number, number]), step, caps);

/** A furry part: torn outline, lying hairs, the light on its edge. */
function pelt(b: Burin, t: Tube, S: number, o: { tuft: number; lay: number; rows: number; cols: number; len: number; seed: number; near?: boolean; step?: number; left?: number; right?: number }) {
  const near = o.near ?? true;
  const out = shaggy(t, { left: o.tuft * S * (o.left ?? 1), right: o.tuft * S * (o.right ?? 1), step: o.step ?? 0.05, lay: o.lay, seed: o.seed });
  fillIn(b.g, out, near ? PELT : FAR);
  line(b.g, out, INK, 1.2, 0.8, true);
  coat(b, t, { rows: o.rows, cols: o.cols, len: o.len * S, w: 1.9 * (0.6 + 0.4 * S), lay: o.lay, light: near ? HAIR : "#6B6760", dark: "#0B0B0D", la: near ? 0.85 : 0.6, da: 0.85, seed: o.seed });
  // where the limb comes out of the body there is no edge
  const half = out.length / 2;
  rim(b, out, IVORY, near ? 2 : 1.1, near ? 0.9 : 0.5, 0.15, (i) => i < 2 || i > out.length - 3 || abs(i - half) < 2);
}

function paw(b: Burin, at: Place, S: number, near: boolean, look = 1) {
  const p = blob(put(at, [[-15, -9], [2, -15], [17, -12], [25, -4], [22, 2], [0, 3], [-14, 1]]), 5);
  solid(b, p, { fill: near ? PELT : FAR, light: { color: near ? HAIR : "#6B6760", angle: 1.3, gap: 2.8, w: 1.7, reach: 0.55, alpha: 0.85 }, edge: near ? "#9A958D" : "#54545C", edgeA: 0.7, rim: near ? IVORY : undefined, rimW: 1.7 });
  b.g.beginPath();
  for (const [x, y] of [[8, -9], [15, -8]] as const) {
    const q0 = at(x, y);
    const q1 = at(x + 3, 1);
    cut(b.g, q0[0], q0[1], q1[0], q1[1], 1.5, 0.8);
  }
  ink(b.g, INK);
  b.g.beginPath();
  for (const [x, y] of [[13, 0], [19, 0], [25, -2]] as const) {
    const q0 = at(x - 2, y - 2);
    const q1 = at(x + 5, y + 3);
    spike(b.g, q0[0], q0[1], q1[0], q1[1], 3.2 * S, -0.6);
  }
  ink(b.g, near ? IVORY : "#8F8A84", look);
}

function ear(b: Burin, h: Place, p: Pose, stage: Stage, near: boolean) {
  const floppy = stage === 0 ? 0.75 : 0;
  const back = p.ears! * 0.95 + floppy * 0.4;
  const e = inside(h, place(near ? 2 : 15, near ? -23 : -27, -0.12 - back));
  const tall = [34, 40, 45, 47, 49][stage]!;
  const outer = curve(put(e, floppy ? [[-13, 4, 1], [-15, -18], [-9, -31], [6, -34], [17, -22, 1], [11, -21], [13, 4, 1]] : [[-14, 5, 1], [-14, -18], [-6, -tall, 1], [9, -22], [16, 3, 1]]), true, 6);
  solid(b, outer, { fill: near ? PELT : FAR, light: { color: near ? HAIR : "#8F8A84", angle: 1.75 - back, gap: 2.6, w: 1.6, reach: 0.4, alpha: 0.8 }, edge: INK, edgeA: 0.9, rim: IVORY, rimW: near ? 2 : 1.3 });
  if (near && !floppy) {
    const hollow = curve(put(e, [[-6, 3, 1], [-6, -14], [-3.500, -tall + 11, 1], [7, -17], [11, 2, 1]]), true, 5);
    fillIn(b.g, hollow, INK);
    b.g.beginPath();
    for (let i = 0; i < 9; i++) {
      const q0 = e(-6 + i * 1.8, 4);
      const q1 = e(-4 + i * 1.1, -14 - 11 * rough(i));
      spike(b.g, q0[0], q0[1], q1[0], q1[1], 1.9, 0.6);
    }
    ink(b.g, HAIR, 0.85);
    if (stage >= 3) {
      // a bite taken out of it
      const q = e(8, -tall * 0.55);
      fillIn(b.g, blob([[q[0] - 6, q[1] + 1, 1], [q[0] + 7, q[1] - 7], [q[0] + 8, q[1] + 6]], 4), "#0E0E10");
    }
  }
}

function headOf(b: Burin, h: Place, p: Pose, stage: Stage, S: number, turn: number) {
  const { g } = b;
  const open = p.jaw!;
  const pup = stage === 0;
  const sn = pup ? 0.72 : 1; // a pup's muzzle is short
  const X = (x: number) => (x < 44 ? x : 44 + (x - 44) * sn);
  const up: Place = (x, y) => h(X(x), y);
  const jawAt = inside(h, place(34, 10, 0.62 * open - 0.05));
  const lo: Place = (x, y) => jawAt((x < 10 ? x : 10 + (x - 10) * sn), y);
  ear(b, h, p, stage, false);
  // inside the mouth
  if (open > 0.03) {
    const mouth = blob([...put(up, [[40, 6], [62, 8], [84, 6], [97, 3]]), ...put(lo, [[53, -1], [40, 1], [22, 3], [6, 4]])], 4);
    fillIn(g, mouth, "#2A0A0E");
    const tongue = blob(put(lo, [[6, 4], [20, -1], [36, -3], [47, -1], [43, 4], [22, 8], [8, 9]]), 4);
    solid(b, tongue, { fill: "#8C1828", light: { color: "#F0707F", angle: turn + 1.3, gap: 2.8, w: 1.3, reach: 0.6 }, edge: INK });
    teeth(b, up, [[94, 4, 10], [86, 6, 5], [79, 7, 5], [71, 8, 6]], 1, S);
    teeth(b, lo, [[51, -2, 10], [44, 0, 4], [37, 1, 5]], -1, S);
  }
  const jaw = blob(put(lo, [[-14, 6], [-4, -1], [18, 1], [38, -1], [50, -5], [56, -3], [53, 3], [40, 7], [20, 11], [-2, 17], [-16, 18]]), 6);
  solid(b, jaw, { fill: "#1D1D20", light: { color: HAIR, angle: 1.2 + turn, gap: 2.8, w: 1.4, reach: 0.3, alpha: 0.6 }, edge: "#8F8A84", edgeA: 0.8, rim: IVORY, rimW: 1.4 });
  // the skull and the muzzle
  const skull = blob(put(up, [[-20, 14], [-17, -8], [-4, -26], [14, -34], [28, -33], [39, -26], [50, -18], [72, -14], [90, -13], [101, -10], [105, -3], [101, 3], [86, 6], [64, 8], [46, 9], [36, 16], [18, 28], [-6, 30]]), 6);
  fillIn(g, skull, PELT);
  line(g, skull, INK, 1.2, 0.9, true);
  clipTo(g, skull, () => {
    // hair of the face: short on the muzzle, longer towards the cheek
    for (const pass of [0, 1]) {
      g.beginPath();
      for (let i = 0; i < 420 * b.fine; i++) {
        const x = -18 + 118 * rough(i * 1.31);
        const y = -34 + 62 * rough(i * 2.17);
        const far = cl((92 - x) / 100);
        const l = 4 + 11 * far;
        const a = PI + 0.42 * (y + 4) / 30 * -1 - (x > 40 ? 0.1 : 0.15) + (rough(i * 3) - 0.5) * 0.4;
        const top = x > 48 ? -14 : -33 + abs(x - 18) * 0.35;
        const lit = cl(1.15 - (y - top) / (x > 48 ? 19 : 40));
        if (pass ? lit < 0.32 + 0.5 * rough(i * 5) : lit > 0.45) continue;
        // round the eye stays dark, the cheek is pale
        const eye = hypot(x - 41, (y + 15) * 1.3);
        if (pass && eye < 9) continue;
        const q0 = up(x, y);
        const q1 = up(x + cos(a) * l, y - sin(a) * l);
        spike(g, q0[0], q0[1], q1[0], q1[1], pass ? (0.7 + 1.5 * lit) * (0.6 + 0.4 * S) : 1.5);
      }
      ink(g, pass ? HAIR : INK, pass ? 0.86 : 0.8);
    }
    // the pale cheek and the light over the eye
    g.beginPath();
    for (let i = 0; i < 46 * b.fine; i++) {
      const f = rough(i * 1.9);
      const q0 = up(52 - 34 * f, 4 + 8 * f + 6 * rough(i * 4));
      const a = 2.5 + 0.5 * rough(i * 3);
      const l = 9 + 9 * f;
      const q1 = up(52 - 34 * f + cos(a) * l, 4 + 8 * f + 6 * rough(i * 4) + sin(a) * l);
      spike(g, q0[0], q0[1], q1[0], q1[1], 2.1);
    }
    for (let i = 0; i < 9; i++) {
      const q0 = up(45 - i * 2.2, -23 - i * 0.5);
      const q1 = up(37 - i * 2.4, -30 - i * 0.2);
      spike(g, q0[0], q0[1], q1[0], q1[1], 2.2);
    }
    ink(g, IVORY, 0.95);
  });
  rim(b, skull, IVORY, 2.6, 0.95, 0.1);
  // the ruff of the cheek goes over the neck
  g.beginPath();
  const m = MANE[stage];
  for (let i = 0; i < 20; i++) {
    const f = i / 19;
    const q0 = up(lerp(34, -16, f), lerp(15, -14, f ** 1.3) + 6 * sin(f * PI));
    const a = lerp(1.95, 3.5, f);
    const l = (15 + 9 * rough(i * 3)) * (0.6 + 0.4 * m);
    const q1 = up(lerp(34, -16, f) + cos(a) * l, lerp(15, -14, f ** 1.3) + 6 * sin(f * PI) + sin(a) * l);
    spike(g, q0[0], q0[1], q1[0], q1[1], 7 * S, 1.5);
  }
  ink(g, PELT);
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const f = i / 25;
    const x = lerp(36, -14, f);
    const y = lerp(13, -13, f ** 1.3) + 6 * sin(f * PI);
    const a = lerp(1.95, 3.5, f) + 0.2 * (rough(i) - 0.5);
    const l = (13 + 9 * rough(i * 7)) * (0.6 + 0.4 * m);
    const q0 = up(x, y);
    const q1 = up(x + cos(a) * l, y + sin(a) * l);
    spike(g, q0[0], q0[1], q1[0], q1[1], 2.7 * S, 1.2);
  }
  ink(g, HAIR, 0.92);
  // lip, whiskers
  g.beginPath();
  const lip = curve(put(up, [[102, 3], [88, 6.500], [66, 8.500], [48, 9], [40, 4]]), false, 4);
  for (let i = 0; i + 1 < lip.length; i++) cut(g, lip[i]![0], lip[i]![1], lip[i + 1]![0], lip[i + 1]![1], 1.6);
  for (let i = 0; i < 8; i++) {
    const q = up(74 + (i % 4) * 5, -1 + Math.floor(i / 4) * 3.6);
    g.moveTo(q[0] + 1, q[1]);
    g.arc(q[0], q[1], 1, 0, 7);
  }
  ink(g, INK);
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const q0 = up(78 + i * 4, 1.500);
    const q1 = up(60 + i * 5, 15 + i * 3);
    cut(g, q0[0], q0[1], q1[0], q1[1], 0.5, 2.5);
  }
  ink(g, IVORY, 0.7);
  // nose
  const nose = blob(put(up, [[95, -12], [103, -11.500], [107, -6], [105, 0], [99, 0], [96, -5]]), 5);
  fillIn(g, nose, "#070708");
  g.beginPath();
  const n0 = up(97, -10.5);
  const n1 = up(104.500, -9);
  cut(g, n0[0], n0[1], n1[0], n1[1], 1.1, -0.8);
  ink(g, IVORY, 0.95);
  // the eye
  const lid = cl(p.lid!);
  const e = inside(up, place(42, -15, 0.24, pup ? 1.25 : 0.86));
  if (lid < 0.92) {
    const eye = curve(put(e, [[-7.500, -1.500, 1], [-2, -5.500 * (1 - lid)], [4, -4 * (1 - lid)], [9, 2, 1], [2, 3.800]]), true, 5);
    fillIn(g, curve(put(e, [[-11, -2, 1], [-3, -8.500], [6, -6.500], [13, 3.500, 1], [2, 6.500]]), true, 5), "#060607");
    fillIn(g, eye, CRIMSON);
    clipTo(g, eye, () => {
      const q = e(1.4, -1);
      fillIn(g, oval(q[0], q[1], 2.3 * S * (pup ? 1.6 : 1), 2.9 * S * (pup ? 1.6 : 1), 0, 14), "#060607");
      const s = e(-0.6, -2.6);
      fillIn(g, oval(s[0], s[1], 1.2 * S, 1.2 * S, 0, 8), "#FFFFFF");
    });
    line(g, eye, "#F0707F", 0.8, 0.8, true);
  } else {
    g.beginPath();
    const q0 = e(-9, -2);
    const q1 = e(10, 2.500);
    cut(g, q0[0], q0[1], q1[0], q1[1], 2.2, 2.6);
    ink(g, "#060607");
    g.beginPath();
    cut(g, q0[0], q0[1] + 1.6, q1[0], q1[1] + 1.6, 0.9, 2.6);
    for (let i = 0; i < 4; i++) {
      const a = e(-3 + i * 3.4, 3.400);
      const c = e(-1 + i * 4, 7);
      spike(g, a[0], a[1], c[0], c[1], 1.1);
    }
    ink(g, IVORY, 0.9);
  }
  ear(b, h, p, stage, true);
  if (stage >= 3) {
    // the scar across the eye
    for (const [w, c] of [[2.6, INK], [1.2, "#F7F3EC"]] as const) {
      g.beginPath();
      const q0 = up(36, -33);
      const q1 = up(53, -1);
      cut(g, q0[0], q0[1], q1[0], q1[1], w, 2);
      const q2 = up(31, -32);
      const q3 = up(35, -22);
      cut(g, q2[0], q2[1], q3[0], q3[1], w * 0.7, 2);
      ink(g, c);
    }
  }
}
function teeth(b: Burin, at: Place, list: readonly (readonly [number, number, number])[], s: number, S: number) {
  b.g.beginPath();
  for (const [x, y, l] of list) {
    const p = at(x, y);
    const q = at(x - 2, y + s * l);
    spike(b.g, p[0], p[1], q[0], q[1], (l > 8 ? 4.4 : 3.6) * S, 0.6);
  }
  ink(b.g, IVORY);
}

function draw(b: Burin, p: Pose, stage: Stage, t: number) {
  const { g } = b;
  const S = SIZE[stage];
  const at = place(HOME, FLOOR, 0, S);
  const L = p.lift!;
  const br = p.breath!;
  const m = MANE[stage];
  const swish = sin(t * 2.3) * p.tail!;
  // where the head is: low on the paws, or high under the moon
  const H = HEAD[stage];
  const hb: P = [lerp(116, 92, p.neck!) - 8 * p.stretch!, lerp(-44, -196, p.neck!) - 10 * p.stretch! - 0.8 * br * (1 - p.neck!)];
  const turn = lerp(0.2, -1.02, p.howl!) + p.nod!;
  const low = near(p, "lift", 0.02) + near({ br }, "br", 1);
  const seat = near({ swish }, "swish", 0.04);
  keep(b, "far legs", low, [290, 230, 260, 160], (b) => {
  const farFore = limb(at, S, [[62, -50 - 22 * L, 20], [lerp(48, 78, L), lerp(-18, -44, L), 13], [lerp(104, 100, L), -11, 9.5], [146, -9, 8.5]]);
  pelt(b, farFore, S, { tuft: 3, lay: 1, rows: 5, cols: 22, len: 12, seed: 3, near: false });
  paw(b, inside(at, place(152, -5, 0, 0.92)), S, false, 0.8);
  });
  keep(b, "back", low, [60, 170, 400, 230], (b) => {
  const torso = limb(at, S, [[-168, -44, 34], [-142, -54, 47], [-84, -60 - 4 * L, 51 + 0.7 * br], [-22, -62 - 14 * L, 52 + 1.6 * br], [32, -66 - 30 * L, 50 + 1.6 * br], [66, -66 - 40 * L, 40]], 8);
  pelt(b, torso, S, { tuft: 7 * (0.6 + 0.4 * m), lay: -1, rows: 13, cols: 58, len: 21, seed: 1, right: 0.6, step: 0.032 });
  });
  keep(b, "haunch", "", [100, 240, 200, 150], (b) => {
  const { g } = b;
  const haunch = limb(at, S, [[-160, -78, 6], [-142, -64, 30], [-116, -48, 39], [-90, -34, 33], [-78, -20, 22]], 7, false);
  fillIn(g, haunch.outline, PELT);
  coat(b, haunch, { rows: 11, cols: 24, len: 18 * S, w: 1.9, lay: 1, light: HAIR, dark: "#0B0B0D", la: 0.85, seed: 9 });
  {
    // its line, only on the side of the flank
    const edge = Array.from({ length: 16 }, (_, i) => haunch.at(0.1 + i * 0.058, -1));
    g.beginPath();
    for (let i = 0; i + 1 < edge.length; i++) spike(g, edge[i]![0], edge[i]![1], edge[i + 1]![0] + 7 * S, edge[i + 1]![1] + 3 * S, 3.2 * S, 1);
    ink(g, INK);
  }
  const shank = limb(at, S, [[-104, -16, 14], [-84, -9, 11], [-52, -9, 9.500]]);
  pelt(b, shank, S, { tuft: 3, lay: 1, rows: 5, cols: 18, len: 11, seed: 5 });
  paw(b, inside(at, place(-44, -5, 0, 1)), S, true);
  });
  // neck and mane
  const nk = p.neck!;
  const sway = Math.round(sin(t * 1.8) * p.tail! * 3) / 3;
  keep(b, "neck", low + near(p, "neck howl stretch nod", 0.015) + sway, [230, 60, 300, 340], (b) => {
  const { g } = b;
  const neck = limb(at, S, [[2, -62 - 22 * L, 50], [lerp(44, 40, nk), lerp(-72, -104, nk), lerp(46, 50, nk)], [lerp(82, 66, nk), lerp(-62, -152, nk), lerp(36, 39, nk) + 2 * p.stretch!], [hb[0] - 4 * cos(turn), hb[1] - 4 * sin(turn), 27 * (0.6 + 0.4 * H)]], 8);
  pelt(b, neck, S, { tuft: 17 * m, lay: -1, rows: 13, cols: 32, len: 24 * (0.6 + 0.4 * m), seed: 13, step: 0.055 });
  // the locks of the chest
  g.beginPath();
  const locks = Math.round(15 * (0.7 + 0.3 * m));
  const roots = Array.from({ length: locks }, (_, i) => {
    const q = neck.at(0.3 + 0.5 * rough(i * 3.3), 0.25 + 0.6 * rough(i * 5.1));
    const a = PI / 2 + 0.5 * (rough(i) - 0.2) + 0.05 * sway * (i % 2 ? 1 : -0.6);
    return [q[0], q[1], a, (26 + 16 * rough(i * 7)) * m * S] as const;
  });
  for (const [x, y, a, l] of roots) spike(g, x, y, x + cos(a) * l, y + sin(a) * l, 11 * S, 4);
  ink(g, "#1A1A1D");
  g.beginPath();
  for (const [x, y, a, l] of roots) for (const d of [-0.1, 0.06]) spike(g, x + d * 30, y, x + cos(a + d) * l, y + sin(a + d) * l, 2.6 * S, 4);
  ink(g, HAIR, 0.85);
  if (stage === 4) collar(b, neck, S);
  });
  keep(b, "foreleg", low, [260, 220, 240, 170], (b) => {
  const fore = limb(at, S, [[30, -52 - 26 * L, 27], [lerp(24, 48, L), lerp(-20, -44, L), 16], [lerp(76, 70, L), -12, 11.500], [120, -10, 9.500]]);
  pelt(b, fore, S, { tuft: 4, lay: 1, rows: 7, cols: 30, len: 15, seed: 21, left: 0.7 });
  paw(b, inside(at, place(128, -5, 0, 1.04)), S, true);
  });
  // the tail comes round in front
  keep(b, "tail", seat, [40, 300, 240, 110], (b) => {
  const tail = limb(at, S, [[-178, -36, 12], [-208, -22 - 3 * swish, 17], [-196, 2 - 2 * swish, 20], [-150, 8 - 5 * swish, 21], [-98, 5 - 12 * swish, 16], [-62, 1 - 18 * swish, 4]], 8);
  pelt(b, tail, S, { tuft: 11 * (0.7 + 0.3 * m), lay: 1, rows: 8, cols: 40, len: 22, seed: 31, step: 0.04 });
  });
  keep(b, "head", `${Math.round(turn * 90)},${Math.round(hb[0] * 1.5)},${Math.round(hb[1] * 1.5)},` + near(p, "jaw lid ears", 0.03), [230, 20, 400, 390], (b) => headOf(b, inside(at, place(hb[0], hb[1], turn, H)), p, stage, S * H, turn));
  if (stage === 4) braids(b, inside(at, place(hb[0], hb[1], turn, H)), t, S, p.neck!);
  // its voice: rings that go up to the moon
  if (p.voice! > 0.02) {
    const h = inside(at, place(hb[0], hb[1], turn, H));
    const q = h(112, 2);
    for (let i = 0; i < 6; i++) {
      const f = (t * 0.62 + i / 6) % 1;
      const r = 14 + 190 * f * (0.6 + 0.4 * S);
      const w = 0.5 - 0.12 * f;
      const arc = Array.from({ length: 15 }, (_, j) => {
        const a = turn + lerp(-w, w, j / 14);
        return [q[0] + cos(a) * r, q[1] + sin(a) * r] as P;
      });
      g.beginPath();
      for (let j = 0; j < 14; j++) if (rough(j * 3 + i) > 0.12) cut(g, arc[j]![0], arc[j]![1], arc[j + 1]![0], arc[j + 1]![1], 1.5 * sin(PI * (j + 0.5) / 14) * (1 - f * 0.5));
      ink(g, IVORY, p.voice! * sin(PI * f) * 0.95);
    }
  }
}

/** Fangs of what it beat, on a cord. */
function collar(b: Burin, neck: Tube, S: number) {
  const { g } = b;
  const cord = Array.from({ length: 13 }, (_, i) => {
    const v = -0.95 + (1.9 * i) / 12;
    return neck.at(0.6 - 0.09 * (1 - v * v), v);
  });
  line(g, cord, INK, 4.5 * S);
  line(g, cord, CRIMSON, 2.2 * S);
  cord.forEach((q, i) => {
    if (i < 2 || i > 11) return;
    const l = (i % 2 ? 15 : 10) * S;
    g.beginPath();
    spike(g, q[0], q[1], q[0] + 2, q[1] + l, 7 * S, 1);
    ink(g, INK);
    g.beginPath();
    spike(g, q[0], q[1] + 1, q[0] + 2, q[1] + l - 1, 4.6 * S, 1);
    ink(g, IVORY);
  });
}
/** Two braids behind the ear, with beads of bone. */
function braids(b: Burin, h: Place, t: number, S: number, up: number) {
  const { g } = b;
  for (const k of [0, 1]) {
    const q = h(-10 - k * 9, -2 + k * 5);
    let x = q[0];
    let y = q[1];
    for (let i = 0; i < 7; i++) {
      const a = PI / 2 + 0.5 * up * (1 - i / 7) + 0.09 * sin(t * 1.6 - i * 0.5 + k);
      const nx = x + cos(a) * 8.500 * S;
      const ny = y + sin(a) * 8.500 * S;
      const bead = i === 3 || i === 6;
      const s = (i % 2 ? 1 : -1) * 0.35;
      const poly = oval((x + nx) / 2, (y + ny) / 2, 5.600 * S, (bead ? 4.400 : 3.200) * S, a + (bead ? 0 : s), 14);
      fillIn(g, poly, bead ? (i === 3 ? CRIMSON : IVORY) : "#2C2C31");
      line(g, poly, bead ? INK : HAIR, 1, 0.9, true);
      x = nx;
      y = ny;
    }
  }
}

function pine(b: Burin, x: number, y: number, h: number, seed: number, near: boolean) {
  const { g } = b;
  g.beginPath();
  cut(g, x, y - h, x, y, near ? 2.2 : 1.2);
  const n = Math.round(h / (near ? 5 : 6));
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const yy = y - h + h * f * 0.96;
    for (const s of [-1, 1]) {
      const l = h * 0.24 * f ** 0.85 * (0.65 + 0.5 * rough(seed + i * 3 + s));
      spike(g, x, yy, x + s * l, yy + l * 0.42, near ? 3 : 1.7, -s * l * 0.07);
    }
  }
  ink(g, near ? "#2C2C31" : "#3A3A40", near ? 1 : 0.9);
  g.beginPath();
  for (let i = 1; i < n; i++) {
    const f = i / n;
    const yy = y - h + h * f * 0.96;
    const l = h * 0.24 * f ** 0.85 * (0.65 + 0.5 * rough(seed + i * 3 + 1));
    spike(g, x + l * 0.2, yy, x + l, yy + l * 0.4, near ? 1.2 : 0.8, -l * 0.07);
  }
  ink(g, "#CFC9BE", near ? 0.7 : 0.4);
}

function scene(b: Burin, stage: Stage) {
  const { g } = b;
  const r = 78;
  const x = 604;
  const y = 104;
  fillIn(g, oval(x, y, r, r, 0, 60), "#101013");
  g.save();
  g.translate(x - r, y - r);
  g.scale(r / 100, r / 100);
  g.fillStyle = "#E6DFD1";
  g.globalAlpha = 0.95;
  g.fill(new Path2D(moonEngraving(moonPhase(), 44)));
  g.restore();
  line(g, oval(x, y, r + 5, r + 5, 0, 80), "#54545C", 0.8, 0.8, true);
  // clouds: long cuts across the disc
  g.beginPath();
  for (let i = 0; i < 24; i++) {
    const cx = x - 120 + 210 * rough(i * 3.7);
    const cy = y + 26 + 34 * rough(i * 5.1);
    const l = 40 + 80 * rough(i * 7.9);
    cut(g, cx - l / 2, cy, cx + l / 2, cy + 1, 1.5);
  }
  ink(g, "#0E0E10");
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const cx = x - 130 + 240 * rough(i * 4.7);
    const cy = y + 30 + 40 * rough(i * 6.1);
    const l = 30 + 90 * rough(i * 2.9);
    cut(g, cx - l / 2, cy, cx + l / 2, cy + 1, 0.55);
  }
  ink(g, "#8F8A84", 0.8);
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const sx = 16 + 730 * rough(i * 3.3);
    const sy = 12 + 190 * rough(i * 5.9);
    if (hypot(sx - x, sy - y) < r + 20 || (sx < 300 && sy < 175)) continue; // the words stand there
    star(g, sx, sy, 1.400 + 3.200 * rough(i * 9.1) ** 3);
  }
  ink(g, IVORY, 0.75);
  for (let i = 0; i < 17; i++) pine(b, 14 + i * 46 + 18 * rough(i), 344 + 8 * rough(i * 2), (i < 5 ? 56 : 70) + (i < 5 ? 24 : 62) * rough(i * 3.3), i * 7, false);
  for (const [px, h] of [[14, 104], [52, 74], [706, 170], [748, 220]] as const) pine(b, px, 372, h, px, true);
  // the rock
  const rock = curve([[-6, 384], [40, 372], [84, 358, 1], [180, 361], [330, 359], [470, 360], [536, 364, 1], [566, 384], [616, 392, 1], [690, 402], [770, 412], [770, 440, 1], [-6, 440, 1]], true, 5);
  fillIn(g, rock, "#1A1A1D");
  clipTo(g, rock, () => {
    // facets, each cut its own way
    for (let i = 0; i < 26; i++) {
      const fx = 20 + 730 * rough(i * 2.3);
      const fy = 372 + 60 * rough(i * 4.1);
      const at = place(fx, fy, 0.3 * (rough(i) - 0.5), 30 + 26 * rough(i * 3), 9 + 8 * rough(i * 5));
      const f = put(at, [[-1, 0.3], [-0.4, -0.8], [0.7, -0.6], [1, 0.4], [0.1, 0.9]]) as unknown as P[];
      hatch(b, f, { angle: 1.2 + 0.7 * rough(i * 7), gap: 3.4, w: 1.7, reach: 0.75, color: "#9A958D", alpha: 0.55 });
      line(g, f, "#0E0E10", 1.4, 0.9, true);
    }
  });
  rim(b, rock, IVORY, 2.4, 0.9, 0.2);
  // grass in the cracks, bones for the old ones
  g.beginPath();
  for (let i = 0; i < 44; i++) {
    const gx = i % 2 ? 20 + 80 * rough(i) : 520 + 210 * rough(i);
    const gy = i % 2 ? 380 - gx * 0.13 : 362 + (gx - 520) * 0.2;
    spike(g, gx, gy + 4, gx + 8 * (rough(i * 3) - 0.4), gy - 8 - 12 * rough(i * 5), 1.6, 1);
  }
  ink(g, "#8F8A84", 0.8);
  if (stage >= 3) {
    for (const [bx, by, a] of [[600, 396, 0.3], [628, 401, -0.5]] as const) {
      const at = place(bx, by, a, 1);
      const bone = blob(put(at, [[-20, -5], [-14, -2.500], [14, -2.500], [20, -6], [25, -1], [20, 1], [24, 5], [18, 6], [13, 2.500], [-14, 2.500], [-20, 6], [-24, 2], [-20, 0], [-25, -3]]), 4);
      solid(b, bone, { fill: "#8F8A84", light: { color: IVORY, angle: a + 1.400, gap: 2.400, w: 1.600, reach: 0.700 }, edge: INK, edgeA: 1 });
    }
  }
}

export const wolf: Beast = {
  w: 760,
  h: 430,
  light: -0.95,
  rest: { breath: 0, lift: 0, neck: 0, howl: 0, stretch: 0, nod: 0, jaw: 0, lid: 1, ears: 0.15, tail: 0, voice: 0 },
  lasts: 7,
  peak: 3.4,
  stir: (f) => ({ ears: 0.15 - 0.34 * sin(PI * f) * (0.6 + 0.4 * sin(f * 22)), breath: 1.8 * sin(PI * f), tail: 0.7 * sin(PI * f), nod: -0.05 * sin(PI * f), lid: 1 - 0.3 * sin(PI * f) }),
  act: (t) => ({
    breath: track(t, [[0.8, 0], [2.3, 3], [2.7, 2], [5, -2], [6.3, 0]]),
    lift: track(t, [[0.45, 0], [1.2, 0.7], [1.9, 1.05], [2.3, 0.96], [5.3, 1], [6.8, 0]]),
    neck: track(t, [[0.4, 0], [1.1, 0.6], [1.5, 0.64], [2.3, 0.92], [2.7, 1.04], [5, 1], [6.7, 0]]),
    howl: track(t, [[1.2, 0], [1.7, 0.1], [2.55, 1.08], [2.9, 1], [4.9, 1], [5.5, 0.35], [6.7, 0]]),
    stretch: track(t, [[2.3, 0], [2.9, 1], [4.8, 0.9], [5.3, 0]]),
    nod: track(t, [[0.4, 0], [1.1, -0.34], [1.6, -0.2], [2.3, 0.05], [3, 0], [3.4, 0.03], [3.8, -0.03], [4.2, 0.03], [4.9, 0], [5.6, 0.1], [6.7, 0]]),
    jaw: track(t, [[2.45, 0], [2.8, 0.62], [4.5, 0.55], [5, 0]]),
    lid: track(t, [[0.15, 1], [0.45, 0.4], [0.6, 0.75], [0.95, 0], [2.3, 0], [2.7, 1], [4.8, 1], [5.2, 0], [6.1, 0.1], [6.8, 1]]),
    ears: track(t, [[0.2, 0.15], [0.35, -0.1], [0.5, 0.2], [0.9, -0.08], [2.2, 0], [2.7, 1], [4.7, 1], [5.3, 0], [6.7, 0.15]]),
    tail: track(t, [[0.8, 0], [1.6, 0.6], [5.4, 0.7], [6.8, 0]]),
    voice: track(t, [[2.6, 0], [3, 1], [4.5, 1], [5.1, 0]]),
  }),
  scene,
  draw,
};
