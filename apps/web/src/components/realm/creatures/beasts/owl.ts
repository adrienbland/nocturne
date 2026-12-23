import { moonPhase } from "../../../../lib/moon";
import { moonEngraving } from "../../../Etching";
import { INK, IVORY, MAGIC, STONE } from "../../palette";
import { blob, cl, clipTo, curve, cut, fillIn, hatch, ink, inside, keep, lerp, line, mirror, near, oval, place, put, ramp, rim, rough, solid, spike, star, TAU, tube, type Burin, type C, type P, type Place } from "../ink";
import { track, type Beast, type Pose, type Stage } from "./kit";

const { sin, cos, PI, abs, hypot } = Math;
const [MOON, PALE] = MAGIC.arcana;
const DOWN = "#1B1B20";
const QUILL = "#26262C";

const SIZE = [0.56, 0.7, 0.82, 0.9, 0.96] as const;
const HEAD = [1.34, 1.18, 1.05, 1, 0.98] as const;
const TUFT = [0, 0.42, 0.72, 1, 1.22] as const;
const WING = [0.62, 0.84, 0.95, 1, 1.06] as const;
const FOOT = 432;

/** One long feather: a blade, its shaft, and barbs in bands. */
function feather(b: Burin, x: number, y: number, a: number, len: number, w: number, o: { bands: number; seed: number; bright: number; stars?: boolean }) {
  const { g } = b;
  const at = place(x, y, a, len, w);
  const poly = curve(put(at, [[0, 0], [0.14, 0.52], [0.55, 0.96], [0.88, 0.78], [1, 0.08, 1], [0.95, -0.4], [0.6, -0.66], [0.12, -0.42]]), true, 3);
  fillIn(g, poly, o.seed % 2 ? QUILL : "#222227");
  // which side of the blade the light falls on
  const f = -sin(a) * b.lx + cos(a) * b.ly;
  const n = Math.round(15 * b.fine);
  g.beginPath();
  for (let i = 1; i < n; i++) {
    const u = 0.08 + (0.88 * i) / n;
    const band = o.bands ? (u * o.bands + 0.15) % 1 : 0.9;
    if (band < 0.42) continue;
    const s = f > 0 ? 1 : -1;
    const wide = (s > 0 ? 0.9 : 0.6) * sin(PI * cl(u * 0.82 + 0.16)) ** 0.6;
    const p = at(u + 0.07, s * wide);
    const q = at(u, s * 0.06);
    spike(g, p[0], p[1], q[0], q[1], 1.5 + 0.8 * band, 0.3 * s);
  }
  ink(g, MOON, Math.min(1, 0.26 + 0.5 * o.bright));
  const p0 = at(0.02, 0.02);
  const p1 = at(0.97, 0.05);
  g.beginPath();
  spike(g, p0[0], p0[1], p1[0], p1[1], 2, 0.6);
  ink(g, PALE, Math.min(1, 0.35 + 0.4 * o.bright));
  line(g, poly, INK, 1.4, 0.9, true);
  rim(b, poly, PALE, 1.6, Math.min(1, 0.4 + 0.5 * o.bright), 0.15);
  if (o.stars) {
    g.beginPath();
    for (let i = 0; i < 2; i++) {
      const s = at(0.35 + 0.4 * rough(o.seed * 3 + i), 0.24 * (rough(o.seed + i * 5) - 0.2));
      star(g, s[0], s[1], 2.6 + 2.4 * rough(o.seed + i));
    }
    ink(g, "#FFFFFF", 0.9);
  }
}

