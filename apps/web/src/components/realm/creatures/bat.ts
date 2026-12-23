import { blob, burin, cl, curve, cut, fillIn, hatch, ink, inside, lerp, line, oval, place, put, rim, rough, spike, type C, type P, type Place } from "./ink";

/**
 * The bat, as a handful of numbers. Everything it does is these numbers changing; `Familiar.tsx`
 * moves them with springs, so that nothing ever jumps.
 */
export interface BatPose {
  /** PI hangs by the feet, 0 stands on air. */
  roll: number;
  /** 1 wrapped in its wings. */
  wrap: number;
  /** 0 wings along the body, 1 spread. */
  open: number;
  /** -1 wings down, 1 up. */
  flap: number;
  /** Where the head looks, -1 to 1. */
  lookX: number;
  lookY: number;
  tilt: number;
  /** 0 shut, 1 open, 1.3 wide. */
  eye: number;
  /** 0 to 1: eyes of joy; -1: of sorrow. */
  joy: number;
  mouth: number;
  /** -1 back, 1 up. */
  ears: number;
  /** Bristled. */
  puff: number;
  /** Swing round the feet, radians. */
  swing: number;
  /** Head tucked in, 0 to 1. */
  tuck: number;
  /** One wing held out, pointing: how much, and where (radians, on the screen). */
  point: number;
  aim: number;
  /** Up or down from its place, units. */
  dy: number;
  dx: number;
  breath: number;
}
export const AWAKE: BatPose = { roll: Math.PI, wrap: 0, open: 0, flap: 0, lookX: 0, lookY: 0, tilt: 0, eye: 1, joy: 0, mouth: 0, ears: 0.2, puff: 0, swing: 0, tuck: 0, point: 0, aim: 0, dy: 0, dx: 0, breath: 0 };
export const ASLEEP: BatPose = { ...AWAKE, wrap: 1, eye: 0, ears: -0.5, tuck: 1 };

export interface BatLook {
  hold?: "glass" | "book" | null;
  /** How far the hourglass has run, 0 to 1. */
  sand?: number;
  /** A nightcap, when it was sent to bed. */
  cap?: boolean;
  /** The colour of what it carries home. */
  speck?: string | null;
  t?: number;
  /** Midnight: its eyes are red. */
  red?: boolean;
}

const FUR = "#3B3B44";
const FUR_DARK = "#232329";
const SKIN = "#5C1320";
const SKIN_LIT = "#B01E32";
const BONE = "#CFC9BE";
const IVORY = "#F2EDE3";
const INK = "#0B0B0D";
const { sin, cos, PI } = Math;

type Eight = readonly [P, P, P, P, P, P, P, P];
/** Shoulder, wrist, finger, fold, finger, fold, finger, root: the same eight points, three ways. */
const SPREAD: Eight = [[11, -11], [37, -31], [76, -17], [59, -3], [60, 19], [43, 10], [34, 27], [9, 14]];
const FOLDED: Eight = [[11, -11], [23, -17], [23, 30], [20, 23], [17, 27], [14, 20], [11, 23], [8, 14]];
const WRAPPED: Eight = [[13, -15], [22, -13], [9, 33], [2, 27], [-5, 25], [-8, 10], [-9, -4], [-3, -15]];

