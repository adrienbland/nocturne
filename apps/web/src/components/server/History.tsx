import type { HostHistory } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { LineChart } from "../learn/charts";
import { Empty, LoadError, SectionTitle, Segmented, Skeleton, Stat } from "../ui";

/** The machine over time: load, heat, disks filling up, battery wearing out. */

type Range = "3h" | "24h" | "7d" | "90d";
type Measure = "cpu" | "mem" | "gpu" | "cpuTemp" | "gpuTemp";
const MEASURES: [Measure, MessageKey][] = [
  ["cpu", "watch.cpu"],
  ["cpuTemp", "watch.cpuTemp"],
  ["mem", "watch.mem"],
  ["gpu", "watch.gpu"],
  ["gpuTemp", "watch.gpuTemp"],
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
      ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" })
      : new Date(iso).toLocaleString(undefined, { ...(range === "7d" ? { weekday: "short" } : {}), hour: "2-digit", minute: "2-digit" });
  const last = h.battery.at(-1);
  return (
    <>
      <Segmented className="mb-8" label={t("watch.range")} value={range} options={(["3h", "24h", "7d", "90d"] as const).map((r) => [r, t(`watch.${r}`)] as const)} onChange={setRange} />
      {h.points.length < 2 ? (
        <Empty title={t("watch.noHistory")}>{t("watch.noHistoryLead")}</Empty>
      ) : (
        <div className="mb-12 grid gap-x-14 gap-y-10 lg:grid-cols-2">
          {MEASURES.map(([m, label]) => {
            const heat = m.endsWith("Temp");
            const points = h.points.filter((p) => p[m] !== null).map((p) => ({ label: when(p.at), value: heat ? Math.round(p[m]!) : Math.round(p[m]! * 100) }));
            if (points.length < 2) return null;
            const values = points.map((p) => p.value);
            const max = Math.max(...values);
            return (
              <section key={m} className="min-w-0">
                <h2 className="title text-[17px] text-ivory-50">{t(label)}</h2>
                <p className="num mb-2 text-[13px] text-ivory-400">{heat ? t("watch.max", { m: max }) : t("watch.avg", { a: Math.round(values.reduce((a, b) => a + b, 0) / values.length), m: max })}</p>
                <LineChart points={points} unit={heat ? "°C" : "%"} label={t(label)} height={170} />
              </section>
            );
          })}
        </div>
      )}
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
        {h.disks.length > 0 && (
          <section>
            <SectionTitle>{t("watch.disks")}</SectionTitle>
            <ul>
              {h.disks.map((d) => (
                <li key={d.label} className="row flex items-center gap-5 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-ivory-100">{d.label}</span>
                    <span className={`block text-[13px] ${d.fullIn !== null && d.fullIn < 60 ? "text-ember-400" : "text-ivory-400"}`}>
                      {d.fullIn === null ? t("watch.steady") : d.fullIn === 0 ? t("watch.fullToday") : t("watch.fullIn", { n: d.fullIn })}
                    </span>
                  </span>
                  <Spark values={d.days.map((x) => x.use)} />
                  <span className="num w-12 text-right text-ivory-100">{Math.round(d.days.at(-1)!.use * 100)} %</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {last && (
          <section>
            <SectionTitle>{t("watch.battery")}</SectionTitle>
            <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
              <Stat value={Math.round(last.health * 100)} unit="%" label={t("watch.batteryNow", { n: Math.round(last.health * 100) })} />
              {!!last.cycles && <Stat size="sm" value={last.cycles} label={t("watch.batteryCycles", { n: last.cycles })} />}
              <Spark values={h.battery.map((b) => b.health)} />
            </div>
            <p className="mt-4 max-w-[52ch] text-[13px] leading-relaxed text-ivory-400">{t("watch.batteryLead")}</p>
          </section>
        )}
      </div>
    </>
  );
}

/** A share (0 to 1) over the days, in one small stroke. */
function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * 118 + 1).toFixed(1)} ${(27 - v * 26).toFixed(1)}`).join("");
  return (
    <svg viewBox="0 0 120 28" className="h-7 w-[7.5rem] shrink-0 border-b border-ivory-100/10 text-ivory-300" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  );
}
