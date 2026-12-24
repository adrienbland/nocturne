import type { BudgetOverview, BudgetRemaining } from "@nocturne/shared";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { Dialog, Field, LoadError, SectionTitle, Segmented, Skeleton, SwitchRow } from "../ui";
import { centsInput, errorText, euro, fmtDay, fmtDayShort, fmtMonth, linkClass, monthEnd, operationsLink, send, thisMonth, typedCents, useAccounts, useBudgetAction, useInsights, useOverview, useRecurring, useSavings, useSettings, useShared, useSorting } from "./data";
import { OperationDialog } from "./OperationForm";
import { BigMoney, MoneyInput, Shop, useCategoryName } from "./parts";
import { useChange } from "./vault/Flow";
import { Afford, Counter } from "./vault/Counter";
import { Ingots, Months, Pace, Tide } from "./vault/Drawn";
import { Coin, Scale } from "./vault/pieces";
import { Balance, Ball, Heap, Ledger, Purses, Slips } from "./vault/Things";

export function Overview() {
  const t = useT();
  const q = useOverview();
  const accounts = useAccounts();
  const recurring = useRecurring();
  const [adding, setAdding] = useState<number | null>(null);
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
  const lived = accounts.data?.some((a) => a.operations);
  return (
    <div className="space-y-16 md:space-y-24">
      <Hero
        o={o}
        onNote={setAdding}
        actions={
          <>
            <button className="pill-red" onClick={() => setAdding(0)}>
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
        <Tide days={o.forecast} payday={o.summary.nextPayday} />
      </section>
      {!lived ? (
        <section>
          <SectionTitle>{t("budget.byCategory")}</SectionTitle>
          <p className="mb-4 max-w-[56ch] text-[15px] leading-relaxed text-ivory-300">{t("budget.noOpsYet")}</p>
          <Link href="/budget/start?step=operations" className="pill-line">
            {t("budget.importTitle")}
          </Link>
        </section>
      ) : (
        <>
          <Weighing o={o} />
          <div className="grid gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <Spending o={o} />
            <Changes />
          </div>
        </>
      )}
      <Further o={o} />
      {adding !== null && <OperationDialog amount={adding || undefined} onClose={() => setAdding(null)} />}
      {settings && <SettingsDialog onClose={() => setSettings(false)} />}
    </div>
  );
}

/** The month on the scale, what came in against what went out; the twelve months behind it. */
function Weighing({ o }: { o: BudgetOverview }) {
  const t = useT();
  const [, go] = useLocation();
  const [picked, setPicked] = useState<string | null>(null);
  const full = o.months.filter((m) => m.income || m.spent);
  const m = o.months.find((x) => x.month === picked) ?? full.at(-1);
  if (!m) return null;
  const most = Math.max(1, m.income, m.spent);
  const gap = m.income - m.spent;
  return (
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
      <div className="grid items-end gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[26rem]" aria-live="polite">
          <p className="title mb-3 text-center text-[17px] text-ivory-100 first-letter:uppercase">{fmtMonth(m.month)}</p>
          <Scale lean={(m.spent - m.income) / most} left={m.income / most} right={m.spent / most} />
          <div className="mt-4 grid grid-cols-2 text-center">
            <button className="v-pan-say" onClick={() => go(operationsLink({ from: `${m.month}-01`, to: monthEnd(m.month), type: "income" }))}>
              <span className="block text-[13px] text-ivory-400">{t("budget.income")}</span>
              <span className="figure block text-[1.7rem] text-ivory-50">{euro(m.income, { round: true })}</span>
            </button>
            <button className="v-pan-say" onClick={() => go(operationsLink({ from: `${m.month}-01`, to: monthEnd(m.month) }))}>
              <span className="block text-[13px] text-ivory-400">{t("budget.spent")}</span>
              <span className="figure block text-[1.7rem] text-ivory-50">{euro(m.spent, { round: true })}</span>
            </button>
          </div>
          <p className={`mt-2 text-center text-[15px] ${gap < 0 && m.month !== thisMonth() ? "text-ember-400" : "text-ivory-300"}`}>{gap >= 0 ? t("vault.monthKept", { amount: euro(gap, { round: true }) }) : t(m.month === thisMonth() ? "vault.monthWaits" : "vault.monthOver", { amount: euro(-gap, { round: true }) })}</p>
        </div>
        <Months months={o.months} onPick={setPicked} />
      </div>
    </section>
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
      <Pace i={i} />
      {i.changes.length > 0 && (
        <ul className="mt-7 space-y-4">
          {i.changes.slice(0, 4).map((c) => {
            const up = c.now > c.before;
            return (
              <li key={c.categoryId ?? "none"}>
                <Link href={operationsLink({ category: c.categoryId ?? "none", month: thisMonth() })} className="group flex items-center gap-4">
                  <Coin size={34} face={up ? "+" : "−"} className={`v-lift shrink-0 ${up ? "" : "opacity-60 saturate-[.35]"}`} />
                  <span className="min-w-0 flex-1 text-[15px] leading-snug text-ivory-200 group-hover:text-ivory-50">{say(c)}</span>
                  {c.shop && <Shop brand={c.shop.brand} label={c.shop.label} size={28} />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The pages behind the figures, each an object on the shelf that says where it stands. */
function Further({ o }: { o: BudgetOverview }) {
  const t = useT();
  const s = useShared().data;
  const net = s ? s.owedToMe - s.owedByMe : 0;
  const savings = useSavings().data;
  const sorting = useSorting().data;
  const left = sorting ? sorting.shops.length + sorting.transfers.length : 0;
  const m = o.months.at(-1);
  const rows: [href: string, key: Parameters<typeof t>[0], text: string, thing: ReactNode][] = [
    ["/budget/savings", "budget.savings", savings?.accounts.length ? t("budget.furtherSavings", { amount: euro(savings.total, { round: true }), year: euro(savings.expected, { round: true }) }) : t("budget.furtherNoSavings"), <Heap n={savings?.accounts.length ? 6 : 1} className="h-[4.200rem]" />],
    ["/budget/sort", "budget.sortTitle", left ? t("budget.furtherSort", { n: left }) : t("budget.furtherSorted"), <Slips n={left} className="h-[4.700rem]" />],
    ["/budget/reports", "budget.reports", t("budget.furtherReports"), <Balance lean={m ? (m.spent - m.income) / Math.max(1, m.spent, m.income) : 0} className="h-24" />],
    ["/budget/year", "budget.yearReview", t("budget.furtherYear"), <Ledger className="h-[4.700rem]" />],
    ["/budget/forecast", "budget.whatIf", t("budget.furtherWhatIf"), <Ball className="h-20" />],
    ["/budget/shared", "budget.sharing", net > 0 ? t("budget.furtherOwed", { amount: euro(net) }) : net < 0 ? t("budget.furtherOwing", { amount: euro(-net) }) : t("budget.furtherShared"), <Purses className="h-[4.700rem]" />],
  ];
  return (
    <section>
      <SectionTitle>{t("budget.further")}</SectionTitle>
      <ul className="grid grid-cols-2 gap-y-10 md:grid-cols-3 xl:grid-cols-6">
        {rows.map(([href, key, text, thing]) => (
          <li key={href}>
            <Link href={href} className="group block h-full">
              <span className="flex h-[6.700rem] items-end justify-center">
                <span className="v-lift flex items-end justify-center">{thing}</span>
              </span>
              <span className="v-ledge block" aria-hidden="true" />
              <span className="block px-2 pt-3 text-center">
                <span className="title block text-[16px] text-ivory-100 group-hover:text-ivory-50">{t(key)}</span>
                <span className="mx-auto mt-1 block max-w-[22ch] text-[13px] leading-snug text-ivory-400">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const NONE: never[] = [];
/** What is left, then what it makes for each day until the pay; the sum opens under it. */
function Hero({ o, actions, onNote }: { o: BudgetOverview; actions: ReactNode; onNote: (cents: number) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const days = useInsights().data?.days ?? NONE;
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
      <div className="mt-3 grid items-end gap-x-12 gap-y-5 md:mt-1 lg:grid-cols-[auto_minmax(16rem,1fr)]">
        <p className={s.remaining < 0 ? "text-loss-500" : "text-ivory-50"}>
          <BigMoney cents={s.remaining} className="text-[clamp(5.2rem,15vw,10.5rem)]" />
        </p>
        <div className="lg:pb-5">
          <p className="voice max-w-[34ch] text-[clamp(1.1rem,1.7vw,1.4rem)] leading-snug text-ivory-300">
            {today
              ? t("budget.untilToday")
              : s.remaining > 0
                ? t(s.daysLeft === 1 ? "budget.until1" : "budget.until", { date: fmtDay(s.nextPayday), n: s.daysLeft, amount: euro(s.perDay, { round: s.perDay >= 1000 }) })
                : t("budget.untilShort", { date: fmtDay(s.nextPayday), n: s.daysLeft })}
          </p>
          {!today && s.remaining > 0 && s.daysLeft > 1 && (
            <p className="mt-2 text-[17px] text-ivory-50">{s.today >= 100 ? t("budget.todayLeft", { amount: euro(s.today, { round: s.today >= 1000 }) }) : s.today >= 0 ? t("budget.todayDone") : t("budget.todayOver", { amount: euro(-s.today, { round: s.today <= -1000 }) })}</p>
          )}
        </div>
      </div>
      {!today && <Counter o={o} days={days} price={Math.max(0, typedCents(price) ?? 0)} className="mt-10 md:mt-12" />}
      <div className="mt-9 grid gap-x-16 gap-y-10 lg:grid-cols-2">
        <Afford o={o} price={price} onPrice={setPrice} onNote={onNote} />
        <div>
          <button type="button" className="group block w-full text-left" aria-expanded={open} aria-controls="budget-sum" onClick={() => setOpen(!open)}>
            <span className="flex items-baseline justify-between gap-6">
              <span className="title text-[19px] text-ivory-50">{t("vault.free")}</span>
              <span className="link text-sm group-hover:text-ivory-50">{t(open ? "budget.hideSum" : "budget.showSum")}</span>
            </span>
            <span className="relative mt-4 block h-9 w-full" aria-hidden="true">
              <span className="hatch absolute inset-0 text-ivory-500/80 shadow-[inset_0_0_0_1px_rgb(var(--ivory-500)/.5)]" />
              {free > 0 && <span className="v-ingot-bar !top-0 !h-full transition-[filter] group-hover:brightness-110" style={{ width: `${Math.max(2, free * 100)}%` }} />}
            </span>
            <span className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[14px] text-ivory-300">
              <span>{t("budget.ruleFree")}</span>
              <span>{kept > 0 ? t("budget.ruleKept", { amount: euro(kept, { round: true }) }) : t("budget.ruleNone")}</span>
            </span>
          </button>
          {open && <Sum id="budget-sum" d={d} payday={s.nextPayday} />}
        </div>
      </div>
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

/** Notes pegged on a string: the crimson ones are wrong, the others can wait. */
function Attention({ items }: { items: BudgetOverview["summary"]["attention"] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 4);
  return (
    <section>
      <SectionTitle
        action={
          items.length > 4 && (
            <button className={linkClass} onClick={() => setAll(!all)}>
              {all ? t("budget.less") : t("budget.moreN", { n: items.length - 4 })}
            </button>
          )
        }
      >
        {t("budget.attention")}
      </SectionTitle>
      <ul className="v-notes">
        {shown.map((a, i) => (
          <li key={`${a.kind}${i}`} className="v-note-slot" style={{ "--i": i } as CSSProperties}>
            <Link href={a.href} className={`v-note ${a.level === "warn" ? "is-warn" : ""}`}>
              <span className="v-peg" aria-hidden="true" />
              <span className="block flex-1 text-[15px] font-medium leading-snug">{a.title}</span>
              <span className="mt-4 block text-[13px] font-semibold underline decoration-1 underline-offset-4">{t(`budget.att.${a.kind}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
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
      <Ingots rows={all ? o.categories : o.categories.slice(0, 7)} />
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
