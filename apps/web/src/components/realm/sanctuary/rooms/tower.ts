import { BLOODY, COOL, WARM, type Named, type RoomArt } from "../art";
import { flicker, halo } from "../light";
import { backWall, barrel, beams, chain, cobweb, crate, ladder, plank, post, skirting } from "../parts";
import { arch, clamp, disc, fill, hatch, hole, lerp, poly, rect, rng, shade, stroke, T, type G } from "../pen";
import type { Citadel, Lamp } from "../state";
import { closed, lantern, rubble } from "./kit";

const F = [-640, -790, -940] as const;
const X0 = 100;
const X1 = 480;

/** A lantern for each container: two rows on the middle floor, then two on the high one. */
export function hang(lamps: Lamp[]) {
  const rows = [
    { x0: 192, x1: 398 },
    { x0: 192, x1: 360 },
  ];
  // The fallen ones first: they hang where the watchman looks.
  const list = [...lamps].sort((a, b) => Number(b.bad) - Number(a.bad) || Number(b.on) - Number(a.on)).slice(0, 44);
  const low = Math.min(list.length, Math.max(14, Math.ceil(list.length / 2)));
  return list.map((lamp, i) => {
    const up = i >= low;
    const n = up ? list.length - low : low;
    const k = up ? i - low : i;
    const r = rows[up ? 1 : 0]!;
    const two = n > 9;
    const per = two ? Math.ceil(n / 2) : n;
    const col = k % per;
    const line = Math.floor(k / per);
    const size = per > 9 ? 0.72 : 0.92;
    return { lamp, x: lerp(r.x0, r.x1, per === 1 ? 0.5 : (col + (line && two ? 0.5 : 0)) / (per - (two ? 0.5 : 1))), y: (up ? -1090 : -940) + 20 + line * 40 + (col % 2) * 7, k: size, top: (up ? -1090 : -940) + 14 };
  });
}

