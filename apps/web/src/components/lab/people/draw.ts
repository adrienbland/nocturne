/**
 * The little people of Nocturne: hooded, small, drawn by code. One function draws one of them at
 * any size and at any moment of its movement; nothing is kept between two pictures.
 *
 *   drawPerson(g, x, y, 48, { pose: "walk", t: seconds, cloak: "crimson", hold: "book" });
 *
 * `x`, `y` is where the feet are, 48 the height in pixels. `Person.tsx` is the same in a page.
 */

export type Pose = "idle" | "walk" | "run" | "think" | "cheer" | "sleep" | "teach" | "push" | "kick" | "hot" | "sit" | "write" | "slump" | "seek";
export type Cloak = "ivory" | "ink" | "crimson" | "sage" | "ember";
export type Held = "book" | "crate" | "lantern" | "pointer" | "quill" | "seal" | "paper" | "sack" | "basket" | "tablet";

export interface PersonLook {
  pose: Pose;
  /** Seconds, for the movement; 0 for ever gives a still picture. */
  t: number;
  /** 1 looks right, -1 left; in between while turning. */
  dir?: number;
  cloak?: Cloak | { fill: string; shade: string; line: string };
  hold?: Held | null;
  /** 0 to 1: bent and wide-eyed at first, upright and calm at the end. */
  wise?: number;
  /** Shifts blinking and breathing, so that a crowd does not move as one. */
  seed?: number;
  /** Colour of the book, paper or crate. */
  tint?: string;
  alpha?: number;
  /** Stronger outline, for the one that is selected. */
  lit?: boolean;
  /** Eyes shut at this moment; by itself when left out. */
  blink?: boolean;
  /** Only the figure: neither the breath of a sleeper nor drops of sweat. */
  bare?: boolean;
}

const INK = "#0E0E10";
const IVORY = "#F2EDE3";
const CLOAKS: Record<Cloak, { fill: string; shade: string; line: string }> = {
  ivory: { fill: "#E6DFD1", shade: "#9A958D", line: "#F7F3EC" },
  ink: { fill: "#2C2C31", shade: "#17171A", line: "#B5B0A8" },
  crimson: { fill: "#C4223A", shade: "#6B1220", line: "#F0707F" },
  sage: { fill: "#4FA884", shade: "#235040", line: "#9ADFC2" },
  ember: { fill: "#D9762B", shade: "#6E3410", line: "#F7B27C" },
};

/** Where everything is, in a figure 100 high, looking right, feet at 0. */
interface Body {
  jump: number;
  hip: number;
  lean: number;
  head: number;
  headY: number;
  feet: [number, number, number, number];
  hands: [number, number, number, number];
  eyes: "open" | "shut" | "happy" | "wide";
  sway: number;
  sat: boolean;
}

