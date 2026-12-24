import { useQuery } from "@tanstack/react-query";
import type { Container, Power } from "@nocturne/shared";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Icon } from "../Icon";
import { LoadError, SectionTitle, Segmented, Skeleton, Stat, SwitchRow } from "../ui";
import { useAdmin } from "./admin";
import { Cells, NightBand } from "./engine/Cells";
import { Lever } from "./engine/Facade";
import { Lantern } from "./engine/pieces";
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
  const chosen = s.containers;
  return (
    <>
      <section className="mb-16">
        {b ? (
          <>
            <div className="mb-6 flex flex-wrap items-end gap-x-12 gap-y-4">
              <Stat size="lg" value={b.level ?? "–"} unit="%" label={p.onMains ? t("server.w.mains") : t("server.w.onBattery")} />
              {b.health !== null && <Stat value={Math.round(b.health * 100)} unit="%" tone={b.health < 0.6 ? "late" : undefined} label={t("server.w.health")} />}
              {b.cycles !== null && <Stat value={b.cycles} label={t("server.w.cycles")} />}
            </div>
            <Cells level={b.level ?? 0} limit={b.limit ?? 100} health={b.health} />
          </>
        ) : (
          <p className="text-ivory-300">{t("server.w.noBattery")}</p>
        )}
        <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-2">
          {b && b.limit !== null && (
            <div>
              <h2 className="title mb-1 text-[17px] text-ivory-50">{t("server.w.limit")}</h2>
              <p className="mb-3 max-w-[52ch] text-[13.5px] leading-relaxed text-ivory-300">{t("server.w.limitHint")}</p>
              <Segmented label={t("server.w.limit")} value={b.limit} options={[60, 80, 100].map((n) => [n, `${n} %`] as const)} onChange={(limit) => admin.open && b.limitWritable && power.mutate({ limit })} />
              {!b.limitWritable && <p className="mt-3 text-sm text-ember-400">{t("server.w.limitRoot")}</p>}
            </div>
          )}
          {p && p.profiles.length > 0 && p.profile && (
            <div>
              <h2 className="title mb-3 text-[17px] text-ivory-50">{t("server.w.profile")}</h2>
              <Segmented label={t("server.w.profile")} value={p.profile} options={p.profiles.map((x) => [x, PROFILE[x] ? t(PROFILE[x]) : x] as const)} onChange={(profile) => admin.open && power.mutate({ profile })} />
            </div>
          )}
        </div>
      </section>

      <section>
        <div className="mb-7 flex flex-wrap items-center gap-x-7 gap-y-4">
          <Lever tone="brass" label={t("server.q.title")} checked={!asleep} disabled={!admin.open || now.isPending || (!asleep && !chosen.length)} onChange={(on) => now.mutate(on ? "wake" : "sleep")} />
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="title text-[clamp(1.4rem,2.4vw,1.8rem)] text-ivory-50">{t("server.q.title")}</h2>
            <p className="mt-1 max-w-[62ch] text-[15px] leading-relaxed text-ivory-200" role="status">
              {asleep ? t(state.why === "heat" ? "server.q.nowHeat" : state.why === "night" ? "server.q.nowNight" : "server.q.nowManual", { n: state.paused.length, t: ago(state.since) }) : t("server.q.lead")}
            </p>
            {!!state.waiting?.length && <p className="mt-1 text-sm text-ember-400">{t("watch.q.waiting", { names: state.waiting.join(", ") })}</p>}
          </div>
          <button className={asleep ? "pill-red" : "pill-line"} disabled={!admin.open || now.isPending || (!asleep && !chosen.length)} onClick={() => now.mutate(asleep ? "wake" : "sleep")}>
            {t(asleep ? "server.q.wake" : "server.q.sleep")}
          </button>
        </div>

        <NightBand from={s.night.from} to={s.night.to} on={s.night.on} disabled={!admin.open} onChange={(from, to) => set({ ...s, night: { ...s.night, from, to } })} />

        <div className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-2">
          <div>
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
          </div>
          <div>
            <SectionTitle
              action={
                <button className="pill-ghost" disabled={!admin.open} onClick={() => setPicking(!picking)} aria-expanded={picking}>
                  {picking ? <Icon name="check" className="size-4" /> : null}
                  {t(picking ? "server.q.done" : "server.q.choose")}
                </button>
              }
            >
              {t("server.q.who")}
            </SectionTitle>
            {picking ? (
              <div className="flex flex-wrap gap-2">
                {names.map((n) => {
                  const on = chosen.includes(n);
                  return (
                    <button key={n} aria-pressed={on} disabled={!admin.open} className={`${on ? "pill-ivory" : "pill-line"} h-10 px-3 text-[13px]`} onClick={() => set({ ...s, containers: on ? chosen.filter((x) => x !== n) : [...chosen, n] })}>
                      {n}
                    </button>
                  );
                })}
              </div>
            ) : chosen.length ? (
              <ul className="e-rest">
                {chosen.map((n, i) => {
                  const rests = state.paused.includes(n);
                  return (
                    <li key={`${n} ${rests}`} style={{ animationDelay: `${i * 110}ms` }}>
                      <Link href={`/server/containers?c=${encodeURIComponent(n)}`} className="group block text-center">
                        <Lantern glow={rests ? "paused" : "on"} fill={0.55} heat={0.3} seed={i} />
                        <span className="mt-1.5 block truncate text-[13.5px] font-medium text-ivory-100 underline-offset-4 group-hover:underline">{n}</span>
                        {rests && <span className="block text-[12.5px] text-ivory-300">{t("server.q.asleep")}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[15px] text-ivory-300">{t("eng.night.none")}</p>
            )}
            {!chosen.length && !picking && proposed.length > 0 && (
              <button className="pill-red mt-4" disabled={!admin.open} onClick={() => set({ ...s, containers: proposed, night: { ...s.night, on: true } })}>
                {t("watch.q.propose", { n: proposed.length })}
              </button>
            )}
          </div>
        </div>
        {!admin.open && <p className="mt-5 text-[13px] text-ivory-400">{t("server.needAdmin")}</p>}
      </section>
    </>
  );
}
