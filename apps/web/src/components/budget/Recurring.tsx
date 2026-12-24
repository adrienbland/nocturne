import type { BudgetPeriod, BudgetRecurring, BudgetSubscriptions } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Dialog, Empty, Field, LoadError, PageHeader, SectionTitle, Segmented, Skeleton } from "../ui";
import { centsInput, euro, fmtDay, fmtDayFull, fmtMonth, fmtSpan, send, typedCents, useBudgetAction, useSettings, useSubscriptions, locale } from "./data";
import { CancelDialog } from "./Cancel";
import { PaymentCalendar } from "./Calendar";
import { BigMoney, CategoryField, MoneyInput, Shop, useCategoryName } from "./parts";

const DAY = 86_400_000;
const PER: BudgetPeriod[] = ["week", "month", "quarter", "year"];
/** Days from today to a date. */
const until = (d: string) => Math.round((Date.parse(d) - Date.parse(todayLocal())) / DAY);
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
  const [ignored, setIgnored] = useState(false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const all = q.data?.items ?? [];
  const mine = all.filter((r) => r.status === "confirmed" && r.cents < 0 && !r.endedOn);
  const ended = all.filter((r) => r.status === "confirmed" && r.endedOn);
  const saved = -ended.reduce((n, r) => n + Math.min(0, r.yearCents), 0);
  const charged = ended.filter((r) => r.chargedAfter);
  const found = all.filter((r) => r.status === "detected" && r.cents < 0);
  const incomes = all.filter((r) => r.status !== "ignored" && r.cents > 0 && !r.endedOn);
  const off = all.filter((r) => r.status === "ignored");
  const { year = 0, bills = 0, hourly = null, twins = [] } = q.data ?? {};
  const main = year || bills;
  const asked = mine.filter((r) => r.unused);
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
        <Empty title={t("budget.noRecurring")}>{t("budget.noRecurringLead")}</Empty>
      ) : (
        <div className="space-y-16">
          {mine.length > 0 && (
            <section>
              <BigMoney cents={main} className="text-[clamp(3.6rem,9vw,6.5rem)] text-ivory-50" />
              <p className="voice mt-4 max-w-[52ch] text-[17px] text-ivory-300">
                {t(year ? "budget.subsLine" : "budget.billsOnly", { amount: euro(Math.round(main / 12), { round: true }) })} {hourly && year ? t("budget.subsHours", { hours: hours(year / 12, hourly) }) : ""} {year > 0 && bills > 0 && t("budget.subsBills", { amount: euro(bills, { round: true }) })}
              </p>
              <Strip items={mine} />
            </section>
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
              <ul>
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
              <p className="-mt-1 mb-4 max-w-[56ch] text-sm leading-relaxed text-ivory-400">{t("budget.foundLead")}</p>
              <ul>
                {found.map((r) => (
                  <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                ))}
              </ul>
            </section>
          )}
          {mine.length > 0 && (
            <section>
              <SectionTitle>{t("budget.calendar")}</SectionTitle>
              <PaymentCalendar onOpen={(id) => setEdit(all.find((r) => r.id === id) ?? null)} />
            </section>
          )}
          {mine.length > 0 && (
            <section>
              <SectionTitle>{t("budget.confirmed")}</SectionTitle>
              <ul>
                {mine.map((r) => (
                  <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                ))}
              </ul>
            </section>
          )}
          {mine.length > 1 && q.data && <Lives items={[...mine, ...ended]} months={q.data.months} />}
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
              {saved > 0 && <p className="voice -mt-1 mb-4 text-[17px] text-ivory-300">{t("budget.endedSaves", { amount: euro(saved, { round: true }) })}</p>}
              <ul>
                {ended.map((r) => (
                  <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                ))}
              </ul>
            </section>
          )}
          {off.length > 0 && (
            <section>
              <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" aria-expanded={ignored} onClick={() => setIgnored(!ignored)}>
                {t(off.length > 1 ? "budget.ignoredN" : "budget.ignored1", { n: off.length })}
              </button>
              {ignored && (
                <ul className="mt-3">
                  {off.map((r) => (
                    <Row key={r.id} r={r} onEdit={() => setEdit(r)} />
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      )}
      {edit && <RecurringDialog r={edit === "new" ? null : edit} hourly={hourly} onClose={() => setEdit(null)} onCancel={(r) => (setEdit(null), setCancel(r))} />}
      {cancel && <CancelDialog r={cancel} onClose={() => setCancel(null)} />}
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
    <li className="row flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
      <span className="flex -space-x-2" aria-hidden="true">
        {rs.slice(0, 3).map((r) => (
          <Shop key={r.id} brand={r.brand} label={r.label} size={32} />
        ))}
      </span>
      <span className="min-w-0 flex-1 basis-56 text-[15px] text-ivory-200">
        {kind ? t("budget.twin", { n: rs.length, service: t(`budget.svc.${kind}`), names: rs.map((r) => r.label).join(", ") }) : t("budget.twinShop", { n: rs.length, shop: w.service })} {t("budget.twinSaves", { amount: euro(w.yearCents, { round: true }) })}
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
    <li className="row flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
      <Shop brand={r.brand} label={r.label} size={32} />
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

/** Since when each one runs, on one scale: solid while it is paid, hatched up to the next payment. */
function Lives({ items, months }: { items: BudgetRecurring[]; months: BudgetSubscriptions["months"] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const known = items.filter((r) => r.since).sort((a, b) => (a.since! < b.since! ? -1 : 1));
  const last = months.filter((m) => m.cents);
  if (known.length < 2) return null;
  const from = Date.parse(known[0]!.since!);
  const to = Date.parse(todayLocal()) + 31 * DAY;
  const at = (d: string) => Math.min(100, Math.max(0, ((Date.parse(d) - from) / (to - from)) * 100));
  const now = at(todayLocal());
  const top = Math.max(1, ...months.map((m) => m.cents));
  return (
    <section>
      <SectionTitle>{t("budget.lives")}</SectionTitle>
      <div className="grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="min-w-0">
          <ul className="space-y-3">
            {(all ? known : known.slice(0, 12)).map((r) => {
              const stop = r.endedOn ?? todayLocal();
              return (
                <li key={r.id} className="grid gap-1.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center sm:gap-4">
                  <span className={`flex items-baseline justify-between gap-3 truncate text-[13px] ${r.endedOn ? "text-ivory-500" : "text-ivory-200"}`}>
                    <span className="truncate">{r.label}</span>
                    <span className="num text-ivory-500 sm:hidden">{euro(r.paid, { round: true })}</span>
                  </span>
                  <span className="relative block h-5" title={t("budget.paidSince", { amount: euro(r.paid), date: fmtSpan(r.since!) })}>
                    <span className={`absolute inset-y-1 rounded-[2px] ${r.endedOn ? "bg-ink-550" : "bg-ivory-200"}`} style={{ left: `${at(r.since!)}%`, width: `${Math.max(0.6, at(stop) - at(r.since!))}%` }} />
                    {!r.endedOn && <span className="hatch absolute inset-y-1 text-ivory-500" style={{ left: `calc(${now}% + 2px)`, right: `${100 - at(r.nextDate ?? stop)}%` }} />}
                    {r.rise && <span className="absolute inset-y-0 w-0.5 bg-ember-400" style={{ left: `${at(r.rise.date)}%` }} />}
                    <span className="num absolute top-1/2 hidden -translate-y-1/2 text-xs font-semibold text-ink-950 sm:block" style={{ right: `calc(${100 - at(stop)}% + 6px)` }}>
                      {at(stop) - at(r.since!) > 14 ? euro(r.paid, { round: true }) : ""}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="num mt-2 flex justify-between text-xs text-ivory-500 sm:ml-[10rem]">
            <span>{fmtDay(known[0]!.since!, { month: "short", year: "numeric" })}</span>
            <span>{t("home.today")}</span>
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-ivory-500">
            {t("budget.livesHint")} {known.some((r) => r.rise) && t("budget.livesRise")}
          </p>
          {known.length > 12 && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-3" onClick={() => setAll(!all)}>
              {all ? t("budget.less") : t("budget.moreN", { n: known.length - 12 })}
            </button>
          )}
        </div>
        {last.length > 1 && (
          <figure className="min-w-0">
            <div className="flex h-36 items-end gap-1 border-b border-ink-600" role="img" aria-label={`${t("budget.eachMonth")} : ${last.map((m) => `${fmtMonth(m.month)} ${euro(m.cents, { round: true })}`).join(", ")}`}>
              {months.map((m, i) => (
                <span key={m.month} className="flex h-full flex-1 flex-col justify-end" title={`${fmtMonth(m.month)}, ${euro(m.cents)}`}>
                  <span className={`rounded-t-[2px] ${i === months.length - 1 ? "hatch text-ivory-200 ring-1 ring-inset ring-ivory-400" : "bg-ivory-200"}`} style={{ height: `${(m.cents / top) * 100}%` }} />
                </span>
              ))}
            </div>
            <div className="num mt-1.5 flex gap-1 text-xs text-ivory-500" aria-hidden="true">
              {months.map((m) => (
                <span key={m.month} className="flex-1 text-center">
                  {fmtDay(m.month, { month: "narrow" })}
                </span>
              ))}
            </div>
            <figcaption className="mt-3 text-[13px] leading-relaxed text-ivory-400">{t("budget.eachMonthLine", { amount: euro(top, { round: true }) })}</figcaption>
          </figure>
        )}
      </div>
    </section>
  );
}

/** The 31 days to come: each payment at its place, as tall as it weighs. */
function Strip({ items }: { items: BudgetRecurring[] }) {
  const t = useT();
  const [on, setOn] = useState<number | null>(null);
  const say = (r: BudgetRecurring) => `${r.label}, ${euro(-r.cents)}, ${fmtDayFull(r.nextDate!)}`;
  const today = todayLocal();
  const at = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / DAY);
  const soon = items.filter((r) => r.nextDate && at(r.nextDate) <= 31).map((r) => ({ r, day: Math.max(0, at(r.nextDate!)) }));
  const max = Math.max(1, ...soon.map((s) => -s.r.cents));
  const total = soon.reduce((n, s) => n - s.r.cents, 0);
  const label = (n: number) => fmtDay(new Date(Date.parse(today) + n * DAY).toISOString().slice(0, 10), { day: "numeric", month: "short" });
  if (!soon.length) return null;
  return (
    <figure className="mt-9">
      <div className="relative h-24 border-b border-ink-600">
        {soon.map(({ r, day }, i) => (
          <button
            key={r.id}
            type="button"
            aria-label={say(r)}
            onPointerEnter={() => setOn(i)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setOn(null)}
            onFocus={() => setOn(i)}
            onBlur={() => setOn(null)}
            onClick={() => setOn(i)}
            className="absolute inset-y-0 flex w-6 items-end justify-center rounded-[3px]"
            style={{ left: `calc(${(day / 31) * 100}% - ${(day / 31) * 24}px)` }}
          >
            <span
              className={`hatch block w-3 rounded-t-[3px] ring-1 ring-inset transition-colors ${on === i ? "bg-ivory-100 text-ivory-100 ring-ivory-100" : "text-ivory-300 ring-ivory-500"}`}
              style={{ height: `${Math.max(9, (Math.sqrt(-r.cents) / Math.sqrt(max)) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      <div className="num mt-2 flex justify-between text-xs text-ivory-500">
        {[0, 10, 20, 31].map((n) => (
          <span key={n}>{n ? label(n) : t("home.today")}</span>
        ))}
      </div>
      <figcaption className="mt-3 text-[13px] text-ivory-400">{on !== null && soon[on] ? <span className="text-ivory-100">{say(soon[on].r)}</span> : t("budget.next31", { amount: euro(total), n: soon.length })}</figcaption>
    </figure>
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
  const detail = [t(`budget.per.${r.period}`), r.endedOn && t("budget.endedOn", { date: fmtDay(r.endedOn) }), r.nextDate && (r.late ? t("budget.expectedOn", { date: fmtDay(r.nextDate) }) : t("budget.nextOn", { date: fmtDay(r.nextDate) })), r.categoryId && name(r.categoryId)].filter(Boolean).join(", ");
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
        {r.period !== "year" && <span className="block text-[13px] text-ivory-500">{t("budget.aYear", { amount: euro(Math.abs(r.yearCents), { round: true }) })}</span>}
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
  const [contract, setContract] = useState(!!(r?.trialEnd || r?.notice || r?.commitUntil));
  const hours = useHours();
  const terms = { trialEnd: trial || null, notice: notice ? Number(notice) : null, commitUntil: bound || null };
  const settings = useSettings().data;
  const cents = typedCents(amount);
  const signed = (way === "in" ? 1 : -1) * Math.abs(cents ?? 0);
  const save = useBudgetAction(
    () =>
      r
        ? send("PATCH", `/recurring/${r.id}`, { label: label.trim(), categoryId: category, status: "confirmed", ...(signed !== r.cents ? { cents: signed } : {}), ...(period !== r.period ? { period } : {}), ...(date !== r.nextDate && !r.endedOn ? { date } : {}), ...(remind !== (r.remind === null ? "" : String(r.remind)) ? { remind: remind === "" ? null : Number(remind) } : {}), ...(signed < 0 ? terms : {}) })
        : send("POST", "/recurring", { label: label.trim(), cents: signed, period, date, categoryId: category, ...(remind === "" ? {} : { remind: Number(remind) }), ...(signed < 0 ? terms : {}) }),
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
            {t("budget.paidSince", { amount: euro(r.paid), date: fmtSpan(r.since) })} {hourly ? t("budget.yearHours", { amount: euro(-r.yearCents, { round: true }), hours: hours(-r.yearCents, hourly) }) : ""}
          </p>
        )}
        <Field label={t("budget.name")} hint={r ? undefined : t("budget.recurringNameHint")}>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} />
        </Field>
        <Segmented label={t("budget.every")} value={period} options={PER.map((p) => [p, t(`budget.period.${p}`)] as const)} onChange={setPeriod} className="flex w-full" />
        {!r?.endedOn && (
          <Field label={t("budget.nextDate")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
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
