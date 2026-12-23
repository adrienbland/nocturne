import { useQuery } from "@tanstack/react-query";
import type { ContainerUsage } from "@nocturne/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Segmented, Skeleton } from "../../ui";
import { bytes } from "../admin";

/** Processor and memory over time: two charts, one scale each, the same hours under each other. */

const HOURS = [1, 24, 168] as const;

export function Usage({ name, limit }: { name: string; limit: number | null }) {
  const t = useT();
  const [hours, setHours] = useState<number>(24);
  const q = useQuery({ queryKey: ["container-usage", name, hours], queryFn: () => api<ContainerUsage>(`/api/server/docker/containers/${name}/usage?hours=${hours}`), refetchInterval: 60_000, placeholderData: (d) => d });
  if (!q.data) return <Skeleton className="h-64" />;
  const { points, step, from, to } = q.data;
  const pct = (v: number) => `${(v * 100).toLocaleString(undefined, { maximumFractionDigits: v < 0.1 ? 1 : 0 })} %`;
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="title text-[17px] text-ivory-50">{t("dk.usage")}</h3>
        <Segmented label={t("dk.period")} value={hours} options={HOURS.map((h) => [h, t(h === 1 ? "dk.h1" : h === 24 ? "dk.h24" : "dk.h168")] as const)} onChange={setHours} />
      </div>
      {points.length < 2 ? (
        <p className="py-4 text-[15px] text-ivory-400">{t("dk.usage.soon")}</p>
      ) : (
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          <Chart title={t("dk.cpu")} hint={t("dk.cpuHint")} points={points.map((p) => ({ at: p.at, v: p.cpu }))} from={from} to={to} step={step} show={pct} top={cleanTop} hours={hours} />
          <Chart title={t("dk.mem")} hint={limit ? t("server.c.memOf", { n: bytes(limit) }) : undefined} points={points.map((p) => ({ at: p.at, v: p.mem }))} from={from} to={to} step={step} show={bytes} top={bytesTop} hours={hours} limit={limit} />
        </div>
      )}
    </section>
  );
}

const cleanTop = (max: number) => {
  const p = 10 ** Math.floor(Math.log10(Math.max(0.01, max)));
  return [1, 2, 4, 5, 10].map((k) => k * p).find((v) => v >= max) ?? max;
};
/** The next power of two or its middle: 256 Mo, 384 Mo, 512 Mo… */
const bytesTop = (max: number) => {
  const p = 2 ** Math.floor(Math.log2(Math.max(1048576, max)));
  return [1, 1.25, 1.5, 2].map((k) => k * p).find((v) => v >= max) ?? max;
};

interface ChartProps {
  title: string;
  hint?: string;
  points: { at: number; v: number | null }[];
  from: number;
  to: number;
  step: number;
  hours: number;
  show: (v: number) => string;
  top: (max: number) => number;
  limit?: number | null;
}
function Chart({ title, hint, points, from, to, step, hours, show, top, limit }: ChartProps) {
  const t = useT();
  const box = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(400);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const real = points.filter((p): p is { at: number; v: number } => p.v !== null);
  if (!real.length) return null;
  const H = 168;
  const [l, r, tp, b] = [2, 10, 22, 22];
  const max = top(Math.max(...real.map((p) => p.v)));
  const x = (ms: number) => l + ((ms - from) / Math.max(1, to - from)) * (W - l - r);
  const y = (v: number) => H - b - (v / max) * (H - tp - b);
  let pen = 0;
  const d = real
    .map((p) => {
      const s = `${pen && p.at - pen <= step * 2500 ? "L" : "M"}${x(p.at).toFixed(1)} ${y(p.v).toFixed(1)}`;
      pen = p.at;
      return s;
    })
    .join("");
  const avg = real.reduce((a, p) => a + p.v, 0) / real.length;
  const peak = Math.max(...real.map((p) => p.v));
  const shown = at === null ? null : real[at]!;
  const last = real.at(-1)!;
  const when = (ms: number) => new Date(ms).toLocaleString(undefined, hours > 24 ? { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" });
  const tick = (ms: number) => new Date(ms).toLocaleString(undefined, hours > 24 ? { weekday: "short", day: "numeric" } : hours === 24 ? { weekday: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" });
  const pick = (clientX: number) => {
    const q = box.current!.getBoundingClientRect();
    const ms = from + ((clientX - q.left - l) / Math.max(1, W - l - r)) * (to - from);
    let best = 0;
    real.forEach((p, i) => Math.abs(p.at - ms) < Math.abs(real[best]!.at - ms) && (best = i));
    setAt(best);
  };
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex items-baseline justify-between gap-3">
        <span className="text-[15px] text-ivory-100">
          {title} {hint && <span className="text-[13px] text-ivory-500">{hint}</span>}
        </span>
        <span className="num shrink-0 text-[15px] text-ivory-50">
          {shown && <span className="mr-2 text-[13px] text-ivory-400">{when(shown.at)}</span>}
          {show((shown ?? last).v)}
        </span>
      </figcaption>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        style={{ height: H }}
        className="num block w-full touch-pan-y"
        role="img"
        tabIndex={0}
        aria-label={`${title} : ${t("dk.usage.sum", { avg: show(avg), max: show(peak) })}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const s = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (s) (e.preventDefault(), setAt(Math.min(real.length - 1, Math.max(0, (at ?? real.length - 1) + s))));
        }}
      >
        {[max, max / 2].map((v) => (
          <g key={v}>
            <line x1={l} x2={W - r} y1={y(v)} y2={y(v)} stroke="#26262B" />
            <text x={l} y={y(v) - 5} fontSize="12" fill="#9A958D">
              {show(v)}
            </text>
          </g>
        ))}
        <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="#3F3F46" />
        <text x={l} y={H - 5} fontSize="12" fill="#9A958D">
          {tick(from)}
        </text>
        <text x={W - r} y={H - 5} textAnchor="end" fontSize="12" fill="#9A958D">
          {tick(to)}
        </text>
        {limit && limit <= max && <line x1={l} x2={W - r} y1={y(limit)} y2={y(limit)} stroke="#D7263D" strokeDasharray="3 4" />}
        <path d={d} fill="none" stroke="#E6DFD1" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {shown && <line x1={x(shown.at)} x2={x(shown.at)} y1={tp} y2={H - b} stroke="#54545C" />}
        <circle cx={x((shown ?? last).at)} cy={y((shown ?? last).v)} r="4.500" fill="#D7263D" stroke="#17171A" strokeWidth="2" />
      </svg>
      <p className="num mt-1 text-[13px] text-ivory-400">{t("dk.usage.sum", { avg: show(avg), max: show(peak) })}</p>
    </figure>
  );
}
