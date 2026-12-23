import type { LabHostState, LabRun } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { bytes } from "../../server/admin";
import { Meter, SectionTitle } from "../../ui";
import { Curve } from "../Curve";
import { baseName, errorCurves, recites, useAct } from "./api";

const act = (id: string, action: "stop" | "install" | "uninstall" | "delete") => api(`/api/lab/runs/${id}`, { body: { action } });

export function useClock() {
  const t = useT();
  return (s: number) => (s < 60 ? t("lab.m.seconds", { n: Math.max(1, Math.round(s)) }) : s < 3600 ? t("lab.m.minutes", { n: Math.round(s / 60) }) : t("lab.m.hours", { h: Math.floor(s / 3600), m: Math.round((s % 3600) / 60) }));
}

/** One training: where it is, the curve, what changed in the answers, and what to do with it. */
export function RunView({ run, host, admin }: { run: LabRun; host: LabHostState; admin: boolean }) {
  const t = useT();
  const clock = useClock();
  const [asked, setAsked] = useState("");
  const [said, setSaid] = useState<{ q: string; a: string; ms: number } | null>(null);
  const [full, setFull] = useState(false);
  const doing = useAct((a: "stop" | "install" | "uninstall" | "delete") => act(run.id, a), (_, a) => a === "uninstall" && toast(t("lab.m.uninstalled")));
  const ask = useAct(
    (q: string) => api<{ answer: string; ms: number }>(`/api/lab/runs/${run.id}/ask`, { body: { prompt: q } }),
    (r, q) => setSaid({ q, a: r.answer, ms: r.ms }),
  );
  const { x, learn, test } = errorCurves(run);
  const on = run.status === "running";
  const best = recites(run);
  const phase = t(`lab.m.phase.${run.phase}` as MessageKey);
  const job = host.job?.id === run.id ? host.job : null;
  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 className="title break-words text-[1.6rem] leading-tight text-ivory-50">{run.name}</h2>
          <p className="mt-1.5 text-sm text-ivory-300">{t("lab.m.runLine", { base: baseName(host.bases, run.base), n: run.rows.train, steps: run.steps })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {on && (
            <button className="pill-line" disabled={!admin || doing.isPending} onClick={() => doing.mutate("stop")}>
              {t(doing.isPending ? "lab.m.stopping" : "lab.m.stop")}
            </button>
          )}
          {run.status === "done" && !run.installed && !run.installing && (
            <button className="pill-red" disabled={!admin || !!host.job || doing.isPending} onClick={() => doing.mutate("install")}>
              {t("lab.m.install")}
            </button>
          )}
          {!on && (
            <MenuButton
              label={t("lab.actions", { name: run.name })}
              build={() => [
                !!run.installed && { label: t("lab.m.uninstall"), disabled: !admin, run: () => doing.mutate("uninstall") },
                { label: t("lab.m.delete"), danger: true, disabled: !admin || !!job, run: () => confirm(t(run.installed ? "lab.m.deleteBoth" : "lab.m.deleteSure", { name: run.name })) && doing.mutate("delete") },
              ]}
            />
          )}
        </div>
      </div>

      {on && (
        <div className="mt-6" role="status">
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
            <span className="text-[15px] text-ivory-100">{phase}</span>
            <span className="num text-sm text-ivory-300">
              {run.phase === "training" && t("lab.m.stepOf", { n: run.step, m: run.steps })}
              {run.eta !== null && run.step > 1 && `, ${t("lab.m.left", { t: clock(run.eta) })}`}
            </span>
          </div>
          <Meter value={run.phase === "downloading" ? (job?.progress ?? 0) : run.steps ? run.step / run.steps : 0} label={phase} className="h-2.5" />
        </div>
      )}
      {run.status === "failed" && <p role="alert" className="mt-5 max-w-[70ch] text-[15px] leading-relaxed text-crimson-300">{t("lab.m.failed", { why: run.error ?? "?" })}</p>}
      {run.status === "stopped" && <p className="mt-5 text-[15px] text-ivory-300">{t("lab.m.stopped", { n: run.step, m: run.steps })}</p>}
      {run.installing && (
        <div className="mt-6" role="status">
          <p className="mb-2.5 text-[15px] text-ivory-100">{t("lab.m.installing", { name: run.installing })}</p>
          <Meter value={job?.progress ?? 0} label={t("lab.m.install")} className="h-2.5" />
        </div>
      )}
      {run.installError && <p role="alert" className="mt-5 max-w-[70ch] text-[15px] text-crimson-300">{t("lab.m.installFailed", { why: run.installError })}</p>}

      {(on || x.length > 1) && (
        <div className="mt-8">
          <h3 className="mb-1 text-[15px] font-semibold text-ivory-100">{t("lab.m.curve")}</h3>
          <p className="mb-4 max-w-[64ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.m.curveLead")}</p>
          <Curve
            x={learn.length ? x : []}
            height={240}
            digits={2}
            xLabel={t("lab.m.step")}
            lines={[...(test.length ? [{ key: "t", label: t("lab.m.test"), color: "#4FA884", values: test }] : []), { key: "l", label: t("lab.m.learned"), color: "#D7263D", values: learn, area: true }]}
            summary={t("lab.curveSum", { name: t("lab.m.learned"), a: learn[0]?.toFixed(2) ?? "", b: learn.at(-1)?.toFixed(2) ?? "" })}
            empty={t("lab.m.curveSoon")}
          />
          {best !== null && <p className="mt-4 max-w-[64ch] border-l-2 border-crimson-500 pl-4 text-[15px] leading-relaxed text-ivory-200">{t("lab.m.recites", { n: best })}</p>}
        </div>
      )}

      {run.installed && (
        <div className="panel mt-8 p-5">
          <p className="text-[15px] text-ivory-100">
            {t("lab.m.installed")} <code className="font-mono text-[13px] text-ivory-50">{run.installed}</code>
          </p>
          <form
            className="mt-4 flex flex-wrap gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (asked.trim()) ask.mutate(asked.trim());
            }}
          >
            <input className="field min-w-0 flex-1 basis-60" value={asked} maxLength={4000} onChange={(e) => setAsked(e.target.value)} placeholder={t("lab.m.askHint")} aria-label={t("lab.m.askHint")} />
            <button className="pill-ivory" disabled={!asked.trim() || ask.isPending}>
              {t(ask.isPending ? "lab.m.thinking" : "lab.m.ask")}
            </button>
          </form>
          {said && (
            <div className="mt-5" aria-live="polite">
              <p className="text-sm text-ivory-400">{said.q}</p>
              <p className="voice mt-1.5 whitespace-pre-wrap break-words text-[17px] text-ivory-50">{said.a || "…"}</p>
              <p className="num mt-2 text-[13px] text-ivory-500">{t("lab.m.took", { t: (said.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) })}</p>
            </div>
          )}
        </div>
      )}

      {run.answers.length > 0 && (
        <div className="mt-10">
          <h3 className="mb-1 text-[15px] font-semibold text-ivory-100">{t("lab.m.answers")}</h3>
          <p className="mb-3 max-w-[64ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.m.answersLead")}</p>
          <ul>
            {(full ? run.answers : run.answers.slice(0, 3)).map((a, i) => (
              <li key={i} className="row py-5">
                <p className="text-[15px] font-semibold text-ivory-50">{a.prompt}</p>
                <p className="mt-1 text-[13.5px] text-ivory-400">{t("lab.m.expected", { a: a.expected })}</p>
                <div className="mt-3.5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                  <Said label={t("lab.m.before")} text={a.before} dim />
                  <Said label={t("lab.m.after")} text={a.after ?? (on ? "…" : "")} />
                </div>
              </li>
            ))}
          </ul>
          {!full && run.answers.length > 3 && (
            <button className="pill-line mt-4" onClick={() => setFull(true)}>
              {t("lab.m.moreRows", { n: run.answers.length - 3 })}
            </button>
          )}
        </div>
      )}
      {!on && run.size > 1e6 && <p className="num mt-6 text-[13px] text-ivory-500">{t("lab.m.size", { s: bytes(run.size) })}</p>}
    </section>
  );
}

