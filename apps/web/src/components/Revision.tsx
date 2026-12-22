import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { useAction, useUnit } from "../lib/queries";
import { emitXp } from "../lib/xp";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { ReadyBar, StudyRoom, Tile, readiness, type StudyTarget, type UnitMode } from "./Study";
import { renderMarkdown } from "./Viewer";

/* ── Data ─────────────────────────────────────────────────────────────── */

export interface QuizQuestion {
  type: "qcm" | "vf" | "open" | "multi" | "match";
  pairs?: { left: string; right: string; image?: string }[];
  answers?: string[];
  question: string;
  choices?: string[];
  answer: string;
  explain: string;
  from?: string;
  inferred?: boolean;
}
export interface QuizOptions {
  difficulty: 1 | 2 | 3;
  breadth: 0 | 1 | 2;
  count: number;
  source: "prosit" | "annales" | "mix";
  partId?: string;
  papers?: string[];
}
/** A past paper a quiz can be made of. */
export interface PaperChoice {
  path: string;
  label: string;
  session: string | null;
  year: string | null;
  questions: number;
}
export interface CustomQuiz {
  options: QuizOptions;
  quiz: QuizQuestion[];
  at: string;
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
  instructions: string;
  customQuiz: CustomQuiz | null;
  companions: { presented: boolean; missing: ("aller" | "retour" | "workshop")[] } | null;
  completing: boolean;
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
    refetchInterval: (q) => (busy(q.state.data?.state) || q.state.data?.completing ? 4000 : false),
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

export function RevisionPanel({ unitId, label }: { unitId: string; label: string }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useRevision(unitId);
  const [room, setRoom] = useState<StudyTarget | null>(null);
  const unitQ = useUnit(unitId);
  const gen = useMutation({
    mutationFn: (instructions?: string) =>
      api<{ state: State }>(`/api/revision/${unitId}/generate`, instructions === undefined ? { method: "POST" } : { body: { instructions } }),
    onSuccess: () => (setAsking(false), void qc.invalidateQueries({ queryKey: ["revision", unitId] })),
  });
  const complete = useMutation({
    mutationFn: () => api<{ started: boolean }>(`/api/revision/${unitId}/complete`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["revision", unitId] }),
  });
  const [asking, setAsking] = useState(false);
  const d = q.data;
  if (!d) return null;
  const r = d.revision;
  const working = busy(d.state) || gen.isPending;
  const missing = d.companions?.missing ?? [];
  const companions = missing.length > 0 && (
    <div className="flex flex-wrap items-center gap-3 border-b border-ink-700 bg-ink-950/40 px-5 py-3 text-sm">
      <Icon name="file" className="size-4 text-ivory-400" />
      <span className="min-w-0 flex-1 text-ivory-300">
        {d.companions!.presented
          ? t("rev.missingDocs", { list: missing.map((m) => t(`rev.doc.${m}`)).join(", ") })
          : t("rev.missingLater", { list: missing.map((m) => t(`rev.doc.${m}`)).join(", ") })}
      </span>
      {d.companions!.presented && d.available && (
        <button className="pill-line h-8 px-3 text-xs" disabled={d.completing || complete.isPending} onClick={() => complete.mutate()}>
          {d.completing || complete.isPending ? <span className="size-2.5 animate-pulse rounded-full bg-current" /> : <Icon name="file" className="size-3.5" />}
          {d.completing || complete.isPending ? t("rev.writingDocs") : t("rev.addDocs")}
        </button>
      )}
    </div>
  );
  const askBox = asking && (
    <Instructions initial={d.instructions} pending={gen.isPending} onCancel={() => setAsking(false)} onSend={(text) => gen.mutate(text)} />
  );

  if (!r)
    return (
      <section className="panel mb-8 overflow-hidden">
        {companions}
        <div className="flex flex-wrap items-center gap-4 p-5">
          <div className="min-w-0 flex-1">
            <h2 className="title text-lg text-ivory-50">{t("rev.title")}</h2>
            <p className="mt-1 text-sm text-ivory-400">
              {working ? t("rev.working") : !d.available ? t("rev.noAi") : d.state === "failed" ? t("rev.failed", { e: d.error ?? "" }) : t("rev.none")}
            </p>
          </div>
          {d.available && (
            <div className="flex gap-2">
              <button className="pill-ghost" disabled={working} onClick={() => setAsking((a) => !a)}>
                {t("rev.withInstructions")}
              </button>
              <button className="pill-red" disabled={working} onClick={() => gen.mutate(undefined)}>
                {working ? <span className="size-3 animate-pulse rounded-full bg-current" /> : <Icon name="grimoire" className="size-4" />}
                {working ? t("rev.generating") : t("rev.generate")}
              </button>
            </div>
          )}
        </div>
        {askBox}
      </section>
    );

