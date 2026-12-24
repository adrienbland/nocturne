import type { DaysLog, DeadlineItem, HabitItem, RpgStat } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Heat } from "../components/charts";
import { AddContract, ContractRow } from "../components/Contracts";
import { DeadlineRow, Runway } from "../components/Deadlines";
import { HabitRow, WeekHeader } from "../components/Habits";
import { MonthWall } from "../components/home/MonthWall";
import { Sheet } from "../components/Overlay";
import { center, tell } from "../components/realm/moments";
import { StatGlyph } from "../components/StatGlyph";
import { Empty, Field, FlipList, LoadError, PageHeader, PlusIcon, SectionTitle, StatPicker, STATS } from "../components/ui";
import { SealMark, WaxSeal } from "../components/WaxSeal";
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
      <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-14 lg:grid-cols-12">
        <section className="paper -mx-2 px-5 pb-9 pt-7 sm:mx-0 sm:px-9 lg:col-span-7" aria-label={t("today.roll")}>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <h2 className="title text-[clamp(1.4rem,2.4vw,1.9rem)] leading-tight">
              <span className="capitalize-first inline-block">{fmtWeekday(now)}</span> {fmtDayMonth(now)}
            </h2>
            <Seals done={doneToday.length} total={open.length + doneToday.length} />
          </div>
          <AddContract autoFocus={wideEnough()} />
          {q.isError ? (
            <div className="mt-4">
              <LoadError onRetry={() => void q.refetch()} />
            </div>
          ) : q.isLoading ? (
            <div className="mt-4">
              <ListSkeleton />
            </div>
          ) : (
            open.length === 0 && <p className="voice py-9 text-[19px] text-ivory-300">{doneToday.length ? t("contracts.sealAll") : t("contracts.empty")}</p>
          )}
          {open.length > 0 && (
            <FlipList className="mt-3">
              {open.map((c) => (
                <ContractRow key={c.id} c={c} />
              ))}
            </FlipList>
          )}
          {doneToday.length > 0 && (
            <div className="mt-9">
              <h3 className="title mb-1 text-[17px] text-ivory-300">{t("contracts.doneToday")}</h3>
              <FlipList>
                {doneToday.map((c) => (
                  <ContractRow key={c.id} c={c} />
                ))}
              </FlipList>
            </div>
          )}
        </section>
        <div className="space-y-12 lg:col-span-5">
          <section>
            <SectionTitle action={<span className="num text-[13px] text-ivory-400">{t("today.sum", { n: total })}</span>}>{t("today.half")}</SectionTitle>
            <Heat
              className="mt-5"
              days={days}
              locale={loc}
              label={t("today.keptDays")}
              say={(v, day) => [v ? t("today.keptN", { n: v }) : t("today.none"), log?.focus[day] && t("today.focusN", { n: log.focus[day] })].filter(Boolean).join(", ")}
            />
          </section>
          <section>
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
          {open.length > 0 && <Runway items={open} span={30} tall />}
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-12">
            <div className="space-y-10 lg:col-span-7">
              {open.length === 0 && (
                <Empty
                  action={
                    <button className="pill-line" onClick={() => setAdding(true)}>
                      {t("deadlines.add")}
                    </button>
                  }
                >
                  {t(done.length ? "deadlines.allDone" : "deadlines.empty")}
                </Empty>
              )}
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
            <div className="space-y-12 lg:col-span-5">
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
/** Six months of one habit; a day that was forgotten can be ticked from here. */
function HalfYear({ h, log }: { h: HabitItem; log: DaysLog | undefined }) {
  const t = useT();
  const loc = useLoc();
  const tick = useAction((date: string) => actions.logHabit(h.id, date));
  const { days, best, rate } = useMemo(() => {
    const held = new Set([...(log?.habits[h.id] ?? []), ...h.completedDates]);
    const first = [h.createdOn, ...held].sort()[0]!;
    const days = lastDays().map((day) => ({ day, v: held.has(day) ? 1 : day < first ? null : 0 }));
    let run = 0;
    let best = 0;
    for (const d of days) best = Math.max(best, (run = d.v ? run + 1 : 0));
    const asked = days.filter((d) => d.v !== null).length;
    return { days, best, rate: asked ? Math.round((days.filter((d) => d.v).length / asked) * 100) : 0 };
  }, [log, h]);
  return (
    <div className="pb-7 pt-1">
      <Heat days={days} max={1} locale={loc} label={`${h.name}, ${t("today.half")}`} say={(v) => t(v ? "today.held" : "today.missed")} onPick={(day) => !tick.isPending && tick.mutate(day)} />
      {best > 0 && <p className="num mt-2 text-[13px] text-ivory-400">
        {t("today.rate", { n: rate })}, {t("today.best", { n: best })}
      </p>}
    </div>
  );
}

