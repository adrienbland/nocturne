import type { LibraryFile } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { useUnit } from "../lib/queries";
import { fmtAgo } from "../lib/date";
import { Icon, type IconName } from "./Icon";
import { CardDeck, Exercises, Fiche, QuizMaker, useRevision, type CustomQuiz, type Mastery, type PaperChoice } from "./Revision";
import { FileView, ViewerActions, type ViewerTarget } from "./Viewer";

/**
 * The study room: one prosit or one exam, full screen, one thing at a time (its sheet, a quiz,
 * the exercises, the cards, the past papers), with the switch between them always in view.
 */

export type UnitMode = "fiche" | "quiz" | "exos" | "cards" | "workshop";
export type ExamMode = "fiche" | "quiz" | "annales" | "papers" | "cards";
export type StudyTarget =
  { kind: "unit"; unitId: string; title: string; mode: UnitMode } | { kind: "exam"; examId: string; title: string; partId?: string; mode: ExamMode };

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
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !(e.target as HTMLElement).closest("input, textarea") && onClose();
    window.addEventListener("keydown", k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  const modes: [string, IconName, string][] =
    target.kind === "unit"
      ? [
          ["fiche", "note", t("study.fiche")],
          ["quiz", "grimoire", t("study.quiz")],
          ["exos", "contracts", t("study.exos")],
          ["cards", "habits", t("study.cards")],
          ...(workshops.length ? ([["workshop", "courses", t("study.workshop")]] as [string, IconName, string][]) : []),
        ]
      : [
          ["fiche", "note", t("study.examFiche")],
          ["quiz", "grimoire", t("study.examQuiz")],
          ["annales", "exam", t("study.papersQuiz")],
          ["papers", "file", t("study.papers")],
          ["cards", "habits", t("study.cards")],
        ];
  return (
    <div role="dialog" aria-modal="true" aria-label={target.title} className="fixed inset-0 z-40 flex flex-col bg-ink-950">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ink-800 px-4 py-3 sm:px-8">
        <button className="pill-ghost h-9 px-3 text-sm" onClick={onClose}>
          <Icon name="back" className="size-4" />
          {t("study.back")}
        </button>
        <p className="title min-w-0 flex-1 truncate text-base text-ivory-50 sm:text-lg">{target.title}</p>
        <nav className="order-last -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto" aria-label={t("study.modes")}>
          {modes.map(([m, icon, label]) => (
            <button
              key={m}
              aria-current={target.mode === m ? "page" : undefined}
              onClick={() => onChange({ ...target, mode: m } as StudyTarget)}
              className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm transition-colors ${
                target.mode === m ? "bg-ivory-100 text-ink-950" : "text-ivory-300 hover:bg-ink-800 hover:text-ivory-50"
              }`}
            >
              <Icon name={icon} className="size-4" />
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="scrollbar-thin flex-1 overflow-y-auto">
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
      </main>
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
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${open?.path === f.path ? "border-ivory-200 bg-ivory-100 text-ink-950" : "border-ink-600 text-ivory-200 hover:border-ivory-400"}`}
          >
            {solution(f.name) ? t("study.solution") : t("study.statement")}
            <span className="max-w-[22ch] truncate text-xs opacity-70">{f.name}</span>
          </button>
        ))}
      </div>
      {open && (
        <div className="overflow-hidden rounded-xl border border-ink-700">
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
  if (mode === "cards") return <CardDeck key={unitId} unitId={unitId} />;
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
          <button className="pill-ghost h-8 px-3 text-xs" disabled={fiche.isPending || d.makingFiche} onClick={() => fiche.mutate()}>
            <Icon name="refresh" className={`size-3.5 ${fiche.isPending || d.makingFiche ? "animate-spin" : ""}`} />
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
  if (target.mode === "cards")
    return (d.mastery?.cardsTotal ?? 0) > 0 ? (
      <CardDeck key={target.examId} unitId={`exam:${target.examId}`} />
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
        <button className="pill-ghost mb-4 h-8 px-3 text-xs" onClick={() => setPaper(null)}>
          <Icon name="back" className="size-3.5" />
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
            <li key={g.label} className="rounded-xl border border-ink-700 bg-ink-900/60 p-4">
              <div className="flex items-baseline gap-3">
                <p className="min-w-0 flex-1 text-[15px] font-medium text-ivory-50">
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
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                        empty ? "border-ink-800 text-ivory-500" : "border-ink-600 text-ivory-100 hover:border-ivory-400"
                      }`}
                    >
                      <Icon name="file" className="size-3.5" />
                      {p.info?.format === "etude" ? t("study.caseStudy") : t("study.mcq")}
                      <span className="text-ivory-400">· {p.info?.session ? t(`study.session.${p.info.session}`) : t("study.session.other")}</span>
                      {p.info?.date && <span className="text-xs text-ivory-500">{fmtMonth(p.info.date)}</span>}
                      {empty && <span className="text-xs text-ivory-500">· {t("study.emptyPaper")}</span>}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 text-xs text-ivory-500">{t("study.papersNote")}</p>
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
  return <div className="h-40 animate-pulse rounded-xl bg-ink-900" />;
}

/* ── Tiles ─────────────────────────────────────────────────────────── */

/** A big study entry: a figure, what it is, one action. */
export function Tile({
  figure,
  unit,
  title,
  hint,
  onClick,
  tone = "plain",
  disabled,
  children,
}: {
  figure: ReactNode;
  unit?: string;
  title: string;
  hint?: ReactNode;
  onClick: () => void;
  tone?: "plain" | "hot" | "good";
  disabled?: boolean;
  children?: ReactNode;
}) {
  const ring =
    tone === "hot"
      ? "border-crimson-600/70 hover:border-crimson-400"
      : tone === "good"
        ? "border-sage-600/50 hover:border-sage-400"
        : "border-ink-700 hover:border-ivory-400";
  const num = tone === "hot" ? "text-crimson-400" : tone === "good" ? "text-sage-400" : "text-ivory-50";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`group flex min-h-[132px] flex-col rounded-xl border bg-ink-900/70 p-4 text-left transition-colors disabled:opacity-50 ${ring}`}
    >
      <span className="flex items-baseline gap-1.5">
        <span className={`display text-[34px] leading-none ${num}`}>{figure}</span>
        {unit && <span className="text-xs text-ivory-500">{unit}</span>}
      </span>
      <span className="mt-auto pt-4 text-[15px] font-medium text-ivory-50">{title}</span>
      {hint && <span className="mt-0.5 text-xs text-ivory-400">{hint}</span>}
      {children}
    </button>
  );
}

/** How ready a prosit is, 0–1: its best quiz and the share of its cards learnt. */
export function readiness(m?: Mastery | null): number | null {
  if (!m) return null;
  const parts = [m.bestScore, m.cardsTotal ? m.cardsLearnt / m.cardsTotal : null].filter((x): x is number => x !== null && x !== undefined);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export function ReadyBar({ value, className = "" }: { value: number | null; className?: string }) {
  const v = value ?? 0;
  const tone = value === null ? "bg-ink-600" : v >= 0.75 ? "bg-sage-500" : v >= 0.4 ? "bg-ember-400" : "bg-crimson-500";
  return (
    <span className={`block h-1.5 overflow-hidden rounded-full bg-ink-800 ${className}`} aria-hidden="true">
      <span className={`block h-full rounded-full ${tone}`} style={{ width: `${Math.max(value === null ? 0 : 4, v * 100)}%` }} />
    </span>
  );
}