/** One wing, from folded (0) to raised (1). Drawn for the right side; `at` mirrors it. */
function wing(b: Burin, at: Place, side: 1 | -1, open: number, k: number, stage: Stage, t: number) {
  const angle = (deg: number) => {
    const p = at(0, 0);
    const q = at(cos((deg * PI) / 180), sin((deg * PI) / 180));
    return Math.atan2(q[1] - p[1], q[0] - p[0]);
  };
  const unit = hypot(at(1, 0)[0] - at(0, 0)[0], at(1, 0)[1] - at(0, 0)[1]);
  const arm = ramp(open, 0, 0.75);
  const S: P = [44, -196];
  const E: P = [lerp(76, 80, arm), lerp(-128, -218, arm)];
  const W: P = [lerp(72, 104, arm), lerp(-178, -264, arm)];
  const put1 = (x: number, y: number, deg: number, len: number, w: number, o: Parameters<typeof feather>[6]) => {
    const p = at(x, y);
    feather(b, p[0], p[1], angle(deg), len * unit * k, w * unit * side, o);
  };
  const flutter = (i: number) => sin(t * 9 + i * 0.7) * 1.6 * arm;
  // the hand: ten primaries, the outer ones under the inner ones
  const N = 10;
  for (let i = 0; i < N; i++) {
    const f = i / (N - 1); // 0 outermost
    const s = ramp(open, 0.08 + 0.02 * i, 0.82 + 0.018 * i);
    const x = lerp(lerp(79, 77, f), W[0] + lerp(6, -3, f), s);
    const y = lerp(lerp(-112, -150, f), W[1] + lerp(-4, 9, f), s);
    put1(x, y, lerp(lerp(101, 97, f), lerp(-82, 34, f ** 0.9) + flutter(i), s), lerp(lerp(140, 118, f), lerp(108, 100, f) + 14 * sin(f * PI), s), lerp(12, 15, s), { bands: 5, seed: i + 1, bright: lerp(0.35, 1.15 - 0.35 * f, s), stars: stage === 4 && i % 2 === 0 });
  }
  // the arm: nine secondaries
  for (let i = 0; i < 9; i++) {
    const f = i / 8;
    const s = ramp(open, 0.05, 0.8);
    const x = lerp(lerp(80, 66, f), lerp(W[0] - 2, E[0] - 22, f), s);
    const y = lerp(lerp(-150, -164, f), lerp(W[1] + 12, E[1] + 26, f), s);
    put1(x, y, lerp(lerp(97, 88, f), lerp(40, 84, f) + flutter(i + 10), s), lerp(lerp(104, 82, f), lerp(94, 76, f), s), 14, { bands: 4, seed: i + 20, bright: lerp(0.45, 0.85, s) });
  }
  // coverts, three rows of small ones, along the front edge
  for (let row = 0; row < 3; row++) {
    const n = 8 + row;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const s = ramp(open, 0, 0.75);
      const bx = f < 0.5 ? lerp(W[0], E[0], f * 2) : lerp(E[0], S[0], f * 2 - 1);
      const by = f < 0.5 ? lerp(W[1], E[1], f * 2) : lerp(E[1], S[1], f * 2 - 1);
      const x = lerp(lerp(82, 52, f) - row * 1.5, bx + (2 - row) * 5, s);
      const y = lerp(-140 - row * 22 - 10 * sin(f * PI), by + (2 - row) * 10 - 1, s);
      put1(x, y, lerp(lerp(98, 82, f), lerp(12, 84, f), s), lerp(44, 46, s) - row * 9, 10.5, { bands: row === 1 ? 2 : 0, seed: i + row * 9 + 40, bright: 0.6 + row * 0.24 });
    }
  }
  // the lit edge of the arm
  const edge = curve([S, [lerp(70, 70, arm), lerp(-192, -226, arm)], [lerp(80, 98, arm), lerp(-184, -262, arm)], [W[0] + lerp(6, 6, arm), W[1] + lerp(14, -10, arm)]].map(([x, y]) => at(x!, y!) as C), false, 6);
  g1(b, edge, 3.2 * unit);
}
function g1(b: Burin, pts: P[], w: number) {
  b.g.beginPath();
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[i + 1]!;
    cut(b.g, p[0], p[1], q[0] + (q[0] - p[0]) * 0.5, q[1] + (q[1] - p[1]) * 0.5, w * (0.4 + 0.5 * rough(i)));
  }
  ink(b.g, PALE, 0.7);
}

