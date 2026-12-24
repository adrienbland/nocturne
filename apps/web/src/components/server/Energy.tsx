import { useQuery } from "@tanstack/react-query";
import type { Container, Power } from "@nocturne/shared";
import { useEffect, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Icon } from "../Icon";
import { LoadError, SectionTitle, Segmented, Skeleton, Stat, SwitchRow } from "../ui";
import { useAdmin } from "./admin";
import { useAgo, useSend } from "./kit";

interface Settings {
  night: { on: boolean; from: string; to: string };
  heat: { on: boolean; above: number };
  containers: string[];
  saver?: boolean;
}
/** Used by hand, in the evening: nobody misses them at night. What serves the others (network, passwords, databases, downloads) is never proposed. */
const RESTS = /radarr|sonarr|prowlarr|lidarr|bazarr|flaresolverr|jellyseerr|overseerr|jellyfin|plex|romm|stirling|homarr|dashdot|guacamole|guacd|teambuilder|jarvis|it-tools|excalidraw|calibre|kavita|komga/i;
const NEVER = /_db|-db|postgres|mysql|maria|redis/i;
interface EcoData {
  power: Power | null;
  settings: Settings;
  state: { paused: string[]; why: "night" | "heat" | "manual" | null; since: string | null; waiting: string[] };
}

