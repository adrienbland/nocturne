import { blob, burin, cl, curve, cut, fillIn, hatch, ink, inside, lerp, line, oval, place, put, rim, rings, shaggy, spike, tube, TAU, type C, type P } from "../ink";

/** Those who only pass: a cat, a raven, a spider, a moth, a colony. Each one drawn from its ground (0, 0). */
type G = CanvasRenderingContext2D;
const FUR = "#2C2C31";
const COAL = "#17171A";
const IVORY = "#F2EDE3";
const DUST = "#B5B0A8";
const BLACK = "#0B0B0D";
const { sin, cos, PI, abs, max } = Math;

export interface CatPose {
  x: number;
  y: number;
  /** 1 to the right, -1 to the left. */
  dir: 1 | -1;
  /** Turns of the walk. */
  step: number;
  /** How much it walks, 0 (standing) to 1. */
  walk: number;
  /** Head turned towards us, 0 to 1. */
  face: number;
  blink: boolean;
  /** Fading: the body first, the eyes last. */
  ghost: number;
  t: number;
}
/** A black cat, about 95 units long and 60 high. */
export function drawCat(g: G, k: number, p: CatPose) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  // flipped as a whole; the light flips back
  g.translate(p.x, p.y);
  g.scale(p.dir * k, k);
  const b = burin(g, p.dir > 0 ? -2.2 : -0.94, 1, 1);
  const veil = g.globalAlpha;
  g.globalAlpha = veil * (1 - cl(p.ghost * 1.5));
  const bob = p.walk * sin(p.step * 2 * TAU) * 0.9;
  const hip: P = [-25, -31 + bob];
  const sho: P = [19, -30 - bob];

  const leg = (at: P, phase: number, hind: boolean, far: boolean) => {
    const a = (p.step + phase) * TAU;
    const reach = hind ? 12 : 11;
    const fx = at[0] + (hind ? -1 : 2) + p.walk * reach * cos(a);
    const lift = p.walk * max(0, -sin(a)) * 6.5;
    const f: P = [fx, -1.6 - lift];
    const bend = p.walk * max(0, -sin(a)) * 4;
    const knee: P = hind ? [lerp(at[0], fx, 0.35) + 5 + bend, lerp(at[1], f[1], 0.42)] : [lerp(at[0], fx, 0.5) - 1 - bend * 0.4, lerp(at[1], f[1], 0.5)];
    const heel: P = hind ? [lerp(at[0], fx, 0.8) - 4.5 - bend * 0.6, lerp(at[1], f[1], 0.72)] : [lerp(at[0], fx, 0.86) + 0.6 * bend, lerp(at[1], f[1], 0.8)];
    const l = tube([[at[0], at[1] + 3, hind ? 8 : 6], [knee[0], knee[1], hind ? 5.6 : 4.2], [heel[0], heel[1], 2.6], [f[0], f[1] - 0.6, 2.3]], 3);
    const paw = oval(f[0] + 1.6, f[1] - 0.2, 4, 2.3, 0, 12);
    fillIn(g, l.outline, far ? COAL : FUR);
    fillIn(g, paw, far ? COAL : FUR);
    if (far) return rim(b, l.outline, "#6B6760", 1, 0.9, 0.3);
    rings(b, l, { gap: 3.4, w: 1.1, reach: 0.34, color: BLACK, from: "shade" });
    rim(b, l.outline, IVORY, 1.3, 0.95, 0.25);
    rim(b, paw, IVORY, 1.1, 0.9, 0.2);
  };
  // tail first, it is behind: a question mark that takes its time
  const w = sin(p.t * 1.7) * 5 + sin(p.t * 2.9) * 2;
  const tail = tube([[hip[0] - 6, hip[1] - 2, 4], [-43, -31 + bob, 3.4], [-55 + w * 0.3, -42, 3.2], [-58 + w * 0.8, -57, 3], [-52 + w * 1.4, -67, 2.6], [-45 + w * 1.7, -66, 1.8]], 3);
  leg([hip[0] + 3, hip[1]], 0.5, true, true);
  leg([sho[0] + 2, sho[1]], 0.25, false, true);
  const tuft = shaggy(tail, { left: 1.8, right: 1.8, step: 0.06, seed: 3 });
  fillIn(g, tuft, FUR);
  rings(b, tail, { gap: 3, w: 1, reach: 0.4, color: BLACK, from: "shade" });
  rim(b, tuft, IVORY, 1.5, 1, 0.1);

  const trunk = tube([[hip[0] - 7, hip[1] + 1, 6], [hip[0] + 2, hip[1], 10.4], [-4, -30.5, 9.4], [12, -31, 10], [25, -33 - bob, 8.6], [33, -39 - bob, 6.4]], 4);
  const back = shaggy(trunk, { left: 1.6, right: 2.2, step: 0.035, seed: 9, u0: 0.06 });
  fillIn(g, back, FUR);
  hatch(b, back, { angle: 1.1, gap: 3.2, w: 1.7, reach: 0.42, from: "shade", color: BLACK });
  hatch(b, back, { angle: 0.35, gap: 3.4, w: 1, reach: 0.14, from: "light", color: DUST, alpha: 0.75 });
  rim(b, back, IVORY, 1.7, 1, 0.12);
  leg(hip, 0, true, false);
  leg(sho, 0.75, false, false);

  // the head: in profile, or towards us
  const h = inside(place(41, -46 - bob * 1.4), place(0, 0, lerp(0.06, -0.04, p.face), 1));
  const f = p.face;
  for (const s of [-1, 1]) {
    const cx = lerp(s < 0 ? -4.4 : 1.4, s * 5.6, f);
    const ear = curve(put(h, [[cx - 4, -4, 1], [cx - 1.6 + s * f * 1.5, -15.4, 1], [cx + 4.2, -5, 1]]), true, 3);
    fillIn(g, ear, s < 0 && f < 0.5 ? COAL : FUR);
    if (f > 0.4 || s > 0) fillIn(g, put(h, [[cx - 1.7, -5], [cx - 0.8 + s * f, -11.8], [cx + 2.1, -5.4]]) as unknown as P[], "#7C1423");
    rim(b, ear, IVORY, 1.3, 1, 0);
  }
  const skull = blob(put(h, [[-9, -1], [-6, -7.4], [0, -8.8], [6.4, -7.2], [9.4, -1], [lerp(12.4, 8, f), lerp(3.6, 5, f)], [lerp(9, 0, f), lerp(7, 8.6, f)], [-5.4, 7]]), 3);
  fillIn(g, skull, FUR);
  hatch(b, skull, { angle: 1.1, gap: 2.8, w: 1.4, reach: 0.34, from: "shade", color: BLACK });
  rim(b, skull, IVORY, 1.5, 1, 0.1);
  const nose = h(lerp(11.8, 0, f), lerp(2.2, 2.6, f));
  fillIn(g, oval(nose[0], nose[1], 1.5, 1.1, 0, 8), "#D7263D");
  g.beginPath();
  for (const s of [-1, 1])
    for (const j of [0, 1]) {
      const a = h(lerp(9, s * 3, f), 4 + j * 0.8);
      const e = h(lerp(9 + s * 7, s * 13.5, f), 3 + j * 4 + (1 - f) * 3);
      spike(g, a[0], a[1], e[0], e[1], 0.7);
    }
  ink(g, DUST, 0.9);
  // the eyes stay when the rest has gone
  g.globalAlpha = veil * (1 - cl((p.ghost - 0.78) / 0.22));
  for (const s of [-1, 1]) {
    if (s < 0 && f < 0.35) continue;
    const e = h(lerp(5.4, s * 4.1, f), -1.4);
    if (p.blink) line(g, curve(put(h, [[lerp(5.4, s * 4.1, f) - 2.3, -1.2], [lerp(5.4, s * 4.1, f), 0], [lerp(5.4, s * 4.1, f) + 2.3, -1.2]]), false, 2), DUST, 1.1);
    else {
      fillIn(g, curve(put(place(e[0], e[1], s * 0.16 * f), [[-3, 0, 1], [0, -2.3], [3, 0, 1], [0, 2.1]]), true, 2), "#F0707F");
      fillIn(g, oval(e[0], e[1], 0.75, 1.9, 0, 8), BLACK);
    }
  }
  g.restore();
}

