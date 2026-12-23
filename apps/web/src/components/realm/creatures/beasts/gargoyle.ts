import { INK, IVORY, MAGIC } from "../../palette";
import { blob, cl, clipTo, curve, cut, fillIn, hatch, ink, inside, keep, lerp, line, mirror, near, oval, place, put, ramp, rim, rings, rough, solid, spike, tube, type Burin, type C, type Look, type P, type Place } from "../ink";
import { track, type Beast, type Pose, type Stage } from "./kit";

const { sin, cos, PI } = Math;
const [BONE] = MAGIC.dominion;
const SIZE = [0.86, 0.68, 0.8, 0.88, 0.93] as const;
const FLOOR = 424;
const MID = 240;

/** Stone: grey and cut coarse while it sleeps, darker and finer once it lives. */
const stone = (life: number, near = 1): Look => ({
  fill: near ? (life > 0.5 ? "#232327" : "#2B2B2F") : "#1B1B1E",
  light: { color: life > 0.5 ? "#E6DFD1" : BONE, angle: 1.05, gap: 3.1, w: 1.9, reach: near ? 0.42 : 0.3, alpha: near ? 0.82 : 0.45, bend: 0.1 },
  shade: { color: INK, angle: 0.75, gap: 3.4, w: 2.2, reach: 0.42, alpha: 0.85 },
  edge: "#9A958D",
  edgeA: near ? 0.6 : 0.35,
  rim: IVORY,
  rimW: near ? 2.3 : 1.3,
  rimA: near ? 0.95 : 0.6,
});

/** One wing: an arm, a claw at the wrist, four fingers and the skin between them. */
function wing(b: Burin, at: Place, open: number, k: number, stage: Stage, life: number, t: number) {
  const { g } = b;
  const o = open;
  const S: P = [40, -176];
  const E: P = [lerp(82, 98, o), lerp(-196, -200, o)];
  const W: P = [lerp(66, 116, o) * (0.7 + 0.3 * k), lerp(-262, -284, o) * (0.8 + 0.2 * k)];
  const beat = 0.05 * sin(t * 8) * o;
  const tip = (i: number): P => {
    const f = i / 3;
    const a = lerp(lerp(74, 98, f), lerp(-34, 82, f ** 0.85), o) * (PI / 180) + beat * (1 + i);
    const l = lerp(lerp(196, 128, f), lerp(136, 118, f), o) * k;
    return [W[0] + cos(a) * l, W[1] + sin(a) * l];
  };
  const tips = [0, 1, 2, 3].map(tip);
  const root: P = [36, lerp(-92, -88, o)];
  // the skin: its lower edge is scalloped between the fingers
  const sag = (p: P, q: P, d: number): C => {
    const mx = (p[0] + q[0]) / 2;
    const my = (p[1] + q[1]) / 2;
    return [lerp(mx, W[0], d), lerp(my, W[1], d)];
  };
  const skin = curve(put(at, [[S[0], S[1], 1], [E[0], E[1]], [W[0], W[1], 1], [tips[0]![0], tips[0]![1], 1], sag(tips[0]!, tips[1]!, 0.2), [tips[1]![0], tips[1]![1], 1], sag(tips[1]!, tips[2]!, 0.2), [tips[2]![0], tips[2]![1], 1], sag(tips[2]!, tips[3]!, 0.2), [tips[3]![0], tips[3]![1], 1], sag(tips[3]!, root, 0.16), [root[0], root[1], 1]]), true, 5);
  fillIn(g, skin, life > 0.5 ? "#1C1A1C" : "#232327");
  clipTo(g, skin, () => {
    // folds hang from the fingers
    const w = at(W[0], W[1]);
    g.beginPath();
    for (let i = 0; i < 3; i++)
      for (let j = 1; j < 9 * b.fine; j++) {
        const f = j / 9;
        const p = tips[i]!;
        const q = tips[i + 1]!;
        const m = at(lerp(p[0], q[0], f), lerp(p[1], q[1], f));
        const near = 0.24 + 0.2 * rough(i * 7 + j);
        spike(g, m[0], m[1], lerp(m[0], w[0], 1 - near * 1.6), lerp(m[1], w[1], 1 - near * 1.6), 2.3 - 1.4 * Math.abs(f - 0.5), 3 * (f - 0.5));
      }
    ink(g, "#8F8A84", 0.75);
    hatch(b, skin, { angle: 0.2, gap: 4.6, w: 1.6, reach: 0.4, from: "shade", color: INK, alpha: 0.75 });
    if (stage >= 3) {
      // tears of old fights
      for (const [i, f] of [[1, 0.42], [2, 0.6]] as const) {
        const p = tips[i]!;
        const q = tips[i + 1]!;
        const hole = at(lerp(lerp(p[0], q[0], f), W[0], 0.22), lerp(lerp(p[1], q[1], f), W[1], 0.22));
        fillIn(g, blob([[hole[0], hole[1] - 9], [hole[0] + 4, hole[1]], [hole[0] + 1, hole[1] + 12], [hole[0] - 5, hole[1] + 2]], 4), "#0E0E10");
      }
    }
  });
  line(g, skin, "#9A958D", 0.9, 0.7, true);
  rim(b, skin, IVORY, 1.6, 0.75, 0.2);
  // fingers
  tips.forEach((q, i) => {
    const m: P = [lerp(W[0], q[0], 0.5) + 5 * (1 - o), lerp(W[1], q[1], 0.5) - 3 * o];
    const f = tube([[W[0], W[1], 5.4 - i * 0.6], [m[0], m[1], 3.4], [q[0], q[1], 0.8]].map(([x, y, r]) => [...at(x!, y!), r!] as [number, number, number]), 6);
    solid(b, f.outline, { fill: "#34343A", rim: IVORY, rimW: 1.7, edge: INK, edgeA: 0.8 });
  });
  const arm = tube([[S[0] - 6, S[1] + 6, 13], [E[0], E[1], 9.5], [W[0], W[1], 6.5]].map(([x, y, r]) => [...at(x!, y!), r!] as [number, number, number]), 7);
  solid(b, arm.outline, { fill: "#2C2C31", edge: INK, edgeA: 0.8, rim: IVORY, rimW: 2.2 });
  rings(b, arm, { gap: 3.6, w: 1.7, reach: 0.5, color: "#E6DFD1", alpha: 0.8 });
  // the claw of the wrist
  const c0 = at(W[0], W[1]);
  const c1 = at(W[0] - 3 - 6 * (1 - o), W[1] - 27);
  g.beginPath();
  spike(g, c0[0], c0[1], c1[0], c1[1], 9, 3);
  ink(g, INK);
  g.beginPath();
  spike(g, c0[0], c0[1], c1[0], c1[1], 6, 3);
  ink(g, IVORY);
}

