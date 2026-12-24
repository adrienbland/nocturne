import type { BudgetWhatIf } from "@nocturne/shared";
import { useState } from "react";
import { useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { sound } from "../../lib/sound";
import { Dialog, Field, LoadError, PageHeader, SectionTitle, Segmented, Skeleton, Switch } from "../ui";
import { addMonth, centsInput, euro, fmtDay, fmtMonth, thisMonth, typedCents, useRecurring, useSimulation } from "./data";
import { BigMoney, MoneyInput } from "./parts";
import { Tide } from "./vault/Drawn";
import { Coin, Pile } from "./vault/pieces";
import { useTally } from "./vault/tally";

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
  const end = now?.months[now.months.length - 1] ?? { month: thisMonth(), cents: 0 };
  const shown = useTally(end.cents);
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
          <section>
            <div className="mb-8 grid items-end gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`} aria-live="polite">
                <h2 className="text-[15px] text-ivory-300">{t("budget.atEndOf", { month: fmtMonth(end.month) })}</h2>
                <p className={`mt-2 ${end.cents < 0 ? "text-loss-500" : "text-ivory-50"}`}>
                  <BigMoney cents={shown} className="text-[clamp(3.6rem,10vw,7rem)]" />
                </p>
                <p className="voice mt-4 max-w-[46ch] text-[17px] text-ivory-300">
                  {now.low.cents < 0 ? t("budget.whatIfRed", { amount: euro(now.low.cents, { round: true }), date: fmtDay(now.low.date) }) : t("budget.lowest", { amount: euro(now.low.cents, { round: true }), date: fmtDay(now.low.date) })}
                </p>
                {d.changed && d.changed.remaining !== d.base.remaining && <p className="mt-2 text-[15px] text-ivory-400">{t("budget.whatIfRemaining", { now: euro(d.changed.remaining, { round: true }), then: euro(d.base.remaining, { round: true }) })}</p>}
              </div>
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
            <h2 className="sr-only">{t("budget.whatIfCurve")}</h2>
            <Tide days={now.days} payday={d.nextPayday} without={d.changed ? d.base.days : undefined} />
          </section>
          <section>
            <SectionTitle>{t("budget.ideas")}</SectionTitle>
            <p className="mb-6 max-w-[56ch] text-[15px] leading-relaxed text-ivory-300">{ideas.length ? t("vault.ideasSay") : t("budget.noIdeas")}</p>
            {ideas.length > 0 && (
              <ul className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {ideas.map((x, i) => {
                  const [title, detail] = say(x.change);
                  const live = x.on && !past(x.change);
                  const cents = "cents" in x.change ? x.change.cents : null;
                  return (
                    <li key={i} className={`v-idea ${live ? "is-live" : ""}`}>
                      <button className="flex min-w-0 flex-1 items-center gap-4 text-left" onClick={() => setEdit(i)}>
                        <Coin size={50} face={x.change.kind === "stop" ? "×" : x.change.kind === "salary" ? "€" : (cents ?? 0) > 0 ? "+" : "−"} className="v-idea-coin shrink-0" />
                        <span className="min-w-0">
                          <span className="line-clamp-2 text-[16px] font-medium leading-snug text-ivory-50">{title}</span>
                          {cents !== null && <span className="figure block text-[1.5rem] leading-tight text-ivory-50">{euro(cents, { sign: x.change.kind !== "salary", round: cents % 100 === 0 })}</span>}
                          <span className="block text-[13px] leading-snug text-ivory-400">{detail}</span>
                        </span>
                      </button>
                      <Switch checked={x.on} onChange={(on) => (sound.play("drop"), save(ideas.map((y, k) => (k === i ? { ...y, on } : y))))} label={t("budget.ideaCount", { name: title })} />
                    </li>
                  );
                })}
              </ul>
            )}
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
              {adds.map(([kind, key]) => (
                <li key={kind}>
                  <button className="v-idea is-new w-full text-left" onClick={() => setEdit(kind)}>
                    <span className="v-idea-hole" aria-hidden="true">
                      +
                    </span>
                    <span className="text-[15px] font-medium text-ivory-200">{t(key)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {now.low.cents >= 1000 && (
              <p className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-[16px] text-ivory-200">
                <span>{t("vault.mostNow", { amount: euro(Math.floor(now.low.cents / 1000) * 1000, { round: true }) })}</span>
                <button className="pill-line" onClick={() => save([...ideas, { on: true, change: { kind: "once", label: t("vault.mostName"), cents: -Math.floor(now.low.cents / 1000) * 1000, date: todayLocal() } }])}>
                  {t("budget.ideaTry")}
                </button>
              </p>
            )}
          </section>
          {now.months.length > 1 && (
            <section>
              <SectionTitle>{t("budget.monthEnds")}</SectionTitle>
              <ul className="flex items-end">
                {now.months.map((m, i) => {
                  const was = d.base.months[i]?.cents ?? 0;
                  const most = Math.max(1, ...now.months.map((x) => x.cents), ...d.base.months.map((x) => x.cents));
                  return (
                    <li key={m.month} className="min-w-0 flex-1 text-center">
                      <span className="flex h-[176px] items-end justify-center" aria-hidden="true">
                        {[0, 1].map((k) => (
                          <Pile key={k} level={m.cents > 0 ? Math.min(1, m.cents / Math.max(1, d.changed ? Math.max(was, m.cents) : m.cents)) : 0} h={Math.max(8, (Math.max(0, d.changed ? Math.max(was, m.cents) : m.cents) / most) * 160)} seed={i * 2 + k} className="-mx-px h-full w-auto max-w-[46%]" />
                        ))}
                      </span>
                      <span className="v-ledge block" aria-hidden="true" />
                      <span className={`figure mt-3 block text-[clamp(1.05rem,2.6vw,1.9rem)] ${m.cents < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(m.cents, { round: true })}</span>
                      {d.changed && (
                        <span className="num block text-[13px] text-ivory-500">
                          <span className="sr-only">{t("budget.whatIfWithout")} </span>
                          {euro(was, { round: true })}
                        </span>
                      )}
                      <span className="mt-1 block text-[13px] text-ivory-300 first-letter:uppercase">{fmtDay(m.month, { month: "short" })}</span>
                    </li>
                  );
                })}
              </ul>
              {d.changed && <p className="mt-5 text-[13px] text-ivory-400">{t("vault.monthsKey")}</p>}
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
