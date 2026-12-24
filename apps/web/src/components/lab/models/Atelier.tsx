import type { LabHostState, LabLine, LabRun } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { MenuButton } from "../../ContextMenu";
import { AdminBar, bytes, useAdmin } from "../../server/admin";
import { LoadError, Meter, SectionTitle, Skeleton } from "../../ui";
import { Duel } from "./Duel";
import { Machine } from "./Machine";
import { Marks, Versions } from "./Marks";
import { Mountain } from "./scene/Mountain";
import { Plan } from "./scene/Plan";
import { WorkshopView } from "./scene/Workshop";
import { Setup, TrainForm } from "./Train";
import { baseName, percent, recites, useAct, useHost, useLines, usePaper, type Order } from "./api";
import { Confidence, Hardest, Instruments, Progress, Takeaway } from "./Instruments";
import { Star } from "./Atlas";
import { Glass } from "./Glass";
import { QueuePanel } from "./Queue";
import { Part } from "./Reports";
import "../lab.css";
import "./models.css";

type Action = "stop" | "resume" | "install" | "uninstall" | "export" | "delete";

export function useClock() {
  const t = useT();
  return (s: number) => (s < 60 ? t("lab.m.seconds", { n: Math.max(1, Math.round(s)) }) : s < 3600 ? t("lab.m.minutes", { n: Math.round(s / 60) }) : t("lab.m.hours", { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) }));
}

/** Trainings whose ceremony was already seen on this device. */
const SEEN = "nocturne.lab.sealed";
const sealed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const markSealed = (id: string) => {
  try {
    localStorage.setItem(SEEN, JSON.stringify([...new Set([...sealed(), id])].slice(-200)));
  } catch {
    /* private window: it will play again */
  }
};