function claw(b: Burin, at: Place, dirs: readonly number[], l: number, look: Look) {
  for (const a of dirs) {
    const q: P = [cos(a) * l, sin(a) * l * 0.8];
    const u = at(1, 0);
    const o = at(0, 0);
    const k = Math.hypot(u[0] - o[0], u[1] - o[1]);
    const f = tube([[...at(0, 0), 7 * k], [...at(q[0] * 0.55, q[1] * 0.5 - 6), 6.4 * k], [...at(q[0], q[1]), 5 * k]], 5);
    solid(b, f.outline, { ...look, light: { ...look.light!, angle: a + 1.4, reach: 0.5 } });
    const p0 = at(q[0], q[1] - 1);
    const p1 = at(q[0] * 1.08, q[1] + 17);
    b.g.beginPath();
    spike(b.g, p0[0], p0[1], p1[0], p1[1], 8.5 * k, 1.5);
    ink(b.g, INK);
    b.g.beginPath();
    spike(b.g, p0[0], p0[1], p1[0], p1[1], 5.6 * k, 1.5);
    ink(b.g, IVORY);
  }
}

function head(b: Burin, at: Place, p: Pose, stage: Stage) {
  const { g } = b;
  const life = p.life!;
  const look = stone(life);
  const turn = p.yaw!;
  /** The front of the face slides on the skull when it turns. */
  const f = (x: number, y: number, z = 1): P => at(x * (1 - 0.1 * Math.abs(turn)) + turn * 13 * z, y);
  const open = p.jaw!;
  // ears
  for (const s of [-1, 1] as const) {
    const e = curve(put((x, y) => at(x, y), [[s * 38, -14, 1], [s * 58, -30 - 6 * p.ears!], [s * 92, -44 - 16 * p.ears!, 1], [s * 80, -16], [s * 62, 4], [s * 40, 12, 1]]), true, 5);
    solid(b, e, { ...look, light: { ...look.light!, reach: 0.3 } });
    const inner = curve(put((x, y) => at(x, y), [[s * 46, -10, 1], [s * 62, -24 - 5 * p.ears!], [s * 82, -38 - 14 * p.ears!, 1], [s * 70, -15], [s * 52, 2]]), true, 4);
    fillIn(g, inner, INK, 0.9);
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const q0 = at(s * (50 + i * 5), -10 - i * 4.5);
      const q1 = at(s * (58 + i * 5), 0 - i * 5.5);
      cut(g, q0[0], q0[1], q1[0], q1[1], 0.9);
    }
    ink(g, "#8F8A84", 0.8);
  }
  // horns
  const h = [0, 0.4, 0.66, 0.84, 0.98][stage]!;
  if (h)
    for (const s of [-1, 1] as const) {
      const broken = stage === 4 && s === 1;
      const pts: [number, number, number][] = [[s * 24, -40, 12.5], [s * (38 + 10 * h), -62 - 12 * h, 11], [s * (46 + 32 * h), -76 - 42 * h, 8], [s * (34 + 30 * h), -84 - 74 * h, 4.4], [s * (16 + 22 * h), -88 - 92 * h, 0.6]];
      const use = broken ? pts.slice(0, 4) : pts;
      const horn = tube(use.map(([x, y, r]) => [...at(x, y), r * (0.7 + 0.3 * h)] as [number, number, number]), 7);
      solid(b, horn.outline, { fill: "#26262A", edge: "#9A958D", edgeA: 0.8, rim: IVORY, rimW: 2.4 });
      rings(b, horn, { gap: 4.4, w: 2.6, reach: 0.82, color: "#E6DFD1", alpha: 0.92, bow: 0.5 });
      if (broken) {
        const e = pts[3]!;
        const q = at(e[0], e[1]);
        line(g, [[q[0] - 5, q[1] + 3], [q[0] - 2, q[1] - 2], [q[0] + 1, q[1] + 2], [q[0] + 5, q[1] - 1]], INK, 5);
        line(g, [[q[0] - 5, q[1] + 5], [q[0] - 2, q[1]], [q[0] + 1, q[1] + 4], [q[0] + 5, q[1] + 1]], IVORY, 1.2);
      }
    }
  // the jaw goes down with the mouth
  const jd = 25 * open;
  if (open > 0.02) {
    const mouth = blob(put((x, y) => f(x, y, 1), mirror([[0, 22], [18, 21], [29, 25], [27, 36 + jd * 0.8], [14, 42 + jd], [0, 44 + jd]])), 5);
    fillIn(g, mouth, "#090909");
    hatch(b, mouth, { angle: 0.1, gap: 3.4, w: 1.4, reach: 0.7, from: "shade", color: "#6B1220", alpha: 0.9 });
    const tongue = blob(put((x, y) => f(x, y, 1), mirror([[0, 34 + jd * 0.5], [9, 33 + jd * 0.6], [11, 42 + jd * 0.9], [0, 47 + jd]])), 4);
    solid(b, tongue, { fill: "#7C1423", light: { color: "#F0707F", angle: 1.5, gap: 2.6, w: 1.2, reach: 0.5 } });
  }
  const jaw = blob(put((x, y) => f(x, y, 0.9), mirror([[0, 37 + jd], [14, 34 + jd], [27, 26 + jd * 0.9], [37, 12 + jd * 0.45], [40, 26 + jd * 0.55], [30, 47 + jd], [13, 59 + jd], [0, 62 + jd]])), 5);
  solid(b, jaw, look);
  // lower fangs
  g.beginPath();
  for (const s of [-1, 1]) {
    for (const [x, l] of [[21, 15], [12, 7]] as const) {
      const q0 = f(s * x, 35 + jd * 0.97);
      const q1 = f(s * (x + 1.5), 35 - l + jd * 0.97);
      spike(g, q0[0], q0[1], q1[0], q1[1], 6, s * 0.8);
    }
  }
  if (stage > 0) ink(g, IVORY);
  // skull and cheeks
  const skull = blob(put(at, mirror([[0, -48], [18, -49], [36, -42], [47, -24], [50, -4], [44, 10], [35, 25], [27, 28], [18, 22], [8, 24], [0, 25]])), 6);
  solid(b, skull, look);
  // cheek folds
  g.beginPath();
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      const q0 = f(s * (15 + i * 6), 6 + i * 1.5);
      const q1 = f(s * (25 + i * 7), 24 - i * 6);
      cut(g, q0[0], q0[1], q1[0], q1[1], 1.9, -s * 3);
    }
  ink(g, INK, 0.95);
  // eye hollows
  for (const s of [-1, 1] as const) {
    const hole = blob(put((x, y) => f(x, y, 1), [[s * 8, -9], [s * 18, -17], [s * 33, -17], [s * 37, -7], [s * 27, 1], [s * 13, 1]]), 5);
    fillIn(g, hole, "#0A0A0B");
    const lit = cl(p.eyes!);
    if (lit > 0.02) {
      const slit = blob(put((x, y) => f(x, y, 1), [[s * 12, -2, 1], [s * 21, -5 - 8 * lit], [s * 34, -14 - 3 * lit, 1], [s * 32, -6], [s * 22, -1 + 1.5 * lit]]), 5);
      fillIn(g, slit, "#FFF7E6");
      const pu = f(s * 22 + p.look! * 4 + turn * 2, -6.5 - lit);
      fillIn(g, oval(pu[0], pu[1], 1.9, 5 * lit, 0, 14), "#0A0A0B");
      // light runs out of the hollow, in a few cuts
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = -PI / 2 + s * (0.5 + i * 0.24);
        const q0 = f(s * 24 + cos(a) * 14, -8 + sin(a) * 11);
        const q1 = f(s * 24 + cos(a) * (18 + 5 * lit), -8 + sin(a) * (15 + 5 * lit));
        cut(g, q0[0], q0[1], q1[0], q1[1], 0.9 * lit);
      }
      ink(g, "#FFF7E6", 0.8);
    } else {
      // asleep: a lid of stone
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const q0 = f(s * (13 + i * 3.6), -13 - 0.6 * i);
        const q1 = f(s * (14 + i * 3.6), -4);
        cut(g, q0[0], q0[1], q1[0], q1[1], 1);
      }
      ink(g, "#8F8A84", 0.75);
      const q0 = f(s * 11, -4);
      const q1 = f(s * 34, -6);
      g.beginPath();
      cut(g, q0[0], q0[1], q1[0], q1[1], 1.6, s * 2);
      ink(g, IVORY, 0.7);
    }
  }
  // the brow, one heavy fold that frowns
  const fr = p.frown! * 4;
  const brow = blob(put((x, y) => f(x, y, 1.05), mirror([[0, -6 + fr], [9, -6 + fr], [21, -13 + fr * 0.5], [37, -20], [50, -17], [53, -30], [40, -40], [22, -34], [8, -22 + fr], [0, -20 + fr]])), 5);
  solid(b, brow, { ...look, rimW: 2.6 });
  g.beginPath();
  for (let i = -1; i <= 1; i++) {
    const q0 = f(i * 7, -38);
    const q1 = f(i * 4, -21 + fr);
    cut(g, q0[0], q0[1], q1[0], q1[1], 1.9, i);
  }
  for (const s of [-1, 1]) {
    const q0 = f(s * 10, -13 + fr);
    const q1 = f(s * 44, -30);
    cut(g, q0[0], q0[1], q1[0], q1[1], 1.6, -s * 3);
  }
  ink(g, INK, 0.9);
  // the snout
  const nose = blob(put((x, y) => f(x, y, 1.35), mirror([[0, -10], [7, -6], [9, 3], [18, 7], [17, 15], [9, 18], [4, 21], [0, 20]])), 5);
  solid(b, nose, { ...look, rimW: 2 });
  for (const s of [-1, 1]) {
    const q = f(s * 9.5, 12, 1.35);
    fillIn(g, oval(q[0], q[1], 4, 2.6, s * 0.4, 12), INK);
  }
  g.beginPath();
  for (let i = 0; i < 3; i++) {
    const q0 = f(-8 + i, -6 + i * 4.4, 1.35);
    const q1 = f(8 - i, -6 + i * 4.4, 1.35);
    cut(g, q0[0], q0[1], q1[0], q1[1], 1.1, -1.6);
  }
  ink(g, INK, 0.9);
  // upper fangs, over the lip
  if (stage > 0) {
    g.beginPath();
    for (const s of [-1, 1])
      for (const [x, l] of [[15, 14], [26, 8], [7, 5]] as const) {
        const q0 = f(s * x, 21);
        const q1 = f(s * (x + 0.5), 21 + l * (0.7 + 0.12 * stage));
        spike(g, q0[0], q0[1], q1[0], q1[1], 6.2, -s * 0.8);
      }
    ink(g, INK, 1);
    g.beginPath();
    for (const s of [-1, 1])
      for (const [x, l] of [[15, 13], [26, 7], [7, 4.4]] as const) {
        const q0 = f(s * x, 21);
        const q1 = f(s * (x + 0.5), 21 + l * (0.7 + 0.12 * stage));
        spike(g, q0[0], q0[1], q1[0], q1[1], 4.4, -s * 0.8);
      }
    ink(g, IVORY);
  }
  // a beard of stone
  if (stage >= 2) {
    for (let i = -2; i <= 2; i++) {
      const q0 = f(i * 7.5, 55 + jd - Math.abs(i) * 4);
      const l = (22 - Math.abs(i) * 5) * (0.6 + 0.16 * stage);
      const q1 = f(i * 9, 55 + jd + l - Math.abs(i) * 4);
      g.beginPath();
      spike(g, q0[0], q0[1], q1[0], q1[1], 11, i * 0.8);
      ink(g, INK);
      g.beginPath();
      spike(g, q0[0], q0[1], q1[0], q1[1], 8, i * 0.8);
      ink(g, i % 2 ? "#8F8A84" : BONE);
    }
  }
  if (stage === 4) crown(b, (x, y) => f(x, y, 0.5));
}
function crown(b: Burin, at: Place) {
  const { g } = b;
  const c = curve(put(at, [[-35, -42, 1], [-38, -66, 1], [-25, -53, 1], [-17, -75, 1], [-8, -56, 1], [0, -82, 1], [8, -56, 1], [17, -75, 1], [25, -53, 1], [38, -66, 1], [35, -42, 1], [0, -49]]), true, 5);
  solid(b, c, { fill: "#8F8A84", light: { color: "#FFFFFF", angle: 1.4, gap: 2.6, w: 1.6, reach: 0.6 }, shade: { color: INK, angle: 0.5, gap: 3, w: 1.6, reach: 0.4 }, edge: INK, edgeA: 1, rim: "#FFFFFF", rimW: 2 });
  for (const x of [-20, 0, 20]) {
    const q = at(x, -53 + Math.abs(x) * 0.12);
    fillIn(g, oval(q[0], q[1], 3.4, 3.4, 0, 12), INK);
    fillIn(g, oval(q[0], q[1], 2.2, 2.2, 0, 12), x ? BONE : "#D7263D");
  }
}