  const title = label;
  const go = (mode: UnitMode) => setRoom({ kind: "unit", unitId, title, mode });
  const ready = readiness(d.mastery);
  const quizN = (d.customQuiz?.quiz ?? r.quiz).length;
  const workshops = (unitQ.data?.files ?? []).filter((f) => f.kind === "workshop").length;
  return (
    <section className="panel mb-8 overflow-hidden">
      {companions}
      <header className="flex flex-wrap items-end gap-x-6 gap-y-3 px-5 pt-5 sm:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="title text-xl text-ivory-50">{t("rev.title")}</h2>
          <p className="mt-0.5 text-sm text-ivory-400">{t("rev.lead")}</p>
        </div>
        <div className="w-40">
          <p className="mb-1.5 flex justify-between text-xs text-ivory-400">
            {t("rev.readiness")}
            <span className="num text-ivory-100">{ready === null ? "—" : `${Math.round(ready * 100)} %`}</span>
          </p>
          <ReadyBar value={ready} />
        </div>
      </header>
      <div className={`grid grid-cols-2 gap-3 p-5 sm:p-6 ${workshops ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        <Tile figure={<Icon name="note" className="size-8" />} title={t("study.fiche")} hint={t("rev.ficheHint")} onClick={() => go("fiche")} />
        <Tile
          figure={d.mastery?.bestScore != null ? Math.round(d.mastery.bestScore * 100) : quizN}
          unit={d.mastery?.bestScore != null ? t("rev.bestPct") : t("rev.questions")}
          title={t("study.quiz")}
          hint={t("rev.quizHint")}
          onClick={() => go("quiz")}
        />
        <Tile figure={r.exercises.length} unit={t("rev.exosUnit")} title={t("study.exos")} hint={t("rev.exosHint")} onClick={() => go("exos")} />
        {workshops > 0 && <Tile figure={workshops} unit={t("rev.wsUnit")} title={t("study.workshop")} hint={t("rev.wsHint")} onClick={() => go("workshop")} />}
        <Tile
          figure={d.mastery?.cardsDue ?? 0}
          unit={t("revp.due")}
          title={t("study.cards")}
          hint={t("revp.learntOf", { l: d.mastery?.cardsLearnt ?? 0, n: d.mastery?.cardsTotal ?? 0 })}
          tone={(d.mastery?.cardsDue ?? 0) > 0 ? "hot" : "plain"}
          onClick={() => go("cards")}
        />
      </div>
      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink-700 px-5 py-3 text-xs text-ivory-500">
        <span title={r.sources.join("\n")}>{t("rev.from", { n: r.sources.length, model: r.model, ago: fmtAgo(r.generatedAt) })}</span>
        {d.instructions && (
          <span className="truncate text-ivory-400" title={d.instructions}>
            {t("rev.withThese", { text: d.instructions })}
          </span>
        )}
        <button className="pill-ghost ml-auto h-7 px-3 text-xs" disabled={working || !d.available} onClick={() => setAsking((a) => !a)}>
          {t("rev.withInstructions")}
        </button>
        <button
          className="pill-ghost h-7 px-3 text-xs"
          disabled={working || !d.available}
          onClick={() => gen.mutate(undefined)}
          title={t("rev.regenHint", { label })}
        >
          <Icon name="refresh" className={`size-3.5 ${working ? "animate-spin" : ""}`} />
          {working ? t("rev.generating") : t("rev.regen")}
        </button>
      </footer>
      {askBox}
      {room && <StudyRoom target={room} onChange={setRoom} onClose={() => setRoom(null)} />}
    </section>
  );
}

/** What the student wants changed, kept for the next versions too. */
function Instructions({ initial, pending, onSend, onCancel }: { initial: string; pending: boolean; onSend: (s: string) => void; onCancel: () => void }) {
  const t = useT();
  const [text, setText] = useState(initial);
  return (
    <form
      className="border-t border-ink-700 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSend(text);
      }}
    >
      <label className="text-sm text-ivory-200" htmlFor="rev-instr">
        {t("rev.instrLabel")}
      </label>
      <textarea
        id="rev-instr"
        className="field mt-2 min-h-24 w-full"
        maxLength={1500}
        value={text}
        placeholder={t("rev.instrPlaceholder")}
        onChange={(e) => setText(e.target.value)}
        autoFocus
      />
      <p className="mt-1 text-xs text-ivory-500">{t("rev.instrHint")}</p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className="pill-ghost h-8 px-3 text-xs" onClick={onCancel}>
          {t("rev.cancel")}
        </button>
        <button className="pill-red h-8 px-3 text-xs" disabled={pending}>
          {t("rev.remake")}
        </button>
      </div>
    </form>
  );
}

/* ── Quiz on demand ──────────────────────────────────────────────────── */

const Seg = <T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <fieldset className="flex flex-wrap items-center gap-2">
    <legend className="sr-only">{label}</legend>
    <span className="w-20 text-xs text-ivory-500" aria-hidden>
      {label}
    </span>
    <div className="flex overflow-hidden rounded-full border border-ink-600">
      {options.map(([v, name]) => (
        <button
          key={String(v)}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={`px-3 py-1 text-xs ${value === v ? "bg-ivory-100 text-ink-950" : "text-ivory-300 hover:bg-ink-800"}`}
        >
          {name}
        </button>
      ))}
    </div>
  </fieldset>
);

/**
 * The quiz of a unit or an exam: the last one made (or the base one), and a way to ask for
 * another at a chosen level, breadth and length, or made of the past papers' own questions.
 */
export function QuizMaker({
  scoreKey,
  base,
  custom,
  endpoint,
  queryKey,
  partId,
  preset,
  annales: allAnnales,
  papers,
}: {
  scoreKey: string;
  base: QuizQuestion[];
  custom: CustomQuiz | null;
  endpoint: string;
  queryKey: unknown[];
  partId?: string;
  /** Opens the form with these options (e.g. the past papers' quiz). */
  preset?: Partial<QuizOptions>;
  /** How many past-paper questions can be asked as they are. */
  annales?: number;
  /** The past papers behind them, to choose from. */
  papers?: PaperChoice[];
}) {
  const t = useT();
  const qc = useQueryClient();
  const [o, setO] = useState<QuizOptions>({ ...(custom?.options ?? { difficulty: 2, breadth: 0, count: 12, source: "prosit" }), ...preset });
  const [setup, setSetup] = useState((!custom && !base.length) || (!!preset && preset.source !== custom?.options.source));
  // The papers ticked: those of the last quiz still there, else all of them.
  const [chosen, setChosen] = useState<string[]>(() => {
    const kept = (custom?.options.papers ?? []).filter((p) => papers?.some((x) => x.path === p));
    return kept.length ? kept : (papers ?? []).map((p) => p.path);
  });
  const annales = papers?.length ? papers.filter((p) => chosen.includes(p.path)).reduce((n, p) => n + p.questions, 0) : allAnnales;
  const make = useMutation({
    mutationFn: () =>
      api<CustomQuiz>(endpoint, {
        body: {
          ...o,
          ...(o.source !== "prosit" && annales ? { count: Math.min(o.count, annales, 100) } : {}),
          ...(partId !== undefined ? { partId } : {}),
          ...(papers?.length && o.source !== "prosit" ? { papers: chosen } : {}),
        },
      }),
    onSuccess: () => (setSetup(false), void qc.invalidateQueries({ queryKey })),
  });
  const questions = custom?.quiz ?? base;
  const describe = (x: QuizOptions) =>
    x.source === "annales"
      ? t("rev.q.descAnnales", { n: x.count })
      : x.source === "mix"
        ? t("rev.q.descMix", { n: x.count })
        : t("rev.q.desc", { n: x.count, level: t(`rev.q.level${x.difficulty}`), breadth: t(`rev.q.breadth${x.breadth}`) });
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-3 border-b border-ink-800 pb-4">
        <p className="min-w-0 flex-1 text-xs text-ivory-500">{custom ? describe(custom.options) : t("rev.q.base")}</p>
        <button className="pill-line h-8 px-3 text-xs" onClick={() => setSetup((v) => !v)} aria-expanded={setup}>
          <Icon name="refresh" className="size-3.5" />
          {t("rev.q.new")}
        </button>
      </div>
      {setup && (
        <form
          className="mb-6 grid gap-3 rounded-xl border border-ink-700 bg-ink-950/40 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            make.mutate();
          }}
        >
          <Seg
            label={t("rev.q.source")}
            value={o.source}
            onChange={(source) => setO({ ...o, source })}
            options={[
              ["prosit", t("rev.q.sourceCourse")],
              ["annales", t("rev.q.sourcePapers")],
              ...(annales ? ([["mix", t("rev.q.sourceMix")]] as [QuizOptions["source"], string][]) : []),
            ]}
          />
          {o.source === "prosit" && (
            <>
              <Seg
                label={t("rev.q.level")}
                value={o.difficulty}
                onChange={(difficulty) => setO({ ...o, difficulty })}
                options={[
                  [1, t("rev.q.level1")],
                  [2, t("rev.q.level2")],
                  [3, t("rev.q.level3")],
                ]}
              />
              <Seg
                label={t("rev.q.breadth")}
                value={o.breadth}
                onChange={(breadth) => setO({ ...o, breadth })}
                options={[
                  [0, t("rev.q.breadth0")],
                  [1, t("rev.q.breadth1")],
                  [2, t("rev.q.breadth2")],
                ]}
              />
            </>
          )}
          <Seg
            label={t("rev.q.count")}
            value={o.count}
            onChange={(count) => setO({ ...o, count })}
            options={
              o.source === "annales" && annales
                ? ([...[10, 20].filter((n) => n < annales).map((n) => [n, String(n)] as [number, string]), [100, t("rev.q.all", { n: annales })]] as [
                    number,
                    string,
                  ][])
                : [
                    [10, "10"],
                    [15, "15"],
                    [20, "20"],
                    [30, "30"],
                  ]
            }
          />
          {o.source !== "prosit" && papers && papers.length > 1 && (
            <fieldset>
              <legend className="mb-1.5 text-xs text-ivory-400">{t("rev.q.papers")}</legend>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {papers.map((p) => (
                  <label key={p.path} className="flex items-start gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ivory-200 hover:border-ink-600">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-crimson-500"
                      checked={chosen.includes(p.path)}
                      onChange={(e) => setChosen((c) => (e.target.checked ? [...c, p.path] : c.filter((x) => x !== p.path)))}
                    />
                    <span className="min-w-0">
                      <span className="block">{p.label}</span>
                      <span className="text-xs text-ivory-500">
                        {[
                          p.session === "initiale" ? t("rev.q.sessionFirst") : p.session === "rattrapage" ? t("rev.q.sessionRetake") : "",
                          p.year,
                          t("rev.q.nQuestions", { n: p.questions }),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {o.source === "annales" && <p className="text-xs text-ivory-500">{annales ? t("rev.q.papersExact", { n: annales }) : t("rev.q.papersHint")}</p>}
          {o.source === "mix" && <p className="text-xs text-ivory-500">{t("rev.q.mixHint")}</p>}
          {make.error && <p className="text-sm text-crimson-300">{(make.error as Error).message}</p>}
          <div className="flex justify-end">
            <button className="pill-red h-8 px-4 text-xs" disabled={make.isPending || (o.source !== "prosit" && !!papers?.length && !chosen.length)}>
              {make.isPending ? <span className="size-2.5 animate-pulse rounded-full bg-current" /> : <Icon name="grimoire" className="size-3.5" />}
              {make.isPending ? t("rev.q.making") : t("rev.q.make")}
            </button>
          </div>
        </form>
      )}
      {!make.isPending && <Quiz key={custom?.at ?? "base"} unitId={scoreKey} questions={questions} />}
    </div>
  );
}

export function Fiche({ md, open: full = false }: { md: string; open?: boolean }) {
  const t = useT();
  const html = useMemo(() => renderMarkdown(md), [md]);
  const [open, setOpen] = useState(full);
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
  const [sel, setSel] = useState<string[]>([]);
  const [right, setRight] = useState(0);
  const save = useAction((b: { score: number; total: number; papers?: boolean }) =>
    api<{ struck: number }>(`/api/revision/${encodeURIComponent(unitId)}/quiz`, { body: b }),
  );
  const done = i >= questions.length;
  const order = useMemo(
    () =>
      questions.map((x) =>
        (x.choices ?? [])
          .map((c) => [Math.random(), c] as const)
          .sort((a, b) => a[0] - b[0])
          .map(([, c]) => c),
      ),
    [questions],
  );
  useEffect(() => {
    if (done && questions.length && !save.isPending && !save.data)
      save.mutate({ score: right, total: questions.length, papers: questions.some((q) => !!q.from) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  if (!questions.length) return <p className="text-sm text-ivory-500">{t("rev.noQuiz")}</p>;
  const restart = () => (setI(0), setPicked(null), setShown(false), setRight(0), setSel([]), save.reset());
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
  // Shuffled once per question: the papers (and the AI) tend to put the right answer first.
  const choices = q.type === "vf" ? ["Vrai", "Faux"] : (order[i] ?? q.choices ?? []);
  const multi = q.type === "multi";
  const rights = multi ? (q.answers ?? q.answer.split(" | ")).map(norm) : [norm(q.answer)];
  const correct = (c: string) => rights.includes(norm(c));
  const answer = (c: string) => {
    if (picked) return;
    if (multi) return setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
    setPicked(c);
    setShown(true);
    if (correct(c)) setRight((n) => n + 1);
  };
  const validate = () => {
    const ok = sel.length === rights.length && sel.every(correct);
    setPicked(ok ? "ok" : "ko");
    setShown(true);
    if (ok) setRight((n) => n + 1);
  };
  const next = () => (setI(i + 1), setPicked(null), setShown(false), setSel([]));
  // Multiple answers: only every right one, and none else, makes it right; missing some says so.
  const forgot = multi ? rights.filter((r) => !sel.some((c) => norm(c) === r)).length : 0;
  const verdict =
    picked === "ok" || (!multi && picked && correct(picked)) ? "right" : multi && forgot && sel.length && sel.every(correct) ? "partial" : "wrong";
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
      {q.from && (
        <p className="mt-1 text-xs text-ivory-500">
          {t("rev.q.from", { paper: q.from })}
          {q.inferred && (
            <span className="ml-2 text-amber-300/80" title={t("rev.q.inferredHint")}>
              {t("rev.q.inferred")}
            </span>
          )}
        </p>
      )}
      {q.type === "match" && q.pairs ? (
        <Match
          key={i}
          pairs={q.pairs}
          done={!!picked}
          onDone={(ok) => {
            setPicked(ok ? "ok" : "ko");
            setShown(true);
            if (ok) setRight((n) => n + 1);
          }}
        />
      ) : q.type === "open" ? (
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
            const chosen = multi ? sel.includes(c) : c === picked;
            // Once checked: right and chosen in green, right but forgotten outlined in green, wrong ones in red.
            const missed = !!picked && multi && correct(c) && !chosen;
            const state = !picked
              ? chosen
                ? "border-ivory-300 bg-ivory-100/10"
                : ""
              : missed
                ? "border-dashed border-sage-500 text-ivory-100"
                : correct(c)
                  ? "border-sage-500 bg-sage-600/15 text-ivory-50"
                  : chosen
                    ? "border-crimson-600 bg-crimson-950 text-crimson-300"
                    : "opacity-50";
            return (
              <li key={c}>
                <button
                  onClick={() => answer(c)}
                  disabled={!!picked}
                  className={`w-full rounded-lg border border-ink-700 px-4 py-2.5 text-left text-[15px] text-ivory-100 hover:border-ivory-400 disabled:hover:border-ink-700 ${state}`}
                >
                  {multi && (
                    <span
                      className={`mr-2.5 inline-block size-3.5 rounded-sm border align-[-1px] ${sel.includes(c) ? "border-ivory-100 bg-ivory-100" : "border-ink-500"}`}
                    />
                  )}
                  {c}
                  {missed && <span className="ml-2 text-xs text-sage-400">{t("rev.missedChoice")}</span>}
                </button>
              </li>
            );
          })}
          {multi && !picked && (
            <li className="mt-1 flex items-center gap-3">
              <button className="pill-ivory" disabled={!sel.length} onClick={validate}>
                {t("rev.validate")}
              </button>
              <span className="text-xs text-ivory-500">{t("rev.severalAnswers")}</span>
            </li>
          )}
        </ul>
      )}
      {picked && (
        <div className="mt-4">
          {q.type !== "open" && (
            <p className={`mb-2 text-sm font-semibold ${verdict === "right" ? "text-sage-400" : "text-crimson-300"}`} role="status">
              {verdict === "right" ? t("rev.verdict.right") : verdict === "partial" ? t("rev.verdict.partial", { n: forgot }) : t("rev.verdict.wrong")}
            </p>
          )}
          {q.explain && <p className="text-sm text-ivory-300">{q.explain}</p>}
          <button className="pill-ivory mt-4" onClick={next} autoFocus>
            {i + 1 < questions.length ? t("rev.next") : t("rev.finish")}
          </button>
        </div>
      )}
    </div>
  );
}

/** A picture full screen; a click or Escape closes it. */
function Zoom({ src, onClose }: { src: string; onClose: () => void }) {
  const t = useT();
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("rev.zoom")}
      className="fixed inset-0 z-50 grid cursor-zoom-out place-items-center bg-ink-950/90 p-4"
      onClick={onClose}
    >
      <img src={src} alt="" className="max-h-[92vh] max-w-[96vw] rounded-lg bg-white object-contain shadow-2xl" />
      <button className="pill-ivory absolute right-4 top-4 h-9 px-4 text-sm" onClick={onClose} autoFocus>
        {t("common.close")}
      </button>
    </div>
  );
}

/** A matching question: a menu of the answers in front of each element, then each row checked. */
function Match({ pairs, done, onDone }: { pairs: { left: string; right: string; image?: string }[]; done: boolean; onDone: (ok: boolean) => void }) {
  const t = useT();
  const options = useMemo(
    () =>
      [...new Set(pairs.map((p) => p.right))]
        .map((r) => [Math.random(), r] as const)
        .sort((a, b) => a[0] - b[0])
        .map(([, r]) => r),
    [pairs],
  );
  const [sel, setSel] = useState<string[]>(() => pairs.map(() => ""));
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <div className="mt-4 space-y-2">
      {pairs.map((p, k) => {
        const ok = sel[k] === p.right;
        return (
          <div
            key={k}
            className={`grid gap-2 rounded-lg border px-4 py-3 sm:grid-cols-[1fr_minmax(10rem,16rem)] sm:items-center ${
              !done ? "border-ink-700" : ok ? "border-sage-500 bg-sage-600/10" : "border-crimson-600 bg-crimson-950/60"
            }`}
          >
            {p.image ? (
              <button type="button" onClick={() => setZoom(p.image!)} className="group relative block w-full cursor-zoom-in" aria-label={t("rev.zoom")}>
                <img src={p.image} alt={p.left} loading="lazy" className="max-h-80 w-full rounded-md bg-white object-contain object-left" />
                <span className="absolute right-2 top-2 rounded-full bg-ink-950/80 px-2 py-0.5 text-[11px] text-ivory-200 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  {t("rev.zoom")}
                </span>
              </button>
            ) : (
              <p className="whitespace-pre-wrap text-[15px] text-ivory-100">{p.left}</p>
            )}
            <div>
              <select
                className="field h-9 w-full text-sm"
                value={sel[k]}
                disabled={done}
                aria-label={p.left.slice(0, 80)}
                onChange={(e) => setSel((s) => s.map((x, j) => (j === k ? e.target.value : x)))}
              >
                <option value="">{t("rev.match.pick")}</option>
                {options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              {done && !ok && <p className="mt-1 text-xs text-sage-400">{t("rev.match.right", { answer: p.right })}</p>}
            </div>
          </div>
        );
      })}
      {zoom && <Zoom src={zoom} onClose={() => setZoom(null)} />}
      {!done && (
        <button className="pill-ivory mt-1" disabled={sel.some((x) => !x)} onClick={() => onDone(pairs.every((p, k) => sel[k] === p.right))}>
          {t("rev.validate")}
        </button>
      )}
    </div>
  );
}

export function Exercises({ items }: { items: Exercise[] }) {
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
    mutationFn: ({ id, grade }: { id: string; grade: number }) =>
      api<{ rpg: Parameters<typeof emitXp>[0]; goal: Parameters<typeof emitXp>[0] }>(`/api/cards/${id}/review`, { body: { grade } }),
    // The day's goal reached on this card: its XP too.
    onSuccess: (r) => (emitXp(r.rpg), r.goal && emitXp(r.goal), void qc.invalidateQueries({ queryKey: ["study"] })),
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
      <button onClick={() => setOpen(true)} className="panel group flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-4 text-left sm:p-5">
        <span className="figure text-[3.4rem] text-ivory-50">{n}</span>
        <span className="min-w-[8rem] flex-1">
          <span className="title block text-[17px] text-ivory-50">{t("rev.today")}</span>
          <span className="mt-0.5 block text-sm text-ivory-400">{t("shell.cardsDue")}</span>
        </span>
        <span className="pill-ivory h-10">{t("rev.start")}</span>
      </button>
      {open && (
        <Sheet title={t("rev.today")} onClose={() => setOpen(false)} wide>
          <CardDeck />
        </Sheet>
      )}
    </>
  );
}