function head(b: Burin, at: Place, p: Pose, stage: Stage, t: number) {
  const { g } = b;
  const R = 62;
  const yaw = p.yaw!;
  const fluff = stage === 0 ? 1 : 0;
  /** A place on the front of the head: `a0` around, turned with it. */
  const face = (a0: number, y: number): [Place, number] => {
    const a = a0 + yaw;
    return [inside(at, place(R * 0.94 * sin(a), y, 0, Math.max(0.02, cos(a)), 1)), cos(a)];
  };
  // brow tufts behind the skull
  const tuft = (s: 1 | -1) => {
    const [c, seen] = face(s * 0.72, -36);
    const h = TUFT[stage] * (1 + 0.16 * p.alert!);
    if (!h) return;
    const back = seen < 0;
    for (let i = 0; i < 5; i++) {
      const lean = s * (10 + i * 5) * h;
      const poly = blob(put(c, [[-s * (13 - i * 5.5), 6], [-s * (9 - i * 5) + lean * 0.35, -26 * h], [lean * (0.9 + 0.12 * i), (-58 + i * 8.5) * h, 1], [s * (2 + i * 5.5) + lean * 0.3, -20 * h], [s * (5 + i * 5), 8]]), 4);
      solid(b, poly, { fill: i % 2 ? QUILL : DOWN, light: { color: MOON, angle: 1.35 * s + PI / 2 + 0.2, gap: 2.6, w: 1.2, reach: back ? 0.2 : 0.55, alpha: 0.65 }, rim: PALE, rimW: 1.7, edge: INK, edgeA: 0.9 });
    }
  };
  tuft(1);
  tuft(-1);
  // the skull, its outline a little torn
  const base = mirror([[0, -56], [28, -54], [52, -40], [65, -10], [62, 20], [48, 44], [22, 57], [0, 60]]);
  const smooth = blob(base, 6);
  const skull = smooth.map(([x, y], i) => {
    const l = hypot(x, y) || 1;
    const f = (i % 2 ? 1.5 : -0.5) * (1 + 3 * fluff) * (0.6 + rough(i));
    return at(x + (x / l) * f, y + (y / l) * f);
  });
  fillIn(g, skull, DOWN);
  // crown feathers: little arrows going back from the brow, they turn with the head
  g.beginPath();
  for (let i = 0; i < 520 * b.fine; i++) {
    const a = rough(i * 1.7) * TAU;
    const y = -52 + 100 * rough(i * 2.9);
    const wide = Math.sqrt(Math.max(0, 1 - (y / 60) ** 2));
    const z = cos(a + yaw);
    if (z < 0.05) continue;
    const front = cos(a) > 0.62 && y > -26;
    if (front) continue;
    const x = R * wide * sin(a + yaw);
    const f = (x / R) * b.lx + (y / 60) * b.ly + 0.3;
    if (f < 0.04 + 0.3 * rough(i * 6.1)) continue;
    const q0 = at(x, y);
    const q1 = at(x * 1.03 + 3 * (x / R), y - 6 - 5 * rough(i));
    spike(g, q0[0], q0[1], q1[0], q1[1], 0.8 + 1.7 * f);
  }
  ink(g, MOON, 0.8);
  // the shaded side, cut finer; the chin
  g.beginPath();
  for (let i = 0; i < 260 * b.fine; i++) {
    const y = -54 + 112 * rough(i * 2.3);
    const wide = Math.sqrt(Math.max(0, 1 - (y / 61) ** 2));
    const x = R * wide * (-1 + 2 * rough(i * 5.9));
    const q0 = at(x, y);
    const down = y > 20 ? 1 : -1;
    const q1 = at(x * (1 + 0.05 * down), y + down * (5 + 4 * rough(i)));
    spike(g, q0[0], q0[1], q1[0], q1[1], 1.1);
  }
  ink(g, "#8C95B4", 0.5);
  // the two discs, cut in rays from the eye
  for (const s of [-1, 1] as const) {
    const [c, seen] = face(s * 0.4, 2);
    if (seen < 0.06) continue;
    clipTo(g, skull, () => {
      const disc = blob(put(c, [[0, -34], [s * 20, -31], [s * 35, -12], [s * 34, 14], [s * 18, 35], [-s * 6, 36], [-s * 20, 18], [-s * 21, -6], [-s * 14, -25]]), 5);
      fillIn(g, disc, "#1F1F25");
      g.beginPath();
      const n = Math.round(76 * b.fine);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const from = c(cos(a) * 15.5, sin(a) * 15.5);
        const edge = disc[Math.round(((((s > 0 ? a : PI - a) + PI / 2 + TAU) % TAU) / TAU) * disc.length) % disc.length]!;
        const far = 0.62 + 0.34 * rough(i * 3.3);
        const f = 0.5 + 0.4 * (cos(a) * b.lx + sin(a) * b.ly);
        spike(g, from[0], from[1], lerp(from[0], edge[0], far), lerp(from[1], edge[1], far), 0.9 + 1.6 * f);
      }
      ink(g, MOON, 0.55 + 0.4 * p.glow!);
      // the ruff: a dark edge, pearled
      line(g, disc, INK, 4.5, 0.95, true);
      g.beginPath();
      for (let i = 0; i < disc.length; i += 1) {
        const q = disc[i]!;
        const m = c(0, 0);
        const dx = q[0] - m[0];
        const dy = q[1] - m[1];
        const l = hypot(dx, dy) || 1;
        spike(g, q[0], q[1], q[0] + (dx / l) * 4.5, q[1] + (dy / l) * 4.5, 1.8);
      }
      ink(g, PALE, 0.62);
    });
  }
  // the white V of the brows, down to the beak
  for (const s of [-1, 1] as const) {
    g.beginPath();
    for (let i = 0; i < 30; i++) {
      const f = i / 29;
      const [c, seen] = face(s * (0.04 + 0.66 * f), 9 - 41 * f ** 0.8 - 5 * p.alert! * f);
      if (seen < 0.1) continue;
      const l = (7 + 9 * sin(f * PI)) * (0.75 + 0.5 * rough(i * 3));
      const a = -PI / 2 + s * (0.1 + 0.85 * f + 0.25 * (rough(i) - 0.5));
      const q0 = c(-s * 2, 4 * (1 - f));
      const q1 = c(-s * 2 + cos(a) * l, 4 * (1 - f) + sin(a) * l);
      spike(g, q0[0], q0[1], q1[0], q1[1], 2.9 - 0.9 * f, s * 0.6);
    }
    ink(g, PALE, 0.95);
  }
  // eyes
  for (const s of [-1, 1] as const) {
    const [c, seen] = face(s * 0.4, 2);
    if (seen < 0.12) continue;
    const r = 15.5;
    const eye = Array.from({ length: 28 }, (_, i) => c(r * cos((i / 28) * TAU), r * sin((i / 28) * TAU)));
    fillIn(g, eye, INK);
    // the lids of the grown ones never open quite round
    const lid = cl(Math.max(p.lid!, stage ? 0.1 + 0.05 * p.alert! : 0) + (s > 0 ? p.wink! : 0));
    if (lid < 0.97)
      clipTo(g, eye, () => {
        const iris = Array.from({ length: 28 }, (_, i) => c(13.4 * cos((i / 28) * TAU), 13.4 * sin((i / 28) * TAU)));
        fillIn(g, iris, p.glow! > 0.5 ? "#D9E3FF" : "#8E9CC8");
        g.beginPath();
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * TAU;
          const q0 = c(cos(a) * 13.4, sin(a) * 13.4);
          const q1 = c(cos(a) * (8 + 2 * rough(i)), sin(a) * (8 + 2 * rough(i)));
          spike(g, q0[0], q0[1], q1[0], q1[1], 1.7);
        }
        ink(g, "#4A568A", 0.8);
        const pu = 5.6 + 3.2 * p.pupil!;
        const look = p.look! * 2.2;
        fillIn(g, Array.from({ length: 20 }, (_, i) => c(look + pu * cos((i / 20) * TAU), pu * sin((i / 20) * TAU))), "#08080A");
        fillIn(g, Array.from({ length: 12 }, (_, i) => c(4.5 + look + 2.7 * cos((i / 12) * TAU), -5 + 2.7 * sin((i / 12) * TAU))), "#FFFFFF");
      });
    if (lid > 0.02) {
      clipTo(g, eye, () => {
        const y = -r + 2 * r * lid;
        const lower = curve([[-r - 1, y - 7 + 5 * lid], [-r / 2, y + 1 * lid], [0, y + 2.4 * lid], [r / 2, y + 1 * lid], [r + 1, y - 7 + 5 * lid]].map(([x, yy]) => c(x!, yy!) as C), false, 4);
        const cover = [...lower, c(r + 2, -r - 2), c(-r - 2, -r - 2)];
        fillIn(g, cover, "#2A2A31");
        g.beginPath();
        for (let i = 0; i < 9; i++) {
          const x = -12 + 3 * i;
          const q0 = c(x, -r - 1);
          const q1 = c(x * 1.05, y - 1.5);
          spike(g, q0[0], q0[1], q1[0], q1[1], 1.1);
        }
        ink(g, MOON, 0.4);
        line(g, lower, PALE, 1.9, 0.95);
      });
      if (lid > 0.9) {
        g.beginPath();
        for (let i = 0; i < 6; i++) {
          const x = -11 + i * 4.4;
          const q0 = c(x, 13 - (x / 11) ** 2 * 5);
          const q1 = c(x * 1.24, 18.5 - (x / 11) ** 2 * 4);
          spike(g, q0[0], q0[1], q1[0], q1[1], 1.5);
        }
        ink(g, PALE, 0.9);
      }
    }
    line(g, eye, INK, 1.6, 1, true);
  }
  // beak
  {
    const [c, seen] = face(0, 12);
    if (seen > 0.1) {
      const o = p.call! * 7;
      if (o > 0.4) solid(b, blob(put(c, [[-5, 8], [0, 7], [5, 8], [3, 17 + o], [0, 20 + o], [-3, 17 + o]]), 4), { fill: INK, edge: PALE, edgeA: 0.7 });
      const beak = blob(put(c, [[0, -9], [6.5, -1], [7, 9], [3, 17], [0, 25, 1], [-3, 17], [-7, 9], [-6.5, -1]]), 5);
      solid(b, beak, { fill: "#3B3B44", light: { color: PALE, angle: PI / 2 + 0.1, gap: 2, w: 1.2, reach: 0.7, alpha: 0.85 }, rim: PALE, rimW: 2, edge: INK, edgeA: 1 });
      // bristles at its root
      g.beginPath();
      for (let i = -3; i <= 3; i++) {
        if (!i) continue;
        const q0 = c(i * 2, 0);
        const q1 = c(i * 5.4, 13 + 2 * abs(i));
        spike(g, q0[0], q0[1], q1[0], q1[1], 1.7, -i * 0.5);
      }
      ink(g, PALE, 0.8);
    }
  }
  rim(b, skull, PALE, 2.6, 0.95, 0.12);
  // the elder wears the crescent it was given
  if (stage === 4) {
    const [c, seen] = face(0, -43);
    if (seen > 0.15) {
      const moon = [...Array.from({ length: 15 }, (_, i) => c(15 * cos(0.35 + (i / 14) * (PI - 0.7)), 1 + 15 * sin(0.35 + (i / 14) * (PI - 0.7)))), ...Array.from({ length: 15 }, (_, i) => c(14 * cos(PI - 0.35 - (i / 14) * (PI - 0.7)), -4 + 12 * sin(PI - 0.35 - (i / 14) * (PI - 0.7))))];
      fillIn(g, moon, "#FFFFFF");
      line(g, moon, INK, 1.2, 1, true);
      const d = c(0, -4);
      g.beginPath();
      star(g, d[0], d[1], 6.5 + 0.7 * sin(t * 2));
      ink(g, "#FFFFFF");
    }
  }
}

