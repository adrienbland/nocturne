import { useQuery } from "@tanstack/react-query";
import type { ContainerUsage } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Curve, type Point } from "../../charts";
import { Segmented, Skeleton } from "../../ui";
import { bytes } from "../admin";
import { lng } from "../engine/lng";

/** Processor and memory over time: two charts, one scale each, the same hours under each other. */

const HOURS = [1, 24, 168] as const;

export function Usage({ name, limit }: { name: string; limit: number | null }) {
  const t = useT();
  const [hours, setHours] = useState<number>(24);
  const q = useQuery({ queryKey: ["container-usage", name, hours], queryFn: () => api<ContainerUsage>(`/api/server/docker/containers/${name}/usage?hours=${hours}`), refetchInterval: 60_000, placeholderData: (d) => d });
  if (!q.data) return <Skeleton className="h-64" />;
  const { points, step, from, to } = q.data;
  const pct = (v: number) => `${(v * 100).toLocaleString(lng(), { maximumFractionDigits: v < 0.1 ? 1 : 0 })} %`;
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
  const real = points.filter((p): p is { at: number; v: number } => p.v !== null);
  if (!real.length) return null;
  const when = (ms: number) => new Date(ms).toLocaleString(lng(), hours === 1 ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", hour: "2-digit", minute: "2-digit" });
  // One slot a step, so that an hour without a measure is seen as such.
  const slots: Point[] = Array.from({ length: Math.max(2, Math.floor((to - from) / (step * 1000)) + 1) }, (_, i) => ({ at: when(from + i * step * 1000), v: null }));
  for (const p of real) {
    const s = slots[Math.min(slots.length - 1, Math.max(0, Math.round((p.at - from) / (step * 1000))))]!;
    s.v = p.v;
  }
  // The last step is still being measured.
  while (slots.length > 2 && slots.at(-1)!.v === null) slots.pop();
  const avg = real.reduce((a, p) => a + p.v, 0) / real.length;
  const peak = Math.max(...real.map((p) => p.v));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[15px] text-ivory-100">
          {title} {hint && <span className="text-[13px] text-ivory-500">{hint}</span>}
        </span>
        <span className="figure shrink-0 text-xl text-ivory-50">{show(real.at(-1)!.v)}</span>
      </figcaption>
      <Curve height={168} max={top(peak)} limit={limit ?? undefined} label={`${title}: ${t("dk.usage.sum", { avg: show(avg), max: show(peak) })}`} say={show} points={slots} />
      <p className="num mt-1 text-[13px] text-ivory-400">{t("dk.usage.sum", { avg: show(avg), max: show(peak) })}</p>
    </figure>
  );
}