function pose(p: PersonLook): Body {
  const { sin, abs, PI, max } = Math;
  const t = p.t + (p.seed ?? 0) * 1.37;
  const wise = p.wise ?? 0.6;
  const breath = sin(t * 1.9);
  const blink = p.blink ?? (p.t > 0 && (t * 0.31 + (p.seed ?? 0) * 0.17) % 1 > 0.965);
  const b: Body = { jump: 0, hip: 27, lean: (1 - wise) * 0.1, head: (1 - wise) * 0.14, headY: breath * 0.5, feet: [-7, 0, 7, 0], hands: [-13, -38 + breath * 0.6, 14, -38 + breath * 0.6], eyes: blink ? "shut" : wise < 0.25 ? "wide" : "open", sway: breath * 0.6, sat: false };
  const step = (rate: number, reach: number, lift: number) => {
    const a = t * rate;
    b.feet = [sin(a) * reach, -max(0, Math.cos(a)) * lift, sin(a + PI) * reach, -max(0, Math.cos(a + PI)) * lift];
    b.jump = abs(sin(a)) * lift * 0.28;
    b.sway = sin(a) * 2.2;
    return a;
  };
  switch (p.pose) {
    case "walk": {
      const a = step(7.4, 11, 6);
      b.hands = [sin(a + PI) * 9 - 6, -39, sin(a) * 9 + 8, -39];
      b.lean += 0.05;
      break;
    }
    case "run": {
      const a = step(13, 16, 11);
      b.hands = [sin(a + PI) * 14 - 4, -45, sin(a) * 14 + 8, -45];
      b.lean = 0.24;
      break;
    }
    case "push": {
      step(5.2, 10, 4);
      b.lean = 0.3;
      b.hands = [26, -50, 29, -40];
      break;
    }
    case "seek":
    case "think":
      b.hands = [-12, -40, 13, -63];
      b.head += p.pose === "seek" ? sin(t * 1.1) * 0.22 : 0.12 + sin(t * 0.8) * 0.05;
      break;
    case "cheer": {
      const h = abs(sin(t * 5.2));
      b.jump = h * 13;
      b.hands = [-20 - h * 2, -84 - h * 6, 21 + h * 2, -86 - h * 6];
      b.eyes = "happy";
      b.lean = 0;
      b.head = sin(t * 5.2) * 0.06;
      b.feet = [-8, -b.jump + h * 3, 8, -b.jump + h * 2];
      break;
    }
    case "teach": {
      const h = sin(t * 1.6);
      b.hands = [-12, -40, 27 + h * 3, -66 + h * 7];
      b.lean = 0.03;
      break;
    }
    case "write":
      b.hands = [10, -42, 19 + sin(t * 9) * 2, -45 + sin(t * 5.3) * 1.5];
      b.head += 0.16;
      break;
    case "kick": {
      const h = max(0, sin(t * 6));
      b.feet = [-6, 0, 8 + h * 18, -h * 13];
      b.lean = -0.08 - h * 0.08;
      b.hands = [-18, -44, 17, -47];
      break;
    }
    case "sleep":
      ((b.sat = true), (b.hip = 13), (b.head = 0.42 + breath * 0.02), (b.headY = 4 + breath * 1.1), (b.eyes = "shut"), (b.lean = 0.12));
      b.feet = [16, 0, 21, 0];
      b.hands = [6, -22, 13, -20];
      break;
    case "sit":
      ((b.sat = true), (b.hip = 13));
      b.feet = [16, 0, 21, 0];
      b.hands = [4, -24, 14, -22];
      break;
    case "hot":
      ((b.sat = true), (b.hip = 13), (b.lean = -0.12), (b.head = -0.1));
      b.feet = [16, 0, 21, 0];
      b.hands = [-14, -16, 21 + sin(t * 13) * 5, -58];
      break;
    case "slump":
      ((b.lean = 0.16), (b.head = 0.45), (b.headY = 5), (b.eyes = "shut"));
      b.hands = [-8, -31, 14, -31];
      break;
  }
  if (p.hold && !["teach", "write", "cheer", "sleep", "hot", "seek", "think"].includes(p.pose)) {
    if (p.hold === "book" || p.hold === "tablet" || p.hold === "paper" || p.hold === "basket") b.hands = [12, -39, 20, -39];
    if (p.hold === "crate" || p.hold === "sack") ((b.hands = [-15, -92, 17, -92]), (b.lean *= 0.4), (b.head = 0));
    if (p.hold === "lantern") b.hands = [b.hands[0], b.hands[1], 23, -50 + sin(t * 3) * 1];
    if (p.hold === "seal" || p.hold === "quill" || p.hold === "pointer") b.hands = [b.hands[0], b.hands[1], 20, -48];
  }
  return b;
}

/** The "z" of a sleeper, in strokes: a letter whose size changes at every picture is rebuilt at every picture. */
export function zed(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.lineWidth = r * 0.62;
  g.lineCap = "butt";
  g.lineJoin = "miter";
  g.beginPath();
  g.moveTo(x - r, y - r);
  g.lineTo(x + r, y - r);
  g.lineTo(x - r, y + r);
  g.lineTo(x + r, y + r);
  g.stroke();
}