function foot(b: Burin, at: Place) {
  for (const [dx, lean] of [[-9, -5], [0, 0], [9, 5]] as const) {
    const toe = tube([[dx * 0.6, -12, 5], [dx, -3, 5.6], [dx + lean * 0.5, 7, 4.8], [dx + lean * 0.7, 13, 3.4]].map(([x, y, r]) => [...at(x!, y!), r! * hypot(at(1, 0)[0] - at(0, 0)[0], at(1, 0)[1] - at(0, 0)[1])] as [number, number, number]), 4);
    solid(b, toe.outline, { fill: "#34343C", light: { color: PALE, angle: 0.15, gap: 2.6, w: 1.4, reach: 0.6, alpha: 0.8 }, rim: PALE, rimW: 1.4, edge: INK, edgeA: 1 });
    const p = at(dx + lean * 0.7, 12);
    const q = at(dx + lean * 0.7 - 1.5, 25);
    b.g.beginPath();
    spike(b.g, p[0], p[1], q[0], q[1], 5.6, 1);
    ink(b.g, INK);
    b.g.beginPath();
    spike(b.g, p[0], p[1], q[0], q[1], 3.4, 1);
    ink(b.g, PALE);
  }
}

function draw(b: Burin, p: Pose, stage: Stage, t: number) {
  const S = SIZE[stage];
  const at = place(240, FOOT - 6 * p.lift!, 0, S * (1 + 0.02 * p.puff!), S);
  // the tail, under the branch
  keep(b, "tail", near(p, "spread lift", 0.1), [120, 380, 240, 130], (b) => {
    for (let i = -2; i <= 2; i++) {
      const q = at(i * 9, -34);
      feather(b, q[0], q[1], PI / 2 - i * (0.07 + 0.12 * p.spread!), 98 * S * WING[stage], 13 * S, { bands: 5, seed: i + 70, bright: 0.25 });
    }
  });
  const shake = p.shake! * sin(t * 40) * 1.4;
  const folded = p.spread! < 0.01 && !p.shrug;
  const wings = (b: Burin) => {
    for (const s of [-1, 1] as const) {
      const beat = p.beat! * sin(t * 11) * 0.09;
      wing(b, inside(at, place(shake, 0, s * beat, s, 1)), s, cl(p.spread! + p.shrug! * 0.12), WING[stage], stage, t);
    }
  };
  if (folded) keep(b, "folded", near({ ...p, shake }, "shake puff lift", 0.3), [100, 140, 280, 330], wings);
  else wings(b);
  keep(b, "branch", "", [0, 380, 480, 100], branch);
  keep(b, "body", near({ ...p, shake }, "shake puff lift", 0.25), [130, 110, 220, 370], (b) => body(b, p, stage, at, S, shake));
  const H = HEAD[stage];
  const tall = [-222, -232, -240, -244, -246][stage]!;
  keep(b, "head", near({ ...p, shake }, "yaw tilt nod alert lid wink look pupil glow call shake", 0.02) + Math.round(p.lift! * 5), [100, 0, 280, 330], (b) => head(b, inside(at, place(shake * 1.4 + p.tilt! * 14, tall - 5 * p.alert! + 3 * p.nod!, p.tilt! * 0.34, H, H)), p, stage, 0));
}