export function drawBat(g: CanvasRenderingContext2D, x: number, y: number, k: number, p: BatPose, look: BatLook = {}) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  const b = burin(g, -2.2, k);
  const t = look.t ?? 0;
  // when it hangs, the place given is where its feet hold; when it flies, its heart
  const hang = (1 - cos(p.roll)) / 2;
  const heart = 25;
  const a = p.swing;
  const cx = x + (-sin(a) * heart * hang + p.dx) * k;
  const cy = y + (cos(a) * heart * hang + p.dy) * k;
  const puff = 1 + 0.16 * p.puff;
  const at = place(cx, cy, p.roll + a, k);
  const body = inside(at, place(0, 0, 0, puff * (1 + 0.03 * p.breath), puff * (1 + 0.012 * p.breath)));
  const U = k; // one unit in pixels, for the widths of lines

  const wing = (s: 1 | -1, front: boolean) => {
    const o = cl(p.open, -0.1, 1.15);
    const w = cl(p.wrap);
    const pointing = s === (cos(p.aim) >= 0 === cos(p.roll) >= 0 ? 1 : -1) ? p.point : 0;
    const pts = SPREAD.map((q, i) => {
      const f = FOLDED[i]!;
      const r = WRAPPED[i]!;
      // the beat: the arm first, the fingers after it
      const lag = i === 0 || i === 7 ? 0 : i === 1 ? 1 : i === 2 ? 1.5 : 1.15;
      const beat = -p.flap * 0.55 * lag;
      const dx = q[0] - 11;
      const dy = q[1] + 11;
      const sx = 11 + dx * cos(beat) - dy * sin(beat);
      const sy = -11 + dx * sin(beat) + dy * cos(beat);
      let px = lerp(f[0], sx, o);
      let py = lerp(f[1], sy, o);
      px = lerp(px, r[0], w);
      py = lerp(py, r[1], w);
      return [px * s, py] as [number, number];
    });
    if (pointing > 0.01) {
      // the wing goes out towards what it shows, one finger longer than the others
      const d = p.aim - p.roll - a;
      const dir: P = [cos(d), sin(d)];
      const o0 = pts[0]!;
      const reach = [0, 26, 60, 34, 38, 24, 22, 0];
      pts.forEach((q, i) => {
        if (i === 0 || i === 7) return;
        const side = [0, -5, 0, 7, 13, 15, 20, 0][i]! * s;
        q[0] = lerp(q[0], o0[0] + dir[0] * reach[i]! - dir[1] * side, pointing);
        q[1] = lerp(q[1], o0[1] + dir[1] * reach[i]! + dir[0] * side, pointing);
      });
    }
    const [S, W, T1, V1, T2, V2, T3, R] = pts as unknown as Eight;
    const sharp = (q: P): C => [q[0], q[1], 1];
    const skin = curve(put(at, [sharp(S), [W[0], W[1], w > 0.5 ? 0 : 1], sharp(T1), [V1[0], V1[1]], sharp(T2), [V2[0], V2[1]], sharp(T3), sharp(R)]), true, 5);
    fillIn(g, skin, front ? "#2E2E36" : SKIN);
    const m = (q: P) => at(q[0], q[1]);
    const w0 = m(W);
    if (!front) {
      // light through the skin, folds from the wrist
      hatch(b, skin, { angle: p.roll + a + 0.5 * s, gap: 5.2 * U, w: 2 * U, reach: 0.5, color: SKIN_LIT, alpha: 0.95 });
    } else {
      hatch(b, skin, { angle: 1.25, gap: 4.6 * U, w: 1.7 * U, reach: 0.42, color: "#8F8A84", alpha: 0.9 });
      hatch(b, skin, { angle: 1.25, gap: 4.6 * U, w: 2.2 * U, reach: 0.35, from: "shade", color: INK, alpha: 0.9 });
    }
    line(g, skin, INK, 2.6 * U, 0.9, true);
    rim(b, skin, IVORY, 2.6 * U, 1, 0.1);
    g.beginPath();
    for (const q of [T1, T2, T3]) {
      const e = m(q);
      spike(g, w0[0], w0[1], e[0], e[1], 3.6 * U, 1.5 * U * s);
    }
    ink(g, front ? "#8F8A84" : BONE, front ? 0.7 : 0.95);
    const s0 = m(S);
    g.beginPath();
    cut(g, s0[0], s0[1], w0[0], w0[1], 4.6 * U);
    ink(g, front ? "#B5B0A8" : IVORY);
    // the thumb
    const th = at(W[0] + 1 * s, W[1] - 8);
    g.beginPath();
    spike(g, w0[0], w0[1], th[0], th[1], 3.2 * U);
    ink(g, IVORY);
  };

  // feet first: they hold on
  g.beginPath();
  for (const s of [-1, 1]) {
    const f0 = body(s * 5, 16);
    const f1 = at(s * 5.5, 25);
    spike(g, f1[0], f1[1], f0[0], f0[1], 3.4 * U);
    for (const j of [-1, 0, 1]) {
      const f2 = at(s * 5.5 + j * 2.6, 29);
      spike(g, f1[0], f1[1], f2[0], f2[1], 1.9 * U);
    }
  }
  ink(g, BONE);

  const covered = p.wrap > 0.5;
  if (!covered) (wing(-1, false), wing(1, false));

  // the body
  const egg = blob(put(body, [[0, -19], [12, -14], [16, 0], [12, 13], [0, 20], [-12, 13], [-16, 0], [-12, -14]]), 5).map((q, i): P => {
    const l = (i % 2 ? 1.8 + 6 * p.puff * (0.5 + rough(i)) : -0.4) * U;
    const d = Math.hypot(q[0] - cx, q[1] - cy) || 1;
    return [q[0] + ((q[0] - cx) / d) * l, q[1] + ((q[1] - cy) / d) * l];
  });
  fillIn(g, egg, FUR);
  hatch(b, egg, { angle: p.roll + a + 1.35, gap: 4 * U, w: 2 * U, reach: 0.4, from: "shade", color: INK, alpha: 0.85 });
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const q = body(-7 + 7 * (i % 3) + 2 * (Math.floor(i / 3) % 2), -9 + 7 * Math.floor(i / 3));
    const e = body(-7 + 7 * (i % 3) + 2 * (Math.floor(i / 3) % 2), -4 + 7 * Math.floor(i / 3));
    spike(g, q[0], q[1], e[0], e[1], 2 * U);
  }
  ink(g, BONE, 0.75);
  rim(b, egg, IVORY, 2.4 * U, 1, 0.15);

  if (look.hold === "book" && !covered) book(g, inside(at, place(0, 2, PI * hang)), U, t);
  if (covered) (wing(-1, true), wing(1, true));

  head(g, b, inside(at, place(p.lookX * 2.4, -27 + 10 * p.tuck - 2.4 * p.lookY * cos(p.roll), p.tilt * 0.4, puff ** 0.6)), p, look, U);

  if (look.hold === "glass" && !covered) glass(g, inside(at, place(0, 3, PI * hang)), U, look.sand ?? 0, t);
  // two little hands on what it holds
  if (look.hold && !covered) {
    g.beginPath();
    for (const s of [-1, 1]) {
      const h0 = at(s * 15, -10);
      const h1 = at(s * 8, look.hold === "glass" ? 1 : 3);
      spike(g, h1[0], h1[1], h0[0], h0[1], 4 * U, 2 * U * s);
    }
    ink(g, IVORY);
  }
  if (look.speck) {
    // a grain of essence between the feet
    const q = at(0, 33);
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const d = t * 3 + (i * PI) / 2;
      spike(g, q[0], q[1], q[0] + cos(d) * 11 * U, q[1] + sin(d) * 11 * U, 4 * U);
    }
    ink(g, look.speck);
    fillIn(g, oval(q[0], q[1], 3.6 * U, 3.6 * U, 0, 12), "#FFFFFF");
  }
  g.restore();
}