/** Where it will break: the same cracks every time, from the chest outwards. */
const CRACKS: readonly (readonly P[])[] = [
  [[2, -150], [12, -132], [4, -112], [16, -92], [10, -70]],
  [[2, -150], [-14, -160], [-26, -150], [-42, -162]],
  [[12, -132], [30, -128], [44, -112]],
  [[4, -112], [-12, -104], [-20, -84], [-38, -76]],
  [[16, -92], [36, -80], [58, -84], [70, -66]],
  [[-20, -84], [-24, -60], [-46, -44]],
  [[58, -84], [66, -104]],
];
function cracks(b: Burin, at: Place, f: number, glow: number) {
  if (f <= 0.01) return;
  const { g } = b;
  const w = (k: number, color: string) => {
    g.beginPath();
    CRACKS.forEach((c, i) => {
      const n = (c.length - 1) * cl(f * 1.7 - i * 0.1);
      for (let j = 0; j < n; j++) {
        const e = cl(n - j);
        const p = at(c[j]![0], c[j]![1]);
        const q = at(lerp(c[j]![0], c[j + 1]![0], e), lerp(c[j]![1], c[j + 1]![1], e));
        cut(g, p[0], p[1], q[0], q[1], k * (1 - 0.13 * j), 1.2 * (rough(i + j) - 0.5) * 4);
      }
    });
    ink(g, color);
  };
  w(2.6, INK);
  if (glow > 0.02) w(0.6 + 1.3 * glow, "#FFF7E6");
}

