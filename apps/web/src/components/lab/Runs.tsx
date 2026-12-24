import type { LabSimRun } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { useT } from "../../i18n";
import { SectionTitle, Segmented } from "../ui";
import { Overlay, TINTS } from "./charts";
import { useCurves } from "./Panels";
import { storyOf, type PlaceId } from "./sim/core";
import type { WorkerSource } from "./source";
import { useW } from "./words";
import { num } from "./worlds";

export interface PastRun {
  id: string;
  name: string;
  params: Record<string, number>;
  x: number[];
  y: Record<string, number[]>;
}

/** This run against the ones before it, and those that were kept. */
export function Runs({ place, source, params, names, measures, before }: { place: PlaceId; source: WorkerSource | null; params: Record<string, number>; names: (id: string) => string; measures: { id: string; label: string; digits: number }[]; before: PastRun[] }) {
  const { w } = useW();
  const t = useT();
  const qc = useQueryClient();
  const live = useCurves(source);
  const kept = useQuery({ queryKey: ["lab", "sim-runs", place], queryFn: () => api<LabSimRun[]>(`/api/lab/sim-runs?place=${place}`) });
  const [measure, setMeasure] = useState(measures[0]?.id ?? "");
  const [off, setOff] = useState<Set<string>>(new Set());
  const key = measures.find((m) => m.id === measure) ?? measures[0];
  const list = [...(kept.data ?? []).map((r) => ({ ...r, kept: true })), ...before.map((r) => ({ ...r, kept: false }))];
  const on = list.filter((r) => !off.has(r.id)).slice(0, 7);
  if (!key) return null;
  const line = (r: { name: string; x: number[]; y: Record<string, number[]> }) => ({ name: r.name, x: r.x, y: r.y[key.id] ?? r.x.map(() => 0) });
  const now = live.x.length > 1 ? [line({ name: w("runs.now"), ...live })] : [];
  // What differs from the run being played, so that the name can say it.
  const what = (p: Record<string, number>) =>
    Object.keys(params)
      .filter((k) => p[k] !== undefined && p[k] !== params[k])
      .slice(0, 3)
      .map((k) => `${names(k).toLowerCase()} ${num(p[k]!, Number.isInteger(p[k]) ? 0 : 2)}`)
      .join(", ");
  const keep = async () => {
    const s = storyOf(source!.curves, 300);
    if (!s) return;
    const name = await askText({ title: w("runs.keep"), label: w("runs.name"), value: w("runs.default", { n: (kept.data?.length ?? 0) + 1 }) });
    if (!name?.trim()) return;
    try {
      await api("/api/lab/sim-runs", { body: { place, name: name.trim(), params, x: s.x, y: s.y } });
      void qc.invalidateQueries({ queryKey: ["lab", "sim-runs", place] });
    } catch (e) {
      toast(e instanceof ApiError && e.status < 500 ? e.message : t("common.error"), { tone: "err" });
    }
  };
  return (
    <section>
      <SectionTitle
        action={
          <button className="pill-line" disabled={!now.length} onClick={() => void keep()}>
            {w("runs.keep")}
          </button>
        }
      >
        {w("runs")}
      </SectionTitle>
      <p className="-mt-2 mb-4 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">{w("runs.lead")}</p>
      {measures.length > 1 && <Segmented className="mb-5" label={w("sweep.measure")} value={key.id} options={measures.map((m) => [m.id, m.label] as const)} onChange={setMeasure} />}
      {now.length + on.length > 0 && <Overlay runs={[...now, ...on.map(line)]} digits={key.digits} label={w("runs")} />}
      {list.length > 0 && (
        <ul className="mt-4 max-w-3xl">
          {list.map((r) => {
            const k = on.indexOf(r);
            return (
              <li key={r.id} className="row flex items-center gap-4 py-1">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-4 accent-[#D7263D]" checked={!off.has(r.id)} onChange={() => setOff((s) => (s.has(r.id) ? new Set([...s].filter((i) => i !== r.id)) : new Set([...s, r.id])))} />
                  <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: k < 0 ? "#3A3A40" : TINTS[(k + now.length) % TINTS.length] }} aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] text-ivory-100">{r.name}</span>
                    <span className="block truncate text-[13px] text-ivory-400">{what(r.params) || w("runs.same")}</span>
                  </span>
                </label>
                {r.kept && (
                  <button className="link inline-flex min-h-10 items-center text-sm" onClick={() => void api(`/api/lab/sim-runs/${r.id}`, { method: "DELETE" }).then(() => qc.invalidateQueries({ queryKey: ["lab", "sim-runs", place] }))}>
                    {t("lab.delete")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