/** Battery, power profile, and the quiet mode that freezes heavy containers at night or when it is hot. */
export function EnergyView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["eco"], queryFn: () => api<EcoData>("/api/server/eco"), refetchInterval: 30_000, retry: false });
  const all = useQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), retry: false }).data;
  const [s, setS] = useState<Settings | null>(null);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (q.data) setS(q.data.settings);
  }, [q.data]);
  const save = useSend((b: Settings) => api("/api/server/eco", { method: "PUT", body: b }), ["eco"], undefined, () => q.data && setS(q.data.settings));
  const now = useSend((d: "sleep" | "wake") => api("/api/server/eco", { body: { do: d } }), ["eco", "containers"]);
  const power = useSend((b: { limit?: number; profile?: string }) => api("/api/server/power", { body: b }), ["eco"]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data || !s) return <Skeleton className="h-96" />;
  const { power: p, state } = q.data;
  const set = (n: Settings) => (setS(n), save.mutate(n));
  const names = (all ?? []).filter((c) => c.owner !== "game" && !c.self).map((c) => c.name).sort();
  const proposed = names.filter((n) => RESTS.test(n) && !NEVER.test(n));
  const asleep = state.why !== null;
  const b = p?.battery;
  const PROFILE: Record<string, MessageKey> = { performance: "server.w.performance", balanced: "server.w.balanced", "power-saver": "server.w.saver" };
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-2">
      <section>
        <SectionTitle>{t("server.w.battery")}</SectionTitle>
        {b ? (
          <>
            <div className="mb-4 flex flex-wrap items-end gap-x-10 gap-y-4">
              <Stat size="lg" value={b.level ?? "–"} unit="%" label={p.onMains ? t("server.w.mains") : t("server.w.onBattery")} />
              {b.health !== null && <Stat value={Math.round(b.health * 100)} unit="%" tone={b.health < 0.6 ? "late" : undefined} label={t("server.w.health")} />}
              {b.cycles !== null && <Stat value={b.cycles} label={t("server.w.cycles")} />}
            </div>
            <div className="battery" role="meter" aria-label={t("server.w.battery")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={b.level ?? 0}>
              <span className="battery-fill" data-low={(b.level ?? 100) < 20 || undefined} style={{ transform: `scaleX(${(b.level ?? 0) / 100})` }} />
              {b.limit !== null && b.limit < 100 && (
                <span className="battery-limit" style={{ left: `${b.limit}%` }}>
                  <span className="num">{b.limit} %</span>
                </span>
              )}
            </div>
            {b.limit !== null && (
              <div className="mt-7">
                <p className="mb-1 text-[15px] text-ivory-100">{t("server.w.limit")}</p>
                <p className="mb-3 max-w-[52ch] text-[13px] leading-relaxed text-ivory-400">{t("server.w.limitHint")}</p>
                <Segmented label={t("server.w.limit")} value={b.limit} options={[60, 80, 100].map((n) => [n, `${n} %`] as const)} onChange={(limit) => admin.open && b.limitWritable && power.mutate({ limit })} />
                {!b.limitWritable && <p className="mt-3 text-sm text-ember-400">{t("server.w.limitRoot")}</p>}
              </div>
            )}
          </>
        ) : (
          <p className="text-ivory-400">{t("server.w.noBattery")}</p>
        )}
        {p && p.profiles.length > 0 && p.profile && (
          <div className="mt-8">
            <p className="mb-3 text-[15px] text-ivory-100">{t("server.w.profile")}</p>
            <Segmented label={t("server.w.profile")} value={p.profile} options={p.profiles.map((x) => [x, PROFILE[x] ? t(PROFILE[x]) : x] as const)} onChange={(profile) => admin.open && power.mutate({ profile })} />
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          action={
            <button className={asleep ? "pill-red" : "pill-line"} disabled={!admin.open || now.isPending || (!asleep && !s.containers.length)} onClick={() => now.mutate(asleep ? "wake" : "sleep")}>
              {t(asleep ? "server.q.wake" : "server.q.sleep")}
            </button>
          }
        >
          {t("server.q.title")}
        </SectionTitle>
        <p className="voice mb-4 text-lg text-ivory-200">
          {asleep ? t(state.why === "heat" ? "server.q.nowHeat" : state.why === "night" ? "server.q.nowNight" : "server.q.nowManual", { n: state.paused.length, t: ago(state.since) }) : t("server.q.lead")}
        </p>
        {!!state.waiting?.length && <p className="mb-4 text-sm text-ember-400">{t("watch.q.waiting", { names: state.waiting.join(", ") })}</p>}
        <SwitchRow label={t("server.q.night")} hint={t("server.q.nightHint")} checked={s.night.on} disabled={!admin.open} onChange={(on) => set({ ...s, night: { ...s.night, on } })} />
        {s.night.on && (
          <p className="flex items-center gap-3 pb-4 text-sm text-ivory-300">
            <input className="field w-28" type="time" aria-label={t("server.q.from")} value={s.night.from} disabled={!admin.open} onChange={(e) => e.target.value && set({ ...s, night: { ...s.night, from: e.target.value } })} />
            {t("server.q.to")}
            <input className="field w-28" type="time" aria-label={t("server.q.until")} value={s.night.to} disabled={!admin.open} onChange={(e) => e.target.value && set({ ...s, night: { ...s.night, to: e.target.value } })} />
          </p>
        )}
        <SwitchRow label={t("server.q.heat", { n: s.heat.above })} hint={t("server.q.heatHint")} checked={s.heat.on} disabled={!admin.open} onChange={(on) => set({ ...s, heat: { ...s.heat, on } })} />
        {s.heat.on && (
          <input
            className="mb-4 w-full max-w-xs"
            type="range"
            min={70}
            max={95}
            aria-label={t("server.q.heat", { n: s.heat.above })}
            value={s.heat.above}
            disabled={!admin.open}
            onChange={(e) => setS({ ...s, heat: { ...s.heat, above: Number(e.target.value) } })}
            onPointerUp={() => save.mutate(s)}
            onPointerCancel={() => save.mutate(s)}
            onKeyUp={() => save.mutate(s)}
          />
        )}
        {!!p?.profiles.includes("power-saver") && <SwitchRow label={t("watch.q.saver")} hint={t("watch.q.saverHint")} checked={s.saver ?? true} disabled={!admin.open} onChange={(saver) => set({ ...s, saver })} />}
        <div className="row pt-4">
          <p className="mb-3 text-[15px] text-ivory-100">{t("server.q.who")}</p>
          <div className="flex flex-wrap gap-2">
            {(picking ? names : s.containers).map((n) => {
              const on = s.containers.includes(n);
              return (
                <button key={n} aria-pressed={on} disabled={!admin.open} className={on ? "pill-ivory h-8 px-3 text-[13px]" : "pill-line h-8 px-3 text-[13px]"} onClick={() => set({ ...s, containers: on ? s.containers.filter((x) => x !== n) : [...s.containers, n] })}>
                  {n}
                  {on && state.paused.includes(n) && <span className="text-ink-600">{t("server.q.asleep")}</span>}
                </button>
              );
            })}
            {!s.containers.length && !picking && proposed.length > 0 && (
              <button className="pill-red h-9 px-3 text-[13px]" disabled={!admin.open} onClick={() => set({ ...s, containers: proposed, night: { ...s.night, on: true } })}>
                {t("watch.q.propose", { n: proposed.length })}
              </button>
            )}
            <button className="pill-ghost h-8 px-3 text-[13px]" disabled={!admin.open} onClick={() => setPicking(!picking)} aria-expanded={picking}>
              {picking ? <Icon name="check" className="size-4" /> : null}
              {t(picking ? "server.q.done" : "server.q.choose")}
            </button>
          </div>
        </div>
        {!admin.open && <p className="mt-5 text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
      </section>
    </div>
  );
}
