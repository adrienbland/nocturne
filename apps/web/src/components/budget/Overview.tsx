import type { BudgetOverview, BudgetRemaining } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { Link, Redirect } from "wouter";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { Dialog, Field, LoadError, SectionTitle, Segmented, Skeleton, SwitchRow } from "../ui";
import { CategoryBars, ForecastChart, MonthsChart } from "./charts";
import { centsInput, errorText, euro, fmtDay, fmtDayShort, linkClass, send, typedCents, useAccounts, useBudgetAction, useInsights, useOverview, useRecurring, useSavings, useSettings, useShared, useSorting } from "./data";
import { OperationDialog } from "./OperationForm";
import { BigMoney, MoneyInput, Shop, useCategoryName } from "./parts";
import { PaceChart, useChange } from "./story";

export function Overview() {
  const t = useT();
  const q = useOverview();
  const accounts = useAccounts();
  const recurring = useRecurring();
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (q.isPending || accounts.isPending || recurring.isPending)
    return (
      <div className="space-y-10">
        <Skeleton className="h-56" />
        <Skeleton className="h-64" />
      </div>
    );
  const o = q.data;
  if (!o || (!accounts.data?.some((a) => a.operations) && !recurring.data?.length)) return <Redirect to="/budget/start" replace />;
  return (
    <div className="space-y-14 md:space-y-20">
      <Hero
        o={o}
        actions={
          <>
            <button className="pill-red" onClick={() => setAdding(true)}>
              <span className="max-sm:sr-only">{t("budget.addOperation")}</span>
              <span className="sm:hidden" aria-hidden="true">
                {t("common.add")}
              </span>
            </button>
            <button className="pill-ghost px-3" onClick={() => setSettings(true)} aria-label={t("budget.settings")} title={t("budget.settings")}>
              <Icon name="settings" className="size-[18px]" />
            </button>
          </>
        }
      />
      {o.summary.attention.length > 0 && <Attention items={o.summary.attention} />}
      <section>
        <SectionTitle
          action={
            <Link href="/budget/forecast" className={linkClass}>
              {t("budget.whatIf")}
            </Link>
          }
        >
          {t("budget.forecast")}
        </SectionTitle>
        <LowestPoint o={o} />
        <ForecastChart days={o.forecast} payday={o.summary.nextPayday} />
      </section>
      {!accounts.data?.some((a) => a.operations) ? (
        <section>
          <SectionTitle>{t("budget.byCategory")}</SectionTitle>
          <p className="mb-4 max-w-[56ch] text-[15px] leading-relaxed text-ivory-300">{t("budget.noOpsYet")}</p>
          <Link href="/budget/start?step=operations" className="pill-line">
            {t("budget.importTitle")}
          </Link>
        </section>
      ) : (
      <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
        <Spending o={o} />
        <section>
          <SectionTitle
            action={
              <Link href="/budget/reports" className={linkClass}>
                {t("budget.reports")}
              </Link>
            }
          >
            {t("budget.months")}
          </SectionTitle>
          <MonthsLine o={o} />
          <MonthsChart months={o.months} />
        </section>
      </div>
      )}
      {accounts.data?.some((a) => a.operations) && <Changes />}
      <Further />
      {adding && <OperationDialog onClose={() => setAdding(false)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  );
}

/** The month against the usual one, and what explains the gap, a sentence each. */
function Changes() {
  const t = useT();
  const say = useChange();
  const i = useInsights().data;
  if (!i || (!i.pace.usual.length && !i.pace.before.length)) return null;
  const at = i.pace.now.length - 1;
  const gap = (i.pace.now[at] ?? 0) - (i.pace.usual[Math.min(at, i.pace.usual.length - 1)] ?? i.pace.before[at] ?? 0);
  return (
    <section>
      <SectionTitle>{t("budget.pace")}</SectionTitle>
      <Say>{t(Math.abs(gap) < 1000 ? "budget.paceSame" : gap > 0 ? "budget.paceMore" : "budget.paceLess", { amount: euro(Math.abs(gap), { round: true }) })}</Say>
      <div className="grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <PaceChart i={i} />
        {i.changes.length > 0 && (
          <ul>
            {i.changes.slice(0, 4).map((c) => (
              <li key={c.categoryId ?? "none"} className="row flex items-center gap-4 py-3">
                <span className={`h-8 w-1 shrink-0 rounded-[2px] ${c.now > c.before ? "bg-ember-500" : "bg-sage-500"}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[15px] leading-snug text-ivory-200">{say(c)}</span>
                {c.shop && <Shop brand={c.shop.brand} label={c.shop.label} size={28} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The pages behind the figures, each with what it says right now or what it is for. */
function Further() {
  const t = useT();
  const s = useShared().data;
  const net = s ? s.owedToMe - s.owedByMe : 0;
  const savings = useSavings().data;
  const sorting = useSorting().data;
  const left = sorting ? sorting.shops.length + sorting.transfers.length : 0;
  const rows = [
    ["/budget/savings", "budget.savings", savings?.accounts.length ? t("budget.furtherSavings", { amount: euro(savings.total, { round: true }), year: euro(savings.expected, { round: true }) }) : t("budget.furtherNoSavings")],
    ["/budget/sort", "budget.sortTitle", left ? t("budget.furtherSort", { n: left }) : t("budget.furtherSorted")],
    ["/budget/reports", "budget.reports", t("budget.furtherReports")],
    ["/budget/year", "budget.yearReview", t("budget.furtherYear")],
    ["/budget/forecast", "budget.whatIf", t("budget.furtherWhatIf")],
    ["/budget/shared", "budget.sharing", net > 0 ? t("budget.furtherOwed", { amount: euro(net) }) : net < 0 ? t("budget.furtherOwing", { amount: euro(-net) }) : t("budget.furtherShared")],
  ] as const;
  return (
    <section>
      <SectionTitle>{t("budget.further")}</SectionTitle>
      <ul>
        {rows.map(([href, key, text]) => (
          <li key={href} className="row">
            <Link href={href} className="group grid min-h-14 items-center gap-x-8 py-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <span className="text-[17px] text-ivory-100 group-hover:text-ivory-50">{t(key)}</span>
              <span className="text-sm text-ivory-400">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What is left, as a rule: solid what is free, hatched what is already promised. Opening it shows the sum. */
function Hero({ o, actions }: { o: BudgetOverview; actions: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { summary: s, detail: d } = o;
  const kept = d.subscriptionsTotal + d.envelopesTotal - Math.min(0, d.planned);
  const held = Math.max(1, s.balance + Math.max(0, d.planned));
  const free = Math.max(0, Math.min(1, s.remaining / held));
  const today = s.nextPayday === o.forecast[0]?.date;
  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h1 className="title text-[19px] text-ivory-200">{t("budget.remaining")}</h1>
        <div className="flex items-center gap-1">{actions}</div>
      </div>
      <p className={`mt-3 md:mt-1 ${s.remaining < 0 ? "text-loss-500" : "text-ivory-50"}`}>
        <BigMoney cents={s.remaining} className="text-[clamp(5.2rem,17vw,11.5rem)]" />
      </p>
      <p className="voice mt-5 max-w-[40ch] text-[clamp(1.15rem,2vw,1.6rem)] text-ivory-300">
        {today
          ? t("budget.untilToday")
          : s.remaining > 0
            ? t(s.daysLeft === 1 ? "budget.until1" : "budget.until", { date: fmtDay(s.nextPayday), n: s.daysLeft, amount: euro(s.perDay, { round: s.perDay >= 1000 }) })
            : t("budget.untilShort", { date: fmtDay(s.nextPayday), n: s.daysLeft })}
      </p>
      {!today && s.remaining > 0 && s.daysLeft > 1 && (
        <p className="mt-3 text-[17px] text-ivory-100">{s.today >= 100 ? t("budget.todayLeft", { amount: euro(s.today, { round: s.today >= 1000 }) }) : s.today >= 0 ? t("budget.todayDone") : t("budget.todayOver", { amount: euro(-s.today, { round: s.today <= -1000 }) })}</p>
      )}
      <button type="button" className="group mt-8 block w-full text-left" aria-expanded={open} aria-controls="budget-sum" onClick={() => setOpen(!open)}>
        <span className="relative block h-5 w-full overflow-hidden rounded-[2px] md:h-6" aria-hidden="true">
          <span className="hatch absolute inset-0 text-ivory-600" />
          <span className="absolute inset-y-0 left-0 bg-ivory-100" style={{ width: `${free * 100}%` }} />
          {free > 0 && free < 1 && <span className="absolute inset-y-0 w-[3px] bg-ink-950" style={{ left: `calc(${free * 100}% - 1px)` }} />}
        </span>
        <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[13px] text-ivory-400">
          <span>{t("budget.ruleFree")}</span>
          <span>{kept > 0 ? t("budget.ruleKept", { amount: euro(kept, { round: true }) }) : t("budget.ruleNone")}</span>
        </span>
        <span className="link mt-3 inline-block group-hover:text-ivory-50">{t(open ? "budget.hideSum" : "budget.showSum")}</span>
      </button>
      {open && <Sum id="budget-sum" d={d} payday={s.nextPayday} />}
    </section>
  );
}

/** The sum, set like a page of accounts. */
function Sum({ id, d, payday }: { id: string; d: BudgetRemaining; payday: string }) {
  const t = useT();
  const { name } = useCategoryName();
  const Head = ({ label, cents }: { label: string; cents: number }) => (
    <div className="flex items-baseline justify-between gap-6 pt-4 text-[15px]">
      <dt className="text-ivory-100">{label}</dt>
      <dd className="num text-ivory-50">{euro(cents, { sign: true })}</dd>
    </div>
  );
  const Line = ({ label, note, cents, off = false }: { label: string; note?: string; cents: number; off?: boolean }) => (
    <div className="flex items-baseline justify-between gap-6 py-1 pl-4 text-[13px]">
      <dt className="min-w-0 truncate text-ivory-400">
        {label} {note && <span className="text-ivory-500">{note}</span>}
      </dt>
      <dd className={`num mr-24 whitespace-nowrap ${off ? "text-ivory-500 line-through" : "text-ivory-300"} max-sm:mr-0`}>{euro(cents, { sign: true })}</dd>
    </div>
  );
  return (
    <dl id={id} className="mt-5 max-w-2xl animate-sheet-in">
      <Head label={t("budget.sumBalance")} cents={d.balance} />
      {d.planned !== 0 && <Head label={t("budget.sumPlanned")} cents={d.planned} />}
      <Head label={t("budget.sumSubscriptions", { date: fmtDay(payday) })} cents={-d.subscriptionsTotal} />
      {d.subscriptions.map((s, i) => (
        <Line key={i} label={s.label} note={fmtDayShort(s.date)} cents={s.cents} />
      ))}
      <Head label={t("budget.sumEnvelopes")} cents={-d.envelopesTotal} />
      {d.envelopes.map((e, i) => (
        <Line key={i} label={name(e.categoryId)} note={e.partial ? t("budget.sumPartial", { date: fmtDay(payday), month: fmtDay(e.month, { month: "long" }) }) : fmtDay(e.month, { month: "long" })} cents={-e.cents} />
      ))}
      {d.covered.length > 0 && (
        <>
          <p className="pb-1 pl-4 pt-3 text-[13px] text-ivory-500">{t("budget.sumCovered")}</p>
          {d.covered.map((s, i) => (
            <Line key={i} label={s.label} note={fmtDayShort(s.date)} cents={s.cents} off />
          ))}
        </>
      )}
      <div className="mt-4 flex items-baseline justify-between gap-6 border-t border-ivory-500 pt-3">
        <dt className="title text-ivory-50">{t("budget.remaining")}</dt>
        <dd className={`num text-lg font-semibold ${d.remaining < 0 ? "text-loss-500" : "text-ivory-50"}`} style={{ borderBottom: "3px double currentColor" }}>
          {euro(d.remaining)}
        </dd>
      </div>
    </dl>
  );
}

function Attention({ items }: { items: BudgetOverview["summary"]["attention"] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 4);
  return (
    <section>
      <SectionTitle>{t("budget.attention")}</SectionTitle>
      <ul>
        {shown.map((a, i) => (
          <li key={`${a.kind}${i}`} className="row">
            <Link href={a.href} className="group flex min-h-12 items-center gap-4 py-2.5 text-[15px]">
              <span className={`h-5 w-1 shrink-0 rounded-[2px] ${a.level === "warn" ? "bg-crimson-500" : "bg-ink-600"}`} aria-hidden="true" />
              <span className="min-w-0 flex-1 text-ivory-200 group-hover:text-ivory-50">{a.title}</span>
              <span className="link shrink-0 max-sm:sr-only">{t(`budget.att.${a.kind}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {items.length > 4 && (
        <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-3" onClick={() => setAll(!all)}>
          {all ? t("budget.less") : t("budget.moreN", { n: items.length - 4 })}
        </button>
      )}
    </section>
  );
}

const Say = ({ children }: { children: ReactNode }) => <p className="voice -mt-1 mb-6 max-w-[48ch] text-[17px] text-ivory-300">{children}</p>;

function LowestPoint({ o }: { o: BudgetOverview }) {
  const t = useT();
  const low = o.forecast.reduce((a, b) => (b.likely < a.likely ? b : a));
  const end = o.forecast[o.forecast.length - 1]!;
  return <Say>{low === o.forecast[0] ? t("budget.lowNow", { amount: euro(end.likely, { round: true }), date: fmtDay(end.date) }) : t("budget.lowest", { amount: euro(low.likely, { round: true }), date: fmtDay(low.date) })}</Say>;
}
function MonthsLine({ o }: { o: BudgetOverview }) {
  const t = useT();
  const full = o.months.slice(0, -1).filter((m) => m.income || m.spent).slice(-6);
  if (full.length < 2) return <Say>{t("budget.monthsFew")}</Say>;
  const kept = Math.round(full.reduce((n, m) => n + m.income - m.spent, 0) / full.length);
  return <Say>{t(kept >= 0 ? "budget.monthsKept" : "budget.monthsLost", { amount: euro(Math.abs(kept), { round: true }), n: full.length })}</Say>;
}
function Spending({ o }: { o: BudgetOverview }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const total = o.categories.reduce((n, c) => n + c.spent, 0);
  const average = o.categories.reduce((n, c) => n + c.average, 0);
  return (
    <section>
      <SectionTitle>{t("budget.byCategory")}</SectionTitle>
      <Say>{average ? t("budget.byCategoryLine", { amount: euro(total, { round: true }), average: euro(average, { round: true }) }) : t("budget.byCategoryFirst", { amount: euro(total, { round: true }) })}</Say>
      <CategoryBars rows={o.categories} limit={all ? undefined : 7} />
      {o.categories.length > 7 && (
        <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-4" onClick={() => setAll(!all)}>
          {all ? t("budget.less") : t("common.seeAll")}
        </button>
      )}
    </section>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useSettings();
  if (!s.data) return s.isError ? <Dialog title={t("budget.settings")} onClose={onClose}>{errorText(s.error)}</Dialog> : null;
  return <SettingsForm initial={s.data} onClose={onClose} />;
}
function SettingsForm({ initial, onClose }: { initial: NonNullable<ReturnType<typeof useSettings>["data"]>; onClose: () => void }) {
  const t = useT();
  const [auto, setAuto] = useState(initial.payday === null);
  const [day, setDay] = useState(String(initial.payday ?? initial.detectedPayday ?? 31));
  const [weekend, setWeekend] = useState(initial.weekend);
  const [low, setLow] = useState(initial.lowBalance === null ? "" : centsInput(initial.lowBalance));
  const [week, setWeek] = useState(String(initial.weekHours).replace(".", ","));
  const hoursWeek = Number(week.replace(",", "."));
  const [alerts, setAlerts] = useState({ alertEnvelope: initial.alertEnvelope, envelopeWarn: initial.envelopeWarn, alertRise: initial.alertRise, alertUnusual: initial.alertUnusual, renewalDays: initial.renewalDays, staleDays: initial.staleDays });
  const save = useBudgetAction((b: object) => send("PUT", "/settings", b), onClose);
  /** A number to choose, the one already saved always among them. */
  const pick = (k: "envelopeWarn" | "renewalDays" | "staleDays", choices: number[], say: (n: number) => string) => (
    <select className="field" value={alerts[k] ?? ""} onChange={(e) => setAlerts({ ...alerts, [k]: e.target.value ? Number(e.target.value) : null })}>
      <option value="">{t("budget.lowNever")}</option>
      {[...new Set([...choices, ...(alerts[k] ? [alerts[k]!] : [])])].sort((a, b) => a - b).map((n) => (
        <option key={n} value={n}>
          {say(n)}
        </option>
      ))}
    </select>
  );
  const n = Number(day);
  const ok = (auto || (Number.isInteger(n) && n >= 1 && n <= 31)) && (!low.trim() || typedCents(low) !== null) && hoursWeek >= 1 && hoursWeek <= 60;
  return (
    <Dialog
      title={t("budget.settings")}
      onClose={onClose}
      footer={
        <button className="pill-red" disabled={!ok || save.isPending} onClick={() => save.mutate({ payday: auto ? null : n, weekend, lowBalance: low.trim() ? typedCents(low) : null, weekHours: hoursWeek, ...alerts })}>
          {t("common.save")}
        </button>
      }
    >
      <div className="space-y-7">
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.paydayLabel")}</p>
          <Segmented
            label={t("budget.paydayLabel")}
            value={auto ? "auto" : "day"}
            options={[
              ["auto", t("budget.paydayAuto")],
              ["day", t("budget.paydayDay")],
            ]}
            onChange={(v) => setAuto(v === "auto")}
          />
          {auto ? (
            <p className="mt-2.5 text-[13px] text-ivory-400">{initial.detectedPayday ? t("budget.paydayFound", { day: initial.detectedPayday }) : t("budget.paydayNotFound")}</p>
          ) : (
            <label className="mt-3 flex items-center gap-3 text-sm text-ivory-300">
              {t("budget.paydayOn")}
              <input className="field num w-20 text-center" inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} />
              <span className="text-[13px] text-ivory-500">{t("budget.paydayLast")}</span>
            </label>
          )}
        </div>
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-ivory-200">{t("budget.weekend")}</span>
          <select className="field" value={weekend} onChange={(e) => setWeekend(e.target.value as typeof weekend)}>
            <option value="before">{t("budget.weekendBefore")}</option>
            <option value="after">{t("budget.weekendAfter")}</option>
            <option value="none">{t("budget.weekendNone")}</option>
          </select>
        </label>
        <Field label={t("budget.weekHours")} hint={t("budget.weekHoursHint")}>
          <input className="field num" inputMode="decimal" value={week} onChange={(e) => setWeek(e.target.value)} aria-invalid={!(hoursWeek >= 1 && hoursWeek <= 60) || undefined} />
        </Field>
        <h3 className="title border-t border-ivory-100/[.09] pt-6 text-[17px] text-ivory-50">{t("budget.alerts")}</h3>
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-ivory-200">{t("budget.lowBalance")}</span>
          <MoneyInput value={low} onChange={setLow} placeholder={t("budget.lowNever")} />
          <span className="mt-2 block text-[13px] text-ivory-400">{t("budget.lowHint")}</span>
        </label>
        <div>
          <SwitchRow label={t("budget.alertEnvelope")} checked={alerts.alertEnvelope} onChange={(alertEnvelope) => setAlerts({ ...alerts, alertEnvelope })} />
          <SwitchRow label={t("budget.alertUnusual")} hint={t("budget.alertUnusualHint")} checked={alerts.alertUnusual} onChange={(alertUnusual) => setAlerts({ ...alerts, alertUnusual })} />
          <SwitchRow label={t("budget.alertRise")} checked={alerts.alertRise} onChange={(alertRise) => setAlerts({ ...alerts, alertRise })} />
        </div>
        <Field label={t("budget.envelopeWarn")}>{pick("envelopeWarn", [70, 80, 90], (n) => t("budget.warnAt", { n }))}</Field>
        <Field label={t("budget.renewalDays")}>{pick("renewalDays", [3, 7, 14, 30], (n) => t("budget.remindN", { n }))}</Field>
        <Field label={t("budget.staleDays")}>{pick("staleDays", [7, 14, 21, 30, 60], (n) => t("budget.afterDays", { n }))}</Field>
        <p className="text-[13px] leading-relaxed text-ivory-400">
          {t("budget.alertsWhere")}{" "}
          <Link href="/server/automations" className="link">
            {t("budget.alertsLink")}
          </Link>
        </p>
      </div>
    </Dialog>
  );
}