function draw(b: Burin, p: Pose, stage: Stage, t: number) {
  const { g } = b;
  const life = p.life!;
  const S = SIZE[stage];
  const quake = p.quake! * sin(t * 47) * 1.5;
  const base = place(MID, FLOOR, 0, S);
  if (stage === 0) return rough0(b, base, p, quake);
  const look = stone(life);
  const far = stone(life, 0);
  const at = inside(base, place(quake, 0));
  const up = p.rise!;
  /** The chest goes up and forward when it rises; the feet stay on the stone. */
  const chest = inside(at, place(0, -16 * up - 1.6 * p.breath!, 0, 1 + 0.018 * p.breath!, 1));
  const k = [0, 0.62, 0.86, 1, 1.08][stage]!;
  const wings = (b: Burin) => {
    for (const s of [-1, 1] as const) wing(b, inside(chest, place(0, 0, 0, s, 1)), p.open!, k, stage, life, t);
  };
  const seat = near(p, "life", 0.6) + near(p, "rise", 0.07) + near({ quake }, "quake", 0.5);
  const upper = seat + near(p, "breath", 0.5);
  if (p.open! < 0.01) keep(b, "folded", upper, [60, 60, 360, 330], wings);
  else wings(b);
  const legs = (b: Burin) => {
  const { g } = b;
  // tail: it comes round from behind and hangs over the edge
  const tl = [0, 0.7, 0.9, 1, 1.1][stage]!;
  const w = 6 * sin(t * 1.9) * p.open!;
  const tail = tube(([[34, -20, 13], [84, -2, 11.5], [118 * tl, 14, 9], [122 * tl + w * 0.4, 46, 7], [104 * tl + w, 70, 5], [112 * tl + w * 1.5, 92, 2]] as const).map(([x, y, r]) => [...at(x, y), r * S] as [number, number, number]), 7);
  solid(b, tail.outline, { ...far, fill: "#26262A" });
  rings(b, tail, { gap: 4, w: 2.1, reach: 0.6, color: BONE, alpha: 0.8 });
  const e = tail.at(1, 0);
  const barb = curve([[e[0], e[1] - 4, 1], [e[0] - 12, e[1] + 4, 1], [e[0] + 3, e[1] + 23, 1], [e[0] + 14, e[1] + 2, 1]], true, 3);
  solid(b, barb, { ...look, light: undefined });
  // haunches: knees wide apart, the shins under them
  for (const s of [-1, 1] as const) {
    const m = inside(at, place(0, 0, 0, s, 1));
    const thigh = blob(put(m, [[24, -40], [46, -82 - 3 * up], [80, -94 - 3 * up], [100, -76], [98, -46], [82, -22], [56, -10], [32, -14]]), 6);
    solid(b, thigh, look);
    const shin = tube(([[86, -62, 15], [76, -34, 12], [64, -12, 10]] as const).map(([x, y, r]) => [...m(x, y), r * S] as [number, number, number]), 6);
    solid(b, shin.outline, { ...look, light: undefined });
    rings(b, shin, { gap: 3.6, w: 2, reach: 0.6, color: BONE, alpha: 0.85 });
    claw(b, inside(m, place(66, -4)), [2.5, 1.75, 1.05, 0.4], 23, look);
    // the point of the knee
    if (stage >= 2) {
      const q0 = m(92, -86 - 3 * up);
      const q1 = m(108, -108 - 3 * up);
      g.beginPath();
      spike(g, q0[0], q0[1], q1[0], q1[1], 13 * S, 2 * s);
      ink(g, INK);
      g.beginPath();
      spike(g, q0[0], q0[1], q1[0], q1[1], 9 * S, 2 * s);
      ink(g, IVORY);
    }
  }
  };
  keep(b, "legs", seat + (p.open! > 0.05 ? Math.round(sin(t * 1.9) * p.open! * 6) : ""), [90, 270, 320, 250], legs);
  keep(b, "torso", upper + near(p, "life", 0.1), [110, 150, 260, 300], (b) => {
  const { g } = b;
  const torso = blob(put(chest, mirror([[0, -204], [26, -204], [56, -188], [66, -160], [55, -124], [40, -84], [34, -40], [22, -14], [0, -10]])), 6);
  solid(b, torso, look);
  clipTo(g, torso, () => {
    g.beginPath();
    for (let i = 0; i < 5; i++)
      for (const s of [-1, 1]) {
        const q0 = chest(s * 5, -124 + i * 15);
        const q1 = chest(s * (44 - i * 4), -136 + i * 16);
        cut(g, q0[0], q0[1], q1[0], q1[1], 3, s * 4);
      }
    const q2 = chest(0, -168);
    const q3 = chest(0, -30);
    cut(g, q2[0], q2[1], q3[0], q3[1], 2.2);
    ink(g, INK, 0.95);
    g.beginPath();
    for (let i = 0; i < 5; i++)
      for (const s of [-1, 1]) {
        const q0 = chest(s * 6, -121 + i * 15);
        const q1 = chest(s * (40 - i * 4), -132 + i * 16);
        cut(g, q0[0], q0[1], q1[0], q1[1], 1, s * 4);
      }
    ink(g, "#E6DFD1", 0.7);
  });
  // arms, straight down between the knees, fists on the edge
  for (const s of [-1, 1] as const) {
    const m = (x: number, y: number) => (y < -90 ? inside(chest, place(0, 0, 0, s, 1))(x, y) : inside(at, place(0, 0, 0, s, 1))(x, y - 9 * up * cl(-y / 90)));
    const upper = tube(([[50, -176, 24], [58, -142, 20], [50, -104, 15.5]] as const).map(([x, y, r]) => [...m(x, y), r * S] as [number, number, number]), 7);
    const fore = tube(([[51, -108, 15.5], [42, -74, 14.5], [30, -36, 10.5], [26, -12, 9.5]] as const).map(([x, y, r]) => [...m(x, y), r * S] as [number, number, number]), 7);
    solid(b, fore.outline, { ...look, light: undefined });
    rings(b, fore, { gap: 3.4, w: 2.2, reach: 0.62, color: life > 0.5 ? "#E6DFD1" : BONE, alpha: 0.9 });
    solid(b, upper.outline, { ...look, light: undefined });
    rings(b, upper, { gap: 3.5, w: 2.4, reach: 0.6, color: life > 0.5 ? "#E6DFD1" : BONE, alpha: 0.9 });
    claw(b, inside(at, place(26 * s, -3, 0, s, 1)), [2.35, 1.85, 1.35, 0.85], 21, look);
    if (stage >= 3) {
      // a broken chain at the wrist
      const c = fore.at(0.86, 0);
      const cuff = tube([[...fore.at(0.84, -1.15), 4.2 * S], [c[0], c[1] + 5 * S, 4.2 * S], [...fore.at(0.84, 1.15), 4.2 * S]], 6);
      solid(b, cuff.outline, { fill: "#3A3A40", light: { color: IVORY, angle: 1.5, gap: 2.4, w: 1.3, reach: 0.7 }, edge: INK, edgeA: 1 });
      for (let i = 0; i < 2 + stage - 3; i++) {
        const q = [c[0] + s * 3, c[1] + (13 + i * 10) * S] as const;
        line(g, oval(q[0], q[1], (i % 2 ? 1.6 : 4) * S, 6 * S, 0.2 * s, 14), INK, 4, 1, true);
        line(g, oval(q[0], q[1], (i % 2 ? 1.6 : 4) * S, 6 * S, 0.2 * s, 14), "#CFC9BE", 1.8, 1, true);
      }
    }
  }
  // moss of the years, only on the stone
  if (life < 0.9) {
    g.beginPath();
    for (let i = 0; i < 60 * b.fine; i++) {
      const s = rough(i * 3.3) > 0.5 ? 1 : -1;
      const q = chest(s * (34 + 24 * rough(i)), -190 + 13 * rough(i * 5) + 9 * Math.abs(s));
      spike(g, q[0], q[1], q[0] + 3 * (rough(i * 2) - 0.5), q[1] + 5 + 8 * rough(i * 7), 1.5);
    }
    ink(g, "#5E6B57", 0.85 * (1 - life));
  }
  });
  cracks(b, chest, p.crack!, p.glow!);
  const H = [0, 1.3, 1.24, 1.2, 1.2][stage]!;
  keep(b, "head", upper + near(p, "yaw tilt nod jaw eyes look frown ears", 0.025), [60, 0, 360, 400], (b) => head(b, inside(chest, place(p.yaw! * 5, -158 - 40 * up + 2 * p.nod!, p.tilt! * 0.2 + p.yaw! * 0.03, H)), p, stage));
  // chips of the shell
  if (p.chips! > 0.01 && p.chips! < 0.995) shell(b, chest, p.chips!);
}

