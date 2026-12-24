import type { LibraryFile } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useUnit } from "../lib/queries";
import { fmtAgo } from "../lib/date";
import { Icon, type IconName } from "./Icon";
import { useOverlay } from "./Overlay";
import { Empty, Meter, Skeleton } from "./ui";
import { Exercises, Fiche, Quiz, QuizMaker, useRevision, type CustomQuiz, type Mastery, type PaperChoice, type QuizQuestion } from "./Revision";
import { CardDeck, CardFile, useSource } from "./school/Deck";
import { FileView, ViewerActions, type ViewerTarget } from "./Viewer";

/**
 * The study room: one prosit or one exam, full screen, one thing at a time (its sheet, a quiz,
 * the exercises, the cards, the past papers), with the switch between them always in view.
 */

export type UnitMode = "fiche" | "quiz" | "exos" | "cards" | "workshop" | "misses";
export type ExamMode = "fiche" | "quiz" | "annales" | "papers" | "cards" | "misses";
export type StudyTarget =
  { kind: "unit"; unitId: string; title: string; mode: UnitMode } | { kind: "exam"; examId: string; title: string; partId?: string; group?: number | null; mode: ExamMode };

export interface PaperInfo {
  label: string;
  session: "initiale" | "rattrapage" | null;
  format: "qcm" | "etude";
  date: string | null;
  questions: number;
  usable: number;
}
export type Paper = { name: string; path: string; preview: string; kind: string; info?: PaperInfo; /** The exam part it is filed under. */ part?: string };

/** The papers by subject, each with its sessions; empty exports apart. */
export function groupPapers(papers: Paper[]) {
  const seen = new Set<string>();
  const unique = papers.filter((p) => !seen.has(p.path) && seen.add(p.path));
  const groups = new Map<string, Paper[]>();
  for (const p of unique) {
    const k = p.info?.label ?? p.name;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups].map(([label, list]) => ({
    label,
    papers: list.sort((a, b) => (a.info?.date ?? "").localeCompare(b.info?.date ?? "")),
    usable: list.reduce((n, p) => n + (p.info?.usable ?? 0), 0),
    parts: [...new Set(list.map((p) => p.part).filter((x): x is string => !!x))],
  }));
}

