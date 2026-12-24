import type { ExamItem } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useMasteries } from "../components/Revision";
import { StudyTracker } from "../components/StudyTracker";
import { StudyRoom, groupPapers, readiness, useExamRevision, useMisses, type Paper, type StudyTarget } from "../components/Study";
import { Bench, Tool } from "../components/school/Bench";
import "../components/school/desk.css";
import { locale } from "../components/school/library";
import { Empty, Etching, PageHeader, Skeleton, Tabs } from "../components/ui";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { daysUntil } from "../lib/date";
import { useExams, useLibrary } from "../lib/queries";

/**
 * Revising for one exam: the whole exam first (its sheet, quizzes, past papers, cards), then each
 * prosit, most likely to come up first. Everything opens in the study room, full screen.
 */

interface PartsData {
  parts: { id: string; title: string; papers: Paper[] }[];
  otherPapers: Paper[];
}
interface Scope {
  scope: { partId: string; unitId: string; weight: number }[];
}

const pct = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}`);

export function RevisionPage() {
  const t = useT();
  const exams = useExams();
  const soon = (exams.data ?? [])
    .filter((e) => e.group !== null && new Date(e.startsAt).getTime() > Date.now() - 86_400_000)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const [pick, setPick] = useState<string | null>(() => new URLSearchParams(window.location.search).get("exam"));
  const exam = soon.find((e) => e.id === pick) ?? soon[0];
  return (
    <>
      <PageHeader title={t("nav.revision")} lead={t("revp.lead")} />
      <StudyTracker examId={exam?.id} />
      {!exams.data ? (
        <Skeleton className="h-80" />
      ) : !exam ? (
        <Empty
          action={
            <Link href="/exams" className="pill-red">
              {t("exams.add")}
            </Link>
          }
        >
          {t("revp.noExam")}
        </Empty>
      ) : (
        <>
          {soon.length > 1 && (
            <Tabs
              label={t("revp.whichExam")}
              value={exam.id}
              onChange={setPick}
              options={soon.map((e) => [
                e.id,
                <span key={e.id}>
                  {e.title} <span className="num text-[13px] font-normal text-ivory-400">{t("revp.inDays", { n: Math.max(0, daysUntil(e.startsAt)) })}</span>
                </span>,
              ])}
            />
          )}
          <ExamRevisionView key={exam.id} exam={exam} />
        </>
      )}
    </>
  );
}

function ExamRevisionView({ exam }: { exam: ExamItem }) {
  const t = useT();
  const lib = useLibrary();
  const masteries = useMasteries();
  const [partId, setPartId] = useState<string | undefined>(undefined);
  const r = useExamRevision(exam.id, partId);
  const parts = useQuery({ queryKey: ["exam-parts", exam.id], queryFn: () => api<PartsData>(`/api/exams/${exam.id}/parts`), staleTime: 60_000 });
  const scope = useQuery({ queryKey: ["exam-scope", exam.id], queryFn: () => api<Scope>(`/api/exams/${exam.id}/scope`), staleTime: 60_000 });
  const [room, setRoom] = useState<StudyTarget | null>(null);
  const missed = useMisses().data?.items.filter((x) => x.unitId === `exam:${exam.id}` || x.unitId.startsWith(`b${exam.group}-`)).length ?? 0;

  const pList = parts.data?.parts ?? [];
  const part = pList.find((p) => p.id === partId);
  const weight = (u: string) => {
    const rows = (scope.data?.scope ?? []).filter((s) => s.unitId === u && (partId === undefined || s.partId === partId));
    return rows.length ? Math.max(...rows.map((s) => s.weight)) : null;
  };
  const units = (lib.data?.groups.flatMap((g) => g.units) ?? [])
    .filter((u) => u.group === exam.group && u.number !== null)
    .sort((a, b) => (weight(b.id) ?? -1) - (weight(a.id) ?? -1) || a.number! - b.number!);
  const titles = pList.map((p) => p.title);
  const tagged = (p: (typeof pList)[number]) => p.papers.map((f) => ({ ...f, part: shortPart(p.title, titles) }));
  // Unclaimed papers count for every part.
  const others = (parts.data?.otherPapers ?? []).map((f) => ({ ...f, part: pList.length > 1 ? t("study.everyPart") : undefined }));
  const papers = part ? [...tagged(part), ...others] : [...pList.flatMap(tagged), ...others];
  const d = r.data;
  const m = d?.mastery;
  const paperGroups = groupPapers(papers);
  const paperQs = paperGroups.reduce((n, g) => n + g.usable, 0);
  const days = daysUntil(exam.startsAt);
  const ready = units.map((u) => readiness(masteries.data?.units[u.id]));
  const known = ready.filter((x): x is number => x !== null);
  const overall = known.length ? ready.reduce<number>((a, x) => a + (x ?? 0), 0) / ready.length : null;
  const weak = units.filter((_, i) => (ready[i] ?? 0) < 0.5).length;
  const examTitle = part
    ? `${exam.title}, ${shortPart(
        part.title,
        pList.map((p) => p.title),
      )}`
    : exam.title;
  const openExam = (mode: Extract<StudyTarget, { kind: "exam" }>["mode"]) => setRoom({ kind: "exam", examId: exam.id, partId, group: exam.group, title: examTitle, mode });

  return (
    <>
      {/* Where I stand: the moon grows with what is known. */}
      <section className="mb-14 grid items-center gap-x-12 gap-y-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 max-sm:order-last">
          <h2 className="display break-words text-[clamp(1.9rem,4.4vw,3.4rem)] !leading-[1.02] text-ivory-50">{exam.title}</h2>
          <p className="voice mt-3 text-xl text-ivory-200">
            <span className="capitalize-first inline-block">{new Date(exam.startsAt).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" })}</span>
          </p>
          <div className="mt-6 flex items-end gap-3">
            <span className={`figure text-[clamp(4.5rem,9vw,6.5rem)] ${days <= 3 ? "text-crimson-400" : days <= 14 ? "text-ivory-50" : "etched"}`}>{Math.max(0, days)}</span>
            <span className="pb-1 text-ivory-400">{t("revp.daysLeft", { n: Math.max(0, days) })}</span>
          </div>
          <p className="mt-5 max-w-[46ch] text-[15px] leading-relaxed text-ivory-300">{overall === null ? t("revp.readyNone") : t("revp.ready", { p: pct(overall), weak })}</p>
        </div>
        <div role="img" aria-label={t("revp.moon", { p: overall === null ? 0 : pct(overall) })} className="relative size-[min(15rem,62vw)] sm:size-[clamp(13rem,24vw,21rem)]">
          <Etching phase={(overall ?? 0) * 0.5} lines={80} className="size-full" />
        </div>
        {pList.length > 1 && (
          <div className="-mb-7 min-w-0 max-sm:order-last sm:col-span-2">
            <Tabs
              label={t("revp.part")}
              value={partId ?? ""}
              onChange={(id) => setPartId(id || undefined)}
              options={[["", t("revp.allParts")] as const, ...pList.map((p) => [p.id, shortPart(p.title, titles)] as const)]}
            />
          </div>
        )}
      </section>

      {/* The whole exam */}
      <section className="mb-12" aria-labelledby="h-exam">
        <h3 id="h-exam" className="title mb-1 text-[22px] text-ivory-50">
          {t("revp.wholeExam")}
        </h3>
        <p className="mb-4 text-sm text-ivory-400">{t("revp.wholeExamLead")}</p>
        <Bench label={t("revp.wholeExam")}>
          <Tool
            art="sheet"
            etched={!d?.fiche}
            title={t("study.examFiche")}
            hint={d?.makingFiche ? t("revp.making") : d?.fiche ? (part ? t("revp.ficheForPart") : t("revp.ficheReady")) : t("revp.ficheToMake")}
            onClick={() => openExam("fiche")}
          />
          <Tool
            art="quiz"
            share={m?.bestScore}
            value={m?.bestScore != null ? `${pct(m.bestScore)}%` : undefined}
            title={t("study.examQuiz")}
            hint={m?.bestScore != null ? t("revp.bestShort") : t("revp.examQuizHint")}
            onClick={() => openExam("quiz")}
          />
          <Tool
            art="annales"
            value={d?.annales ?? (paperQs || undefined)}
            title={t("study.papersQuiz")}
            hint={(d?.annales ?? paperQs) ? t("revp.papersQuizExact", { q: d?.annales ?? paperQs }) : papers.length ? t("revp.papersQuizHint") : t("revp.noPapers")}
            etched={!papers.length}
            onClick={() => openExam("annales")}
          />
          <Tool
            art="papers"
            value={paperGroups.length || undefined}
            etched={!papers.length}
            title={t("study.papers")}
            hint={papers.length ? t("revp.papersIn", { n: papers.filter((p) => (p.info?.usable ?? 1) > 0).length }) : t("revp.noPapersYet")}
            onClick={() => openExam("papers")}
            disabled={!papers.length}
          />
          <Tool
            art="cards"
            value={(m?.cardsTotal ?? 0) > 0 ? (m?.cardsDue ?? 0) : undefined}
            etched={!m?.cardsTotal}
            hot={(m?.cardsDue ?? 0) > 0}
            title={t("study.examCards")}
            hint={(m?.cardsTotal ?? 0) > 0 ? t("revp.learntOf", { l: m?.cardsLearnt ?? 0, n: m?.cardsTotal ?? 0 }) : d?.makingCards ? t("revp.making") : t("revp.examCardsHint")}
            onClick={() => openExam("cards")}
          />
          <Tool art="misses" etched={!missed} value={missed || undefined} title={t("misses.title")} hint={t("misses.hint")} onClick={() => openExam("misses")} />
        </Bench>
      </section>

      {/* Prosit by prosit */}
      <section aria-labelledby="h-units">
        <h3 id="h-units" className="title mb-1 text-[22px] text-ivory-50">
          {t("revp.byUnit")}
        </h3>
        <p className="mb-4 text-sm text-ivory-400">{t("revp.byWeight")}</p>
        <ul>
          {units.map((u, i) => {
            const w = weight(u.id);
            const um = masteries.data?.units[u.id];
            const title = `${u.label}${u.title ? `, ${u.title}` : ""}`;
            const go = (mode: "fiche" | "quiz" | "cards") => setRoom({ kind: "unit", unitId: u.id, title, mode });
            const p = ready[i] ?? null;
            return (
              <li key={u.id} className={`moon-row row ${w === 0 ? "opacity-65" : ""}`}>
                <span className="moon-row-disc" role="img" aria-label={t("path.ready", { p: p === null ? 0 : pct(p) })}>
                  <Etching phase={(p ?? 0) * 0.5} lines={26} className="size-full" />
                  <span className={`figure moon-row-n ${p !== null && p >= 0.75 ? "is-full" : ""}`} aria-hidden="true">
                    {u.number}
                  </span>
                </span>
                <div className="min-w-0">
                  <Link href={`/courses/${u.id}`} className="title block break-words text-[17px] leading-snug text-ivory-50 hover:underline hover:decoration-crimson-500 hover:decoration-2 hover:underline-offset-4">
                    <span data-carry>{u.title || u.label}</span>
                  </Link>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2.5 text-[13.5px] text-ivory-400">
                    {w !== null && (
                      <span className="weights" title={t("revp.weight", { n: w })} aria-hidden="true">
                        {[1, 2, 3].map((k) => (
                          <i key={k} data-on={w >= k || undefined} />
                        ))}
                      </span>
                    )}
                    <span>{w !== null ? t(`revp.w${Math.min(3, w)}` as MessageKey) : u.label}</span>
                    {p !== null && <span className="num text-ivory-200">{t("revp.readyShort", { p: pct(p) })}</span>}
                  </p>
                </div>
                <div className="moon-row-acts">
                  {um?.hasRevision ? (
                    <>
                      <button className="pill-ghost" onClick={() => go("fiche")}>
                        {t("study.fiche")}
                      </button>
                      <button className="pill-ghost" onClick={() => go("quiz")}>
                        {t("study.quiz")}
                      </button>
                      <button className={um.cardsDue ? "pill-line" : "pill-ghost"} onClick={() => go("cards")}>
                        {um.cardsDue ? `${t("study.cards")} (${um.cardsDue})` : t("study.cards")}
                      </button>
                    </>
                  ) : (
                    <Link href={`/courses/${u.id}`} className="pill-line">
                      {t("revp.prepare")}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {room && <StudyRoom target={room} papers={papers} onChange={setRoom} onClose={() => setRoom(null)} />}
    </>
  );
}

/** "Administration du S.I. - Sécurité du S.I. (CCTL)" among its siblings → "Sécurité du S.I.". */
function shortPart(title: string, all: string[]) {
  const prefix = /^(.+?) - /.exec(title)?.[1];
  const s = prefix && all.every((x) => x.startsWith(`${prefix} - `)) ? title.slice(prefix.length + 3) : title;
  return s.replace(/\s*\((cctl|ccf)\)\s*$/i, "");
}