export function drawPerson(g: CanvasRenderingContext2D, x: number, y: number, size: number, p: PersonLook) {
  const c = typeof p.cloak === "object" ? p.cloak : CLOAKS[p.cloak ?? "ivory"];
  const b = pose(p);
  const k = size / 100;
  const fine = size >= 26; // below that, only what can be seen
  const d = p.dir ?? 1;
  g.save();
  if (p.alpha !== undefined) g.globalAlpha *= p.alpha;
  g.translate(x, y);
  g.scale(k * (Math.abs(d) < 0.15 ? 0.15 * (Math.sign(d) || 1) : d), k);
  g.lineCap = "round";
  g.lineJoin = "round";

  // The shadow stays on the ground.
  g.fillStyle = "rgba(0,0,0,.4)";
  g.beginPath();
  g.ellipse(b.sat ? 4 : 0, 1, b.sat ? 25 : 19 - b.jump * 0.4, 3.6, 0, 0, 7);
  g.fill();

  g.translate(0, -b.jump);
  // Legs, then boots.
  const hipY = -b.hip;
  g.strokeStyle = c === CLOAKS.ivory ? "#6B6760" : c.shade;
  g.lineWidth = 6.5;
  for (let i = 0; i < 2; i++) {
    const fx = b.feet[i * 2]!;
    const fy = b.feet[i * 2 + 1]! - 3;
    g.beginPath();
    g.moveTo(i ? 5 : -5, hipY);
    if (b.sat) g.quadraticCurveTo(10 + i * 4, hipY - 6, fx, fy);
    else g.quadraticCurveTo((i ? 5 : -5) * 0.5 + fx * 0.5 + 2.5, (hipY + fy) / 2, fx, fy);
    g.stroke();
    g.beginPath();
    g.ellipse(fx + 2.5, fy + 0.5, 6, 3.6, 0, 0, 7);
    g.fillStyle = c === CLOAKS.ivory ? "#3F3F46" : INK;
    g.fill();
    if (c !== CLOAKS.ivory && fine) {
      g.save();
      g.lineWidth = 1.2;
      g.strokeStyle = c.shade;
      g.stroke();
      g.restore();
    }
  }

  g.translate(0, hipY + 6);
  g.rotate(b.lean);
  const up = b.sat ? 44 : 46; // shoulders above the hem
  const arm = (hx: number, hy: number, back: boolean) => {
    g.strokeStyle = back ? c.shade : c.fill;
    g.lineWidth = 8.5;
    const sx = back ? -7 : 6;
    const sy = -up + 9;
    // Hands are given from the ground; here zero is the hem.
    const Y = hy - hipY - 6;
    g.beginPath();
    g.moveTo(sx, sy);
    g.quadraticCurveTo((sx + hx) / 2 + (back ? -3 : 3), (sy + Y) / 2 + 5, hx, Y);
    g.stroke();
    if (!back) {
      if (fine) {
        g.strokeStyle = c.line;
        g.lineWidth = 1.1;
        g.stroke();
        g.strokeStyle = c.fill;
        g.lineWidth = 7;
        g.stroke();
      }
    }
    g.fillStyle = IVORY;
    g.beginPath();
    g.arc(hx, Y, 3.7, 0, 7);
    g.fill();
    return Y;
  };
  const overhead = p.hold === "crate" || p.hold === "sack";
  arm(b.hands[0], b.hands[1], true);

  // The cloak: a bell, its hem moving with the steps.
  const w = b.sat ? 24 : 21;
  const bell = new Path2D();
  bell.moveTo(-9, -up);
  bell.bezierCurveTo(-15, -up + 14, -w + b.sway * 0.4, -14, -w + b.sway, 2);
  bell.quadraticCurveTo(-w / 2 + b.sway, 6.5, b.sway, 3);
  bell.quadraticCurveTo(w / 2 + b.sway, 7, w + b.sway, 1);
  bell.bezierCurveTo(w - 1 + b.sway * 0.4, -14, 14, -up + 14, 9, -up);
  bell.closePath();
  g.fillStyle = c.fill;
  g.fill(bell);
  if (fine) {
    g.save();
    g.clip(bell);
    g.strokeStyle = c.shade;
    g.lineWidth = 1.7;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(-23 + i * 4 + b.sway, 6);
      g.quadraticCurveTo(-17 + i * 3, -16, -13 + i * 2.2, -30 + i * 6);
      g.stroke();
    }
    g.restore();
  }
  g.strokeStyle = p.lit ? IVORY : c.line;
  g.lineWidth = p.lit ? 3 : fine ? 1.5 : 2.2;
  g.stroke(bell);

  // The hood, its point falling behind, and the night inside.
  g.save();
  g.translate(1, -up - 3 + b.headY);
  g.rotate(b.head);
  g.beginPath();
  g.moveTo(-13, 7);
  g.bezierCurveTo(-21, -5, -18, -20, -9, -27);
  g.quadraticCurveTo(-14, -33, -23, -33 - b.sway * 0.5);
  g.quadraticCurveTo(-8, -43, 5, -32);
  g.bezierCurveTo(20, -27, 23, -10, 15, 5);
  g.quadraticCurveTo(1, 13, -13, 7);
  g.closePath();
  g.fillStyle = c.fill;
  g.fill();
  g.stroke();
  g.beginPath();
  g.ellipse(7, -11, 11.5, 13, 0.08, 0, 7);
  g.fillStyle = INK;
  g.fill();
  if (fine) {
    g.strokeStyle = c.shade;
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.fillStyle = IVORY;
  g.strokeStyle = IVORY;
  g.lineWidth = 2;
  for (const ex of [3.5, 12]) {
    g.beginPath();
    if (b.eyes === "shut") (g.moveTo(ex - 2.6, -10), g.quadraticCurveTo(ex, -8.4, ex + 2.6, -10), g.stroke());
    else if (b.eyes === "happy") (g.moveTo(ex - 2.8, -9.5), g.quadraticCurveTo(ex, -14, ex + 2.8, -9.5), g.stroke());
    else (g.ellipse(ex, -11, b.eyes === "wide" ? 3.3 : 2.5, b.eyes === "wide" ? 3.8 : 3.2, 0, 0, 7), g.fill());
  }
  g.restore();

  if (p.hold && !overhead && !["sleep", "hot"].includes(p.pose)) item(g, p.hold, b.hands[2], b.hands[3] - hipY - 6, p);
  const Y = arm(b.hands[2], b.hands[3], false);
  if (overhead) item(g, p.hold!, 1, Y - 2, p);
  g.restore();
  if (!p.bare) breath(g, x, y, size, p);
}

