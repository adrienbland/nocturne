import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { Bars, Heat } from "./charts";
import { BOXES, CardDeck, CardFile, CardForm, type Box } from "./school/Deck";
import "./school/desk.css";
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

interface Ahead {
  boxes: Record<Box, number>;
  days: { date: string; due: number }[];
}
const useAhead = () => useQuery({ queryKey: ["study-ahead"], queryFn: () => api<Ahead>("/api/study/ahead"), staleTime: 30_000 });
const noon = (d: string) => new Date(`${d}T12:00:00`);

/** The reading table: the cards of the day in the middle, the candles of the week beside them, the drawers of cards below. */
export function StudyTracker({ examId }: { examId?: string }) {
  const t = useT();
  const s = useStudy();
  const ahead = useAhead();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [file, setFile] = useState<Box | "new" | null>(null);
  if (!s.data) return <Skeleton className="mb-14 h-[34rem]" />;
  const d = s.data;
  const plan = d.plans.find((p) => p.examId === examId) ?? d.plans[0];
  const share = (x: Day) => {
    const parts = [d.goal.cards && Math.min(1, x.cards / d.goal.cards), d.goal.quizzes && Math.min(1, x.quizzes / d.goal.quizzes)].filter((v, i) => (i ? d.goal.quizzes : d.goal.cards) && v !== undefined);
    return x.met ? 1 : parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
  };
  const week = d.days.slice(-7);
  const boxes = ahead.data?.boxes;
  const most = Math.max(1, ...BOXES.map((b) => boxes?.[b] ?? 0));
  const coming = ahead.data?.days ?? [];
  return (
    <section className="mb-16" aria-label={t("track.title")}>
      <div className="desk night">
        <div className="desk-words">
          <h2 className="title text-[1.55rem] leading-tight text-ivory-50">{d.today.met ? t("track.doneToday") : t("track.today")}</h2>
          <p className="mt-1 text-sm text-ivory-300">{d.today.met ? t("track.doneLead") : t("track.lead")}</p>
          <div className="wicks" role="img" aria-label={t("track.week7", { n: d.week.met })}>
            {week.map((x, i) => (
              <span key={x.date} className="wick" data-lit={x.met || undefined} data-now={i === week.length - 1 || undefined} title={`${noon(x.date).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${t("track.cell", { c: x.cards, q: x.quizzes })}`}>
                <i style={{ height: `${2.1 + share(x) * 3.3}rem` }} />
                <b>{noon(x.date).toLocaleDateString(undefined, { weekday: "narrow" })}</b>
              </span>
            ))}
          </div>
          <div className="mt-4 flex items-end gap-2.5">
            <p className={`figure text-[4rem] !leading-[0.8] ${d.streak ? "text-ember-400" : "etched"}`}>{d.streak}</p>
            <p className="text-sm leading-snug text-ivory-300">
              {t(d.streak === 1 ? "track.streak1" : "track.streakN")}
              <span className="block text-ivory-400">
                {t("track.best")} : <span className="num">{d.best}</span>
              </span>
            </p>
          </div>
          <div className="mt-5 space-y-4">
            <Goal label={t("track.cards")} value={d.today.cards} goal={d.goal.cards} />
            <Goal label={t("track.quizzes")} value={d.today.quizzes} goal={d.goal.quizzes} />
          </div>
          <button className="pill-ghost -ml-3 mt-3" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            <Icon name="target" className="size-4" />
            {t("track.goalEdit")}
          </button>
          {plan?.weak[0] && (
            <Link href={`/courses/${plan.weak[0].id}`} className="pill-line mt-3 w-full">
              {t("track.quizOn", { label: plan.weak[0].label })}
            </Link>
          )}
          {editing && <GoalForm goal={d.goal} onDone={() => (setEditing(false), void qc.invalidateQueries({ queryKey: ["study"] }))} />}
        </div>
        <div className="desk-pad">
          <CardDeck inline />
        </div>
      </div>

      <div className="drawers">
        {BOXES.map((b) => {
          const n = boxes?.[b] ?? 0;
          return (
            <button key={b} type="button" className="drawer" data-box={b} data-empty={!n || undefined} onClick={() => setFile(b)}>
              <span className="drawer-in" aria-hidden="true">
                {Array.from({ length: n ? Math.max(1, Math.round((n / most) * 9)) : 0 }, (_, i) => (
                  <i key={i} style={{ "--i": i } as CSSProperties} />
                ))}
              </span>
              <span className="drawer-front">
                <span className="drawer-tag">{t(`deck.box.${b}`)}</span>
                <span className="figure drawer-n">{n}</span>
                <span className="drawer-knob" aria-hidden="true" />
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 lg:grid-cols-2">
        <div>
          <div className="mb-3 flex items-center gap-3">
            <h3 className="title flex-1 text-xl text-ivory-50">{t("track.ahead")}</h3>
            <button className="pill-line" onClick={() => setFile("new")}>
              {t("deck.new")}
            </button>
          </div>
          <Bars
            label={t("track.aheadLong")}
            say={(v) => t("deck.sizeN", { n: v })}
            height={168}
            points={coming.map((x, i) => ({ at: noon(x.date).toLocaleDateString(undefined, i ? { weekday: "short", day: "numeric" } : { weekday: "short" }), v: x.due, expected: i > 0 }))}
          />
        </div>
        <div>
          <h3 className="title mb-4 text-xl text-ivory-50">{t("track.months")}</h3>
          <Heat label={t("track.heatmap")} max={1} days={d.days.map((x) => ({ day: x.date, v: share(x) }))} say={(_, day) => { const x = d.days.find((y) => y.date === day); return t("track.cell", { c: x?.cards ?? 0, q: x?.quizzes ?? 0 }); }} />
          {plan && (
            <p className="mt-4 text-[15px] leading-relaxed text-ivory-300">
              {t("track.plan", { exam: plan.title, days: plan.days, cards: Math.max(0, plan.cardsPerDay), quizzes: plan.quizzesPerDay })}
            </p>
          )}
        </div>
      </div>

      {file === "new" && <CardForm onDone={() => setFile(null)} />}
      {file && file !== "new" && (
        <Sheet title={t("deck.boxes")} onClose={() => setFile(null)} wide>
          <CardFile box={file} />
        </Sheet>
      )}
    </section>
  );
}

function Goal({ label, value, goal }: { label: string; value: number; goal: number }) {
  const pct = goal ? Math.min(1, value / goal) : 1;
  return (
    <div>
      <p className="mb-1.5 flex items-end justify-between gap-3 text-sm">
        <span className="text-ivory-300">{label}</span>
        <span className="flex items-end gap-1">
          <span className="figure text-[1.7rem] text-ivory-50">{value}</span>
          <span className="num text-ivory-400">/{goal}</span>
        </span>
      </p>
      <Meter value={pct} label={label} tone={pct >= 1 ? "sage" : "crimson"} />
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
