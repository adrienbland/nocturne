import type { BudgetReport, BudgetReportRow } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { LoadError, PageHeader, SectionTitle, Segmented, Skeleton } from "../ui";
import { addMonth, euro, fmtDay, fmtMonth, fmtPercent, linkClass, monthEnd, operationsLink, thisMonth, useAccounts, useFlow, useInsights, useReport } from "./data";
import { BigMoney, useCategoryName } from "./parts";
import { MonthPace } from "./Changes";
import { Ahead } from "./Month";
import { Bare, Bring } from "./vault/Bare";
import { Living, Months, Worth } from "./vault/Drawn";
import { Days, MoneyFlow } from "./vault/Flow";
import { Scale } from "./vault/pieces";
import { Lockers, Podium } from "./vault/Shares";
import { useTally } from "./vault/tally";

const SPANS = { month: 1, quarter: 3, months12: 12, year: 12, custom: 0 } as const;
type Span = keyof typeof SPANS;
const isMonth = (m: string | null): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/** The period a report covers, kept in the address: it can be bookmarked, and the back button works. */
function usePeriod() {
  const [params, setParams] = useSearchParams();
  const now = thisMonth();
  const span = (params.get("span") as Span) in SPANS ? (params.get("span") as Span) : "months12";
  const at = isMonth(params.get("at")) ? params.get("at")! : now;
  let [from, to] = [at, at];
  if (span === "quarter") {
    from = `${at.slice(0, 4)}-${String(Math.floor((Number(at.slice(5)) - 1) / 3) * 3 + 1).padStart(2, "0")}`;
    to = addMonth(from, 2);
  } else if (span === "year") [from, to] = [`${at.slice(0, 4)}-01`, `${at.slice(0, 4)}-12`];
  else if (span === "months12") from = addMonth(to, -11);
  else if (span === "custom") {
    from = isMonth(params.get("from")) ? params.get("from")! : addMonth(now, -5);
    to = isMonth(params.get("to")) && params.get("to")! >= from ? params.get("to")! : from > now ? from : now;
  }
  const set = (patch: Record<string, string>) =>
    setParams((old) => {
      const next = new URLSearchParams(old);
      for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
      return next;
    }, { replace: true });
  return { span, at, from, to, compare: params.get("compare") === "year" ? ("year" as const) : ("before" as const), account: params.get("account") ?? "", set };
}