/** The body: an egg of down on two feathered legs. */
function body(b: Burin, p: Pose, stage: Stage, at: Place, S: number, shake: number) {
  const { g } = b;
  const k = stage === 0 ? 1.12 : 1;
  const half = [[0, -238], [34, -230], [54, -206], [63, -160], [67, -112], [60, -62], [43, -24], [20, -6], [0, -2]] as const;
  const egg0 = blob(mirror(half.map(([x, y]) => [x * k * (1 + 0.05 * p.puff!) + 0, y] as C)), 6);
  const egg = egg0.map(([x, y], i) => {
    const f = (i % 2 ? 1.8 : -0.6) * (stage === 0 ? 3.2 : 1);
    const l = hypot(x, y + 110) || 1;
    return at(x + shake + (x / l) * f * rough(i + 3) * 1.6, y + ((y + 110) / l) * f);
  });
  fillIn(g, egg, DOWN);
  clipTo(g, egg, () => {
    // breast feathers in rows, from the bottom up: a scallop and its dark flame
    const rows = stage === 0 ? 9 : 16;
    for (let r = 0; r < rows; r++) {
      const f = r / (rows - 1);
      const y = -8 - 206 * f;
      const wide = 70 * Math.sqrt(Math.max(0.05, 1 - ((y + 112) / 128) ** 2));
      const n = Math.max(3, Math.round(wide / (stage === 0 ? 9.5 : 7.2)));
      g.beginPath();
      const list: [number, number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const x = -wide + ((i + (r % 2) * 0.5) / n) * 2 * wide;
        const lit = cl(0.5 + 0.62 * ((x / 70) * b.lx + ((y + 112) / 128) * b.ly * 0.7));
        const n1 = r * 17 + i;
        list.push([x + (rough(n1) - 0.5) * 6, y + (rough(n1 + 0.5) - 0.5) * 7, lit * (0.7 + 0.5 * rough(n1 * 1.3))]);
      }
      for (const [x, yy, lit] of list) {
        const w = wide / n;
        const l = 18 - 5 * f;
        for (let j = -3; j <= 3; j++) {
          if (b.fine < 1 && j % 2) continue;
          const q0 = at(x + j * w * 0.3 + shake, yy - l * 0.55);
          const q1 = at(x + j * w * 0.22 + shake, yy + l * (0.62 - 0.05 * j * j));
          spike(g, q1[0], q1[1], q0[0], q0[1], (0.5 + 2.1 * lit) * (b.fine < 1 ? 1.5 : 1) * S * (0.8 + 0.4 * rough(j + x)));
        }
      }
      ink(g, f > 0.86 ? PALE : MOON, f > 0.86 ? 0.9 : 0.66);
      if (stage > 0) {
        g.beginPath();
        for (const [x, yy] of list) {
          const q0 = at(x + shake, yy - 7);
          const q1 = at(x + shake, yy + 9);
          cut(g, q0[0], q0[1], q1[0], q1[1], 2.5 * S * (1.05 - 0.75 * f) * (0.6 + 0.8 * rough(x)));
          if (stage > 1 && r % 2 === 0) {
            const a = at(x - 5 + shake, yy + 1);
            const c = at(x + 5 + shake, yy + 1);
            cut(g, a[0], a[1], c[0], c[1], 1.1 * S, -1);
          }
        }
        ink(g, "#0B0B0D", 0.95);
      }
    }
    hatch(b, egg, { angle: 0.35, gap: 4.2, w: 2.4, reach: 0.32, from: "shade", color: INK, alpha: 0.8, bend: 0.1 });
  });
  rim(b, egg, PALE, 2, 0.8, 0.25);
  // breeches, feet
  for (const s of [-1, 1] as const) {
    const leg = blob(put(inside(at, place(s * 24 + shake * 0.3, -2)), [[-15, -34], [0, -40], [15, -34], [15, -16], [8, -2], [0, 3], [-8, -2], [-15, -16]]), 5);
    solid(b, leg, { fill: DOWN, light: { color: MOON, angle: PI / 2 + 0.12, gap: 2.7, w: 1.7, reach: 0.6, alpha: 0.7 }, edge: INK, edgeA: 0.8 });
    foot(b, inside(place(240, FOOT, 0, S), place(s * 24, 0)));
  }
  // the ruff of the great ones
  if (stage >= 3) {
    g.beginPath();
    for (let i = 0; i < 34; i++) {
      const f = i / 33;
      const a = PI * (0.12 + 0.76 * f);
      const q0 = at(52 * cos(a) + shake, -214 + 24 * sin(a));
      const l = (16 + 10 * sin(f * PI)) * (0.8 + 0.4 * rough(i));
      const q1 = at((52 + l * 0.5) * cos(a) + shake, -214 + (24 + l * 1.3) * sin(a));
      spike(g, q0[0], q0[1], q1[0], q1[1], 4 * S, 0.8);
    }
    ink(g, PALE, 0.86);
  }
}

