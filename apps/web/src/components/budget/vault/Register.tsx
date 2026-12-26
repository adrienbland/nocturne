import type { BudgetRecurring, BudgetSubscriptions } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { todayLocal } from "../../../lib/date";
import { Bars } from "../../charts";
import { FlipList, SectionTitle, Segmented } from "../../ui";
import { aMonth, euro, fmtDay, fmtDayShort, fmtMonth, fmtSpan } from "../data";
import { Shop, useCategoryName } from "../parts";
import { until, Weight } from "./Chains";

type By = "next" | "price" | "since";
/** Each subscription as the length of chain it has run since its first payment, priced at the end of it. */
export function Register({ items, months, onOpen }: { items: BudgetRecurring[]; months: BudgetSubscriptions["months"]; onOpen: (r: BudgetRecurring) => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const [by, setBy] = useState<By>("next");
  const today = todayLocal();
  const known = items.filter((r) => r.since);
  const first = known.length ? known.reduce((a, b) => (b.since! < a.since! ? b : a)).since! : today;
  const from = Date.parse(first);
  const to = Math.max(Date.parse(today) + 31 * 86_400_000, from + 86_400_000);
  const at = (d: string) => Math.min(100, Math.max(0, ((Date.parse(d) - from) / (to - from)) * 100));
  const sorted = [...items].sort((a, b) => (by === "price" ? a.yearCents - b.yearCents : by === "since" ? (a.since ?? "9999").localeCompare(b.since ?? "9999") : (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999")));
  const bars = months.map((m, i) => ({ at: fmtMonth(m.month), v: m.cents / 100, expected: i === months.length - 1 }));
  const top = Math.max(1, ...months.map((m) => m.cents));
  return (
    <section>
      <SectionTitle
        action={
          <Segmented
            label={t("vault.sortBy")}
            value={by}
            options={[
              ["next", t("vault.byNext")],
              ["price", t("vault.byPrice")],
              ["since", t("vault.bySince")],
            ]}
            onChange={setBy}
            className="max-sm:hidden"
          />
        }
      >
        {t("budget.confirmed")}
      </SectionTitle>
      <Segmented
        label={t("vault.sortBy")}
        value={by}
        options={[
          ["next", t("vault.byNext")],
          ["price", t("vault.byPrice")],
          ["since", t("vault.bySince")],
        ]}
        onChange={setBy}
        className="mb-4 flex w-full sm:hidden"
      />
      <FlipList as="ul">
        {sorted.map((r) => {
          const stop = r.endedOn ?? today;
          const alert = [
            r.rise && t("budget.rose", { from: euro(r.rise.from), to: euro(r.rise.to), date: fmtDay(r.rise.date) }),
            r.trialEnd && until(r.trialEnd) >= 0 && t("budget.trialUntil", { date: fmtDay(r.trialEnd) }),
            r.cancelBy && until(r.cancelBy) >= 0 && until(r.cancelBy) <= 60 && r.cancelBy !== r.trialEnd && t("budget.cancelByLine", { date: fmtDay(r.cancelBy) }),
          ].filter(Boolean);
          return (
            <li key={r.id} className="row">
              <button className="v-reg group grid w-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 text-left lg:grid-cols-[2.25rem_15rem_minmax(0,1fr)_8rem]" onClick={() => onOpen(r)}>
                <Shop brand={r.brand} label={r.label} size={36} />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ivory-100 group-hover:text-ivory-50">{r.label}</span>
                  <span className={`block truncate text-[13px] ${r.late ? "text-ember-400" : "text-ivory-500"}`}>{[t(`budget.per.${r.period}`), r.nextDate && (r.late ? t("budget.expectedOn", { date: fmtDayShort(r.nextDate) }) : t("budget.nextOn", { date: fmtDayShort(r.nextDate) })), r.endsOn && t("budget.endsOn", { date: fmtDayShort(r.endsOn) }), r.paidBack && t("budget.paidBack"), r.categoryId && name(r.categoryId)].filter(Boolean).join(", ")}</span>
                </span>
                <span className="num text-right text-[15px] text-ivory-50 lg:col-start-4 lg:row-start-1">
                  {r.anyAmount && !r.manual && new Set(r.history.map((h) => h.cents)).size > 2 ? "≈ " : ""}
                  {euro(-r.cents)}
                  {r.period !== "month" && <span className="block text-[13px] text-ivory-400">{t("budget.aMonth", { amount: euro(aMonth(r)) })}</span>}
                </span>
                <span className="relative block h-9 max-lg:col-span-3 lg:col-start-3 lg:row-start-1" title={r.since ? t("budget.paidSince", { amount: euro(r.paid), date: fmtSpan(r.since) }) : undefined}>
                  {r.since && (
                    <>
                      <span className="v-links absolute top-1/2" style={{ left: `${at(r.since)}%`, width: `calc(${at(stop) - at(r.since)}% + 6px)` }} />
                      {r.nextDate && <span className="hatch absolute top-1/2 h-1.5 -translate-y-1/2 text-ivory-600" style={{ left: `calc(${at(stop)}% + 8px)`, right: `${Math.max(0, 100 - at(r.nextDate))}%` }} />}
                      {r.rise && <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-ember-400 ring-2 ring-ink-950" style={{ left: `${at(r.rise.date)}%` }} />}
                      <span className="num absolute top-0 whitespace-nowrap bg-ink-950/80 px-1 text-xs text-ivory-300" style={{ right: `calc(${100 - at(stop)}% + 2px)`, transform: "translateY(-30%)" }}>
                        {at(stop) - at(r.since) > 16 ? euro(r.paid, { round: true }) : ""}
                      </span>
                    </>
                  )}
                </span>
                {alert.length > 0 && <span className="col-span-2 col-start-2 text-[13px] text-ember-400 lg:col-start-3">{alert.join(". ")}</span>}
              </button>
            </li>
          );
        })}
      </FlipList>
      <p className="num mt-2 hidden justify-between pr-[9rem] text-xs text-ivory-500 lg:flex lg:pl-[19.25rem]">
        <span>{fmtDay(first, { month: "short", year: "numeric" })}</span>
        <span>{t("home.today")}</span>
      </p>
      <p className="mt-3 max-w-[70ch] text-[13px] leading-relaxed text-ivory-500">
        {t("vault.registerHint")} {items.some((r) => r.rise) && t("vault.registerRise")}
      </p>
      {months.filter((m) => m.cents).length > 1 && (
        <div className="mt-12 grid items-end gap-x-14 gap-y-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <Bars points={bars} say={(v) => euro(Math.round(v * 100), { round: true })} label={t("budget.eachMonth")} height={170} now />
          <p className="voice text-[16px] text-ivory-300 lg:pb-8">{t("budget.eachMonthLine", { amount: euro(top, { round: true }) })}</p>
        </div>
      )}
    </section>
  );
}

/** The ones that were cancelled, lying where they fell. */
export function Fallen({ items, onOpen }: { items: BudgetRecurring[]; onOpen: (r: BudgetRecurring) => void }) {
  const t = useT();
  return (
    <ul className="scrollbar-none -mx-4 flex items-end overflow-x-auto px-4 pt-4 md:mx-0 md:px-0">
      {items.map((r, i) => (
        <li key={r.id} className="flex min-w-[9.500rem] flex-col">
          <button className="v-lift group flex flex-col items-center" onClick={() => onOpen(r)}>
            <span className="block transition-transform duration-200 group-hover:-translate-y-1" style={{ rotate: `${((i * 37) % 13) - 6}deg` }}>
              <Weight r={r} size={74} off />
            </span>
          </button>
          <span className="v-ledge" aria-hidden="true" />
          <span className="px-2 pt-3 text-center">
            <span className="block truncate text-[14px] font-medium text-ivory-200">{r.label}</span>
            <span className="num block text-[13px] text-sage-400">{t("budget.aMonth", { amount: euro(aMonth(r)) })}</span>
            <span className="num block text-[12px] text-ivory-500">{r.endedOn && t("budget.endedOn", { date: fmtDayShort(r.endedOn) })}</span>
          </span>
        </li>
      ))}
      <li className="min-w-4 flex-1 self-stretch max-md:hidden" aria-hidden="true">
        <span className="block h-[calc(74px*1.04)]" />
        <span className="v-ledge block" />
      </li>
    </ul>
  );
}
