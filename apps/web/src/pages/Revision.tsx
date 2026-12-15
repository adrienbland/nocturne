import type { ExamItem } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { Icon, type IconName } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { CardDeck, Fiche, MasteryChip, QuizMaker, useDueCards, useMasteries, useRevision, type CustomQuiz, type Mastery } from "../components/Revision";
import { FileView, ViewerActions, type ViewerTarget } from "../components/Viewer";
import { Empty, PageHeader, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { useExams, useLibrary } from "../lib/queries";

/**
 * Revising for one exam, in one place: read (the exam's general sheet, each prosit's sheet, the
 * past papers), test yourself (general quiz, past papers' quiz, each prosit's quiz), learn the cards.
 */

type Paper = { name: string; path: string; preview: string; kind: string };
interface PartsData {
  parts: { id: string; title: string; papers: Paper[] }[];
  otherPapers: Paper[];
}
interface ExamRevision {
  available: boolean;
  customQuiz: CustomQuiz | null;
  mastery: Mastery | null;
  makingCards: boolean;
  fiche: { text: string; model: string; at: string } | null;
}
interface Scope {
  scope: { partId: string; unitId: string; weight: number }[];
}

type Open =
  | { kind: "examFiche" }
  | { kind: "examQuiz"; annales: boolean }
  | { kind: "examCards" }
  | { kind: "paper"; target: ViewerTarget }
  | { kind: "unit"; what: "fiche" | "quiz" | "cards"; unitId: string; label: string };

const daysTo = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);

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
            <div role="tablist" className="mb-6 flex flex-wrap gap-2">
              {soon.map((e) => (
                <button
                  key={e.id}
                  role="tab"
                  aria-selected={e === exam}
                  onClick={() => setPick(e.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-sm ${e === exam ? "border-ivory-300 bg-ivory-100/10 text-ivory-50" : "border-ink-700 text-ivory-300 hover:border-ink-600"}`}
                >
                  {e.title}
                  <span className="num ml-2 text-xs text-ivory-500">{t("revp.inDays", { n: Math.max(0, daysTo(e.startsAt)) })}</span>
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
  return (
    <div className="mb-8 flex flex-wrap items-center gap-4 rounded-xl border border-ink-700 bg-ink-900/60 p-4">
      <Icon name="grimoire" className="size-5 text-crimson-400" />
      <div className="min-w-0 flex-1">
        <p className="title text-ivory-50">{t("rev.today")}</p>
        <p className="text-sm text-ivory-400">{n ? t("rev.todayN", { n }) : t("revp.noneDue")}</p>
      </div>
      {n > 0 && (
        <button className="pill-red" onClick={() => setOpen(true)}>
          {t("rev.start")}
        </button>
      )}
      {open && (
        <Sheet title={t("rev.today")} onClose={() => setOpen(false)} wide>
          <CardDeck />
        </Sheet>
      )}
    </div>
  );
}

/** A big, plainly named action. */
function Action({
  icon,
  title,
  hint,
  onClick,
  busy,
  primary,
}: {
  icon: IconName;
  title: string;
  hint?: ReactNode;
  onClick: () => void;
  busy?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={`flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors disabled:opacity-60 ${
        primary ? "border-crimson-600/70 bg-crimson-950/40 hover:border-crimson-400" : "border-ink-700 bg-ink-900/60 hover:border-ivory-400"
      }`}
    >
      <Icon name={icon} className={`mt-0.5 size-4 shrink-0 ${primary ? "text-crimson-300" : "text-ivory-400"}`} />
      <span className="min-w-0">
        <span className="block text-[15px] text-ivory-50">{busy ? <span className="animate-pulse">{title}</span> : title}</span>
        {hint && <span className="block text-xs text-ivory-500">{hint}</span>}
      </span>
    </button>
  );
}

function ExamRevisionView({ exam }: { exam: ExamItem }) {
  const t = useT();
  const qc = useQueryClient();
  const lib = useLibrary();
  const masteries = useMasteries();
  const key = ["exam-revision", exam.id];
  const r = useQuery({ queryKey: key, queryFn: () => api<ExamRevision>(`/api/exams/${exam.id}/revision`), staleTime: 30_000 });
  const parts = useQuery({ queryKey: ["exam-parts", exam.id], queryFn: () => api<PartsData>(`/api/exams/${exam.id}/parts`), staleTime: 60_000 });
  const scope = useQuery({ queryKey: ["exam-scope", exam.id], queryFn: () => api<Scope>(`/api/exams/${exam.id}/scope`), staleTime: 60_000 });
  const [partId, setPartId] = useState<string | undefined>(undefined);
  const [open, setOpen] = useState<Open | null>(null);
  const fiche = useMutation({
    mutationFn: () => api(`/api/exams/${exam.id}/fiche`, { method: "POST" }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: key }), setOpen({ kind: "examFiche" })),
  });
  const cards = useMutation({
    mutationFn: () => api(`/api/exams/${exam.id}/cards`, { method: "POST" }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: key }), void qc.invalidateQueries({ queryKey: ["cards-due"] })),
  });
  const pList = parts.data?.parts ?? [];
  const part = pList.find((p) => p.id === partId);
  const weight = (u: string) => {
    const rows = (scope.data?.scope ?? []).filter((s) => s.unitId === u && (partId === undefined || s.partId === partId));
    return rows.length ? Math.max(...rows.map((s) => s.weight)) : null;
  };
  const units = (lib.data?.groups.flatMap((g) => g.units) ?? [])
    .filter((u) => u.group === exam.group && u.number !== null)
    .sort((a, b) => (weight(b.id) ?? -1) - (weight(a.id) ?? -1) || a.number! - b.number!);
  const papers = part ? [...part.papers, ...(parts.data?.otherPapers ?? [])] : [...pList.flatMap((p) => p.papers), ...(parts.data?.otherPapers ?? [])];
  const d = r.data;
  const m = d?.mastery;
  const days = daysTo(exam.startsAt);
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 className="title text-2xl text-ivory-50">{exam.title}</h2>
          <p className="mt-1 text-sm text-ivory-400">
            {new Date(exam.startsAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} ·{" "}
            <span className={days <= 3 ? "text-crimson-300" : ""}>{t("revp.inDays", { n: Math.max(0, days) })}</span>
          </p>
        </div>
        {pList.length > 1 && (
          <div className="flex flex-wrap gap-1 rounded-full border border-ink-700 p-1" role="tablist" aria-label={t("revp.part")}>
            {[undefined, ...pList.map((p) => p.id)].map((id) => (
              <button
                key={id ?? "all"}
                role="tab"
                aria-selected={partId === id}
                onClick={() => setPartId(id)}
                className={`rounded-full px-3 py-1 text-xs ${partId === id ? "bg-ivory-100 text-ink-950" : "text-ivory-300 hover:text-ivory-50"}`}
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
      </header>

      {/* The whole exam */}
      <section className="mb-10 grid gap-6 lg:grid-cols-3">
        <div>
          <h3 className="mb-3 text-sm font-medium text-ivory-300">{t("revp.read")}</h3>
          <div className="space-y-2">
            <Action
              icon="note"
              primary
              title={d?.fiche ? t("revp.examFiche") : t("revp.makeExamFiche")}
              hint={d?.fiche ? t("revp.madeAgo", { ago: fmtAgo(d.fiche.at) }) : fiche.isPending ? t("revp.making") : t("revp.examFicheHint")}
              busy={fiche.isPending}
              onClick={() => (d?.fiche ? setOpen({ kind: "examFiche" }) : fiche.mutate())}
            />
            {papers.length > 0 && (
              <details className="group rounded-xl border border-ink-700 bg-ink-900/60">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-[15px] text-ivory-50">
                  <Icon name="file" className="size-4 text-ivory-400" />
                  {t("revp.papers", { n: papers.length })}
                  <Icon name="back" className="ml-auto size-3.5 -rotate-90 text-ivory-500 group-open:rotate-90" />
                </summary>
                <ul className="border-t border-ink-800 px-2 py-2">
                  {papers.map((f) => (
                    <li key={f.path}>
                      <button
                        className="w-full truncate rounded-lg px-2 py-1.5 text-left text-sm text-ivory-200 hover:bg-ink-800"
                        onClick={() =>
                          setOpen({
                            kind: "paper",
                            target: {
                              root: "courses",
                              path: f.path,
                              name: f.name,
                              preview: f.preview as ViewerTarget["preview"],
                              kind: f.kind as ViewerTarget["kind"],
                            },
                          })
                        }
                      >
                        {f.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-medium text-ivory-300">{t("revp.test")}</h3>
          <div className="space-y-2">
            <Action
              icon="grimoire"
              primary
              title={t("revp.examQuiz")}
              hint={m?.bestScore != null ? t("revp.best", { s: Math.round(m.bestScore * 100) }) : t("revp.examQuizHint")}
              onClick={() => setOpen({ kind: "examQuiz", annales: false })}
            />
            <Action
              icon="exam"
              title={t("revp.papersQuiz")}
              hint={papers.length ? t("revp.papersQuizHint") : t("revp.noPapers")}
              onClick={() => setOpen({ kind: "examQuiz", annales: true })}
            />
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-medium text-ivory-300">{t("revp.learn")}</h3>
          <div className="space-y-2">
            {(m?.cardsTotal ?? 0) > 0 ? (
              <Action
                icon="habits"
                primary
                title={t("revp.examCards")}
                hint={t("revp.cardsHint", { due: m?.cardsDue ?? 0, learnt: m?.cardsLearnt ?? 0, n: m?.cardsTotal ?? 0 })}
                onClick={() => setOpen({ kind: "examCards" })}
              />
            ) : (
              <Action
                icon="habits"
                primary
                title={t("exams.makeCards")}
                hint={cards.isPending || d?.makingCards ? t("revp.making") : t("revp.examCardsHint")}
                busy={cards.isPending || d?.makingCards}
                onClick={() => cards.mutate()}
              />
            )}
          </div>
        </div>
      </section>

      {/* Prosit by prosit */}
      <section aria-labelledby="h-units">
        <h3 id="h-units" className="mb-1 text-sm font-medium text-ivory-300">
          {t("revp.byUnit")}
        </h3>
        <p className="mb-3 text-xs text-ivory-500">{t("revp.byUnitHint")}</p>
        <ul className="divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700">
          {units.map((u) => {
            const w = weight(u.id);
            const um = masteries.data?.units[u.id];
            const has = !!um?.hasRevision;
            const btn = (what: "fiche" | "quiz" | "cards", label: string) => (
              <button
                className="pill-line h-8 px-3 text-xs disabled:opacity-40"
                disabled={!has}
                onClick={() => setOpen({ kind: "unit", what, unitId: u.id, label: `${u.label}${u.title ? ` — ${u.title}` : ""}` })}
              >
                {label}
              </button>
            );
            return (
              <li key={u.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${w === 0 ? "opacity-50" : ""}`}>
                <span className="flex gap-1" title={w === null ? undefined : t("revp.weight", { n: w })}>
                  {[1, 2, 3].map((k) => (
                    <span key={k} className={`size-2 rounded-full ${w !== null && w >= k ? "bg-crimson-500" : "bg-ink-600"}`} />
                  ))}
                </span>
                <Link href={`/courses/${u.id}`} className="min-w-0 flex-1 truncate text-[15px] text-ivory-100 hover:text-white">
                  <span className="text-ivory-500">{u.label}</span> {u.title}
                </Link>
                <MasteryChip m={um} />
                <span className="flex gap-1.5">
                  {has ? (
                    <>
                      {btn("fiche", t("revp.fiche"))}
                      {btn("quiz", t("rev.tab.quiz"))}
                      {btn("cards", um?.cardsDue ? t("revp.cardsDue", { n: um.cardsDue }) : t("rev.tab.cards"))}
                    </>
                  ) : (
                    <Link href={`/courses/${u.id}`} className="pill-ghost h-8 px-3 text-xs">
                      {t("revp.prepare")}
                    </Link>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {open && (
        <Sheet
          wide
          onClose={() => setOpen(null)}
          title={
            open.kind === "unit"
              ? open.label
              : open.kind === "paper"
                ? open.target.name
                : `${exam.title}${
                    part && open.kind === "examQuiz"
                      ? ` — ${shortPart(
                          part.title,
                          pList.map((p) => p.title),
                        )}`
                      : ""
                  }`
          }
        >
          <div className="max-h-[78vh] overflow-auto">
            {open.kind === "examFiche" && d?.fiche && (
              <>
                <Fiche md={d.fiche.text} />
                <p className="mt-4 text-right">
                  <button className="pill-ghost h-7 px-3 text-xs" disabled={fiche.isPending} onClick={() => fiche.mutate()}>
                    <Icon name="refresh" className={`size-3.5 ${fiche.isPending ? "animate-spin" : ""}`} />
                    {t("rev.regen")}
                  </button>
                </p>
              </>
            )}
            {open.kind === "examQuiz" && d && (
              <QuizMaker
                scoreKey={`exam:${exam.id}`}
                base={[]}
                custom={d.customQuiz}
                endpoint={`/api/exams/${exam.id}/quiz/new`}
                queryKey={key}
                partId={partId}
                preset={{ source: open.annales ? "annales" : "prosit" }}
              />
            )}
            {open.kind === "examCards" && <CardDeck unitId={`exam:${exam.id}`} />}
            {open.kind === "paper" && (
              <>
                <FileView target={open.target} />
                <div className="mt-3">
                  <ViewerActions target={open.target} />
                </div>
              </>
            )}
            {open.kind === "unit" && <UnitPractice unitId={open.unitId} what={open.what} />}
          </div>
        </Sheet>
      )}
    </>
  );
}

function UnitPractice({ unitId, what }: { unitId: string; what: "fiche" | "quiz" | "cards" }) {
  const q = useRevision(unitId);
  const r = q.data?.revision;
  if (!q.data) return <Skeleton className="h-40" />;
  if (what === "cards") return <CardDeck unitId={unitId} />;
  if (!r) return null;
  if (what === "fiche") return <Fiche md={r.fiche} />;
  return <QuizMaker scoreKey={unitId} base={r.quiz} custom={q.data.customQuiz} endpoint={`/api/revision/${unitId}/quiz/new`} queryKey={["revision", unitId]} />;
}

/** "Administration du S.I. - Sécurité du S.I. (CCTL)" among its siblings → "Sécurité du S.I.". */
function shortPart(title: string, all: string[]) {
  const prefix = /^(.+?) - /.exec(title)?.[1];
  const s = prefix && all.every((x) => x.startsWith(`${prefix} - `)) ? title.slice(prefix.length + 3) : title;
  return s.replace(/\s*\((cctl|ccf)\)\s*$/i, "");
}
