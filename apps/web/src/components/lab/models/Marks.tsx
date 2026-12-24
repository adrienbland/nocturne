import type { LabHostState, LabLine, LabLines, LabRival, LabRun, LabScore, LabVersion } from "@nocturne/shared";
import { useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { SwitchRow } from "../../ui";
import { Person, type Pose } from "../people";
import { percent, useAct, useOllama } from "./api";
import { INK } from "./charts";

const WHO: Record<LabRival, { cloak: "ivory" | "crimson" | "ink" | "sage" | "ember"; pose: Pose }> = {
  lora: { cloak: "crimson", pose: "idle" },
  previous: { cloak: "ember", pose: "idle" },
  base: { cloak: "ivory", pose: "think" },
  big: { cloak: "ink", pose: "write" },
  nearest: { cloak: "sage", pose: "seek" },
  frequent: { cloak: "sage", pose: "sit" },
  small: { cloak: "sage", pose: "run" },
  rule: { cloak: "sage", pose: "teach" },
};
const plain = (s: LabScore) => ["frequent", "nearest", "small", "rule"].includes(s.who);

/** Everyone on the same paper, and what it means, even when training was useless. */
export function Marks({ run, scores, lines, host, admin }: { run: LabRun; scores: LabScore[]; lines: LabLines | undefined; host: LabHostState; admin: boolean }) {
  const t = useT();
  const models = useOllama();
  const [picked, setPicked] = useState("");
  const exam = lines?.exam;
  const mine = exam?.run === run.id;
  const go = useAct((model: string) => api(`/api/lab/runs/${run.id}/exam`, { body: { model } }));
  const stop = useAct((_: void) => api("/api/lab/exam/stop", { body: {} }));
  if (!scores.some((s) => s.total)) return <p className="max-w-[62ch] text-[15px] leading-relaxed text-ivory-400">{t("lab.d.noTest")}</p>;
  const sorted = [...scores].sort((a, b) => Number(!a.done) - Number(!b.done) || b.score - a.score || Number(plain(a)) - Number(plain(b)));
  const lora = scores.find((s) => s.who === "lora");
  const simple = scores.filter(plain).sort((a, b) => b.score - a.score)[0];
  const big = scores.find((s) => s.who === "big" && s.done === s.total);
  const base = scores.find((s) => s.who === "base");
  const said = !lora
    ? null
    : simple && simple.score >= lora.score
      ? t(`lab.s.simple.${simple.who}` as MessageKey, { a: percent(simple.score), b: percent(lora.score) })
      : big && big.score > lora.score + 0.02
        ? t("lab.s.bigWins", { a: percent(big.score), b: percent(lora.score) })
        : base && lora.score <= base.score
          ? t("lab.s.useless")
          : t(big ? "lab.s.winsBig" : "lab.s.wins", { a: percent(lora.score), b: percent(simple?.score ?? 0) });
  const others = models.data?.filter((m) => !m.name.startsWith("nocturne-") && !/embed/.test(m.name)) ?? [];
  const model = others.find((m) => m.name === picked)?.name ?? others.find((m) => m.size > 3e9 && m.size < 8e9)?.name ?? others.at(-1)?.name;
  return (
    <div>
      <ul className="grid gap-x-12 lg:grid-cols-2 lg:[&>li:nth-child(2)]:border-t-0">
        {sorted.map((s) => (
          <li key={s.who} className="row flex items-center gap-4 py-3">
            <Person size={58} still {...WHO[s.who]} wise={s.score} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="min-w-0 break-words text-[15px] font-semibold text-ivory-50">
                  {t(`lab.s.${s.who}` as MessageKey)}
                  {(s.who === "big" || s.who === "previous") && <span className="ml-2 font-normal text-ivory-400">{s.model.replace(/^nocturne-/, "")}</span>}
                </span>
                <span className="num text-[15px] text-ivory-50">
                  {s.done < s.total && <span className="mr-2 text-[13px] text-ivory-400">{t("lab.s.progress", { n: s.done, m: s.total })}</span>}
                  {s.done ? percent(s.score) : ""}
                </span>
              </span>
              <span className="mdl-bar-rule mt-2 block">
                <span style={{ width: `${Math.max(0.5, s.score * 100)}%`, "--ink": s.who === "lora" ? INK.main : plain(s) ? INK.test : INK.plain } as CSSProperties} />
              </span>
              <span className="mt-1.5 block text-[13px] leading-relaxed text-ivory-400">
                {t(`lab.s.${s.who}.what` as MessageKey)}
                {s.ms !== null && ` ${t("lab.s.perAnswer", { t: (s.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) })}`}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="num mt-3 text-[13px] text-ivory-500">{t(scores[0]!.metric === "exact" ? "lab.s.exact" : "lab.s.closeness", { n: scores[0]!.total })}</p>
      {said && <p className="mt-5 max-w-[66ch] border-l-2 border-crimson-500 pl-4 text-[15.5px] leading-relaxed text-ivory-100">{said}</p>}
      {mine ? (
        <button className="pill-line mt-5" disabled={stop.isPending} onClick={() => stop.mutate()}>
          {t("lab.s.stopExam")}
        </button>
      ) : (
        model &&
        run.status === "done" && (
          <form
            className="mt-6 flex flex-wrap items-center gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              go.mutate(model);
            }}
          >
            <select className="field min-w-0 max-w-full basis-60" aria-label={t("lab.s.bigPick")} value={model} onChange={(e) => setPicked(e.target.value)}>
              {others.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} ({m.params})
                </option>
              ))}
            </select>
            <button className="pill-line" disabled={!admin || !!exam || !!host.job || go.isPending}>
              {t("lab.s.bigGo")}
            </button>
            {!admin && <span className="text-sm text-ivory-400">{t("lab.m.needAdmin")}</span>}
          </form>
        )
      )}
      {!exam && lines?.examError && <p className="mt-3 text-sm text-crimson-300">{t("lab.s.examFailed", { why: lines.examError })}</p>}
    </div>
  );
}