function Said({ label, text, dim = false }: { label: string; text: string; dim?: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const long = text.length > 260;
  return (
    <div className={`min-w-0 border-l-2 pl-4 ${dim ? "border-ink-600" : "border-crimson-500"}`}>
      <p className="mb-1 text-[13px] text-ivory-400">{label}</p>
      <p className={`whitespace-pre-wrap break-words text-[15px] leading-relaxed ${dim ? "text-ivory-300" : "text-ivory-50"} ${long && !all ? "line-clamp-4" : ""}`}>{text || "–"}</p>
      {long && (
        <button className="link mt-1 min-h-10 text-[13px]" onClick={() => setAll(!all)}>
          {t(all ? "lab.m.less" : "lab.m.more")}
        </button>
      )}
    </div>
  );
}

/** Every training, newest first. */
export function RunList({ runs, host, selected, onSelect }: { runs: LabRun[]; host: LabHostState; selected: string | undefined; onSelect: (id: string) => void }) {
  const t = useT();
  return (
    <section>
      <SectionTitle>{t("lab.m.runs")}</SectionTitle>
      <ul>
        {runs.map((r) => (
          <li key={r.id} className="row">
            <button className="flex w-full items-center gap-4 py-3 text-left" aria-current={r.id === selected || undefined} onClick={() => onSelect(r.id)}>
              <span className={`h-9 w-[3px] shrink-0 rounded-full ${r.id === selected ? "bg-crimson-500" : "bg-transparent"}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ivory-50">{r.name}</span>
                <span className="mt-0.5 block text-[13px] text-ivory-400">
                  {baseName(host.bases, r.base)}, {fmtDayMonth(new Date(r.startedAt))}
                </span>
              </span>
              <span className={`shrink-0 text-[13px] ${r.status === "failed" ? "text-crimson-300" : r.installed ? "text-ivory-50" : "text-ivory-400"}`}>{t(r.installed ? "lab.m.st.installed" : (`lab.m.st.${r.status}` as MessageKey))}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
