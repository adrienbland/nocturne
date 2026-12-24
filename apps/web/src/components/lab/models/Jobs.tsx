import type { LabJobId, LabJobState, LabLine, LabSmall, LabSuggestion, LabUse } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { copyText } from "../../../lib/menu";
import { LoadError, SectionTitle, Skeleton } from "../../ui";
import { Person, type Held, type Pose } from "../people";
import { fr, percent, useAct, useJobs, useLines, useSmalls, useUses } from "./api";
import { INK } from "./charts";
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

/** Where each model works: a cable between a trained model and a place of the hub. */
export function Jobs({ onTrain }: { onTrain: () => void }) {
  const t = useT();
  const jobs = useJobs();
  const lines = useLines();
  const smalls = useSmalls();
  if (!jobs.data || !lines.data) return jobs.isError || lines.isError ? <LoadError onRetry={() => (void jobs.refetch(), void lines.refetch())} /> : <Skeleton className="h-96" />;
  const ready = lines.data.lines.filter((l) => l.versions.some((v) => v.installed));
  const small = (job: LabJobId) => smalls.data?.filter((s) => s.kind === "class" && SMALL_JOB[s.recipe] === job) ?? [];
  const any = (j: LabJobState) => !!j.line || j.asked > 0 || small(j.job).length > 0;
  const [busy, idle] = [jobs.data.filter(any), jobs.data.filter((j) => !any(j))];
  return (
    <>
      <section>
        <SectionTitle>{t("lab.j.title")}</SectionTitle>
        <p className="-mt-1 mb-6 max-w-[68ch] text-[14.5px] leading-relaxed text-ivory-400">{t("lab.j.lead")}</p>
        {!ready.length && !smalls.data?.length && (
          <div className="panel mb-8 flex flex-wrap items-center gap-x-6 gap-y-4 p-5">
            <p className="min-w-0 flex-1 basis-72 text-[15px] leading-relaxed text-ivory-200">{t("lab.j.none")}</p>
            <button className="pill-red" onClick={onTrain}>
              {t("md.s.pick")}
            </button>
          </div>
        )}
        <ul>
          {busy.map((j) => (
            <Job key={j.job} j={j} ready={ready} small={small(j.job)} />
          ))}
        </ul>
      </section>
      <Brought />
      {idle.length > 0 && (
        <section className="mt-16">
          <SectionTitle>{t("md.j.more")}</SectionTitle>
          <p className="-mt-1 mb-4 text-[14.5px] text-ivory-400">{t("md.j.moreLead")}</p>
          <ul>
            {idle.map((j) => (
              <Job key={j.job} j={j} ready={ready} small={[]} />
            ))}
          </ul>
        </section>
      )}
      <Door />
    </>
  );
}

