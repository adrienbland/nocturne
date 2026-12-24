import type { LightOutput, LightScene } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { LitKeyboard } from "../components/lights/LitKeyboard";
import { Pair } from "../components/lights/Pair";
import { useLightsSave, useLightsState } from "../components/lights/query";
import { AdminBar, useAdmin } from "../components/server/admin";
import { KeyboardSetup } from "../components/server/KeyboardSetup";
import { Confirm, StateDot, useAgo, useSend } from "../components/server/kit";
import { NightBand } from "../components/server/engine/Cells";
import { Organ } from "../components/server/engine/Organ";
import { EngineInk } from "../components/server/engine/pieces";
import { usePresent } from "../components/server/engine/present";
import { LoadError, PageHeader, SectionTitle, Skeleton, Switch, SwitchRow } from "../components/ui";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";

export function LightsPage() {
  const t = useT();
  usePresent();
  const q = useLightsState(5000);
  const save = useLightsSave();
  const [pairing, setPairing] = useState(false);
  const [lit, setLit] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const tall = useRef(0);
  const [inSight, setInSight] = useState(true);
  const away = lit && !inSight;
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => {
      if (e!.isIntersecting) tall.current = e!.boundingClientRect.height;
      setInSight(e!.intersectionRatio > 0.4);
    }, { threshold: [0, 0.4, 1] });
    if (place.current) o.observe(place.current);
    return () => o.disconnect();
  }, []);
  const see = useSend((scene: LightScene) => api("/api/lights/test", { body: { scene } }), []);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const s = q.data?.settings;
  const pcs = q.data?.outputs.filter((o) => o.kind === "pc") ?? [];
  return (
    <>
      <EngineInk />
      <PageHeader title={t("nav.lights")} lead={t("lights.lead")} />
      <AdminBar />
      <section className="mb-14">
        {s && <Organ scenes={s.scenes} now={q.data?.scene ?? null} onSee={(x) => see.mutate(x)} onTurn={(x, v) => save.mutate({ scenes: { [x]: v } })} />}
        <div ref={place} style={{ minHeight: away ? tall.current : undefined }}>
          {/* Lit while it is out of sight: it comes along, small, in a corner. */}
          <div className={away ? "panel animate-sheet-in fixed bottom-24 right-4 z-30 w-[min(26rem,calc(100vw-2rem))] !bg-ink-950 p-3 shadow-2xl lg:bottom-6" : "panel p-3 sm:p-6"}>
            <LitKeyboard label={t("lights.preview")} onLit={setLit} />
          </div>
        </div>
        <p className="mt-3 text-[14px] text-ivory-200" role="status">
          {q.data?.scene ? t("lights.now", { s: t(`lights.scene.${q.data.scene}`) }) : t(lit ? "lights.trying" : "lights.nowNone")}
        </p>
        <p className="mt-1 max-w-[64ch] text-[13px] leading-relaxed text-ivory-300">{t("lights.whatLead")}</p>
      </section>
      {!q.data || !s ? (
        <Skeleton className="h-72" />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-2">
          <section>
            <SectionTitle
              action={
                <button className={pcs.length ? "pill-line" : "pill-red"} onClick={() => setPairing(true)}>
                  {t("lights.pair.open")}
                </button>
              }
            >
              {t("lights.outputs")}
            </SectionTitle>
            {!pcs.length && <p className="mb-3 max-w-[62ch] text-[15px] leading-relaxed text-ivory-300">{t("lights.noPc")}</p>}
            <ul>
              {q.data.outputs.map((o) => (
                <Output key={o.id} o={o} onEnable={(v) => save.mutate({ outputs: { [o.id]: v } })} />
              ))}
            </ul>
          </section>
          <section>
            <SectionTitle>{t("lights.how")}</SectionTitle>
            <Brightness value={s.brightness} onChange={(brightness) => save.mutate({ brightness })} />
            <SwitchRow label={t("lights.quiet")} hint={t("lights.quietHint")} checked={s.quiet.on} onChange={(on) => save.mutate({ quiet: { ...s.quiet, on } })} />
            {s.quiet.on && (
              <>
                <NightBand from={s.quiet.from} to={s.quiet.to} on disabled={false} onChange={(from, to) => save.mutate({ quiet: { ...s.quiet, from, to } })} />
                <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-ivory-300">
                  {t("lights.from")}
                  <input type="time" className="field w-auto" aria-label={t("lights.from")} value={s.quiet.from} onChange={(e) => e.target.value && save.mutate({ quiet: { ...s.quiet, from: e.target.value } })} />
                  {t("lights.to")}
                  <input type="time" className="field w-auto" aria-label={t("lights.to")} value={s.quiet.to} onChange={(e) => e.target.value && save.mutate({ quiet: { ...s.quiet, to: e.target.value } })} />
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {pairing && <Pair onClose={() => setPairing(false)} />}
    </>
  );
}

/** Follows the finger; saved once it is let go. */
function Brightness({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useT();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => v !== value && onChange(v);
  return (
    <label className="row flex min-h-14 flex-wrap items-center justify-between gap-x-5 gap-y-1 py-2">
      <span className="text-[15px] text-ivory-100">{t("lights.brightness")}</span>
      <span className="num flex items-center gap-3 text-sm text-ivory-300">
        <input type="range" min={0.1} max={1} step={0.1} value={v} onChange={(e) => setV(Math.round(Number(e.target.value) * 10) / 10)} onPointerUp={done} onKeyUp={done} onBlur={done} className="h-10 w-44 accent-crimson-500" />
        <span className="w-12 text-right">{Math.round(v * 100)} %</span>
      </span>
    </label>
  );
}

function Output({ o, onEnable }: { o: LightOutput; onEnable: (v: boolean) => void }) {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const [gone, setGone] = useState(false);
  const [setup, setSetup] = useState(false);
  const test = useSend(() => api("/api/lights/test", { body: { output: o.id } }), []);
  const drop = useSend(() => api(`/api/server/keys/${o.id.slice(3)}`, { method: "DELETE" }), ["lights", "api-keys"]);
  const name = o.kind === "pc" ? o.name : t("lights.laptop");
  const detail =
    o.kind === "pc"
      ? o.connected
        ? t("lights.connected", { t: ago(o.at) })
        : o.at
          ? t("lights.seen", { t: ago(o.at) })
          : t("lights.never")
      : t(({ keys: "lights.laptop.keys", zones: "lights.laptop.zones", "no-access": "server.kb.noAccess", "no-device": "server.kb.noDevice" } as Record<string, MessageKey>)[o.detail ?? ""] ?? "srv.noAgent");
  return (
    <li className="row flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
      <StateDot tone={o.connected ? "on" : "off"} />
      <span className="min-w-0 flex-1 basis-52">
        <span className="block truncate text-[15px] text-ivory-100">{name}</span>
        <span className="block text-[13px] leading-snug text-ivory-400">{detail}</span>
      </span>
      <span className="ml-auto flex items-center gap-1">
        {o.kind === "pc" && (
          <button className="pill-ghost text-crimson-400" disabled={!admin.open} onClick={() => setGone(true)}>
            {t("lights.unpair")}
          </button>
        )}
        {o.kind === "laptop" && o.connected && (
          <button className="pill-ghost" onClick={() => setSetup(true)}>
            {t("server.kb.open")}
          </button>
        )}
        <button className="pill-ghost" disabled={!o.connected || test.isPending} onClick={() => test.mutate()}>
          {t("lights.test")}
        </button>
        <Switch checked={o.enabled} label={t("lights.use", { name })} onChange={onEnable} />
      </span>
      {gone && (
        <Confirm title={t("lights.unpairTitle", { name })} action={t("lights.unpair")} onYes={() => drop.mutate()} onClose={() => setGone(false)}>
          <p>{t("lights.unpairLead")}</p>
        </Confirm>
      )}
      {setup && <KeyboardSetup onClose={() => setSetup(false)} />}
    </li>
  );
}
