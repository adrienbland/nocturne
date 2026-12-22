import { useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";

/** Small charts drawn by hand: one series, a hairline grid, the value under the pointer. */

export interface Point {
  label: string;
  value: number;
}

/** The highest clean number above `max`, for the top of the axis. */
export const niceMax = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return [1, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((v) => v >= max) ?? max;
};

export function LineChart({ points, unit, label, height = 180, dots = false }: { points: Point[]; unit: string; label: string; height?: number; dots?: boolean }) {
  const id = useId();
  const box = useRef<SVGSVGElement>(null);
  const [at, setAt] = useState<number | null>(null);
  // Drawn at its real width: the figures keep their size on a phone and on a wide screen.
  const [W, setW] = useState(640);
  const empty = !points.length;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    o.observe(el);
    return () => o.disconnect();
  }, [empty]);
  if (empty) return null;
  const H = height;
  const [l, r, t, b] = [34, 12, 14, 22];
  const top = niceMax(Math.max(...points.map((p) => p.value), 1));
  const x = (i: number) => (points.length === 1 ? (l + W - r) / 2 : l + (i * (W - l - r)) / (points.length - 1));
  const y = (v: number) => H - b - (v / top) * (H - t - b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const move = (e: PointerEvent) => {
    const q = box.current!.getBoundingClientRect();
    const px = ((e.clientX - q.left) / q.width) * W;
    setAt(Math.min(points.length - 1, Math.max(0, Math.round(((px - l) / Math.max(1, W - l - r)) * (points.length - 1)))));
  };
  const shown = at ?? points.length - 1;
  const p = points[Math.min(shown, points.length - 1)]!;
  const px = x(Math.min(shown, points.length - 1));
  return (
    <figure>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        style={{ height: H }}
        className="num block w-full touch-pan-y"
        role="img"
        aria-label={label}
        tabIndex={0}
        onPointerMove={move}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (d) (e.preventDefault(), setAt(Math.min(points.length - 1, Math.max(0, shown + d))));
        }}
      >
        <defs>
          <clipPath id={id}>
            <rect x={l} y="0" width={W - l - r + 6} height={H} />
          </clipPath>
        </defs>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="#26262B" />
            <text x={l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#9A958D">
              {Math.round(v)}
            </text>
          </g>
        ))}
        <text x={l} y={H - 4} fontSize="12" fill="#9A958D">
          {points[0]!.label}
        </text>
        {points.length > 1 && (
          <text x={W - r} y={H - 4} textAnchor="end" fontSize="12" fill="#9A958D">
            {points[points.length - 1]!.label}
          </text>
        )}
        <path d={line} fill="none" stroke="#E6DFD1" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${id})`} />
        {dots && points.length <= 45 && points.map((q, i) => <circle key={i} cx={x(i)} cy={y(q.value)} r="2.5" fill="#E6DFD1" />)}
        {at !== null && <line x1={px} x2={px} y1={t} y2={H - b} stroke="#54545C" />}
        <circle cx={px} cy={y(p.value)} r="5" fill="#D7263D" stroke="#0E0E10" strokeWidth="2" />
      </svg>
      <figcaption className="num mt-1 flex justify-end gap-2.5 text-[13px] text-ivory-400">
        <span>{p.label}</span>
        <span className="text-ivory-100">
          {Math.round(p.value)} {unit}
        </span>
      </figcaption>
    </figure>
  );
}

/** Columns from one baseline; the value of the highest and of the one under the pointer. */
export function Columns({ points, label, height = 130, unit }: { points: Point[]; label: string; height?: number; unit: string }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...points.map((p) => p.value));
  const max = points.findIndex((p) => p.value === top);
  const named = at ?? (points[max] ? max : 0);
  return (
    <figure aria-label={label}>
      <div className="flex items-end gap-[3px] border-b border-ink-600" style={{ height }} onPointerLeave={() => setAt(null)}>
        {points.map((p, i) => (
          <div key={i} className="group relative flex h-full min-w-0 flex-1 items-end justify-center" onPointerEnter={() => setAt(i)} title={`${p.label} : ${p.value} ${unit}`}>
            {p.value > 0 && i === named && <span className="num absolute text-xs text-ivory-100" style={{ bottom: `calc(${(p.value / top) * 82}% + 4px)` }}>{p.value}</span>}
            <span className={`w-full max-w-6 rounded-t-[4px] ${i === at ? "bg-ivory-50" : i === 0 ? "bg-crimson-500" : "bg-ivory-300/70"}`} style={{ height: `${(p.value / top) * 82}%`, minHeight: p.value ? 3 : 0 }} />
          </div>
        ))}
      </div>
      <figcaption className="num mt-1.5 flex justify-between text-xs text-ivory-500">
        <span>{points[0]?.label}</span>
        <span>{at !== null ? points[at]!.label : points[points.length - 1]?.label}</span>
      </figcaption>
    </figure>
  );
}