/** Versions side by side: the one that answers, the way back, and learning again. */
export function Versions({ line, selected, onSelect, host, admin, onStarted }: { line: LabLine; selected: string; onSelect: (run: string) => void; host: LabHostState; admin: boolean; onStarted: (run: string) => void }) {
  const t = useT();
  const again = useAct(
    (_: void) => api<{ id: string }>(`/api/lab/lines/${line.id}/train`, { body: {} }),
    (r) => onStarted(r.id),
  );
  const later = useAct(
    (_: void) => api("/api/lab/queue", { body: { line: line.id, night: true } }),
    () => toast(t("md.n.queued")),
  );
  const change = useAct((b: { nightly?: boolean; active?: string; minNew?: number }) => api(`/api/lab/lines/${line.id}`, { method: "PATCH", body: b }));
  const act = useAct((a: { id: string; action: string }) => api(`/api/lab/runs/${a.id}`, { body: { action: a.action } }));
  const score = (v: LabVersion) => v.scores.find((s) => s.who === "lora")?.score;
  const state = (v: LabVersion) => (v.runId === line.active ? "active" : v.installed ? "ready" : v.status);
  return (
    <section className="lab-plate lit night">
      <h3 className="title mb-3 text-[1.15rem] text-ivory-50">{t("lab.v.title")}</h3>
      <ul>
        {line.versions.map((v) => {
          const s = score(v);
          return (
            <li key={v.runId} className="row flex items-center gap-1">
              <button className="flex min-w-0 flex-1 items-center gap-4 py-3 text-left" aria-current={v.runId === selected || undefined} onClick={() => onSelect(v.runId)}>
                <span className={`h-9 w-[3px] shrink-0 rounded-full ${v.runId === selected ? "bg-crimson-500" : "bg-transparent"}`} aria-hidden="true" />
                <span className={`figure num w-12 shrink-0 text-[1.7rem] ${v.status === "done" ? "text-ivory-50" : "etched"}`}>{v.n}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] text-ivory-100">{t(`lab.v.st.${state(v)}` as MessageKey)}</span>
                  <span className="num block text-[13px] text-ivory-400">{t(v.auto ? "lab.v.lineAuto" : "lab.v.line", { d: fmtDayMonth(new Date(v.at)), n: v.rows })}</span>
                </span>
                {s !== undefined && <span className="num shrink-0 text-[15px] font-semibold text-ivory-50">{percent(s)}</span>}
              </button>
              <MenuButton
                label={t("lab.actions", { name: v.name })}
                build={() => [
                  !!v.installed && v.runId !== line.active && { label: t("lab.v.use"), run: () => change.mutate({ active: v.runId }) },
                  v.status === "done" && !v.installed && { label: t("lab.m.install"), disabled: !admin || !!host.job, run: () => act.mutate({ id: v.runId, action: "install" }) },
                  !!v.installed && { label: t("lab.m.uninstall"), disabled: !admin, run: () => act.mutate({ id: v.runId, action: "uninstall" }) },
                  { label: t("lab.m.delete"), danger: true, disabled: !admin || v.status === "running", run: () => confirm(t(v.installed ? "lab.m.deleteBoth" : "lab.m.deleteSure", { name: v.name })) && act.mutate({ id: v.runId, action: "delete" }) },
                ]}
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-5">
        <p className="max-w-[56ch] text-[14.5px] leading-relaxed text-ivory-300">{line.fresh ? t(line.fresh === 1 ? "lab.v.fresh1" : "lab.v.fresh", { n: line.fresh }) : t("lab.v.noFresh")}</p>
        <button className={`${line.fresh ? "pill-red" : "pill-line"} mt-3`} disabled={!admin || !!host.job || !line.datasetId || again.isPending} onClick={() => again.mutate()}>
          {t(again.isPending ? "lab.m.starting" : "lab.v.again")}
        </button>
        <button className="pill-ghost mt-3" disabled={!admin || !line.datasetId || later.isPending} onClick={() => later.mutate()}>
          {t("md.n.queueNight")}
        </button>
      </div>
      <div className="mt-6">
        <SwitchRow label={t("lab.v.nightly")} hint={t("lab.v.nightlyHint", { n: line.minNew })} checked={line.nightly} disabled={!line.datasetId || (!admin && !line.nightly) || change.isPending} onChange={(v) => change.mutate({ nightly: v })} />
      </div>
    </section>
  );
}
