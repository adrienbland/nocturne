import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { Gauge, LoadError, Meter, SectionTitle, Skeleton } from "../ui";
import { bytes } from "./admin";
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
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const p = q.data;
  const used = p.mem.total - (p.mem.available ?? p.mem.free);
  // Pterodactyl names its game servers' containers by UUID: they are off most of the time, by design.
  const mine = p.containers?.filter((c) => !/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(c.name)) ?? [];
  const bad = mine.filter((c) => c.state === "restarting" || /unhealthy|Exited \((?!0\))/.test(c.status));
  const dials: [label: string, value: number | null, sub: string, hot: boolean, series: (number | null)[]][] = [
    [t("srv.cpu"), p.cpu.use, `${p.cpu.cores} ${t("srv.threads")}${p.cpu.temp ? `, ${Math.round(p.cpu.temp)} °C` : ""}`, (p.cpu.temp ?? 0) >= 90, p.history.map((h) => h.cpu)],
    [t("srv.ram"), used / p.mem.total, `${bytes(used)} / ${bytes(p.mem.total)}`, false, p.history.map((h) => h.mem)],
    [t("server.m.gpu"), p.gpu?.use ?? null, p.gpu ? `${bytes(p.gpu.memUsed)} / ${bytes(p.gpu.memTotal)}, ${p.gpu.temp} °C` : t("srv.noGpu"), (p.gpu?.temp ?? 0) >= 80, p.history.map((h) => h.gpu)],
  ];
  return (
    <>
      <p className="voice mb-8 text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">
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
      <div className="mb-12 grid gap-x-10 gap-y-8 lg:grid-cols-3">
        {dials.map(([label, value, sub, hot, series]) => (
          <section key={label} className="flex items-center gap-5">
            <Gauge value={value} label="%" warn={hot ? 0 : 0.9} className="size-28 shrink-0" text={value === null ? "–" : String(Math.round(value * 100))} />
            <div className="min-w-0 flex-1">
              <h3 className="title text-[17px] text-ivory-50">{label}</h3>
              <p className={`truncate text-[13px] ${hot ? "text-crimson-400" : "text-ivory-400"}`}>{sub}</p>
              <Line series={series} />
            </div>
          </section>
        ))}
      </div>
      <SectionTitle>{t("srv.disks")}</SectionTitle>
      <ul className="grid gap-x-14 gap-y-6 md:grid-cols-2">
        {p.disks.map((d) => {
          const v = d.size ? d.used / d.size : 0;
          return (
            <li key={d.label}>
              <p className="mb-2 flex items-baseline justify-between gap-4">
                <span className="truncate text-[15px] text-ivory-100">
                  {d.label} <span className="ml-1 font-mono text-xs text-ivory-500">{d.path}</span>
                </span>
                <span className="num shrink-0 text-sm text-ivory-400">
                  {t("server.m.free", { n: bytes(d.avail) })} / {bytes(d.size)}
                </span>
              </p>
              <Meter value={v} label={d.label} tone={v > 0.9 ? "crimson" : "ivory"} className="h-2.5" />
            </li>
          );
        })}
      </ul>
      {p.history.length > 1 && (
        <p className="mt-8 text-xs text-ivory-500">
          {t("server.m.past")} ({clock(p.history[0]!.at)} – {clock(p.history.at(-1)!.at)})
        </p>
      )}
    </>
  );
}

/** The recent past in one stroke; empty minutes leave a gap. */
function Line({ series }: { series: (number | null)[] }) {
  const n = Math.max(1, series.length - 1);
  let pen = false;
  const d = series
    .map((v, i) => {
      if (v === null) return (pen = false), "";
      const s = `${pen ? "L" : "M"}${((i / n) * 200).toFixed(1)},${(30 - v * 29).toFixed(1)}`;
      pen = true;
      return s;
    })
    .join("");
  if (series.length < 2) return null;
  return (
    <svg viewBox="0 0 200 31" className="mt-3 h-8 w-full border-b border-ivory-100/10 text-ivory-300" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
