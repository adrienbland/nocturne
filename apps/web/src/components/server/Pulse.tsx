import { useQuery } from "@tanstack/react-query";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { bytes } from "./admin";

/** The server's pulse: gauges, the last two hours, disks, containers. Read-only. */

interface Pulse {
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
  const q = usePulse();
  if (q.isError) return <p className="text-ivory-400">{t("srv.noAgent")}</p>;
  if (!q.data) return <div className="h-64 animate-pulse rounded-2xl bg-ink-900" />;
  const p = q.data;
  const memUse = 1 - (p.mem.available ?? p.mem.free) / p.mem.total;
  const days = Math.floor(p.uptime / 86400);
  const running = p.containers?.filter((c) => c.state === "running").length ?? 0;
  // Pterodactyl names its game servers' containers by UUID: they are off most of the time, by design.
  const isGame = (name: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(name);
  const stopped = p.containers?.filter((c) => c.state !== "running" && !isGame(c.name)) ?? [];
  return (
    <>
      <p className="mb-5 text-sm text-ivory-400">{t("srv.pulseLead", { host: p.host, days, load: p.load[0]!.toFixed(2) })}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Gauge
          label={t("srv.cpu")}
          value={p.cpu.use}
          sub={`${p.cpu.cores} ${t("srv.threads")}${p.cpu.temp ? ` · ${Math.round(p.cpu.temp)} °C` : ""}`}
          series={p.history.map((h) => h.cpu)}
        />
        <Gauge
          label={t("srv.ram")}
          value={memUse}
          sub={`${bytes(p.mem.total - (p.mem.available ?? p.mem.free))} / ${bytes(p.mem.total)}`}
          series={p.history.map((h) => h.mem)}
        />
        {p.gpu ? (
          <Gauge
            label="GPU"
            value={p.gpu.use}
            sub={`${p.gpu.temp} °C · ${bytes(p.gpu.memUsed)} / ${bytes(p.gpu.memTotal)} VRAM`}
            series={p.history.map((h) => h.gpu)}
            hot={p.gpu.temp >= 80}
          />
        ) : (
          <Gauge label="GPU" value={null} sub={t("srv.noGpu")} series={[]} />
        )}
        <div className="rounded-xl border border-ink-700 bg-ink-900/60 p-4">
          <p className="text-sm text-ivory-400">{t("srv.containers")}</p>
          <p className="display mt-1 text-4xl text-ivory-50">{running}</p>
          <p className="text-xs text-ivory-500">{t("srv.running", { n: p.containers?.length ?? 0 })}</p>
        </div>
      </div>

      <h3 className="title mb-3 mt-8 text-lg text-ivory-50">{t("srv.disks")}</h3>
      <ul className="space-y-3">
        {p.disks.map((d) => {
          const pct = d.size ? d.used / d.size : 0;
          return (
            <li key={d.label}>
              <p className="mb-1 flex items-baseline justify-between text-sm">
                <span className="text-ivory-200">
                  {d.label} <span className="text-xs text-ivory-500">{d.path}</span>
                </span>
                <span className="num text-ivory-300">
                  {bytes(d.used)} / {bytes(d.size)}
                </span>
              </p>
              <span className="block h-2 overflow-hidden rounded-full bg-ink-800">
                <span
                  className={`block h-full rounded-full ${pct > 0.9 ? "bg-crimson-500" : pct > 0.75 ? "bg-ember-400" : "bg-sage-500"}`}
                  style={{ width: `${pct * 100}%` }}
                />
              </span>
            </li>
          );
        })}
      </ul>

      {p.containers && (
        <>
          <h3 className="title mb-3 mt-8 text-lg text-ivory-50">{t("srv.containersList")}</h3>
          {stopped.length > 0 && <p className="mb-2 text-sm text-ember-400">{t("srv.stopped", { names: stopped.map((c) => c.name).join(", ") })}</p>}
          <ul className="grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {p.containers
              .slice()
              .sort((a, b) => Number(a.state === "running") - Number(b.state === "running") || a.name.localeCompare(b.name))
              .map((c) => (
                <li key={c.name} className="flex items-center gap-2 border-b border-ink-800 py-1.5">
                  <span className={`size-1.5 shrink-0 rounded-full ${c.state === "running" ? "bg-sage-500" : "bg-crimson-500"}`} />
                  <span className="truncate text-ivory-200">{isGame(c.name) ? `${t("srv.gameServer")} ${c.name.slice(0, 8)}` : c.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-ivory-500">{c.status.replace(/\(healthy\)/, "✓")}</span>
                </li>
              ))}
          </ul>
        </>
      )}
    </>
  );
}

function Gauge({ label, value, sub, series, hot }: { label: string; value: number | null; sub: string; series: (number | null)[]; hot?: boolean }) {
  const pts = series.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] !== null);
  const w = 200;
  const h = 40;
  const n = Math.max(1, series.length - 1);
  const d = pts.map(([i, v], k) => `${k ? "L" : "M"}${((i / n) * w).toFixed(1)},${(h - v * h).toFixed(1)}`).join("");
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-900/60 p-4">
      <p className="text-sm text-ivory-400">{label}</p>
      <p className={`display mt-1 text-4xl ${hot ? "text-crimson-400" : "text-ivory-50"}`}>{value === null ? "—" : `${Math.round(value * 100)} %`}</p>
      <p className="truncate text-xs text-ivory-500">{sub}</p>
      {pts.length > 1 && (
        <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-10 w-full" preserveAspectRatio="none" aria-hidden>
          <path
            d={d}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className={hot ? "text-crimson-500" : "text-crimson-400/80"}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </div>
  );
}
