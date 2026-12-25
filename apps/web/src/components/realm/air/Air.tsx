import { memo, useEffect, useInsertionEffect } from "react";
import { rnd } from "../spells/ink";
import { useLife } from "../alive";
import { play, grains, type Grain } from "../stage";
import { useTouch } from "./touch";
import "./air.css";

/**
 * The air of a space, under its whole page: its own light (the CSS colour --air, that plates, rows
 * and keys take near the pointer) and its seal, engraved very large on the wall, which turns with
 * the scroll. Nothing here moves by itself.
 */
export function Air({ space = "today" }: { space?: string }) {
  const life = useLife();
  useTouch(life);
  // Before anything is measured: the light of the space goes down to every element.
  useInsertionEffect(() => {
    const d = document.documentElement.dataset;
    d.space = space;
    d.life = String(life);
  }, [space, life]);
  useEffect(() => {
    if (life === 2) return dust();
  }, [space, life]);
  return (
    <div key={space} className="air" aria-hidden="true">
      <Seal space={space} />
    </div>
  );
}

/** Motes the door has stirred: they rise for two seconds in the light of the space. */
function dust() {
  const color = `rgb(${getComputedStyle(document.documentElement).getPropertyValue("--air").trim().split(" ").join(",")})`;
  const list: Grain[] = Array.from({ length: Math.round(Math.min(46, innerWidth / 26)) }, (_, i) => {
    const all = 1.1 + rnd(i * 3.1) * 1.5;
    return { x: rnd(i * 7.7) * innerWidth, y: innerHeight * (0.45 + rnd(i * 1.9) * 0.6), vx: (rnd(i * 5.3) - 0.5) * 46, vy: -46 - rnd(i * 2.3) * 130, life: all, all, size: 0.8 + rnd(i * 9.1) * 1.7, color };
  });
  return play((g, _t, dt) => grains(g, list, dt, { fall: -14, drag: 0.5, glow: true }), 2);
}

const f = (v: number) => v.toFixed(1);
const at = (r: number, a: number) => `${f(Math.cos(a) * r)} ${f(Math.sin(a) * r)}`;
const TAU = Math.PI * 2;
/** `n` times the same cut around the centre. */
const round = (n: number, cut: (a: number, i: number) => string, from = 0) => Array.from({ length: n }, (_, i) => cut(from + (i / n) * TAU, i)).join("");
const ticks = (n: number, r: number, len: (i: number) => number) => round(n, (a, i) => `M${at(r, a)}L${at(r - len(i), a)}`);