export interface RavenPose {
  x: number;
  y: number;
  dir: 1 | -1;
  /** 0 perched, 1 in the air. */
  air: number;
  /** -1 wings down, 1 up. */
  flap: number;
  /** Beak open, head thrown forward. */
  caw: number;
  /** Head: nod (down is 1) and tilt. */
  nod: number;
  crouch: number;
  blink: boolean;
}
/** A raven, about 60 units from beak to tail. */
export function drawRaven(g: G, k: number, p: RavenPose) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  g.translate(p.x, p.y);
  g.scale(p.dir * k, k);
  const b = burin(g, p.dir > 0 ? -2.2 : -0.94, 1, 1);
  const o = p.air;
  const at = place(0, -22 + 5 * p.crouch - 2 * o, lerp(0, 0.34, o) + 0.12 * p.crouch, 1);

  const wing = (far: boolean) => {
    const a = p.flap * 1.2 + (far ? 0.22 : 0);
    const root = at(far ? 9 : 5, -8);
    // the arm goes up and down, the hand follows it late; the feathers stand behind both
    const arm: P = [4 - 5 * abs(sin(a)), -sin(a) * 24 + cos(a) * 5];
    const late = p.flap * 1.45 - 0.12 + (far ? 0.18 : 0);
    const hand: P = [-9 - 5 * cos(late), -sin(late) * 27 + cos(late) * 7];
    const wrist: P = [root[0] + arm[0], root[1] + arm[1]];
    const tip = (i: number): P => {
      const f = i / 5;
      return [wrist[0] + hand[0] * (1 - 0.28 * f) - 21 * f, wrist[1] + hand[1] * (1 - 0.62 * f) + 5 * f];
    };
    const poly: C[] = [[root[0] + 3, root[1] + 2], [wrist[0] + 3, wrist[1]]];
    for (let i = 0; i <= 5; i++) {
      const q = tip(i);
      poly.push([q[0], q[1], 1]);
      if (i < 5) {
        const r = tip(i + 0.5);
        poly.push([lerp(r[0], wrist[0], 0.3), lerp(r[1], wrist[1], 0.3), 1]);
      }
    }
    poly.push([lerp(wrist[0], root[0], 0.5) - 25, lerp(wrist[1], root[1], 0.5) + 5, 1], [root[0] - 21, root[1] + 7]);
    const form = curve(poly, true, 4);
    fillIn(g, form, far ? COAL : FUR);
    g.beginPath();
    for (let i = 0; i <= 5; i++) {
      const q = tip(i);
      cut(g, lerp(wrist[0], q[0], 0.2), lerp(wrist[1], q[1], 0.2), lerp(wrist[0], q[0], 0.92), lerp(wrist[1], q[1], 0.92), far ? 0.9 : 1.5);
    }
    for (const f of [0.35, 0.7]) cut(g, lerp(wrist[0], root[0], f) - 3, lerp(wrist[1], root[1], f) + 1, lerp(wrist[0], root[0], f) - 21, lerp(wrist[1], root[1], f) + 5, far ? 0.8 : 1.4);
    ink(g, far ? "#54545C" : DUST, 0.95);
    rim(b, form, far ? "#858078" : IVORY, far ? 1.1 : 1.8, 1, 0.1);
  };
  if (o > 0.4) wing(true);
  // legs
  if (o < 0.6) {
    g.beginPath();
    for (const x of [-1, 6]) {
      const h = at(x, 10);
      const f: P = [x + 2, -0.5];
      spike(g, h[0], h[1], f[0], f[1], 4.4);
      cut(g, h[0], h[1], f[0], f[1], 1.8);
      for (const [q, r] of [[6, 0.4], [3.4, 1], [-4, 0.6]] as const) spike(g, f[0], f[1] - 0.6, f[0] + q, r, 1.8);
    }
    ink(g, "#858078");
  }
  // tail
  const spread = 1 + o * 0.7;
  const tail = curve(put(at, [[-9, 1, 1], [-37, 7 - 3 * spread, 1], [-39, 11, 1], [-36, 14 + 2 * spread, 1], [-8, 11, 1]]), true, 4);
  fillIn(g, tail, COAL);
  g.beginPath();
  for (const y of [6.5, 10, 13]) {
    const a = at(-12, 5 + (y - 6) * 0.5);
    const e = at(-35.5, y);
    cut(g, a[0], a[1], e[0], e[1], 1.1);
  }
  ink(g, "#858078");
  rim(b, tail, IVORY, 1.3, 1, 0.1);

  const hx = 12 + 4 * p.caw + 3 * o;
  const hy = -18 + 9 * p.nod + 3 * p.caw + 7 * o;
  const trunk = tube([[-14, 6, 5], [-5, 3, 10.5], [5, -2, 11.5], [lerp(8, hx, 0.55), lerp(-9, hy, 0.5), 8.6], [hx, hy, 6.8]].map(([x, y, r]) => [...at(x!, y!), r!] as [number, number, number]), 4);
  const form = shaggy(trunk, { right: 2.4, left: 0.7, step: 0.055, seed: 5, u0: 0.18 });
  fillIn(g, form, FUR);
  hatch(b, form, { angle: 1.2, gap: 3, w: 1.8, reach: 0.46, from: "shade", color: BLACK });
  rim(b, form, IVORY, 1.7, 1, 0.12);

  // the head, then the beak: heavy, a little hooked
  const head = inside(at, place(hx, hy, 0.12 + 0.6 * p.nod - 0.3 * p.caw - 0.28 * o));
  const skull = blob(put(head, [[-8, 1], [-6.6, -5.4], [-0.5, -8.4], [5.6, -6], [8, -0.6], [5, 5.6], [-2, 7]]), 3);
  fillIn(g, skull, FUR);
  hatch(b, skull, { angle: 1.2, gap: 2.8, w: 1.4, reach: 0.3, from: "shade", color: BLACK });
  rim(b, skull, IVORY, 1.6, 1, 0.1);
  const up = inside(head, place(7.4, -0.4, -0.24 * p.caw));
  const low = inside(head, place(7, 1.8, 0.42 * p.caw));
  if (p.caw > 0.05) fillIn(g, put(head, [[6, -1], [14, -2 - 2 * p.caw], [13, 4 + 3 * p.caw], [6, 3]]) as unknown as P[], "#8C1828");
  const lower = curve(put(low, [[-1, 0, 1], [11, 0.4, 1], [8, 2.4], [-1, 3, 1]]), true, 3);
  fillIn(g, lower, "#3F3F46");
  rim(b, lower, DUST, 0.9, 0.9, -0.6);
  const upper = curve(put(up, [[-2, -4, 1], [5, -4.2], [12, -1.4], [15.4, 3, 1], [11.6, 1.4], [-1, 1.4, 1]]), true, 3);
  fillIn(g, upper, "#3F3F46");
  rim(b, upper, IVORY, 1.5, 1, 0.1);
  const e = head(2.6, -2);
  if (p.blink) line(g, put(head, [[0, -1.4], [3.6, -1.4]]) as unknown as P[], DUST, 1);
  else {
    fillIn(g, oval(e[0], e[1], 2, 2, 0, 12), "#D7263D");
    fillIn(g, oval(e[0] + 0.3, e[1], 1, 1, 0, 8), BLACK);
    fillIn(g, oval(e[0] - 0.6, e[1] - 0.7, 0.55, 0.55, 0, 6), "#FFFFFF");
  }
  if (o > 0.4) wing(false);
  else {
    // folded along the back
    const w = curve(put(at, [[8, -9, 1], [11, -2], [4, 7], [-12, 11], [-30, 11.5, 1], [-20, 4], [-8, -4]]), true, 4);
    fillIn(g, w, "#26262B");
    g.beginPath();
    for (const [x, y, u, v] of [[7, -3, -6, 5], [5, 1, -10, 8], [1, 5, -16, 10.4], [-7, 3, -23, 9.6], [3, -6, -9, 0]] as const) {
      const a = at(x, y);
      const z = at(u, v);
      cut(g, a[0], a[1], z[0], z[1], 1.5, 2);
    }
    ink(g, DUST, 0.95);
    rim(b, w, IVORY, 1.6, 1, 0.1);
  }
  g.restore();
}