export function Reports() {
  const t = useT();
  const p = usePeriod();
  const [, go] = useLocation();
  const accounts = useAccounts().data ?? [];
  const q = useReport(new URLSearchParams({ from: p.from, to: p.to, compare: p.compare, ...(p.account ? { account: p.account } : {}) }).toString());
  const r = q.data;
  const step = SPANS[p.span];
  const name = p.span === "month" ? fmtMonth(p.from) : p.span === "year" ? p.from.slice(0, 4) : t("budget.reportSpan", { from: short(p.from), to: short(p.to) });
  // Three months of data are not "last year": only a period that was followed from its start is compared.
  const compared = !!r && !!r.first && r.first <= r.previous.from.slice(0, 7) && (r.previousIncome !== 0 || r.previousSpent !== 0);
  const some = !!r && (r.income !== 0 || r.spent !== 0);
  return (
    <>
      <PageHeader
        title={t("budget.reports")}
        action={
          <Link href="/budget/year" className="pill-line">
            {t("budget.yearReview")}
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="scrollbar-none -mx-1 max-w-full overflow-x-auto px-1">
          <Segmented
            label={t("budget.reportPeriod")}
            value={p.span}
            options={(["month", "quarter", "months12", "year", "custom"] as const).map((s) => [s, t(`budget.span.${s}`)] as const)}
            onChange={(span) => p.set({ span, ...(span === "custom" ? { from: p.from, to: p.to > thisMonth() ? thisMonth() : p.to } : {}) })}
          />
        </div>
        {p.span === "custom" ? (
          <div className="flex items-center gap-2 text-sm text-ivory-400">
            <input type="month" className="field num" aria-label={t("budget.fromDate")} value={p.from} max={p.to} onChange={(e) => isMonth(e.target.value) && p.set({ from: e.target.value })} />
            {t("budget.toDate")}
            <input type="month" className="field num" aria-label={t("budget.toDate")} value={p.to} min={p.from} onChange={(e) => isMonth(e.target.value) && p.set({ to: e.target.value })} />
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <button className="pill-ghost size-10 px-0" onClick={() => p.set({ at: addMonth(p.at, -step) })} aria-label={t("budget.spanBefore")}>
              <Icon name="back" className="size-[18px]" />
            </button>
            <h2 className="title min-w-[9rem] text-center text-[17px] first-letter:uppercase" aria-live="polite">
              {name}
            </h2>
            <button className="pill-ghost size-10 px-0" onClick={() => p.set({ at: addMonth(p.at, step) })} disabled={p.span === "month" ? p.to >= addMonth(thisMonth(), 11) : p.to >= thisMonth()} aria-label={t("budget.spanAfter")}>
              <Icon name="back" className="size-[18px] rotate-180" />
            </button>
          </div>
        )}
      </div>
      <div className="mb-12 grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <select className="field sm:w-auto" value={p.compare} onChange={(e) => p.set({ compare: e.target.value === "year" ? "year" : "" })} aria-label={t("budget.compareWith")}>
          <option value="before">{t("budget.compareBefore")}</option>
          <option value="year">{t("budget.compareYear")}</option>
        </select>
        {accounts.length > 1 && (
          <select className="field sm:w-auto" value={p.account} onChange={(e) => p.set({ account: e.target.value })} aria-label={t("budget.account")}>
            <option value="">{t("budget.allAccounts")}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {p.span === "month" && p.from > thisMonth() ? (
        <Ahead month={p.from} />
      ) : q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !r ? (
        <Skeleton className="h-96" />
      ) : !some ? (
        <Bare what="scale" title={t("budget.reportEmpty")} action={!r.first && <Bring />}>
          {r.first ? t("budget.reportEmptyLead", { month: fmtMonth(r.first) }) : t("budget.noOperationsLead")}
        </Bare>
      ) : (
        <div className={`space-y-16 transition-opacity md:space-y-20 ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          <Result r={r} compared={compared} />
          {p.span === "month" && p.from === thisMonth() && !p.account && <MonthPace />}
          {r.months.length > 1 && (
            <section>
              <SectionTitle>{t("budget.months")}</SectionTitle>
              <Months months={r.months} onPick={(m) => go(`/budget/reports?span=month&at=${m}`)} />
            </section>
          )}
          {!p.account && <Flow from={p.from} to={p.to} />}
          <Categories title={t("budget.spendingBy")} rows={r.spending} r={r} account={p.account} compared={compared} total={r.spent} />
          <div className="grid gap-x-16 gap-y-16 lg:grid-cols-2">
            <Merchants r={r} account={p.account} />
            <Categories title={t("budget.incomeBy")} rows={r.incomes} r={r} account={p.account} compared={compared} total={r.income} income />
          </div>
          {r.worth.length > 1 && (
            <section>
              <SectionTitle>{t("budget.worth")}</SectionTitle>
              <p className="voice -mt-1 mb-6 max-w-[48ch] text-[17px] text-ivory-300">{worthLine(t, r)}</p>
              <Worth points={r.worth} />
            </section>
          )}
          {p.span === "months12" && p.to === thisMonth() && !p.account && <Habits />}
        </div>
      )}
    </>
  );
}
const short = (m: string) => fmtDay(m, { month: "short", year: "numeric" });
function worthLine(t: ReturnType<typeof useT>, r: BudgetReport) {
  const gain = r.worth[r.worth.length - 1]!.cents - r.worth[0]!.cents;
  return t(gain >= 0 ? "budget.worthUp" : "budget.worthDown", { amount: euro(Math.abs(gain), { round: true }), month: fmtMonth(r.worth[0]!.month) });
}

function Flow({ from, to }: { from: string; to: string }) {
  const t = useT();
  const f = useFlow(from, to).data;
  if (!f || !f.groups.length || !f.incomes.length) return null;
  return (
    <section>
      <SectionTitle>{t("budget.flow")}</SectionTitle>
      <MoneyFlow f={f} />
    </section>
  );
}
/** What only shows over a year: the days, and what a month costs whatever one does. */
function Habits() {
  const t = useT();
  const i = useInsights().data;
  if (!i) return null;
  const months = i.living.filter((m) => m.fixed || m.variable);
  const full = months.filter((m) => m.month !== i.month);
  const mean = (k: "fixed" | "variable") => euro(Math.round(full.reduce((n, m) => n + m[k], 0) / Math.max(1, full.length)), { round: true });
  return (
    <>
      {full.length > 1 && (
        <section>
          <SectionTitle>{t("budget.living")}</SectionTitle>
          <p className="voice -mt-1 mb-6 max-w-[50ch] text-[17px] text-ivory-300">{t("budget.livingLine", { fixed: mean("fixed"), variable: mean("variable") })}</p>
          <Living months={months} />
        </section>
      )}
      {i.days.length > 20 && (
        <section>
          <SectionTitle>{t("budget.heat")}</SectionTitle>
          <Days i={i} />
        </section>
      )}
    </>
  );
}

/** What the period leaves, then the three lines it comes from. */
function Result({ r, compared }: { r: BudgetReport; compared: boolean }) {
  const t = useT();
  const kept = r.income - r.spent;
  const before = r.previousIncome - r.previousSpent;
  const line = (label: string, now: number, then: number, good: 1 | -1): ReactNode => (
    <tr className="border-b border-ivory-100/[.075]">
      <th scope="row" className="py-2.5 text-left font-normal text-ivory-300">
        {label}
      </th>
      <td className="num py-2.5 text-right text-ivory-50">{euro(now, { round: true })}</td>
      {compared && (
        <>
          <td className="num py-2.5 pl-3 text-right text-ivory-500">{euro(then, { round: true })}</td>
          <td className={`num py-2.5 pl-3 text-right ${Math.abs(now - then) < 100 ? "text-ivory-500" : (now - then) * good > 0 ? "text-sage-400" : "text-ember-400"}`}>{euro(now - then, { round: true, sign: true })}</td>
        </>
      )}
    </tr>
  );
  const [then, setThen] = useState(false);
  const old = then && compared;
  const [came, went] = old ? [r.previousIncome, r.previousSpent] : [r.income, r.spent];
  const most = Math.max(1, r.income, r.spent, ...(compared ? [r.previousIncome, r.previousSpent] : []));
  const [a, b] = [useTally(came), useTally(went)];
  return (
    <section className="grid items-center gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="mx-auto w-full max-w-[31rem]">
        <Scale lean={(went - came) / Math.max(1, came, went)} left={came / most} right={went / most} />
        <div className="mt-5 grid grid-cols-2 text-center" aria-live="polite">
          {([[t("budget.income"), a], [t("budget.spent"), b]] as const).map(([label, v]) => (
            <p key={label}>
              <span className="block text-[14px] text-ivory-400">{label}</span>
              <span className="figure block text-[clamp(1.8rem,3vw,2.5rem)] text-ivory-50">{euro(v, { round: true })}</span>
            </p>
          ))}
        </div>
        {compared && (
          <Segmented
            label={t("vault.weigh")}
            value={then ? "then" : "now"}
            options={[["now", t("budget.reportNow")], ["then", t("budget.reportThen")]] as const}
            onChange={(v) => setThen(v === "then")}
            className="mx-auto mt-5 flex w-full max-w-[18rem]"
          />
        )}
      </div>
      <div>
      <h2 className="text-[15px] text-ivory-300">{t(kept >= 0 ? "budget.reportKept" : "budget.reportLost")}</h2>
      <p className={`mt-2 ${kept < 0 ? "text-loss-500" : "text-ivory-50"}`}>
        <BigMoney cents={Math.abs(kept)} className="text-[clamp(3.6rem,8.5vw,6.4rem)]" />
      </p>
      {r.savingsRate !== null && (
        <p className="voice mt-4 max-w-[46ch] text-[17px] text-ivory-300">
          {r.savingsRate >= 0 ? t("budget.rate", { n: fmtPercent(r.savingsRate) }) : t("budget.rateOver", { n: fmtPercent(-r.savingsRate) })} {compared && r.previousRate !== null && t(r.previousRate >= 0 ? "budget.rateBefore" : "budget.rateBeforeOver", { n: fmtPercent(Math.abs(r.previousRate)) })}
        </p>
      )}
      <table className="mt-8 w-full max-w-2xl text-[15px]">
        <thead className={compared ? "text-[13px] text-ivory-500" : "sr-only"}>
          <tr>
            <td />
            <th scope="col" className="pb-1 text-right font-normal">
              {t("budget.reportNow")}
            </th>
            {compared && (
              <>
                <th scope="col" className="pb-1 pl-3 text-right font-normal">
                  {t("budget.reportThen")}
                </th>
                <th scope="col" className="pb-1 pl-3 text-right font-normal">
                  {t("budget.reportGap")}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {line(t("budget.income"), r.income, r.previousIncome, 1)}
          {line(t("budget.spent"), r.spent, r.previousSpent, -1)}
          {line(t("budget.kept"), kept, before, 1)}
        </tbody>
      </table>
      {!compared && <p className="mt-3 text-[13px] text-ivory-500">{t("budget.notCompared")}</p>}
      {compared && (
        <p className="mt-3 text-[13px] leading-relaxed text-ivory-500">
          {t("budget.comparedWith", { from: fmtDay(r.previous.from, { day: "numeric", month: "long", year: "numeric" }), to: fmtDay(r.previous.to, { day: "numeric", month: "long", year: "numeric" }) })} {r.partial && t("budget.comparedPartial")}
        </p>
      )}
      </div>
    </section>
  );
}

/** A door per category, as wide as its share: how much, its shape month after month, and what changed. Opens its operations. */
function Categories({ title, rows, r, account, compared, total, income = false }: { title: string; rows: BudgetReportRow[]; r: BudgetReport; account: string; compared: boolean; total: number; income?: boolean }) {
  const t = useT();
  const { name } = useCategoryName();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const limit = income ? 6 : 11;
  const shape = r.months.length > 1;
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <Lockers
        list={(all ? rows : rows.slice(0, limit)).map((x) => {
          const gap = x.total - x.previous;
          const told = compared && Math.abs(gap) > Math.max(1000, Math.abs(x.previous) / 10);
          const share = total > 0 ? Math.max(0, x.total / total) : 0;
          return {
            id: x.categoryId ?? "none",
            name: name(x.categoryId),
            href: operationsLink({ category: x.categoryId ?? "none", from: r.from, to: r.to, account }),
            cents: x.total,
            share,
            shareText: share > 0.005 ? fmtPercent(share) : "",
            gap: told ? <span className={`num text-[13px] ${gap > 0 === income ? "text-sage-400" : "text-ember-400"}`}>{euro(gap, { round: true, sign: true })}</span> : undefined,
            months: shape ? x.months : undefined,
          };
        })}
      />
      {rows.length > limit && (
        <button className={`${linkClass} mt-4`} onClick={() => setAll(!all)}>
          {all ? t("budget.less") : t("budget.moreN", { n: rows.length - limit })}
        </button>
      )}
    </section>
  );
}

function Merchants({ r, account }: { r: BudgetReport; account: string }) {
  const t = useT();
  const { name } = useCategoryName();
  const [all, setAll] = useState(false);
  if (!r.merchants.length) return null;
  return (
    <section>
      <SectionTitle>{t("budget.merchants")}</SectionTitle>
      <Podium
        list={(all ? r.merchants : r.merchants.slice(0, 9)).map((m) => ({
          key: m.key,
          label: m.label,
          brand: m.brand,
          value: m.total,
          big: euro(m.total, { round: true }),
          small: m.count > 1 ? `${t("budget.timesN", { n: m.count })}, ${t("budget.eachTime", { amount: euro(Math.round(m.total / m.count), { round: true }) })}` : `${name(m.categoryId)}, ${t("budget.times1", { n: 1 })}`,
          href: operationsLink({ q: m.key, from: r.from, to: r.to, account }),
        }))}
      />
      {r.merchants.length > 9 && (
        <button className={`${linkClass} mt-4`} onClick={() => setAll(!all)}>
          {all ? t("budget.less") : t("budget.moreN", { n: r.merchants.length - 9 })}
        </button>
      )}
    </section>
  );
}
