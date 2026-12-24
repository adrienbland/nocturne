import type { GateId } from "@nocturne/shared";
import { rng } from "./gates";
import { Swordsman, type Look } from "./swordsman";
import type { G } from "./table";

/**
 * A gate of the wall: courses of stone, a pointed arch whose stones turn to gold with each rank, and
 * behind it either two shut leaves or what turns inside. Its keeper stands there; at rank A, he kneels.
 */
export interface Portal {
  id: GateId;
  /** Letters won, 0 to 5; null while it was never opened. */
  won: number | null;
  /** Its red side was entered. */
  red: boolean;
  /** 0 at rest, 1 under the hand. */
  hot: number;
  t: number;
  keeper: Swordsman | null;
  /** The door of the nights without a moon. */
  void?: boolean;
}
export const HUE: Record<GateId, [number, number, number]> = {
  cards: [143, 163, 220],
  lanterns: [247, 178, 124],
  hammer: [238, 128, 52],
  slips: [226, 205, 159],
  knight: [214, 208, 196],
  blade: [143, 201, 172],
};
const LOOKS: Record<GateId, Partial<Look>> = {
  cards: { hat: "hood", blade: 126 },
  lanterns: { hat: "straw", blade: 108 },
  hammer: { hat: "horns", blade: 150, size: 1.12 },
  slips: { hat: "hood", blade: 104, twin: true },
  knight: { hat: "crown", blade: 140 },
  blade: { hat: "straw", blade: 132, twin: true },
};
const css = (c: readonly number[], a = 1) => `rgb(${c.join(" ")} / ${a})`;
export function keeperOf(id: GateId, won: number | null, blank = false): Swordsman | null {
  if (won === null) return null;
  const hue = css(HUE[id]);
  const s = new Swordsman(0, 1, { ink: "#08080A", rim: blank ? "#4A484E" : hue, scarf: won >= 4 ? hue : "#26252A", belt: hue, hat: "straw", eyes: blank ? "#F2EDE3" : hue, blade: 120, size: 1, ...LOOKS[id] });
  s.snap(won >= 4 ? "kneel" : "rest");
  for (let i = 0; i < 90; i++) s.step(1 / 60, i / 60, 0.35);
  return s;
}

/** What is cut on the boss above each arch. */
const SIGNS: Record<GateId, string> = {
  cards: "M-11 -7L0 -11L6 6L-5 10ZM3 -11L12 -8L8 9L6 8",
  lanterns: "M-4 -11H4M0 -14V-11M-4 10H4M-4 -9C-13 -6 -13 6 -4 9H4C13 6 13 -6 4 -9ZM-10 -3H10M-10 3H10",
  hammer: "M-11 -10H8L11 -6V-3H-11ZM-2 -3H3V13H-2Z",
  slips: "M-12 -2C-12 -11 12 -11 12 -2V9H-12ZM-12 0H12M-2 -2H2V4H-2Z",
  knight: "M-8 11C-8 4 -3 2 -1 -2C-5 -1 -8 2 -11 0C-12 -3 -6 -6 -4 -10L-4 -13L1 -10C9 -9 11 0 9 11Z",
  blade: "M0 -14L3 -9V5H-3V-9ZM-7 5H7M0 5V13",
};