/** The branch it holds; the tail hangs behind it. */
function branch(b: Burin) {
  const { g } = b;
  const t = tube([[-10, FOOT + 32, 17], [60, FOOT + 16, 12], [150, FOOT + 11, 13], [240, FOOT + 11, 13.5], [330, FOOT + 8, 12], [400, FOOT, 10], [470, FOOT - 18, 5], [505, FOOT - 34, 1]], 8, false);
  fillIn(g, t.outline, "#202024");
  g.beginPath();
  for (let i = 0; i < 74 * b.fine; i++) {
    const u = rough(i * 1.3);
    const v = -0.85 + 1.7 * rough(i * 2.1);
    const l = 0.03 + 0.05 * rough(i * 3.7);
    const p = t.at(u, v);
    const q = t.at(u + l, v + 0.12 * (rough(i) - 0.5));
    if (v < 0.25) cut(g, p[0], p[1], q[0], q[1], 1.3 - 0.6 * v);
  }
  ink(g, "#8F8A84", 0.75);
  g.beginPath();
  for (let i = 0; i < 40 * b.fine; i++) {
    const u = rough(i * 4.3);
    const v = 0.1 + 0.8 * rough(i * 5.1);
    const p = t.at(u, v);
    const q = t.at(u + 0.05, v);
    cut(g, p[0], p[1], q[0], q[1], 1.8);
  }
  ink(g, INK, 0.9);
  rim(b, t.outline, IVORY, 1.7, 0.75, 0.3);
}

