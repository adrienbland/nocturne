import type { LangDay, LangDaySummary, LangPlanBlock, LangStart, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Skeleton, Stat } from "../../ui";
import { Drawing } from "../../hall/Drawing";
import { listens, refresh, said, useOverview } from "./api";
import { Exercise, Missed, quietFocus } from "./Exercise";
import { Lesson } from "./Grammar";
import { Reader } from "./Reader";
import { Session } from "./Session";
import { drawKind, KIND_BOX } from "./travel/kinds";

/** "Grammaire : le parfait". */
export const blockName = (b: Pick<LangPlanBlock, "kind" | "title">, t: ReturnType<typeof useT>) => (b.title ? t("lg.blockTitle", { k: t(`lg.kind.${b.kind}`), t: b.title }) : t(`lg.kind.${b.kind}`));

/** The guided session: its parts one after the other, left and found again where it was. */
export function Day({ language, chat, onLeave }: { language: LearnLanguage; chat: boolean; onLeave: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const o = useOverview(language.id);
  const [day, setDay] = useState<LangDay | null>(null);
  const [part, setPart] = useState<LangStart | null>(null);
  /** Waiting to begin: at the start of the session there is nothing to wait for. */
  const [go, setGo] = useState(true);
  const plan = useMutation({
    mutationFn: () => api<LangDay>(`/api/lang/${language.id}/day`, { body: { minutes: o.data!.plans.reduce((a, b) => (Math.abs(b.minutes - language.minutes) < Math.abs(a.minutes - language.minutes) ? b : a)).minutes } }),
    onSuccess: (d) => (setGo(true), setDay(d)),
  });
  const open = useMutation({
    mutationFn: ({ at, ...body }: { at: number; skip?: boolean; spent?: number }) => api<LangStart>(`/api/lang/days/${day!.id}/blocks/${at}`, { body: { ...body, listening: listens(language.code) } }),
    onSuccess: (r, b) => {
      setDay(r.day);
      setPart(b.skip ? null : r);
      if (b.skip) setGo(false);
      if (r.day.finished) refresh(qc);
    },
  });
  // Today's session as it was left, or a new one.
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current || !o.data) return;
    begun.current = true;
    if (o.data.day) setDay(o.data.day);
    else plan.mutate();
  }, [o.data]);
  const at = day ? day.blocks.findIndex((b) => b.state === "todo" || b.state === "open") : -1;
  const block = day?.blocks[at];
  /** A lesson or a text is read first; the rest starts by itself, or at a press after the first part. */
  const readsFirst = block?.state === "todo" && (block.kind === "grammar" || block.kind === "reading");
  useEffect(() => {
    if (block && !part && !readsFirst && go && !open.isPending && !open.isError) open.mutate({ at });
  }, [block, part, readsFirst, go]);
  const done = useMutation({
    mutationFn: () => api<LangDay>(`/api/lang/days/${day!.id}`),
    onSuccess: (d) => (setPart(null), setGo(false), setDay(d), d.finished && refresh(qc)),
  });

  const failed = plan.error ?? o.error;
  if (failed)
    return (
      <div className="py-10 text-center">
        <p className="voice text-[19px] text-ivory-100">{said(failed, t("common.error"))}</p>
        <button className="pill-line mt-5" onClick={onLeave}>
          {t("lang.back")}
        </button>
      </div>
    );
  if (!day) return <Skeleton className="mx-auto h-96 max-w-2xl" />;
  if (!block) return <Summary day={day} language={language} onLeave={onLeave} onMore={() => (setPart(null), plan.mutate())} />;
  const skip = (
    <button className="pill-ghost h-11" disabled={open.isPending} onClick={() => open.mutate({ at, skip: true })}>
      {t("lg.skip")}
    </button>
  );
  const begin = (spent?: number) => (setGo(true), open.mutate({ at, spent }));
  const wide = readsFirst && !part;
  let body: ReactNode;
  if (part?.session) body = <Session key={part.session.id} language={language} given={part.session} onLeave={onLeave} onDone={() => done.mutate()} />;
  else if (part?.run) body = <Exercise key={part.run.id} language={language} given={part.run} onLeave={onLeave} onDone={() => done.mutate()} />;
  else if (readsFirst && block.kind === "grammar") body = <Lesson key={block.ref} language={language} id={block.ref} onPractise={begin} extra={skip} />;
  else if (readsFirst) body = <Reader key={block.ref} language={language} id={block.ref} chat={chat} onQuestions={begin} extra={skip} />;
  else if (open.isError || !go)
    body = (
      <section className="paper dealt-card mx-auto max-w-2xl">
        <span className="-mt-1 mb-5 block w-56 max-w-full overflow-hidden rounded-[8px] shadow-[0_0_0_2px_#0a0a0c]">
          <Drawing id={`kind-${block.kind}`} box={KIND_BOX} draw={drawKind(block.kind)} />
        </span>
        <p className="text-sm text-ivory-400">{t("lg.next")}</p>
        <h2 className="display mt-2 text-[clamp(2rem,5vw,3.4rem)] leading-[1.04] text-ivory-50">{blockName(block, t)}</h2>
        <p className="voice mt-3 text-[18px] text-ivory-300">{t("lg.about", { n: block.minutes })}</p>
        <div className="mt-8 flex flex-wrap gap-2">
          <button className="pill-red h-11 px-6" autoFocus disabled={open.isPending} onClick={() => begin()}>
            {t("lang.continue")}
          </button>
          {skip}
        </div>
      </section>
    );
  else body = <Skeleton className="mx-auto h-96 max-w-2xl" />;
  return (
    <>
      <div className={`mb-8 flex items-center gap-4 ${wide ? "" : "mx-auto max-w-2xl"}`}>
        <ol className="flex min-w-0 flex-1 gap-1.5" aria-label={t("lg.parts")}>
          {day.blocks.map((b, i) => (
            <li key={i} className="min-w-0" style={{ flex: b.minutes }} aria-current={i === at ? "step" : undefined}>
              <span className={`block h-1.5 rounded-[2px] ${b.state === "done" ? "bg-ivory-200" : i === at ? "bg-crimson-500" : "hatch text-ink-600"}`} />
              <span className={`mt-1.5 block truncate text-xs ${i === at ? "text-ivory-100" : "text-ivory-500"} max-sm:[&:not(.now)]:invisible ${i === at ? "now" : ""}`}>{t(`lg.kind.${b.kind}`)}</span>
            </li>
          ))}
        </ol>
        {wide && (
          <button className="pill-ghost shrink-0" onClick={onLeave}>
            {t("lang.pause")}
          </button>
        )}
      </div>
      {open.isError && (
        <p role="alert" className="mx-auto mb-5 max-w-2xl text-sm text-crimson-400">
          {said(open.error, t("common.error"))}
        </p>
      )}
      {body}
    </>
  );
}