export function Atelier({ order, onOrdered, onData, onPlug, onIdeas }: { order: Order | null; onOrdered: () => void; onData: () => void; onPlug: () => void; onIdeas: () => void }) {
  const t = useT();
  const host = useHost();
  const admin = useAdmin();
  const lines = useLines(!!host.data?.job);
  const [picked, setPicked] = useState("");
  const [making, setMaking] = useState(!!order);
  const h = host.data;
  // The end of a job changes the marks: read them at once.
  const job = h?.job?.id;
  useEffect(() => void lines.refetch(), [job]);
  if (host.isLoading) return <Skeleton className="h-[460px]" />;
  if (!h)
    return (
      <>
        {host.error instanceof ApiError && (host.error.body as { noAgent?: boolean } | null)?.noAgent ? <p className="mb-14 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("lab.m.noAgent")}</p> : <LoadError onRetry={() => void host.refetch()} />}
        <Truth />
      </>
    );
  const all = lines.data?.lines ?? [];
  const run = h.runs.find((r) => r.id === picked) ?? h.runs.find((r) => r.id === h.job?.id) ?? h.runs.find((r) => r.id === all[0]?.versions[0]?.runId) ?? h.runs[0];
  const line = all.find((l) => l.versions.some((v) => v.runId === run?.id));
  const alone = h.runs.filter((r) => !all.some((l) => l.versions.some((v) => v.runId === r.id)));
  const started = (id: string) => (onOrdered(), setPicked(id), setMaking(false), window.scrollTo({ top: 0, behavior: "smooth" }));
  return (
    <>
      <AdminBar />
      {!h.env.ready && (
        <div className="mb-10">
          <Setup host={h} admin={admin.open} />
        </div>
      )}
      {run ? <RunStage key={run.id} run={run} line={line} host={h} admin={admin.open} onPlug={onPlug} /> : (
        <>
          <WorkshopView host={h} title={t("nav.models")} />
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <p className="max-w-[60ch] text-[15.5px] leading-relaxed text-ivory-200">{t("md.a.none")}</p>
            <button className="pill-red" onClick={onIdeas}>
              {t("md.s.pick")}
            </button>
          </div>
        </>
      )}
      {(all.length > 0 || alone.length > 0) && (
        <section className="mt-12">
          <SectionTitle>{t("lab.v.all")}</SectionTitle>
          <ul className="mdl-bench night">
            {all.map((l) => {
              const v = l.versions.find((x) => x.runId === l.active) ?? l.versions[0];
              const of = (who: string[]) => v?.scores.filter((x) => who.includes(x.who) && x.done).reduce<number | null>((m, x) => Math.max(m ?? 0, x.score), null) ?? null;
              return <Stand key={l.id} on={l === line} name={l.name} note={l.jobs.length ? l.jobs.map((j) => t(`lab.j.${j}` as MessageKey)).join(", ") : t("lab.v.noJob")} busy={l.jobs.length > 0} score={of(["lora"])} rival={of(["nearest", "frequent", "small", "rule"])} onClick={() => setPicked(v?.runId ?? "")} />;
            })}
            {alone.map((r) => (
              <Stand key={r.id} on={r.id === run?.id} name={r.name} note={`${fmtDayMonth(new Date(r.startedAt))}, ${t(`lab.m.st.${r.status}` as MessageKey)}`} onClick={() => setPicked(r.id)} />
            ))}
            {h.env.ready && (
              <li>
                <button className="mdl-stand" onClick={() => setMaking(true)}>
                  <span className="mdl-hole" aria-hidden="true">
                    <svg viewBox="0 0 20 20">
                      <path d="M10 4v12M4 10h12" />
                    </svg>
                  </span>
                  <span className="mdl-stand-name">{t("lab.m.new")}</span>
                </button>
              </li>
            )}
          </ul>
        </section>
      )}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        {line && <Versions line={line} selected={run!.id} onSelect={setPicked} host={h} admin={admin.open} onStarted={started} />}
        <div className={`grid grid-cols-[minmax(0,1fr)] content-stretch gap-6 ${line ? "" : "lg:col-span-2 lg:grid-cols-2"}`}>
          <QueuePanel admin={admin.open} />
          <Machine host={h} admin={admin.open} />
        </div>
      </div>
      {run && <RunStory key={`story ${run.id}`} run={run} line={line} host={h} admin={admin.open} onData={onData} />}
      {h.env.ready && (making || (!all.length && !alone.length)) && (
        <Shown on={making}>
          <TrainForm key={order?.dataset ?? ""} order={order} host={h} admin={admin.open} onStarted={started} onQueued={() => (onOrdered(), setMaking(false))} onData={onData} />
        </Shown>
      )}
      <Truth />
    </>
  );
}

/** Comes into view when it was asked for. */
function Shown({ on, children }: { on: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (on) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [on]);
  return (
    <div ref={ref} className="mt-14 scroll-mt-24">
      {children}
    </div>
  );
}

/** A trained model on the bench: its lens when it passed its exam, an empty ring otherwise. */
function Stand({ on, name, note, busy, score = null, rival, onClick }: { on: boolean; name: string; note: string; busy?: boolean; score?: number | null; rival?: number | null; onClick: () => void }) {
  return (
    <li>
      <button className="mdl-stand" aria-current={on || undefined} onClick={onClick}>
        {score === null ? <span className="mdl-hole" aria-hidden="true" /> : <Glass score={score} rival={rival} busy={busy} />}
        <span className="mdl-stand-name break-words">{name}</span>
        <span className="mdl-stand-note" data-calm={!busy || undefined}>
          {note}
        </span>
      </button>
    </li>
  );
}

/** The scene, what is happening in one sentence, and the next thing to do. */
function RunStage({ run, line, host, admin, onPlug }: { run: LabRun; line?: LabLine; host: LabHostState; admin: boolean; onPlug: () => void }) {
  const t = useT();
  const clock = useClock();
  const act = useAct((a: Action) => api(`/api/lab/runs/${run.id}`, { body: { action: a } }));
  const [party, setParty] = useState<{ line: string } | null>(null);
  const version = line?.versions.find((v) => v.runId === run.id);
  const mark = version?.scores.find((s) => s.who === "lora");
  const job = host.job?.id === run.id ? host.job : null;
  const on = run.status === "running";
  const seal = () => {
    markSealed(run.id);
    setParty({ line: mark ? (mark.metric === "exact" ? t("lab.w.sealExact", { n: Math.round(mark.score * mark.total), m: mark.total }) : t("lab.w.sealClose", { p: percent(mark.score) })) : t("lab.w.sealPlain") });
  };
  // Once per training: when it ends under your eyes, or the first time you come back to it.
  useEffect(() => {
    if (run.status === "done" && mark && !sealed().includes(run.id)) seal();
  }, [run.status, !!mark]);
  const best = baseName(host.bases, run.base);
  const phase = run.paused ? t(`lab.w.paused.${run.paused}` as MessageKey, { t: run.gpuTemp ?? 0 }) : run.exam ? t("lab.w.examining") : t(`lab.m.phase.${run.phase}` as MessageKey);
  return (
    <section>
      <div className="mb-5 flex items-start gap-3 sm:items-end">
        <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h2 className="title break-words text-[1.7rem] leading-tight text-ivory-50">{line?.name ?? run.name}</h2>
            <p className="mt-1 text-sm text-ivory-300">{version ? t("lab.w.versionLine", { v: version.n, base: best, n: run.rows.train, steps: run.steps }) : t("lab.m.runLine", { base: best, n: run.rows.train, steps: run.steps })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {on && (
              <button className="pill-line" disabled={!admin || act.isPending} onClick={() => act.mutate("stop")}>
                {t(act.isPending ? "lab.m.stopping" : "lab.m.stop")}
              </button>
            )}
            {!on && !!run.resume && (
              <button className="pill-red" title={t("md.a.resumeHint", { n: run.resume })} disabled={!admin || !!host.job || act.isPending} onClick={() => act.mutate("resume")}>
                {t("md.a.resume", { n: run.resume })}
              </button>
            )}
            {run.status === "done" && !run.installed && !run.installing && (
              <button className="pill-red" disabled={!admin || !!host.job || act.isPending} onClick={() => act.mutate("install")}>
                {t("lab.m.install")}
              </button>
            )}
            {run.installed && line && !line.jobs.length && (
              <button className="pill-red" onClick={onPlug}>
                {t("lab.w.plug")}
              </button>
            )}
          </div>
        </div>
        {!on && (
          <MenuButton
            label={t("lab.actions", { name: run.name })}
            build={() => [
              run.status === "done" && { label: t("lab.w.replay"), run: seal },
              !!run.installed && { label: t("lab.m.uninstall"), disabled: !admin, run: () => act.mutate("uninstall") },
              { label: t("lab.m.delete"), danger: true, disabled: !admin || !!job, run: () => confirm(t(run.installed ? "lab.m.deleteBoth" : "lab.m.deleteSure", { name: run.name })) && act.mutate("delete") },
            ]}
          />
        )}
      </div>
      <WorkshopView run={run} host={host} title={run.name} party={party} onPartyEnd={() => setParty(null)} />
      {(on || run.installing) && (
        <div className="mt-5" role="status">
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
            <span className="text-[15px] text-ivory-100">{run.installing ? t("lab.m.installing", { name: run.installing }) : phase}</span>
            <span className="num text-sm text-ivory-300">
              {run.phase === "training" && on && t("lab.m.stepOf", { n: run.step, m: run.steps })}
              {(run.phase === "before" || run.phase === "after") && on && run.examTotal > 0 && t("lab.w.examOf", { n: run.examDone, m: run.examTotal })}
              {run.eta !== null && run.step > 1 && !run.paused && `, ${t("lab.m.left", { t: clock(run.eta) })}`}
              {!!run.speed && `, ${t("lab.w.speed", { n: run.speed.toLocaleString("fr-FR") })}`}
            </span>
          </div>
          <Meter value={run.installing || run.phase === "downloading" ? (job?.progress ?? 0) : run.steps ? run.step / run.steps : 0} label={phase} className="h-2.5" />
          {run.reading && on && (
            <p className="mt-3 line-clamp-2 min-h-[1.5em] text-[14px] text-ivory-400">
              {t("lab.w.reading")} <span className="text-ivory-200">{run.reading.prompt}</span> {t("lab.w.mustSay")} <span className="font-semibold text-ivory-50">{run.reading.answer.split("\n")[0]}</span>
            </p>
          )}
        </div>
      )}
      {run.status === "failed" && <p role="alert" className="mt-5 max-w-[70ch] text-[15px] leading-relaxed text-crimson-300">{t("lab.m.failed", { why: run.error ?? "?" })}</p>}
      {run.status === "stopped" && <p className="mt-5 text-[15px] text-ivory-300">{t("lab.m.stopped", { n: run.step, m: run.steps })} {!!run.resume && t("md.a.resumeHint", { n: run.resume })}</p>}
      {run.installError && <p role="alert" className="mt-5 max-w-[70ch] text-[15px] text-crimson-300">{t("lab.m.installFailed", { why: run.installError })}</p>}
    </section>
  );
}

/** What the training was: the slope, the network, the duel, the marks. */
function RunStory({ run, line, host, admin, onData }: { run: LabRun; line?: LabLine; host: LabHostState; admin: boolean; onData: () => void }) {
  const t = useT();
  const lines = useLines();
  const version = line?.versions.find((v) => v.runId === run.id);
  const paper = usePaper(version?.runId, `${run.status}${version?.scores.map((s) => s.who + s.done).join()}`);
  const late = recites(run);
  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
      {(run.loss.length > 1 || run.status === "running") && (
        <Part title={t("lab.w.mountain")} lead={t("lab.w.mountainLead")} wide>
          <Mountain run={run} />
          {late !== null && <p className="mt-4 max-w-[64ch] border-l-2 border-crimson-500 pl-4 text-[15px] leading-relaxed text-ivory-200">{t(run.kept ? "lab.w.keptBest" : "lab.m.recites", { n: run.kept ?? late })}</p>}
        </Part>
      )}
      {(run.arch || run.status === "running") && (
        <Part title={t("lab.w.plan")} lead={t("lab.w.planLead")} wide={!(run.status === "done" && paper.data)}>
          <Plan run={run} />
        </Part>
      )}
      {run.status === "done" && paper.data && (
        <>
          <Part title={t("lab.d.title")} lead={t("lab.d.lead")}>
            <Duel rows={paper.data.rows} run={run} />
          </Part>
          <Part title={t("lab.s.title")} lead={t("lab.s.lead")} wide>
            <Marks run={run} scores={version?.scores ?? paper.data.scores} lines={lines.data} host={host} admin={admin} />
          </Part>
        </>
      )}
      <Instruments run={run} />
      <Confidence run={run} exam={version?.runId} />
      <Hardest run={run} onData={onData} />
      {line && <Progress line={line} />}
      <Takeaway run={run} admin={admin} busy={!!host.job} />
      {(run.status === "stopped" || run.status === "failed") && run.size > 1e6 && <p className="num text-[13px] text-ivory-400">{t("lab.m.size", { s: bytes(run.size) })}</p>}
    </div>
  );
}

/** What to expect from it, said plainly. */
function Truth() {
  const t = useT();
  return (
    <section className="mdl-truth night">
      {(["can", "cannot"] as const).map((k) => (
        <div key={k}>
          <h3 className="title mb-4 text-[1.25rem] text-ivory-50">{t(`lab.m.${k}` as MessageKey)}</h3>
          <ul className="grid gap-3.5">
            {[1, 2, 3].map((i) => (
              <li key={i} className={`flex max-w-[56ch] gap-3 text-[15px] leading-relaxed ${k === "can" ? "text-ivory-100" : "text-ivory-300"}`}>
                <Star sign={k === "can" ? "ready" : "empty"} />
                {t(`lab.m.${k}.${i}` as MessageKey)}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="voice max-w-[70ch] text-[1.02rem] text-ivory-300 lg:col-span-2">{t("lab.m.how")}</p>
    </section>
  );
}
