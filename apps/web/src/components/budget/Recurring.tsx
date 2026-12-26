import type { BudgetPeriod, BudgetRecurring, BudgetSubscriptions } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Dialog, Field, FlipList, LoadError, PageHeader, SectionTitle, Segmented, Skeleton } from "../ui";
import { aMonth, centsInput, euro, fmtDay, fmtDayFull, fmtSpan, send, typedCents, useBudgetAction, useSettings, useSubscriptions, locale } from "./data";
import { CancelDialog } from "./Cancel";
import { PaymentCalendar } from "./Calendar";
import { BigMoney, CategoryField, MoneyInput, Shop, useCategoryName } from "./parts";
import { Bare } from "./vault/Bare";
import { ChainBreaks, ChainWall, Relief, until, Weight } from "./vault/Chains";
import { Fallen, Register } from "./vault/Register";
import { relief } from "./vault/sums";
import { useTally } from "./vault/tally";

const PER: BudgetPeriod[] = ["week", "month", "quarter", "year"];
/** A price as time at work. */
function useHours() {
  const t = useT();
  return (cents: number, hourly: number) => {
    const h = cents / hourly;
    return h >= 1 ? t("budget.hoursN", { n: h < 10 ? (Math.round(h * 2) / 2).toLocaleString(locale()) : Math.round(h) }) : t("budget.minutesN", { n: Math.max(1, Math.round(h * 60)) });
  };
}

