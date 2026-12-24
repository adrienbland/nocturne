import type { LabNight } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { SwitchRow } from "../../ui";
import { Person } from "../people";
import { Slider } from "../Slider";
import { useAct, useQueue } from "./api";

/** Who waits, why nothing moves, and what the nights are allowed to do. */
export function QueuePanel({ admin }: { admin: boolean }) {
  const t = useT();
  const q = useQueue();
  const [open, setOpen] = useState(false);
  const leave = useAct((id: string) => api(`/api/lab/queue/${id}`, { method: "DELETE" }));
  if (!q.data) return null;
  const { waiting, night, why } = q.data;
  return (
    <section className="lab-plate lit night">
      <h3 className="title mb-4 text-[1.15rem] text-ivory-50">{t("md.n.title")}</h3>
      {waiting.length ? (
        <ul>
          {waiting.map((w, i) => (
            <li key={w.id} className="row flex items-center gap-3 py-2">
              <Person size={42} still pose={w.when === "night" ? "sleep" : "idle"} hold={w.when === "night" ? null : "book"} cloak={i ? "ivory" : "crimson"} seed={i * 5} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14.5px] font-semibold text-ivory-50">{w.name}</span>
                <span className="num block text-[13px] text-ivory-400">{t("md.n.line", { n: w.rows, s: w.steps, w: t(`md.n.${w.when}` as MessageKey) })}</span>
                {w.error && <span className="block text-[13px] text-crimson-300">{w.error}</span>}
              </span>
              <button className="pill-ghost min-h-10 shrink-0 px-3" aria-label={`${t("md.n.remove")} : ${w.name}`} title={t("md.n.remove")} disabled={leave.isPending} onClick={() => leave.mutate(w.id)}>
                <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
                  <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[14.5px] text-ivory-400">{t("md.n.empty")}</p>
      )}
      {waiting.length > 0 && why && <p className="mt-3 text-[14px] leading-relaxed text-ivory-300">{t(`md.n.why.${why}` as MessageKey, { a: night.from, b: night.to })}</p>}
      <button className="pill-ghost -ml-3 mt-2" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t(open ? "lab.m.less" : "md.n.set")}
      </button>
      {open && <Nights key={JSON.stringify(night)} night={night} admin={admin} />}
    </section>
  );
}

function Nights({ night, admin }: { night: LabNight; admin: boolean }) {
  const t = useT();
  const set = useAct((b: Partial<LabNight>) => api("/api/lab/night", { method: "PUT", body: b }));
  const [cool, setCool] = useState(night.cool);
  const off = !admin || set.isPending;
  return (
    <div className="mt-2 grid gap-4">
      <div className="flex gap-3">
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="flex-1 text-[13.5px] text-ivory-300">
            {t(`md.n.${k}` as MessageKey)}
            <select className="field num mt-1 w-full" disabled={off} value={night[k]} onChange={(e) => set.mutate({ [k]: Number(e.target.value) })}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <SwitchRow label={t("md.n.eco")} hint={t("md.n.ecoHint")} checked={night.eco} disabled={off} onChange={(eco) => set.mutate({ eco })} />
      <label className="block text-[14px] text-ivory-200">
        <span className="flex justify-between gap-3">
          {t("md.n.cool")} <span className="num text-ivory-50">{cool} °C</span>
        </span>
        <Slider min={45} max={80} step={1} value={cool} label={t("md.n.cool")} onChange={setCool} onCommit={(v) => admin && v !== night.cool && set.mutate({ cool: v })} />
      </label>
      {!admin && <p className="text-[13px] text-ivory-400">{t("lab.m.needAdmin")}</p>}
    </div>
  );
}