type P = [number, number];
function curve(a: number, spring: number, apex: number): { at: (u: number) => P; side: (u: number) => P } {
  const H = spring - apex;
  const bez = (u: number): P => {
    const v = 1 - u;
    const [x0, y0, x1, y1, x2, y2, x3, y3] = [-a, spring, -a, spring - H * 0.55, -a * 0.52, apex + H * 0.16, 0, apex];
    return [v ** 3 * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * x3, v ** 3 * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * y3];
  };
  // u: 0 at the left spring, 1 at the crown, 2 at the right spring.
  const at = (u: number): P => (u <= 1 ? bez(u) : [-bez(2 - u)[0], bez(2 - u)[1]]);
  const side = (u: number): P => {
    const [p, q] = [at(Math.max(0, u - 0.02)), at(Math.min(2, u + 0.02))];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return Math.abs(u - 1) < 0.021 ? [0, -1] : [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
  };
  return { at, side };
}

export function drawPortal(g: G, w: number, h: number, p: Portal) {
  const hue = HUE[p.id];
  const k = Math.min(w / 190, h / 330);
  const cx = w / 2;
  const floor = h - 26 * k;
  const a = 56 * k;
  const spring = floor - 148 * k;
  const apex = floor - 236 * k;
  const T = 21 * k;
  const { at, side } = curve(a, spring, apex);
  wall(g, w, h, floor, k, p.id);

  g.save();
  g.translate(cx, 0);
  const inside = new Path2D();
  inside.moveTo(-a, floor);
  for (let u = 0; u <= 2.0001; u += 0.05) inside.lineTo(...at(u));
  inside.lineTo(a, floor);
  inside.closePath();
  g.save();
  g.fillStyle = "#050506";
  g.fill(inside);
  g.clip(inside);
  if (p.won === null && !p.void) leaves(g, a, floor, apex, k);
  else {
    // What turns behind: arms of light wound towards a centre.
    const cy = floor - 118 * k;
    const R = 150 * k;
    const l = g.createRadialGradient(0, cy, 4 * k, 0, cy, R);
    const power = p.void ? 0.12 : 0.36 + p.hot * 0.3;
    l.addColorStop(0, css(p.void ? [242, 237, 227] : [255, 250, 240], power + 0.2));
    l.addColorStop(0.16, css(hue, power));
    l.addColorStop(0.6, css(hue, power * 0.35));
    l.addColorStop(1, css(hue, 0.04));
    g.fillStyle = l;
    g.fillRect(-a, apex, a * 2, floor - apex);
    g.lineCap = "round";
    const arms = 22;
    for (let i = 0; i < arms; i++) {
      const off = ((i * 7919) % 97) / 97;
      g.beginPath();
      for (let q = 0; q <= 12; q++) {
        const f = q / 12;
        const r = R * (0.05 + (0.16 + off * 0.2 + f * 0.75) ** 1.35);
        const an = (i / arms) * 6.283 + 3.1 * f ** 0.8 + p.t * (0.5 - off * 0.24);
        const [x, y] = [Math.cos(an) * r * 0.86, cy + Math.sin(an) * r * 1.16];
        if (q) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.strokeStyle = p.void ? `rgb(242 237 227 / ${0.05 + off * 0.12})` : i % 3 ? css(hue, 0.2 + off * 0.35 + p.hot * 0.2) : `rgb(5 5 6 / ${0.55 - off * 0.2})`;
      g.lineWidth = (0.8 + off * (i % 3 ? 2 : 6)) * k;
      g.stroke();
    }
    const m = g.createLinearGradient(0, floor - 60 * k, 0, floor);
    m.addColorStop(0, css(hue, 0));
    m.addColorStop(1, css(hue, p.void ? 0.04 : 0.24));
    g.fillStyle = m;
    g.fillRect(-a, floor - 60 * k, a * 2, 60 * k);
  }
  g.restore();

  // Its light on the ground.
  if (p.won !== null) {
    g.save();
    g.globalCompositeOperation = "lighter";
    const l = g.createRadialGradient(0, floor, 2, 0, floor, 86 * k);
    l.addColorStop(0, css(hue, p.void ? 0.06 : 0.26 + p.hot * 0.2));
    l.addColorStop(1, css(hue, 0));
    g.fillStyle = l;
    g.fillRect(-w / 2, floor - 1, w, h - floor + 1);
    g.restore();
  }

  // The jambs, then the ten stones of the arch and its crown.
  g.lineWidth = Math.max(1, 1.1 * k);
  for (const m of [-1, 1]) {
    const x = m < 0 ? -a - T : a;
    g.fillStyle = "#1A191D";
    g.fillRect(x, spring, T, floor - spring);
    g.strokeStyle = "rgb(242 237 227 / .42)";
    g.strokeRect(x, spring, T, floor - spring);
    g.strokeStyle = "rgb(242 237 227 / .2)";
    g.beginPath();
    for (let y = spring + 24 * k; y < floor - 6; y += 25 * k) (g.moveTo(x, y), g.lineTo(x + T, y));
    for (let y = spring + 3; y < floor; y += 3.6 * k) (g.moveTo(m < 0 ? x : x + T * 0.55, y), g.lineTo(m < 0 ? x + T * 0.45 : x + T, y));
    g.stroke();
    g.fillStyle = "#1F1E23";
    g.strokeStyle = "rgb(242 237 227 / .5)";
    g.fillRect(x - 4 * k, spring - 5 * k, T + 8 * k, 9 * k);
    g.strokeRect(x - 4 * k, spring - 5 * k, T + 8 * k, 9 * k);
    g.fillRect(x - 4 * k, floor - 9 * k, T + 8 * k, 9 * k);
    g.strokeRect(x - 4 * k, floor - 9 * k, T + 8 * k, 9 * k);
  }
  const won = p.won ?? 0;
  for (let i = 0; i < 10; i++) {
    const n = i < 5 ? i : 9 - i;
    const [u0, u1] = [i < 5 ? i * 0.178 : 1.11 + (i - 5) * 0.178, i < 5 ? (i + 1) * 0.178 : 1.11 + (i - 4) * 0.178];
    const s = new Path2D();
    const pts: P[] = [];
    for (let q = 0; q <= 4; q++) pts.push(at(u0 + ((u1 - u0) * q) / 4));
    for (let q = 4; q >= 0; q--) {
      const u = u0 + ((u1 - u0) * q) / 4;
      const [x, y] = at(u);
      const [nx, ny] = side(u);
      pts.push([x + nx * T, y + ny * T]);
    }
    pts.forEach(([x, y], q) => (q ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    const lit = n < won;
    g.fillStyle = lit ? (won >= 5 ? "#F2EDE3" : css(hue)) : "#1A191D";
    g.fill(s);
    if (!lit) {
      g.save();
      g.clip(s);
      g.strokeStyle = "rgb(242 237 227 / .2)";
      g.beginPath();
      const [x, y] = at((u0 + u1) / 2);
      for (let q = -10; q < 10; q++) (g.moveTo(x - 40 * k, y + q * 4 * k), g.lineTo(x + 40 * k, y + q * 4 * k + 14 * k));
      g.stroke();
      g.restore();
    }
    g.strokeStyle = lit ? "#0E0E10" : "rgb(242 237 227 / .45)";
    g.stroke(s);
  }
  // The boss, and the sign of the game.
  const by = apex - T * 0.62;
  const r = 24 * k;
  g.save();
  g.translate(0, by);
  g.beginPath();
  for (let i = 0; i < 8; i++) g.lineTo(Math.cos((i + 0.5) * 0.7854) * r, Math.sin((i + 0.5) * 0.7854) * r);
  g.closePath();
  g.fillStyle = won >= 5 ? css(hue) : "#121215";
  g.fill();
  g.strokeStyle = p.won === null ? "rgb(242 237 227 / .6)" : css(hue);
  g.lineWidth = 1.7 * k;
  g.stroke();
  const e = new Path2D(SIGNS[p.id]);
  g.scale(k * 1.02, k * 1.02);
  g.lineWidth = 1.7;
  g.lineJoin = "round";
  if (p.void) {
    g.fillStyle = "#050506";
    g.beginPath();
    g.arc(0, 0, 13, 0, 7);
    g.fill();
    g.strokeStyle = "#F2EDE3";
    g.stroke();
  } else {
    g.strokeStyle = won >= 5 ? "#0E0E10" : p.won === null ? "#CFC9BE" : "#F2EDE3";
    if (p.won !== null) ((g.fillStyle = won >= 5 ? "rgb(14 14 16 / .3)" : css(hue, 0.35)), g.fill(e));
    g.stroke(e);
  }
  g.restore();
  // The seal of the red side.
  if (p.red)
    for (const m of [-1, 1]) {
      g.fillStyle = "#D7263D";
      g.beginPath();
      const [x, y] = [m * (a + T / 2), spring + 0.5 * k];
      g.moveTo(x, y - 8 * k);
      g.lineTo(x + 6 * k, y);
      g.lineTo(x, y + 8 * k);
      g.lineTo(x - 6 * k, y);
      g.fill();
    }
  if (p.keeper) {
    g.save();
    const z = k * 0.78;
    g.translate(p.keeper.goal === "kneel" ? -10 * k : -4 * k, floor + 7 * k);
    g.scale(z, z);
    g.fillStyle = "rgb(0 0 0 / .55)";
    g.beginPath();
    g.ellipse(4, 2, 66, 8, 0, 0, 7);
    g.fill();
    p.keeper.draw(g, p.t);
    g.restore();
  }
  g.restore();
}

/** Two leaves of oak and iron: nobody has gone through yet. */
function leaves(g: G, a: number, floor: number, apex: number, k: number) {
  g.fillStyle = "#121114";
  g.fillRect(-a, apex, a * 2, floor - apex);
  g.strokeStyle = "rgb(242 237 227 / .17)";
  g.lineWidth = 1;
  g.beginPath();
  for (let x = -a; x < a; x += 11 * k) (g.moveTo(x, apex), g.lineTo(x, floor));
  g.stroke();
  g.strokeStyle = "rgb(242 237 227 / .09)";
  g.beginPath();
  const r = rng(4);
  for (let i = 0; i < 60; i++) {
    const [x, y] = [-a + Math.floor(r() * 10) * 11 * k + r() * 9 * k, apex + r() * (floor - apex)];
    (g.moveTo(x, y), g.lineTo(x, y + (12 + r() * 34) * k));
  }
  g.stroke();
  for (const y of [floor - 40 * k, floor - 108 * k, floor - 172 * k]) {
    g.fillStyle = "#1F1E23";
    g.fillRect(-a, y, a * 2, 10 * k);
    g.fillStyle = "rgb(242 237 227 / .34)";
    g.fillRect(-a, y, a * 2, 1);
    for (let x = -a + 9 * k; x < a; x += 18 * k) (g.beginPath(), g.arc(x, y + 5 * k, 1.8 * k, 0, 7), g.fill());
  }
  g.fillStyle = "#050506";
  g.fillRect(-1.2 * k, apex, 2.4 * k, floor - apex);
  g.strokeStyle = "rgb(242 237 227 / .5)";
  g.lineWidth = 2 * k;
  for (const m of [-1, 1]) (g.beginPath(), g.arc(m * 11 * k, floor - 86 * k, 6 * k, 0, 7), g.stroke());
}

/** The same courses at the same height in every piece, so that they make one wall. */
function wall(g: G, w: number, h: number, floor: number, k: number, id: string) {
  g.fillStyle = "#131216";
  g.fillRect(0, 0, w, h);
  const r = rng([...id].reduce((n, c) => n * 31 + c.charCodeAt(0), 7));
  const row = 25 * k;
  g.strokeStyle = "rgb(242 237 227 / .09)";
  g.lineWidth = 1;
  g.beginPath();
  let i = 0;
  for (let y = floor; y > -row; y -= row, i++) {
    g.moveTo(0, y);
    g.lineTo(w, y);
    for (let x = i % 2 ? 0.5 : w * 0.17; x < w; x += w * 0.34) {
      g.moveTo(x, y);
      g.lineTo(x, y - row);
      if (r() < 0.4) for (let v = 1; v < 6; v++) (g.moveTo(x + v * 5 * k, y - 4 * k), g.lineTo(x + v * 5 * k + 5 * k, y - (8 + r() * 13) * k));
    }
  }
  g.stroke();
  g.fillStyle = "#0B0A0D";
  g.fillRect(0, floor, w, h - floor);
  g.fillStyle = "rgb(242 237 227 / .3)";
  g.fillRect(0, floor, w, 1);
  const top = g.createLinearGradient(0, 0, 0, 90 * k);
  top.addColorStop(0, "rgb(8 7 9 / .85)");
  top.addColorStop(1, "rgb(8 7 9 / 0)");
  g.fillStyle = top;
  g.fillRect(0, 0, w, 90 * k);
}