export function Recurring() {
  const t = useT();
  const q = useSubscriptions();
  const hours = useHours();
  const [edit, setEdit] = useState<BudgetRecurring | "new" | null>(null);
  const [cancel, setCancel] = useState<BudgetRecurring | null>(null);
  const [freed, setFreed] = useState<BudgetRecurring | null>(null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [ignored, setIgnored] = useState(false);
  const all = q.data?.items ?? [];
  const mine = all.filter((r) => r.status === "confirmed" && r.cents < 0 && !r.endedOn);
  const ended = all.filter((r) => r.status === "confirmed" && r.endedOn);
  const saved = -ended.reduce((n, r) => n + Math.min(0, r.yearCents), 0);
  const charged = ended.filter((r) => r.chargedAfter);
  const found = all.filter((r) => r.status === "detected" && r.cents < 0);
  const incomes = all.filter((r) => r.status !== "ignored" && r.cents > 0 && !r.endedOn);
  const passed = all.filter((r) => r.status === "ignored");
  const { year = 0, bills = 0, hourly = null, twins = [] } = q.data ?? {};
  const asked = mine.filter((r) => r.unused);
  const toggle = (id: string) => setOff((x) => (x.has(id) ? new Set([...x].filter((y) => y !== id)) : new Set([...x, id])));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  return (
    <>
      <PageHeader
        title={t("nav.recurring")}
        action={
          <button className="pill-red" onClick={() => setEdit("new")}>
            {t("budget.addRecurring")}
          </button>
        }
      />
      {q.isPending ? (
        <Skeleton className="h-80" />
      ) : !all.length ? (
        <Bare what="chains" title={t("budget.noRecurring")}>
          {t("budget.noRecurringLead")}
        </Bare>
      ) : (
        <div className="space-y-20">
          {mine.length > 0 && (
            <div className="space-y-16">
              {[false, true].map((bill) => {
                const items = mine.filter((r) => r.bill === bill);
                const sum = bill ? bills : year;
                return (
                  items.length > 0 && (
                    <Hanging key={String(bill)} title={t(bill ? "budget.billsTitle" : "budget.subsTitle")} items={items} month={Math.round(sum / 12)} say={!bill && hourly && year ? t("budget.subsHours", { hours: hours(year / 12, hourly) }) : ""} off={off} onClear={() => setOff((x) => new Set([...x].filter((id) => !items.some((r) => r.id === id))))} onOff={toggle} onEdit={setEdit} onCancel={setCancel} />
                  )
                );
              })}
              <p className="mt-4 max-w-[70ch] text-[14px] leading-relaxed text-ivory-400">{t("vault.chainsHint")}</p>
            </div>
          )}
          {charged.length > 0 && (
            <section>
              <SectionTitle>{t("budget.chargedTitle")}</SectionTitle>
              <ul>
                {charged.map((r) => (
                  <li key={r.id} className="row">
                    <button className="flex min-h-12 w-full items-center gap-4 py-2.5 text-left text-[15px]" onClick={() => setEdit(r)}>
                      <span className="h-5 w-1 shrink-0 rounded-[2px] bg-crimson-500" aria-hidden="true" />
                      <span className="min-w-0 flex-1 text-ivory-200">{t("budget.chargedAfter", { name: r.label, end: fmtDay(r.endedOn!), date: fmtDay(r.chargedAfter!) })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(asked.length > 0 || twins.length > 0) && (
            <section>
              <SectionTitle>{t("budget.worthALook")}</SectionTitle>
              <ul className="space-y-3">
                {twins.map((w) => (
                  <Twin key={w.ids.join()} w={w} all={all} onOpen={setEdit} />
                ))}
                {asked.map((r) => (
                  <Asked key={r.id} r={r} onCancel={() => setCancel(r)} />
                ))}
              </ul>
            </section>
          )}
          {found.length > 0 && (
            <section>
              <SectionTitle>{t("budget.found")}</SectionTitle>
              <p className="voice -mt-1 mb-6 max-w-[56ch] text-[16px] text-ivory-300">{t("budget.foundLead")}</p>
              <FlipList as="ul" className="flex flex-wrap gap-5">
                {found.map((r) => (
                  <Found key={r.id} r={r} onEdit={() => setEdit(r)} />
                ))}
              </FlipList>
            </section>
          )}
          {mine.length > 0 && (
            <section>
              <SectionTitle>{t("budget.calendar")}</SectionTitle>
              <PaymentCalendar shops={all} onOpen={(id) => setEdit(all.find((r) => r.id === id) ?? null)} />
            </section>
          )}
          {mine.length > 0 && q.data && <Register items={mine} months={q.data.months} onOpen={setEdit} />}
          {incomes.length > 0 && (
            <section>
              <SectionTitle>{t("budget.regularIncome")}</SectionTitle>
              <ul>
                {incomes.map((r) => (
                  <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                ))}
              </ul>
            </section>
          )}
          {ended.length > 0 && (
            <section>
              <SectionTitle>{t("budget.ended")}</SectionTitle>
              {saved > 0 && <p className="voice -mt-1 mb-4 text-[17px] text-ivory-300">{t("budget.endedSaves", { amount: euro(Math.round(saved / 12), { round: true }) })}</p>}
              <Fallen items={ended} onOpen={setEdit} />
            </section>
          )}
          {passed.length > 0 && (
            <section>
              <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" aria-expanded={ignored} onClick={() => setIgnored(!ignored)}>
                {t(passed.length > 1 ? "budget.ignoredN" : "budget.ignored1", { n: passed.length })}
              </button>
              {ignored && (
                <ul className="mt-3">
                  {passed.map((r) => (
                    <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
      {edit && <RecurringDialog r={edit === "new" ? null : edit} hourly={hourly} onClose={() => setEdit(null)} onCancel={(r) => (setEdit(null), setCancel(r))} />}
      {cancel && <CancelDialog r={cancel} onClose={() => setCancel(null)} onEnded={setFreed} />}
      {freed && <ChainBreaks r={freed} onDone={() => setFreed(null)} />}
    </>
  );
}

const SERVICES = ["music", "cloud", "ai", "vpn", "passwords", "gym", "office", "languages", "health-insurance", "mobile", "internet"] as const;
/** Two that do the same thing. */
function Twin({ w, all, onOpen }: { w: BudgetSubscriptions["twins"][number]; all: BudgetRecurring[]; onOpen: (r: BudgetRecurring) => void }) {
  const t = useT();
  const rs = w.ids.flatMap((id) => all.filter((r) => r.id === id));
  const kind = SERVICES.find((s) => s === w.service);
  return (
    <li className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4 pr-5">
      <span className="flex -space-x-3" aria-hidden="true">
        {rs.slice(0, 3).map((r) => (
          <Weight key={r.id} r={r} size={64} />
        ))}
      </span>
      <span className="min-w-0 flex-1 basis-56 text-[15px] text-ivory-200">
        {kind ? t("budget.twin", { n: rs.length, service: t(`budget.svc.${kind}`), names: rs.map((r) => r.label).join(", ") }) : t("budget.twinShop", { n: rs.length, shop: w.service })} {t("budget.twinSaves", { amount: euro(aMonth(w)) })}
      </span>
      <span className="flex flex-wrap gap-1">
        {rs.slice(0, 3).map((r) => (
          <button key={r.id} className="pill-ghost" onClick={() => onOpen(r)}>
            {kind ? r.label : euro(-r.cents)}
          </button>
        ))}
      </span>
    </li>
  );
}
function Asked({ r, onCancel }: { r: BudgetRecurring; onCancel: () => void }) {
  const t = useT();
  const yes = useBudgetAction(() => send("PATCH", `/recurring/${r.id}`, { used: true }));
  return (
    <li className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4 pr-5">
      <Weight r={r} size={64} />
      <span className="min-w-0 flex-1 basis-56 text-[15px] text-ivory-200">{t("budget.stillUsed", { name: r.label, amount: euro(r.paid, { round: true }) })}</span>
      <span className="flex gap-1">
        <button className="pill-line" disabled={yes.isPending} onClick={() => yes.mutate(undefined)} aria-label={`${t("budget.yes")}, ${r.label}`}>
          {t("budget.yes")}
        </button>
        <button className="pill-ghost" onClick={onCancel} aria-label={`${t("budget.no")}, ${r.label}`}>
          {t("budget.no")}
        </button>
      </span>
    </li>
  );
}

/** One that was spotted, waiting on a trolley to be hung or left. */
function Found({ r, onEdit }: { r: BudgetRecurring; onEdit: () => void }) {
  const t = useT();
  const set = useBudgetAction((status: "confirmed" | "ignored") => send("PATCH", `/recurring/${r.id}`, { status }));
  return (
    <li className="panel flex max-w-full items-center gap-5 p-4 pr-6">
      <button className="v-lift shrink-0" onClick={onEdit} aria-label={`${t("vault.edit")} ${r.label}`}>
        <Weight r={r} size={92} />
      </button>
      <div className="min-w-0">
        <p className="title truncate text-[17px] text-ivory-50">{r.label}</p>
        <p className="mt-1 text-[13px] leading-snug text-ivory-400">
          {t(`budget.per.${r.period}`)}{r.period !== "month" && `, ${t("budget.aMonth", { amount: euro(aMonth(r)) })}`}
          {r.nextDate && <span className="block">{t("budget.nextOn", { date: fmtDay(r.nextDate) })}</span>}
          {r.rise && <span className="block text-ember-400">{t("budget.rose", { from: euro(r.rise.from), to: euro(r.rise.to), date: fmtDay(r.rise.date) })}</span>}
          {r.early && <span className="block text-ivory-500">{t("budget.earlyLine")}</span>}
        </p>
        <span className="mt-3 flex gap-1">
          <button className="pill-line" disabled={set.isPending} onClick={() => set.mutate("confirmed")} aria-label={`${t("budget.confirm")} ${r.label}`}>
            {t("vault.hang")}
          </button>
          <button className="pill-ghost" disabled={set.isPending} onClick={() => set.mutate("ignored")} aria-label={`${t("budget.ignore")} ${r.label}`}>
            {t("budget.ignore")}
          </button>
        </span>
      </div>
    </li>
  );
}

/** The last amounts, as small steps: a price that rises shows at once. */
function History({ r }: { r: BudgetRecurring }) {
  const xs = r.history.map((h) => Math.abs(h.cents));
  if (xs.length < 2) return <span className="hidden w-20 md:block" />;
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
  const y = (v: number) => (hi === lo ? 14 : 24 - ((v - lo) / (hi - lo)) * 20);
  const w = 80 / xs.length;
  return (
    <svg width="80" height="28" className="hidden shrink-0 md:block" aria-hidden="true">
      <path d={xs.map((v, i) => `${i ? "V" : "M0 "}${y(v)}H${(i + 1) * w}`).join("")} fill="none" stroke={r.rise ? "rgb(var(--ember-400))" : "rgb(var(--ivory-500))"} strokeWidth="1.5" />
    </svg>
  );
}

export function Row({ r, onEdit }: { r: BudgetRecurring; onEdit: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const set = useBudgetAction((status: "confirmed" | "ignored") => send("PATCH", `/recurring/${r.id}`, { status }));
  const detail = [t(`budget.per.${r.period}`), r.endedOn && t("budget.endedOn", { date: fmtDay(r.endedOn) }), r.endsOn && t("budget.endsOn", { date: fmtDay(r.endsOn) }), r.nextDate && (r.late ? t("budget.expectedOn", { date: fmtDay(r.nextDate) }) : t("budget.nextOn", { date: fmtDay(r.nextDate) })), r.categoryId && name(r.categoryId)].filter(Boolean).join(", ");
  const soon = !r.endedOn && r.cents < 0 && r.status !== "ignored";
  return (
    <li className="row flex flex-wrap items-center gap-x-5 gap-y-1 py-2.5">
      <Shop brand={r.brand} label={r.label} size={36} />
      <button className="min-w-0 flex-1 basis-40 py-1 text-left sm:basis-52" onClick={onEdit}>
        <span className="block truncate text-[15px] text-ivory-100">{r.label}</span>
        <span className={`block text-[13px] ${r.late && r.status === "confirmed" ? "text-ember-400" : "text-ivory-500"}`}>{detail}</span>
        {r.rise && r.status !== "ignored" && <span className="block text-[13px] text-ember-400">{t("budget.rose", { from: euro(r.rise.from), to: euro(r.rise.to), date: fmtDay(r.rise.date) })}</span>}
        {soon && r.trialEnd && until(r.trialEnd) >= 0 && <span className="block text-[13px] text-ember-400">{t("budget.trialUntil", { date: fmtDay(r.trialEnd) })}</span>}
        {soon && r.cancelBy && until(r.cancelBy) >= 0 && until(r.cancelBy) <= 60 && r.cancelBy !== r.trialEnd && <span className="block text-[13px] text-ember-400">{t("budget.cancelByLine", { date: fmtDay(r.cancelBy) })}</span>}
        {r.early && r.status === "detected" && <span className="block text-[13px] text-ivory-500">{t("budget.earlyLine")}</span>}
      </button>
      <History r={r} />
      <span className="num w-28 text-right text-[15px]">
        <span className={r.cents > 0 ? "text-sage-400" : "text-ivory-50"}>
          {r.anyAmount && !r.manual && new Set(r.history.map((h) => h.cents)).size > 2 ? "≈ " : ""}
          {euro(Math.abs(r.cents))}
        </span>
        {r.period !== "month" && <span className="block text-[13px] text-ivory-400">{t("budget.aMonth", { amount: euro(aMonth(r)) })}</span>}
      </span>
      {r.status !== "confirmed" && (
        <span className="flex gap-1 max-sm:w-full max-sm:justify-end">
          <button className="pill-line" onClick={() => set.mutate("confirmed")} aria-label={`${t("budget.confirm")} ${r.label}`}>
            {t("budget.confirm")}
          </button>
          {r.status === "detected" && (
            <button className="pill-ghost" onClick={() => set.mutate("ignored")} aria-label={`${t("budget.ignore")} ${r.label}`}>
              {t("budget.ignore")}
            </button>
          )}
        </span>
      )}
    </li>
  );
}

/** Subscriptions, or bills: what they come to in a month, and under it the weights that make that sum. */
function Hanging({ title, items, month, say, off, onClear, ...wall }: { title: string; items: BudgetRecurring[]; month: number; say: string; off: ReadonlySet<string>; onClear: () => void; onOff: (id: string) => void; onEdit: (r: BudgetRecurring) => void; onCancel: (r: BudgetRecurring) => void }) {
  const t = useT();
  const less = Math.round(relief(items, off) / 12);
  const shown = useTally(Math.max(0, month - less));
  const back = items.filter((r) => r.paidBack).reduce((n, r) => n + aMonth(r), 0);
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <BigMoney cents={shown} className={`text-[clamp(3rem,6vw,4.6rem)] ${less ? "text-sage-400" : "text-ivory-50"}`} />
          <span className="text-[17px] text-ivory-200">{t("budget.perMonthShort")}</span>
        </p>
        {less > 0 && <Relief month={less} n={items.filter((r) => off.has(r.id)).length} onClear={onClear} />}
      </div>
      <p className="mb-8 mt-3 max-w-[70ch] text-[16px] text-ivory-200">
        {back > 0 && t("budget.paidBackLine", { all: euro(month + back), back: euro(back) })} {say}
      </p>
      <ChainWall items={items} off={off} {...wall} />
    </section>
  );
}

function RecurringDialog({ r, hourly, onClose, onCancel }: { r: BudgetRecurring | null; hourly: number | null; onClose: () => void; onCancel: (r: BudgetRecurring) => void }) {
  const t = useT();
  const [label, setLabel] = useState(r?.label ?? "");
  const [amount, setAmount] = useState(r ? centsInput(Math.abs(r.cents)) : "");
  const [way, setWay] = useState<"out" | "in">(r && r.cents > 0 ? "in" : "out");
  const [period, setPeriod] = useState<BudgetPeriod>(r?.period ?? "month");
  const [date, setDate] = useState(r?.nextDate ?? todayLocal());
  const [category, setCategory] = useState(r?.categoryId ?? null);
  const [remind, setRemind] = useState(r?.remind === null || !r ? "" : String(r.remind));
  const [trial, setTrial] = useState(r?.trialEnd ?? "");
  const [notice, setNotice] = useState(r?.notice ? String(r.notice) : "");
  const [bound, setBound] = useState(r?.commitUntil ?? "");
  const [stops, setStops] = useState(r?.endsOn ?? "");
  const [contract, setContract] = useState(!!(r?.trialEnd || r?.notice || r?.commitUntil));
  const hours = useHours();
  const terms = { trialEnd: trial || null, notice: notice ? Number(notice) : null, commitUntil: bound || null };
  const settings = useSettings().data;
  const cents = typedCents(amount);
  const signed = (way === "in" ? 1 : -1) * Math.abs(cents ?? 0);
  const save = useBudgetAction(
    () =>
      r
        ? send("PATCH", `/recurring/${r.id}`, { label: label.trim(), categoryId: category, status: "confirmed", ...(signed !== r.cents ? { cents: signed } : {}), ...(period !== r.period ? { period } : {}), ...(date !== r.nextDate && !r.endedOn ? { date } : {}), ...(remind !== (r.remind === null ? "" : String(r.remind)) ? { remind: remind === "" ? null : Number(remind) } : {}), ...(signed < 0 ? terms : {}), ...(!r.endedOn && stops !== (r.endsOn ?? "") ? { endedOn: stops || null } : {}) })
        : send("POST", "/recurring", { label: label.trim(), cents: signed, period, date, categoryId: category, ...(remind === "" ? {} : { remind: Number(remind) }), ...(signed < 0 ? terms : {}), ...(stops ? { endedOn: stops } : {}) }),
    onClose,
  );
  const end = useBudgetAction((endedOn: string | null) => send("PATCH", `/recurring/${r!.id}`, { endedOn }), (_, v) => (toast(t(v ? "budget.endedDone" : "budget.resumed", { name: r!.label })), onClose()));
  const drop = useBudgetAction(() => (r!.manual ? send("DELETE", `/recurring/${r!.id}`) : send("PATCH", `/recurring/${r!.id}`, { status: "ignored" })), onClose);
  return (
    <Dialog
      title={r?.label ?? t("budget.addRecurring")}
      onClose={onClose}
      footer={
        <>
          {r && r.status !== "ignored" && (
            <button className="pill-ghost mr-auto text-crimson-300" onClick={() => drop.mutate(undefined)}>
              {t(r.manual ? "common.delete" : "budget.ignore")}
            </button>
          )}
          <button className="pill-red" form="recurring" disabled={!label.trim() || !cents || !date || save.isPending}>
            {t(r && r.status !== "confirmed" ? "budget.confirm" : "common.save")}
          </button>
        </>
      }
    >
      <form id="recurring" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
        {!r && (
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
        <MoneyInput big autoFocus={!r} value={amount} onChange={setAmount} aria-label={t("budget.amount")} />
        {r && r.cents < 0 && r.paid > 0 && r.since && (
          <p className="-mt-1 text-[15px] leading-relaxed text-ivory-300">
            {t("budget.paidSince", { amount: euro(r.paid), date: fmtSpan(r.since) })} {hourly ? t("budget.monthHours", { amount: euro(aMonth(r)), hours: hours(aMonth(r), hourly) }) : ""}
          </p>
        )}
        <Field label={t("budget.name")} hint={r ? undefined : t("budget.recurringNameHint")}>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
        </Field>
        <Segmented label={t("budget.every")} value={period} options={PER.map((p) => [p, t(`budget.period.${p}`)] as const)} onChange={setPeriod} className="flex w-full" />
        {!r?.endedOn && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("budget.nextDate")}>
              <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field label={t("budget.stopsOn")} hint={t("common.optional")}>
              <input type="date" className="field num" value={stops} min={date} onChange={(e) => setStops(e.target.value)} />
            </Field>
          </div>
        )}
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.category")}</p>
          <CategoryField value={category} onChange={setCategory} />
        </div>
        {signed <= 0 && !r?.endedOn && (
          <Field label={t("budget.remind")}>
            <select className="field" value={remind} onChange={(e) => setRemind(e.target.value)}>
              <option value="">{(period === "year" || period === "quarter") && settings?.renewalDays ? t("budget.remindDefault", { n: settings.renewalDays }) : t("budget.remindNone")}</option>
              {(period === "year" || period === "quarter") && <option value="0">{t("budget.remindNever")}</option>}
              {[...new Set([1, 3, 7, 14, 30, ...(remind && remind !== "0" ? [Number(remind)] : [])])].sort((a, b) => a - b).map((n) => (
                <option key={n} value={n}>
                  {t(n === 1 ? "budget.remind1" : "budget.remindN", { n })}
                </option>
              ))}
            </select>
          </Field>
        )}
        {signed < 0 && !r?.endedOn && (
          <div>
            <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" aria-expanded={contract} onClick={() => setContract(!contract)}>
              {t("budget.contract")}
            </button>
            {contract && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label={t("budget.trialEnd")} hint={t("common.optional")}>
                  <input type="date" className="field num" value={trial} onChange={(e) => setTrial(e.target.value)} />
                </Field>
                <Field label={t("budget.boundUntil")} hint={t("common.optional")}>
                  <input type="date" className="field num" value={bound} onChange={(e) => setBound(e.target.value)} />
                </Field>
                <Field label={t("budget.notice")} hint={t("common.optional")}>
                  <select className="field" value={notice} onChange={(e) => setNotice(e.target.value)}>
                    <option value="">{t("budget.noticeUnknown")}</option>
                    {[...new Set([1, 2, 7, 10, 14, 30, 60, 90, ...(notice ? [Number(notice)] : [])])].sort((a, b) => a - b).map((n) => (
                      <option key={n} value={n}>
                        {t("budget.daysBefore", { n })}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
          </div>
        )}
        {r?.status === "confirmed" && r.cents < 0 && (
          <div className="panel-quiet flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="min-w-0 flex-1 basis-56 text-[13px] leading-relaxed text-ivory-400">{r.endedOn ? t("budget.endedLead", { date: fmtDay(r.endedOn) }) : t("budget.endLead")}</p>
            <span className="flex flex-wrap gap-1">
              <button type="button" className={r.endedOn ? "pill-line" : "pill-ghost"} onClick={() => end.mutate(r.endedOn ? null : todayLocal())} disabled={end.isPending}>
                {t(r.endedOn ? "budget.resume" : "budget.end")}
              </button>
              {!r.endedOn && (
                <button type="button" className="pill-line" onClick={() => onCancel(r)}>
                  {t("budget.howCancel")}
                </button>
              )}
            </span>
          </div>
        )}
        {r && r.history.length > 0 && (
          <section>
            <p className="mb-1 text-sm font-medium text-ivory-200">{t("budget.lastPayments")}</p>
            <ul>
              {[...r.history]
                .reverse()
                .slice(0, 6)
                .map((h, i) => (
                  <li key={i} className="row flex justify-between py-1.5 text-[13px] text-ivory-400">
                    <span className="first-letter:uppercase">{fmtDayFull(h.date)}</span>
                    <span className="num text-ivory-200">{euro(Math.abs(h.cents))}</span>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </form>
    </Dialog>
  );
}
