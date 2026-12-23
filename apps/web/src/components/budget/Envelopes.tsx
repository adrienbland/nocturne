import type { BudgetEnvelope, BudgetGoal } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Empty, Field, LoadError, Meter, PageHeader, SectionTitle, Skeleton, SwitchRow } from "../ui";
import { addMonth, centsInput, euro, fmtDay, fmtMonth, send, thisMonth, typedCents, useAccounts, useBudgetAction, useEnvelopes } from "./data";
import { MoveDialog, Moves, PlanDialog } from "./Plan";
import { BigMoney, CategoryDialog, MoneyInput, useCategoryName } from "./parts";

type Editing = { categoryId: string; envelope?: BudgetEnvelope; suggested?: number };

export function Envelopes() {
  const t = useT();
  const [month, setMonth] = useState(thisMonth());
  const q = useEnvelopes(month);
  const { name } = useCategoryName();
  const [edit, setEdit] = useState<Editing | null>(null);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const undoMove = useBudgetAction((id: string) => send("DELETE", `/envelopes/moves/${id}`));
  const [goal, setGoal] = useState<BudgetGoal | "new" | null>(null);
  const copy = useBudgetAction(
    () => send<{ changed: number }>("POST", "/envelopes/copy", { month }),
    (r) => toast(r.changed ? t(r.changed > 1 ? "budget.copiedN" : "budget.copied1", { n: r.changed, month: fmtMonth(addMonth(month, -1)) }) : t("budget.copiedNone")),
  );
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const d = q.data;
  const left = d?.items.reduce((n, e) => n + Math.max(0, e.left), 0) ?? 0;
  const amount = d?.items.reduce((n, e) => n + e.amount, 0) ?? 0;
  return (
    <>
      <PageHeader
        title={t("nav.envelopes")}
        action={
          <>
            <button className="pill-line" onClick={() => setAdding(true)}>
              {t("budget.newEnvelope")}
            </button>
            <button className="pill-red" onClick={() => setPlanning(true)}>
              {t("budget.prepare")}
            </button>
          </>
        }
      />
      <div className="mb-10 flex flex-wrap items-center gap-2">
        <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, -1))} aria-label={t("budget.monthBefore")}>
          <Icon name="back" className="size-[18px]" />
        </button>
        <h2 className="title min-w-[8.5rem] text-center text-[19px] first-letter:uppercase" aria-live="polite">
          {fmtMonth(month)}
        </h2>
        <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, 1))} aria-label={t("budget.monthAfter")}>
          <Icon name="back" className="size-[18px] rotate-180" />
        </button>
        {month !== thisMonth() && (
          <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 ml-1" onClick={() => setMonth(thisMonth())}>
            {t("budget.thisMonth")}
          </button>
        )}
        {!!d?.items.length && (
          <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 sm:ml-auto" onClick={() => copy.mutate(undefined)} disabled={copy.isPending}>
            {t("budget.copyMonth")}
          </button>
        )}
      </div>
      {!d ? (
        <Skeleton className="h-80" />
      ) : (
        <div className={`space-y-16 ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          {!d.items.length ? (
            <Empty title={t("budget.noEnvelopes")}>{t("budget.noEnvelopesLead")}</Empty>
          ) : (
            <section>
              <BigMoney cents={left} className="text-[clamp(3.6rem,9vw,6.5rem)] text-ivory-50" />
              <p className="voice mb-10 mt-4 max-w-[44ch] text-[17px] text-ivory-300">
                {t("budget.envelopesLine", { amount: euro(amount, { round: true }) })} {d.income > 0 && (amount <= d.income ? t("budget.envelopesFree", { amount: euro(d.income - amount, { round: true }) }) : t("budget.envelopesOver", { amount: euro(amount - d.income, { round: true }) }))}
              </p>
              <ul>
                {[...d.items]
                  .sort((a, b) => Number(b.left < 0) - Number(a.left < 0) || b.amount - a.amount)
                  .map((e) => (
                    <EnvelopeRow key={e.categoryId} e={e} name={name(e.categoryId)} onEdit={() => setEdit({ categoryId: e.categoryId, envelope: e })} onMove={() => setMoving(e.categoryId)} />
                  ))}
              </ul>
              {d.moves.length > 0 && (
                <div className="mt-8">
                  <h3 className="mb-1 text-sm font-medium text-ivory-200">{t("budget.moves")}</h3>
                  <Moves moves={d.moves} onUndo={(id) => undoMove.mutate(id)} />
                </div>
              )}
            </section>
          )}
          {d.outside.length > 0 && (
            <section>
              <SectionTitle>{t("budget.outside")}</SectionTitle>
              <ul className="grid gap-x-16 lg:grid-cols-2">
                {d.outside.map((o) => (
                  <li key={o.categoryId ?? "none"} className="flex min-h-12 items-center gap-4 border-b border-ivory-100/[.075] text-[15px]">
                    <span className="min-w-0 flex-1 truncate text-ivory-200">{name(o.categoryId)}</span>
                    <span className="num text-right text-ivory-100">
                      {euro(o.spent, { round: true })}
                      {o.average > 0 && <span className="block text-[13px] text-ivory-500">{t("budget.averageShort", { amount: euro(o.average, { round: true }) })}</span>}
                    </span>
                    {o.categoryId ? (
                      <button className="pill-ghost w-20 px-0" onClick={() => setEdit({ categoryId: o.categoryId!, suggested: o.average || o.spent })} aria-label={t("budget.makeEnvelopeFor", { name: name(o.categoryId) })}>
                        {t("budget.makeEnvelope")}
                      </button>
                    ) : (
                      <span className="w-20" />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <SectionTitle
              action={
                <button className="pill-line" onClick={() => setGoal("new")}>
                  {t("budget.newGoal")}
                </button>
              }
            >
              {t("budget.goals")}
            </SectionTitle>
            {!d.goals.length ? <p className="max-w-[52ch] text-sm leading-relaxed text-ivory-400">{t("budget.noGoals")}</p> : <ul>{d.goals.map((g) => <GoalRow key={g.id} g={g} onEdit={() => setGoal(g)} />)}</ul>}
          </section>
        </div>
      )}
      {adding && <CategoryDialog title={t("budget.newEnvelope")} kinds={["expense"]} allowNone={false} onPick={(id) => id && setEdit({ categoryId: id, envelope: d?.items.find((e) => e.categoryId === id), suggested: d?.outside.find((o) => o.categoryId === id)?.average })} onClose={() => setAdding(false)} />}
      {edit && <EnvelopeDialog key={edit.categoryId} {...edit} month={month} name={name(edit.categoryId)} onClose={() => setEdit(null)} />}
      {planning && <PlanDialog month={month} onClose={() => setPlanning(false)} />}
      {moving && d && <MoveDialog month={month} items={d.items} to={moving} onClose={() => setMoving(null)} />}
      {goal && <GoalDialog g={goal === "new" ? null : goal} onClose={() => setGoal(null)} />}
    </>
  );
}

function EnvelopeRow({ e, name, onEdit, onMove }: { e: BudgetEnvelope; name: string; onEdit: () => void; onMove: () => void }) {
  const t = useT();
  const total = e.amount + e.carried + e.moved;
  const over = e.left < 0;
  const low = !over && total > 0 && e.spent >= total * 0.9;
  return (
    <li className="row relative">
      <button className="group block w-full py-4 text-left" onClick={onEdit}>
        <span className="flex items-baseline justify-between gap-4">
          <span className="min-w-0 truncate text-[17px] text-ivory-100 group-hover:text-ivory-50">{name}</span>
          <span className={`num shrink-0 text-[17px] ${over ? "text-loss-500" : "text-ivory-50"}`}>{over ? t("budget.overBy", { amount: euro(-e.left) }) : t("budget.leftOf", { amount: euro(e.left) })}</span>
        </span>
        <span className="my-2.5 block">
          <Meter value={total > 0 ? e.spent / total : e.spent > 0 ? 1 : 0} label={name} tone={over ? "ember" : "ivory"} className="h-2.5" />
        </span>
        <span className="num flex min-h-6 flex-wrap items-center gap-x-4 pr-28 text-[13px] text-ivory-400">
          <span>{t("budget.spentOf", { spent: euro(e.spent), amount: euro(e.amount) })}</span>
          {e.moved !== 0 && <span>{t(e.moved > 0 ? "budget.movedIn" : "budget.movedOut", { amount: euro(Math.abs(e.moved)) })}</span>}
          {low && <span className="text-ember-400">{t(e.left ? "budget.nearlyEmpty" : "budget.emptyNow")}</span>}
          {e.carry && <span>{e.carried ? t("budget.carried", { amount: euro(e.carried, { sign: true }) }) : t("budget.carryOn")}</span>}
        </span>
      </button>
      {/* Beside the figures, not inside the button that opens the envelope. */}
      <button className={`${over ? "pill-line" : "pill-ghost text-ivory-400"} absolute bottom-1.5 right-0 h-9 text-[13px]`} onClick={onMove} aria-label={t("budget.moveTo", { name })}>
        {t(over ? "budget.cover" : "budget.feed")}
      </button>
    </li>
  );
}
function EnvelopeDialog({ categoryId, envelope, suggested, month, name, onClose }: Editing & { month: string; name: string; onClose: () => void }) {
  const t = useT();
  const [amount, setAmount] = useState(envelope ? centsInput(envelope.amount) : suggested ? centsInput(Math.round(suggested / 500) * 500) : "");
  const [carry, setCarry] = useState(envelope?.carry ?? false);
  const [only, setOnly] = useState(false);
  const cents = typedCents(amount);
  const save = useBudgetAction((b: object) => send("PUT", `/envelopes/${categoryId}`, { month, ...b }), onClose);
  return (
    <Dialog
      title={name}
      onClose={onClose}
      footer={
        <>
          {envelope && (
            <button className="pill-ghost mr-auto text-crimson-300" onClick={() => save.mutate({ amount: null })}>
              {t("budget.removeEnvelope")}
            </button>
          )}
          <button className="pill-red" disabled={cents === null || cents < 0 || save.isPending} form="envelope">
            {t("common.save")}
          </button>
        </>
      }
    >
      <form id="envelope" onSubmit={(e) => (e.preventDefault(), save.mutate({ amount: cents, carry, only }))}>
        <MoneyInput big autoFocus value={amount} onChange={setAmount} aria-label={t("budget.perMonth")} />
        <p className="mb-5 mt-2 text-[13px] text-ivory-400">{only ? t("budget.onlyMonth", { month: fmtMonth(month) }) : t("budget.fromMonth", { month: fmtMonth(month) })}</p>
        <SwitchRow label={t("budget.carry")} hint={t("budget.carryHint")} checked={carry} onChange={setCarry} />
        {envelope && <SwitchRow label={t("budget.only")} hint={t("budget.onlyHint")} checked={only} onChange={setOnly} />}
      </form>
    </Dialog>
  );
}

function GoalRow({ g, onEdit }: { g: BudgetGoal; onEdit: () => void }) {
  const t = useT();
  const done = g.saved >= g.target;
  return (
    <li className="row">
      <button className="group block w-full py-4 text-left" onClick={onEdit}>
        <span className="flex items-baseline justify-between gap-4 text-[17px]">
          <span className="min-w-0 truncate text-ivory-100 group-hover:text-ivory-50">{g.name}</span>
          <span className="num shrink-0 text-ivory-50">
            {euro(g.saved, { round: true })} <span className="text-ivory-500">/ {euro(g.target, { round: true })}</span>
          </span>
        </span>
        <span className="my-2.5 block">
          <Meter value={g.saved / g.target} label={g.name} tone={done ? "sage" : "ivory"} className="h-2.5" />
        </span>
        <span className="text-[13px] text-ivory-400">{done ? t("budget.goalDone") : g.monthly && g.reach ? `${t("budget.goalReach", { amount: euro(g.monthly, { round: true }), month: fmtMonth(g.reach) })} ${g.perMonth && g.monthly < g.perMonth ? t("budget.goalShort", { amount: euro(g.perMonth, { round: true }), date: fmtDay(g.date!, { day: "numeric", month: "long", year: "numeric" }) }) : ""}` : g.perMonth ? t("budget.goalMonthly", { amount: euro(g.perMonth, { round: true }), date: fmtDay(g.date!, { day: "numeric", month: "long", year: "numeric" }) }) : t("budget.goalNoDate", { amount: euro(g.target - g.saved, { round: true }) })}</span>
      </button>
    </li>
  );
}
function GoalDialog({ g, onClose }: { g: BudgetGoal | null; onClose: () => void }) {
  const t = useT();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived && a.kind !== "credit");
  const [name, setName] = useState(g?.name ?? "");
  const [target, setTarget] = useState(g ? centsInput(g.target) : "");
  const [date, setDate] = useState(g?.date ?? "");
  const [account, setAccount] = useState(g?.accountId ?? "");
  const [saved, setSaved] = useState(g ? centsInput(g.saved) : "");
  const [monthly, setMonthly] = useState(g?.monthly ? centsInput(g.monthly) : "");
  const each = monthly.trim() ? typedCents(monthly) : null;
  const cents = typedCents(target);
  const have = saved.trim() ? typedCents(saved) : 0;
  const save = useBudgetAction(() => send(g ? "PATCH" : "POST", g ? `/goals/${g.id}` : "/goals", { name: name.trim(), target: cents, date: date || null, monthly: each || null, accountId: account || null, ...(account ? {} : { saved: have }) }), onClose);
  const del = useBudgetAction(() => send("DELETE", `/goals/${g!.id}`), onClose);
  return (
    <Dialog
      title={g ? g.name : t("budget.newGoal")}
      onClose={onClose}
      footer={
        <>
          {g && (
            <button className="pill-ghost mr-auto text-crimson-300" onClick={() => del.mutate(undefined)}>
              {t("common.delete")}
            </button>
          )}
          <button className="pill-red" form="goal" disabled={!name.trim() || !cents || cents < 0 || (!account && (have === null || have < 0)) || (!!monthly.trim() && (each ?? -1) < 0) || save.isPending}>
            {t("common.save")}
          </button>
        </>
      }
    >
      <form id="goal" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
        <Field label={t("budget.name")}>
          <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("budget.goalExample")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("budget.goalTarget")}>
            <MoneyInput value={target} onChange={setTarget} />
          </Field>
          <Field label={t("budget.goalDate")} hint={t("common.optional")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label={t("budget.goalEach")} hint={t("common.optional")}>
          <MoneyInput value={monthly} onChange={setMonthly} />
        </Field>
        <p className="-mt-2 text-[13px] leading-relaxed text-ivory-400">{t("budget.goalEachHint")}</p>
        <Field label={t("budget.goalWhere")}>
          <select className="field" value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">{t("budget.goalByHand")}</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {t("budget.goalAccount", { name: a.name })}
              </option>
            ))}
          </select>
        </Field>
        {!account && (
          <Field label={t("budget.goalSaved")}>
            <MoneyInput value={saved} onChange={setSaved} />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