function Summary({ day, language, onLeave, onMore }: { day: LangDay; language: LearnLanguage; onLeave: () => void; onMore: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["learn", "day", day.id], queryFn: () => api<LangDaySummary>(`/api/lang/days/${day.id}/summary`) });
  if (!q.data) return <Skeleton className="mx-auto h-96 max-w-2xl" />;
  const s = q.data;
  const did = s.day.blocks.filter((b) => b.state === "done");
  return (
    <section className="paper dealt-card mx-auto max-w-2xl">
      <h2 className="display text-[clamp(2rem,5vw,3rem)] text-ivory-50">{t("lang.doneTitle")}</h2>
      <p className="voice mt-3 text-[18px] text-ivory-300">{t(!did.length ? "lg.sumNone" : s.missed.length || s.words.length ? "lg.sumMissed" : "lg.sumClean")}</p>
      {did.length > 0 && (
        <>
          <div className="mt-8 flex flex-wrap gap-x-12 gap-y-6">
            <Stat size="lg" value={s.minutesSpent} unit="min" label={t("lg.ofWork")} />
            <Stat size="lg" value={s.right} unit={`/ ${s.total}`} label={t("lang.rightAnswers")} />
          </div>
          <ul className="mt-8">
            {s.day.blocks.map((b, i) => (
              <li key={i} className="row flex min-h-12 items-center gap-4 py-2.5">
                <span className={`block w-16 shrink-0 overflow-hidden rounded-md shadow-[0_0_0_1.5px_#0a0a0c] ${b.state === "done" ? "" : "opacity-40 grayscale"}`}>
                  <Drawing id={`kind-${b.kind}`} box={KIND_BOX} draw={drawKind(b.kind)} />
                </span>
                <span className={`min-w-0 flex-1 ${b.state === "done" ? "text-ivory-100" : "text-ivory-500"}`}>{blockName(b, t)}</span>
                <span className="num shrink-0 text-sm text-ivory-400">{b.state === "done" ? `${b.right}/${b.total}` : t("lg.skipped")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(s.missed.length > 0 || s.words.length > 0) && (
        <div className="mt-10">
          <h3 className="title mb-2 text-[19px] text-ivory-50">{t("lg.toKeep")}</h3>
          <Missed missed={s.missed} code={language.code} />
          <ul className={s.missed.length ? "mt-3 border-t border-ink-700 pt-1" : ""}>
            {s.words.map((w) => (
              <li key={w.id} className="row flex min-h-12 flex-wrap items-baseline gap-x-6 gap-y-1 py-2.5">
                <span className="w-48 font-semibold text-ivory-50" lang={language.code}>
                  {w.term}
                </span>
                <span className="flex-1 text-sm text-ivory-300">{w.translation}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-8 flex flex-wrap gap-2">
        <button ref={quietFocus} className="pill-red" onClick={onLeave}>
          {t("lang.backTo")}
        </button>
        <button className="pill-line" onClick={onMore}>
          {t("lg.oneMore")}
        </button>
      </div>
    </section>
  );
}
