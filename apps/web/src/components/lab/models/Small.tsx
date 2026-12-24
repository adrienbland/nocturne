import type { LabJobId, LabSmall, LabSmallFull, LabTried } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { fmtDayMonth } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { AdminBar, useAdmin } from "../../server/admin";
import { Empty, LoadError, SectionTitle, Skeleton, SwitchRow } from "../../ui";
import { Person } from "../people";
import { useClock } from "./Atelier";
import { fr, percent, useAct, useOllama, useSmall, useSmalls } from "./api";
import { Bars, INK, Lines } from "./charts";
import { useIdea } from "./Ideas";
import { Report } from "./Reports";

/** Jobs a label can hold. */
export const SMALL_JOB: Record<string, LabJobId> = { "spending-sort": "category", "mail-sort": "mail", "alert-sort": "alert", "file-sort": "file", "folder-sort": "file" };

/** The models that learn in seconds: each with its exam, what it saw, and something to try. */
export function SmallModels({ asked, onAsk, onIdeas }: { asked: string; onAsk: (id: string) => void; onIdeas: () => void }) {
  const t = useT();
  const list = useSmalls();
  const idea = useIdea();
  const admin = useAdmin();
  const s = list.data?.find((x) => x.id === asked) ?? list.data?.[0];
  const full = useSmall(s?.id, admin.open);
  if (!list.data) return list.isError ? <LoadError onRetry={() => void list.refetch()} /> : <Skeleton className="h-96" />;
  if (!s)
    return (
      <Empty
        title={t("md.s.none")}
        action={
          <button className="pill-red" onClick={onIdeas}>
            {t("md.s.pick")}
          </button>
        }
      >
        {t("md.s.noneLead")}
      </Empty>
    );
  const closed = full.error instanceof ApiError && full.error.status === 403;
  return (
    <>
      <SectionTitle>{t("md.s.title")}</SectionTitle>
      <p className="-mt-1 mb-8 max-w-[68ch] text-[14.5px] leading-relaxed text-ivory-400">{t("md.s.lead")}</p>
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <nav aria-label={t("md.tab.small")} className="min-w-0">
          <ul className="max-lg:flex max-lg:snap-x max-lg:gap-2 max-lg:overflow-x-auto max-lg:pb-2">
            {list.data.map((x) => (
              <li key={x.id} className="lg:row max-lg:w-60 max-lg:shrink-0 max-lg:snap-start">
                <button className="flex w-full items-center gap-3 py-2.5 text-left" aria-current={x.id === s.id || undefined} onClick={() => onAsk(x.id)}>
                  <span className={`h-11 w-[3px] shrink-0 rounded-full ${x.id === s.id ? "bg-crimson-500" : "bg-transparent"}`} aria-hidden="true" />
                  <Person size={46} still={!x.watch && !x.job} pose={x.watch || x.job ? idea(x.recipe).pose : "sit"} hold={idea(x.recipe).hold} cloak={x.watch || x.job ? "crimson" : "ivory"} seed={x.id.charCodeAt(0)} wise={x.score} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block text-[14.5px] font-semibold leading-snug text-ivory-50">{x.name}</span>
                    <span className="num mt-0.5 block text-[13px] text-ivory-400">
                      {percent(x.score)} {t("md.s.score")}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button className="pill-line mt-5" onClick={onIdeas}>
            {t("md.s.pick")}
          </button>
        </nav>
        <div className="min-w-0">
          {full.data && full.data.id === s.id ? (
            <One key={s.id} s={full.data} open={admin.open} onGone={() => onAsk("")} />
          ) : closed ? (
            <>
              <h2 className="title mb-4 text-[1.6rem] text-ivory-50">{s.name}</h2>
              <p className="mb-3 text-[15px] text-ivory-300">{t("md.i.closed")}</p>
              <AdminBar />
            </>
          ) : full.isError ? (
            <LoadError onRetry={() => void full.refetch()} />
          ) : (
            <Skeleton className="h-[34rem]" />
          )}
        </div>
      </div>
    </>
  );
}

const rivalName = (who: string) => `md.r.${who}` as MessageKey;

function One({ s, open, onGone }: { s: LabSmallFull; open: boolean; onGone: () => void }) {
  const t = useT();
  const idea = useIdea()(s.recipe);
  const clock = useClock();
  const url = `/api/lab/small/${s.id}`;
  const change = useAct((b: { watch?: boolean; job?: boolean }) => api(url, { method: "PATCH", body: b }));
  const again = useAct((_: void) => api(`${url}/learn`, { body: {} }));
  const remove = useAct((_: void) => api(url, { method: "DELETE" }), onGone);
  const watches = s.kind === "odd" || s.kind === "forecast";
  const job = SMALL_JOB[s.recipe];
  const lost = s.rival && s.rival.score >= s.score;
  return (
    <article>
      <div className="flex items-start gap-4">
        <Person size={92} pose={again.isPending ? "run" : s.watch || s.job ? idea.pose : "idle"} hold={again.isPending ? "book" : idea.hold} cloak="crimson" wise={s.score} seed={s.id.charCodeAt(0)} className="max-sm:hidden" />
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="title break-words text-[1.7rem] leading-tight text-ivory-50">{s.name}</h2>
          <p className="num mt-1.5 text-sm leading-relaxed text-ivory-300">
            {t("md.s.learned", { d: fmtDayMonth(new Date(s.at)), t: s.ms < 1000 ? `${Math.round(s.ms)} ms` : clock(s.ms / 1000), n: s.rows.toLocaleString("fr-FR") })} {s.fresh > 0 && t("md.s.fresh", { n: s.fresh })}
          </p>
        </div>
        <button className={`${s.fresh ? "pill-red" : "pill-line"} max-sm:hidden`} disabled={again.isPending} onClick={() => again.mutate()}>
          {t(again.isPending ? "md.s.learning" : "md.s.again")}
        </button>
        <MenuButton
          label={t("lab.actions", { name: s.name })}
          build={() => [
            { label: t("md.s.again"), disabled: again.isPending, run: () => again.mutate() },
            { label: t("common.delete"), danger: true, run: () => confirm(t("md.s.deleteSure", { name: s.name })) && remove.mutate() },
          ]}
        />
      </div>

      <div className="mt-8 grid items-center gap-x-10 gap-y-6 border-y border-ivory-100/[.09] py-7 sm:grid-cols-[auto_minmax(0,1fr)]">
        <p>
          <span className="figure num block text-[4rem] leading-none text-ivory-50">{Math.round(s.score * 100)}</span>
          <span className="mt-1 block text-[13px] text-ivory-400">{t("md.s.score")}</span>
        </p>
        <div className="min-w-0">
          {s.rival && (
            <>
              <Bars
                max={1}
                text={percent}
                rows={[
                  { key: "me", label: t("md.r.model"), value: s.score, color: INK.main },
                  { key: "rival", label: t(rivalName(s.rival.who)), value: s.rival.score },
                ]}
              />
              <p className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-ivory-200">{t(Math.abs(s.score - s.rival.score) < 0.02 ? "md.s.tie" : lost ? "md.s.lose" : "md.s.win", { a: percent(s.score), b: percent(s.rival.score) })}</p>
            </>
          )}
        </div>
      </div>

      {(watches || job) && (
        <div className="mt-6 max-w-xl">
          {watches && <SwitchRow label={t("md.s.watch")} hint={t("md.s.watchHint")} checked={s.watch} disabled={change.isPending} onChange={(watch) => change.mutate({ watch })} />}
          {job && <SwitchRow label={t("md.s.plug")} hint={t("md.s.plugHint", { job: t(`lab.j.${job}` as MessageKey) })} checked={!!s.job} disabled={change.isPending} onChange={(on) => change.mutate({ job: on })} />}
        </div>
      )}
      {(s.kind === "class" || s.kind === "guess" || s.kind === "search") && <Try s={s} admin={open} />}
      <div className="mt-12">
        <Report r={s.report} />
      </div>
      {s.history.length > 1 && <History s={s} />}
    </article>
  );
}

function History({ s }: { s: LabSmall }) {
  const t = useT();
  const at = (i: number) => s.history[Math.round(i)] ?? s.history.at(-1)!;
  return (
    <section className="mt-12">
      <SectionTitle>{t("md.s.history")}</SectionTitle>
      <p className="-mt-1 mb-4 text-[14.5px] text-ivory-400">{t("md.s.historyLead")}</p>
      <Lines
        label={t("md.s.history")}
        unit="%"
        digits={0}
        min={0}
        max={100}
        height={200}
        xTicks={[0, s.history.length - 1]}
        xText={(i) => `${fmtDayMonth(new Date(at(i).at))}, ${t("md.s.points", { n: at(i).rows })}`}
        series={[
          { key: "me", label: t("md.r.model"), color: INK.main, points: s.history.map((h, i) => [i, h.score * 100]) },
          { key: "rival", label: t("md.t.vSimple"), color: INK.plain, dash: "5 4", points: s.history.flatMap((h, i) => (h.rival === null ? [] : [[i, h.rival * 100] as [number, number]])) },
        ]}
      />
    </section>
  );
}

/** Asks it something: what it says, how sure, and which words decided. */
function Try({ s, admin }: { s: LabSmallFull; admin: boolean }) {
  const t = useT();
  const [text, setText] = useState("");
  const [got, setGot] = useState<LabTried | null>(null);
  const go = useAct((_: void) => api<LabTried>(`/api/lab/small/${s.id}/try`, { body: { text: text.trim() } }), setGot);
  const hint = t(`md.s.try.${s.kind}` as MessageKey);
  const best = got?.labels?.[0];
  return (
    <section className="mt-10">
      <SectionTitle>{t("md.s.try")}</SectionTitle>
      <form className="flex flex-wrap gap-2.5" onSubmit={(e) => (e.preventDefault(), text.trim() && go.mutate())}>
        <input className="field min-w-0 flex-1 basis-60" value={text} maxLength={2000} placeholder={hint} aria-label={hint} onChange={(e) => setText(e.target.value)} />
        <button className="pill-ivory" disabled={!text.trim() || go.isPending}>
          {t("md.s.tryGo")}
        </button>
      </form>
      {got && (
        <div className="mt-6" aria-live="polite">
          {got.labels && best && (
            <div className="grid gap-x-12 gap-y-6 md:grid-cols-2">
              <div>
                <p className="title mb-4 break-words text-[1.4rem] text-ivory-50">{best.label}</p>
                <Bars max={1} text={(v) => (v < 0.01 ? "< 1 %" : percent(v))} rows={got.labels.slice(0, 5).map((l, i) => ({ key: l.label, label: l.label, value: l.p, color: i ? INK.plain : INK.main }))} />
                {best.p < 0.4 && <p className="mt-3 text-[14px] text-ember-400">{t("md.s.unsure")}</p>}
              </div>
              {!!got.because?.length && <Weights list={got.because} title={t("md.s.because")} />}
            </div>
          )}
          {got.value !== undefined && (
            <p>
              <span className="figure num text-[3rem] text-ivory-50">{Math.round(got.value)}</span> <span className="text-[15px] text-ivory-300">min{got.low !== undefined && got.high !== undefined && `, ${t("md.s.between", { a: Math.round(got.low), b: Math.round(got.high) })}`}</span>
            </p>
          )}
          {got.found && <Found s={s} q={text.trim()} found={got.found} admin={admin} />}
        </div>
      )}
    </section>
  );
}

/** Words pulling one way or the other, from the middle. */
export function Weights({ list, title }: { list: [string, number][]; title: string }) {
  const t = useT();
  const top = Math.max(...list.map(([, v]) => Math.abs(v)), 1e-9);
  // Nothing against: the whole width is for what speaks for it.
  const half = list.some(([, v]) => v < 0) ? 50 : 0;
  return (
    <div>
      {title && <p className="mb-3 text-[14px] font-medium text-ivory-200">{title}</p>}
      <ul className="grid gap-1.5">
        {list.slice(0, 10).map(([w, v]) => (
          <li key={w} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-3 text-[14px]">
            <span className="truncate text-ivory-200">{w}</span>
            <span className="relative block h-2.5" title={`${t(v > 0 ? "md.s.for" : "md.s.against")} ${fr(Math.abs(v), 2)}`}>
              <span className="absolute inset-y-0 w-px bg-ivory-100/30" style={{ left: `${half}%` }} />
              <span className="absolute inset-y-0 rounded-sm" style={{ background: v > 0 ? INK.main : INK.plain, width: `${(Math.abs(v) / top) * (half || 100)}%`, ...(v > 0 ? { left: `${half}%` } : { right: "50%" }) }} />
            </span>
          </li>
        ))}
      </ul>
      {half > 0 && (
        <p className="mt-2 grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-3 text-[13px] text-ivory-400">
          <span />
          <span className="flex justify-between">
            <span>{t("md.s.against")}</span>
            <span>{t("md.s.for")}</span>
          </span>
        </p>
      )}
    </div>
  );
}

function Found({ s, q, found, admin }: { s: LabSmall; q: string; found: NonNullable<LabTried["found"]>; admin: boolean }) {
  const t = useT();
  const models = useOllama();
  const list = models.data?.filter((m) => !/embed/.test(m.name)) ?? [];
  const [picked, setPicked] = useState("");
  const model = list.find((m) => m.name === picked)?.name ?? list.find((m) => m.size > 1.5e9 && m.size < 6e9 && !m.name.startsWith("nocturne-"))?.name ?? list[0]?.name;
  const [said, setSaid] = useState<string | null>(null);
  const go = useAct(
    (_: void) => api<{ answer: string | null }>(`/api/lab/small/${s.id}/answer`, { body: { text: q, model } }),
    (r) => (r.answer ? setSaid(r.answer) : toast(t("md.q.noAnswer"))),
  );
  if (!found.length) return <p className="text-[15px] text-ivory-300">{t("md.q.nothing")}</p>;
  return (
    <>
      {said && <p className="mb-6 max-w-[66ch] whitespace-pre-line border-l-2 border-crimson-500 pl-4 text-[16px] leading-relaxed text-ivory-50">{said}</p>}
      <ol>
        {found.map((f, i) => (
          <li key={`${f.folder}/${f.title}`} className="row grid grid-cols-[1.6rem_minmax(0,1fr)_auto] gap-x-3 py-3.5">
            <span className="figure num text-[1.1rem] text-ivory-300">{i + 1}</span>
            <span className="min-w-0">
              <span className="block break-words text-[15px] font-semibold text-ivory-50">{f.title}</span>
              <span className="block truncate text-[13px] text-ivory-400">{f.folder || "/"}</span>
              <span className="mt-1 line-clamp-3 block break-words text-[14px] leading-relaxed text-ivory-300">{f.text}</span>
            </span>
            <span className="num text-[13px] text-ivory-400">{percent(Math.min(1, f.score))}</span>
          </li>
        ))}
      </ol>
      {model && (
        <div className="mt-5">
          <div className="flex flex-wrap gap-2.5">
            <select className="field min-w-0 max-w-full basis-60" aria-label={t("md.q.model")} value={model} onChange={(e) => setPicked(e.target.value)}>
              {list.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name} {m.params && `(${m.params})`}
                </option>
              ))}
            </select>
            <button className="pill-line" disabled={!admin || go.isPending} onClick={() => go.mutate()}>
              {t(go.isPending ? "md.q.answering" : "md.q.answer")}
            </button>
          </div>
          <p className="mt-2 text-[13px] text-ivory-400">{t("md.q.answerHint")}</p>
        </div>
      )}
    </>
  );
}
