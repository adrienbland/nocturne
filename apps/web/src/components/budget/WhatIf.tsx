import type { BudgetWhatIf } from "@nocturne/shared";
import { useState } from "react";
import { useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { Icon } from "../Icon";
import { Dialog, Field, LoadError, PageHeader, SectionTitle, Segmented, Skeleton, Switch } from "../ui";
import { ForecastChart } from "./charts";
import { addMonth, centsInput, euro, fmtDay, fmtMonth, thisMonth, typedCents, useRecurring, useSimulation } from "./data";
import { BigMoney, MoneyInput } from "./parts";

/** Kept in this browser only: they are ideas, not operations. */
const STORE = "nocturne.budget.whatif";
type Idea = { on: boolean; change: BudgetWhatIf };
const load = (): Idea[] => {
  try {
    const x = JSON.parse(localStorage.getItem(STORE) ?? "[]") as Idea[];
    return Array.isArray(x) ? x.filter((i) => i?.change?.kind && i.change.date) : [];
  } catch {
    return [];
  }
};
/** A purchase dated yesterday says nothing about tomorrow. */
const past = (c: BudgetWhatIf) => c.kind === "once" && c.date < todayLocal();

export function WhatIf() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [months, setMonths] = useState(6);
  const [ideas, setIdeas] = useState(load);
  const [edit, setEdit] = useState<number | BudgetWhatIf["kind"] | null>(params.get("new") === "purchase" ? "once" : null);
  const save = (next: Idea[]) => (setIdeas(next), localStorage.setItem(STORE, JSON.stringify(next)));
  const active = ideas.filter((i) => i.on && !past(i.change)).map((i) => i.change);
  const q = useSimulation(months, active);
  const recurring = useRecurring().data ?? [];
  const d = q.data;
  const now = d?.changed ?? d?.base;
  const close = () => (setEdit(null), params.has("new") && setParams({}, { replace: true }));
  const nameOf = (id: string) => recurring.find((r) => r.id === id)?.label ?? t("budget.aSubscription");
  const say = (c: BudgetWhatIf): [string, string] =>
    c.kind === "once"
      ? [c.label, past(c) ? t("budget.ideaPast", { date: fmtDay(c.date) }) : t("budget.ideaOnce", { date: fmtDay(c.date) })]
      : c.kind === "monthly"
        ? [c.label, c.until ? t("budget.ideaMonthlyUntil", { date: fmtDay(c.date), until: fmtDay(c.until, { month: "long", year: "numeric" }) }) : t("budget.ideaMonthly", { date: fmtDay(c.date) })]
        : c.kind === "salary"
          ? [t("budget.ideaSalaryTitle"), t("budget.ideaFrom", { date: fmtDay(c.date) })]
          : [t("budget.ideaStopTitle", { name: nameOf(c.recurringId) }), t("budget.ideaFrom", { date: fmtDay(c.date) })];
  const adds = [
    ["once", "budget.ideaAddOnce"],
    ["monthly", "budget.ideaAddMonthly"],
    ["salary", "budget.ideaAddSalary"],
    ["stop", "budget.ideaAddStop"],
  ] as const;
  return (
    <>
      <PageHeader title={t("budget.whatIf")} lead={t("budget.whatIfLead")} />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !d || !now ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-14 md:space-y-16">
          <section className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`} aria-live="polite">
              <h2 className="text-[15px] text-ivory-300">{t("budget.atEndOf", { month: fmtMonth(now.months[now.months.length - 1]!.month) })}</h2>
              <p className={`mt-2 ${now.months[now.months.length - 1]!.cents < 0 ? "text-loss-500" : "text-ivory-50"}`}>
                <BigMoney cents={now.months[now.months.length - 1]!.cents} className="text-[clamp(3.4rem,9vw,6rem)]" />
              </p>
              <p className="voice mt-4 max-w-[42ch] text-[17px] text-ivory-300">
                {now.low.cents < 0 ? t("budget.whatIfRed", { amount: euro(now.low.cents, { round: true }), date: fmtDay(now.low.date) }) : t("budget.lowest", { amount: euro(now.low.cents, { round: true }), date: fmtDay(now.low.date) })}
              </p>
              {d.changed && d.changed.remaining !== d.base.remaining && <p className="mt-3 text-[15px] text-ivory-400">{t("budget.whatIfRemaining", { now: euro(d.changed.remaining, { round: true }), then: euro(d.base.remaining, { round: true }) })}</p>}
            </div>
            <div>
              <SectionTitle>{t("budget.ideas")}</SectionTitle>
              {!ideas.length && <p className="mb-2 max-w-[48ch] text-sm leading-relaxed text-ivory-400">{t("budget.noIdeas")}</p>}
              <ul>
                {ideas.map((x, i) => {
                  const [title, detail] = say(x.change);
                  return (
                    <li key={i} className="row flex items-center gap-3 py-2">
                      <button className={`min-w-0 flex-1 py-1 text-left transition-opacity ${x.on && !past(x.change) ? "" : "opacity-50"}`} onClick={() => setEdit(i)}>
                        <span className="block truncate text-[15px] text-ivory-100">{title}</span>
                        <span className="block text-[13px] text-ivory-500">{detail}</span>
                      </button>
                      {"cents" in x.change && <span className="num text-[15px] text-ivory-50">{euro(x.change.cents, { sign: x.change.kind !== "salary", round: x.change.cents % 100 === 0 })}</span>}
                      <Switch checked={x.on} onChange={(on) => save(ideas.map((y, k) => (k === i ? { ...y, on } : y)))} label={t("budget.ideaCount", { name: title })} />
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {adds.map(([kind, key]) => (
                  <button key={kind} className="pill-line" onClick={() => setEdit(kind)}>
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
          </section>
          <section>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <h2 className="title text-[19px] text-ivory-50">{t("budget.whatIfCurve")}</h2>
              <Segmented
                label={t("budget.whatIfHow")}
                value={months}
                options={[
                  [1, t("budget.endOfMonth")],
                  [3, t("budget.nMonths", { n: 3 })],
                  [6, t("budget.nMonths", { n: 6 })],
                ]}
                onChange={setMonths}
              />
            </div>
            <ForecastChart days={now.days} payday={d.nextPayday} without={d.changed ? d.base.days : undefined} />
          </section>
          {now.months.length > 1 && (
            <section>
              <SectionTitle>{t("budget.monthEnds")}</SectionTitle>
              <table className="w-full max-w-2xl text-[15px]">
                <thead className={d.changed ? "text-[13px] text-ivory-500" : "sr-only"}>
                  <tr>
                    <td />
                    <th scope="col" className="pb-1 text-right font-normal">
                      {t("budget.likely")}
                    </th>
                    {d.changed && (
                      <th scope="col" className="pb-1 pl-4 text-right font-normal">
                        {t("budget.whatIfWithout")}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {now.months.map((m, i) => (
                    <tr key={m.month} className="border-b border-ivory-100/[.075]">
                      <th scope="row" className="py-2.5 text-left font-normal text-ivory-300 first-letter:uppercase">
                        {fmtMonth(m.month)}
                      </th>
                      <td className={`num py-2.5 text-right ${m.cents < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(m.cents, { round: true })}</td>
                      {d.changed && <td className="num py-2.5 pl-4 text-right text-ivory-500">{euro(d.base.months[i]!.cents, { round: true })}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-4 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">{t("budget.whatIfHowItWorks")}</p>
            </section>
          )}
        </div>
      )}
      {edit !== null && (
        <IdeaDialog
          key={String(edit)}
          kind={typeof edit === "number" ? ideas[edit]!.change.kind : edit}
          initial={typeof edit === "number" ? ideas[edit]!.change : undefined}
          salary={d?.salary ?? null}
          onSave={(change) => (save(typeof edit === "number" ? ideas.map((x, i) => (i === edit ? { on: true, change } : x)) : [...ideas, { on: true, change }]), close())}
          onDelete={typeof edit === "number" ? () => (save(ideas.filter((_, i) => i !== edit)), close()) : undefined}
          onClose={close}
        />
      )}
    </>
  );
}

