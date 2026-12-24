import type { BudgetAccount, BudgetAccountKind } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { Link, useLocation, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { LoadError, PageHeader, SectionTitle, Skeleton } from "../ui";
import { euro, fmtDay, linkClass, monthEnd, send, thisMonth, typedCents, useAccounts, useBudgetAction, useLearning, useRecurring } from "./data";
import { DropZone, ImportDialog } from "./Import";
import { MoneyInput } from "./parts";
import { PlanTable, savePlan, usePlan } from "./Plan";
import { Row } from "./Recurring";
import { MerchantList } from "./Sorting";
import { Slot, Stage } from "./vault/Doors";
import { Scale } from "./vault/pieces";

const STEPS = ["accounts", "operations", "check", "plan"] as const;
type Step = (typeof STEPS)[number];

/** From nothing to a useful budget, in four steps. Each one can be skipped, and done again later. */
export function Start() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const accounts = useAccounts();
  const [, go] = useLocation();
  if (accounts.isError) return <LoadError onRetry={() => void accounts.refetch()} />;
  if (!accounts.data) return <Skeleton className="h-96" />;
  const open = accounts.data.filter((a) => !a.archived);
  const wanted = STEPS.indexOf(params.get("step") as Step);
  // Without an account there is nothing to do further on.
  const at = !open.length ? 0 : wanted >= 0 ? wanted : open.some((a) => a.operations) ? 2 : 1;
  const to = (i: number) => (i >= STEPS.length ? go("/budget") : setParams({ step: STEPS[i]! }), scrollTo({ top: 0 }));
  const step = STEPS[at]!;
  return (
    <div className="mx-auto max-w-3xl">
      <nav aria-label={t("budget.startSteps")} className="mb-10">
        <ol className="grid grid-cols-4 gap-3 sm:gap-7">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button className={`v-stage group block disabled:cursor-default ${i < at ? "is-done" : i === at ? "is-now" : ""}`} onClick={() => to(i)} disabled={!open.length && i > 0} aria-current={i === at ? "step" : undefined}>
                <span className="v-stage-thing">
                  <Stage step={s} />
                </span>
                <span className="v-ledge block" aria-hidden="true" />
                <span className={`block py-2 text-[13px] sm:text-[15px] ${i === at ? "text-ivory-50" : "text-ivory-500 group-enabled:group-hover:text-ivory-200"}`}>{t(`budget.step.${s}`)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <PageHeader title={t(`budget.start.${step}`)} lead={t(`budget.startLead.${step}`)} />
      {step === "accounts" ? <AccountsStep accounts={open} next={() => to(1)} /> : step === "operations" ? <OperationsStep accounts={open} next={() => to(2)} /> : step === "check" ? <CheckStep next={() => to(3)} /> : <PlanStep next={() => to(4)} />}
    </div>
  );
}
const Next = ({ children, skip, onSkip }: { children: ReactNode; skip?: string; onSkip?: () => void }) => (
  <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
    {children}
    {skip && (
      <button type="button" className={linkClass} onClick={onSkip}>
        {skip}
      </button>
    )}
  </div>
);

/** The two accounts nearly everyone has, ready to fill; a line left empty is not created. */
function AccountsStep({ accounts, next }: { accounts: BudgetAccount[]; next: () => void }) {
  const t = useT();
  const blank = (kind: BudgetAccountKind, name: string) => ({ kind, name, balance: "" });
  const [rows, setRows] = useState(() => (accounts.length ? [] : [blank("current", t("budget.kind.current")), blank("savings", t("budget.savingsExample"))]));
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const filled = rows.filter((r) => r.name.trim() && typedCents(r.balance) !== null);
  const bad = rows.some((r) => r.balance.trim() && (typedCents(r.balance) === null || !r.name.trim()));
  const save = useBudgetAction(async () => {
    for (const r of filled) await send("POST", "/accounts", { name: r.name.trim(), kind: r.kind, openingCents: typedCents(r.balance), openingDate: todayLocal() });
  }, next);
  const ok = !bad && (accounts.length > 0 || filled.length > 0);
  return (
    <form onSubmit={(e) => (e.preventDefault(), ok && (filled.length ? save.mutate(undefined) : next()))}>
      {accounts.length > 0 && (
        <ul className="mb-6">
          {accounts.map((a) => (
            <li key={a.id} className="row flex min-h-12 items-center justify-between gap-4 text-[15px]">
              <span className="min-w-0 truncate text-ivory-100">
                {a.name} <span className="text-[13px] text-ivory-500">{t(`budget.kind.${a.kind}`)}</span>
              </span>
              <span className="num text-ivory-50">{euro(a.balance)}</span>
            </li>
          ))}
        </ul>
      )}
      <ul className="space-y-5">
        {rows.map((r, i) => (
          <li key={i} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
            <label>
              <span className="mb-2 block text-sm text-ivory-300">{t("budget.accountName")}</span>
              <input className="field" value={r.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={80} />
            </label>
            <div className="grid grid-cols-2 gap-3 sm:contents">
              <label>
                <span className="mb-2 block text-sm text-ivory-300">{t("budget.kind")}</span>
                <select className="field" value={r.kind} onChange={(e) => set(i, { kind: e.target.value as BudgetAccountKind })}>
                  {(["current", "savings", "cash", "credit"] as const).map((k) => (
                    <option key={k} value={k}>
                      {t(`budget.kindShort.${k}`)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="mb-2 block text-sm text-ivory-300">{t("budget.balanceToday")}</span>
                <MoneyInput value={r.balance} onChange={(v) => set(i, { balance: v })} />
              </label>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className={`${linkClass} mt-4`} onClick={() => setRows([...rows, blank("savings", "")])}>
        {t("budget.anotherAccount")}
      </button>
      <Next>
        <button className="pill-red" disabled={!ok || save.isPending}>
          {t("budget.continue")}
        </button>
      </Next>
    </form>
  );
}

/** A statement for each account, or the few lines that matter when there is no file. */
function OperationsStep({ accounts, next }: { accounts: BudgetAccount[]; next: () => void }) {
  const t = useT();
  const [job, setJob] = useState<{ file: File; account?: string } | null>(null);
  const [byHand, setByHand] = useState(false);
  const done = accounts.filter((a) => a.operations > 0);
  if (byHand) return <Essentials next={next} back={() => setByHand(false)} />;
  return (
    <>
      {done.length > 0 && (
        <ul className="mb-6">
          {done.map((a) => (
            <li key={a.id} className="row flex min-h-12 items-center justify-between gap-4 text-[15px]">
              <span className="text-ivory-100">{a.name}</span>
              <span className="text-[13px] text-ivory-400">
                {t(a.operations > 1 ? "budget.countN" : "budget.count1", { n: a.operations.toLocaleString() })}
                {a.lastDate && `, ${t("budget.lastOperation", { date: fmtDay(a.lastDate) })}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <DropZone onFile={(file) => setJob({ file, account: accounts.find((a) => !a.operations)?.id })} className="v-slot text-center">
        <Slot />
        <p className="mb-5 text-[15px] leading-relaxed text-ivory-300">{t(done.length ? "budget.dropAnother" : "budget.dropHere")}</p>
      </DropZone>
      <section className="mt-10">
        <SectionTitle>{t("budget.howFile")}</SectionTitle>
        <ol className="max-w-[60ch] list-decimal space-y-2 pl-5 text-[15px] leading-relaxed text-ivory-300 marker:text-ivory-500">
          <li>{t("budget.howFile1")}</li>
          <li>{t("budget.howFile2")}</li>
          <li>{t("budget.howFile3")}</li>
        </ol>
      </section>
      <section className="mt-10">
        <SectionTitle>{t("budget.otherWays")}</SectionTitle>
        <ul className="max-w-[60ch] space-y-4 text-[15px] leading-relaxed text-ivory-300">
          <li>
            {t("budget.wayBank")}{" "}
            <Link className="link" href="/budget/bank">
              {t("budget.wayBankLink")}
            </Link>
          </li>
          <li>
            {t("budget.wayHand")}{" "}
            <button type="button" className="link" onClick={() => setByHand(true)}>
              {t("budget.wayHandLink")}
            </button>
          </li>
        </ul>
      </section>
      <Next skip={done.length ? undefined : t("budget.later")} onSkip={next}>
        {done.length > 0 && (
          <button className="pill-red" onClick={next}>
            {t("budget.continue")}
          </button>
        )}
      </Next>
      {job && <ImportDialog file={job.file} account={job.account} onClose={() => setJob(null)} />}
    </>
  );
}

/** What comes in and goes out every month for someone in work-study; a line left empty is not kept. */
const LINES = [
  ["salary", "salary", 1, 28],
  ["apl", "benefits", 1, 5],
  ["rent", "rent", -1, 3],
  ["energy", "energy", -1, 8],
  ["phone", "phone", -1, 12],
  ["transport", "transit", -1, 2],
  ["insurance", "home-insurance", -1, 9],
  ["streaming", "streaming", -1, 15],
  ["sport", "sport", -1, 2],
] as const;
function Essentials({ next, back }: { next: () => void; back: () => void }) {
  const t = useT();
  const [v, setV] = useState<Record<string, { amount: string; day: string }>>({});
  const at = (k: string, day: number) => v[k] ?? { amount: "", day: String(day) };
  const list = LINES.map(([k, category, sign, day]) => {
    const x = at(k, day);
    return { k, category, sign, cents: Math.abs(typedCents(x.amount) ?? 0), day: Number(x.day), bad: (!!x.amount.trim() && typedCents(x.amount) === null) || !(Number(x.day) >= 1 && Number(x.day) <= 31) };
  });
  const kept = list.filter((x) => x.cents > 0);
  const income = kept.reduce((n, x) => n + (x.sign > 0 ? x.cents : 0), 0);
  const outgo = kept.reduce((n, x) => n + (x.sign < 0 ? x.cents : 0), 0);
  const left = income - outgo;
  const most = Math.max(income, outgo);
  const save = useBudgetAction(async () => {
    const month = thisMonth();
    for (const x of kept) {
      const day = Math.min(x.day, Number(monthEnd(month).slice(8)));
      await send("POST", "/recurring", { label: t(`budget.line.${x.k}`), cents: x.sign * x.cents, period: "month", date: `${month}-${String(day).padStart(2, "0")}`, categoryId: x.category });
    }
  }, next);
  const ok = kept.length > 0 && !list.some((x) => x.bad);
  return (
    <form onSubmit={(e) => (e.preventDefault(), ok && save.mutate(undefined))}>
      <div className="mb-6 grid items-end gap-6 sm:grid-cols-[1fr_15rem]">
        <p className="max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("budget.essentialsLead")}</p>
        <Scale lean={most ? (outgo - income) / most : 0} left={most ? income / most : 0} right={most ? outgo / most : 0} className="mx-auto w-full max-w-60" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_4rem] gap-3 pb-1 text-[13px] text-ivory-500" aria-hidden="true">
        <span />
        <span className="text-right">{t("budget.perMonth")}</span>
        <span className="text-center">{t("budget.dayShort")}</span>
      </div>
      <ul>
        {LINES.map(([k, , sign, day]) => {
          const x = at(k, day);
          return (
            <li key={k} className="row grid grid-cols-[minmax(0,1fr)_7.5rem_4rem] items-center gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[15px] text-ivory-100">{t(`budget.line.${k}`)}</span>
                <span className="block text-[13px] text-ivory-500">{t(sign > 0 ? "budget.wayIn" : "budget.wayOut")}</span>
              </span>
              <MoneyInput value={x.amount} onChange={(amount) => setV({ ...v, [k]: { ...x, amount } })} placeholder="–" aria-label={t(`budget.line.${k}`)} />
              <input className="field num px-1 text-center" inputMode="numeric" value={x.day} onChange={(e) => setV({ ...v, [k]: { ...x, day: e.target.value } })} aria-label={t("budget.dayOf", { name: t(`budget.line.${k}`) })} />
            </li>
          );
        })}
      </ul>
      {kept.length > 0 && (
        <p className="mt-5 flex items-baseline justify-between gap-4 border-t border-ivory-500 pt-3" role="status">
          <span className="text-[15px] text-ivory-300">{t(left >= 0 ? "budget.leftForRest" : "budget.missingForRest")}</span>
          <span className={`num text-lg font-semibold ${left < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(Math.abs(left), { round: true })}</span>
        </p>
      )}
      <Next skip={t("budget.back")} onSkip={back}>
        <button className="pill-red" disabled={!ok || save.isPending}>
          {t("budget.continue")}
        </button>
      </Next>
    </form>
  );
}

function CheckStep({ next }: { next: () => void }) {
  const t = useT();
  const rec = useRecurring();
  const learning = useLearning().data;
  const some = useAccounts().data?.some((a) => a.operations);
  const found = (rec.data ?? []).filter((r) => r.status === "detected");
  const known = (rec.data ?? []).filter((r) => r.status === "confirmed" && !r.endedOn);
  const [all, setAll] = useState(false);
  const everything = useBudgetAction(async () => {
    for (const r of found) await send("PATCH", `/recurring/${encodeURIComponent(r.id)}`, { status: "confirmed" });
  });
  return (
    <div className="space-y-14">
      <section>
        <SectionTitle
          action={
            found.length > 1 && (
              <button className="pill-line" onClick={() => everything.mutate(undefined)} disabled={everything.isPending}>
                {t("budget.confirmAll")}
              </button>
            )
          }
        >
          {t("budget.checkRegular")}
        </SectionTitle>
        {rec.isPending ? (
          <Skeleton className="h-40" />
        ) : (
          <>
            <p className="-mt-1 mb-3 max-w-[56ch] text-sm leading-relaxed text-ivory-400">{found.length ? t("budget.foundLead") : known.length ? t(known.length > 1 ? "budget.checkKnownN" : "budget.checkKnown1", { n: known.length }) : t("budget.checkNone")}</p>
            <ul>
              {(all ? found : found.slice(0, 8)).map((r) => (
                <Row key={r.id} r={r} onEdit={() => undefined} />
              ))}
            </ul>
            {found.length > 8 && (
              <button className={`${linkClass} mt-3`} onClick={() => setAll(!all)}>
                {all ? t("budget.less") : t("budget.moreN", { n: found.length - 8 })}
              </button>
            )}
          </>
        )}
      </section>
      {some && (
      <section>
        <SectionTitle>{t("budget.byMerchant")}</SectionTitle>
        <p className="-mt-1 mb-3 max-w-[56ch] text-sm leading-relaxed text-ivory-400">
          {t("budget.byMerchantLead")} {!!learning?.uncategorised && t("budget.toSortLine", { n: learning.uncategorised })}
        </p>
        <MerchantList limit={12} />
      </section>
      )}
      <Next>
        <button className="pill-red" onClick={next}>
          {t("budget.continue")}
        </button>
      </Next>
    </div>
  );
}

function PlanStep({ next }: { next: () => void }) {
  const t = useT();
  const month = thisMonth();
  const p = usePlan(month);
  const save = useBudgetAction(() => savePlan(month, p), next);
  return (
    <>
      <PlanTable p={p} month={month} />
      <Next skip={p.changes.length ? t("budget.withoutEnvelopes") : undefined} onSkip={next}>
        <button className="pill-red" disabled={!p.ok || save.isPending} onClick={() => (p.changes.length ? save.mutate(undefined) : next())}>
          {t("budget.finish")}
        </button>
      </Next>
    </>
  );
}