/** What was stone falls: slabs that turn on themselves, and dust. */
function shell(b: Burin, at: Place, f: number) {
  const { g } = b;
  for (let i = 0; i < 26; i++) {
    const late = 0.35 * rough(i * 1.7);
    const a = cl((f - late) / (1 - 0.35));
    if (a <= 0 || a >= 1) continue;
    const x0 = -88 + 176 * rough(i * 2.9);
    const y0 = -210 + 170 * rough(i * 4.7);
    const x = x0 + (x0 * 0.9 + 30 * (rough(i * 6.1) - 0.5)) * a;
    const y = y0 - 60 * a * rough(i * 8.3) + 330 * a * a;
    const r = (5 + 10 * rough(i * 3.1)) * (1 - 0.3 * a);
    const turn = a * 7 * (rough(i * 9.7) - 0.5) + i;
    const q = at(x, y);
    const o = place(q[0], q[1], turn, r, r * 0.7);
    const slab = put(o, [[-1, -0.4], [-0.1, -1], [0.9, -0.5], [1, 0.4], [0.1, 0.9], [-0.8, 0.6]]) as unknown as P[];
    solid(b, slab, { fill: "#2F2F34", light: { color: IVORY, angle: turn, gap: 2.6, w: 1.4, reach: 0.6, alpha: 0.9 }, edge: "#CFC9BE", edgeA: 0.9 });
  }
  g.beginPath();
  for (let i = 0; i < 60; i++) {
    const a = cl(f * 1.2 - 0.3 * rough(i));
    if (a <= 0 || a >= 1) continue;
    const q = at((-100 + 200 * rough(i * 2.3)) * (1 + a), -200 + 190 * rough(i * 3.7) + 190 * a * a);
    const r = 1.7 * (1 - a) + 0.2;
    g.moveTo(q[0] + r, q[1]);
    g.arc(q[0], q[1], r, 0, 7);
  }
  ink(g, BONE, 0.9);
}