function head(g: CanvasRenderingContext2D, b: ReturnType<typeof burin>, at: Place, p: BatPose, look: BatLook, U: number) {
  const turn = p.lookX * 3.2;
  // ears: half of its character
  for (const s of [-1, 1]) {
    const e = p.ears;
    const lean = s * (e < 0 ? 0.5 * -e : -0.12 * e) + p.lookX * 0.08;
    const ear = inside(at, place(s * 8.5, -8, lean, 1));
    const tall = 25 + 3 * Math.max(0, e) - 4 * Math.max(0, -e);
    const outer = curve(put(ear, [[-s * 6, 3, 1], [-s * 4, -tall * 0.62], [s * 3, -tall, 1], [s * 9, -tall * 0.45], [s * 7, 5, 1]]), true, 5);
    fillIn(g, outer, FUR);
    fillIn(g, curve(put(ear, [[-s * 2.4, 1, 1], [-s * 1, -tall * 0.55], [s * 2.8, -tall + 6, 1], [s * 5.8, -tall * 0.4], [s * 4.4, 2, 1]]), true, 5), SKIN_LIT);
    const r0 = ear(s * 1, 0);
    const r1 = ear(s * 2.4, -tall * 0.7);
    g.beginPath();
    spike(g, r0[0], r0[1], r1[0], r1[1], 1.6 * U);
    ink(g, INK, 0.8);
    line(g, outer, INK, 2 * U, 0.8, true);
    rim(b, outer, IVORY, 2.4 * U, 1, 0);
  }
  const skull = blob(put(at, [[0, -13], [11, -10], [16, 0], [12, 10], [5, 14], [0, 15], [-5, 14], [-12, 10], [-16, 0], [-11, -10]]), 5).map((q, i): P => {
    const c = at(0, 0);
    const d = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
    const l = (i % 2 ? 1.4 + 4 * p.puff * rough(i) : 0) * U;
    return [q[0] + ((q[0] - c[0]) / d) * l, q[1] + ((q[1] - c[1]) / d) * l];
  });
  fillIn(g, skull, FUR);
  hatch(b, skull, { angle: 0.9, gap: 3.6 * U, w: 1.8 * U, reach: 0.3, from: "shade", color: FUR_DARK, alpha: 1 });
  line(g, skull, INK, 2 * U, 0.7, true);
  rim(b, skull, IVORY, 2.6 * U, 1, 0.1);
  // the snout: a leaf of skin, two nostrils
  const s0: Place = (x, y) => at(x + turn, y - p.lookY * 1.5);
  if (p.mouth > 0.04) {
    const o = p.mouth;
    const m = blob(put(s0, [[-6.5 * (0.6 + 0.4 * o), 8], [0, 7], [6.5 * (0.6 + 0.4 * o), 8], [5 * (0.6 + 0.4 * o), 9 + 9 * o], [0, 10 + 11 * o], [-5 * (0.6 + 0.4 * o), 9 + 9 * o]]), 5);
    fillIn(g, m, "#2A0A0E");
    fillIn(g, blob(put(s0, [[-3, 9 + 7 * o], [0, 7.5 + 7 * o], [3, 9 + 7 * o], [0, 10 + 9.5 * o]]), 4), "#D7263D");
    line(g, m, INK, 1.5 * U, 1, true);
  }
  g.beginPath();
  for (const s of [-1, 1]) {
    const f0 = s0(s * 3.6, 7.6);
    const f1 = s0(s * 3.4, 13 + 1.5 * p.mouth);
    spike(g, f0[0], f0[1], f1[0], f1[1], 3 * U);
  }
  ink(g, IVORY);
  fillIn(g, blob(put(s0, [[0, 0], [4, 4], [3.4, 8], [0, 8.6], [-3.4, 8], [-4, 4]]), 4), "#7A2331");
  g.beginPath();
  for (const s of [-1, 1]) {
    const n = s0(s * 1.7, 5.6);
    g.moveTo(n[0] + 0.9 * U, n[1]);
    g.arc(n[0], n[1], 0.9 * U, 0, 7);
  }
  ink(g, INK);
  // eyes
  const open = cl(p.eye, 0, 1.4);
  for (const s of [-1, 1]) {
    const e: Place = (x, y) => at(s * 7.6 + turn * 0.8 + x, -2.6 - p.lookY * 1.6 + y);
    if (p.joy > 0.5) {
      line(g, curve(put(e, [[-4.4, 1.6], [0, -3.2], [4.4, 1.6]]), false, 5), IVORY, 2.5 * U);
    } else if (open < 0.16) {
      line(g, curve(put(e, [[-4.4, 0], [0, 2.4], [4.4, 0]]), false, 5), "#CFC9BE", 2.1 * U);
    } else {
      const r = 5.3 * (open > 1 ? 1 + (open - 1) * 0.6 : 1);
      fillIn(g, Array.from({ length: 18 }, (_, i) => e((r + 1.5) * cos((i / 18) * 2 * PI), (r + 1.5) * Math.min(1, open) * sin((i / 18) * 2 * PI))), INK);
      fillIn(g, Array.from({ length: 18 }, (_, i) => e(r * cos((i / 18) * 2 * PI), r * Math.min(1, open) * sin((i / 18) * 2 * PI))), look.red ? "#F0707F" : "#FBF6EA");
      const pr = open > 1.1 ? 1.9 : 2.8;
      fillIn(g, Array.from({ length: 12 }, (_, i) => e(p.lookX * 1.9 + pr * cos((i / 12) * 2 * PI), -p.lookY * 1.7 + pr * Math.min(1, open) * sin((i / 12) * 2 * PI))), "#0B0B0D");
      if (p.joy < -0.3) {
        // the lid of sorrow falls outwards
        fillIn(g, put(e, [[-s * 7, -7.5], [s * 7.5, -7.5], [s * 7.5, 0.8], [-s * 7, -5]]) as unknown as P[], FUR);
        const l0 = e(-s * 6.4, -5);
        const l1 = e(s * 6.6, 0.4);
        g.beginPath();
        cut(g, l0[0], l0[1], l1[0], l1[1], 1.8 * U);
        ink(g, IVORY, 0.9);
      }
    }
  }
  if (p.puff > 0.5) {
    // brows: it means it
    g.beginPath();
    for (const s of [-1, 1]) {
      const q0 = at(s * 2.4 + turn, -5.4);
      const q1 = at(s * 13 + turn, -11.4);
      spike(g, q1[0], q1[1], q0[0], q0[1], 3.2 * U);
    }
    ink(g, IVORY);
  }
  if (look.cap) {
    const c = curve(put(at, [[-12, -7, 1], [-9, -19], [4, -27], [17, -23], [25, -10, 1], [16, -15], [12, -7, 1], [0, -10.5]]), true, 5);
    fillIn(g, c, "#B01E32");
    hatch(b, c, { angle: 1.2, gap: 4 * U, w: 1.8 * U, reach: 0.5, from: "shade", color: "#6B1220" });
    line(g, c, INK, 1.8 * U, 0.9, true);
    rim(b, c, "#F59AA6", 2 * U, 1, 0.1);
    line(g, curve(put(at, [[-12.5, -7], [0, -10.5], [12.5, -7]]), false, 5), IVORY, 4.4 * U);
    const q = at(26, -7);
    fillIn(g, oval(q[0], q[1], 3.8 * U, 3.8 * U, 0, 12), IVORY);
  }
}

