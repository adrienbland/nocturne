import type { LabJobId, LabJobState, LabSuggestion, LabUse } from "@nocturne/shared";
import { useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { copyText, toast } from "../../../lib/menu";
import { LoadError, SectionTitle, Skeleton } from "../../ui";
import { calm } from "../api";
import { Person, type Held, type Pose } from "../people";
import { fr, percent, useAct, useJobs, useLines, useSmalls, useUses } from "./api";
import { Board, lineKey, type Jack } from "./Board";
import { INK } from "./charts";
import "../lab.css";
import "./models.css";
import { SMALL_JOB } from "./Small";

const LOOK: Record<LabJobId, { pose: Pose; hold: Held | null }> = {
  category: { pose: "walk", hold: "sack" },
  commit: { pose: "write", hold: "quill" },
  capture: { pose: "walk", hold: "paper" },
  alert: { pose: "seek", hold: "lantern" },
  ask: { pose: "teach", hold: "book" },
  command: { pose: "teach", hold: "lantern" },
  rule: { pose: "teach", hold: "tablet" },
  receipt: { pose: "walk", hold: "sack" },
  english: { pose: "write", hold: "quill" },
  sheet: { pose: "write", hold: "paper" },
  quiz: { pose: "teach", hold: "tablet" },
  name: { pose: "write", hold: "paper" },
  review: { pose: "seek", hold: "lantern" },
  reply: { pose: "sit", hold: "quill" },
  mail: { pose: "walk", hold: "basket" },
  file: { pose: "push", hold: "crate" },
};

/** Where each model works: a cord between a trained model and a place of the hub. */
export function Jobs({ onTrain }: { onTrain: () => void }) {
  const t = useT();
  const jobs = useJobs();
  const lines = useLines();
  const smalls = useSmalls();
  const [picked, setPicked] = useState<LabJobId | null>(null);
  const plug = useAct(
    ({ job, key }: { job: LabJobId; key: string | null; was: string | null }) => api(`/api/lab/jobs/${job}`, { method: "PUT", body: key?.startsWith("s:") ? { small: key.slice(2) } : { line: key?.slice(2) || null } }),
    (_, { job, key, was }) => !key && was && toast(t("md.j.out", { job: t(`lab.j.${job}` as MessageKey) }), { action: { label: t("md.j.back"), run: () => plug.mutate({ job, key: was, was: null }) } }),
  );
  if (!jobs.data || !lines.data) return jobs.isError || lines.isError ? <LoadError onRetry={() => (void jobs.refetch(), void lines.refetch())} /> : <Skeleton className="h-[34rem]" />;
  const ready = lines.data.lines.filter((l) => l.versions.some((v) => v.installed));
  const small = smalls.data?.filter((s) => s.kind === "class" && SMALL_JOB[s.recipe]) ?? [];
  const jacks: Jack[] = [
    ...ready.map((l) => ({ key: `l:${l.id}`, name: l.name, note: t("md.j.any"), job: null })),
    ...small.map((s) => ({ key: `s:${s.id}`, name: s.name, note: `${percent(s.score)} ${t("md.s.score")}`, job: SMALL_JOB[s.recipe]! })),
  ];
  // Plugged in, but no longer in Ollama: the cord still has to start somewhere.
  for (const j of jobs.data) if (j.line && !jacks.some((k) => k.key === lineKey(j))) jacks.push({ key: lineKey(j)!, name: j.line.name, note: t("md.j.lost"), job: j.line.small ? j.job : null });
  const change = (job: LabJobId, key: string | null) => plug.mutate({ job, key, was: lineKey(jobs.data.find((j) => j.job === job)!) });
  const look = (job: LabJobId) => {
    setPicked(job);
    // On a phone the plate is far under the board.
    if (innerWidth < 768) requestAnimationFrame(() => document.getElementById("mdl-job")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" }));
  };
  const open = jobs.data.find((j) => j.job === picked) ?? jobs.data.find((j) => j.line) ?? null;
  return (
    <>
      <SectionTitle>{t("lab.j.title")}</SectionTitle>
      <p className="voice -mt-2 mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t("lab.j.lead")}</p>
      {!jacks.length && (
        <div className="lab-plate night mb-6 flex flex-wrap items-center gap-x-6 gap-y-4">
          <p className="min-w-0 flex-1 basis-72 text-[15px] leading-relaxed text-ivory-200">{t("lab.j.none")}</p>
          <button className="pill-red" onClick={onTrain}>
            {t("md.s.pick")}
          </button>
        </div>
      )}
      <Board jobs={jobs.data} jacks={jacks} picked={picked} busy={plug.isPending} onPick={look} onPlug={change} />
      {open && <Job key={open.job} j={open} jacks={jacks.filter((k) => !k.job || k.job === open.job)} busy={plug.isPending} onPlug={(key) => change(open.job, key)} />}
      <Brought />
      <Door />
    </>
  );
}

/** The place one looks at: who works there, how well, something to try, and the last things it said. */
function Job({ j, jacks, busy, onPlug }: { j: LabJobState; jacks: Jack[]; busy: boolean; onPlug: (key: string | null) => void }) {
  const t = useT();
  const on = !!j.line?.model;
  const judged = j.kept + j.corrected + j.dismissed;
  const [all, setAll] = useState(false);
  const [bigs, smalls] = [jacks.filter((k) => k.key.startsWith("l:")), jacks.filter((k) => k.key.startsWith("s:"))];
  return (
    <section id="mdl-job" className="lab-plate lit night arrive mt-6 scroll-mt-20">
      <div className="grid items-center gap-x-7 gap-y-5 md:grid-cols-[auto_minmax(0,1fr)_16rem]">
        <Person size={104} still={!on} pose={on ? LOOK[j.job].pose : "sleep"} hold={on ? LOOK[j.job].hold : null} cloak={on ? "crimson" : "ink"} seed={j.job.length} className="max-md:hidden" />
        <div className="min-w-0">
          <h3 className="title text-[1.4rem] leading-tight text-ivory-50">{t(`lab.j.${j.job}` as MessageKey)}</h3>
          <p className="mt-1.5 max-w-[52ch] text-[15px] leading-relaxed text-ivory-300">{t(`lab.j.${j.job}.what` as MessageKey)}</p>
          {(j.asked > 0 || on) && (
            <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-1">
              <Fact v={j.asked.toLocaleString("fr-FR")} k={t("lab.j.asked")} />
              <Fact v={judged ? percent(j.kept / judged) : "–"} k={t("lab.j.kept")} />
              <Fact v={j.ms === null ? "–" : j.ms < 100 ? t("md.j.instant") : `${(j.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`} k={j.ms !== null && j.ms < 100 ? "" : t("lab.j.speed")} />
            </div>
          )}
        </div>
        {jacks.length > 0 && (
          <label>
            <span className="mb-1.5 block text-[13.5px] text-ivory-300">{t("md.j.who")}</span>
            <select className="field w-full" aria-label={t("lab.j.pick", { job: t(`lab.j.${j.job}` as MessageKey) })} value={lineKey(j) ?? ""} disabled={busy} onChange={(e) => onPlug(e.target.value || null)}>
              <option value="">{t("lab.j.nobody")}</option>
              {(
                [
                  ["md.j.small", smalls],
                  ["md.j.big", bigs],
                ] as const
              ).map(
                ([k, list]) =>
                  list.length > 0 && (
                    <optgroup key={k} label={t(k)}>
                      {list.map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.name}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
          </label>
        )}
      </div>
      {j.line && !j.line.model && <p className="mt-3 text-sm text-ember-400">{t("lab.j.gone")}</p>}
      {on && (
        <div className="mt-6 border-t border-ivory-100/15 pt-5">
          <Try job={j.job} />
        </div>
      )}
      {j.recent.length > 0 && (
        <>
          <ul className="mt-5 grid gap-x-12 lg:grid-cols-2 lg:[&>li:nth-child(2)]:border-t-0">
            {j.recent.slice(0, all ? undefined : 4).map((r) => (
              <li key={r.id} className="row py-3">
                <Judge s={{ id: r.id, text: r.output, model: "", ms: r.ms }} input={r.input} verdict={r.verdict} correction={r.correction} when={r.at} />
              </li>
            ))}
          </ul>
          {j.recent.length > 4 && (
            <button className="pill-ghost mt-2" aria-expanded={all} onClick={() => setAll(!all)}>
              {t(all ? "lab.m.less" : "md.j.all", { n: j.recent.length })}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/* ── What it brought ── */

const PARTS = [
  { k: "kept", color: INK.test },
  { k: "corrected", color: INK.warm },
  { k: "dismissed", color: INK.main },
  { k: "silent", color: "#5b6a8c" },
] as const;
/** Week after week, and the time it was worth, with the way it is counted. */
function Brought() {
  const t = useT();
  const uses = useUses();
  if (!uses.data) return null;
  const judged = uses.data.filter((u) => u.weeks.some((w) => w.kept + w.corrected + w.dismissed));
  const total = judged.reduce((s, u) => s + u.minutes, 0);
  return (
    <section className="mt-16">
      <SectionTitle>{t("md.u.title")}</SectionTitle>
      <p className="voice -mt-2 mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t(judged.length ? "md.u.lead" : "md.u.none")}</p>
      {judged.length > 0 && (
        <div className="lab-plate lit night grid gap-x-10 gap-y-7 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <div>
            <p>
              <span className="figure num block text-[4.4rem] leading-none text-ivory-50">{fr(Math.abs(total), Math.abs(total) < 10 ? 1 : 0)}</span>
              <span className="mt-1 block text-[14px] text-ivory-300">{t(total >= 0 ? "md.u.saved" : "md.u.lost")}</span>
            </p>
            <ul className="mt-5 grid gap-1.5 text-[13.5px] text-ivory-300 max-lg:grid-cols-2">
              {PARTS.map((p) => (
                <li key={p.k} className="inline-flex items-center gap-2">
                  <span className="size-2.5" style={{ background: p.color }} /> {t(`md.u.${p.k}` as MessageKey)}
                </li>
              ))}
            </ul>
          </div>
          <ul className="grid gap-x-10 gap-y-8 md:grid-cols-2">
            {judged.map((u) => (
              <Weeks key={u.job} u={u} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
function Weeks({ u }: { u: LabUse }) {
  const t = useT();
  const [on, setOn] = useState<number | null>(null);
  const sum = (w: LabUse["weeks"][number]) => w.kept + w.corrected + w.dismissed + w.silent;
  const top = Math.max(...u.weeks.map(sum), 1);
  const w = on === null ? null : u.weeks[on];
  return (
    <li className="min-w-0">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-ivory-50">{t(`lab.j.${u.job}` as MessageKey)}</span>
        <span className="num text-[14px] text-ivory-200">{`${u.minutes > 0 ? "+" : ""}${fr(u.minutes, 1)} min`}</span>
      </p>
      <div className="mdl-week mt-3" onPointerLeave={() => setOn(null)} role="img" aria-label={u.weeks.map((x) => `${t("md.u.week", { d: fmtDayMonth(new Date(x.from)) })} : ${PARTS.map((p) => `${x[p.k]} ${t(`md.u.${p.k}` as MessageKey)}`).join(", ")}`).join(". ")}>
        {u.weeks.map((x, i) => (
          <span key={x.from} style={{ opacity: on === null || on === i ? 1 : 0.45 }} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
            {[...PARTS].reverse().map((p) => x[p.k] > 0 && <span key={p.k} style={{ height: `${(x[p.k] / top) * 94}%`, "--ink": p.color, animationDelay: `${i * 50}ms` } as CSSProperties} />)}
          </span>
        ))}
      </div>
      <p className="num mt-2 min-h-[2.8em] text-[13px] leading-relaxed text-ivory-400">
        {w
          ? `${t("md.u.week", { d: fmtDayMonth(new Date(w.from)) })} : ${PARTS.filter((p) => w[p.k])
              .map((p) => `${w[p.k]} ${t(`md.u.${p.k}` as MessageKey)}`)
              .join(", ")}`
          : t("md.u.how", { a: u.each.won, b: u.each.lost })}
      </p>
    </li>
  );
}

/** How another program asks. */
function Door() {
  const t = useT();
  const line = `curl -H "Authorization: Bearer $NOCTURNE_KEY" -H "Content-Type: application/json" -d '{"text":"quels ports sont ouverts ?"}' ${location.origin}/api/v1/models/jobs/command`;
  return (
    <section className="mt-16">
      <SectionTitle>{t("md.j.api")}</SectionTitle>
      <p className="voice -mt-2 mb-5 max-w-[62ch] text-[clamp(1rem,1.4vw,1.1rem)] text-ivory-300">{t("md.j.apiLead")}</p>
      <div className="lab-plate night flex flex-wrap items-center gap-3">
        <code className="min-w-0 flex-1 basis-60 break-all font-mono text-[13px] leading-relaxed text-ivory-100">{line}</code>
        <button className="pill-line" onClick={() => void copyText(line, t("md.a.copied"))}>
          {t("md.a.copy")}
        </button>
      </div>
    </section>
  );
}
const Fact = ({ v, k }: { v: string; k: string }) => (
  <p className="flex items-baseline gap-2">
    <span className="figure num text-[1.5rem] text-ivory-50">{v}</span>
    <span className="text-[13px] text-ivory-400">{k}</span>
  </p>
);

const inputOf = (job: LabJobId, text: string, cents: number) =>
  job === "category" ? { label: text, cents } : job === "commit" || job === "review" ? { diff: text } : job === "alert" ? { type: "manuel", title: text } : job === "ask" ? { prompt: text } : { text };
const LONG: LabJobId[] = ["commit", "capture", "receipt", "sheet", "quiz", "name", "review", "reply"];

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
  const long = LONG.includes(job);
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
