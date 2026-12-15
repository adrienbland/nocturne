import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { CardDeck, useDueCards } from "./Revision";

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
  if (!s.data) return <div className="mb-8 h-56 animate-pulse rounded-2xl bg-ink-900" />;
  const d = s.data;
  const n = due.data?.totalDue ?? 0;
  const cardsPct = d.goal.cards ? Math.min(1, d.today.cards / d.goal.cards) : 1;
  const quizPct = d.goal.quizzes ? Math.min(1, d.today.quizzes / d.goal.quizzes) : 1;
  const plan = d.plans.find((p) => p.examId === examId) ?? d.plans[0];
  return (
    <section className="mb-10 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]" aria-label={t("track.title")}>
      {/* Today */}
      <div className="rounded-2xl border border-ink-700 bg-ink-900/60 p-5 sm:p-6">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="title text-lg text-ivory-50">{d.today.met ? t("track.doneToday") : t("track.today")}</h2>
            <p className="text-sm text-ivory-400">{d.today.met ? t("track.doneLead") : t("track.lead")}</p>
          </div>
          <button className="pill-ghost h-8 px-3 text-xs" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            <Icon name="target" className="size-3.5" />
            {t("track.goal")}
          </button>
        </div>
        {editing && <GoalForm goal={d.goal} onDone={() => (setEditing(false), void qc.invalidateQueries({ queryKey: ["study"] }))} />}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Meter label={t("track.cards")} value={d.today.cards} goal={d.goal.cards} pct={cardsPct} />
          <Meter label={t("track.quizzes")} value={d.today.quizzes} goal={d.goal.quizzes} pct={quizPct} />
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
      <div className="rounded-2xl border border-ink-700 bg-ink-900/60 p-5 sm:p-6">
        <div className="flex items-end gap-4">
          <Icon name="flame" className={`size-10 ${d.streak ? "text-ember-400" : "text-ink-600"}`} />
          <div>
            <p className="display text-[44px] leading-none text-ivory-50">{d.streak}</p>
            <p className="text-sm text-ivory-400">{t(d.streak === 1 ? "track.streak1" : "track.streakN")}</p>
          </div>
          <dl className="ml-auto grid grid-cols-2 gap-x-5 gap-y-1 text-right text-xs text-ivory-500">
            <dt>{t("track.best")}</dt>
            <dd className="num text-ivory-200">{d.best}</dd>
            <dt>{t("track.week")}</dt>
            <dd className="num text-ivory-200">{d.week.met}/7</dd>
          </dl>
        </div>
        <Heatmap days={d.days} goal={d.goal} />
        {plan && (
          <p className="mt-4 border-t border-ink-800 pt-3 text-sm text-ivory-300">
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

function Meter({ label, value, goal, pct }: { label: string; value: number; goal: number; pct: number }) {
  const done = pct >= 1;
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="text-ivory-300">{label}</span>
        <span className="num text-ivory-100">
          {value}
          <span className="text-ivory-500">/{goal}</span>
        </span>
      </p>
      <span className="block h-2 overflow-hidden rounded-full bg-ink-800">
        <span
          className={`block h-full rounded-full transition-[width] duration-500 ${done ? "bg-sage-500" : "bg-crimson-500"}`}
          style={{ width: `${pct * 100}%` }}
        />
      </span>
    </div>
  );
}

/** 26 weeks, a column a week, Monday on top. */
function Heatmap({ days, goal }: { days: Day[]; goal: { cards: number; quizzes: number } }) {
  const t = useT();
  const first = new Date(`${days[0]!.date}T12:00:00`);
  const pad = (first.getDay() + 6) % 7;
  const cells: (Day | null)[] = [...Array<null>(pad).fill(null), ...days];
  const weeks: (Day | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (d: Day) => {
    if (d.met) return "bg-crimson-500";
    const x = d.cards / Math.max(1, goal.cards) + d.quizzes / Math.max(1, goal.quizzes || 1);
    return x === 0 ? "bg-ink-800" : x < 0.5 ? "bg-crimson-950" : "bg-crimson-800";
  };
  return (
    <div className="mt-5 overflow-x-auto" role="img" aria-label={t("track.heatmap")}>
      <div className="flex w-max gap-[3px]">
        {weeks.map((w, i) => (
          <div key={i} className="flex flex-col gap-[3px]">
            {w.map((d, j) =>
              d ? (
                <span
                  key={j}
                  className={`size-[11px] rounded-[2px] ${level(d)}`}
                  title={`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} — ${t("track.cell", { c: d.cards, q: d.quizzes })}`}
                />
              ) : (
                <span key={j} className="size-[11px]" />
              ),
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ivory-500">
        {t("track.less")}
        <span className="size-[9px] rounded-[2px] bg-ink-800" />
        <span className="size-[9px] rounded-[2px] bg-crimson-950" />
        <span className="size-[9px] rounded-[2px] bg-crimson-800" />
        <span className="size-[9px] rounded-[2px] bg-crimson-500" />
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
      className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-ink-700 bg-ink-950/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <label className="text-xs text-ivory-400">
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
      <label className="text-xs text-ivory-400">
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
      <button className="pill-red h-9 px-4 text-sm" disabled={save.isPending}>
        {t("track.save")}
      </button>
    </form>
  );
}