const fmtMonth = (d: string | null) =>
  !d ? "" : d.length === 4 ? d : new Date(`${d}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });
export interface ExamRevision {
  available: boolean;
  customQuiz: CustomQuiz | null;
  mastery: Mastery | null;
  makingCards: boolean;
  fiche: { text: string; model: string; at: string } | null;
  makingFiche: boolean;
  annales: number;
  papers?: PaperChoice[];
}

export const useExamRevision = (examId: string, partId?: string) =>
  useQuery({
    queryKey: ["exam-revision", examId, partId ?? ""],
    queryFn: () => api<ExamRevision>(`/api/exams/${examId}/revision${partId ? `?part=${encodeURIComponent(partId)}` : ""}`),
    staleTime: 30_000,
    // While its sheet is being written (in the background), look again now and then.
    refetchInterval: (q) => (q.state.data?.makingFiche ? 8_000 : false),
  });

export function StudyRoom({
  target,
  onClose,
  onChange,
  papers = [],
}: {
  target: StudyTarget;
  onClose: () => void;
  onChange: (t: StudyTarget) => void;
  papers?: Paper[];
}) {
  const t = useT();
  const unit = useUnit(target.kind === "unit" ? target.unitId : "");
  const workshops = target.kind === "unit" ? (unit.data?.files ?? []).filter((f) => f.kind === "workshop") : [];
  const box = useRef<HTMLDivElement>(null);
  // Escape in a field leaves the field alone.
  useOverlay(box, () => !document.activeElement?.closest("input, textarea") && onClose());
  // On a phone the modes are a strip: the one in use is always in sight.
  const strip = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = strip.current?.querySelector<HTMLElement>("[aria-current]");
    if (on) strip.current!.scrollLeft = on.offsetLeft - (strip.current!.clientWidth - on.offsetWidth) / 2;
  }, [target.mode]);
  const modes: [string, IconName, string][] =
    target.kind === "unit"
      ? [
          ["fiche", "note", t("study.fiche")],
          ["quiz", "grimoire", t("study.quiz")],
          ["exos", "contracts", t("study.exos")],
          ["cards", "habits", t("study.cards")],
          ...(workshops.length ? ([["workshop", "courses", t("study.workshop")]] as [string, IconName, string][]) : []),
          ["misses", "exam", t("misses.short")],
        ]
      : [
          ["fiche", "note", t("study.examFiche")],
          ["quiz", "grimoire", t("study.examQuiz")],
          ["annales", "exam", t("study.papersQuiz")],
          ["papers", "file", t("study.papers")],
          ["cards", "habits", t("study.cards")],
          ["misses", "exam", t("misses.short")],
        ];
  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={target.title} className="fixed inset-0 z-40 flex animate-sheet-up flex-col bg-ink-950 pt-safe outline-none sm:animate-sheet-in">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-700/80 px-4 py-3 sm:px-8">
        <button className="pill-ghost" onClick={onClose}>
          <Icon name="back" className="size-4" />
          {t("study.back")}
        </button>
        <p className="title min-w-0 flex-1 truncate text-base text-ivory-50 sm:text-lg">{target.title}</p>
        <nav ref={strip} className="scrollbar-none relative order-last -mx-1 flex w-full gap-1 overflow-x-auto max-sm:fade-x max-sm:pr-9 lg:order-none lg:w-auto" aria-label={t("study.modes")}>
          {modes.map(([m, icon, label]) => (
            <button
              key={m}
              aria-current={target.mode === m ? "page" : undefined}
              onClick={() => onChange({ ...target, mode: m } as StudyTarget)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-key px-3.5 text-sm font-medium transition-colors ${
                target.mode === m ? "bg-ivory-100 text-ink-950" : "text-ivory-300 hover:bg-ivory-100/[.07] hover:text-ivory-50"
              }`}
            >
              <Icon name={icon} className="size-4" />
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain pb-safe">
        <div className="mx-auto w-full max-w-3xl px-5 py-8 text-[16px] sm:px-8 sm:py-12">
          {target.kind === "unit" ? (
            target.mode === "workshop" ? (
              <WorkshopStudy files={workshops} />
            ) : (
              <UnitStudy unitId={target.unitId} mode={target.mode} />
            )
          ) : (
            <ExamStudy target={target} papers={papers} onChange={onChange} />
          )}
        </div>
      </div>
    </div>
  );
}

/** A prosit's workshop: its statement, notebooks and solutions, one open at a time; solutions last. */
function WorkshopStudy({ files }: { files: LibraryFile[] }) {
  const t = useT();
  const solution = (n: string) => /corrig|correction|solution/i.test(n);
  const sorted = [...files].sort((a, b) => Number(solution(a.name)) - Number(solution(b.name)) || a.name.localeCompare(b.name));
  const [open, setOpen] = useState(sorted[0] ?? null);
  if (!sorted.length) return <p className="text-ivory-400">{t("study.noWorkshop")}</p>;
  const target = (f: (typeof sorted)[number]): ViewerTarget => ({
    root: f.root,
    path: f.path,
    name: f.name,
    preview: f.preview as ViewerTarget["preview"],
    kind: f.kind as ViewerTarget["kind"],
  });
  return (
    <>
      <h2 className="title mb-1 text-2xl text-ivory-50">{t("study.workshop")}</h2>
      <p className="mb-5 text-sm text-ivory-400">{t("study.workshopLead")}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {sorted.map((f) => (
          <button
            key={f.path}
            onClick={() => setOpen(f)}
            aria-pressed={open?.path === f.path}
            className={open?.path === f.path ? "pill-ivory" : "pill-line"}
          >
            {solution(f.name) ? t("study.solution") : t("study.statement")}
            <span className="max-w-[22ch] truncate text-xs opacity-70">{f.name}</span>
          </button>
        ))}
      </div>
      {open && (
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-700 px-4 py-2 text-sm text-ivory-300">
            <span className="truncate">{open.name}</span>
            <ViewerActions target={target(open)} />
          </div>
          <FileView target={target(open)} />
        </div>
      )}
    </>
  );
}

