import type { ExamItem } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Icon, type IconName } from "../components/Icon";
import { useMasteries } from "../components/Revision";
import { StudyTracker } from "../components/StudyTracker";
import { StudyRoom, Tile, groupPapers, readiness, useExamRevision, type Paper, type StudyTarget } from "../components/Study";
import { Empty, Etching, Meter, PageHeader, Skeleton, Tabs } from "../components/ui";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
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

const daysTo = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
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
                  {e.title} <span className="num text-[13px] font-normal text-ivory-400">{t("revp.inDays", { n: Math.max(0, daysTo(e.startsAt)) })}</span>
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
  const days = daysTo(exam.startsAt);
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
  const openExam = (mode: Extract<StudyTarget, { kind: "exam" }>["mode"]) => setRoom({ kind: "exam", examId: exam.id, partId, title: examTitle, mode });

  return (
    <>
      {/* Where I stand: the moon grows with what is known. */}
      <section className="mb-14 grid items-center gap-x-12 gap-y-6 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 max-sm:order-last">
          <h2 className="display break-words text-[clamp(1.9rem,4.4vw,3.4rem)] !leading-[1.02] text-ivory-50">{exam.title}</h2>
          <p className="voice mt-3 text-xl text-ivory-200">
            <span className="capitalize-first inline-block">{new Date(exam.startsAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</span>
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
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
          <Tile
            figure={<Icon name="note" className="size-8" />}
            title={t("study.examFiche")}
            hint={d?.makingFiche ? t("revp.making") : d?.fiche ? (part ? t("revp.ficheForPart") : t("revp.ficheReady")) : t("revp.ficheToMake")}
            tone={d?.fiche ? "plain" : "hot"}
            onClick={() => openExam("fiche")}
          />
          <Tile
            figure={m?.bestScore != null ? pct(m.bestScore) : <Icon name="grimoire" className="size-8" />}
            unit={m?.bestScore != null ? "%" : undefined}
            title={t("study.examQuiz")}
            hint={m?.bestScore != null ? t("revp.bestShort") : t("revp.examQuizHint")}
            onClick={() => openExam("quiz")}
          />
          <Tile
            figure={<Icon name="exam" className="size-8" />}
            title={t("study.papersQuiz")}
            hint={
              (d?.annales ?? paperQs) ? t("revp.papersQuizExact", { q: d?.annales ?? paperQs }) : papers.length ? t("revp.papersQuizHint") : t("revp.noPapers")
            }
            onClick={() => openExam("annales")}
          />
          <Tile
            figure={paperGroups.length}
            unit={t("revp.subjects")}
            title={t("study.papers")}
            hint={papers.length ? t("revp.papersIn", { n: papers.filter((p) => (p.info?.usable ?? 1) > 0).length }) : t("revp.noPapersYet")}
            tone={papers.length ? "good" : "plain"}
            onClick={() => openExam("papers")}
            disabled={!papers.length}
          />
          <Tile
            figure={(m?.cardsTotal ?? 0) > 0 ? (m?.cardsDue ?? 0) : <Icon name="habits" className="size-8" />}
            unit={(m?.cardsTotal ?? 0) > 0 ? t("revp.due") : undefined}
            title={t("study.examCards")}
            hint={
              (m?.cardsTotal ?? 0) > 0
                ? t("revp.learntOf", { l: m?.cardsLearnt ?? 0, n: m?.cardsTotal ?? 0 })
                : d?.makingCards
                  ? t("revp.making")
                  : t("revp.examCardsHint")
            }
            tone={(m?.cardsDue ?? 0) > 0 ? "hot" : "plain"}
            onClick={() => openExam("cards")}
          />
        </div>
      </section>

      {/* Prosit by prosit */}
      <section aria-labelledby="h-units">
        <h3 id="h-units" className="title mb-1 text-[22px] text-ivory-50">
          {t("revp.byUnit")}
        </h3>
        <p className="mb-4 text-sm text-ivory-400">{t("revp.byUnitHint")}</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {units.map((u, i) => {
            const w = weight(u.id);
            const um = masteries.data?.units[u.id];
            const has = !!um?.hasRevision;
            const title = `${u.label}${u.title ? `, ${u.title}` : ""}`;
            const go = (mode: "fiche" | "quiz" | "cards") => setRoom({ kind: "unit", unitId: u.id, title, mode });
            const btn = (mode: "fiche" | "quiz" | "cards", icon: IconName, label: string) => (
              <button onClick={() => go(mode)} className="flex min-h-[3.75rem] flex-1 flex-col items-center justify-center gap-1.5 rounded-lg text-[13px] text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] transition-[box-shadow,color,transform] hover:text-ivory-50 hover:shadow-[inset_0_0_0_1px_#858078] active:scale-[.97]">
                <Icon name={icon} className="size-5" />
                {label}
              </button>
            );
            const p = ready[i] ?? null;
            return (
              <article key={u.id} className={`panel flex flex-col p-4 sm:p-5 ${w === 0 ? "opacity-60" : ""}`}>
                <div className="flex items-start gap-4">
                  <span className={`figure w-9 shrink-0 text-[2.7rem] ${p !== null && p >= 0.75 ? "text-ivory-50" : "etched"}`}>{u.number}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/courses/${u.id}`} className="tap title block break-words text-[15.5px] leading-snug text-ivory-50 hover:text-white hover:underline hover:decoration-crimson-500 hover:underline-offset-4">
                      {u.title || u.label}
                    </Link>
                    <p className="mt-1.5 flex items-center gap-2 text-[13px] text-ivory-400">
                      {w !== null && (
                        <span className="flex items-end gap-[2px]" title={t("revp.weight", { n: w })}>
                          {[1, 2, 3].map((k) => (
                            <span key={k} className={`w-[3px] rounded-[1px] ${["h-1.5", "h-2.5", "h-3.5"][k - 1]} ${w >= k ? "bg-crimson-500" : "bg-ink-700"}`} />
                          ))}
                        </span>
                      )}
                      {w !== null ? t(`revp.w${Math.min(3, w)}` as MessageKey) : u.label}
                    </p>
                  </div>
                  <span className="num shrink-0 text-sm font-semibold text-ivory-200">{p === null ? "" : `${pct(p)} %`}</span>
                </div>
                <div className="mb-4 mt-4">
                  <Meter value={p ?? 0} label={t("path.ready", { p: p === null ? 0 : pct(p) })} tone={p !== null && p >= 0.75 ? "sage" : p !== null && p >= 0.4 ? "ember" : "crimson"} className="h-1.5" />
                </div>
                {has ? (
                  <div className="mt-auto flex gap-2">
                    {btn("fiche", "note", t("study.fiche"))}
                    {btn("quiz", "grimoire", t("study.quiz"))}
                    {btn("cards", "habits", um?.cardsDue ? `${t("study.cards")} (${um.cardsDue})` : t("study.cards"))}
                  </div>
                ) : (
                  <Link href={`/courses/${u.id}`} className="pill-line mt-auto">
                    {t("revp.prepare")}
                  </Link>
                )}
              </article>
            );
          })}
        </div>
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
