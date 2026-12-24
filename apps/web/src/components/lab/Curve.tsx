import { useId, useMemo, type ReactNode } from "react";
import { Said, useWalk, useWidth } from "../charts";
import { steps } from "../charts/walk";

export interface Line {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** Engraved ground under the line. */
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
export const fr = (v: number, d: number) => FORMATS[Math.min(4, d)]!.format(+v.toFixed(d) || 0);

export const LEFT = 40;
export const RIGHT = 12;
export const FOOT = 24;
/** The place nearest to a point of the axis, in a list that only grows. */
export function nearest(x: number[], v: number) {
  let i = 0;
  let j = x.length - 1;
  while (j - i > 1) {
    const m = (i + j) >> 1;
    if (x[m]! < v) i = m;
    else j = m;
  }
  return v - x[i]! < x[j]! - v ? i : j;
}
/** Horizontal marks and the figures of both axes, as on every chart of the app. */
export function Axes({ w, h, ys, xs, X, Y, digits = 2, left = LEFT, foot = FOOT }: { w: number; h: number; ys: number[]; xs: number[]; X: (v: number) => number; Y: (v: number) => number; digits?: number; left?: number; foot?: number }) {
  return (
    <>
      <g className="chart-frame">
        {ys.map((v) => (
          <g key={v}>
            <line x1={left} x2={w - RIGHT} y1={Y(v)} y2={Y(v)} className={v === 0 ? "chart-ground" : undefined} />
            <text x={left - 8} y={Y(v) + 4} textAnchor="end">
              {fr(v, digits)}
            </text>
          </g>
        ))}
      </g>
      <g className="chart-feet">
        {xs.map((v) => (
          <text key={v} x={X(v)} y={h - (foot - 18)} textAnchor="middle">
            {fr(v, digits)}
          </text>
        ))}
      </g>
    </>
  );
}
/** Level strokes, closer near the line: the ground of a curve is cut, not filled. */
function Strokes({ id, top, bottom, color }: { id: string; top: number; bottom: number; color: string }) {
  const list: ReactNode[] = [];
  for (let y = top, gap = 2.6, i = 0; y < bottom && i < 60; i++, y += gap, gap *= 1.045) {
    const f = (y - top) / Math.max(1, bottom - top);
    list.push(<rect key={i} x="0" width="100%" y={y} height={1.1 - f * 0.5} fill={color} opacity={0.62 - f * 0.44} />);
  }
  return <g clipPath={`url(#${id})`}>{list}</g>;
}

/** Several lines that grow while one watches, with the plate that says each of them under the finger. */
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
  /** Read aloud as the name of the chart. */
  summary: string;
  empty: string;
  compact?: boolean;
}) {
  const id = useId();
  const [box, w] = useWidth<HTMLDivElement>();
  const h = height;
  const left = compact ? 2 : LEFT;
  const foot = compact ? 3 : FOOT;
  const n = x.length;
  const lo = Math.min(min, ...lines.map((l) => l.values.reduce((a, b) => Math.min(a, b), Infinity)));
  const seen = Math.max(...lines.map((l) => l.values.reduce((a, b) => Math.max(a, b), -Infinity)), -Infinity);
  const hi = max ?? (lo < 0 ? Math.max(seen, lo + 1e-3) : (steps(Math.max(1e-6, seen), 4).at(-1) ?? 1));
  const ys = ticks(hi, lo, compact ? 2 : 4);
  const whole = x.every(Number.isInteger);
  const x0 = x[0] ?? 0;
  const x1 = Math.max(x0 + 1e-6, x[n - 1] ?? 1);
  const px = (v: number) => left + ((v - x0) / (x1 - x0)) * (w - left - RIGHT);
  const py = (v: number) => h - foot - ((Math.min(v, hi) - lo) / (hi - lo || 1)) * (h - foot - 10);
  const said = (i: number) => `${xLabel} ${fr(x[i] ?? 0, whole ? 0 : 2)}`;
  const { at, props } = useWalk({
    n,
    label: summary,
    say: (i) => `${said(i)}: ${lines.map((l) => `${l.label} ${fr(l.values[i] ?? 0, digits)}${unit}`).join(", ")}`,
    find: (f) => (n ? nearest(x, x0 + ((f * w - left) / Math.max(1, w - left - RIGHT)) * (x1 - x0)) : null),
  });
  const paths = useMemo(
    () =>
      lines.map((l) => {
        // At most one point per pixel and a half: extremes are kept.
        const step = Math.max(1, Math.floor(n / Math.max(1, (w - left - RIGHT) / 1.5)));
        let d = "";
        for (let i = 0; i < n; i += step) d += `${d ? "L" : "M"}${px(x[i]!).toFixed(1)} ${py(l.values[i] ?? 0).toFixed(1)}`;
        if (n > 1 && (n - 1) % step) d += `L${px(x[n - 1]!).toFixed(1)} ${py(l.values[n - 1] ?? 0).toFixed(1)}`;
        return d;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, lines, hi, lo, h, w],
  );
  if (n < 2 || x[n - 1] === x[0]) return empty === "" ? null : <EmptyChart height={compact ? h : Math.min(h, 190)}>{empty}</EmptyChart>;
  const now = at ?? n - 1;
  return (
    <figure className="relative">
      {lines.length > 1 && (
        <figcaption className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ivory-300">
          {lines.map((l) => (
            <span key={l.key} className="inline-flex items-center gap-2">
              <span className="h-[3px] w-4" style={{ background: l.color }} aria-hidden="true" />
              {l.label}
              <span className="num text-ivory-50">
                {fr(l.values[now] ?? 0, digits)}
                {unit}
              </span>
            </span>
          ))}
        </figcaption>
      )}
      <div {...props} ref={box} style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            {compact ? <g className="chart-frame"><line x1={left} x2={w - RIGHT} y1={h - foot} y2={h - foot} className="chart-ground" /></g> : <Axes w={w} h={h} ys={ys} xs={ticks(x1, x0, w < 420 ? 4 : 6).filter((v) => !whole || Number.isInteger(v))} X={px} Y={py} left={left} foot={foot} />}
            {lines.map((l, k) =>
              l.area ? (
                <g key={l.key}>
                  <clipPath id={`${id}${k}`}>
                    <path d={`${paths[k]}L${px(x1)} ${py(Math.max(lo, 0))}L${px(x0)} ${py(Math.max(lo, 0))}Z`} />
                  </clipPath>
                  <Strokes id={`${id}${k}`} top={py(l.values.reduce((a, b) => Math.max(a, b), lo))} bottom={h - foot} color={l.color} />
                </g>
              ) : null,
            )}
            {lines.map((l, k) => (
              <path key={l.key} d={paths[k]} className="chart-line" style={{ stroke: l.color, strokeWidth: 2 }} />
            ))}
            {at !== null && <line x1={px(x[at]!)} x2={px(x[at]!)} y1={4} y2={h - foot} className="chart-here" />}
            {lines.map((l) => (
              <circle key={l.key} cx={px(x[now]!)} cy={py(l.values[now] ?? 0)} r="4.5" className="chart-dot" style={{ fill: l.color }} />
            ))}
          </svg>
        )}
        {at !== null && (
          <Said x={px(x[at]!)} w={w} title={said(at)}>
            {lines.map((l) => (
              <span key={l.key} className="flex items-baseline justify-between gap-4 whitespace-nowrap">
                {lines.length > 1 && <span style={{ color: l.color }}>{l.label}</span>}
                <span className={`num ${lines.length > 1 ? "text-ivory-50" : "figure text-[1.35rem] text-ivory-50"}`}>
                  {fr(l.values[at] ?? 0, digits)}
                  {unit}
                </span>
              </span>
            ))}
          </Said>
        )}
      </div>
    </figure>
  );
}

/** Nothing to draw yet: the axes are there, only etched, with what will fill them. */
export function EmptyChart({ children, height = 170 }: { children: ReactNode; height?: number }) {
  return (
    <div className="chart-wait" style={{ height }}>
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 110C60 104 90 96 130 82s70-34 110-40 70-14 160-18" />
      </svg>
      <p>{children}</p>
    </div>
  );
}
