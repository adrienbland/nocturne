import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { useAction } from "../lib/queries";
import { emitXp } from "../lib/xp";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { renderMarkdown } from "./Viewer";

/* ── Data ─────────────────────────────────────────────────────────────── */

export interface QuizQuestion {
  type: "qcm" | "vf" | "open";
  question: string;
  choices?: string[];
  answer: string;
  explain: string;
}
interface Exercise {
  title: string;
  statement: string;
  solution: string;
}
export interface Mastery {
  hasRevision: boolean;
  lastScore: number | null;
  bestScore: number | null;
  cardsDue: number;
  cardsTotal: number;
  cardsLearnt: number;
  state?: State;
}
type State = "idle" | "queued" | "generating" | "failed";
interface RevisionData {
  available: boolean;
  state: State;
  error: string | null;
  mastery: Mastery | null;
  revision: { fiche: string; quiz: QuizQuestion[]; exercises: Exercise[]; cards: number; sources: string[]; model: string; generatedAt: string } | null;
}
export interface FlashCard {
  id: string;
  unitId: string;
  front: string;
  back: string;
  repetitions: number;
}

const busy = (s?: State) => s === "queued" || s === "generating";

export function useRevision(unitId: string) {
  return useQuery({
    queryKey: ["revision", unitId],
    queryFn: () => api<RevisionData>(`/api/revision/${unitId}`),
    refetchInterval: (q) => (busy(q.state.data?.state) ? 4000 : false),
  });
}
/** Every unit's mastery, for chips and the home page. */
export function useMasteries() {
  return useQuery({
    queryKey: ["revision"],
    queryFn: () => api<{ available: boolean; units: Record<string, Mastery>; busy: string | null }>("/api/revision"),
    staleTime: 30_000,
    refetchInterval: (q) => (q.state.data?.busy ? 6000 : 5 * 60_000),
  });
}
export function useDueCards(unit?: string) {
  return useQuery({
    queryKey: ["cards-due", unit ?? ""],
    queryFn: () => api<{ cards: FlashCard[]; totalDue: number }>(`/api/cards/due${unit ? `?unit=${encodeURIComponent(unit)}` : ""}`),
    staleTime: 30_000,
  });
}

