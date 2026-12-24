import type { DaysLog, DeadlineItem, HabitItem, RpgStat } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Heat } from "../components/charts";
import { DeadlineRow } from "../components/Deadlines";
import { HabitRow, WeekHeader } from "../components/Habits";
import { Desk } from "../components/home/Desk";
import { Mantel } from "../components/home/Mantel";
import { MonthWall } from "../components/home/MonthWall";
import { Road } from "../components/home/Road";
import { Sheet } from "../components/Overlay";
import { StatGlyph } from "../components/StatGlyph";
import { Empty, Field, FlipList, LoadError, PageHeader, PlusIcon, SectionTitle, StatPicker, STATS } from "../components/ui";
import { SealMark } from "../components/WaxSeal";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { daysUntil, fmtDayMonth, fmtWeekday, todayLocal } from "../lib/date";
import { usePrefs } from "../lib/prefs";
import { actions, useAction, useContracts, useDeadlines, useHabits, useHistory } from "../lib/queries";
import { dayHeading, ListSkeleton } from "./Pages";

/** Opening the keyboard by itself is a help on a computer, a nuisance on a phone. */
const wideEnough = () => matchMedia("(pointer: fine)").matches;
const useLoc = () => (usePrefs().lang === "fr" ? "fr-FR" : "en-GB");

const DAYS = 182;
const useDays = () => useQuery({ queryKey: ["today", "days"], queryFn: () => api<DaysLog>(`/api/today/days?days=${DAYS}`) }).data;
const lastDays = () =>
  Array.from({ length: DAYS }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (DAYS - 1 - i));
    return todayLocal(d);
  });

/* ------------------------------------------------------------------ Contracts */
/** The day's seals: one ring per contract, stamped as they are kept. */
function Seals({ done, total }: { done: number; total: number }) {
  const t = useT();
  if (!total) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex flex-wrap gap-1.5" aria-hidden="true">
        {Array.from({ length: Math.min(total, 24) }, (_, i) =>
          i < done ? (
            <span key={i} className="size-9 sm:size-11" style={{ transform: `rotate(${((i * 47) % 34) - 17}deg)` }}>
              <SealMark className="size-full" />
            </span>
          ) : (
            <span key={i} className="relative size-9 overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgb(var(--ink-600))] sm:size-11">
              <span className="hatch absolute inset-0 text-ink-700" />
            </span>
          )
        )}
      </div>
      <p className="voice text-[16px] text-ivory-300">{done === total ? t("contracts.sealAll") : t("contracts.seals", { n: done, m: total })}</p>
    </div>
  );
}

