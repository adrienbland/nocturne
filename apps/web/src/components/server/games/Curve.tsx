import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { niceMax } from "../../learn/charts";

export interface Spot {
  at: number;
  v: number | null;
}
/** One quantity over time: a line that breaks where the server was off, the value under the pointer. */
export function Curve({ spots, from, to, label, fmt, top, height = 132, step }: { spots: Spot[]; from: number; to: number; label: string; fmt: (v: number) => string; top?: number; height?: number; step: number }) {
  const box = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(480);
  const [near, setNear] = useState<number | null>(null);
  useLayoutEffect(() => {
    const o = new ResizeObserver(() => setW(Math.max(160, box.current?.clientWidth ?? 0)));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const known = useMemo(() => spots.filter((s): s is { at: number; v: number } => s.v !== null), [spots]);
  const max = Math.max(top ?? 0, ...known.map((s) => s.v), 1);
  const ceil = top && max <= top ? top : niceMax(max);
  const [H, b] = [height, 18];
  const x = (at: number) => ((at - from) / Math.max(1, to - from)) * W;
  const y = (v: number) => H - b - (v / ceil) * (H - b - 8);
  const { line, area } = useMemo(() => {
    let [line, area] = ["", ""];
    let start = 0;
    known.forEach((s, i) => {
      const fresh = !i || s.at - known[i - 1]!.at > step * 2.5;
      if (fresh) start = s.at;
      line += `${fresh ? "M" : "L"}${x(s.at).toFixed(1)} ${y(s.v).toFixed(1)}`;
      const last = !known[i + 1] || known[i + 1]!.at - s.at > step * 2.5;
      area += `${fresh ? `M${x(s.at).toFixed(1)} ${H - b}L` : "L"}${x(s.at).toFixed(1)} ${y(s.v).toFixed(1)}${last ? `L${x(s.at).toFixed(1)} ${H - b}L${x(start).toFixed(1)} ${H - b}Z` : ""}`;
    });
    return { line, area };
  }, [known, W, ceil, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (e: PointerEvent) => {
    if (!known.length) return;
    const r = box.current!.getBoundingClientRect();
    const at = from + ((e.clientX - r.left) / r.width) * (to - from);
    setNear(known.reduce((best, s, i) => (Math.abs(s.at - at) < Math.abs(known[best]!.at - at) ? i : best), 0));
  };
  const far = to - from > 26 * 3_600_000;
  const when = (at: number) => new Date(at).toLocaleString(undefined, far ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : to - from < 600_000 ? { hour: "2-digit", minute: "2-digit", second: "2-digit" } : { hour: "2-digit", minute: "2-digit" });
  const s = near !== null ? known[near] : undefined;
  const now = known.at(-1);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-[13px] text-ivory-400">
        <span>{label}</span>
        <span className="num text-ivory-100">
          {s ? <span className="mr-2 text-ivory-400">{when(s.at)}</span> : null}
          {s ? fmt(s.v) : now ? fmt(now.v) : "–"}
        </span>
      </figcaption>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        style={{ height: H }}
        className="num block w-full touch-pan-y"
        role="img"
        tabIndex={0}
        aria-label={`${label} : ${now ? fmt(now.v) : "–"}`}
        onPointerMove={move}
        onPointerLeave={() => setNear(null)}
        onBlur={() => setNear(null)}
        onKeyDown={(e) => {
          const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (d && known.length) (e.preventDefault(), setNear(Math.min(known.length - 1, Math.max(0, (near ?? known.length - 1) + d))));
        }}
      >
        <line x1="0" x2={W} y1={y(ceil)} y2={y(ceil)} stroke="#26262B" />
        <line x1="0" x2={W} y1={y(ceil / 2)} y2={y(ceil / 2)} stroke="#1D1D21" />
        <line x1="0" x2={W} y1={H - b} y2={H - b} stroke="#3F3F46" />
        <text x="0" y={y(ceil) + 13} fontSize="11" fill="#7C7870">
          {fmt(ceil)}
        </text>
        <path d={area} fill="#E6DFD1" opacity=".08" />
        <path d={line} fill="none" stroke="#E6DFD1" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
        <text x="0" y={H - 3} fontSize="11" fill="#7C7870">
          {when(from)}
        </text>
        <text x={W} y={H - 3} textAnchor="end" fontSize="11" fill="#7C7870">
          {when(to)}
        </text>
        {s && (
          <>
            <line x1={x(s.at)} x2={x(s.at)} y1="8" y2={H - b} stroke="#54545C" />
            <circle cx={x(s.at)} cy={y(s.v)} r="4.5" fill="#D7263D" stroke="#0E0E10" strokeWidth="2" />
          </>
        )}
      </svg>
    </figure>
  );
}