/** A wheel with teeth; `a` turns it. */
function gear(g: G, x: number, y: number, r: number, n: number, a: number, c: string, lit: string) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const s = (Math.PI * 2) / n;
    const b = i * s;
    p.lineTo(Math.cos(b) * r, Math.sin(b) * r);
    p.lineTo(Math.cos(b + s * 0.12) * (r + 4), Math.sin(b + s * 0.12) * (r + 4));
    p.lineTo(Math.cos(b + s * 0.42) * (r + 4), Math.sin(b + s * 0.42) * (r + 4));
    p.lineTo(Math.cos(b + s * 0.55) * r, Math.sin(b + s * 0.55) * r);
  }
  p.closePath();
  const spokes = r > 12 ? 5 : 0;
  g.fillStyle = c;
  g.fill(p);
  g.strokeStyle = T.joint;
  g.lineWidth = 1.2;
  g.stroke(p);
  if (spokes) {
    for (let i = 0; i < spokes; i++) {
      const b = (i / spokes) * Math.PI * 2;
      const q = new Path2D();
      q.arc(0, 0, r * 0.76, b + 0.2, b + (Math.PI * 2) / spokes - 0.2);
      q.arc(0, 0, r * 0.32, b + (Math.PI * 2) / spokes - 0.4, b + 0.4, true);
      q.closePath();
      fill(g, q, "#161519", T.joint, 0.9);
    }
  }
  g.strokeStyle = lit;
  g.lineWidth = 0.9;
  g.stroke(disc(0, 0, r - 2));
  fill(g, disc(0, 0, Math.max(2, r * 0.16)), lit, T.joint, 0.8);
  g.restore();
}
/** The great engine: its wheels turn as fast as the machine works. */
const WHEELS = [
  [228, -676, 24, 18, 1, 0],
  [262.5, -697, 13, 10, -1.8, 0.1],
  [285, -680, 11, 9, 2, 0.2],
  [262, -661, 9, 8, -2.4, 0.3],
] as const;
function engine(g: G) {
  const [x0, x1, y0] = [192, 312, -640];
  fill(g, rect(x0, y0 - 84, x1 - x0, 84), "#262329", T.joint, 1.4);
  hatch(g, rect(x0, y0 - 84, x1 - x0, 84), [x0, y0 - 84, 120, 84], { a: 0.9, gap: 4, w: 0.8, c: "#131217" });
  for (const x of [x0 - 5, x1 - 5]) {
    post(g, x, y0 - 92, 10, 92, 3);
    fill(g, poly([x - 1, y0 - 92, x + 5, y0 - 108, x + 11, y0 - 92]), T.wood, T.joint, 1);
  }
  const top = arch(x0 + 2, y0 - 88, x1 - x0 - 4, 24, 0.2);
  fill(g, top, T.wood, T.joint, 1.2);
  fill(g, disc(252, y0 - 96, 5), T.brass, T.joint, 1);
  plank(g, x0 - 8, y0 - 92, x1 - x0 + 16, 7, 3);
  plank(g, x0 - 8, y0 - 8, x1 - x0 + 16, 8, 4);
  // A weight on its rope, which drives it all.
  stroke(g, [303, y0 - 86, 303, y0 - 34], T.bone, 1);
  fill(g, poly([298, y0 - 34, 308, y0 - 34, 310, y0 - 16, 296, y0 - 16]), T.iron, T.ironLit, 1);
}
/** Mercury: 30 to 90 degrees. */
const MERC = { x: 372, low: -660, high: -752 };
export const mercuryY = (t: number) => lerp(MERC.low, MERC.high, clamp((t - 30) / 60));
function mercury(g: G) {
  const { x, low, high } = MERC;
  const back = arch(x - 17, low + 18, 34, 128, 0.7);
  fill(g, back, T.wood, T.joint, 1.3);
  hatch(g, back, [x, high - 20, 18, 130], { a: 1.2, gap: 3.4, w: 0.7 });
  g.strokeStyle = T.woodLit;
  g.lineWidth = 0.9;
  g.stroke(arch(x - 14, low + 15, 28, 121, 0.7));
  for (let i = 0; i <= 12; i++) {
    const y = lerp(low, high, i / 12);
    stroke(g, [x + 5, y, x + (i % 2 ? 9 : 12), y], i >= 10 ? T.clothLit : T.bone, i % 2 ? 0.7 : 1.2);
  }
  stroke(g, [x, low, x, high - 4], T.joint, 8);
  stroke(g, [x, low, x, high - 4], "#22242c", 6);
  fill(g, disc(x, low + 3, 8), T.clothLit, T.joint, 1.4);
  g.fillStyle = "rgba(255,255,255,.75)";
  g.fill(disc(x - 2.6, low, 1.8));
  // Its foot.
  fill(g, poly([x - 20, -640, x - 14, -648, x + 14, -648, x + 20, -640]), T.stone, T.joint, 1);
}
function slit(g: G, x: number, y: number, w = 15, h = 58) {
  fill(g, arch(x - w / 2 - 7, y + 4, w + 14, h + 12, 0.8), T.stone, T.joint, 1.2);
  hatch(g, arch(x - w / 2 - 7, y + 4, w + 14, h + 12, 0.8), [x - w, y - h - 10, w * 2, h + 16], { a: 0.8, gap: 3, w: 0.8 });
  const p = arch(x - w / 2, y, w, h, 0.8);
  hole(g, p);
  g.strokeStyle = T.joint;
  g.lineWidth = 1.4;
  g.stroke(p);
  stroke(g, [x, y, x, y - h], T.iron, 2);
  stroke(g, [x - w / 2, y - h * 0.45, x + w / 2, y - h * 0.45], T.iron, 2);
  stroke(g, [x - w / 2 - 9, y + 4, x + w / 2 + 9, y + 4], T.stoneLit, 1.6);
}
function landing(g: G, y: number, seed: number) {
  beams(g, X0 + 14, y, X1 - X0 - 28, 58, seed);
  for (const s of [1, -1] as const) {
    const x = s > 0 ? X0 + 14 : X1 - 14;
    const p = new Path2D(`M${x} ${y + 62} L${x} ${y + 12} L${x + s * 44} ${y + 12} Q${x + s * 9} ${y + 20} ${x} ${y + 62} Z`);
    fill(g, p, T.wood, T.joint, 1.2);
  }
}