function twig(b: Burin, x: number, y: number, a: number, l: number) {
  const { g } = b;
  const e: P = [x + cos(a) * l, y + sin(a) * l];
  g.beginPath();
  spike(g, x, y, e[0], e[1], 5, l * 0.06);
  ink(g, STONE);
  g.beginPath();
  spike(g, x, y, e[0], e[1], 1.8, l * 0.06);
  ink(g, "#8F8A84", 0.8);
  for (let i = 0; i < 3; i++) {
    const f = 0.42 + i * 0.27;
    const q: P = [x + cos(a) * l * f, y + sin(a) * l * f];
    const d = a + (i % 2 ? 0.8 : -0.8);
    const at = place(q[0], q[1], d, 13 - i * 2);
    const leaf = curve(put(at, [[0, 0, 1], [0.4, 0.3], [0.8, 0.18], [1.1, 0, 1], [0.75, -0.24], [0.35, -0.28]]), true, 3);
    solid(b, leaf, { fill: "#24242A", light: { color: "#8F8A84", angle: d + 1, gap: 2.2, w: 1, reach: 0.5 }, edge: "#8F8A84", edgeA: 0.8 });
  }
}

function scene(b: Burin, stage: Stage) {
  const { g } = b;
  // tonight's moon, behind the head
  const r = 124;
  const x = 332;
  const y = 142;
  fillIn(g, oval(x, y, r, r, 0, 60), "#101013");
  g.save();
  g.translate(x - r, y - r);
  g.scale(r / 100, r / 100);
  g.globalAlpha = 0.9;
  g.fillStyle = "#CDD4EA";
  g.fill(new Path2D(moonEngraving(moonPhase(), 58)));
  g.restore();
  line(g, oval(x, y, r + 5, r + 5, 0, 90), "#54545C", 0.8, 0.8, true);
  // stars, in the empty part of the sky
  g.beginPath();
  for (let i = 0; i < 15 + stage * 4; i++) {
    const sx = 18 + 440 * rough(i * 3.1);
    const sy = 14 + 330 * rough(i * 5.7);
    if (hypot(sx - x, sy - y) < r + 22) continue;
    star(g, sx, sy, 1.6 + 3.6 * rough(i * 9.1) ** 3);
  }
  ink(g, "#DCE4FF", 0.8);
  twig(b, 86, FOOT + 6, -1.95, 56);
  twig(b, 408, FOOT + 2, -0.95, 44);
  twig(b, 128, FOOT + 22, 1.9, 34);
  // lichen hanging from the branch
  g.beginPath();
  for (let i = 0; i < 26; i++) {
    const lx = 30 + 420 * rough(i * 7.7);
    const l = 6 + 16 * rough(i * 3.3);
    spike(g, lx, FOOT + 24 - lx * 0.012, lx + 2 * (rough(i) - 0.5), FOOT + 24 + l, 1.4, 1);
  }
  ink(g, "#6B6760", 0.7);
}

