import type { DeadlineItem, RpgEvent, RpgStat } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { BossCard } from "../components/Bosses";
import { AddContract, ContractRow } from "../components/Contracts";
import { DeadlineRow, Runway } from "../components/Deadlines";
import { HabitRow, WeekHeader } from "../components/Habits";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { Radar } from "../components/Radar";
import { StatGlyph } from "../components/StatGlyph";
import { Empty, Field, LoadError, PageHeader, PlusIcon, SectionTitle, Skeleton, StatPicker, STATS } from "../components/ui";
import { useT } from "../i18n";
import { fmtDateTime, fmtShortDate, todayLocal } from "../lib/date";
import { NAV_GROUPS } from "../components/nav";
import { Dot } from "../components/Dot";
import { useBadges } from "../lib/badges";
import { actions, useAction, useBosses, useContracts, useDeadlines, useEvents, useHabits, useHistory, useRpg } from "../lib/queries";

function ListSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Contracts */
export function ContractsPage() {
  const t = useT();
  const q = useContracts();
  const history = useHistory();
  const open = q.data?.filter((c) => !c.completed) ?? [];
  const doneToday = q.data?.filter((c) => c.completed) ?? [];
  return (
    <>
      <PageHeader title={t("contracts.title")} lead={t("contracts.lead")} />
      <div className="grid gap-12 lg:grid-cols-12">
        <section className="lg:col-span-7">
          <AddContract autoFocus />
          {q.isError ? (
            <div className="mt-4">
              <LoadError onRetry={() => void q.refetch()} />
            </div>
          ) : q.isLoading ? (
            <div className="mt-4">
              <ListSkeleton />
            </div>
          ) : open.length === 0 ? (
            <p className="mt-5 text-sm text-ivory-500">{t("contracts.empty")}</p>
          ) : (
            <ul className="mt-2">
              {open.map((c) => (
                <ContractRow key={c.id} c={c} />
              ))}
            </ul>
          )}
          {doneToday.length > 0 && (
            <div className="mt-10">
              <SectionTitle>{t("contracts.doneToday")}</SectionTitle>
              <ul>
                {doneToday.map((c) => (
                  <ContractRow key={c.id} c={c} />
                ))}
              </ul>
            </div>
          )}
        </section>
        <section className="lg:col-span-5">
          <SectionTitle>{t("contracts.history")}</SectionTitle>
          {history.data && history.data.length > 0 ? (
            <ol className="space-y-0">
              {history.data.map((c) => (
                <li key={c.id} className="flex items-baseline gap-3 border-t border-ink-700/80 py-2.5 text-sm first:border-t-0">
                  <span className="num w-24 shrink-0 text-xs text-ivory-500">{c.completedAt ? fmtDateTime(c.completedAt) : ""}</span>
                  <span className="flex-1 text-ivory-200">{c.title}</span>
                  <StatGlyph stat={c.stat} className="size-3.5 text-ivory-500" />
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ivory-500">{t("contracts.historyEmpty")}</p>
          )}
        </section>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Deadlines */
function NewDeadline({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DeadlineItem["category"]>("academic");
  const [due, setDue] = useState("");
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
                className={`h-9 rounded-lg border text-sm ${category === c ? "border-crimson-500 bg-crimson-950 text-ivory-100" : "border-ink-600 text-ivory-400"}`}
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

export function DeadlinesPage() {
  const t = useT();
  const q = useDeadlines();
  const [adding, setAdding] = useState(false);
  const open = q.data?.filter((d) => !d.completed) ?? [];
  const done = q.data?.filter((d) => d.completed) ?? [];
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
      ) : open.length === 0 && done.length === 0 ? (
        <Empty
          action={
            <button className="pill-line" onClick={() => setAdding(true)}>
              {t("deadlines.add")}
            </button>
          }
        >
          {t("deadlines.empty")}
        </Empty>
      ) : (
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Runway items={open} span={30} />
            <ul className="mt-4">
              {open.map((d) => (
                <DeadlineRow key={d.id} d={d} />
              ))}
            </ul>
          </div>
          <div className="lg:col-span-4">
            <SectionTitle>{t("deadlines.done")}</SectionTitle>
            {done.length > 0 ? (
              <ul>
                {done.map((d) => (
                  <DeadlineRow key={d.id} d={d} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ivory-500">–</p>
            )}
          </div>
        </div>
      )}
      {adding && <NewDeadline onClose={() => setAdding(false)} />}
    </>
  );
}

/* ------------------------------------------------------------------ Bosses */
function NewBoss({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [steps, setSteps] = useState("");
  const [stat, setStat] = useState<RpgStat>("arcana");
  const [due, setDue] = useState("");
  const create = useAction(actions.createBoss);
  const lines = steps
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <Sheet title={t("bosses.add")} onClose={onClose} wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { title: title.trim(), stat, ...(due ? { dueAt: new Date(due).toISOString() } : {}), subtasks: lines.map((l) => ({ title: l })) },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label={t("bosses.name")}>
          <input
            className="field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("bosses.namePlaceholder")}
            required
            maxLength={200}
            autoFocus
          />
        </Field>
        <StatPicker value={stat} onChange={setStat} />
        <Field label={t("deadlines.due")} hint={t("common.optional")}>
          <input type="datetime-local" className="field num" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label={t("bosses.steps")}>
          <textarea
            className="field h-32 resize-y py-2 leading-relaxed"
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            placeholder={t("bosses.stepsPlaceholder")}
          />
        </Field>
        <button className="pill-red w-full" disabled={!title.trim() || create.isPending}>
          {t("bosses.add")}
        </button>
      </form>
    </Sheet>
  );
}

export function BossesPage() {
  const t = useT();
  const q = useBosses();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title={t("bosses.title")}
        lead={t("bosses.lead")}
        action={
          <button className="pill-red" onClick={() => setAdding(true)}>
            <PlusIcon />
            {t("bosses.add")}
          </button>
        }
      />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <ListSkeleton />
      ) : !q.data?.length ? (
        <Empty
          action={
            <button className="pill-line" onClick={() => setAdding(true)}>
              {t("bosses.add")}
            </button>
          }
        >
          {t("bosses.empty")}
        </Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data.map((b) => (
            <BossCard key={b.id} boss={b} />
          ))}
        </div>
      )}
      {adding && <NewBoss onClose={() => setAdding(false)} />}
    </>
  );
}

/* ------------------------------------------------------------------ Habits */
export function HabitsPage() {
  const t = useT();
  const q = useHabits();
  const [name, setName] = useState("");
  const [stat, setStat] = useState<RpgStat>("vitality");
  const create = useAction(actions.createHabit);
  return (
    <>
      <PageHeader title={t("habits.title")} lead={t("habits.lead")} />
      <div className="max-w-4xl">
        <form
          className="mb-8 flex flex-wrap items-center gap-2 rounded-xl border border-ink-700 bg-ink-950/60 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) create.mutate({ name: name.trim(), stat }, { onSuccess: () => setName("") });
          }}
        >
          <input
            className="h-10 min-w-[12rem] flex-1 bg-transparent px-2 text-[15px] placeholder:text-ivory-600 focus:outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("habits.placeholder")}
            aria-label={t("habits.add")}
            maxLength={200}
          />
          <div className="flex gap-1">
            {STATS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={stat === s}
                onClick={() => setStat(s)}
                aria-label={t(`stat.${s}`)}
                title={t(`stat.${s}`)}
                className={`grid h-8 w-9 place-items-center rounded ${stat === s ? "bg-ink-700 text-ivory-100" : "text-ivory-500 hover:text-ivory-100"}`}
              >
                <StatGlyph stat={s} className="size-3.5" />
              </button>
            ))}
          </div>
          <button className="pill-red h-9" disabled={!name.trim() || create.isPending}>
            {t("common.add")}
          </button>
        </form>
        {q.isError ? (
          <LoadError onRetry={() => void q.refetch()} />
        ) : q.isLoading ? (
          <ListSkeleton />
        ) : !q.data?.length ? (
          <Empty>{t("habits.empty")}</Empty>
        ) : (
          <>
            <WeekHeader editable />
            <ul>
              {q.data.map((h) => (
                <HabitRow key={h.id} h={h} editable />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ Grimoire */
interface EventGroup {
  key: string;
  stat: RpgStat;
  label: string;
  count: number;
  total: number;
}

/** Group by local day, then merge repeats of the same action (same source + label) within the day. */
function groupEvents(events: RpgEvent[], t: ReturnType<typeof useT>): Array<[string, EventGroup[]]> {
  const days = new Map<string, Map<string, EventGroup>>();
  for (const e of events) {
    const day = days.get(e.localDate) ?? new Map<string, EventGroup>();
    days.set(e.localDate, day);
    const key = `${e.source}|${e.label}|${e.stat}|${e.source === "focus" ? e.deltaXp : ""}`;
    const g = day.get(key) ?? { key, stat: e.stat, label: eventLabel(e, t), count: 0, total: 0 };
    g.count += 1;
    g.total += e.deltaXp;
    day.set(key, g);
  }
  return [...days.entries()].map(([d, m]) => [d, [...m.values()]]);
}

function dayHeading(day: string, t: ReturnType<typeof useT>): string {
  const today = todayLocal();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (day === today) return t("home.today");
  if (day === todayLocal(y)) return t("home.yesterday");
  return fmtShortDate(`${day}T12:00:00`);
}

function eventLabel(e: RpgEvent, t: ReturnType<typeof useT>): string {
  switch (e.source) {
    case "contract":
    case "habit":
    case "deadline":
    case "boss_hit":
    case "boss_defeated":
    case "card":
      return t(`event.${e.source}`, { label: e.label });
    case "focus":
      return e.label ? t("event.focusOn", { n: e.deltaXp, label: e.label }) : t("event.focus", { n: e.deltaXp });
    default:
      return e.label;
  }
}

const RANKS = [
  { rank: "Neophyte", at: 1 },
  { rank: "Watcher", at: 5 },
  { rank: "Archivist", at: 12 },
  { rank: "Nightblade", at: 25 },
  { rank: "Sovereign", at: 50 },
] as const;

export function GrimoirePage() {
  const t = useT();
  const rpg = useRpg();
  const events = useEvents();
  const p = rpg.data;
  return (
    <>
      <PageHeader title={t("grimoire.title")} lead={t("grimoire.lead")} />
      {rpg.isError ? (
        <LoadError onRetry={() => void rpg.refetch()} />
      ) : !p ? (
        <Skeleton className="h-72" />
      ) : (
        <div className="grid gap-12 lg:grid-cols-12">
          <section className="lg:col-span-5">
            <div className="flex flex-col items-center gap-8 rounded-xl border border-ink-700 bg-ink-900/80 px-6 py-8">
              <div className="text-center">
                <p className="display-wide text-[5.5rem]">{p.level}</p>
                <p className="title mt-2 text-lg text-ivory-200">{t(`rank.${p.rank}`)}</p>
              </div>
              <Radar stats={p.stats} className="w-full max-w-[300px]" />
              <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-4">
                {STATS.map((s) => (
                  <div key={s}>
                    <dt className="flex items-center gap-1.5 text-sm text-ivory-200">
                      <StatGlyph stat={s} className="size-3.5" /> {t(`stat.${s}`)}
                    </dt>
                    <dd className="mt-0.5 text-xs text-ivory-500">
                      <span className="num text-ivory-200">{p.stats[s]}</span> · {t(`stat.${s}.hint`)}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="mt-10">
              <SectionTitle>{t("grimoire.ranks")}</SectionTitle>
              <ol>
                {RANKS.map((r) => {
                  const reached = p.level >= r.at;
                  const current = p.rank === r.rank;
                  return (
                    <li key={r.rank} className="flex items-baseline justify-between border-t border-ink-700/80 py-2.5 first:border-t-0">
                      <span className={`title ${current ? "text-crimson-400" : reached ? "text-ivory-100" : "text-ivory-500"}`}>{t(`rank.${r.rank}`)}</span>
                      <span className="text-xs text-ivory-500">{t("grimoire.rankAt", { n: r.at })}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </section>
          <section className="lg:col-span-7">
            <SectionTitle>{t("grimoire.events")}</SectionTitle>
            {!events.data?.length ? (
              <p className="text-sm text-ivory-500">{t("grimoire.eventsEmpty")}</p>
            ) : (
              <div className="space-y-8">
                {groupEvents(events.data, t).map(([day, rows]) => (
                  <section key={day}>
                    <h3 className="mb-1 text-xs text-ivory-500">{dayHeading(day, t)}</h3>
                    <ol>
                      {rows.map((g) => (
                        <li key={g.key} className="flex items-center gap-3 border-t border-ink-700/80 py-2.5 first:border-t-0">
                          <StatGlyph stat={g.stat} className="size-4 shrink-0 text-ivory-500" />
                          <span className="min-w-0 flex-1 truncate text-sm text-ivory-200">
                            {g.label}
                            {g.count > 1 && <span className="num ml-2 text-xs text-ivory-500">×{g.count}</span>}
                          </span>
                          <span className={`num shrink-0 text-sm ${g.total > 0 ? "text-crimson-400" : "text-ivory-500"}`}>
                            {g.total > 0 ? "+" : ""}
                            {g.total}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ More (mobile) */
export function MorePage() {
  const t = useT();
  const rpg = useRpg();
  const habits = useHabits();
  const { nav } = useBadges(t as never);
  const today = todayLocal();
  const doneToday = habits.data?.filter((h) => h.completedDates.includes(today)).length ?? 0;
  const p = rpg.data;
  // The bottom bar already has these.
  const bar = ["/", "/contracts", "/timeline", "/courses"];
  const sub: Record<string, string | undefined> = {
    "/habits": habits.data ? `${doneToday} / ${habits.data.length}` : undefined,
    "/grimoire": p ? `${t("home.level", { n: p.level })} · ${t(`rank.${p.rank}`)}` : undefined,
  };
  return (
    <>
      <PageHeader title={t("nav.more")} />
      <div className="space-y-6">
        {NAV_GROUPS.map((g) => {
          const items = g.items.filter((n) => !bar.includes(n.path));
          if (!items.length) return null;
          return (
            <section key={g.id}>
              {g.label && <h2 className="mb-2 px-1 text-[13px] font-medium text-ivory-500">{t(g.label)}</h2>}
              <div className="divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-900/80">
                {items.map((n) => (
                  <Link key={n.path} href={n.path} className="flex items-center gap-4 p-4 active:bg-ink-850">
                    {n.path === "/grimoire" && p ? (
                      <Radar stats={p.stats} className="size-12 shrink-0" />
                    ) : (
                      <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-ink-800 text-ivory-200">
                        <Icon name={n.icon} className="size-6" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="title text-lg">{t(n.label)}</p>
                      {sub[n.path] && <p className="num mt-0.5 text-sm text-ivory-400">{sub[n.path]}</p>}
                    </div>
                    <Dot badge={nav[n.path]} />
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
        <Link href="/settings" className="flex h-14 items-center gap-4 px-4 text-[16px] text-ivory-200">
          <Icon name="settings" className="size-5 text-ivory-400" />
          {t("nav.settings")}
        </Link>
      </div>
    </>
  );
}