export const tower: RoomArt = {
  dim: 1,
  key: (s) => s.tower.lamps.map((l) => (l.bad ? "b" : l.on ? "1" : "0")).join(""),
  back(g, s) {
    const shut = s.tower.state === "sealed" || s.tower.state === "mute";
    backWall(g, X0, -1090, 380, 450, 23, { row: 20 });
    // The wall is round: it darkens on both sides.
    shade(g, X0, -1090, 90, 450, "left", { gap: 2.6, w: 1.6, fade: 1.12, alpha: 0.8 });
    shade(g, X1 - 90, -1090, 90, 450, "right", { gap: 2.6, w: 1.6, fade: 1.12, alpha: 0.8 });
    slit(g, 290, -818, 16, 62);
    // Under the roof, the watch: three openings on the night.
    for (const [x, w] of [[210, 34], [290, 46], [370, 34]] as const) {
      const p = arch(x - w / 2, -978, w, w > 40 ? 96 : 78, 0.8);
      fill(g, arch(x - w / 2 - 8, -974, w + 16, (w > 40 ? 96 : 78) + 14, 0.8), T.stone, T.joint, 1.3);
      hatch(g, arch(x - w / 2 - 8, -974, w + 16, (w > 40 ? 96 : 78) + 14, 0.8), [x - 40, -1090, 80, 120], { a: 0.8, gap: 3, w: 0.8 });
      hole(g, p);
      g.strokeStyle = T.joint;
      g.lineWidth = 1.5;
      g.stroke(p);
      stroke(g, [x - w / 2 - 11, -974, x + w / 2 + 11, -974], T.stoneLit, 2);
    }
    beams(g, X0, -1090, 380, 64, 9);
    lantern(g, 290, -1086, 0.95, { lit: false });
    landing(g, F[1], 4);
    landing(g, F[2], 6);
    ladder(g, 150, -640, -640 - 6, { over: 0 });
    ladder(g, 430, -640, -790, { over: 30 });
    ladder(g, 150, -790, -940, { over: 30 });
    engine(g);
    mercury(g);
    // The trap to the floor below.
    stroke(g, [138, -640, 138, -672], T.iron, 2.4);
    stroke(g, [162, -640, 162, -672], T.iron, 2.4);
    stroke(g, [138, -671, 162, -671], T.iron, 2.4);
    if (shut) {
      skirting(g, X0, -640, 380);
      closed(g, "tower", 330, 470, -780, -640);
      cobweb(g, X0, -776, 1, 60);
      return;
    }
    for (const h of hang(s.tower.lamps)) {
      chain(g, h.x, h.top, h.x, h.y);
      lantern(g, h.x, h.y, h.k, { lit: h.lamp.on && !h.lamp.bad, broken: h.lamp.bad });
    }
    // The bell of the watch, a barrel, oil.
    post(g, 418, -1010, 5, 70, 2);
    plank(g, 402, -1014, 26, 5, 3);
    barrel(g, 184, -790, 26, 32);
    crate(g, 352, -790, 30, 24, 4);
    fill(g, new Path2D("M357 -814 q-2 -12 5 -14 l0 -5 l5 0 l0 5 q7 2 5 14 Z"), T.brass, T.joint, 1);
    rubble(g, 440, 474, -640, 5, 4);
    skirting(g, X0, -640, 380);
    // A bed of straw for those who watch.
    const r = rng(5);
    for (let i = 0; i < 70; i++) {
      const x = 316 + r() * 60;
      const y = -941 - r() * 7;
      stroke(g, [x, y, x + (r() - 0.5) * 16, y + (r() - 0.5) * 5], r() > 0.5 ? "#a58f5e" : "#6f6140", 0.9);
    }
  },
  live(g, s, f) {
    if (s.tower.state !== "open" && s.tower.state !== "bare") return;
    // Idle, it breathes; at full load, it runs.
    const v = s.tower.state === "open" && s.tower.cpu !== null ? 0.16 + s.tower.cpu * 0.03 : 0.1;
    for (const [x, y, r, n, k, a] of WHEELS) gear(g, x, y, r, n, a + f.t * v * k, r > 20 ? T.brass : "#6d6a74", r > 20 ? T.brassLit : T.ironLit);
    if (s.tower.temp !== null) {
      const y = mercuryY(s.tower.temp);
      stroke(g, [MERC.x, MERC.low, MERC.x, y], T.clothLit, 3.4);
      stroke(g, [MERC.x - 1, MERC.low, MERC.x - 1, y + 1], "#ff9aa6", 0.8);
    }
    const ring = f.at("tower") === "ring";
    g.save();
    g.translate(408, -1009);
    g.rotate(ring ? Math.sin(f.t * 14) * 0.4 : 0);
    fill(g, new Path2D("M-3 0 C-8 6 -7 15 -11 20 L11 20 C7 15 8 6 3 0 Z"), T.brass, T.joint, 1.1);
    stroke(g, [-3, 3, -6, 17], T.brassLit, 1.1);
    fill(g, disc(0, 22, 2.4), T.iron);
    g.restore();
  },
  glow(g, s, f) {
    for (const h of hang(s.tower.lamps)) {
      const y = h.y + 19 * h.k;
      if (h.lamp.bad) {
        // It does not burn: it gasps, red.
        const a = Math.sin(f.t * 3 + h.x) > 0.2 ? 0.85 : 0.25;
        halo(g, h.x, y, 30, BLOODY, a);
        g.fillStyle = `rgba(215,38,61,${a})`;
        g.fill(disc(h.x, y, 2.6));
      } else if (h.lamp.on) {
        const k = flicker(f.t, h.x);
        halo(g, h.x, y, 26 * h.k * k, WARM, 0.7);
        g.fillStyle = "#ffcf8a";
        g.beginPath();
        g.moveTo(h.x, y + 4 * h.k);
        g.quadraticCurveTo(h.x - 4.6 * h.k, y, h.x + Math.sin(f.t * 3 + h.x), y - 7.4 * h.k * k);
        g.quadraticCurveTo(h.x + 4.6 * h.k, y, h.x, y + 4 * h.k);
        g.fill();
        g.fillStyle = "#fffaf0";
        g.fill(disc(h.x, y + 1, 1.3 * h.k, 2.2 * h.k));
      }
    }
    if (alarm(s)) {
      // The beacon under the roof.
      const a = 0.5 + 0.5 * Math.sin(f.t * 4);
      halo(g, 290, -1068, 90, BLOODY, 0.4 + 0.5 * a);
      g.fillStyle = `rgba(240,60,80,${0.6 + 0.4 * a})`;
      g.fill(disc(290, -1068, 4.6, 5.4));
    }
    if (s.tower.temp !== null) halo(g, MERC.x, MERC.low + 3, 26, BLOODY, 0.35);
  },
  lights(s, f) {
    const on = hang(s.tower.lamps);
    const part = (up: boolean) => {
      const l = on.filter((h) => h.y < -950 === up);
      const n = l.filter((h) => h.lamp.on && !h.lamp.bad).length;
      return { n, a: n ? 0.42 + 0.5 * clamp(n / 10) : 0 };
    };
    const [mid, top] = [part(false), part(true)];
    return [
      ...(mid.n ? [{ x: 290, y: -896, r: 210, c: WARM, a: mid.a, flame: 3 }, { x: 290, y: -720, r: 210, c: WARM, a: mid.a * 0.62, flame: 3 }] : []),
      ...(top.n ? [{ x: 280, y: -1040, r: 190, c: WARM, a: top.a, flame: 5 }] : []),
      { x: 290, y: -1010, r: 170, c: COOL, a: 0.18 + f.sky.moon * 0.3 + f.sky.day * 0.3 },
      { x: 372, y: -660, r: 70, c: BLOODY, a: 0.24 },
      ...(alarm(s) ? [{ x: 290, y: -1060, r: 240, c: BLOODY, a: 0.35 + 0.35 * Math.sin(f.t * 4) }] : []),
      { x: 250, y: -690, r: 130, c: WARM, a: 0.42, flame: 12 },
    ];
  },
  named(s): Named[] {
    return [
      ...hang(s.tower.lamps).map((h) => ({ x: h.x, y: h.y - 4, r: 15, name: h.lamp.name, say: h.lamp.bad ? "lampBad" : h.lamp.on ? "lampOn" : "lampOff" })),
      ...(s.tower.cpu !== null ? [{ x: 252, y: -756, r: 40, name: "", say: "engine", n: Math.round(s.tower.cpu), m: Math.round(s.tower.mem ?? 0) }] : []),
      ...(s.tower.temp !== null ? [{ x: 372, y: -778, r: 26, name: "", say: "mercury", n: Math.round(s.tower.temp) }] : []),
    ];
  },
};
const alarm = (s: Citadel) => s.tower.alerts > 0 || s.tower.down.length > 0;
