import type { DeadlineItem, ExamItem } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api";
import type { TimetableData } from "../../lib/school";
import { SectionTitle } from "../ui";
import { jobColor } from "./draw/systems";
import { give } from "./exports";
import { build, calendar, sessions, type Pick } from "./plan";
import type { PlanFrame, PlanScene } from "./sim/systems/planning";
import { erlang } from "./sim/systems/server";
import type { WorkerSource } from "./source";
import { useW } from "./words";
import { num } from "./worlds";

interface Beat {
  cpu: { use: number | null; cores: number };
  history: { cpu: number | null }[];
}
const lead = "-mt-2 mb-5 max-w-[70ch] text-[15px] leading-relaxed text-ivory-300";

/** The house's own server: how much more it can take, by the same formula as the desks above. */
export function ServerReal({ onPlay }: { onPlay: (p: Record<string, number>) => void }) {
  const { w } = useW();
  const beat = useQuery({ queryKey: ["pulse"], queryFn: () => api<Beat>("/api/host/pulse"), refetchInterval: 15_000, retry: false });
  const now = beat.data?.cpu.use;
  const peak = Math.max(0, ...(beat.data?.history ?? []).map((h) => h.cpu ?? 0));
  const [mine, setMine] = useState<{ use?: number; cores?: number }>({});
  const cores = mine.cores ?? beat.data?.cpu.cores ?? 4;
  const use = mine.use ?? Math.max(1, Math.round((now ?? 0.3) * 100));
  // One unit of time per request: the wait is told as a share of it.
  const wait = (k: number) => erlang((use / 100) * cores * k, 1, cores);
  const limit = useMemo(() => {
    let k = 0;
    while (k < 200 && erlang((use / 100) * cores * (k + 0.1), 1, cores) < 0.5) k += 0.1;
    return k;
  }, [use, cores]);
  if (beat.isLoading) return null;
  const field = "field num mt-1.5 block h-11 w-28 text-[15px]";
  return (
    <section className="lab-plate lit night lg:col-span-2">
      <SectionTitle
        action={
          <button
            className="pill-line"
            onClick={() => {
              // The same load on the desks above: at most twelve of them, half a second per request.
              const servers = Math.min(12, cores);
              onPlay({ servers, work: 0.5, policy: 3, rate: Math.max(1, Math.min(30, Math.round((servers * use) / 100 / 0.5))) });
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            {w("serveur.real.play")}
          </button>
        }
      >
        {w("serveur.real")}
      </SectionTitle>
      <p className={lead}>{now == null ? w("serveur.real.none") : w("serveur.real.lead", { p: num(now * 100), c: cores })}</p>
      <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-2">
      <div className="min-w-0">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <label className="text-[13px] text-ivory-400">
          {w("serveur.real.use")}
          <input type="number" min={1} max={99} className={field} value={use} onChange={(e) => setMine((m) => ({ ...m, use: Math.max(1, Math.min(99, Math.round(+e.target.value) || 1)) }))} />
        </label>
        <label className="text-[13px] text-ivory-400">
          {w("serveur.real.cores")}
          <input type="number" min={1} max={128} className={field} value={cores} onChange={(e) => setMine((m) => ({ ...m, cores: Math.max(1, Math.min(128, Math.round(+e.target.value) || 1)) }))} />
        </label>
        {peak > 0 && (
          <button className="link inline-flex min-h-11 items-center text-sm" onClick={() => setMine((m) => ({ ...m, use: Math.max(1, Math.min(99, Math.round(peak * 100))) }))}>
            {w("serveur.real.peak", { p: num(peak * 100) })}
          </button>
        )}
      </div>
      <p className="voice mt-7 max-w-[34ch] text-[clamp(1.05rem,1.6vw,1.25rem)] text-ivory-50">{limit >= 1 ? w("serveur.real.limit", { k: num(limit, 1) }) : w("serveur.real.now")}</p>
      <p className="mt-2 max-w-[70ch] text-[13px] leading-relaxed text-ivory-400">{w("serveur.real.note")}</p>
      </div>
      <table className="num w-full text-left text-[15px]">
        <thead className="text-[13px] text-ivory-400">
          <tr>
            <th className="py-2 pr-4 font-normal">{w("serveur.real.traffic")}</th>
            <th className="py-2 pr-4 font-normal">{w("serveur.real.load")}</th>
            <th className="py-2 font-normal">{w("serveur.real.wait")}</th>
          </tr>
        </thead>
        <tbody>
          {[1, 1.5, 2, 3, 5, 10].map((k) => {
            const q = wait(k);
            const over = !Number.isFinite(q);
            return (
              <tr key={k} className="border-t border-white/[.07]">
                <td className="py-2.5 pr-4 text-ivory-100">×{num(k, k % 1 ? 1 : 0)}</td>
                <td className="py-2.5 pr-4 text-ivory-100">{num(use * k)} %</td>
                <td className={`py-2.5 ${over ? "text-crimson-400" : q > 0.5 ? "text-ember-400" : "text-ivory-100"}`}>{over ? w("serveur.real.full") : q < 0.005 ? "0 %" : `${num(q * 100)} %`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </section>
  );
}

/** The best plan at this moment, looked at twice a second. */
function useBest(source: WorkerSource | null) {
  const [v, setV] = useState<{ best: Int16Array; scene: PlanScene } | null>(null);
  useEffect(() => {
    if (!source) return;
    let was = "";
    const read = () => {
      const f = source.cur as PlanFrame | null;
      const scene = source.scene as PlanScene | null;
      if (!f?.best || !scene?.jobs || document.hidden) return;
      const key = `${f.epoch}/${scene.from}/${scene.slots.length}/${f.best.join()}`;
      if (key !== was) ((was = key), setV({ best: f.best, scene }));
    };
    read();
    const i = setInterval(read, 500);
    return () => clearInterval(i);
  }, [source]);
  return v;
}

/** Exams and work to hand in, placed in the evenings and weekends that classes leave free. */
export function PlanReal({ source, real, onPlay }: { source: WorkerSource | null; real: boolean; onPlay: (s: PlanScene | undefined) => void }) {
  const { w, lang } = useW();
  const exams = useQuery({ queryKey: ["exams"], queryFn: () => api<ExamItem[]>("/api/exams") });
  const deadlines = useQuery({ queryKey: ["deadlines"], queryFn: () => api<DeadlineItem[]>("/api/deadlines") });
  const classes = useQuery({ queryKey: ["timetable"], queryFn: () => api<TimetableData>("/api/timetable"), retry: false });
  const best = useBest(source);
  const [hours, setHours] = useState<Record<string, number>>({});
  const [free, setFree] = useState({ week: [18, 21], end: [10, 17] });
  const items = useMemo<Pick[]>(() => {
    const now = Date.now();
    const far = now + 21 * 86400_000;
    const near = (s: string) => Date.parse(s) > now && Date.parse(s) < far;
    return [
      ...(exams.data ?? []).filter((e) => near(e.startsAt)).map((e) => ({ id: e.id, name: e.title, due: e.startsAt, hours: 5, weight: 3 })),
      ...(deadlines.data ?? []).filter((d) => !d.completed && (d.category === "academic" || d.category === "project") && near(d.dueAt)).map((d) => ({ id: d.id, name: d.title, due: d.dueAt, hours: 3, weight: 2 })),
    ]
      .sort((a, b) => a.due.localeCompare(b.due))
      .slice(0, 8);
  }, [exams.data, deadlines.data]);
  const picks = items.map((i) => ({ ...i, hours: hours[i.id] ?? i.hours })).filter((i) => i.hours > 0);
  const work = picks.reduce((s, p) => s + p.hours, 0);
  const scene = useMemo(() => (picks.length ? build(picks, classes.data?.seances ?? [], free, new Date()) : null), [JSON.stringify(picks), classes.data, free]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = exams.isLoading || deadlines.isLoading || classes.isLoading;
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric", month: "long" });
  const list = best && real ? sessions(best.scene, best.best) : [];
  const hour = (which: "week" | "end", i: 0 | 1) => (
    <select className="field num h-11 w-20 text-[15px]" aria-label={`${w(which === "week" ? "planning.real.weekday" : "planning.real.weekend")}, ${w(i ? "planning.real.to" : "planning.real.from")}`} value={free[which][i]} onChange={(e) => setFree((f) => ({ ...f, [which]: i ? [Math.min(f[which][0]!, +e.target.value - 1), +e.target.value] : [+e.target.value, Math.max(f[which][1]!, +e.target.value + 1)] }))}>
      {Array.from({ length: 16 }, (_, k) => 7 + k + i).map((h) => (
        <option key={h} value={h}>
          {h} h
        </option>
      ))}
    </select>
  );
  return (
    <section className="lab-plate lit night lg:col-span-2">
      {best && (
        <ul className="mb-10 flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-ivory-200">
          {best.scene.jobs.map((j, i) => (
            <li key={i} className="flex min-w-0 items-center gap-2">
              <span className="size-3 shrink-0 rounded-[2px]" style={{ background: jobColor(i) }} aria-hidden="true" />
              <span className="truncate">{j.name}</span>
              <span className="num text-ivory-500">{j.hours} h</span>
            </li>
          ))}
        </ul>
      )}
      <SectionTitle
        action={
          real && (
            <button className="pill-line" onClick={() => onPlay(undefined)}>
              {w("planning.real.example")}
            </button>
          )
        }
      >
        {w("planning.real")}
      </SectionTitle>
      <p className={lead}>{w("planning.real.lead")}</p>
      {loading ? null : !items.length ? (
        <p className="text-[15px] text-ivory-400">{w("planning.real.none")}</p>
      ) : (
        <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
          <div className="min-w-0">
            <ul>
              {items.map((i) => (
                <li key={i.id} className="row flex items-center gap-4 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-ivory-100">{i.name}</span>
                    <span className="block text-[13px] text-ivory-400">{day.format(new Date(i.due))}</span>
                  </span>
                  <input type="number" min={0} max={20} className="field num h-11 w-20 text-right text-[15px]" aria-label={w("planning.real.hours", { n: i.name })} value={hours[i.id] ?? i.hours} onChange={(e) => setHours((s) => ({ ...s, [i.id]: Math.max(0, Math.min(20, Math.round(+e.target.value) || 0)) }))} />
                  <span className="text-[13px] text-ivory-400">h</span>
                </li>
              ))}
            </ul>
            {(["week", "end"] as const).map((k) => (
              <div key={k} className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-ivory-200">
                <span className="basis-full sm:basis-52">{w(k === "week" ? "planning.real.weekday" : "planning.real.weekend")}</span>
                {hour(k, 0)}
                <span>{w("planning.real.to")}</span>
                {hour(k, 1)}
              </div>
            ))}
            {scene && work > scene.slots.length && <p className="mt-4 text-[14px] text-ember-400">{w("planning.real.tight", { n: scene.slots.length, m: work })}</p>}
            <button
              className="pill-red mt-5"
              disabled={!scene?.slots.length}
              onClick={() => {
                onPlay(scene!);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              {w("planning.real.go")}
            </button>
          </div>
          {list.length > 0 && (
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ivory-100">{w("planning.real.result")}</h3>
                <button className="pill-line" onClick={() => give("nocturne-planning.ics", new Blob([calendar(list)], { type: "text/calendar" }))}>
                  {w("planning.real.ics")}
                </button>
              </div>
              <ul>
                {list.map((s, i) => (
                  <li key={i} className="row flex items-baseline gap-3 py-2 text-[15px]">
                    <span className="size-3 shrink-0 self-center rounded-[2px]" style={{ background: jobColor(s.job) }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-ivory-100">{s.name}</span>
                    <span className={`num shrink-0 text-[13px] ${s.late ? "text-ember-400" : "text-ivory-400"}`}>
                      {new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(s.start)}, {s.start.getHours()} h – {s.end.getHours() || 24} h{s.late ? `, ${w("planning.real.late")}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