/** The roll of the day on its sheet; beside it, six months of kept contracts and what they were. */
export function ContractsPage() {
  const t = useT();
  const q = useContracts();
  const history = useHistory();
  const log = useDays();
  const loc = useLoc();
  const open = q.data?.filter((c) => !c.completed) ?? [];
  const doneToday = q.data?.filter((c) => c.completed) ?? [];
  const past = new Map<string, NonNullable<typeof history.data>>();
  for (const c of history.data ?? []) {
    const day = c.completedAt ? todayLocal(new Date(c.completedAt)) : "";
    past.set(day, [...(past.get(day) ?? []), c]);
  }
  const days = useMemo(() => lastDays().map((day) => ({ day, v: log?.contracts[day] ?? 0 })), [log]);
  const total = days.reduce((n, d) => n + d.v, 0);
  const now = new Date();
  return (
    <>
      <PageHeader title={t("contracts.title")} lead={t("contracts.lead")} />
      <section aria-label={t("today.roll")}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <h2 className="title text-[clamp(1.4rem,2.4vw,1.9rem)] leading-tight">
            <span className="capitalize-first inline-block">{fmtWeekday(now)}</span> {fmtDayMonth(now)}
          </h2>
          <Seals done={doneToday.length} total={open.length + doneToday.length} />
        </div>
        <Desk list={q.data ?? []} autoFocus={wideEnough()}>
          {q.isError ? (
            <div className="mt-4">
              <LoadError onRetry={() => void q.refetch()} />
            </div>
          ) : q.isLoading ? (
            <div className="mt-4">
              <ListSkeleton />
            </div>
          ) : null}
        </Desk>
      </section>
      <div className="mt-16 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-14 lg:grid-cols-12">
        <div className="contents">
          <section className="lg:col-span-7">
            <SectionTitle action={<span className="num text-[13px] text-ivory-400">{t("today.sum", { n: total })}</span>}>{t("today.half")}</SectionTitle>
            <Heat
              className="mt-5"
              days={days}
              locale={loc}
              label={t("today.keptDays")}
              say={(v, day) => [v ? t("today.keptN", { n: v }) : t("today.none"), log?.focus[day] && t("today.focusN", { n: log.focus[day] })].filter(Boolean).join(", ")}
            />
          </section>
          <section className="lg:col-span-5">
            <SectionTitle>{t("contracts.history")}</SectionTitle>
            {past.size > 0 ? (
              <div className="space-y-5">
                {[...past].map(([day, list]) => (
                  <section key={day} className="grid gap-x-5 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <h3 className="pt-2 text-[14px] font-semibold text-ivory-300">{day && dayHeading(day, t)}</h3>
                    <ol>
                      {list.map((c) => (
                        <li key={c.id} className="row flex items-baseline gap-3 py-2 text-[15px]">
                          <StatGlyph stat={c.stat} className="size-3.5 shrink-0 translate-y-0.5 text-ivory-500" />
                          <span className="min-w-0 flex-1 text-ivory-200 [overflow-wrap:anywhere]">{c.title}</span>
                          <span className="num shrink-0 text-[13px] text-ivory-500">{c.completedAt ? new Date(c.completedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ivory-400">{t("contracts.historyEmpty")}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Deadlines */
function NewDeadline({ day, onClose }: { day?: string; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DeadlineItem["category"]>("academic");
  const [due, setDue] = useState(day ? `${day}T23:59` : "");
  const [url, setUrl] = useState("");
  const create = useAction(actions.createDeadline);
  return (
    <Sheet title={t("deadlines.add")} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { title: title.trim(), category, dueAt: new Date(due).toISOString(), ...(url.trim() ? { url: url.trim() } : {}) },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label={t("common.title")}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} autoFocus />
        </Field>
        <Field label={t("deadlines.category")}>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {(["academic", "project", "renewal", "personal"] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`h-10 rounded-key text-sm transition-colors ${category === c ? "bg-ivory-100 font-semibold text-ink-950" : "text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] hover:text-ivory-50"}`}
              >
                {t(`deadlines.cat.${c}`)}
              </button>
            ))}
          </div>
        </Field>
        <Field label={t("deadlines.due")}>
          <input type="datetime-local" className="field num" value={due} onChange={(e) => setDue(e.target.value)} required />
        </Field>
        <Field label={t("deadlines.link")}>
          <input type="url" className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </Field>
        {create.isError && <p className="text-sm text-crimson-400">{create.error.message}</p>}
        <button className="pill-red w-full" disabled={!title.trim() || !due || create.isPending}>
          {t("deadlines.add")}
        </button>
      </form>
    </Sheet>
  );
}

const GROUPS = [
  ["late", -Infinity],
  ["week", 0],
  ["month", 8],
  ["far", 31],
] as const;
/** The road first, then what is due by nearness, and the wall of the month to see where a date falls. */
export function DeadlinesPage() {
  const t = useT();
  const q = useDeadlines();
  const [adding, setAdding] = useState<string | true | null>(null);
  const open = (q.data?.filter((d) => !d.completed) ?? []).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const done = q.data?.filter((d) => d.completed) ?? [];
  const groups = GROUPS.map(([id, from], i) => {
    const to = GROUPS[i + 1]?.[1] ?? Infinity;
    return { id, list: open.filter((d) => daysUntil(d.dueAt) >= from && daysUntil(d.dueAt) < to) };
  }).filter((g) => g.list.length);
  return (
    <>
      <PageHeader
        title={t("deadlines.title")}
        lead={t("deadlines.lead")}
        action={
          <button className="pill-red" onClick={() => setAdding(true)}>
            <PlusIcon />
            {t("deadlines.add")}
          </button>
        }
      />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <ListSkeleton />
      ) : (
        <>
          <Road
            items={open}
            empty={
              <>
                <p className="voice min-w-0 flex-1 text-[1.15rem] text-ivory-100">{t(done.length ? "deadlines.allDone" : "deadlines.empty")}</p>
                <button className="pill-red" onClick={() => setAdding(true)}>
                  {t("deadlines.add")}
                </button>
              </>
            }
          />
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-12">
            <div className={`space-y-10 lg:col-span-7 ${open.length ? "" : "hidden"}`}>
              {groups.map((g) => (
                <section key={g.id}>
                  <h2 className={`title mb-1 text-[18px] ${g.id === "late" ? "text-loss-500" : g.id === "far" ? "text-ivory-400" : "text-ivory-100"}`}>{t(`today.group.${g.id}`)}</h2>
                  <FlipList>
                    {g.list.map((d) => (
                      <DeadlineRow key={d.id} d={d} />
                    ))}
                  </FlipList>
                </section>
              ))}
            </div>
            <div className={open.length ? "space-y-12 lg:col-span-5" : "grid gap-x-14 gap-y-12 lg:col-span-12 lg:grid-cols-2"}>
              <MonthWall items={q.data ?? []} onPick={setAdding} />
              {done.length > 0 && (
                <section>
                  <SectionTitle>{t("deadlines.done")}</SectionTitle>
                  <FlipList>
                    {done.map((d) => (
                      <DeadlineRow key={d.id} d={d} />
                    ))}
                  </FlipList>
                </section>
              )}
            </div>
          </div>
        </>
      )}
      {adding && <NewDeadline day={adding === true ? undefined : adding} onClose={() => setAdding(null)} />}
    </>
  );
}

/* ------------------------------------------------------------------ Habits */
/** One habit looked at closely: six months to tick, its runs, and the day of the week it gives way. */
function HalfYear({ h, log }: { h: HabitItem; log: DaysLog | undefined }) {
  const t = useT();
  const loc = useLoc();
  const tick = useAction((date: string) => actions.logHabit(h.id, date));
  const { days, best, rate, month, week } = useMemo(() => {
    const held = new Set([...(log?.habits[h.id] ?? []), ...h.completedDates]);
    const first = [h.createdOn, ...held].sort()[0]!;
    const days = lastDays().map((day) => ({ day, v: held.has(day) ? 1 : day < first ? null : 0 }));
    let run = 0;
    let best = 0;
    for (const d of days) best = Math.max(best, (run = d.v ? run + 1 : 0));
    const share = (list: typeof days) => {
      const asked = list.filter((d) => d.v !== null);
      return asked.length ? asked.filter((d) => d.v).length / asked.length : 0;
    };
    // Monday first. Today is not over: it does not count against its day.
    const week = Array.from({ length: 7 }, (_, i) => share(days.slice(0, -1).filter((d) => (new Date(`${d.day}T12:00`).getDay() + 6) % 7 === i)));
    return { days, best, rate: share(days), month: share(days.slice(-30)), week };
  }, [log, h]);
  const named = (i: number) => new Date(2024, 0, 1 + i, 12).toLocaleDateString(loc, { weekday: "long" });
  const weak = week.indexOf(Math.min(...week));
  const strong = week.indexOf(Math.max(...week));
  const known = days.filter((d) => d.v !== null).length;
  const pct = (v: number) => `${Math.round(v * 100)}${loc === "fr-FR" ? "\u00a0" : ""}%`;
  return (
    <div key={h.id} className="habit-close">
      <Heat days={days} max={1} locale={loc} label={`${h.name}, ${t("today.half")}`} say={(v) => t(v ? "today.held" : "today.missed")} onPick={(day) => !tick.isPending && tick.mutate(day)} />
      <dl className="mt-5 flex flex-wrap gap-x-9 gap-y-4">
        {[
          [t("sky.monthRate"), pct(month)],
          [t("sky.overall"), pct(rate)],
          [t("sky.bestRun"), t("sky.dayCount", { n: best })],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-sm text-ivory-300">{k}</dt>
            <dd className="title text-[1.45rem] text-ivory-50">{v}</dd>
          </div>
        ))}
      </dl>
      {known > 20 && (
        <>
          <div className="habit-week" aria-hidden="true">
            {week.map((v, i) => (
              <span key={i} className={i === weak && v < 1 ? "is-weak" : ""}>
                <i style={{ height: `${Math.max(3, v * 100)}%` }} />
                <b>{named(i).slice(0, 2)}</b>
              </span>
            ))}
          </div>
          <p className="mt-3 text-[15px] text-ivory-200">{week[weak]! >= 0.995 ? t("sky.perfect") : t("sky.weekday", { day: named(weak), n: Math.round(week[weak]! * 100), best: named(strong) })}</p>
        </>
      )}
    </div>
  );
}

/** The mantelpiece first: a candle a habit, lit once it is kept. Under it, the week of each and one looked at closely. */
export function HabitsPage() {
  const t = useT();
  const q = useHabits();
  const log = useDays();
  const [name, setName] = useState("");
  const [stat, setStat] = useState<RpgStat>("vitality");
  const [pick, setPick] = useState<string | null>(null);
  const create = useAction(actions.createHabit);
  const day = todayLocal();
  const list = q.data ?? [];
  const kept = list.filter((h) => h.completedDates.includes(day)).length;
  const one = list.find((h) => h.id === pick) ?? list[0];
  const close = useRef<HTMLElement>(null);
  const look = (h: HabitItem) => {
    setPick(h.id);
    // On a phone it is further down.
    requestAnimationFrame(() => close.current && close.current.getBoundingClientRect().top > innerHeight * 0.8 && close.current.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const form = (
    <form
      className="panel-quiet flex flex-wrap items-center gap-2 p-2 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_#858078]"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) create.mutate({ name: name.trim(), stat }, { onSuccess: () => setName("") });
      }}
    >
      <input className="h-11 min-w-[12rem] flex-1 basis-full bg-transparent px-2.5 text-[16px] placeholder:text-ivory-600 focus:outline-none sm:basis-0" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("habits.placeholder")} aria-label={t("habits.add")} maxLength={200} />
      <div className="flex gap-0.5" role="group" aria-label={t("focus.chooseStat")}>
        {STATS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={stat === s}
            onClick={() => setStat(s)}
            aria-label={t(`stat.${s}`)}
            title={t(`stat.${s}`)}
            className={`grid size-10 place-items-center rounded-key transition-colors ${stat === s ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:text-ivory-50"}`}
          >
            <StatGlyph stat={s} className="size-4" />
          </button>
        ))}
      </div>
      <button className="pill-red ml-auto h-10" disabled={!name.trim() || create.isPending}>
        {t("common.add")}
      </button>
    </form>
  );
  return (
    <>
      <PageHeader title={t("habits.title")} lead={t("habits.lead")} />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <ListSkeleton />
      ) : (
        <>
          <section aria-label={t("today.tonight")}>
            {list.length > 0 && (
              <p className="voice mb-5 text-[clamp(1.15rem,2vw,1.5rem)] text-ivory-50" aria-live="polite">
                {kept === list.length ? t("sky.candlesAll") : kept ? t("sky.candles", { n: kept, m: list.length }) : t("sky.candlesNone", { m: list.length })}
              </p>
            )}
            {list.length ? <Mantel list={list} big picked={one?.id} onPick={look} /> : <Unlit />}
          </section>
          {!list.length ? (
            <div className="mx-auto mt-8 max-w-2xl">{form}</div>
          ) : (
            <div className="mt-14 grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-14 lg:grid-cols-12">
              <section className="min-w-0 lg:col-span-7">
                <WeekHeader editable />
                <ul>
                  {list.map((h) => (
                    <HabitRow key={h.id} h={h} editable />
                  ))}
                </ul>
                <div className="mt-8">{form}</div>
              </section>
              {one && (
                <section ref={close} className="min-w-0 scroll-mt-28 lg:col-span-5" aria-label={one.name}>
                  <SectionTitle action={<span className="text-[13px] text-ivory-300">{t("sky.since", { d: fmtDayMonth(new Date(`${one.createdOn}T12:00`)) })}</span>}>{one.name}</SectionTitle>
                  <HalfYear h={one} log={log} />
                </section>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Nothing on the mantelpiece yet: three candles that were never lit. */
function Unlit() {
  const t = useT();
  return (
    <div className="mantel is-big is-empty">
      <svg viewBox="0 0 600 190" className="mx-auto block w-full max-w-2xl" aria-hidden="true">
        {[150, 300, 450].map((x, i) => {
          const h = [70, 112, 54][i]!;
          return (
            <g key={x} transform={`translate(${x} 176)`}>
              <path d={`M0 ${-h}c1-5-1-8 2-13`} fill="none" stroke="#8a8178" strokeWidth="2.400" strokeLinecap="round" />
              <path d={`M-19 0V${-h}h38V0z`} fill="#d8cfbc" stroke="#0e0e10" strokeWidth="1.400" />
              <path d={Array.from({ length: Math.floor(h / 3.6) }, (_, k) => `M18 ${-k * 3.6 - 2}h${-12 - (k % 3) * 2}`).join("")} stroke="#6f6656" />
              <path d="M-30-3h60l-7 9h-46z" fill="#3b3a41" stroke="#d9d2c3" />
            </g>
          );
        })}
      </svg>
      <span className="taper-ledge" />
      <p className="voice mx-auto max-w-[36ch] px-4 pt-7 text-center text-[1.25rem] text-ivory-100">{t("habits.empty")}</p>
    </div>
  );
}
