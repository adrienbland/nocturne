import type { BudgetCalendarItem, BudgetMonthAhead, BudgetOverview } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { LoadError, SectionTitle, Skeleton } from "../ui";
import { AlreadyPaid } from "./Calendar";
import { addMonth, euro, fmtDay, fmtMonth, linkClass, monthEnd, operationsLink, send, thisMonth, useAhead, useBudgetAction, useRecurring, useSettings } from "./data";
import { Shop, useCategoryName } from "./parts";
import { Months } from "./vault/Drawn";

const whole = (c: number) => euro(c, { round: true });

/** A month opened: any of the last twelve as it was, or one of the next eleven as it should be. */
export function MonthByMonth({ o }: { o: BudgetOverview }) {
  const t = useT();
  const ahead = useAhead().data;
  const now = thisMonth();
  const [month, setMonth] = useState(now);
  const known = o.months.filter((m) => m.income || m.spent);
  const first = known[0]?.month ?? now;
  const was = o.months.find((m) => m.month === month);
  // Seven months behind, five ahead: enough to compare, few enough to be read.
  const from = month < addMonth(now, -6) ? 0 : 5;
  const bars = [...o.months.slice(from), ...(ahead ?? []).slice(1, 6).map((m) => ({ month: m.month, income: m.income, spent: m.regular + m.everyday }))];
  return (
    <section>
      <SectionTitle
        action={
          <Link href="/budget/reports" className={linkClass}>
            {t("budget.reports")}
          </Link>
        }
      >
        {t("budget.mTitle")}
      </SectionTitle>
      <div className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="panel-quiet flex items-center rounded-[7px] p-[3px]">
          <button className="pill-ghost size-11 justify-center !px-0" disabled={month <= first} onClick={() => setMonth(addMonth(month, -1))} aria-label={t("budget.mBefore")}>
            <Icon name="back" className="size-[18px]" />
          </button>
          <h3 className="title min-w-[10rem] text-center text-[19px] text-ivory-50 first-letter:uppercase" aria-live="polite">
            {fmtMonth(month)}
          </h3>
          <button className="pill-ghost size-11 justify-center !px-0" disabled={month >= addMonth(now, 11)} onClick={() => setMonth(addMonth(month, 1))} aria-label={t("budget.mAfter")}>
            <Icon name="back" className="size-[18px] rotate-180" />
          </button>
        </div>
        {month > now && <span className="text-[15px] text-ivory-300">{t("budget.mForecast")}</span>}
        {month !== now && (
          <button className={linkClass} onClick={() => setMonth(now)}>
            {t("budget.mBack")}
          </button>
        )}
      </div>
      {month >= now ? <Ahead month={month} done={month === now ? was : undefined} /> : <Behind m={was ?? { month, income: 0, spent: 0 }} />}
      <div className="mt-12">
        <Months months={bars} picked={month} onPick={setMonth} />
        <p className="mt-3 text-[14px] text-ivory-300">{t("budget.mLegend")}</p>
      </div>
    </section>
  );
}

function Figure({ label, cents, note, tone = "text-ivory-50" }: { label: string; cents: number; note?: ReactNode; tone?: string }) {
  return (
    <div className="panel px-5 py-5 md:px-6">
      <dt className="text-[15px] font-medium text-ivory-200">{label}</dt>
      <dd className={`figure mt-1.5 text-[clamp(2.5rem,4.2vw,3.4rem)] leading-none ${tone}`}>{whole(cents)}</dd>
      {note && <dd className="mt-3 text-[15px] leading-snug text-ivory-300">{note}</dd>}
    </div>
  );
}

/** A month that is over. */
function Behind({ m }: { m: BudgetOverview["months"][number] }) {
  const t = useT();
  const gap = m.income - m.spent;
  const span = { from: `${m.month}-01`, to: monthEnd(m.month) };
  return (
    <>
      <dl className="grid gap-3 md:grid-cols-3 md:gap-4">
        <Figure label={t("budget.mIn")} cents={m.income} />
        <Figure label={t("budget.mOut")} cents={m.spent} />
        <Figure label={t(gap >= 0 ? "budget.mKept" : "budget.mOver")} cents={Math.abs(gap)} tone={gap >= 0 ? "text-sage-400" : "text-ember-400"} />
      </dl>
      <p className="mt-5 flex flex-wrap gap-x-6 gap-y-3">
        <Link href={operationsLink(span)} className={linkClass}>
          {t("budget.mOps")}
        </Link>
        <Link href={`/budget/reports?span=month&at=${m.month}`} className={linkClass}>
          {t("budget.mReport")}
        </Link>
      </p>
    </>
  );
}

