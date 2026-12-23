import type { LabJobId, LabJobState, LabLine, LabSuggestion } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { LoadError, SectionTitle, Skeleton } from "../../ui";
import { Person, type Held, type Pose } from "../people";
import { percent, useAct, useJobs, useLines } from "./api";

const LOOK: Record<LabJobId, { pose: Pose; hold: Held | null }> = {
  category: { pose: "walk", hold: "sack" },
  commit: { pose: "write", hold: "quill" },
  capture: { pose: "walk", hold: "paper" },
  alert: { pose: "seek", hold: "lantern" },
  ask: { pose: "teach", hold: "book" },
};

/** Where each model works: a cable between a trained model and a place of the hub. */
export function Jobs({ onTrain }: { onTrain: () => void }) {
  const t = useT();
  const jobs = useJobs();
  const lines = useLines();
  if (!jobs.data || !lines.data) return jobs.isError || lines.isError ? <LoadError onRetry={() => (void jobs.refetch(), void lines.refetch())} /> : <Skeleton className="h-96" />;
  const ready = lines.data.lines.filter((l) => l.versions.some((v) => v.installed));
  return (
    <section>
      <SectionTitle>{t("lab.j.title")}</SectionTitle>
      <p className="-mt-1 mb-6 max-w-[68ch] text-[14.5px] leading-relaxed text-ivory-400">{t("lab.j.lead")}</p>
      {!ready.length && (
        <div className="panel mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
          <p className="min-w-0 flex-1 basis-72 text-[15px] leading-relaxed text-ivory-200">{t("lab.j.none")}</p>
          <button className="pill-red" onClick={onTrain}>
            {t("lab.j.train")}
          </button>
        </div>
      )}
      <ul>
        {jobs.data.map((j) => (
          <Job key={j.job} j={j} ready={ready} />
        ))}
      </ul>
    </section>
  );
}