/** Tonight's sheet to tick, then each habit with its week and its half-year. */
export function HabitsPage() {
  const t = useT();
  const q = useHabits();
  const log = useDays();
  const [name, setName] = useState("");
  const [stat, setStat] = useState<RpgStat>("vitality");
  const create = useAction(actions.createHabit);
  const tick = useAction((id: string) => actions.logHabit(id, todayLocal()));
  const day = todayLocal();
  const held = (h: HabitItem) => h.completedDates.includes(day);
  const list = q.data ?? [];
  const kept = list.filter(held).length;
  return (
    <>
      <PageHeader title={t("habits.title")} lead={t("habits.lead")} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-14 gap-y-12 lg:grid-cols-12">
        <div className="space-y-8 lg:sticky lg:top-24 lg:col-span-4">
          {list.length > 0 && (
            <section className="paper px-6 pb-7 pt-7" aria-label={t("today.tonight")}>
              <h2 className="title text-[1.6rem] leading-none">{t("today.tonight")}</h2>
              <p className="mt-2.5 text-[14.5px] text-ivory-400">{kept === list.length ? t("today.tonightAll") : t("today.tonightN", { n: kept, m: list.length })}</p>
              <ul className="mt-4">
                {list.map((h) => (
                  <li key={h.id} className="row flex min-h-[3.4rem] items-center gap-3.5 py-1.5">
                    <WaxSeal stat={h.stat} checked={held(h)} disabled={tick.isPending} onToggle={() => tick.mutate(h.id)} label={h.name} />
                    <span className={`min-w-0 flex-1 text-[16.5px] leading-snug [overflow-wrap:anywhere] ${held(h) ? "text-ivory-500 line-through decoration-crimson-700 decoration-2" : "font-semibold"}`}>{h.name}</span>
                    {h.streak > 0 && (
                      <span className="figure shrink-0 text-xl text-crimson-500">
                        {h.streak} <span className="text-[13px]">{t("deadlines.daysShort")}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        <form
          className="panel-quiet flex flex-wrap items-center gap-2 p-2 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_#858078]"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate({ name: name.trim(), stat }, { onSuccess: () => setName("") });
          }}
        >
          <input
            className="h-11 min-w-[12rem] flex-1 basis-full bg-transparent px-2.5 text-[16px] placeholder:text-ivory-600 focus:outline-none sm:basis-0"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("habits.placeholder")}
            aria-label={t("habits.add")}
            maxLength={200}
          />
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
        </div>
        <section className="min-w-0 lg:col-span-8">
          {q.isError ? (
            <LoadError onRetry={() => void q.refetch()} />
          ) : q.isLoading ? (
            <ListSkeleton />
          ) : !list.length ? (
            <Empty>{t("habits.empty")}</Empty>
          ) : (
            <>
              <WeekHeader editable />
              <div className="divide-y-0">
                {list.map((h) => (
                  <div key={h.id} className="row">
                    <ul>
                      <HabitRow h={h} editable />
                    </ul>
                    <HalfYear h={h} log={log} />
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
