import { Link } from "wouter";
import { AttentionList } from "../components/Attention";
import { BossCard } from "../components/Bosses";
import { AddContract, ContractRow } from "../components/Contracts";
import { DeadlineRow, Runway } from "../components/Deadlines";
import { FocusPanel } from "../components/Focus";
import { HabitRow, WeekHeader } from "../components/Habits";
import { Extracts } from "../components/home/Extracts";
import { Decree } from "../components/home/Decree";
import { Hero, State } from "../components/home/Hero";
import { comingUp } from "../components/home/next";
import { DayRule, NextUp } from "../components/home/Now";
import { TodayReview } from "../components/Revision";
import { Empty, FlipList, LoadError, SectionTitle, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { todayLocal } from "../lib/date";
import { useExams, useToday } from "../lib/queries";
import { mergeBlocks, seanceBlocks, useTimetable } from "../lib/school";

function SeeAll({ href }: { href: string }) {
  const t = useT();
  return (
    <Link href={href} className="link">
      {t("common.seeAll")}
    </Link>
  );
}

export function Home() {
  const t = useT();
  const { data: d, isLoading, isError, refetch } = useToday();
  const tt = useTimetable();
  const exams = useExams().data;

  if (isError) return <LoadError onRetry={() => void refetch()} />;
  if (isLoading || !d)
    return (
      <div className="space-y-10">
        <Hero />
        <Skeleton className="h-7 max-w-md" />
        <div className="grid gap-8 lg:grid-cols-12">
          <Skeleton className="h-52 lg:col-span-7" />
          <Skeleton className="h-52 lg:col-span-5" />
        </div>
      </div>
    );

  const openDeadlines = d.deadlines.filter((x) => !x.completed);
  const open = d.contracts.filter((c) => !c.completed).length;
  const blocks = mergeBlocks(d.dayBlocks, seanceBlocks(tt.data?.seances, todayLocal()));
  return (
    <div className="space-y-14 md:space-y-20">
      <Hero />
      <div className="space-y-6 !mt-0 md:space-y-7">
        <State d={d} blocks={blocks} />
        <div className="grid gap-x-12 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Decree d={d} />
          </div>
          <div className="lg:col-span-4 lg:pt-2">
            <NextUp list={comingUp(d.dayBlocks, tt.data?.seances, exams, d.deadlines)} />
          </div>
        </div>
        <AttentionList />
      </div>
      <DayRule blocks={blocks} />

      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-12">
        <section aria-labelledby="h-contracts" className="lg:col-span-7">
          <SectionTitle action={<SeeAll href="/contracts" />}>
            <span id="h-contracts" className="inline-flex items-baseline gap-2.5">
              {t("contracts.title")}
              {open > 0 && <span className="figure text-lg text-ivory-400">{open}</span>}
            </span>
          </SectionTitle>
          <AddContract />
          {d.contracts.length === 0 ? (
            <div className="mt-6">
              <Empty compact>{t("contracts.empty")}</Empty>
            </div>
          ) : (
            <FlipList className="mt-3">
              {d.contracts.map((c) => (
                <ContractRow key={c.id} c={c} />
              ))}
            </FlipList>
          )}
        </section>

        <div className="space-y-14 lg:col-span-5">
          <section aria-labelledby="h-focus">
            <SectionTitle action={<span className="text-[13px] text-ivory-400">{t("focus.today", { n: d.focus.minutesToday })}</span>}>
              <span id="h-focus">{t("focus.title")}</span>
            </SectionTitle>
            <div className="panel p-4 sm:p-5">
              <FocusPanel />
            </div>
          </section>

          <section aria-labelledby="h-habits">
            <SectionTitle action={<SeeAll href="/habits" />}>
              <span id="h-habits">{t("habits.title")}</span>
            </SectionTitle>
            {d.habits.length === 0 ? (
              <Empty
                compact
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
        </div>
      </div>

      <Extracts />

      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-12">
        <section aria-labelledby="h-deadlines" className="lg:col-span-7">
          <SectionTitle action={<SeeAll href="/deadlines" />}>
            <span id="h-deadlines">{t("deadlines.title")}</span>
          </SectionTitle>
          {openDeadlines.length === 0 ? (
            <Empty
              compact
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
              <FlipList className="mt-3">
                {openDeadlines.slice(0, 5).map((x) => (
                  <DeadlineRow key={x.id} d={x} />
                ))}
              </FlipList>
            </>
          )}
        </section>

        <div className="space-y-14 lg:col-span-5">
          <TodayReview />
          {d.bosses.length > 0 && (
            <section aria-labelledby="h-bosses">
              <SectionTitle action={<SeeAll href="/bosses" />}>
                <span id="h-bosses">{t("bosses.title")}</span>
              </SectionTitle>
              <div className="space-y-4">
                {d.bosses.slice(0, 2).map((b) => (
                  <BossCard key={b.id} boss={b} compact />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
