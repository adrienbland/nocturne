import type { ContainerStats, HostHistory } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { Strips } from "../charts";
import { Logo } from "../Logo";
import { Gauge, LoadError, Meter, SectionTitle, Segmented, Skeleton } from "../ui";
import { bytes } from "./admin";
import type { HubEvent } from "./Events";
import { clock, useAgo } from "./kit";

/** The server's pulse: dials, the last two hours, disks, and what needs a look. Read-only. */

export interface Pulse {
  host: string;
  uptime: number;
  load: number[];
  cpu: { use: number | null; cores: number; model: string; temp: number | null };
  mem: { total: number; free: number; available: number | null };
  gpu: { name: string; temp: number; use: number; memUsed: number; memTotal: number; power: number } | null;
  disks: { label: string; path: string; size: number; used: number; avail: number }[];
  containers: { name: string; image: string; state: string; status: string }[] | null;
  history: { at: string; cpu: number | null; mem: number; gpu: number | null; gpuTemp: number | null; cpuTemp: number | null }[];
}

export const usePulse = () => useQuery({ queryKey: ["pulse"], queryFn: () => api<Pulse>("/api/host/pulse"), refetchInterval: 15_000, retry: false });

export function PulseView() {
  const t = useT();
  const ago = useAgo();
  const q = usePulse();
  const history = useQuery({ queryKey: ["host-history", "3h"], queryFn: () => api<HostHistory>("/api/server/history?range=3h"), staleTime: 600_000, retry: false });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const p = q.data;
  const fill = history.data?.disks;
  const used = p.mem.total - (p.mem.available ?? p.mem.free);
  // Pterodactyl names its game servers' containers by UUID: they are off most of the time, by design.
  const mine = p.containers?.filter((c) => !/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(c.name)) ?? [];
  const bad = mine.filter((c) => c.state === "restarting" || /unhealthy|Exited \((?!0\))/.test(c.status));
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const past = p.history;
  return (
    <>
      <p className="voice mb-7 text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">
        {bad.length ? (
          <Link href="/server/containers" className="underline decoration-crimson-500 decoration-2 underline-offset-4">
            {t("server.m.bad", { names: bad.slice(0, 3).map((c) => c.name).join(", ") + (bad.length > 3 ? "…" : "") })}
          </Link>
        ) : (
          t("server.m.fine")
        )}{" "}
        <span className="text-ivory-400">
          {p.host}, {t("server.m.up", { t: ago(new Date(Date.now() - p.uptime * 1000).toISOString()) })}.
        </span>
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-12 lg:grid-cols-12">
        <section className="panel self-start px-5 pb-5 pt-7 max-sm:-mx-2 sm:px-8 lg:col-span-8" aria-label={t("tower.recorder")}>
          <div className="mb-8 flex items-center gap-x-4 sm:gap-x-14">
            <Gauge value={p.cpu.use} label={t("srv.cpu")} warn={(p.cpu.temp ?? 0) >= 90 ? 0 : 0.9} className="size-[7.6rem] shrink-0 min-[380px]:size-[8.8rem] [&_.figure]:text-[2rem] sm:size-52 sm:[&_.figure]:text-[2.9rem]" text={p.cpu.use === null ? "–" : pct(p.cpu.use)} />
            <div className="min-w-0 space-y-3">
            <Needle label={t("srv.ram")} value={used / p.mem.total} sub={`${bytes(used)} / ${bytes(p.mem.total)}`} />
            <Needle label={t("server.m.gpu")} value={p.gpu?.use ?? null} hot={(p.gpu?.temp ?? 0) >= 80} sub={p.gpu ? `${bytes(p.gpu.memUsed)} / ${bytes(p.gpu.memTotal)}, ${p.gpu.temp} °C` : t("srv.noGpu")} />
            </div>
          </div>
          {past.length > 1 && (
            <>
              <Strips
                label={t("tower.recorder")}
                at={past.map((h) => clock(h.at))}
                row={58}
                rows={[
                  { name: t("srv.cpu"), note: `${p.cpu.cores} ${t("srv.threads")}`, v: past.map((h) => h.cpu), max: 1, hot: 0.9, say: pct },
                  { name: t("srv.ram"), v: past.map((h) => h.mem), max: 1, hot: 0.9, say: pct },
                  { name: t("tower.heat"), v: past.map((h) => h.cpuTemp), max: 100, hot: 88, say: (v) => `${Math.round(v)} °C` },
                  ...(p.gpu ? [{ name: t("server.m.gpu"), v: past.map((h) => h.gpu), max: 1, say: pct }] : []),
                ]}
              />
              <p className="mt-2 text-xs text-ivory-500">{t("server.m.past")}</p>
            </>
          )}
        </section>
        <div className="grid content-start gap-x-12 gap-y-11 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
          <Busy />
          <Latest />
        </div>
      </div>
      <section className="mt-14">
        <SectionTitle
          action={
            <Link href="/server?t=history" className="link">
              {t("watch.tab.history")}
            </Link>
          }
        >
          {t("srv.disks")}
        </SectionTitle>
        <ul className="mt-5 space-y-6">
          {p.disks.map((d) => {
            const v = d.size ? d.used / d.size : 0;
            const full = fill?.find((x) => x.label === d.label)?.fullIn;
            return (
              <li key={d.label} className="grid items-center gap-x-8 gap-y-2 md:grid-cols-[11rem_minmax(0,1fr)_15rem]">
                <span className="min-w-0">
                  <span className="title block truncate text-[17px] text-ivory-50">{d.label}</span>
                  <span className="block truncate font-mono text-xs text-ivory-500">{d.path}</span>
                </span>
                <Meter value={v} label={d.label} marks={20} tone={v > 0.9 ? "crimson" : "ivory"} className="h-6" />
                <span className="num text-sm text-ivory-400 md:text-right">
                  <span className="text-ivory-100">{t("server.m.free", { n: bytes(d.avail) })}</span> / {bytes(d.size)}
                  {full != null && <span className={`block ${full < 60 ? "text-ember-400" : ""}`}>{full === 0 ? t("watch.fullToday") : t("watch.fullIn", { n: full })}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function Needle({ label, value, sub, hot }: { label: string; value: number | null; sub: string; hot?: boolean }) {
  return (
    <div className="flex items-center gap-3 sm:gap-4">
      <Gauge value={value} label="%" warn={hot ? 0 : 0.9} className="size-[4.4rem] shrink-0 [&_.figure]:text-[1.15rem] sm:size-24 sm:[&_.figure]:text-[1.45rem]" text={value === null ? "–" : String(Math.round(value * 100))} />
      <div className="min-w-0">
        <h3 className="title text-[17px] text-ivory-50">{label}</h3>
        <p className={`max-w-[14rem] text-[13px] leading-snug ${hot ? "text-crimson-400" : "text-ivory-400"}`}>{sub}</p>
      </div>
    </div>
  );
}

/** The containers that take the most right now, by processor or by memory. */
function Busy() {
  const t = useT();
  const [by, setBy] = useState<"cpu" | "mem">("cpu");
  const stats = useQuery({ queryKey: ["container-stats"], queryFn: () => api<ContainerStats>("/api/server/containers/stats"), refetchInterval: 20_000, retry: false }).data;
  const list = Object.entries(stats ?? {})
    .map(([name, s]) => ({ name, v: s[by] }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 6);
  const top = Math.max(by === "cpu" ? 0.05 : 1, ...list.map((x) => x.v));
  return (
    <section>
      <SectionTitle
        action={
          <Segmented
            label={t("tower.busy")}
            value={by}
            options={[
              ["cpu", t("tower.byCpu")],
              ["mem", t("tower.byMem")],
            ]}
            onChange={setBy}
          />
        }
      >
        {t("tower.busy")}
      </SectionTitle>
      {!stats && <Skeleton className="h-64" />}
      <ol>
        {list.map((x) => (
          <li key={x.name} className="row">
            <Link href={`/server/containers?c=${encodeURIComponent(x.name)}`} className="group flex min-h-11 items-center gap-3 py-1.5">
              <Logo kind="app" name={x.name} hint={x.name} size={22} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[14.5px] text-ivory-200 group-hover:text-ivory-50">{x.name}</span>
                  <span className="num shrink-0 text-[13px] text-ivory-100">{by === "mem" ? bytes(x.v) : `${(x.v * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })} %`}</span>
                </span>
                <span className="mt-1 block h-[3px] origin-left bg-ivory-300" style={{ transform: `scaleX(${Math.max(0.008, x.v / top)})` }} aria-hidden="true" />
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What happened last, without leaving the page. */
function Latest() {
  const t = useT();
  const ago = useAgo();
  const list = useQuery({ queryKey: ["hub-events", "latest"], queryFn: () => api<HubEvent[]>("/api/server/events"), refetchInterval: 30_000, retry: false }).data?.slice(0, 5);
  if (!list?.length) return null;
  return (
    <section>
      <SectionTitle
        action={
          <Link href="/server/log" className="link">
            {t("common.seeAll")}
          </Link>
        }
      >
        {t("tower.last")}
      </SectionTitle>
      <ul>
        {list.map((e) => (
          <li key={e.id} className="row flex items-baseline gap-3 py-2">
            <span className={`min-w-0 flex-1 text-[14px] leading-snug [overflow-wrap:anywhere] ${e.level === "error" ? "text-crimson-400" : e.level === "warn" ? "text-ember-400" : "text-ivory-200"}`}>{e.title}</span>
            <span className="num shrink-0 text-[13px] text-ivory-500">{ago(e.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
