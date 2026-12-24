import type { BudgetYear } from "@nocturne/shared";
import { Link, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { Empty, LoadError, PageHeader, SectionTitle, Segmented, Skeleton } from "../ui";
import { MonthsChart } from "./charts";
import { euro, fmtDay, fmtDayFull, fmtMonth, fmtPercent, operationsLink, useYear } from "./data";
import { BigMoney, Shop } from "./parts";

/** One year told in a page: what stayed, the heaviest and the lightest month, the shops, the firsts. */
export function YearPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const asked = Number(params.get("year"));
  const q = useYear(asked >= 2000 && asked <= 2100 ? asked : null);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const y = q.data;
  if (!y) return <Skeleton className="h-96" />;
  const years = [...y.years].sort((a, b) => a - b).slice(-6);
  return (
    <>
      <PageHeader
        title={t("budget.yearTitle", { year: y.year })}
        action={years.length > 1 ? <Segmented label={t("budget.yearPick")} value={String(y.year)} options={years.map((n) => [String(n), String(n)] as const)} onChange={(n) => setParams({ year: n }, { replace: true })} /> : undefined}
      />
      {!y.operations ? <Empty title={t("budget.yearEmpty")}>{t("budget.noOperationsLead")}</Empty> : <Story y={y} dim={q.isPlaceholderData} />}
    </>
  );
}