function UnitStudy({ unitId, mode }: { unitId: string; mode: UnitMode }) {
  const t = useT();
  const q = useRevision(unitId);
  const r = q.data?.revision;
  if (!q.data) return <Loading />;
  if (mode === "cards") return <Cards key={unitId} unitId={unitId} />;
  if (mode === "misses") return <Misses unit={unitId} />;
  if (mode === "workshop") return null;
  if (!r) return <p className="text-ivory-400">{t("study.notReady")}</p>;
  if (mode === "fiche") return <Fiche md={r.fiche} open />;
  if (mode === "exos") return <Exercises items={r.exercises} />;
  return <QuizMaker scoreKey={unitId} base={r.quiz} custom={q.data.customQuiz} endpoint={`/api/revision/${unitId}/quiz/new`} queryKey={["revision", unitId]} />;
}

function ExamStudy({ target, papers, onChange }: { target: Extract<StudyTarget, { kind: "exam" }>; papers: Paper[]; onChange: (t: StudyTarget) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const key = ["exam-revision", target.examId];
  const r = useExamRevision(target.examId, target.partId);
  const [paper, setPaper] = useState<Paper | null>(null);
  const fiche = useMutation({
    mutationFn: () => api(`/api/exams/${target.examId}/fiche`, { body: target.partId ? { partId: target.partId } : {} }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });
  const cards = useMutation({
    mutationFn: () => api(`/api/exams/${target.examId}/cards`, { method: "POST" }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: key }), void qc.invalidateQueries({ queryKey: ["cards-due"] })),
  });
  const d = r.data;
  if (!d) return <Loading />;
  if (target.mode === "fiche")
    return d.fiche ? (
      <>
        <Fiche md={d.fiche.text} open />
        <p className="mt-8 flex items-center justify-end gap-3 text-xs text-ivory-500">
          {t("revp.madeAgo", { ago: fmtAgo(d.fiche.at) })}
          <button className="pill-ghost" disabled={fiche.isPending || d.makingFiche} onClick={() => fiche.mutate()}>
            <Icon name="refresh" className={`size-4 ${fiche.isPending || d.makingFiche ? "animate-spin" : ""}`} />
            {d.makingFiche ? t("revp.making") : t("rev.regen")}
          </button>
        </p>
      </>
    ) : (
      <Start
        title={t("revp.makeExamFiche")}
        text={d.makingFiche ? t("study.ficheWriting") : t("revp.examFicheHint")}
        busy={fiche.isPending || d.makingFiche}
        error={fiche.error}
        action={fiche.isPending || d.makingFiche ? t("revp.making") : t("study.write")}
        onClick={() => fiche.mutate()}
      />
    );
  if (target.mode === "quiz" || target.mode === "annales")
    return (
      <QuizMaker
        key={target.mode}
        scoreKey={`exam:${target.examId}`}
        base={[]}
        custom={d.customQuiz}
        endpoint={`/api/exams/${target.examId}/quiz/new`}
        queryKey={key}
        partId={target.partId}
        annales={d.annales}
        papers={d.papers}
        preset={{ source: target.mode === "annales" ? "annales" : "prosit" }}
      />
    );
  if (target.mode === "misses") return <Misses only={(u) => u === `exam:${target.examId}` || (!!target.group && u.startsWith(`b${target.group}-`))} />;
  if (target.mode === "cards")
    return (d.mastery?.cardsTotal ?? 0) > 0 ? (
      <Cards
        key={target.examId}
        unitId={`exam:${target.examId}`}
        more={
          (d.mastery?.cardsTotal ?? 0) < 25 && (
            <button className="pill-ghost" disabled={cards.isPending || d.makingCards} onClick={() => cards.mutate()}>
              {cards.isPending || d.makingCards ? t("exams.makingCards") : t("exams.moreCards")}
            </button>
          )
        }
      />
    ) : (
      <Start
        title={t("exams.makeCards")}
        text={t("revp.examCardsHint")}
        busy={cards.isPending || d.makingCards}
        error={cards.error}
        action={cards.isPending || d.makingCards ? t("revp.making") : t("study.write")}
        onClick={() => cards.mutate()}
      />
    );
  // The past papers: the list, one open at a time.
  if (paper)
    return (
      <>
        <button className="pill-ghost mb-4" onClick={() => setPaper(null)}>
          <Icon name="back" className="size-4" />
          {t("study.allPapers")}
        </button>
        <FileView target={asTarget(paper)} />
        <div className="mt-3">
          <ViewerActions target={asTarget(paper)} />
        </div>
      </>
    );
  const groups = groupPapers(papers);
  const usable = groups.reduce((n, g) => n + g.usable, 0);
  return (
    <>
      <h2 className="title mb-1 text-2xl text-ivory-50">{t("study.papers")}</h2>
      <p className="mb-6 text-sm text-ivory-400">{usable ? t("study.papersCount", { n: groups.length, q: usable }) : t("study.papersLead")}</p>
      {!papers.length ? (
        <p className="text-ivory-500">{t("revp.noPapers")}</p>
      ) : (
        <ul className="space-y-3">
          {groups.map((g) => (
            <li key={g.label} className="panel p-4 sm:p-5">
              <div className="flex items-baseline gap-3">
                <p className="min-w-0 flex-1 title text-base text-ivory-50">
                  {g.label}
                  {g.parts.length > 0 && <span className="block text-xs font-normal text-ivory-500">{t("study.forPart", { part: g.parts.join(", ") })}</span>}
                </p>
                <span className="num shrink-0 text-xs text-ivory-500">{t("study.qCount", { n: g.usable })}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {g.papers.map((p) => {
                  const empty = p.info && p.info.usable === 0;
                  return (
                    <button
                      key={p.path}
                      onClick={() => setPaper(p)}
                      title={p.name}
                      className={`pill-line h-auto min-h-10 flex-wrap whitespace-normal py-1.5 text-left font-medium ${empty ? "text-ivory-500" : ""}`}
                    >
                      <Icon name="file" className="size-4" />
                      {p.info?.format === "etude" ? t("study.caseStudy") : t("study.mcq")}
                      <span className="font-normal text-ivory-400">{p.info?.session ? t(`study.session.${p.info.session}`) : t("study.session.other")}</span>
                      {p.info?.date && <span className="text-xs text-ivory-500">{fmtMonth(p.info.date)}</span>}
                      {empty && <span className="text-xs text-ivory-400">{t("study.emptyPaper")}</span>}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-[13px] text-ivory-400">{t("study.papersNote")}</p>
      <button className="pill-red mt-4" onClick={() => onChange({ ...target, mode: "annales" })}>
        <Icon name="grimoire" className="size-4" />
        {t("revp.papersQuiz")}
      </button>
    </>
  );
}

const asTarget = (f: Paper): ViewerTarget => ({
  root: "courses",
  path: f.path,
  name: f.name,
  preview: f.preview as ViewerTarget["preview"],
  kind: f.kind as ViewerTarget["kind"],
});

function Start({
  title,
  text,
  action,
  onClick,
  busy,
  error,
}: {
  title: string;
  text: string;
  action: string;
  onClick: () => void;
  busy?: boolean;
  error?: unknown;
}) {
  return (
    <div className="py-10 text-center">
      <h2 className="title text-2xl text-ivory-50">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-ivory-400">{text}</p>
      {error ? <p className="mt-3 text-sm text-crimson-300">{(error as Error).message}</p> : null}
      <button className="pill-red mt-6" disabled={busy} onClick={onClick}>
        {busy ? <span className="size-2.5 animate-pulse rounded-full bg-current" /> : <Icon name="grimoire" className="size-4" />}
        {action}
      </button>
    </div>
  );
}

function Loading() {
  return <Skeleton className="h-40" />;
}

/* ── The notebook of mistakes ──────────────────────────────────────── */

interface Miss {
  id: string;
  unitId: string;
  question: QuizQuestion;
  misses: number;
  rightInRow: number;
  lastAt: string;
}
export const useMisses = (unit?: string) => useQuery({ queryKey: ["misses", unit ?? ""], queryFn: () => api<{ items: Miss[] }>(`/api/quiz/misses${unit ? `?unit=${encodeURIComponent(unit)}` : ""}`), staleTime: 30_000 });

/** What was missed, the most often first; asked again until it is right twice in a row. */
export function Misses({ unit, only }: { unit?: string; only?: (unitId: string) => boolean }) {
  const t = useT();
  const from = useSource();
  const qc = useQueryClient();
  const q = useMisses(unit);
  const [asked, setAsked] = useState<Miss[] | null>(null);
  if (!q.data) return <Loading />;
  const items = q.data.items.filter((m) => !only || only(m.unitId));
  if (asked) return <Quiz unitId="misses" questions={asked.map((m) => m.question)} owners={asked.map((m) => m.unitId)} onEnd={() => (setAsked(null), void q.refetch())} />;
  if (!items.length) return <Empty title={t("misses.none")}>{t("misses.noneLead")}</Empty>;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="title text-2xl text-ivory-50">{t("misses.title")}</h2>
          <p className="mt-1 text-sm text-ivory-400">{t("misses.lead")}</p>
        </div>
        <button className="pill-red" onClick={() => setAsked(items.slice(0, 20))}>
          {t("misses.go", { n: Math.min(20, items.length) })}
        </button>
      </div>
      <ul>
        {items.map((m) => (
          <li key={m.id} className="row flex items-start gap-4 py-3">
            <span className="w-9 shrink-0 pt-1 text-crimson-500" role="img" aria-label={t("misses.times", { n: m.misses })} title={t("misses.times", { n: m.misses })}>
              <svg viewBox="0 0 34 20" className="w-full" aria-hidden="true">
                {Array.from({ length: Math.min(5, m.misses) }, (_, i) => (
                  <path key={i} d={i === 4 ? "M1 16 30 4" : `M${4 + i * 7} 2v16`} stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" />
                ))}
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-snug text-ivory-100">{m.question.question}</span>
              <span className="mt-0.5 block text-[13px] text-ivory-400">
                {[from(m.unitId), m.rightInRow > 0 && t("misses.once")].filter(Boolean).join(", ")}
              </span>
            </span>
            <button className="pill-ghost shrink-0" onClick={() => void api(`/api/quiz/misses/${m.id}`, { method: "DELETE" }).then(() => qc.invalidateQueries({ queryKey: ["misses"] }))} aria-label={t("misses.drop")} title={t("misses.drop")}>
              <Icon name="trash" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The deck, and behind it the file of its cards. */
function Cards({ unitId, more }: { unitId: string; more?: ReactNode }) {
  const t = useT();
  const [file, setFile] = useState(false);
  return (
    <>
      {file ? <CardFile unitId={unitId} /> : <CardDeck key={unitId} unitId={unitId} />}
      <div className="mt-8 flex flex-wrap justify-center gap-2">
        <button className="pill-line" onClick={() => setFile((v) => !v)}>
          {t(file ? "deck.toDeck" : "deck.toFile")}
        </button>
        {more}
      </div>
    </>
  );
}

/** How ready a prosit is, 0–1: its best quiz and the share of its cards learnt. */
export function readiness(m?: Mastery | null): number | null {
  if (!m) return null;
  const parts = [m.bestScore, m.cardsTotal ? m.cardsLearnt / m.cardsTotal : null].filter((x): x is number => x !== null && x !== undefined);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export function ReadyBar({ value, className = "" }: { value: number | null; className?: string }) {
  const t = useT();
  const v = value ?? 0;
  return <Meter value={value === null ? 0 : Math.max(0.03, v)} label={t("path.ready", { p: Math.round(v * 100) })} tone={v >= 0.75 ? "sage" : v >= 0.4 ? "ember" : "crimson"} className={`h-1.5 ${className}`} />;
}