export interface SpiderPose {
  x: number;
  y: number;
  /** Where the thread is held. */
  top: number;
  /** Legs gathered (0) or spread (1). */
  open: number;
  /** Swing, radians. */
  turn: number;
  t: number;
  /** How busy the legs are. */
  busy: number;
}
/** A garden spider on its thread, head down, about 34 units. */
export function drawSpider(g: G, k: number, p: SpiderPose, thread = true) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  if (thread) {
    g.beginPath();
    g.moveTo(p.x - sin(p.turn) * (p.y - p.top) * 0.15, p.top);
    g.lineTo(p.x, p.y - 9 * k);
    g.strokeStyle = DUST;
    g.lineWidth = 0.7;
    const a = g.globalAlpha;
    g.globalAlpha = a * 0.75;
    g.stroke();
    g.globalAlpha = a;
  }
  const at = place(p.x, p.y, p.turn, k);
  const b = burin(g, -2.2, k, 1);
  // eight legs, each with its own patience
  for (const pass of [0, 1]) {
    g.beginPath();
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const w = p.busy * sin(p.t * 9 + i * 1.9 + s) * 0.16 + 0.04 * sin(p.t * 1.3 + i * 2.2 + s);
        const a = [-1.12, -0.42, 0.34, 1.02][i]! + w;
        const l1 = lerp(6, 11, p.open);
        const l2 = lerp(9, 13, p.open);
        const root = at(s * 2, 7);
        const kx = s * (2.5 + cos(a) * l1);
        const ky = 7 + sin(a) * l1 - (i < 2 ? 2 : -1);
        const knee = at(kx, ky);
        const bend = i < 2 ? a - lerp(1.5, 0.95, p.open) : a + lerp(1.4, 0.9, p.open);
        const foot = at(kx + s * cos(bend) * l2, ky + sin(bend) * l2);
        const o = pass ? 0 : 1.1;
        cut(g, root[0], root[1], knee[0], knee[1], (2.1 + o) * k);
        spike(g, knee[0], knee[1], foot[0], foot[1], (1.8 + o) * k);
      }
    ink(g, pass ? "#CFC9BE" : BLACK);
  }
  const front = blob(put(at, [[0, 3.6], [3.8, 6], [3.4, 10], [0, 12.4], [-3.4, 10], [-3.8, 6]]), 3);
  fillIn(g, front, FUR);
  rim(b, front, IVORY, 1.2 * k, 1, 0);
  const belly = blob(put(at, [[0, -11], [6.4, -8], [7.6, -1], [4, 4.4], [0, 5.4], [-4, 4.4], [-7.6, -1], [-6.4, -8]]), 3);
  fillIn(g, belly, FUR);
  hatch(b, belly, { angle: 0.9, gap: 2.4 * k, w: 1.3 * k, reach: 0.4, from: "shade", color: BLACK });
  fillIn(g, curve(put(at, [[-3, -6, 1], [3, -6, 1], [0.8, -2.2, 1], [3, 1.8, 1], [-3, 1.8, 1], [-0.8, -2.2, 1]]), true, 2), "#D7263D");
  rim(b, belly, IVORY, 1.6 * k, 1, 0.1);
  for (const s of [-1, 1]) {
    const e = at(s * 1.5, 10);
    fillIn(g, oval(e[0], e[1], 0.9 * k, 0.9 * k, 0, 6), IVORY);
  }
  g.restore();
}