function Story({ y, dim }: { y: BudgetYear; dim: boolean }) {
  const t = useT();
  const kept = y.income - y.spent;
  const full = y.months.filter((m) => m.spent > 0 || m.income > 0);
  const done = y.partial ? full.slice(0, -1) : full;
  const heavy = done.length > 1 ? done.reduce((a, b) => (b.spent > a.spent ? b : a)) : null;
  const light = done.length > 1 ? done.reduce((a, b) => (b.spent < a.spent ? b : a)) : null;
  const gap = y.previous ? y.spent - y.previous.spent : 0;
  const top = Math.max(1, ...y.groups.map((g) => Math.max(g.cents, g.previous)));
  const span = { from: `${y.year}-01-01`, to: `${y.year}-12-31` };
  const facts: [string, string][] = [
    [y.operations.toLocaleString(), t("budget.factOps")],
    [String(y.quietDays), t("budget.factQuiet", { n: y.days })],
    [euro(Math.round(y.spent / Math.max(1, y.days)), { round: true }), t("budget.factDay")],
    ...(y.subscriptions ? [[euro(y.subscriptions, { round: true }), t("budget.factSubs")] as [string, string]] : []),
    ...(y.interest ? [[euro(y.interest, { round: true }), t("budget.factInterest")] as [string, string]] : []),
  ];
  return (
    <div className={`space-y-16 transition-opacity md:space-y-20 ${dim ? "opacity-60" : ""}`}>
      <section>
        <h2 className="text-[15px] text-ivory-300">{t(kept >= 0 ? (y.partial ? "budget.yearKeptSoFar" : "budget.yearKept") : "budget.yearLost")}</h2>
        <p className={`mt-2 ${kept < 0 ? "text-loss-500" : "text-ivory-50"}`}>
          <BigMoney cents={Math.abs(kept)} className="text-[clamp(4rem,14vw,9.5rem)]" />
        </p>
        <p className="voice mt-5 max-w-[50ch] text-[clamp(1.1rem,1.8vw,1.4rem)] text-ivory-300">
          {t("budget.yearInOut", { in: euro(y.income, { round: true }), out: euro(y.spent, { round: true }) })} {y.saved > 0 && t("budget.yearSaved", { amount: euro(y.saved, { round: true }) })} {y.previous && Math.abs(gap) > 5000 && t(gap > 0 ? "budget.yearMore" : "budget.yearLess", { amount: euro(Math.abs(gap), { round: true }), year: y.year - 1 })}
        </p>
      </section>
      <section>
        <SectionTitle>{t("budget.yearMonths")}</SectionTitle>
        {heavy && light && heavy !== light && (
          <p className="voice -mt-1 mb-6 max-w-[52ch] text-[17px] text-ivory-300">{t("budget.yearHeavy", { heavy: monthName(heavy.month), a: euro(heavy.spent, { round: true }), light: monthName(light.month), b: euro(light.spent, { round: true }) })}</p>
        )}
        <MonthsChart months={y.months} />
      </section>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-8 border-y border-ivory-100/[.09] py-8 sm:grid-cols-3 lg:grid-cols-5">
        {facts.map(([n, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="mt-1.5 text-[13px] leading-snug text-ivory-400">{label}</dt>
            <dd className="figure text-[2.4rem] text-ivory-50">{n}</dd>
          </div>
        ))}
      </dl>
      <section>
        <SectionTitle>{t("budget.yearWhere")}</SectionTitle>
        <ul>
          {y.groups.slice(0, 10).map((g) => (
            <li key={g.group} className="row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1.5 py-3 md:grid-cols-[13rem_minmax(0,1fr)_11rem]">
              <span className="truncate text-[15px] text-ivory-200">{g.group || t("budget.none")}</span>
              <span className="relative block h-3 max-md:col-span-2 max-md:row-start-2" aria-hidden="true">
                <span className="absolute inset-y-0 left-0 rounded-[2px] bg-ivory-200" style={{ width: `${(Math.max(0, g.cents) / top) * 100}%` }} />
                {g.previous > 0 && <span className="absolute -inset-y-1 w-0.5 bg-ivory-500 shadow-[0_0_0_2px_rgb(var(--ink-950))]" style={{ left: `calc(${(g.previous / top) * 100}% - 1px)` }} />}
              </span>
              <span className="num text-right text-[15px] text-ivory-50">
                {euro(g.cents, { round: true })} <span className="ml-1 inline-block w-11 text-[13px] text-ivory-500">{fmtPercent(g.cents / Math.max(1, y.spent))}</span>
              </span>
            </li>
          ))}
        </ul>
        {y.previous && y.groups.some((g) => g.previous) && <p className="mt-3 text-[13px] text-ivory-500">{t("budget.yearMark", { year: y.year - 1 })}</p>}
      </section>
      <div className="grid grid-cols-1 gap-x-16 gap-y-16 lg:grid-cols-2">
        <Shops title={t("budget.yearOften")} list={y.often} span={span} by="count" />
        <Shops title={t("budget.yearMost")} list={y.most} span={span} by="cents" />
      </div>
      <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-2">
        {(y.topDay || y.biggest) && (
          <section>
            <SectionTitle>{t("budget.yearPeaks")}</SectionTitle>
            <ul className="text-[15px] leading-relaxed text-ivory-300">
              {y.topDay && (
                <li className="row py-3.5">
                  <Link href={operationsLink({ from: y.topDay.date, to: y.topDay.date })} className="hover:text-ivory-50">
                    {t("budget.yearTopDay", { date: fmtDayFull(y.topDay.date), amount: euro(y.topDay.cents, { round: true }), shops: y.topDay.labels.join(", ") })}
                  </Link>
                </li>
              )}
              {y.biggest && (
                <li className="row flex items-center gap-4 py-3.5">
                  <Shop brand={y.biggest.brand} label={y.biggest.label} size={32} />
                  {t("budget.yearBiggest", { shop: y.biggest.label, amount: euro(y.biggest.cents, { round: true }), date: fmtDay(y.biggest.date) })}
                </li>
              )}
              <li className="row py-3.5">{t(y.worth.to >= y.worth.from ? "budget.yearWorthUp" : "budget.yearWorthDown", { from: euro(y.worth.from, { round: true }), to: euro(y.worth.to, { round: true }) })}</li>
            </ul>
          </section>
        )}
        {y.firsts.length > 0 && (
          <section>
            <SectionTitle>{t("budget.yearFirsts")}</SectionTitle>
            <ul>
              {y.firsts.slice(0, 6).map((f) => (
                <li key={f.label + f.date} className="row flex min-h-12 items-center gap-4 py-2 text-[15px]">
                  <Shop brand={f.brand} label={f.label} size={28} />
                  <span className="min-w-0 flex-1 truncate text-ivory-200">{f.label}</span>
                  <span className="text-[13px] text-ivory-500">{fmtDay(f.date)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
const monthName = (m: string) => fmtMonth(m).replace(/ \d{4}$/, "");

function Shops({ title, list, span, by }: { title: string; list: BudgetYear["often"]; span: { from: string; to: string }; by: "count" | "cents" }) {
  const t = useT();
  if (!list.length) return null;
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <ol>
        {list.slice(0, 6).map((s) => (
          <li key={s.label} className="row">
            <Link href={operationsLink({ q: s.label, ...span })} className="group flex min-h-14 items-center gap-4 py-2">
              <Shop brand={s.brand} label={s.label} size={32} />
              <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-200 group-hover:text-ivory-50">{s.label}</span>
              <span className="num text-right text-[15px] text-ivory-50">
                {by === "count" ? t("budget.timesN", { n: s.count }) : euro(s.cents, { round: true })}
                <span className="block text-[13px] text-ivory-500">{by === "count" ? euro(s.cents, { round: true }) : t("budget.timesN", { n: s.count })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