/** A month to come, or what is left of this one: what it brings, what it takes, what should remain. */
export function Ahead({ month, done }: { month: string; /** What already came in and went out. */ done?: { income: number; spent: number } }) {
  const t = useT();
  const q = useAhead();
  const m = q.data?.find((x) => x.month === month);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!m) return q.isPending ? <Skeleton className="h-64" /> : null;
  const parts = { regular: whole(m.regular), everyday: whole(m.everyday) };
  return (
    <>
      <dl className="grid gap-3 md:grid-cols-3 md:gap-4">
        <Figure label={t(done ? "budget.mIn" : "budget.mInSoon")} cents={done ? done.income : m.income} note={done && (m.income ? t("budget.mMoreIn", { amount: whole(m.income) }) : t("budget.mNoMore"))} />
        <Figure label={t(done ? "budget.mOut" : "budget.mOutSoon")} cents={done ? done.spent : m.regular + m.everyday} note={t(done ? "budget.mMoreOut" : "budget.mOutParts", parts)} />
        <Figure label={t("budget.mEnd", { date: fmtDay(monthEnd(month)) })} cents={m.end} tone={m.end < 0 ? "text-loss-500" : "text-ivory-50"} note={m.low.cents < m.end && <span className={m.low.cents < 0 ? "text-ember-400" : ""}>{t("budget.mLow", { amount: whole(m.low.cents), date: fmtDay(m.low.date) })}</span>} />
      </dl>
      <p className="mt-4 max-w-[80ch] text-[15px] leading-relaxed text-ivory-300">{t("budget.mNote")}</p>
      <Payments m={m} now={month === thisMonth()} />
      <Habits m={m} />
    </>
  );
}

/** What everyday spending is made of, so that sum is not taken on trust. */
function Habits({ m }: { m: BudgetMonthAhead }) {
  const t = useT();
  const { name } = useCategoryName();
  const out = useSettings().data?.leftOut ?? [];
  const set = useBudgetAction((leftOut: string[]) => send("PUT", "/settings", { leftOut }));
  if (!m.habits.length && !out.length) return null;
  return (
    <div className="mt-10">
      <h4 className="title text-[17px] text-ivory-50">{t("budget.mHabits", { amount: whole(m.everyday) })}</h4>
      <p className="mb-2 mt-1 max-w-[80ch] text-[15px] text-ivory-300">{t("budget.mHabitsLead")}</p>
      <ul className="gap-x-14 lg:columns-2">
        {m.habits.map((h) => (
          <li key={h.categoryId ?? ""} className="row flex min-h-[3rem] break-inside-avoid items-center gap-3 py-1.5 text-[16px]">
            <span className="min-w-0 flex-1 truncate text-ivory-100">{name(h.categoryId)}</span>
            {h.categoryId && !h.envelope && (
              <button className="pill-ghost text-ivory-400" disabled={set.isPending} onClick={() => set.mutate([...out, h.categoryId!])} aria-label={`${t("budget.mLeave")} : ${name(h.categoryId)}`}>
                {t("budget.mLeave")}
              </button>
            )}
            <span className="num w-14 shrink-0 text-right text-ivory-50">{whole(h.cents)}</span>
          </li>
        ))}
      </ul>
      {out.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-ivory-300">
          {t("budget.mLeft")}
          {out.map((id) => (
            <span key={id} className="inline-flex items-center gap-2">
              <span className="text-ivory-100">{name(id)}</span>
              <button className={linkClass} disabled={set.isPending} onClick={() => set.mutate(out.filter((x) => x !== id))} aria-label={`${t("budget.mCount")} : ${name(id)}`}>
                {t("budget.mCount")}
              </button>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

function Payments({ m, now }: { m: BudgetMonthAhead; now: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const brands = new Map(useRecurring().data?.map((r) => [r.id, r.brand]));
  const wait = m.items.filter((i) => !i.paid);
  const passed = m.items.filter((i) => i.paid);
  if (!m.items.length) return null;
  const list = (items: BudgetCalendarItem[]) => (
    <ul className="gap-x-14 lg:columns-2">
      {items.map((x, i) => (
        <li key={`${x.id}${x.date}${i}`} className="row flex min-h-[3.25rem] break-inside-avoid items-center gap-3 py-1.5 text-[16px]">
          <span className="num w-7 shrink-0 text-right text-[15px] text-ivory-300">{Number(x.date.slice(8))}</span>
          <Shop brand={brands.get(x.id) ?? null} label={x.label} size={28} />
          <span className="min-w-0 flex-1 truncate text-ivory-100">{x.label}</span>
          <AlreadyPaid x={x} />
          <span className={`num shrink-0 ${x.cents > 0 ? "text-sage-400" : "text-ivory-50"}`}>{euro(x.cents, { sign: true })}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mt-9">
      <h4 className="title mb-2 text-[17px] text-ivory-50">{t(now ? "budget.mToCome" : "budget.mPlanned")}</h4>
      {wait.length ? list(wait) : <p className="text-[16px] text-ivory-200">{t("budget.mAllPaid")}</p>}
      {passed.length > 0 && (
        <>
          <button className={`${linkClass} mt-5`} aria-expanded={open} onClick={() => setOpen(!open)}>
            {t("budget.mPassed", { n: passed.length })}
          </button>
          {open && <div className="mt-3">{list(passed)}</div>}
        </>
      )}
    </div>
  );
}