const SEALS: Record<string, { rings: number[]; lines: string; strong: string }> = {
  // The moon and its hours.
  today: {
    rings: [470, 452, 330, 322],
    lines:
      Array.from({ length: 58 }, (_, i) => {
        const y = -314 + i * 11;
        const w = Math.sqrt(318 * 318 - y * y);
        const cut = w * (0.1 + 0.5 * Math.abs(Math.sin(i * 0.31)));
        return `M${f(-w)} ${y}H${f(-cut)}M${f(cut * 0.4)} ${y}H${f(w)}`;
      }).join("") + ticks(240, 446, (i) => (i % 5 ? 10 : 20)),
    strong: ticks(24, 446, (i) => (i % 6 ? 44 : 92)),
  },
  // Pages open around a spine.
  school: {
    rings: [470, 120, 108],
    lines: round(96, (a, i) => {
      const r = 430 - (i % 8) * 13;
      return `M${at(126, a)}Q${at(r * 0.66, a + 0.17)} ${at(r, a + 0.05)}`;
    }),
    strong: round(12, (a) => `M${at(126, a)}Q${at(300, a + 0.2)} ${at(456, a + 0.05)}Q${at(330, a - 0.02)} ${at(126, a + 0.13)}Z`),
  },
  // The door of the vault: its bolts, its wheel.
  money: {
    rings: [470, 440, 300, 288, 92, 74],
    lines: ticks(180, 436, () => 26) + round(12, (a) => `M${at(410, a - 0.035)}L${at(312, a - 0.035)}M${at(410, a + 0.035)}L${at(312, a + 0.035)}`),
    strong: round(12, (a) => `M${at(428, a - 0.06)}L${at(428, a + 0.06)}L${at(396, a + 0.06)}L${at(396, a - 0.06)}Z`) + round(5, (a) => `M${at(92, a - 0.16)}L${at(262, a - 0.05)}M${at(92, a + 0.16)}L${at(262, a + 0.05)}M${at(262, a - 0.05)}A15 15 0 1 1 ${at(262, a + 0.05)}`),
  },
  // A wheel of flames.
  forge: {
    rings: [210, 196, 60],
    lines: round(72, (a, i) => `M${at(214, a)}Q${at(290, a + 0.12)} ${at(330 + rnd(i * 4.3) * 90, a - 0.03)}`) + ticks(72, 192, (i) => (i % 3 ? 18 : 60)),
    strong: round(16, (a, i) => {
      const r = i % 2 ? 400 : 470;
      return `M${at(214, a)}C${at(300, a + 0.24)} ${at(340, a - 0.12)} ${at(r, a + 0.07)}C${at(350, a + 0.02)} ${at(310, a + 0.42)} ${at(214, a + 0.38)}`;
    }),
  },
  // Two wheels, one in the other.
  server: {
    rings: [390, 372, 150, 134, 48],
    lines: ticks(120, 366, (i) => (i % 5 ? 9 : 22)) + round(48, (a) => `M${at(150, a)}L${at(168, a + 0.06)}`),
    strong: `M${round(36, (a) => `${at(410, a)}L${at(464, a + 0.03)}L${at(464, a + 0.085)}L${at(410, a + 0.115)}L`).slice(0, -1)}Z` + round(6, (a) => `M${at(150, a - 0.13)}L${at(372, a - 0.05)}M${at(150, a + 0.13)}L${at(372, a + 0.05)}`),
  },
  // The chart of the sky.
  lab: {
    rings: [470, 456, 350, 240, 130],
    lines: ticks(180, 452, (i) => (i % 5 ? 8 : 18)) + round(12, (a) => `M${at(130, a)}L${at(452, a)}`) + `M-352 0A352 150 24 1 0 352 0A352 150 24 1 0 -352 0M-300 0A300 210 -38 1 0 300 0A300 210 -38 1 0 -300 0`,
    strong: Array.from({ length: 7 }, (_, k) => {
      const c = Array.from({ length: 4 }, (_, i) => at(170 + rnd(k * 11 + i * 3.7) * 260, (k / 7) * TAU + i * 0.17 + rnd(k + i) * 0.2));
      return `M${c.join("L")}${c.map((p) => `M${p}m-7 0h14m-7 -7v14`).join("")}`;
    }).join(""),
  },
  // The great window.
  rpg: {
    rings: [470, 452, 300, 116, 100],
    lines: round(12, (a) => `M${at(116, a)}L${at(452, a)}`) + round(48, (a) => `M${at(452, a)}Q${at(420, a + 0.066)} ${at(452, a + 0.131)}`),
    strong: round(12, (a) => `M${at(116, a)}C${at(210, a - 0.2)} ${at(290, a - 0.24)} ${at(300, a)}C${at(290, a + 0.24)} ${at(210, a + 0.2)} ${at(116, a)}`) + round(12, (a) => `M${at(382, a)}m-46 0a46 46 0 1 0 92 0a46 46 0 1 0 -92 0`, TAU / 24) + round(6, (a) => `M${at(20, a)}Q${at(80, a - 0.5)} ${at(98, a)}Q${at(80, a + 0.5)} ${at(20, a)}`),
  },
};

const Seal = memo(function Seal({ space }: { space: string }) {
  const s = SEALS[space] ?? SEALS.today!;
  return (
    <svg viewBox="-480 -480 960 960" className="air-seal" fill="none" stroke="currentColor">
      {s.rings.map((r) => (
        <circle key={r} r={r} strokeWidth="1.500" />
      ))}
      <path d={s.lines} strokeWidth="1" opacity=".6" />
      <path d={s.strong} strokeWidth="2.200" strokeLinejoin="round" />
    </svg>
  );
});
