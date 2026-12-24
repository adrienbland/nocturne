import type { HostHistory } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Curve, Strips, type Point } from "../charts";
import { Link } from "wouter";
import { Tank } from "./engine/pieces";
import { Empty, LoadError, SectionTitle, Segmented, Skeleton, Stat } from "../ui";
import { lng } from "./engine/lng";

/** The machine over time: load, heat, disks filling up, battery wearing out. */

type Range = "3h" | "24h" | "7d" | "90d";
type Measure = "cpu" | "mem" | "gpu" | "cpuTemp" | "gpuTemp";
const MEASURES: [Measure, MessageKey][] = [
  ["cpu", "watch.cpu"],
  ["cpuTemp", "eng.hist.cpuTemp"],
  ["mem", "watch.mem"],
  ["gpu", "watch.gpu"],
  ["gpuTemp", "eng.hist.gpuTemp"],
];

export function HistoryView() {
  const t = useT();
  const [range, setRange] = useState<Range>("24h");
  const q = useQuery({ queryKey: ["host-history", range], queryFn: () => api<HostHistory>(`/api/server/history?range=${range}`), refetchInterval: 60_000, placeholderData: (x) => x });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const h = q.data;
  const when = (iso: string) =>
    range === "90d"
      ? new Date(iso).toLocaleDateString(lng(), { day: "numeric", month: "short" })
      : new Date(iso).toLocaleString(lng(), { ...(range === "7d" ? { weekday: "short" } : {}), hour: "2-digit", minute: "2-digit" });
  const last = h.battery.at(-1);
  // The highest moments, each a way into the register of that day.
  const peaks = MEASURES.filter(([m]) => m === "cpu" || m === "mem" || m === "cpuTemp").flatMap(([m, label]) => {
    let top: { at: string; v: number } | null = null;
    for (const p of h.points) if (p[m] !== null && p[m]! > (top?.v ?? 0)) top = { at: p.at, v: p[m]! };
    const heat = m === "cpuTemp";
    return top ? [{ m, label, at: top.at, hot: top.v >= (heat ? 88 : 0.9), said: heat ? `${Math.round(top.v)} °C` : `${Math.round(top.v * 100)} %` }] : [];
  });
  return (
    <>
      <Segmented className="mb-8" label={t("watch.range")} value={range} options={(["3h", "24h", "7d", "90d"] as const).map((r) => [r, t(`watch.${r}`)] as const)} onChange={setRange} />
      {h.points.length < 2 ? (
        <Empty title={t("watch.noHistory")}>{t("watch.noHistoryLead")}</Empty>
      ) : (
        <section className="mb-14" aria-label={t("tower.history")}>
          <div className="e-tape">
            <div className="paper">
              <Strips
            label={t("tower.history")}
            at={h.points.map((p) => when(p.at))}
            row={92}
            rows={MEASURES.filter(([m]) => h.points.some((p) => p[m] !== null)).map(([m, label]) => {
              const heat = m.endsWith("Temp");
              const v = h.points.map((p) => p[m]);
              const real = v.filter((x) => x !== null);
              const [avg, max] = [real.reduce((a, b) => a + b, 0) / real.length, Math.max(...real)];
              const n = (x: number) => Math.round(heat ? x : x * 100);
              return { name: t(label), v, max: heat ? 100 : 1, hot: heat ? 88 : 0.9, say: (x) => `${n(x)} ${heat ? "°C" : "%"}`, note: heat ? t("watch.max", { m: n(max) }) : t("watch.avg", { a: n(avg), m: n(max) }) };
            })}
          />
            </div>
          </div>
          {peaks.length > 0 && (
            <div className="mt-6 flex flex-wrap items-baseline gap-x-10 gap-y-3">
              <h2 className="title text-[17px] text-ivory-50">{t("eng.hist.peaks")}</h2>
              {peaks.map((x) => (
                <p key={x.m} className="text-[15px] text-ivory-200">
                  {t(x.label)} <b className={`num ${x.hot ? "text-crimson-400" : "text-ivory-50"}`}>{x.said}</b>,{" "}
                  <Link className="link" href={`/server/log?day=${new Date(x.at).toLocaleDateString("sv")}`} title={t("eng.hist.log")}>
                    {new Date(x.at).toLocaleString(lng(), { weekday: "short", hour: "2-digit", minute: "2-digit" })}
                  </Link>
                </p>
              ))}
            </div>
          )}
        </section>
      )}
      {h.disks.length > 0 && (
        <section className="mb-14">
          <SectionTitle>{t("tower.disks")}</SectionTitle>
          <ul className="mt-4">
            {h.disks.map((d) => (
              <li key={d.label} className="row grid items-center gap-x-10 gap-y-2 py-5 md:grid-cols-[17rem_minmax(0,1fr)]">
                <span className="flex items-center gap-5">
                  <span className="block w-[88px] shrink-0"><Tank value={d.days.at(-1)!.use} soon={d.fullIn === null ? null : ahead(d).at(-1)!.v} hot={d.days.at(-1)!.use > 0.9} /></span>
                  <span className="min-w-0">
                  <span className="title block truncate text-[17px] text-ivory-100">{d.label}</span>
                  <span className="figure mt-1.5 block text-[2.1rem] text-ivory-50">{Math.round(d.days.at(-1)!.use * 100)} %</span>
                  <span className={`mt-1 block text-[13px] ${d.fullIn !== null && d.fullIn < 60 ? "text-ember-400" : "text-ivory-400"}`}>
                    {d.fullIn === null ? t("watch.steady") : d.fullIn === 0 ? t("watch.fullToday") : t("watch.fullIn", { n: d.fullIn })}
                  </span>
                  </span>
                </span>
                {d.days.length > 1 && <Curve height={110} max={1} now={false} label={`${t("watch.disks")}, ${d.label}`} say={(v) => `${Math.round(v * 100)} %`} points={ahead(d)} />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {last && (
        <section>
          <SectionTitle>{t("watch.battery")}</SectionTitle>
          <div className="mt-4 grid items-center gap-x-10 gap-y-5 md:grid-cols-[13rem_minmax(0,1fr)]">
            <div className="flex gap-9">
              <Stat value={Math.round(last.health * 100)} unit="%" label={t("watch.batteryNow", { n: Math.round(last.health * 100) })} />
              {!!last.cycles && <Stat size="sm" value={last.cycles} label={t("watch.batteryCycles", { n: last.cycles })} />}
            </div>
            {h.battery.length > 1 && <Curve height={90} max={1} label={t("watch.battery")} say={(v) => `${Math.round(v * 100)} %`} points={h.battery.map((b) => ({ at: dayName(b.date), v: b.health }))} />}
          </div>
          <p className="mt-4 max-w-[52ch] text-[13px] leading-relaxed text-ivory-400">{t("watch.batteryLead")}</p>
        </section>
      )}
    </>
  );
}

const dayName = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lng(), { day: "numeric", month: "short" });
/** The days measured, then a month at the same pace, dashed. */
function ahead(d: HostHistory["disks"][number]): Point[] {
  const past: Point[] = d.days.map((x) => ({ at: dayName(x.date), v: x.use }));
  if (d.fullIn === null || !past.length) return past;
  const from = d.days.at(-1)!;
  const n = Math.min(30, Math.max(1, d.fullIn));
  for (let i = 1; i <= n; i++) {
    const day = new Date(`${from.date}T12:00`);
    day.setDate(day.getDate() + i);
    past.push({ at: day.toLocaleDateString(lng(), { day: "numeric", month: "short" }), v: Math.min(1, from.use + ((1 - from.use) * i) / Math.max(1, d.fullIn)), expected: true });
  }
  return past;
}
