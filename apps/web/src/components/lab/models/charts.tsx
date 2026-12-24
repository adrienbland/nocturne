import { useId, useMemo, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { Said, useWidth as useSize } from "../../charts";
import { ticks } from "../Curve";
import { fr } from "./api";

/** The drawings of the models page. They are measured in real pixels, so their words stay readable on a phone. */

export const INK = { main: "#D7263D", test: "#5FA98C", plain: "#E6DFD1", warm: "#E0912F", grid: "#26262B", axis: "#54545C", word: "#9A958D", back: "#0E0E10" };

/** The width of the box, a sensible one until it is measured. */
export function useWidth(start = 640) {
  const [box, w] = useSize<HTMLDivElement>();
  return [box, w ? Math.max(200, Math.round(w)) : start] as const;
}

/** A drawing, and the same thing in figures for whoever prefers them. */
export function Chart({ children, head, rows, className = "" }: { children: ReactNode; head: string[]; rows: () => (string | number)[][]; className?: string }) {
  const t = useT();
  const [table, setTable] = useState(false);
  return (
    <div className={`relative min-w-0 ${className}`}>
      {table ? (
        <div className="max-h-80 overflow-auto rounded-lg border border-ivory-100/10">
          <table className="num w-full text-[13.5px]">
            <thead className="sticky top-0 bg-ink-900 text-left text-ivory-400">
              <tr>
                {head.map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows().map((r, i) => (
                <tr key={i} className="border-t border-ivory-100/[.07] text-ivory-200">
                  {r.map((c, j) => (
                    <td key={j} className="break-words px-3 py-1.5">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
      <button className="mt-1 min-h-10 text-[13px] text-ivory-400 underline decoration-ivory-100/25 underline-offset-4 hover:text-ivory-100" onClick={() => setTable(!table)}>
        {t(table ? "md.ch.draw" : "md.ch.table")}
      </button>
    </div>
  );
}

export interface Series {
  key: string;
  label: string;
  color: string;
  /** [x, y], in the order of x. */
  points: [number, number][];
  dash?: string;
}
/** The nearest point of a series, or null when it does not reach that far. */
function at(points: [number, number][], x: number, reach: number): [number, number] | null {
  let [i, j] = [0, points.length - 1];
  if (j < 0) return null;
  while (j - i > 1) {
    const m = (i + j) >> 1;
    if (points[m]![0] < x) i = m;
    else j = m;
  }
  const p = x - points[i]![0] < points[j]![0] - x ? points[i]! : points[j]!;
  return Math.abs(p[0] - x) <= reach ? p : null;
}

/** Lines over time or over steps, a band of what is likely, a ceiling; the pointer or the arrows read them. */
export function Lines({
  series,
  band,
  mark,
  height = 260,
  unit = "",
  digits = 1,
  xText,
  xTicks,
  min,
  max,
  label,
  hover,
  onHover,
  bare = false,
}: {
  series: Series[];
  /** x, low, high. */
  band?: [number, number, number][];
  /** A horizontal line that means something. */
  mark?: { y: number; text: string; color?: string } | null;
  height?: number;
  unit?: string;
  digits?: number;
  xText: (x: number) => string;
  xTicks?: number[];
  min?: number;
  max?: number;
  label: string;
  /** Shared between several drawings. */
  hover?: number | null;
  onHover?: (x: number | null) => void;
  /** Without legend. */
  bare?: boolean;
}) {
  const id = useId();
  const [box, W] = useWidth();
  const [own, setOwn] = useState<number | null>(null);
  const x = hover !== undefined ? hover : own;
  const setX = onHover ?? setOwn;
  const all = series.flatMap((s) => s.points);
  const xs = [...all.map((p) => p[0]), ...(band ?? []).map((b) => b[0])];
  const ys = [...all.map((p) => p[1]), ...(band ?? []).flatMap((b) => [b[1], b[2]])];
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const low = Math.min(...ys);
  const high = Math.max(...ys);
  // The ceiling is only drawn when it is within sight: far away, it would flatten everything.
  const near = mark && mark.y <= high + (high - Math.min(low, 0)) * 1.2 && mark.y >= low - (high - low) ? mark : null;
  const lo = min ?? Math.min(low, near?.y ?? low);
  const top = max ?? Math.max(high, near?.y ?? high);
  const y0 = lo - (min === undefined ? (top - lo) * 0.08 : 0);
  const y1 = top + (max === undefined ? (top - lo || 1) * 0.08 : 0);
  const yT = ticks(y1, y0, height < 150 ? 2 : 4);
  const L = Math.max(30, Math.max(...yT.map((v) => fr(v, 2).length)) * 7.5 + 12);
  const [R, T, B] = [12, 10, 26];
  const px = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
  const py = (v: number) => height - B - ((v - y0) / (y1 - y0 || 1)) * (height - T - B);
  const paths = useMemo(() => series.map((s) => s.points.map((p, i) => `${i ? "L" : "M"}${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join("")), [series, W, y0, y1, x0, x1, height]);
  if (all.length < 2) return <div ref={box} className="h-24" />;
  const reach = (x1 - x0) / 30;
  // As many dates as fit side by side, the first and the last hugging the edges.
  const word = Math.max(xText(x0).length, xText(x1).length) * 6.4 + 18;
  const room = Math.max(1, Math.floor((W - L - R) / word - 1));
  const xT = xTicks ?? Array.from({ length: room + 1 }, (_, i) => x0 + ((x1 - x0) * i) / room);
  const read = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setX(Math.max(x0, Math.min(x1, x0 + ((e.clientX - r.left - L) / (W - L - R)) * (x1 - x0))));
  };
  const step = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Escape") setX(null);
    if (!d) return;
    e.preventDefault();
    setX(Math.max(x0, Math.min(x1, (x ?? x1) + (d * (x1 - x0)) / 40)));
  };
  const seen = x === null ? [] : series.map((s) => ({ s, p: at(s.points, x, reach) })).filter((r) => r.p);
  const b = x !== null && band?.length ? band.reduce((a, c) => (Math.abs(c[0] - x) < Math.abs(a[0] - x) ? c : a)) : null;
  const inBand = b && x !== null && Math.abs(b[0] - x) <= reach ? b : null;
  return (
    <div ref={box} className="min-w-0">
      {!bare && series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ivory-300">
          {series.map((s) => (
            <li key={s.key} className="inline-flex items-center gap-2">
              <svg width="18" height="4" aria-hidden="true">
                <line x1="0" x2="18" y1="2" y2="2" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} />
              </svg>
              {s.label}
              {(() => {
                const p = x === null ? s.points.at(-1) : at(s.points, x, reach);
                return p && <b className="num font-semibold text-ivory-50">{`${fr(p[1], digits)}${unit && ` ${unit}`}`}</b>;
              })()}
            </li>
          ))}
        </ul>
      )}
      <div className="chart">
        <svg width={W} height={height} className="block touch-pan-y select-none rounded" role="img" aria-label={label} tabIndex={0} onPointerMove={read} onPointerDown={read} onPointerLeave={() => setX(null)} onKeyDown={step} onBlur={() => setX(null)}>
          <g className="chart-frame">
            {yT.map((v) => (
              <g key={v}>
                <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} />
                <text x={L - 8} y={py(v) + 4} textAnchor="end">
                  {fr(v, 2)}
                </text>
              </g>
            ))}
            <line x1={L} x2={W - R} y1={height - B} y2={height - B} className="chart-ground" />
          </g>
          {xT.map((v, i) => (
            <text key={i} x={px(v)} y={height - 7} textAnchor={i === 0 ? "start" : i === xT.length - 1 ? "end" : "middle"}>
              {xText(v)}
            </text>
          ))}
          {band && band.length > 1 && (
            <>
              {/* what is likely is hatched, never filled */}
              <pattern id={`${id}h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                <rect width="1.300" height="5" fill={INK.main} opacity=".72" />
              </pattern>
              <path d={`${band.map((p, i) => `${i ? "L" : "M"}${px(p[0]).toFixed(1)} ${py(p[2]).toFixed(1)}`).join("")}${[...band].reverse().map((p) => `L${px(p[0]).toFixed(1)} ${py(p[1]).toFixed(1)}`).join("")}Z`} fill={`url(#${id}h)`} stroke={INK.main} strokeOpacity=".5" />
            </>
          )}
          {series.length === 1 && (
            <>
              <pattern id={`${id}g`} width="8" height="4" patternUnits="userSpaceOnUse">
                <rect width="8" height="1" fill={series[0]!.color} />
              </pattern>
              <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity=".5" />
                <stop offset="1" stopColor="#fff" stopOpacity=".06" />
              </linearGradient>
              <mask id={`${id}m`}>
                <path d={`${paths[0]}L${px(series[0]!.points.at(-1)![0])} ${height - B}L${px(series[0]!.points[0]![0])} ${height - B}Z`} fill={`url(#${id}f)`} />
              </mask>
              <rect x={L} y={T} width={Math.max(0, W - L - R)} height={height - T - B} fill={`url(#${id}g)`} mask={`url(#${id}m)`} />
            </>
          )}
          {near && (
            <g>
              <line x1={L} x2={W - R} y1={py(near.y)} y2={py(near.y)} stroke={near.color ?? INK.warm} strokeWidth="1.500" strokeDasharray="5 4" />
              <text x={W - R} y={py(near.y) - 6 < T + 20 ? py(near.y) + 16 : py(near.y) - 6} textAnchor="end" style={{ fill: "#E6DFD1", fontWeight: 600 }}>
                {near.text}
              </text>
            </g>
          )}
          {series.map((s, i) => (
            <path key={s.key} d={paths[i]} className="chart-line" style={{ stroke: s.color, strokeWidth: 2, strokeDasharray: s.dash }} />
          ))}
          {x !== null && <line x1={px(x)} x2={px(x)} y1={T} y2={height - B} className="chart-here" />}
          {(x === null ? series.map((s) => ({ s, p: s.points.at(-1) ?? null })).filter((r) => r.p) : seen).map(({ s, p }) => (
            <circle key={s.key} cx={px(p![0])} cy={py(p![1])} r="4.500" className="chart-dot" style={{ fill: s.color }} />
          ))}
        </svg>
        {x !== null && (seen.length > 0 || inBand) && (
          <Said x={px(x)} w={W} title={xText(seen[0]?.p?.[0] ?? inBand![0])}>
            {seen.map(({ s, p }) => (
              <span key={s.key} className="flex items-baseline justify-between gap-4 whitespace-nowrap">
                {series.length > 1 && <span className="text-ivory-300">{s.label}</span>}
                <span className={`num text-ivory-50 ${series.length > 1 ? "" : "figure text-[1.35rem]"}`}>{`${fr(p![1], digits)}${unit && ` ${unit}`}`}</span>
              </span>
            ))}
            {inBand && <span className="num block whitespace-nowrap text-ivory-300">{`${fr(inBand[1], digits)} – ${fr(inBand[2], digits)}${unit && ` ${unit}`}`}</span>}
          </Said>
        )}
      </div>
    </div>
  );
}

export interface Dot {
  x: number;
  y: number;
  color: string;
  r?: number;
  title: string;
  /** Hollow: seen, but nothing special. */
  hollow?: boolean;
  /** Shines out of the others. */
  star?: boolean;
}
/** Points to walk over: the nearest one says its name. */
export function Dots({ dots, height = 300, label, axes, diagonal = false, legend, pick, onPick }: { dots: Dot[]; height?: number; label: string; axes?: { x: string; y: string; max: number; min?: number; unit?: string }; diagonal?: boolean; legend?: { label: string; color: string; hollow?: boolean }[]; pick?: number | null; onPick?: (i: number) => void }) {
  const [box, W] = useWidth();
  const [on, setOn] = useState<number | null>(null);
  const [L, R, T, B] = axes ? [44, 12, 10, 40] : [12, 12, 12, 12];
  const [lx, hx] = axes ? [axes.min ?? 0, axes.max] : [Math.min(...dots.map((d) => d.x)), Math.max(...dots.map((d) => d.x))];
  const [ly, hy] = axes ? [axes.min ?? 0, axes.max] : [Math.min(...dots.map((d) => d.y)), Math.max(...dots.map((d) => d.y))];
  const px = (v: number) => L + ((v - lx) / (hx - lx || 1)) * (W - L - R);
  const py = (v: number) => height - B - ((v - ly) / (hy - ly || 1)) * (height - T - B);
  const marks = useMemo(() => dots.map((d, i) => d.star ? (
          <path key={i} d="M0-10 2-2 10 0 2 2 0 10-2 2-10 0-2-2Z" transform={`translate(${px(d.x)} ${py(d.y)}) scale(${(d.r ?? 4) / 5})`} fill={d.color} stroke={INK.back} strokeWidth=".6" />
        ) : (
          <circle key={i} cx={px(d.x)} cy={py(d.y)} r={d.r ?? 4} fill={d.hollow ? "none" : d.color} stroke={d.hollow ? d.color : INK.back} strokeWidth={d.hollow ? 1.2 : 1} />
        )), [dots, W, height]);
  const near = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
    let [best, d2] = [-1, 26 * 26];
    dots.forEach((d, i) => {
      const v = (px(d.x) - mx) ** 2 + (py(d.y) - my) ** 2;
      if (v < d2) ((d2 = v), (best = i));
    });
    setOn(best < 0 ? null : best);
    return best;
  };
  const shown = on ?? pick ?? null;
  const d = shown !== null ? dots[shown] : undefined;
  const grid = axes ? ticks(hx, lx, 4) : [];
  return (
    <div ref={box} className="min-w-0">
      {legend && (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ivory-300">
          {legend.map((l) => (
            <li key={l.label} className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={l.hollow ? { border: `1.5px solid ${l.color}` } : { background: l.color }} aria-hidden="true" />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      <div className="chart">
        <svg width={W} height={height} className={`block touch-pan-y select-none ${onPick ? "cursor-pointer" : ""}`} role="img" aria-label={label} onPointerMove={near} onPointerDown={(e) => ((i) => i >= 0 && onPick?.(i))(near(e))} onPointerLeave={() => setOn(null)}>
          {axes && (
            <g className="chart-frame">
              {grid.map((v) => (
                <g key={v}>
                  <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} />
                  <text x={L - 8} y={py(v) + 4} textAnchor="end">
                    {fr(v, 1)}
                  </text>
                  <text x={px(v)} y={height - 22} textAnchor="middle">
                    {fr(v, 1)}
                  </text>
                </g>
              ))}
              <text x={W - R} y={height - 5} textAnchor="end">
                {axes.x}
              </text>
              <text x={L + 4} y={T + 17}>
                {axes.y}
              </text>
            </g>
          )}
          {diagonal && <line x1={px(lx)} y1={py(lx)} x2={px(hx)} y2={py(hx)} stroke={INK.axis} strokeWidth="1.5" strokeDasharray="5 4" />}
          {marks}
          {d && <circle cx={px(d.x)} cy={py(d.y)} r={(d.r ?? 4) + 4} fill="none" stroke="#F2EDE3" strokeWidth="2" />}
        </svg>
        {d && (
          <Said x={px(d.x)} w={W} top={Math.max(0, py(d.y) - 44)} title={<span className="block max-w-[16rem] whitespace-normal text-ivory-50">{d.title}</span>}>
            {null}
          </Said>
        )}
      </div>
    </div>
  );
}

/** Lying rules with their figure at the end: the longest gives the scale, or `max`. */
export function Bars({ rows, max, text, wide = "9rem" }: { rows: { key: string; label: ReactNode; value: number; color?: string; note?: string }[]; max?: number; text: (v: number) => string; wide?: string }) {
  const top = max ?? Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9);
  return (
    <ul className="grid gap-1">
      {rows.map((r, i) => (
        <li key={r.key} className="mdl-bar num" style={{ gridTemplateColumns: `minmax(0,min(${wide},44%)) minmax(0,1fr) auto` }} title={r.note}>
          <span className="truncate text-ivory-200">{r.label}</span>
          <span className="mdl-bar-rule">
            <span style={{ width: `${Math.max(0.6, (Math.abs(r.value) / top) * 100)}%`, "--ink": r.color ?? INK.plain, animationDelay: `${i * 60}ms` } as CSSProperties} />
          </span>
          <span className="min-w-[3.2rem] text-right font-semibold text-ivory-50">{text(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Right answers in rows, what was said in columns. The wider the lens, the more often; the diagonal is what went well. */
export function Matrix({ labels, matrix, say, right, said }: { labels: string[]; matrix: number[][]; say: (a: string, b: string, n: number) => string; right: string; said: string }) {
  const t = useT();
  const [box, W] = useWidth();
  const [on, setOn] = useState<[number, number] | null>(null);
  // Many labels: the busiest ones, and the rest together.
  const most = W < 480 ? 7 : 12;
  const { names, cells } = useMemo(() => {
    const sums = labels.map((_, i) => matrix[i]!.reduce((a, b) => a + b, 0));
    const order = labels.map((_, i) => i).sort((a, b) => sums[b]! - sums[a]!);
    if (labels.length <= most) return { names: order.map((i) => labels[i]!), cells: order.map((i) => order.map((j) => matrix[i]![j]!)) };
    const kept = order.slice(0, most - 1);
    const rest = order.slice(most - 1);
    const line = (get: (j: number) => number) => [...kept.map(get), rest.reduce((s, j) => s + get(j), 0)];
    return { names: [...kept.map((i) => labels[i]!), t("md.ch.others")], cells: [...kept.map((i) => line((j) => matrix[i]![j]!)), line((j) => rest.reduce((s, i) => s + matrix[i]![j]!, 0))] };
  }, [labels, matrix, most, t]);
  const n = names.length;
  const side = Math.min(170, Math.max(74, W * 0.27));
  const size = Math.min(56, (W - side - 4) / n);
  const top = Math.max(...cells.flat(), 1);
  const cell = on && cells[on[0]]?.[on[1]] !== undefined ? on : null;
  return (
    <div ref={box} className="min-w-0">
      <svg width={side + size * n + 4} height={size * n + 74} className="block max-w-full" role="img" aria-label={`${right}, ${said}`} onPointerLeave={() => setOn(null)}>
        {cells.map((row, i) => (
          <g key={i}>
            <text x={side - 8} y={i * size + size / 2 + 4} textAnchor="end" fontSize="12.5" fill={cell?.[0] === i ? "#F2EDE3" : "#B5B0A8"}>
              {names[i]!.length > side / 7.6 ? `${names[i]!.slice(0, Math.floor(side / 7.6) - 1)}…` : names[i]}
            </text>
            {row.map((v, j) => {
              const k = Math.max(2, (size / 2 - 1.5) * Math.sqrt(v / top) ** 0.7);
              return (
                <g key={j} onPointerEnter={() => setOn([i, j])} onPointerDown={() => setOn([i, j])}>
                  <rect x={side + j * size} y={i * size} width={size} height={size} fill={cell && (cell[0] === i || cell[1] === j) ? "rgb(190 212 255 / .07)" : "transparent"} stroke="rgb(190 212 255 / .1)" />
                  {v > 0 && <circle cx={side + (j + 0.5) * size} cy={(i + 0.5) * size} r={k} fill={i === j ? INK.test : INK.main} stroke={cell?.[0] === i && cell[1] === j ? "#F2EDE3" : i === j ? "#a6d6c2" : "#f3788a"} strokeWidth={cell?.[0] === i && cell[1] === j ? 2 : 1} />}
                  {v > 0 && k > 9 && (
                    <text x={side + (j + 0.5) * size} y={(i + 0.5) * size + 4} textAnchor="middle" style={{ fill: i === j ? "#0b1a14" : "#fff", fontWeight: 700, fontSize: Math.min(13, k * 0.85) }}>
                      {v}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
        {names.map((l, j) => (
          <text key={j} transform={`translate(${side + j * size + size / 2 + 4} ${size * n + 8}) rotate(-38)`} textAnchor="end" fontSize="12" fill={cell?.[1] === j ? "#F2EDE3" : "#B5B0A8"}>
            {l.length > 12 ? `${l.slice(0, 11)}…` : l}
          </text>
        ))}
      </svg>
      <p className="num min-h-[1.5em] text-[13.5px] text-ivory-300" aria-live="polite">
        {cell ? say(names[cell[0]]!, names[cell[1]]!, cells[cell[0]]![cell[1]]!) : ""}
      </p>
    </div>
  );
}
