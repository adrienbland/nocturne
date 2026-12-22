import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { CardDeck, useDueCards } from "./Revision";
import { Meter, Skeleton } from "./ui";

/** The study log: today's goal, the streak, the months day by day, and the plan to each exam. */

interface Day {
  date: string;
  cards: number;
  quizzes: number;
  questions: number;
  met: boolean;
}
export interface StudyData {
  goal: { cards: number; quizzes: number };
  today: Day;
  streak: number;
  best: number;
  week: { cards: number; quizzes: number; met: number };
  days: Day[];
  plans: {
    examId: string;
    title: string;
    startsAt: string;
    days: number;
    cards: number;
    learnt: number;
    cardsPerDay: number;
    quizzesPerDay: number;
    weak: { id: string; label: string; title: string; best: number | null }[];
  }[];
}

export const useStudy = () => useQuery({ queryKey: ["study"], queryFn: () => api<StudyData>("/api/study"), staleTime: 15_000 });

export function StudyTracker({ examId }: { examId?: string }) {
  const t = useT();
  const s = useStudy();
  const due = useDueCards();
  const qc = useQueryClient();
  const [deck, setDeck] = useState(false);
  const [editing, setEditing] = useState(false);
  if (!s.data) return <Skeleton className="mb-12 h-56" />;
  const d = s.data;
  const n = due.data?.totalDue ?? 0;
  const cardsPct = d.goal.cards ? Math.min(1, d.today.cards / d.goal.cards) : 1;
  const quizPct = d.goal.quizzes ? Math.min(1, d.today.quizzes / d.goal.quizzes) : 1;
  const plan = d.plans.find((p) => p.examId === examId) ?? d.plans[0];
  return (
    <section className="mb-14 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]" aria-label={t("track.title")}>
      {/* Today */}
      <div className="panel p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="title text-xl text-ivory-50">{d.today.met ? t("track.doneToday") : t("track.today")}</h2>
            <p className="text-sm text-ivory-400">{d.today.met ? t("track.doneLead") : t("track.lead")}</p>
          </div>
          <button className="pill-ghost" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            <Icon name="target" className="size-4" />
            {t("track.goal")}
          </button>
        </div>
        {editing && <GoalForm goal={d.goal} onDone={() => (setEditing(false), void qc.invalidateQueries({ queryKey: ["study"] }))} />}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Goal label={t("track.cards")} value={d.today.cards} goal={d.goal.cards} pct={cardsPct} />
          <Goal label={t("track.quizzes")} value={d.today.quizzes} goal={d.goal.quizzes} pct={quizPct} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {n > 0 ? (
            <button className="pill-red" onClick={() => setDeck(true)}>
              {t("track.reviewN", { n })}
            </button>
          ) : (
            <span className="text-sm text-ivory-400">{t("revp.noneDue")}</span>
          )}
          {plan && plan.weak[0] && (
            <Link href={`/courses/${plan.weak[0].id}`} className="pill-line">
              {t("track.quizOn", { label: plan.weak[0].label })}
            </Link>
          )}
        </div>
      </div>

      {/* Streak and the months */}
      <div className="panel p-5 sm:p-6">
        <div className="flex items-end gap-4">
          <div className="flex items-end gap-2.5">
            <p className={`figure text-[4.2rem] ${d.streak ? "text-ember-400" : "etched"}`}>{d.streak}</p>
            <p className="text-sm leading-snug text-ivory-400">{t(d.streak === 1 ? "track.streak1" : "track.streakN")}</p>
          </div>
          <dl className="ml-auto grid grid-cols-2 gap-x-5 gap-y-1 text-right text-[13px] text-ivory-400">
            <dt>{t("track.best")}</dt>
            <dd className="num font-semibold text-ivory-100">{d.best}</dd>
            <dt>{t("track.week")}</dt>
            <dd className="num font-semibold text-ivory-100">{d.week.met}/7</dd>
          </dl>
        </div>
        <Heatmap days={d.days} goal={d.goal} />
        {plan && (
          <p className="mt-4 text-sm leading-relaxed text-ivory-300">
            {t("track.plan", { exam: plan.title, days: plan.days, cards: Math.max(0, plan.cardsPerDay), quizzes: plan.quizzesPerDay })}
          </p>
        )}
      </div>

      {deck && (
        <Sheet title={t("rev.today")} onClose={() => (setDeck(false), void qc.invalidateQueries({ queryKey: ["study"] }))} wide>
          <CardDeck />
        </Sheet>
      )}
    </section>
  );
}

