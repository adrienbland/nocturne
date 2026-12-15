import { TodayReview } from "../components/Revision";
import type { TodaySummary } from "@nocturne/shared";
import { Link } from "wouter";
import { BossCard } from "../components/Bosses";
import { AddContract, ContractRow } from "../components/Contracts";
import { DeadlineRow, Runway } from "../components/Deadlines";
import { DayTimeline } from "../components/Drawers";
import { mergeBlocks, seanceBlocks, useTimetable } from "../lib/school";
import { todayLocal } from "../lib/date";
import { FocusPanel } from "../components/Focus";
import { HabitRow, WeekHeader } from "../components/Habits";
import { MoonRing } from "../components/MoonRing";
import { Empty, LoadError, SectionTitle, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { daysUntil, fmtDayMonth, fmtWeekday, relativeDays } from "../lib/date";
import { moonPhase, moonPhaseName } from "../lib/moon";
import { usePrefs } from "../lib/prefs";
import { useToday } from "../lib/queries";
import { setUi, useMinWidth } from "../lib/ui";
import { AttentionList } from "../components/Attention";
import { Dot } from "../components/Dot";
import { useBadges } from "../lib/badges";

function SeeAll({ href }: { href: string }) {
  const t = useT();
  return (
    <Link href={href} className="text-sm text-ivory-400 underline-offset-4 hover:text-ivory-100 hover:underline">
      {t("common.seeAll")}
    </Link>
  );
}

/** The state of the night in one sentence: what's open and what's coming. */
function stateSentence(d: TodaySummary, t: ReturnType<typeof useT>): string {
  const open = d.contracts.filter((c) => !c.completed).length;
  const parts = [open === 0 ? t("home.state.clear") : t(open === 1 ? "home.state.open" : "home.state.openMany", { n: open }) + "."];
  const next = d.deadlines.find((x) => !x.completed);
  if (next) {
    const days = daysUntil(next.dueAt);
    if (days <= 14) parts.push(t("home.state.next", { title: next.title, when: relativeDays(days) }) + ".");
  }
  return parts.join(" ");
}

function Hero({ d }: { d: TodaySummary }) {
  const t = useT();
  const { bloodmoon } = usePrefs();
  const now = new Date();
  const p = d.profile;
  const progress = p.essence / p.nextLevelEssence;
  return (
    <section className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-12">
      <div className="min-w-0">
        <p className="title text-lg capitalize text-ivory-400">{fmtWeekday(now)}</p>
        <h1 className="display-wide mt-2 text-[clamp(3rem,9vw,7rem)] uppercase !leading-[1.02]">{fmtDayMonth(now)}</h1>
        <p className="mt-5 max-w-[34ch] text-[clamp(1.15rem,2.2vw,1.5rem)] leading-snug text-ivory-100" style={{ textWrap: "balance" }}>
          {stateSentence(d, t)}
        </p>
      </div>
      <div className="flex items-center gap-5 md:flex-col md:items-center md:gap-3">
        <MoonRing
          progress={progress}
          className="size-28 sm:size-36 md:size-[200px]"
          bloodmoon={bloodmoon}
          label={`${t("home.level", { n: p.level })}, ${t(`moon.${moonPhaseName(moonPhase())}`)}`}
        />
        <div className="md:text-center">
          <p className="title text-lg sm:text-xl">
            {t("home.level", { n: p.level })} <span className="text-ivory-400">{t(`rank.${p.rank}`)}</span>
          </p>
          <p className="mt-1 text-sm text-ivory-400">{t("home.toNext", { n: p.nextLevelEssence - p.essence, level: p.level + 1 })}</p>
          <p className={`mt-0.5 text-sm ${p.streakDays > 0 ? "text-crimson-400" : "text-ivory-500"}`}>
            {p.streakDays === 0 ? t("home.streakNone") : t(p.streakDays === 1 ? "home.streak" : "home.streakMany", { n: p.streakDays })}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Home() {
  const t = useT();
  const { data: d, isLoading, isError, refetch } = useToday();
  const wide = useMinWidth(1024);
  const { nav } = useBadges(t as never);
  const tt = useTimetable();

  if (isError) return <LoadError onRetry={() => void refetch()} />;
  if (isLoading || !d)
    return (
      <div className="space-y-10">
        <Skeleton className="h-56" />
        <div className="grid gap-8 lg:grid-cols-12">
          <Skeleton className="h-80 lg:col-span-7" />
          <Skeleton className="h-80 lg:col-span-5" />
        </div>
      </div>
    );

  const openDeadlines = d.deadlines.filter((x) => !x.completed);
  const dayBlocks = mergeBlocks(d.dayBlocks, seanceBlocks(tt.data?.seances, todayLocal()));
  const focus = (
    <section aria-labelledby="h-focus">
      <SectionTitle action={<span className="text-xs text-ivory-500">{t("focus.today", { n: d.focus.minutesToday })}</span>}>
        <span id="h-focus">{t("focus.title")}</span>
      </SectionTitle>
      <div className="rounded-xl border border-ink-700 bg-ink-900/80 p-4 sm:p-5">
        <FocusPanel />
      </div>
    </section>
  );
  return (
    <div className="space-y-12 md:space-y-16">
      <Hero d={d} />
      <AttentionList />
      <TodayReview />
      {!wide && focus}

      <div className="grid gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="space-y-12 lg:col-span-7">
          <section aria-labelledby="h-contracts">
            <SectionTitle action={<SeeAll href="/contracts" />}>
              <span id="h-contracts" className="inline-flex items-center gap-2">
                {t("contracts.title")}
                <Dot badge={nav["/contracts"]} count={false} />
              </span>
            </SectionTitle>
            <AddContract />
            {d.contracts.length === 0 ? (
              <p className="mt-4 text-sm text-ivory-500">{t("contracts.empty")}</p>
            ) : (
              <ul className="mt-2">
                {d.contracts.map((c) => (
                  <ContractRow key={c.id} c={c} />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="h-deadlines">
            <SectionTitle action={<SeeAll href="/deadlines" />}>
              <span id="h-deadlines" className="inline-flex items-center gap-2">
                {t("deadlines.title")}
                <Dot badge={nav["/deadlines"]} count={false} />
              </span>
            </SectionTitle>
            {openDeadlines.length === 0 ? (
              <Empty
                action={
                  <Link href="/deadlines" className="pill-line">
                    {t("deadlines.add")}
                  </Link>
                }
              >
                {t("deadlines.empty")}
              </Empty>
            ) : (
              <>
                <Runway items={d.deadlines} />
                <ul className="mt-2">
                  {openDeadlines.slice(0, 5).map((x) => (
                    <DeadlineRow key={x.id} d={x} />
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>

        <div className="space-y-12 lg:col-span-5">
          {wide && focus}

          {d.bosses.length > 0 && (
            <section aria-labelledby="h-bosses">
              <SectionTitle action={<SeeAll href="/bosses" />}>
                <span id="h-bosses">{t("bosses.title")}</span>
              </SectionTitle>
              <div className="space-y-3">
                {d.bosses.slice(0, 2).map((b) => (
                  <BossCard key={b.id} boss={b} compact />
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="h-habits">
            <SectionTitle action={<SeeAll href="/habits" />}>
              <span id="h-habits">{t("habits.title")}</span>
            </SectionTitle>
            {d.habits.length === 0 ? (
              <Empty
                action={
                  <Link href="/habits" className="pill-line">
                    {t("habits.add")}
                  </Link>
                }
              >
                {t("habits.empty")}
              </Empty>
            ) : (
              <>
                <WeekHeader />
                <ul>
                  {d.habits.map((h) => (
                    <HabitRow key={h.id} h={h} />
                  ))}
                </ul>
              </>
            )}
          </section>

          <section aria-labelledby="h-day">
            <SectionTitle
              action={
                <button className="text-sm text-ivory-400 underline-offset-4 hover:text-ivory-100 hover:underline" onClick={() => setUi({ day: true })}>
                  {t("common.edit")}
                </button>
              }
            >
              <span id="h-day">{t("day.title")}</span>
            </SectionTitle>
            {dayBlocks.length === 0 ? <p className="text-sm text-ivory-500">{t("day.empty")}</p> : <DayTimeline blocks={dayBlocks} compact />}
          </section>
        </div>
      </div>
    </div>
  );
}
