import { memo, useMemo } from "react";

/** A train of wheels that really mesh: same tooth everywhere, so each one turns at its own pace. */
export interface Wheel {
  id: string;
  /** Teeth. */
  n: number;
  x: number;
  y: number;
  r: number;
  /** Radians at rest, and which way it goes. */
  a: number;
  dir: 1 | -1;
}
const TOOTH = 2.3;
export const radius = (n: number) => n * TOOTH;

/** Lays the wheels one after the other to the right of the first, up and down between `top` and `low`. */
export function train(list: { id: string; n: number }[], x: number, y: number, top: number, low: number): Wheel[] {
  const out: Wheel[] = [];
  list.forEach(({ id, n }, i) => {
    const r = radius(n);
    const p = out.at(-1);
    if (!p) return void out.push({ id, n, x, y, r, a: 0, dir: 1 });
    const d = p.r + r;
    const aim = i % 2 ? top + r : low - r;
    let dy = Math.max(-d * 0.94, Math.min(d * 0.94, aim - p.y));
    const free = (dy: number) => {
      const nx = p.x + Math.sqrt(d * d - dy * dy);
      return out.slice(-4, -1).every((o) => Math.hypot(o.x - nx, o.y - (p.y + dy)) > o.r + r + 9);
    };
    for (let k = 0; k < 30 && !free(dy); k++) dy *= 0.9;
    const nx = p.x + Math.sqrt(d * d - dy * dy);
    const phi = Math.atan2(dy, nx - p.x);
    // A tooth of the one before faces a gap of this one.
    const at = ((phi - p.a) / (Math.PI * 2)) * p.n;
    const a = phi + Math.PI - ((0.5 - at) / n) * Math.PI * 2;
    out.push({ id, n, x: nx, y: p.y + dy, r, a, dir: -p.dir as 1 | -1 });
  });
  return out;
}

const f = (v: number) => v.toFixed(1);
function rim(n: number) {
  const r = radius(n);
  const s = (Math.PI * 2) / n;
  let d = "";
  for (let i = 0; i < n; i++)
    for (const [k, q] of [
      [-0.27, r - 4.4],
      [-0.14, r + 3.6],
      [0.14, r + 3.6],
      [0.27, r - 4.4],
    ] as const) d += `${d ? "L" : "M"}${f(Math.cos((i + k) * s) * q)} ${f(Math.sin((i + k) * s) * q)}`;
  return `${d}Z`;
}
/** The wheel itself. `still`: only etched. */
export const WheelArt = memo(function WheelArt({ n, tone = "iron" }: { n: number; tone?: "iron" | "brass" | "still" | "sick" }) {
  const r = radius(n);
  const art = useMemo(() => {
    const arms = r > 70 ? 7 : r > 40 ? 5 : 4;
    const [out, inn] = [r * 0.8, r * 0.27];
    let holes = "";
    for (let i = 0; i < arms; i++) {
      const s = (Math.PI * 2) / arms;
      const [g0, g1] = [0.13 * (60 / Math.max(40, r)), 0.32];
      const p = (a: number, q: number) => `${f(Math.cos(a) * q)} ${f(Math.sin(a) * q)}`;
      holes += `M${p(i * s + g0, out)}A${f(out)} ${f(out)} 0 0 1 ${p((i + 1) * s - g0, out)}L${p((i + 1) * s - g1, inn)}A${f(inn)} ${f(inn)} 0 0 0 ${p(i * s + g1, inn)}Z`;
    }
    let cut = "";
    const m = Math.round(r * 1.5);
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      cut += `M${f(Math.cos(a) * r * 0.82)} ${f(Math.sin(a) * r * 0.82)}L${f(Math.cos(a + 0.05) * (r - 6))} ${f(Math.sin(a + 0.05) * (r - 6))}`;
    }
    return { teeth: rim(n), holes, cut };
  }, [n, r]);
  const [body, line, lit] = { iron: ["#3b3a41", "#a8a39a", "#1b1a1f"], brass: ["#6d5836", "#e2cd9f", "#2b2114"], still: ["#141417", "#77747a", "#3a393f"], sick: ["#55101c", "#f0707f", "#26060c"] }[tone] as [string, string, string];
  const R = r + 5;
  return (
    <svg viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`} className="size-full overflow-visible" aria-hidden="true">
      <path d={`${art.teeth}${art.holes}`} fill={body} fillRule="evenodd" stroke="#08080a" strokeWidth="2.600" />
      <path d={art.cut} stroke={lit} strokeWidth="1" />
      <path d={`${art.teeth}${art.holes}`} fill="none" stroke={line} strokeWidth={tone === "still" ? 0.8 : 1} strokeDasharray={tone === "still" ? "3 2" : undefined} />
      <circle r={r * 0.2} fill={body} stroke={line} />
      <circle r={r * 0.09} fill="#0b0b0d" stroke={line} strokeWidth=".8" />
    </svg>
  );
});
