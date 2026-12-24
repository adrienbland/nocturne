import type { BudgetEnvelope, BudgetGoal } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Field, LoadError, PageHeader, SectionTitle, Skeleton, SwitchRow } from "../ui";
import { addMonth, centsInput, euro, fmtMonth, send, thisMonth, typedCents, useAccounts, useBudgetAction, useEnvelopes } from "./data";
import { MoveDialog, Moves, PlanDialog, type Pour } from "./Plan";
import { BigMoney, CategoryDialog, MoneyInput, useCategoryName } from "./parts";
import { fly } from "./vault/carry";
import { Jars } from "./vault/Jars";
import { Chest } from "./vault/pieces";
import { Outside } from "./vault/Outside";
import { ChestWall, chestAt } from "./vault/Wall";

type Editing = { categoryId: string; envelope?: BudgetEnvelope; suggested?: number };

/**
 * The strongroom: a chest per envelope, on its shelf, filled to what is left. Money is carried from one
 * to the other by hand; what has no chest lies on the floor in bare piles; the goals fill their jars.
 */
export function Envelopes() {
  const t = useT();
  const [month, setMonth] = useState(thisMonth());
  const q = useEnvelopes(month);
  const { name } = useCategoryName();
  const [edit, setEdit] = useState<Editing | null>(null);
  const [adding, setAdding] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [pour, setPour] = useState<Pour | null>(null);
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
  const free = d ? Math.max(0, d.income - amount) : 0;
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
      {!d ? (
        <Skeleton className="h-80" />
      ) : (
        <div className={`space-y-20 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          <section>
            <div className="mb-14 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
              {d.items.length > 0 ? (
                <div>
                  <BigMoney cents={left} className="text-[clamp(3.4rem,7vw,5.6rem)] text-ivory-50" />
                  <p className="voice mt-3 max-w-[46ch] text-[16px] text-ivory-300">
                    {t("budget.envelopesLine", { amount: euro(amount, { round: true }) })} {d.income > 0 && amount > d.income && t("budget.envelopesOver", { amount: euro(amount - d.income, { round: true }) })}
                  </p>
                </div>
              ) : (
                <span />
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {!!d.items.length && (
                  <button className="link relative mr-3 before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => copy.mutate(undefined)} disabled={copy.isPending}>
                    {t("budget.copyMonth")}
                  </button>
                )}
                {month !== thisMonth() && (
                  <button className="link relative mr-3 before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => setMonth(thisMonth())}>
                    {t("budget.thisMonth")}
                  </button>
                )}
                <div className="panel-quiet flex items-center rounded-[7px] p-[3px]">
                  <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, -1))} aria-label={t("budget.monthBefore")}>
                    <Icon name="back" className="size-[18px]" />
                  </button>
                  <h2 className="title min-w-[8.5rem] text-center text-[17px] first-letter:uppercase" aria-live="polite">
                    {fmtMonth(month)}
                  </h2>
                  <button className="pill-ghost size-10 px-0" onClick={() => setMonth(addMonth(month, 1))} aria-label={t("budget.monthAfter")}>
                    <Icon name="back" className="size-[18px] rotate-180" />
                  </button>
                </div>
              </div>
            </div>
            {!d.items.length ? (
              <FirstChests onPlan={() => setPlanning(true)} />
            ) : (
              <ChestWall key={month} d={d} month={month} free={free} onEdit={(e) => setEdit({ categoryId: e.categoryId, envelope: e })} onPour={setPour} onNew={() => setAdding(true)} />
            )}
            {d.moves.length > 0 && <Moves moves={d.moves} onUndo={(id) => undoMove.mutate(id)} />}
          </section>
          {d.outside.length > 0 && <Outside items={d.outside} onChest={(o) => setEdit({ categoryId: o.categoryId!, suggested: o.average || o.spent })} month={month} />}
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
            <Jars goals={d.goals} onEdit={setGoal} onNew={() => setGoal("new")} />
          </section>
        </div>
      )}
      {adding && <CategoryDialog title={t("budget.newEnvelope")} kinds={["expense"]} allowNone={false} onPick={(id) => id && setEdit({ categoryId: id, envelope: d?.items.find((e) => e.categoryId === id), suggested: d?.outside.find((o) => o.categoryId === id)?.average })} onClose={() => setAdding(false)} />}
      {edit && <EnvelopeDialog key={edit.categoryId} {...edit} month={month} name={name(edit.categoryId)} onClose={() => setEdit(null)} />}
      {planning && <PlanDialog month={month} onClose={() => setPlanning(false)} />}
      {pour && d && <MoveDialog month={month} items={d.items} free={free} {...pour} onClose={() => setPour(null)} onDone={(from, to) => void fly(chestAt(from), chestAt(to))} />}
      {goal && <GoalDialog g={goal === "new" ? null : goal} onClose={() => setGoal(null)} />}
    </>
  );
}

/** Nothing on the shelf yet: three chests wait, traced. */
function FirstChests({ onPlan }: { onPlan: () => void }) {
  const t = useT();
  return (
    <div>
      <button type="button" className="v-host group block w-full text-left" onClick={onPlan} tabIndex={-1} aria-hidden="true">
        <span className="v-wall opacity-55 grayscale transition-[opacity,filter] duration-300 group-hover:opacity-100 group-hover:grayscale-0">
          {[190, 250, 210].map((w, i) => (
            <span key={w} className={`v-seat ${i ? "max-sm:hidden" : ""}`} style={{ flexBasis: w }}>
              <span className="mx-auto block" style={{ maxWidth: w }}>
                <Chest level={[0.35, 0.8, 0.55][i]!} seed={i} />
              </span>
              <span className="v-ledge block" />
            </span>
          ))}
        </span>
      </button>
      <p className="display mt-8 text-[clamp(1.4rem,2.6vw,2rem)] text-ivory-50">{t("budget.noEnvelopes")}</p>
      <p className="voice mt-3 max-w-[46ch] text-[18px] text-ivory-300">{t("budget.noEnvelopesLead")}</p>
      <button className="pill-red mt-6" onClick={onPlan}>
        {t("budget.prepare")}
      </button>
    </div>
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