export const owl: Beast = {
  w: 480,
  h: 520,
  light: -0.75,
  rest: { lid: 1, wink: 0, yaw: 0.08, tilt: 0.12, nod: 1.5, look: 0, pupil: 0.2, glow: 0, spread: 0, shrug: 0, beat: 0, puff: 0.6, lift: 0, alert: 0, call: 0, shake: 0 },
  lasts: 6.4,
  peak: 4.15,
  stir: (f) => ({ lid: 1 - 0.55 * sin(PI * f) ** 0.5, wink: 0.55 * sin(PI * f) ** 0.5, tilt: 0.12 - 0.16 * sin(PI * f), glow: sin(PI * f), shrug: f > 0.6 ? sin((f - 0.6) * 2.5 * PI) * 0.6 : 0 }),
  act: (t) => ({
    lid: track(t, [[0.1, 1], [0.35, 0.72], [0.55, 0.86], [1, 0], [2.86, 0], [2.93, 1], [3.02, 0], [5.4, 0], [6.3, 1]]),
    wink: 0,
    yaw: track(t, [[0.5, 0.08], [1.25, 0.75], [1.7, 0.75], [2.4, -0.62], [2.7, -0.62], [3.1, 0], [5.6, 0], [6.4, 0.08]]),
    tilt: track(t, [[0.3, 0.12], [1.2, -0.05], [1.7, 0.2], [2.4, -0.25], [3.1, 0], [5.6, 0], [6.4, 0.12]]),
    nod: track(t, [[0.2, 1.5], [0.9, 0], [2.9, 0], [3.3, 2], [3.6, -0.5], [5.4, 0], [6.4, 1.5]]),
    look: track(t, [[1, 0], [1.3, 0.7], [1.9, 0.6], [2.3, -0.7], [2.9, 0]]),
    pupil: track(t, [[0.8, 0.2], [1.1, 1], [3, 0.3], [3.4, 1], [5.4, 0.4]]),
    glow: track(t, [[0.6, 0], [1.1, 1], [5.2, 1], [6.2, 0]]),
    spread: track(t, [[3, 0], [3.25, -0.05], [3.75, 1.04], [4, 0.97], [4.9, 1], [5.5, 0.1], [5.75, 0]]),
    shrug: 0,
    beat: track(t, [[3.7, 0], [4, 1], [4.8, 1], [5.1, 0]]),
    puff: track(t, [[0, 0.6], [3.2, 0.2], [3.7, 1.6], [5, 1], [6.2, 0.6]]),
    lift: track(t, [[2.9, 0], [3.25, -0.6], [3.7, 1.4], [4.9, 0.8], [5.6, 0]]),
    alert: track(t, [[0.7, 0], [1.2, 1], [5.2, 1], [6.2, 0]]),
    call: track(t, [[3.85, 0], [4, 1], [4.3, 0.8], [4.45, 0], [4.55, 1], [4.8, 0]]),
    shake: track(t, [[5.7, 0], [5.8, 1], [6, 1], [6.2, 0]]),
  }),
  scene,
  draw,
};