function IdeaDialog({ kind, initial, salary, onSave, onDelete, onClose }: { kind: BudgetWhatIf["kind"]; initial?: BudgetWhatIf; salary: number | null; onSave: (c: BudgetWhatIf) => void; onDelete?: () => void; onClose: () => void }) {
  const t = useT();
  const subs = (useRecurring().data ?? []).filter((r) => r.status === "confirmed" && r.cents < 0 && !r.endedOn);
  const [way, setWay] = useState<"out" | "in">(initial && "cents" in initial && initial.cents > 0 ? "in" : "out");
  const [amount, setAmount] = useState(initial && "cents" in initial ? centsInput(Math.abs(initial.cents)) : "");
  const [label, setLabel] = useState(initial && "label" in initial ? initial.label : "");
  const [date, setDate] = useState(initial?.date ?? (kind === "salary" || kind === "monthly" ? `${addMonth(thisMonth(), 1)}-01` : todayLocal()));
  const [until, setUntil] = useState(initial?.kind === "monthly" ? (initial.until ?? "") : "");
  const [chosen, setSub] = useState(initial?.kind === "stop" ? initial.recurringId : "");
  const sub = chosen || subs[0]?.id || "";
  const cents = Math.abs(typedCents(amount) ?? 0);
  const ok = !!date && (kind === "stop" ? !!sub : cents > 0) && (!until || until >= date);
  const name = label.trim() || t(kind === "once" ? "budget.ideaAddOnce" : way === "in" ? "budget.wayIn" : "budget.wayOut");
  const signed = way === "in" ? cents : -cents;
  const done = () =>
    onSave(
      kind === "once" ? { kind, label: name, cents: signed, date } : kind === "monthly" ? { kind, label: name, cents: signed, date, ...(until ? { until } : {}) } : kind === "salary" ? { kind, cents, date } : { kind, recurringId: sub, date },
    );
  const titles = { once: "budget.ideaAddOnce", monthly: "budget.ideaAddMonthly", salary: "budget.ideaAddSalary", stop: "budget.ideaAddStop" } as const;
  return (
    <Dialog
      title={t(titles[kind])}
      onClose={onClose}
      footer={
        <>
          {onDelete && (
            <button className="pill-ghost mr-auto text-crimson-300" onClick={onDelete}>
              {t("common.delete")}
            </button>
          )}
          <button className="pill-red" form="idea" disabled={!ok}>
            {t(initial ? "common.save" : "budget.ideaTry")}
          </button>
        </>
      }
    >
      <form id="idea" className="space-y-5" onSubmit={(e) => (e.preventDefault(), ok && done())}>
        {(kind === "once" || kind === "monthly") && (
          <Segmented
            label={t("budget.way")}
            value={way}
            options={[
              ["out", t("budget.wayOut")],
              ["in", t("budget.wayIn")],
            ]}
            onChange={setWay}
            className="flex w-full"
          />
        )}
        {kind !== "stop" && <MoneyInput big autoFocus value={amount} onChange={setAmount} aria-label={t("budget.amount")} />}
        {kind === "salary" && <p className="text-sm leading-relaxed text-ivory-400">{salary ? t("budget.ideaSalaryNow", { amount: euro(salary) }) : t("budget.ideaNoSalary")}</p>}
        {(kind === "once" || kind === "monthly") && (
          <Field label={t("budget.label")} hint={t("common.optional")}>
            <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder={t(kind === "once" ? "budget.ideaExample" : "budget.ideaExampleMonthly")} />
          </Field>
        )}
        {kind === "stop" &&
          (subs.length ? (
            <Field label={t("budget.ideaWhich")}>
              <select className="field" value={sub} onChange={(e) => setSub(e.target.value)}>
                {subs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}, {euro(-r.cents)}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <p className="text-sm text-ivory-400">{t("budget.ideaNoSub")}</p>
          ))}
        <div className={kind === "monthly" ? "grid gap-4 sm:grid-cols-2" : ""}>
          <Field label={t(kind === "once" ? "budget.date" : "budget.ideaSince")}>
            <input type="date" className="field num" value={date} min={kind === "once" ? todayLocal() : undefined} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          {kind === "monthly" && (
            <Field label={t("budget.ideaUntil")} hint={t("common.optional")}>
              <input type="date" className="field num" value={until} min={date} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          )}
        </div>
      </form>
    </Dialog>
  );
}