/** The hourglass it watches; the sand is the real one. */
function glass(g: CanvasRenderingContext2D, at: Place, U: number, f: number, t: number) {
  const up = curve(put(at, [[-7.5, -12, 1], [7.5, -12, 1], [6.5, -5], [1.2, 0, 1], [6.5, 5], [7.5, 12, 1], [-7.5, 12, 1], [-6.5, 5], [-1.2, 0, 1], [-6.5, -5]]), true, 4);
  fillIn(g, up, "#0E0E10");
  const h = 1 - f;
  if (h > 0.02) fillIn(g, put(at, [[-6.2 * h - 0.8, -10.5 * h], [6.2 * h + 0.8, -10.5 * h], [1, -0.6], [-1, -0.6]]) as unknown as P[], "#D7263D");
  if (f > 0.02) fillIn(g, curve(put(at, [[-6.6, 11.4, 1], [6.6, 11.4, 1], [3 + 3 * f, 11.4 - 5 * f], [0, 11.4 - 9.5 * f, 1], [-3 - 3 * f, 11.4 - 5 * f]]), true, 4), "#D7263D");
  if (f < 0.99) {
    const s0 = at(0, 0);
    const s1 = at(0, 10);
    g.beginPath();
    cut(g, s0[0], s0[1], s1[0], s1[1], (1 + 0.3 * sin(t * 20)) * U);
    ink(g, "#F0707F");
  }
  line(g, up, "#E6DFD1", 1.6 * U, 1, true);
  for (const y of [-13, 13]) line(g, put(at, [[-9.5, y], [9.5, y]]) as unknown as P[], IVORY, 3.4 * U);
}