/** A death's-head moth, about 40 units from tip to tip; `flap` 0 closed, 1 flat. */
export function drawMoth(g: G, x: number, y: number, k: number, turn: number, flap: number) {
  g.save();
  g.lineCap = g.lineJoin = "round";
  const b = burin(g, -2.2, k, 1);
  const f = 0.25 + 0.75 * flap;
  for (const s of [-1, 1]) {
    const at = place(x, y, turn, s * k * f, k);
    const low = curve(put(at, [[1, 0, 1], [11, 2], [14, 9], [8, 14], [2, 8, 1]]), true, 3);
    fillIn(g, low, "#8C1828");
    rim(b, low, "#F0707F", 1.1 * k, 1, -0.3);
    const up = curve(put(at, [[1, -4, 1], [10, -13], [21, -14, 1], [19, -5], [13, 2], [2, 2, 1]]), true, 3);
    fillIn(g, up, "#54545C");
    g.beginPath();
    for (const [u, v] of [[18.5, -12], [18, -6], [13, 0]] as const) {
      const a = at(2, -2);
      const e = at(u, v);
      cut(g, a[0], a[1], e[0], e[1], 1.1 * k);
    }
    ink(g, IVORY, 0.9);
    rim(b, up, IVORY, 1.5 * k, 1, 0);
    const o = at(12.5, -6.5);
    fillIn(g, oval(o[0], o[1], 2 * k * f, 2 * k, 0, 10), BLACK);
    fillIn(g, oval(o[0], o[1], 0.9 * k * f, 0.9 * k, 0, 8), IVORY);
  }
  const at = place(x, y, turn, k);
  const body = blob(put(at, [[0, -7], [2.6, -4], [2, 4], [0, 10], [-2, 4], [-2.6, -4]]), 3);
  fillIn(g, body, FUR);
  g.beginPath();
  for (const v of [0, 3, 6]) {
    const a = at(-2, v);
    const e = at(2, v);
    cut(g, a[0], a[1], e[0], e[1], 1 * k);
  }
  for (const s of [-1, 1]) {
    const a = at(s * 0.8, -6);
    const e = at(s * 5, -12);
    spike(g, a[0], a[1], e[0], e[1], 1.1 * k, s * 1.5 * k);
  }
  ink(g, DUST);
  rim(b, body, IVORY, 1 * k, 1, 0);
  g.restore();
}