/** The first age: a block the mason left unfinished; only a face and two hands have come out of it. */
function rough0(b: Burin, at: Place, p: Pose, quake: number) {
  const { g } = b;
  const m = inside(at, place(quake, 0));
  const block = curve(put(m, [[-76, 0, 1], [-80, -92, 1], [-70, -150, 1], [-28, -172, 1], [22, -166, 1], [66, -178, 1], [80, -120, 1], [74, -60, 1], [82, 0, 1]]), true, 2);
  const look = stone(0);
  solid(b, block, { ...look, light: { ...look.light!, gap: 4.4, w: 2.6, reach: 0.34, angle: 1.25 } });
  // marks of the point chisel
  g.beginPath();
  for (let i = 0; i < 80 * b.fine; i++) {
    const x = -70 + 142 * rough(i * 1.9);
    const y = -160 + 154 * rough(i * 3.7);
    if (Math.hypot(x, (y + 96) * 1.1) < 58) continue;
    const q0 = m(x, y);
    const q1 = m(x + 4 + 3 * rough(i), y + 8);
    cut(g, q0[0], q0[1], q1[0], q1[1], 1.5);
  }
  ink(g, INK, 0.9);
  g.beginPath();
  for (const [x1, y1, x2, y2] of [[-80, -92, -52, -100], [-52, -100, -34, -158], [80, -120, 56, -126], [56, -126, 40, -168], [-76, -40, -58, -46], [74, -60, 58, -50]] as const) {
    const q0 = m(x1, y1);
    const q1 = m(x2, y2);
    cut(g, q0[0], q0[1], q1[0], q1[1], 1.3);
  }
  ink(g, IVORY, 0.75);
  // the hollow the face comes out of
  const hole = blob(put(m, [[0, -152], [38, -144], [58, -108], [50, -62], [22, -36], [-20, -36], [-50, -62], [-58, -108], [-38, -146]]), 6);
  fillIn(g, hole, "#141416");
  hatch(b, hole, { angle: 0.75, gap: 3, w: 1.8, reach: 0.4, from: "light", color: INK, alpha: 1 });
  line(g, hole, "#CFC9BE", 0.9, 0.7, true);
  head(b, inside(m, place(0, -98 - 3 * p.rise!, p.tilt! * 0.2, 0.72)), p, 0);
  for (const s of [-1, 1] as const) claw(b, inside(m, place(s * 44, -6 - 5 * p.rise!, 0, s * 0.95, 0.95)), [2.2, 1.6, 1.0], 18, look);
  // the mason's guide lines, still there
  g.beginPath();
  const q0 = m(0, -186);
  const q1 = m(0, -150);
  cut(g, q0[0], q0[1], q1[0], q1[1], 0.6);
  const q2 = m(-64, -26);
  const q3 = m(64, -24);
  cut(g, q2[0], q2[1], q3[0], q3[1], 0.6);
  ink(g, "#D7263D", 0.9);
  if (p.chips! > 0.01 && p.chips! < 0.995) shell(b, inside(m, place(0, 10, 0, 0.6)), p.chips!);
}