/** A book, open; a page turns every few seconds. */
function book(g: CanvasRenderingContext2D, at: Place, U: number, t: number) {
  fillIn(g, put(at, [[-16, -7], [0, -4], [16, -7], [16, 9], [0, 12], [-16, 9]]) as unknown as P[], "#8C1828");
  for (const s of [-1, 1]) {
    fillIn(g, put(at, [[s * 14.5, -8.5], [0, -5], [0, 10], [s * 14.5, 6.5]]) as unknown as P[], "#E6DFD1");
    for (let i = 0; i < 3; i++) line(g, put(at, [[s * 3, -2 + i * 3.6], [s * 11.5, -3.8 + i * 3.6]]) as unknown as P[], "#6B6760", 1.1 * U);
  }
  const f = (t % 5) / 0.7;
  if (t > 0 && f < 1) {
    const x = 14.5 * cos(f * PI);
    fillIn(g, put(at, [[0, -5], [x, -8.5 - 5 * sin(f * PI)], [x, 6.5 - 5 * sin(f * PI)], [0, 10]]) as unknown as P[], "#F7F3EC");
  }
  line(g, put(at, [[0, -5], [0, 11]]) as unknown as P[], INK, 1.4 * U);
}

/** The thorny twig it holds on to. */
export function drawPerch(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.save();
  g.lineCap = "round";
  const at = place(x, y, 0, k);
  g.beginPath();
  const pts: P[] = [[-40, 2], [-26, -1], [-8, 1], [10, -1.5], [27, 1], [43, -3]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = at(...pts[i]!);
    const q = at(pts[i + 1]![0] + 2, pts[i + 1]![1]);
    cut(g, p[0], p[1], q[0], q[1], 6.5 * k);
  }
  ink(g, "#3F3F46");
  g.beginPath();
  for (const [a, c, d, e] of [[-26, -1, -30, -9], [12, -2, 17, -10], [29, 1, 34, 9]] as const) {
    const p = at(a, c);
    const q = at(d, e);
    spike(g, p[0], p[1], q[0], q[1], 5 * k);
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = at(pts[i]![0], pts[i]![1] - 1.6);
    const q = at(pts[i + 1]![0], pts[i + 1]![1] - 1.6);
    cut(g, p[0], p[1], q[0], q[1], 2 * k);
  }
  ink(g, "#B5B0A8");
  g.restore();
}