/** One of a colony, far away: a cut of the night, `size` pixels from tip to tip. */
export function drawFlock(g: G, x: number, y: number, size: number, flap: number, bank: number) {
  const at = place(x, y, bank, size / 40);
  const u = flap * 9;
  const wing = (s: number): C[] => [[s * 3, -2], [s * 10, -4 - u, 1], [s * 20, -1 - u * 1.4, 1], [s * 16, 2 - u * 0.7], [s * 13.6, 5 - u * 0.6, 1], [s * 10, 2.6 - u * 0.3], [s * 7, 6, 1], [s * 3, 4]];
  const body = curve(put(at, [[-2.6, -7, 1], [0, -4.6], [2.6, -7, 1], ...wing(1), [0, 9, 1], ...wing(-1).reverse()]), true, 4);
  fillIn(g, body, "#2C2C31");
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  for (const s of [-1, 1]) {
    const a = at(s * 2, -3);
    const m = at(s * 10, -4 - u);
    const e = at(s * 20, -1 - u * 1.4);
    cut(g, a[0], a[1], m[0], m[1], max(1, size / 22));
    spike(g, m[0], m[1], e[0], e[1], max(1, size / 22));
    const q = at(s * 13.6, 5 - u * 0.6);
    spike(g, m[0], m[1], q[0], q[1], max(0.7, size / 34));
  }
  ink(g, "#E6DFD1");
}