/** What floats around the head: the letters of a sleeper, the sweat of whoever is too hot. */
export function breath(g: CanvasRenderingContext2D, x: number, y: number, size: number, p: PersonLook) {
  const fine = size >= 26;
  const d = p.dir ?? 1;
  if (p.pose === "sleep" && p.t > 0 && fine) {
    // Its breath, three letters going up.
    g.save();
    g.strokeStyle = IVORY;
    for (let i = 0; i < 3; i++) {
      const f = ((p.t * 0.28 + (p.seed ?? 0) * 0.3 + i / 3) % 1 + 1) % 1;
      g.globalAlpha = (p.alpha ?? 1) * Math.sin(f * Math.PI) * 0.7;
      const r = size * (0.026 + f * 0.021);
      zed(g, x + d * size * (0.2 + f * 0.16) + r, y - size * (0.62 + f * 0.42) - r, r);
    }
    g.restore();
  }
  if (p.pose === "hot" && p.t > 0 && fine) {
    g.save();
    g.fillStyle = "#8FA8E8";
    for (let i = 0; i < 2; i++) {
      const f = (p.t * 0.7 + i / 2 + (p.seed ?? 0) * 0.21) % 1;
      g.globalAlpha = (p.alpha ?? 1) * (1 - f) * 0.9;
      g.beginPath();
      g.arc(x + (i ? 1 : -1) * size * (0.12 + f * 0.1), y - size * (0.72 - f * f * 0.3), size * 0.022, 0, 7);
      g.fill();
    }
    g.restore();
  }
}