const pct = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${Math.round(x * 100)} %`);

/** A unit's mastery in one word, the colour carrying it. */
export function MasteryChip({ m }: { m?: Mastery | null }) {
  const t = useT();
  if (!m || (!m.hasRevision && m.bestScore === null)) return null;
  const s = m.bestScore;
  const tone =
    s === null
      ? "text-ivory-500 border-ink-600"
      : s >= 0.8
        ? "text-sage-400 border-sage-600/60"
        : s >= 0.5
          ? "text-ember-400 border-ember-500/60"
          : "text-crimson-300 border-crimson-700/60";
  return (
    <span className={`num inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] ${tone}`} title={t("rev.masteryHint")}>
      {s === null ? t("rev.ready") : pct(s)}
      {m.cardsDue > 0 && <span className="text-ivory-400">· {t("rev.dueN", { n: m.cardsDue })}</span>}
    </span>
  );
}

/* ── The unit's revision panel ───────────────────────────────────────── */

type Tab = "fiche" | "quiz" | "exos" | "cards";

export function RevisionPanel({ unitId, label }: { unitId: string; label: string }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useRevision(unitId);
  const [tab, setTab] = useState<Tab>("fiche");
  const gen = useMutation({
    mutationFn: () => api<{ state: State }>(`/api/revision/${unitId}/generate`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["revision", unitId] }),
  });
  const d = q.data;
  if (!d) return null;
  const r = d.revision;
  const working = busy(d.state) || gen.isPending;

  if (!r)
    return (
      <section className="panel mb-8 flex flex-wrap items-center gap-4 p-5">
        <div className="min-w-0 flex-1">
          <h2 className="title text-lg text-ivory-50">{t("rev.title")}</h2>
          <p className="mt-1 text-sm text-ivory-400">
            {working ? t("rev.working") : !d.available ? t("rev.noAi") : d.state === "failed" ? t("rev.failed", { e: d.error ?? "" }) : t("rev.none")}
          </p>
        </div>
        {d.available && (
          <button className="pill-red" disabled={working} onClick={() => gen.mutate()}>
            {working ? <span className="size-3 animate-pulse rounded-full bg-current" /> : <Icon name="grimoire" className="size-4" />}
            {working ? t("rev.generating") : t("rev.generate")}
          </button>
        )}
      </section>
    );

  const tabs: [Tab, string, number | null][] = [
    ["fiche", t("rev.tab.fiche"), null],
    ["quiz", t("rev.tab.quiz"), r.quiz.length],
    ["exos", t("rev.tab.exos"), r.exercises.length],
    ["cards", t("rev.tab.cards"), d.mastery?.cardsDue ?? 0],
  ];
  return (
    <section className="panel mb-8 overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-ink-700 px-5 pt-4">
        <h2 className="title mr-auto pb-3 text-lg text-ivory-50">{t("rev.title")}</h2>
        <dl className="flex gap-5 pb-3 text-xs text-ivory-400">
          <div>
            <dt className="text-ivory-500">{t("rev.best")}</dt>
            <dd className="num text-sm text-ivory-100">{pct(d.mastery?.bestScore)}</dd>
          </div>
          <div>
            <dt className="text-ivory-500">{t("rev.learnt")}</dt>
            <dd className="num text-sm text-ivory-100">
              {d.mastery?.cardsLearnt ?? 0}/{d.mastery?.cardsTotal ?? 0}
            </dd>
          </div>
        </dl>
        <div role="tablist" className="-mb-px flex w-full gap-1 overflow-x-auto">
          {tabs.map(([k, name, n]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`whitespace-nowrap border-b-2 px-3 pb-2.5 text-sm ${tab === k ? "border-crimson-500 text-ivory-50" : "border-transparent text-ivory-400 hover:text-ivory-200"}`}
            >
              {name}
              {n !== null && n > 0 && <span className="num ml-1.5 text-xs text-ivory-500">{n}</span>}
            </button>
          ))}
        </div>
      </header>
      <div className="p-5 sm:p-6">
        {tab === "fiche" && <Fiche md={r.fiche} />}
        {tab === "quiz" && <Quiz key={r.generatedAt} unitId={unitId} questions={r.quiz} />}
        {tab === "exos" && <Exercises items={r.exercises} />}
        {tab === "cards" && <CardDeck unitId={unitId} />}
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink-700 px-5 py-3 text-xs text-ivory-500">
        <span title={r.sources.join("\n")}>{t("rev.from", { n: r.sources.length, model: r.model, ago: fmtAgo(r.generatedAt) })}</span>
        <button
          className="pill-ghost ml-auto h-7 px-3 text-xs"
          disabled={working || !d.available}
          onClick={() => gen.mutate()}
          title={t("rev.regenHint", { label })}
        >
          <Icon name="refresh" className={`size-3.5 ${working ? "animate-spin" : ""}`} />
          {working ? t("rev.generating") : t("rev.regen")}
        </button>
      </footer>
    </section>
  );
}

function Fiche({ md }: { md: string }) {
  const t = useT();
  const html = useMemo(() => renderMarkdown(md), [md]);
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <article className={`prose-nocturne max-w-[72ch] ${open ? "" : "max-h-[420px] overflow-hidden"}`} dangerouslySetInnerHTML={{ __html: html }} />
      {!open && (
        <div className="absolute inset-x-0 bottom-0 flex h-28 items-end justify-center bg-gradient-to-t from-ink-900 to-transparent">
          <button className="pill-line" onClick={() => setOpen(true)}>
            {t("rev.readAll")}
          </button>
        </div>
      )}
    </div>
  );
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** One question at a time; QCM and true/false checked, open answers judged by the student. */
function Quiz({ unitId, questions }: { unitId: string; questions: QuizQuestion[] }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [right, setRight] = useState(0);
  const save = useAction((b: { score: number; total: number }) => api<{ struck: number }>(`/api/revision/${unitId}/quiz`, { body: b }));
  const done = i >= questions.length;
  useEffect(() => {
    if (done && questions.length && !save.isPending && !save.data) save.mutate({ score: right, total: questions.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  if (!questions.length) return <p className="text-sm text-ivory-500">{t("rev.noQuiz")}</p>;
  const restart = () => (setI(0), setPicked(null), setShown(false), setRight(0), save.reset());
  if (done) {
    const s = right / questions.length;
    return (
      <div className="py-6 text-center">
        <p className={`display text-[64px] leading-none ${s >= 0.8 ? "text-sage-400" : s >= 0.5 ? "text-ember-400" : "text-crimson-400"}`}>
          {right}/{questions.length}
        </p>
        <p className="mt-3 text-sm text-ivory-300">{s >= 0.8 ? t("rev.quizGreat") : s >= 0.5 ? t("rev.quizOk") : t("rev.quizLow")}</p>
        {!!save.data?.struck && <p className="mt-1 text-sm text-crimson-300">{t("rev.struck")}</p>}
        <button className="pill-line mt-5" onClick={restart}>
          {t("rev.again")}
        </button>
      </div>
    );
  }
  const q = questions[i]!;
  const choices = q.type === "vf" ? ["Vrai", "Faux"] : (q.choices ?? []);
  const correct = (c: string) => norm(c) === norm(q.answer);
  const answer = (c: string) => {
    if (picked) return;
    setPicked(c);
    setShown(true);
    if (correct(c)) setRight((n) => n + 1);
  };
  const next = () => (setI(i + 1), setPicked(null), setShown(false));
  return (
    <div className="max-w-[68ch]">
      <div className="mb-4 flex items-center gap-3">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full bg-crimson-500 transition-[width]" style={{ width: `${(i / questions.length) * 100}%` }} />
        </div>
        <span className="num text-xs text-ivory-500">
          {i + 1}/{questions.length}
        </span>
      </div>
      <p className="title text-lg text-ivory-50">{q.question}</p>
      {q.type === "open" ? (
        <div className="mt-4">
          {!shown ? (
            <button className="pill-line" onClick={() => setShown(true)}>
              {t("rev.reveal")}
            </button>
          ) : (
            <>
              <p className="rounded-lg border border-ink-700 bg-ink-950/60 p-4 text-[15px] text-ivory-100">{q.answer}</p>
              {!picked && (
                <div className="mt-3 flex gap-2">
                  <button className="pill-line" onClick={() => (setPicked("ok"), setRight((n) => n + 1))}>
                    {t("rev.gotIt")}
                  </button>
                  <button className="pill-ghost" onClick={() => setPicked("ko")}>
                    {t("rev.missed")}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <ul className="mt-4 grid gap-2">
          {choices.map((c) => {
            const state = !picked
              ? ""
              : correct(c)
                ? "border-sage-500 bg-sage-600/15 text-ivory-50"
                : c === picked
                  ? "border-crimson-600 bg-crimson-950 text-crimson-300"
                  : "opacity-50";
            return (
              <li key={c}>
                <button
                  onClick={() => answer(c)}
                  disabled={!!picked}
                  className={`w-full rounded-lg border border-ink-700 px-4 py-2.5 text-left text-[15px] text-ivory-100 hover:border-ivory-400 disabled:hover:border-ink-700 ${state}`}
                >
                  {c}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {picked && (
        <div className="mt-4">
          {q.explain && <p className="text-sm text-ivory-300">{q.explain}</p>}
          <button className="pill-ivory mt-4" onClick={next} autoFocus>
            {i + 1 < questions.length ? t("rev.next") : t("rev.finish")}
          </button>
        </div>
      )}
    </div>
  );
}

function Exercises({ items }: { items: Exercise[] }) {
  const t = useT();
  const [open, setOpen] = useState<Set<number>>(new Set());
  if (!items.length) return <p className="text-sm text-ivory-500">{t("rev.noExos")}</p>;
  return (
    <ol className="space-y-6">
      {items.map((e, i) => (
        <li key={i} className="max-w-[72ch]">
          <h3 className="title text-base text-ivory-50">
            <span className="num mr-2 text-ivory-500">{i + 1}.</span>
            {e.title}
          </h3>
          <div className="prose-nocturne mt-2" dangerouslySetInnerHTML={{ __html: renderMarkdown(e.statement) }} />
          {open.has(i) ? (
            <div className="mt-3 rounded-lg border border-ink-700 bg-ink-950/60 p-4">
              <p className="mb-1 text-xs text-ivory-500">{t("rev.solution")}</p>
              <div className="prose-nocturne" dangerouslySetInnerHTML={{ __html: renderMarkdown(e.solution) }} />
            </div>
          ) : (
            <button className="pill-line mt-3 h-8 px-3 text-xs" onClick={() => setOpen(new Set(open).add(i))}>
              {t("rev.showSolution")}
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}

/* ── Flashcards ──────────────────────────────────────────────────────── */

const GRADES: [number, "rev.g.again" | "rev.g.hard" | "rev.g.good" | "rev.g.easy"][] = [
  [1, "rev.g.again"],
  [3, "rev.g.hard"],
  [4, "rev.g.good"],
  [5, "rev.g.easy"],
];

/** The cards due (of one unit, or all), one at a time: flip, then say how well it came back. */
export function CardDeck({ unitId }: { unitId?: string }) {
  const t = useT();
  const qc = useQueryClient();
  const due = useDueCards(unitId);
  const [queue, setQueue] = useState<FlashCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  useEffect(() => {
    if (due.data && queue === null) setQueue(due.data.cards);
  }, [due.data, queue]);
  const review = useMutation({
    mutationFn: ({ id, grade }: { id: string; grade: number }) => api<{ rpg: Parameters<typeof emitXp>[0] }>(`/api/cards/${id}/review`, { body: { grade } }),
    onSuccess: (r) => emitXp(r.rpg),
  });
  const card = queue?.[0];
  const grade = (g: number) => {
    if (!card) return;
    review.mutate({ id: card.id, grade: g });
    setFlipped(false);
    setReviewed((n) => n + 1);
    // A missed card comes back at the end of this session.
    setQueue((q) => (q ? [...q.slice(1), ...(g < 3 ? [card] : [])] : q));
  };
  useEffect(() => {
    if (queue && !queue.length && reviewed) (void qc.invalidateQueries({ queryKey: ["revision"] }), void qc.invalidateQueries({ queryKey: ["cards-due"] }));
  }, [queue, reviewed, qc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card || (e.target as HTMLElement).closest("input, textarea")) return;
      if (e.key === " ") (e.preventDefault(), setFlipped((f) => !f));
      else if (flipped && ["1", "2", "3", "4"].includes(e.key)) grade(GRADES[Number(e.key) - 1]![0]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!queue) return null;
  if (!card) return <p className="py-6 text-center text-sm text-ivory-400">{reviewed ? t("rev.cardsDone", { n: reviewed }) : t("rev.noCards")}</p>;
  return (
    <div className="mx-auto max-w-[56ch]">
      <p className="num mb-3 text-center text-xs text-ivory-500">{t("rev.cardsLeft", { n: queue.length })}</p>
      <button
        onClick={() => setFlipped((f) => !f)}
        className="block min-h-44 w-full rounded-xl border border-ink-600 bg-ink-950/60 px-6 py-8 text-center hover:border-ivory-400"
        aria-label={t("rev.flip")}
      >
        <p className="title text-xl text-ivory-50">{card.front}</p>
        {flipped && <p className="mt-5 border-t border-ink-700 pt-5 text-[15px] text-ivory-200">{card.back}</p>}
      </button>
      {flipped ? (
        <div className="mt-4 grid grid-cols-4 gap-2">
          {GRADES.map(([g, key], i) => (
            <button key={g} className={g === 1 ? "pill-line border-crimson-700 text-crimson-200" : "pill-line"} onClick={() => grade(g)}>
              <span className="kbd hidden sm:inline-flex">{i + 1}</span>
              {t(key)}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-center text-xs text-ivory-500">{t("rev.flipHint")}</p>
      )}
    </div>
  );
}

/** Home: today's cards, all units, in a sheet. */
export function TodayReview() {
  const t = useT();
  const due = useDueCards();
  const [open, setOpen] = useState(false);
  const n = due.data?.totalDue ?? 0;
  if (!n && !open) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="panel tactile flex w-full items-center gap-4 p-4 text-left hover:border-ink-600">
        <Icon name="grimoire" className="size-5 text-crimson-400" />
        <span className="min-w-0 flex-1">
          <span className="title block text-ivory-50">{t("rev.today")}</span>
          <span className="text-sm text-ivory-400">{t("rev.todayN", { n })}</span>
        </span>
        <span className="pill-ivory h-8 px-3 text-xs">{t("rev.start")}</span>
      </button>
      {open && (
        <Sheet title={t("rev.today")} onClose={() => setOpen(false)} wide>
          <CardDeck />
        </Sheet>
      )}
    </>
  );
}