function Job({ j, ready }: { j: LabJobState; ready: LabLine[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const plug = useAct((line: string | null) => api(`/api/lab/jobs/${j.job}`, { method: "PUT", body: { line } }));
  const on = !!j.line?.model;
  const judged = j.kept + j.corrected + j.dismissed;
  return (
    <li className="row py-6">
      <div className="grid items-center gap-x-6 gap-y-4 md:grid-cols-[84px_minmax(0,1fr)_minmax(3rem,8rem)_15rem]">
        <div className="flex items-center gap-4 md:contents">
          <Person size={84} pose={on ? LOOK[j.job].pose : "sleep"} hold={on ? LOOK[j.job].hold : null} cloak={on ? "crimson" : "ink"} seed={j.job.length} />
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-ivory-50">{t(`lab.j.${j.job}` as MessageKey)}</h3>
            <p className="mt-1 max-w-[52ch] text-[14px] leading-relaxed text-ivory-400">{t(`lab.j.${j.job}.what` as MessageKey)}</p>
          </div>
        </div>
        <Cable on={on} />
        <select className="field w-full" aria-label={t("lab.j.pick", { job: t(`lab.j.${j.job}` as MessageKey) })} value={j.line?.id ?? ""} disabled={plug.isPending || (!ready.length && !j.line)} onChange={(e) => plug.mutate(e.target.value || null)}>
          <option value="">{t("lab.j.nobody")}</option>
          {j.line && !ready.some((l) => l.id === j.line!.id) && <option value={j.line.id}>{j.line.name}</option>}
          {ready.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      {j.line && !j.line.model && <p className="mt-3 text-sm text-ember-400">{t("lab.j.gone")}</p>}
      {(j.asked > 0 || on) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-2 md:pl-[108px]">
          <Fact v={j.asked.toLocaleString("fr-FR")} k={t("lab.j.asked")} />
          <Fact v={judged ? percent(j.kept / judged) : "–"} k={t("lab.j.kept")} />
          <Fact v={j.ms !== null ? `${(j.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s` : "–"} k={t("lab.j.speed")} />
          <button className="pill-line ml-auto" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t(open ? "lab.m.less" : "lab.j.open")}
          </button>
        </div>
      )}
      {open && (
        <div className="mt-5 grid gap-6 md:pl-[108px]">
          {on && <Try job={j.job} />}
          {j.recent.length > 0 && (
            <ul>
              {j.recent.map((r) => (
                <li key={r.id} className="row py-3">
                  <Judge s={{ id: r.id, text: r.output, model: "", ms: r.ms }} input={r.input} verdict={r.verdict} correction={r.correction} when={r.at} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
const Fact = ({ v, k }: { v: string; k: string }) => (
  <p className="flex items-baseline gap-2">
    <span className="figure num text-[1.5rem] text-ivory-50">{v}</span>
    <span className="text-[13px] text-ivory-400">{k}</span>
  </p>
);

/** Plugged in it is a solid thread; otherwise only its trace. */
function Cable({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 120 40" className="h-8 w-full max-md:hidden" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 20 C 35 44, 85 -4, 118 20" fill="none" stroke={on ? "#D7263D" : "#6B6760"} strokeWidth={on ? 3.5 : 1.5} strokeDasharray={on ? undefined : "2 5"} vectorEffect="non-scaling-stroke" />
      {on && <circle cx="4" cy="20" r="4" fill="#F0707F" />}
      {on && <circle cx="116" cy="20" r="4" fill="#F0707F" />}
    </svg>
  );
}

const inputOf = (job: LabJobId, text: string, cents: number) => ({ category: { label: text, cents }, commit: { diff: text }, capture: { text }, alert: { type: "manuel", title: text }, ask: { prompt: text } })[job];

/** Gives it something to do right here. */
function Try({ job }: { job: LabJobId }) {
  const t = useT();
  const [text, setText] = useState("");
  const [amount, setAmount] = useState("");
  const [got, setGot] = useState<{ s: LabSuggestion | null; q: string } | null>(null);
  const go = useAct(
    (_: void) => api<{ suggestion: LabSuggestion | null }>(`/api/lab/jobs/${job}/suggest`, { body: inputOf(job, text.trim(), Math.round(-Math.abs(parseFloat(amount.replace(",", ".")) || 0) * 100)) }),
    (r) => setGot({ s: r.suggestion, q: text.trim() }),
  );
  const long = job === "commit" || job === "capture";
  return (
    <div>
      <form className="flex flex-wrap items-end gap-2.5" onSubmit={(e) => (e.preventDefault(), text.trim() && go.mutate())}>
        {long ? (
          <textarea className="field min-h-24 min-w-0 flex-1 basis-72 py-2.5" value={text} maxLength={20_000} placeholder={t(`lab.j.${job}.try` as MessageKey)} aria-label={t(`lab.j.${job}.try` as MessageKey)} onChange={(e) => setText(e.target.value)} />
        ) : (
          <input className="field min-w-0 flex-1 basis-60" value={text} maxLength={300} placeholder={t(`lab.j.${job}.try` as MessageKey)} aria-label={t(`lab.j.${job}.try` as MessageKey)} onChange={(e) => setText(e.target.value)} />
        )}
        {job === "category" && <input className="field num w-28" inputMode="decimal" value={amount} placeholder="12,50" aria-label={t("lab.j.amount")} onChange={(e) => setAmount(e.target.value)} />}
        <button className="pill-ivory" disabled={!text.trim() || go.isPending}>
          {t(go.isPending ? "lab.m.thinking" : "lab.m.ask")}
        </button>
      </form>
      {got && (
        <div className="panel-quiet mt-4 rounded-lg px-5 py-4" aria-live="polite">
          {got.s ? <Judge key={got.s.id} s={got.s} verdict={null} correction={null} /> : <p className="text-[15px] text-ivory-300">{t("lab.j.noAnswer")}</p>}
        </div>
      )}
    </div>
  );
}

/** A suggestion, and what the person says of it: a correction becomes an example. */
function Judge({ s, input, verdict, correction, when }: { s: LabSuggestion; input?: string; verdict: string | null; correction: string | null; when?: string }) {
  const t = useT();
  const [done, setDone] = useState(verdict);
  const [fix, setFix] = useState<string | null>(null);
  const say = useAct(
    (b: { verdict: string; final?: string }) => api(`/api/lab/suggestions/${s.id}`, { body: b }),
    (_, b) => (setDone(b.verdict), setFix(null)),
  );
  return (
    <div>
      {input && <p className="line-clamp-2 whitespace-pre-line break-words text-[13.5px] text-ivory-400">{input}</p>}
      <p className="mt-1 whitespace-pre-line break-words text-[15.5px] text-ivory-50">
        {correction ? <s className="text-ivory-500">{s.text}</s> : s.text} {correction && <span className="block">{correction}</span>}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ivory-400">
        <span className="num">
          {when && `${fmtDayMonth(new Date(when))}, `}
          {(s.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s
        </span>
        {done ? (
          <span className={done === "kept" ? "text-sage-400" : "text-ivory-300"}>{t(`lab.j.v.${done}` as MessageKey)}</span>
        ) : fix === null ? (
          <>
            <button className="pill-line" disabled={say.isPending} onClick={() => say.mutate({ verdict: "kept" })}>
              {t("lab.j.keep")}
            </button>
            <button className="pill-ghost" onClick={() => setFix(s.text)}>
              {t("lab.j.fix")}
            </button>
          </>
        ) : (
          <form className="flex w-full flex-wrap gap-2" onSubmit={(e) => (e.preventDefault(), fix.trim() && say.mutate({ verdict: "corrected", final: fix.trim() }))}>
            <textarea autoFocus className="field min-h-11 min-w-0 flex-1 basis-60 py-2.5" rows={Math.min(4, fix.split("\n").length)} value={fix} maxLength={4000} aria-label={t("lab.m.a")} onChange={(e) => setFix(e.target.value)} />
            <button className="pill-ivory" disabled={!fix.trim() || say.isPending}>
              {t("common.save")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
