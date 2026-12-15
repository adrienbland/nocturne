import type { ExamItem } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { Icon, type IconName } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { CardDeck, useDueCards, useMasteries } from "../components/Revision";
import { ReadyBar, StudyRoom, Tile, groupPapers, readiness, useExamRevision, type Paper, type StudyTarget } from "../components/Study";
import { Empty, PageHeader, Skeleton } from "../components/ui";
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
      <TodayCards />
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
            <div role="tablist" aria-label={t("revp.whichExam")} className="mb-6 flex gap-2 overflow-x-auto pb-1">
              {soon.map((e) => (
                <button
                  key={e.id}
                  role="tab"
                  aria-selected={e === exam}
                  onClick={() => setPick(e.id)}
                  className={`shrink-0 rounded-full border px-4 py-2 text-sm ${e === exam ? "border-ivory-200 bg-ivory-100 text-ink-950" : "border-ink-700 text-ivory-300 hover:border-ivory-400"}`}
                >
                  {e.title}
                  <span className={`num ml-2 text-xs ${e === exam ? "text-ink-700" : "text-ivory-500"}`}>
                    {t("revp.inDays", { n: Math.max(0, daysTo(e.startsAt)) })}
                  </span>
                </button>
              ))}
            </div>
          )}
          <ExamRevisionView key={exam.id} exam={exam} />
        </>
      )}
    </>
  );
}

function TodayCards() {
  const t = useT();
  const due = useDueCards();
  const [open, setOpen] = useState(false);
  const n = due.data?.totalDue ?? 0;
  if (!n) return null;
  return (
    <div className="mb-8 flex flex-wrap items-center gap-4 rounded-xl border border-crimson-700/60 bg-crimson-950/30 p-4">
      <span className="display text-[40px] leading-none text-crimson-300">{n}</span>
      <div className="min-w-0 flex-1">
        <p className="title text-ivory-50">{t("rev.today")}</p>
        <p className="text-sm text-ivory-400">{t("revp.todayLead")}</p>
      </div>
      <button className="pill-red" onClick={() => setOpen(true)}>
        {t("rev.start")}
      </button>
      {open && (
        <Sheet title={t("rev.today")} onClose={() => setOpen(false)} wide>
          <CardDeck />
        </Sheet>
      )}
    </div>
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
    ? `${exam.title} — ${shortPart(
        part.title,
        pList.map((p) => p.title),
      )}`
    : exam.title;
  const openExam = (mode: Extract<StudyTarget, { kind: "exam" }>["mode"]) => setRoom({ kind: "exam", examId: exam.id, partId, title: examTitle, mode });

  return (
    <>
      {/* Where I stand */}
      <section className="mb-10 grid gap-6 rounded-2xl border border-ink-700 bg-ink-900/60 p-5 grid-cols-[1fr_auto] items-end sm:p-7">
        <div className="min-w-0">
          <h2 className="title text-2xl text-ivory-50 sm:text-3xl">{exam.title}</h2>
          <p className="mt-1 text-ivory-400">{new Date(exam.startsAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
          <div className="mt-5 max-w-md">
            <ReadyBar value={overall} className="h-2.5" />
            <p className="mt-2 text-sm text-ivory-300">{overall === null ? t("revp.readyNone") : t("revp.ready", { p: pct(overall), weak })}</p>
          </div>
        </div>
        <div className="text-right">
          <p className={`display text-[48px] leading-none sm:text-[64px] ${days <= 3 ? "text-crimson-400" : "text-ivory-50"}`}>{Math.max(0, days)}</p>
          <p className="text-sm text-ivory-400">{t("revp.daysLeft", { n: Math.max(0, days) })}</p>
        </div>
        {pList.length > 1 && (
          <div className="col-span-2 flex flex-wrap gap-1" role="tablist" aria-label={t("revp.part")}>
            {[undefined, ...pList.map((p) => p.id)].map((id) => (
              <button
                key={id ?? "all"}
                role="tab"
                aria-selected={partId === id}
                onClick={() => setPartId(id)}
                className={`rounded-full border px-3.5 py-1.5 text-sm ${partId === id ? "border-ivory-200 bg-ivory-100 text-ink-950" : "border-ink-700 text-ivory-300 hover:border-ivory-400"}`}
              >
                {id === undefined
                  ? t("revp.allParts")
                  : shortPart(
                      pList.find((p) => p.id === id)!.title,
                      pList.map((p) => p.title),
                    )}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* The whole exam */}
      <section className="mb-12" aria-labelledby="h-exam">
        <h3 id="h-exam" className="title mb-1 text-xl text-ivory-50">
          {t("revp.wholeExam")}
        </h3>
        <p className="mb-4 text-sm text-ivory-400">{t("revp.wholeExamLead")}</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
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
        <h3 id="h-units" className="title mb-1 text-xl text-ivory-50">
          {t("revp.byUnit")}
        </h3>
        <p className="mb-4 text-sm text-ivory-400">{t("revp.byUnitHint")}</p>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {units.map((u, i) => {
            const w = weight(u.id);
            const um = masteries.data?.units[u.id];
            const has = !!um?.hasRevision;
            const title = `${u.label}${u.title ? ` — ${u.title}` : ""}`;
            const go = (mode: "fiche" | "quiz" | "cards") => setRoom({ kind: "unit", unitId: u.id, title, mode });
            const btn = (mode: "fiche" | "quiz" | "cards", icon: IconName, label: string) => (
              <button
                onClick={() => go(mode)}
                className="flex flex-1 flex-col items-center gap-1 rounded-lg border border-ink-700 py-2.5 text-xs text-ivory-200 transition-colors hover:border-ivory-400 hover:text-ivory-50"
              >
                <Icon name={icon} className="size-5" />
                {label}
              </button>
            );
            return (
              <article key={u.id} className={`flex flex-col rounded-xl border border-ink-700 bg-ink-900/60 p-4 ${w === 0 ? "opacity-50" : ""}`}>
                <div className="flex items-start gap-3">
                  <span className="display text-[28px] leading-none text-ivory-500">{u.number}</span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/courses/${u.id}`} className="line-clamp-2 text-[15px] leading-snug text-ivory-50 hover:underline">
                      {u.title || u.label}
                    </Link>
                    <p className="mt-1 flex items-center gap-2 text-xs text-ivory-500">
                      {w !== null && (
                        <span className="flex gap-0.5" title={t("revp.weight", { n: w })}>
                          {[1, 2, 3].map((k) => (
                            <span key={k} className={`size-1.5 rounded-full ${w >= k ? "bg-crimson-500" : "bg-ink-600"}`} />
                          ))}
                        </span>
                      )}
                      {w !== null ? t(`revp.w${Math.min(3, w)}` as MessageKey) : u.label}
                    </p>
                  </div>
                  <span className="num text-sm text-ivory-300">{ready[i] === null ? "" : `${pct(ready[i])} %`}</span>
                </div>
                <ReadyBar value={ready[i]} className="mt-3" />
                {has ? (
                  <div className="mt-4 flex gap-2">
                    {btn("fiche", "note", t("study.fiche"))}
                    {btn("quiz", "grimoire", t("study.quiz"))}
                    {btn("cards", "habits", um?.cardsDue ? t("revp.cardsDue", { n: um.cardsDue }) : t("study.cards"))}
                  </div>
                ) : (
                  <Link href={`/courses/${u.id}`} className="pill-line mt-4 justify-center">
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
