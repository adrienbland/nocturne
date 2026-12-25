import type { BudgetCalendarItem, BudgetRecurring } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { Icon } from "../Icon";
import { Skeleton } from "../ui";
import { Shop } from "./parts";
import { toast } from "../../lib/menu";
import { addMonth, euro, fmtDay, fmtDayFull, fmtDayShort, fmtMonth, monthEnd, send, thisMonth, useBudgetAction, useCalendar } from "./data";

/** The bank is a few days behind, or it was paid another way: the user says so and nothing is waited for any more. */
export function AlreadyPaid({ x }: { x: BudgetCalendarItem }) {
  const t = useT();
  const undo = useBudgetAction(() => send("PATCH", `/recurring/${x.id}`, { settled: null }));
  const say = useBudgetAction(
    () => send("PATCH", `/recurring/${x.id}`, { settled: x.date }),
    () => toast(t("budget.mAlreadyDone", { name: x.label }), { action: { label: t("budget.undo"), run: () => undo.mutate(undefined) } }),
  );
  if (x.paid || x.cents > 0 || !x.id || x.id.startsWith("auto:") || x.date.slice(0, 7) > thisMonth()) return null;
  return (
    <button className="pill-line shrink-0" disabled={say.isPending} onClick={() => say.mutate(undefined)} aria-label={`${t("budget.mAlready")}, ${x.label}`}>
      {t("budget.mAlready")}
    </button>
  );
}