function Job({ j, ready, small }: { j: LabJobState; ready: LabLine[]; small: LabSmall[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const plug = useAct((v: string) => api(`/api/lab/jobs/${j.job}`, { method: "PUT", body: v.startsWith("s:") ? { small: v.slice(2) } : { line: v.slice(2) || null } }));
  const on = !!j.line?.model;
  const judged = j.kept + j.corrected + j.dismissed;
  const many = ready.length + small.length > 0;
  return (
    <li className={`row ${on || j.asked ? "py-6" : "py-3.5"}`}>
      <div className="grid items-center gap-x-6 gap-y-4 md:grid-cols-[84px_minmax(0,1fr)_minmax(3rem,8rem)_15rem]">
        <div className="flex items-center gap-4 md:contents">
          <Person size={on ? 84 : 60} still={!on} pose={on ? LOOK[j.job].pose : "sleep"} hold={on ? LOOK[j.job].hold : null} cloak={on ? "crimson" : "ink"} seed={j.job.length} />
          <div className="min-w-0">
            <h3 className="text-[16px] font-semibold text-ivory-50">{t(`lab.j.${j.job}` as MessageKey)}</h3>
            <p className="mt-1 max-w-[52ch] text-[14px] leading-relaxed text-ivory-400">{t(`lab.j.${j.job}.what` as MessageKey)}</p>
          </div>
        </div>
        <Cable on={on} />
        {(many || j.line) && (
          <select className="field w-full" aria-label={t("lab.j.pick", { job: t(`lab.j.${j.job}` as MessageKey) })} value={j.line ? `${j.line.small ? "s" : "l"}:${j.line.id}` : ""} disabled={plug.isPending} onChange={(e) => plug.mutate(e.target.value)}>
            <option value="">{t("lab.j.nobody")}</option>
            {j.line && !j.line.small && !ready.some((l) => l.id === j.line!.id) && <option value={`l:${j.line.id}`}>{j.line.name}</option>}
            {small.length > 0 && (
              <optgroup label={t("md.j.small")}>
                {small.map((s) => (
                  <option key={s.id} value={`s:${s.id}`}>
                    {s.name} ({percent(s.score)})
                  </option>
                ))}
              </optgroup>
            )}
            {ready.length > 0 && (
              <optgroup label={t("md.j.big")}>
                {ready.map((l) => (
                  <option key={l.id} value={`l:${l.id}`}>
                    {l.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        )}
      </div>
      {j.line && !j.line.model && <p className="mt-3 text-sm text-ember-400">{t("lab.j.gone")}</p>}
      {(j.asked > 0 || on) && (
        <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-2 md:pl-[108px]">
          <Fact v={j.asked.toLocaleString("fr-FR")} k={t("lab.j.asked")} />
          <Fact v={judged ? percent(j.kept / judged) : "–"} k={t("lab.j.kept")} />
          <Fact v={j.ms === null ? "–" : j.ms < 100 ? t("md.j.instant") : `${(j.ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`} k={j.ms !== null && j.ms < 100 ? "" : t("lab.j.speed")} />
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

/* ── What it brought ── */

const PARTS = [
  { k: "kept", color: INK.test },
  { k: "corrected", color: INK.warm },
  { k: "dismissed", color: INK.main },
  { k: "silent", color: "#54545C" },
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
      <p className="-mt-1 mb-6 max-w-[66ch] text-[14.5px] leading-relaxed text-ivory-400">{t(judged.length ? "md.u.lead" : "md.u.none")}</p>
      {judged.length > 0 && (
        <>
          <p className="mb-6">
            <span className="figure num text-[3.4rem] leading-none text-ivory-50">{fr(Math.abs(total), Math.abs(total) < 10 ? 1 : 0)}</span> <span className="text-[14px] text-ivory-300">{t(total >= 0 ? "md.u.saved" : "md.u.lost")}</span>
          </p>
          <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ivory-300">
            {PARTS.map((p) => (
              <li key={p.k} className="inline-flex items-center gap-2">
                <span className="size-2.5 rounded-[2px]" style={{ background: p.color }} /> {t(`md.u.${p.k}` as MessageKey)}
              </li>
            ))}
          </ul>
          <ul className="grid gap-x-12 md:grid-cols-2">
            {judged.map((u) => (
              <Weeks key={u.job} u={u} />
            ))}
          </ul>
        </>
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
    <li className="row py-5">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-ivory-50">{t(`lab.j.${u.job}` as MessageKey)}</span>
        <span className="num text-[14px] text-ivory-200">{`${u.minutes > 0 ? "+" : ""}${fr(u.minutes, 1)} min`}</span>
      </p>
      <div className="mt-3 flex h-28 max-w-md items-end gap-1.5 border-b border-ivory-100/25" onPointerLeave={() => setOn(null)} role="img" aria-label={u.weeks.map((x) => `${t("md.u.week", { d: fmtDayMonth(new Date(x.from)) })} : ${PARTS.map((p) => `${x[p.k]} ${t(`md.u.${p.k}` as MessageKey)}`).join(", ")}`).join(". ")}>
        {u.weeks.map((x, i) => (
          <span key={x.from} className="flex h-full max-w-10 flex-1 flex-col justify-end gap-[2px]" onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
            {[...PARTS].reverse().map((p) => x[p.k] > 0 && <span key={p.k} className="block w-full rounded-[2px]" style={{ height: `${(x[p.k] / top) * 94}%`, background: p.color, opacity: on === null || on === i ? 1 : 0.5 }} />)}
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
      <p className="-mt-1 mb-4 max-w-[66ch] text-[14.5px] leading-relaxed text-ivory-400">{t("md.j.apiLead")}</p>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-ivory-100/15 bg-ink-900 px-4 py-3">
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