function Goal({ label, value, goal, pct }: { label: string; value: number; goal: number; pct: number }) {
  return (
    <div>
      <p className="mb-2 flex items-end justify-between gap-3 text-sm">
        <span className="text-ivory-300">{label}</span>
        <span className="flex items-end gap-1">
          <span className="figure text-[1.9rem] text-ivory-50">{value}</span>
          <span className="num text-ivory-400">/{goal}</span>
        </span>
      </p>
      <Meter value={pct} label={label} tone={pct >= 1 ? "sage" : "crimson"} />
    </div>
  );
}

/** 26 weeks, a column a week, Monday on top. */
function Heatmap({ days, goal }: { days: Day[]; goal: { cards: number; quizzes: number } }) {
  const t = useT();
  // On a phone the strip opens on today, not on six months ago.
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth;
  }, []);
  const first = new Date(`${days[0]!.date}T12:00:00`);
  const pad = (first.getDay() + 6) % 7;
  const cells: (Day | null)[] = [...Array<null>(pad).fill(null), ...days];
  const weeks: (Day | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (d: Day) => {
    if (d.met) return "bg-crimson-500";
    const x = d.cards / Math.max(1, goal.cards) + d.quizzes / Math.max(1, goal.quizzes || 1);
    return x === 0 ? "bg-ivory-100/[.07]" : x < 0.5 ? "bg-ivory-100/30" : "bg-ivory-100/60";
  };
  return (
    <div className="mt-5" role="img" aria-label={t("track.heatmap")}>
      <div ref={strip} className="scrollbar-none flex gap-[3px] overflow-x-auto">
        {weeks.map((w, i) => (
          <div key={i} className="flex min-w-[9px] flex-1 flex-col gap-[3px]">
            {w.map((d, j) =>
              d ? (
                <span
                  key={j}
                  className={`aspect-square w-full rounded-[2px] ${level(d)}`}
                  title={`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${t("track.cell", { c: d.cards, q: d.quizzes })}`}
                />
              ) : (
                <span key={j} className="aspect-square w-full" />
              ),
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ivory-400">
        {t("track.less")}
        <span className="size-2.5 rounded-[2px] bg-ivory-100/[.07]" />
        <span className="size-2.5 rounded-[2px] bg-ivory-100/30" />
        <span className="size-2.5 rounded-[2px] bg-ivory-100/60" />
        <span className="size-2.5 rounded-[2px] bg-crimson-500" />
        {t("track.goalMet")}
      </p>
    </div>
  );
}

function GoalForm({ goal, onDone }: { goal: { cards: number; quizzes: number }; onDone: () => void }) {
  const t = useT();
  const [g, setG] = useState(goal);
  const save = useMutation({ mutationFn: () => api("/api/study/goal", { method: "PUT", body: g }), onSuccess: onDone });
  return (
    <form
      className="mt-4 flex flex-wrap items-end gap-3 panel-quiet p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <label className="text-sm text-ivory-300">
        {t("track.goalCards")}
        <input
          type="number"
          min={0}
          max={500}
          className="field mt-1 block w-24"
          value={g.cards}
          onChange={(e) => setG({ ...g, cards: Number(e.target.value) })}
        />
      </label>
      <label className="text-sm text-ivory-300">
        {t("track.goalQuizzes")}
        <input
          type="number"
          min={0}
          max={20}
          className="field mt-1 block w-24"
          value={g.quizzes}
          onChange={(e) => setG({ ...g, quizzes: Number(e.target.value) })}
        />
      </label>
      <button className="pill-red" disabled={save.isPending}>
        {t("track.save")}
      </button>
    </form>
  );
}