function scene(b: Burin, stage: Stage) {
  const { g } = b;
  // far behind: the city's roofs, only etched
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const y = 300 + i * 5.4;
    const edge = (x: number) => 378 - 58 * Math.max(0, 1 - Math.abs(x - 58) / 30) - 36 * Math.max(0, 1 - Math.abs(x - 118) / 26) - 78 * Math.max(0, 1 - Math.abs(x - 404) / 24) - 30 * Math.max(0, 1 - Math.abs(x - 350) / 30) - 22 * Math.max(0, 1 - Math.abs(x - 452) / 24);
    let from = -1;
    for (let x = 0; x <= 480; x += 3) {
      const on = y > edge(x);
      if (on && from < 0) from = x;
      if ((!on || x === 480) && from >= 0) (cut(g, from, y, x, y, 0.55), (from = -1));
    }
  }
  ink(g, "#54545C", 0.55);
  // the cornice
  const top = FLOOR + 6;
  const slab = curve([[14, top, 1], [466, top, 1], [462, top + 20, 1], [18, top + 20, 1]], true, 2);
  solid(b, slab, { fill: "#212125", light: { color: "#CFC9BE", angle: 1.5, gap: 4, w: 2, reach: 0.5, alpha: 0.75 }, edge: "#9A958D", edgeA: 0.7, rim: IVORY, rimW: 2.4 });
  const cove = curve([[26, top + 20, 1], [454, top + 20, 1], [440, top + 36], [424, top + 46, 1], [56, top + 46, 1], [40, top + 36]], true, 4);
  solid(b, cove, { fill: "#18181B", shade: { color: "#6B6760", angle: 0.06, gap: 3.6, w: 1.3, reach: 0.9, alpha: 0.8 }, edge: "#6B6760", edgeA: 0.8 });
  // a frieze of small pointed arches
  for (let i = 0; i < 9; i++) {
    const x = 70 + i * 40;
    const arch = curve([[x - 14, top + 88, 1], [x - 14, top + 64], [x, top + 50, 1], [x + 14, top + 64], [x + 14, top + 88, 1]], false, 5);
    line(g, arch, "#9A958D", 1, 0.8);
    line(g, curve([[x - 10, top + 88, 1], [x - 10, top + 66], [x, top + 56, 1], [x + 10, top + 66], [x + 10, top + 88, 1]], false, 5), "#54545C", 0.8, 0.8);
  }
  // cracks and ivy on the edge
  g.beginPath();
  for (let i = 0; i < 34; i++) {
    const x = 20 + 440 * rough(i * 3.9);
    cut(g, x, top + 2 + 14 * rough(i), x + 5 * (rough(i * 2) - 0.5), top + 8 + 12 * rough(i), 0.9);
  }
  ink(g, INK, 0.9);
  if (stage >= 2)
    for (const [x0, n, d] of [[432, 7 + stage, 1], [44, 4 + stage, -1]] as const) {
      let x: number = x0;
      let y = top + 4;
      for (let i = 0; i < n; i++) {
        const nx = x + d * 6 * (rough(i * 3 + x0) - 0.5);
        const ny = y + 9;
        g.beginPath();
        cut(g, x, y, nx, ny, 1.1);
        ink(g, "#8F8A84");
        const at = place(nx, ny, (i % 2 ? 0.5 : 2.6) + 0.4 * rough(i), 8.5);
        solid(b, curve(put(at, [[0, 0, 1], [0.3, -0.5], [0.55, -0.35, 1], [1, 0, 1], [0.55, 0.35, 1], [0.3, 0.5]]), true, 3), { fill: "#24282A", light: { color: "#8FA08A", angle: 1, gap: 2, w: 1, reach: 0.6 }, edge: "#8FA08A", edgeA: 0.8 });
        x = nx;
        y = ny;
      }
    }
}