/** What they carry, at the hand. */
function item(g: CanvasRenderingContext2D, kind: Held, x: number, y: number, p: PersonLook) {
  g.save();
  g.translate(x, y);
  const tint = p.tint ?? "#D7263D";
  g.lineWidth = 1.6;
  switch (kind) {
    case "book":
    case "tablet":
      g.rotate(-0.1);
      g.fillStyle = tint;
      g.fillRect(-13, -14, 20, 24);
      g.fillStyle = IVORY;
      g.fillRect(-11, 7, 18, 3);
      g.strokeStyle = "rgba(14,14,16,.7)";
      g.strokeRect(-13, -14, 20, 24);
      g.beginPath();
      g.moveTo(-9, -8);
      g.lineTo(3, -8);
      g.moveTo(-9, -3);
      g.lineTo(0, -3);
      g.stroke();
      break;
    case "paper":
      g.fillStyle = IVORY;
      g.fillRect(-9, -15, 17, 22);
      g.strokeStyle = "#6B6760";
      for (let i = 0; i < 4; i++) (g.beginPath(), g.moveTo(-6, -11 + i * 4.5), g.lineTo(i === 3 ? 0 : 5, -11 + i * 4.5), g.stroke());
      break;
    case "crate":
      g.fillStyle = p.tint ?? "#3F3F46";
      g.strokeStyle = IVORY;
      g.fillRect(-18, -25, 36, 24);
      g.strokeRect(-18, -25, 36, 24);
      g.beginPath();
      g.moveTo(-18, -13);
      g.lineTo(18, -13);
      g.moveTo(-7, -25);
      g.lineTo(-7, -1);
      g.moveTo(7, -25);
      g.lineTo(7, -1);
      g.stroke();
      break;
    case "sack":
      g.fillStyle = p.tint ?? "#B5B0A8";
      g.strokeStyle = INK;
      g.beginPath();
      g.moveTo(-4, -22);
      g.bezierCurveTo(-22, -16, -20, 0, -10, 0);
      g.lineTo(11, 0);
      g.bezierCurveTo(21, 0, 21, -16, 5, -22);
      g.closePath();
      g.fill();
      g.stroke();
      break;
    case "basket":
      g.fillStyle = "#8A5A3A";
      g.strokeStyle = "#D8A878";
      g.beginPath();
      g.moveTo(-14, -6);
      g.lineTo(10, -6);
      g.lineTo(6, 8);
      g.lineTo(-10, 8);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = tint;
      for (const [a, b] of [[-8, -8], [-2, -10], [5, -8]] as const) (g.beginPath(), g.arc(a, b, 4, 0, 7), g.fill());
      break;
    case "lantern": {
      g.strokeStyle = IVORY;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, 7);
      g.stroke();
      const glow = g.createRadialGradient(0, 15, 2, 0, 15, 34);
      glow.addColorStop(0, "rgba(238,138,58,.5)");
      glow.addColorStop(1, "rgba(238,138,58,0)");
      g.fillStyle = glow;
      g.fillRect(-34, -19, 68, 68);
      g.fillStyle = "#EE8A3A";
      g.fillRect(-5, 8, 10, 13);
      g.strokeRect(-5, 8, 10, 13);
      break;
    }
    case "pointer":
      g.strokeStyle = IVORY;
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(-6, 5);
      g.lineTo(30, -24);
      g.stroke();
      g.fillStyle = "#D7263D";
      g.beginPath();
      g.arc(30, -24, 3.4, 0, 7);
      g.fill();
      break;
    case "quill":
      g.fillStyle = IVORY;
      g.beginPath();
      g.moveTo(0, 8);
      g.quadraticCurveTo(-2, -14, 14, -28);
      g.quadraticCurveTo(14, -10, 0, 8);
      g.fill();
      break;
    case "seal":
      g.fillStyle = "#8A5A3A";
      g.fillRect(-4, -12, 8, 14);
      g.beginPath();
      g.arc(0, -14, 6, 0, 7);
      g.fill();
      g.fillStyle = "#D7263D";
      g.fillRect(-9, 2, 18, 6);
      break;
  }
  g.restore();
}