/** The month's payments, each on its day: solid once paid, hatched while it is still to come. */
export function PaymentCalendar({ shops, onOpen }: { shops: BudgetRecurring[]; onOpen: (id: string) => void }) {
  const t = useT();
  const [month, setMonth] = useState(thisMonth());
  const q = useCalendar(month);
  const today = todayLocal();
  const brands = new Map(shops.map((r) => [r.id, r.brand]));
  const [chosen, setChosen] = useState<string | null>(null);
  const days = Array.from({ length: Number(monthEnd(month).slice(8)) }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const of = new Map<string, BudgetCalendarItem[]>();
  for (const i of q.data ?? []) of.set(i.date, [...(of.get(i.date) ?? []), i]);
  const day = chosen?.startsWith(month) ? chosen : null;
  const out = (q.data ?? []).filter((i) => i.cents < 0);
  const sum = (paid: boolean) => -out.filter((i) => i.paid === paid).reduce((n, i) => n + i.cents, 0);
  const wait = out.filter((i) => !i.paid);
  const names = [...wait.slice(0, 3).map((i) => t("budget.onDay", { name: i.label, date: fmtDayShort(i.date) })), ...(wait.length > 3 ? ["…"] : [])].join(", ");
  const listed = day ? (of.get(day) ?? []) : // What is still waited for comes first: it is what one looks for.
    [...(q.data ?? [])].sort((a, b) => Number(a.paid) - Number(b.paid));
  return (
    <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div>
        <div className="mb-3 flex items-center gap-1">
          <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, -1))} aria-label={t("budget.monthBefore")}>
            <Icon name="back" className="size-[18px]" />
          </button>
          <h3 className="title min-w-[8.5rem] text-center text-[17px] first-letter:uppercase" aria-live="polite">
            {fmtMonth(month)}
          </h3>
          <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, 1))} aria-label={t("budget.monthAfter")}>
            <Icon name="back" className="size-[18px] rotate-180" />
          </button>
        </div>
        {!q.data ? (
          <Skeleton className="h-72" />
        ) : (
          <div className={`grid grid-cols-7 gap-1 ${q.isPlaceholderData ? "opacity-60" : ""}`}>
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="pb-1.5 text-center text-xs text-ivory-500" aria-hidden="true">
                {fmtDay(`2024-01-0${i + 1}`, { weekday: "short" }).replace(".", "")}
              </span>
            ))}
            {days.map((d, i) => {
              const items = of.get(d) ?? [];
              const cents = items.reduce((n, x) => n + x.cents, 0);
              const paid = items.length > 0 && items.every((x) => x.paid);
              const body = (
                <>
                  <span className={`num text-[13px] ${d === today ? "font-semibold text-crimson-300" : items.length ? "text-ivory-200" : "text-ivory-500"}`}>{i + 1}</span>
                  {items.length > 0 && (
                    <>
                      <span className={`flex flex-1 items-center -space-x-2 ${paid ? "opacity-45 grayscale" : ""}`}>
                        {items.slice(0, 3).map((x, k) => (
                          <Shop key={k} brand={brands.get(x.id) ?? null} label={x.label} size={24} />
                        ))}
                      </span>
                      <span className={`num block truncate text-[11px] leading-4 sm:text-xs ${cents > 0 ? "text-sage-400" : "text-ivory-200"}`}>{euro(Math.abs(cents), { round: true }).replace(/\s?€|€/, "")}</span>
                    </>
                  )}
                </>
              );
              const cls = `relative flex h-[4.9rem] flex-col gap-0.5 rounded-[3px] px-1 pb-1 pt-1 text-left sm:h-[5.4rem] sm:px-2 ${items.length ? (paid ? "bg-ivory-100/[.045]" : "panel-quiet ring-1 ring-inset ring-ivory-100/[.12]") : "bg-black/15"} ${d === today ? "ring-1 ring-inset ring-crimson-500" : ""}`;
              return items.length ? (
                <button key={d} type="button" style={i ? undefined : { gridColumnStart: lead + 1 }} className={`${cls} transition-[transform,background-color] duration-150 ${day === d ? "bg-ivory-100/[.12]" : "hover:-translate-y-0.5 hover:bg-ivory-100/[.09]"}`} aria-pressed={day === d} aria-label={`${fmtDayFull(d)} : ${items.map((x) => `${x.label} ${euro(Math.abs(x.cents))}`).join(", ")}`} onClick={() => setChosen(day === d ? null : d)}>
                  {body}
                </button>
              ) : (
                <span key={d} style={i ? undefined : { gridColumnStart: lead + 1 }} className={cls}>
                  {body}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div>
        <p className="mb-3 text-[15px] leading-relaxed text-ivory-300 lg:pt-2" aria-live="polite">
          {day ? <span className="inline-block first-letter:uppercase">{fmtDayFull(day)}</span> : !out.length ? t("budget.calendarNone") : month > thisMonth() ? t("budget.calendarAhead", { due: euro(sum(false), { round: true }) }) : wait.length ? t("budget.calendarLine", { paid: euro(sum(true), { round: true }), due: euro(sum(false), { round: true }), names }) : t("budget.calendarPaid", { paid: euro(sum(true), { round: true }) })}
        </p>
        <ul className="scrollbar-thin lg:max-h-[24rem] lg:overflow-y-auto lg:pr-2">
          {listed.map((x, i) => (
            <li key={`${x.id}${x.date}${i}`} className="row flex items-center gap-3">
              <button className="group flex min-h-11 min-w-0 flex-1 items-center gap-3 py-1.5 text-left text-[15px]" onClick={() => onOpen(x.id)}>
                <span className="num w-6 shrink-0 text-right text-[13px] text-ivory-500">{Number(x.date.slice(8))}</span>
                <Shop brand={brands.get(x.id) ?? null} label={x.label} size={24} className={x.paid ? "opacity-60" : ""} />
                <span className={`min-w-0 flex-1 truncate ${x.paid ? "text-ivory-400" : "text-ivory-100"} group-hover:text-ivory-50`}>{x.label}</span>
                <span className="text-[13px] text-ivory-500">{x.paid ? t(x.cents > 0 ? "budget.received" : "budget.paid") : ""}</span>
                <span className={`num ${x.cents > 0 ? "text-sage-400" : x.paid ? "text-ivory-400" : "text-ivory-50"}`}>{euro(Math.abs(x.cents))}</span>
              </button>
              <AlreadyPaid x={x} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