export const gargoyle: Beast = {
  w: 480,
  h: 520,
  light: -2.3,
  rest: { life: 0, eyes: 0, look: 0, crack: 0.32, glow: 0, chips: 0, quake: 0, open: 0, rise: 0, yaw: 0, tilt: 0.06, nod: 3, jaw: 0, frown: 0, ears: 0, breath: 0 },
  lasts: 7,
  peak: 3.0,
  stir: (f) => ({ quake: 0.35 * sin(PI * f), crack: 0.32 + 0.2 * sin(PI * f), glow: 0.4 * sin(PI * f), eyes: f > 0.3 && f < 0.8 ? 0.35 * sin(((f - 0.3) / 0.5) * PI) : 0 }),
  act: (t) => ({
    life: ramp(t, 1.5, 1.85) * (1 - ramp(t, 6.1, 6.7)),
    eyes: track(t, [[1.05, 0], [1.2, 0.5], [1.32, 0.1], [1.6, 1], [3.9, 1], [3.96, 0], [4.05, 1], [6, 1], [6.4, 0]]),
    look: track(t, [[2.2, 0], [3, 0.8], [3.8, 0.8], [4.4, -0.8], [5, -0.8], [5.4, 0]]),
    crack: track(t, [[0.15, 0.32], [1.5, 1], [2, 0], [6.2, 0], [6.9, 0.32]]),
    glow: track(t, [[0.15, 0], [1.1, 0.7], [1.5, 1], [1.9, 0]]),
    chips: track(t, [[1.46, 0], [1.48, 0.02], [3, 1]]),
    quake: track(t, [[0.15, 0], [0.5, 0.4], [0.75, 0.1], [1.4, 1.3], [1.75, 0.2], [2, 0]]),
    open: track(t, [[1.7, 0], [1.95, -0.05], [2.5, 1.07], [2.8, 0.97], [3.1, 1], [5.2, 0.94], [5.9, 0.06], [6.2, 0]]),
    rise: track(t, [[1.6, 0], [2.4, 1.08], [2.8, 0.95], [5.2, 0.95], [6.1, 0]]),
    yaw: track(t, [[2.4, 0], [3, 0.8], [3.8, 0.8], [4.4, -0.8], [5, -0.8], [5.6, 0]]),
    tilt: track(t, [[1, 0.06], [1.7, 0], [3, -0.4], [3.8, -0.4], [4.4, 0.4], [5, 0.4], [5.8, 0], [6.6, 0.06]]),
    nod: track(t, [[1.4, 3], [2, -2], [5.4, 0], [6.6, 3]]),
    jaw: track(t, [[1.9, 0], [2.4, 1], [3, 0.85], [3.4, 0.1], [5.1, 0.12], [5.5, 0.5], [5.9, 0]]),
    frown: track(t, [[1.2, 0], [1.6, 1], [5.6, 1], [6.4, 0]]),
    ears: track(t, [[1.3, 0], [1.6, 1], [5.6, 0.8], [6.4, 0]]),
    breath: track(t, [[1.5, 0], [2, 2], [2.6, 0], [3.4, 1.4], [4.2, 0], [5, 1.4], [5.8, 0]]),
  }),
  scene,
  draw,
};
