import type { ContainerStats, HostHistory } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { Strips } from "../charts";
import { Logo } from "../Logo";
import { LoadError, SectionTitle, Segmented, Skeleton } from "../ui";
import { useMinWidth } from "../../lib/ui";
import { bytes } from "./admin";
import { Heeds } from "./engine/Heeds";
import { MainDial } from "./engine/MainDial";
import { Piston, Tank } from "./engine/pieces";
import { useGameNames, useHeeds } from "./engine/watch";
import type { HubEvent } from "./Events";
import { clock, useAgo } from "./kit";
import { lng } from "./engine/lng";
import { eased } from "./engine/present";

/** The server's pulse: the great dial of the day, what needs a hand, who works, the disks, the last two hours. */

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
  const wide = useMinWidth(640);
  const q = usePulse();
  const day = useQuery({ queryKey: ["host-history", "24h"], queryFn: () => api<HostHistory>("/api/server/history?range=24h"), staleTime: 600_000, retry: false }).data;
  const events = useQuery({ queryKey: ["hub-events", "latest"], queryFn: () => api<HubEvent[]>("/api/server/events"), refetchInterval: 30_000, retry: false }).data;
  const heeds = useHeeds();
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const p = q.data;
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const past = p.history;
  const span = past.length > 1 ? Math.round((new Date(past.at(-1)!.at).getTime() - new Date(past[0]!.at).getTime()) / 60_000) : 0;
  const wrong = heeds.list.some((h) => h.level !== "note");
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-10 lg:grid-cols-12 lg:grid-rows-[auto_1fr]">
        <section className="lg:col-span-7 lg:row-span-2" aria-label={t("srv.tab.pulse")}>
          <p className="voice mb-6 text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">
            {!wrong && `${t("server.m.fine")} `}
            <span className="text-ivory-400">
              {p.host}, {t("server.m.up", { t: ago(new Date(Date.now() - p.uptime * 1000).toISOString()) })}.
            </span>
          </p>
          <div className="mx-auto max-w-[40rem] max-sm:-mx-2">
            <MainDial p={p} day={day} events={events ?? []} small={!wide} />
          </div>
          <p className="mx-auto mt-5 max-w-[56ch] text-center text-[13px] leading-relaxed text-ivory-500">{t("eng.dial.how")}</p>
        </section>
          {(heeds.list.length > 0 || heeds.ready) && (
            <section className="paper px-5 pb-4 pt-5 max-lg:order-first sm:px-7 lg:col-span-5 lg:mt-2">
              <h2 className="title mb-1 text-[21px] text-ivory-50">{t("eng.heeds")}</h2>
              <Heeds
                hush
                list={heeds.list}
                calm={
                  <div className="pb-3 pt-1">
                    <p className="voice text-xl text-ivory-100">{t("eng.heed.none")}</p>
                    <p className="mt-1.5 max-w-[46ch] text-[14px] leading-relaxed text-ivory-400">{t("eng.heed.noneLead")}</p>
                  </div>
                }
              />
            </section>
          )}
          <Latest list={events?.slice(0, 5)} />
      </div>
      <Busy />
      <section className="mt-16">
        <SectionTitle
          action={
            <Link href="/server?t=history" className="link">
              {t("watch.tab.history")}
            </Link>
          }
        >
          {t("srv.disks")}
        </SectionTitle>
        <ul className="e-tanks mt-6">
          {p.disks.map((d) => {
            const v = d.size ? d.used / d.size : 0;
            const known = day?.disks.find((x) => x.label === d.label);
            const days = known?.days ?? [];
            const pace = days.length > 6 ? (days.at(-1)!.use - days[0]!.use) / (days.length - 1) : 0;
            const soon = pace > 0 ? Math.min(1, v + pace * 30) : null;
            const full = known?.fullIn;
            return (
              <li key={d.label} className="e-tank-host">
                <span className="e-tank-glass night" role="meter" aria-label={d.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
                  <Tank value={v} soon={soon} hot={v > 0.9} />
                  <span className={`figure ${v > 0.9 ? "text-ivory-50" : v > 0.24 ? "!text-[#17161a]" : "is-low text-ivory-50"}`}>{pct(v)}</span>
                </span>
                <div className="min-w-0">
                  <h3 className="title truncate text-[19px] text-ivory-50">{d.label}</h3>
                  <p className="truncate font-mono text-xs text-ivory-500">{d.path}</p>
                  <p className="num mt-3 text-[15px] text-ivory-100">{t("server.m.free", { n: bytes(d.avail) })}</p>
                  <p className="num text-[13.5px] text-ivory-400">/ {bytes(d.size)}</p>
                  {full != null ? (
                    <p className={`mt-2 text-[13.5px] ${full < 60 ? "font-semibold text-ember-400" : "text-ivory-400"}`}>{full === 0 ? t("watch.fullToday") : t("watch.fullIn", { n: full })}</p>
                  ) : (
                    soon !== null && soon - v > 0.004 && <p className="mt-2 text-[13.5px] text-ivory-400">{t("eng.tank.month", { p: Math.round(soon * 100) })}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {past.length > 1 && (
        <section className="mt-16">
          <SectionTitle>{span < 105 ? t("eng.recorderShort", { n: span }) : t("eng.recorder")}</SectionTitle>
          <Strips
            label={span < 105 ? t("eng.recorderShort", { n: span }) : t("tower.recorder")}
            at={past.map((h) => clock(h.at))}
            row={58}
            rows={[
              { name: t("srv.cpu"), note: `${p.cpu.cores} ${t("srv.threads")}`, v: past.map((h) => h.cpu), max: 1, hot: 0.9, say: pct },
              { name: t("srv.ram"), v: past.map((h) => h.mem), max: 1, hot: 0.9, say: pct },
              { name: t("tower.heat"), v: past.map((h) => h.cpuTemp), max: 100, hot: 88, say: (v) => `${Math.round(v)} °C` },
              ...(p.gpu ? [{ name: t("server.m.gpu"), v: past.map((h) => h.gpu), max: 1, say: pct }] : []),
            ]}
          />
        </section>
      )}
    </>
  );
}

/** The containers that take the most right now, by processor or by memory: pistons, the hardest at work the highest. */
function Busy() {
  const t = useT();
  const [by, setBy] = useState<"cpu" | "mem">("cpu");
  const wide = useMinWidth(640);
  const game = useGameNames();
  const stats = useQuery({ queryKey: ["container-stats"], queryFn: () => api<ContainerStats>("/api/server/containers/stats"), refetchInterval: eased(20_000), retry: false }).data;
  const list = Object.entries(stats ?? {})
    .map(([name, s]) => ({ name, v: s[by] }))
    .sort((a, b) => b.v - a.v)
    .slice(0, wide ? 8 : 6);
  const top = Math.max(by === "cpu" ? 0.05 : 1, ...list.map((x) => x.v));
  return (
    <section className="mt-16">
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
      <ol className="e-pistons">
        {list.map((x, i) => {
          const g = game(x.name);
          return (
            <li key={i}>
              <Link href={g ? `/server/games?g=${g.id}` : `/server/containers?c=${encodeURIComponent(x.name)}`} className="e-piston group">
                <Piston v={x.v / top} seed={i}>
                  <Logo kind="app" name={g?.name ?? x.name} hint={x.name} size={26} />
                </Piston>
                <span className="mt-2 block truncate text-[13.5px] text-ivory-300 group-hover:text-ivory-50">{g?.name ?? x.name}</span>
                <span className="num block text-[15px] font-semibold text-ivory-50">{by === "mem" ? bytes(x.v) : `${(x.v * 100).toLocaleString(lng(), { maximumFractionDigits: 1 })} %`}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** What happened last, without leaving the page. */
function Latest({ list }: { list?: HubEvent[] }) {
  const t = useT();
  const ago = useAgo();
  if (!list?.length) return null;
  return (
    <section className="lg:col-span-5">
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
