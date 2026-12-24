import { useId, useMemo, useRef, useState, type PointerEvent } from "react";

export interface Line {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** Wash under the line. */
  area?: boolean;
}

/** Round steps for an axis: 0, 5, 10… */
export function ticks(max: number, min = 0, n = 4): number[] {
  const span = max - min || 1;
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => span / s <= n + 0.5) ?? 10 * p;
  const out: number[] = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-6; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
const FORMATS = Array.from({ length: 5 }, (_, d) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d }));
const fr = (v: number, d: number) => FORMATS[d]!.format(+v.toFixed(d) || 0);

/** A line chart that lives: axis in round numbers, crosshair with the values, names at the end of the lines. */
export function Curve({
  x,
  lines,
  height = 220,
  unit = "",
  xLabel,
  digits = 1,
  max,
  min = 0,
  summary,
  empty,
  compact = false,
}: {
  x: number[];
  lines: Line[];
  height?: number;
  unit?: string;
  xLabel: string;
  digits?: number;
  /** Fixed top of the axis (a score out of 100). */
  max?: number;
  min?: number;
  /** Read aloud in place of the drawing. */
  summary: string;
  empty: string;
  compact?: boolean;
}) {
  const W = compact ? 300 : 720;
  const H = height;
  const box = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const clip = useId();
  const L = compact ? 4 : 40;
  const R = compact ? 4 : 10;
  const T = 10;
  const B = compact ? 6 : 26;
  const n = x.length;
  const lo = Math.min(min, ...lines.map((l) => l.values.reduce((a, b) => Math.min(a, b), Infinity)));
  const seen = Math.max(...lines.map((l) => l.values.reduce((a, b) => Math.max(a, b), -Infinity)), -Infinity);
  const yTicks = ticks(max ?? Math.max(lo + 1e-3, seen * 1.06), lo, compact ? 2 : 4);
  const hi = max ?? Math.max(seen, yTicks.at(-1) ?? 1);
  const whole = x.every(Number.isInteger);
  const x0 = x[0] ?? 0;
  const x1 = Math.max(x0 + 1e-6, x[n - 1] ?? 1);
  const px = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const py = (v: number) => H - B - ((v - lo) / (hi - lo || 1)) * (H - T - B);

  const xTicks = ticks(x1, x0, 6).filter((v) => !whole || Number.isInteger(v));

  const paths = useMemo(
    () =>
      lines.map((l) => {
        // At most one point per two units of width: extremes are kept.
        const step = Math.max(1, Math.floor(n / ((W - L - R) / 1.5)));
        let d = "";
        for (let i = 0; i < n; i += step) d += `${d ? "L" : "M"}${px(x[i]!).toFixed(1)} ${py(l.values[i]!).toFixed(1)}`;
        if (n > 1 && (n - 1) % step) d += `L${px(x[n - 1]!).toFixed(1)} ${py(l.values[n - 1]!).toFixed(1)}`;
        return d;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, lines, hi, lo, H],
  );

  if (n < 2 || x[n - 1] === x[0])
    return (
      <div className="panel-quiet grid place-items-center rounded-lg px-6 text-center text-sm text-ivory-400" style={{ height: compact ? H : Math.min(H, 170) }}>
        {empty}
      </div>
    );
  const move = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const v = x0 + (((e.clientX - r.left) / r.width) * W - L) * ((x1 - x0) / (W - L - R));
    let i = 0;
    let j = n - 1;
    while (j - i > 1) {
      const m = (i + j) >> 1;
      if (x[m]! < v) i = m;
      else j = m;
    }
    setAt(v - x[i]! < x[j]! - v ? i : j);
  };
  const i = at !== null && at < n ? at : null;
  return (
    <figure className="relative">
      {lines.length > 1 && (
        <figcaption className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ivory-300">
          {lines.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-2">
              <span className="h-[3px] w-4 rounded-full" style={{ background: l.color }} aria-hidden="true" />
              {l.label}
              <span className="num text-ivory-50">{fr(l.values[i ?? n - 1]!, digits)}{unit}</span>
            </span>
          ))}
          {i !== null && <span className="num ml-auto text-ivory-400">{`${xLabel} ${fr(x[i]!, whole ? 0 : 2)}`}</span>}
        </figcaption>
      )}
      <svg ref={box} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-pan-y select-none" role="img" aria-label={summary} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <clipPath id={clip}>
          <rect x={L} y={0} width={W - L - R} height={H - B + 2} />
        </clipPath>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} stroke={v === 0 ? "#54545C" : "#26262B"} />
            {!compact && (
              <text x={L - 8} y={py(v) + 4} textAnchor="end" fontSize="12" fill="#9A958D">
                {fr(v, 2)}
              </text>
            )}
          </g>
        ))}
        {!compact &&
          xTicks.map((v) => (
            <text key={v} x={px(v)} y={H - 6} textAnchor="middle" fontSize="12" fill="#9A958D">
              {fr(v, 2)}
            </text>
          ))}
        <g clipPath={`url(#${clip})`}>
          {lines.map((l, k) => (
            <g key={l.key}>
              {l.area && <path d={`${paths[k]}L${px(x1)} ${py(Math.max(lo, 0))}L${px(x0)} ${py(Math.max(lo, 0))}Z`} fill={l.color} opacity=".11" />}
              <path d={paths[k]} fill="none" stroke={l.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ))}
        </g>
        {lines.map((l) => (
          <circle key={l.key} cx={px(x[i ?? n - 1]!)} cy={py(l.values[i ?? n - 1]!)} r="4.5" fill={l.color} stroke="#0E0E10" strokeWidth="2" />
        ))}
        {i !== null && <line x1={px(x[i]!)} x2={px(x[i]!)} y1={T} y2={H - B} stroke="#858078" strokeDasharray="2 3" />}
      </svg>
      {!compact && lines.length === 1 && <p className="sr-only">{summary}</p>}
    </figure>
  );
}
