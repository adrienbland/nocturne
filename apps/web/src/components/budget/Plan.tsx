import type { BudgetEnvelope } from "@nocturne/shared";
import { useMemo, useState, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { Dialog, FlipList, Skeleton } from "../ui";
import { addMonth, centsInput, euro, fmtMonth, send, typedCents, useBudgetAction, useCategories, useEnvelopes, useOverview, useRecurring } from "./data";
import { CategoryDialog, MoneyInput, useCategoryName } from "./parts";
import { Chest, Purse } from "./vault/pieces";

/** To the next 5 euros: nobody plans 187,43 €. */
const round5 = (cents: number) => Math.ceil(cents / 500) * 500;
/** What most people keep an eye on, offered while there is no history to look at. */
const COMMON = ["groceries", "canteen", "restaurants", "transit", "leisure", "clothes"];

/** Every envelope of a month side by side, filled from last month or from what is usually spent. */
export function usePlan(month: string) {
  const now = useEnvelopes(month);
  const before = useEnvelopes(addMonth(month, -1));
  const overview = useOverview();
  const recurring = useRecurring();
  const categories = useCategories();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [added, setAdded] = useState<string[]>([]);
  const ready = !!now.data && !now.isPlaceholderData && !!before.data && overview.isSuccess && !!recurring.data && !!categories.data;
  const plan = useMemo(() => {
    if (!ready) return null;
    const spending = new Set(categories.data!.filter((c) => c.kind === "expense").map((c) => c.id));
    const average = new Map((overview.data?.categories ?? []).flatMap((c) => (c.categoryId ? [[c.categoryId, c.average] as const] : [])));
    const current = new Map(now.data!.items.map((e) => [e.categoryId, e.amount]));
    const last = new Map(before.data!.items.map((e) => [e.categoryId, e.amount]));
    // A confirmed payment is already set aside by itself: no envelope needed on top.
    const fixed = new Set(recurring.data!.flatMap((r) => (r.status === "confirmed" && r.cents < 0 && !r.endedOn && r.categoryId ? [r.categoryId] : [])));
    const seen = [...average].filter(([id, v]) => v >= 500 && spending.has(id)).sort((a, b) => b[1] - a[1]).map(([id]) => id);
    const ids = [...new Set([...current.keys(), ...last.keys(), ...seen, ...added, ...(seen.length ? [] : COMMON.filter((c) => spending.has(c)))])];
    return { rows: ids.map((id) => ({ id, average: average.get(id) ?? 0, last: last.get(id) ?? null, current: current.get(id) ?? null, fixed: fixed.has(id) && !current.has(id) })), income: now.data!.income };
  }, [ready, now.data, before.data, overview.data, recurring.data, categories.data, added]);
  const value = (id: string, current: number | null) => typed[id] ?? (current === null ? "" : centsInput(current));
  const amounts = (plan?.rows ?? []).map((r) => {
    const v = value(r.id, r.current).trim();
    return { categoryId: r.id, amount: v ? typedCents(v) : null, was: r.current, bad: !!v && (typedCents(v) ?? -1) < 0 };
  });
  const changes = amounts.filter((a) => a.amount !== a.was).map(({ categoryId, amount }) => ({ categoryId, amount }));
  return {
    plan,
    value,
    set: (id: string, v: string) => setTyped((x) => ({ ...x, [id]: v })),
    fill: (from: "last" | "average") =>
      setTyped(Object.fromEntries((plan?.rows ?? []).map((r) => [r.id, from === "last" ? (r.last === null ? "" : centsInput(r.last)) : r.average && !r.fixed ? centsInput(round5(r.average)) : r.current !== null ? centsInput(r.current) : ""]))),
    add: (id: string) => setAdded((x) => [...x, id]),
    hasLast: !!before.data?.items.length,
    total: amounts.reduce((n, a) => n + (a.amount ?? 0), 0),
    ok: !amounts.some((a) => a.bad),
    changes,
  };
}
export type Plan = ReturnType<typeof usePlan>;

export function PlanTable({ p, month }: { p: Plan; month: string }) {
  const t = useT();
  const { name } = useCategoryName();
  const [adding, setAdding] = useState(false);
  if (!p.plan) return <Skeleton className="h-72" />;
  const free = p.plan.income - p.total;
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {p.plan.rows.some((r) => r.average && !r.fixed) && (
          <button type="button" className="pill-line" onClick={() => p.fill("average")}>
            {t("budget.fillAverage")}
          </button>
        )}
        {p.hasLast && (
          <button type="button" className="pill-line" onClick={() => p.fill("last")}>
            {t("budget.fillLast", { month: fmtMonth(addMonth(month, -1)) })}
          </button>
        )}
      </div>
      <ul>
        {p.plan.rows.map((r) => (
          <li key={r.id} className="row grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-4 py-2">
            <span className="min-w-0">
              <span className="block truncate text-[15px] text-ivory-100">{name(r.id)}</span>
              <span className="block text-[13px] text-ivory-500">{r.fixed ? t("budget.planFixed") : r.average > 0 ? t("budget.planUsual", { amount: euro(r.average, { round: true }) }) : t("budget.planNew")}</span>
            </span>
            <MoneyInput value={p.value(r.id, r.current)} onChange={(v) => p.set(r.id, v)} placeholder="–" aria-label={name(r.id)} />
          </li>
        ))}
      </ul>
      <button type="button" className="link relative mt-3 before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => setAdding(true)}>
        {t("budget.planAdd")}
      </button>
      <p className="mt-5 flex items-baseline justify-between gap-4 border-t border-ivory-500 pt-3" role="status">
        <span className="text-[15px] text-ivory-300">{p.plan.income > 0 ? t(free >= 0 ? "budget.envelopesFree" : "budget.envelopesOver", { amount: euro(Math.abs(free), { round: true }) }) : t("budget.planTotal")}</span>
        <span className="num text-lg font-semibold text-ivory-50">{euro(p.total, { round: true })}</span>
      </p>
      {adding && <CategoryDialog kinds={["expense"]} allowNone={false} onPick={(id) => id && p.add(id)} onClose={() => setAdding(false)} />}
    </>
  );
}
export const savePlan = (month: string, p: Plan) => (p.changes.length ? send("PUT", "/envelopes", { month, amounts: p.changes }) : Promise.resolve());

export function PlanDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const t = useT();
  const p = usePlan(month);
  const save = useBudgetAction(() => savePlan(month, p), onClose);
  return (
    <Dialog
      title={t("budget.planMonth", { month: fmtMonth(month) })}
      onClose={onClose}
      wide
      footer={
        <button className="pill-red" disabled={!p.ok || !p.changes.length || save.isPending} onClick={() => save.mutate(undefined)}>
          {t("common.save")}
        </button>
      }
    >
      <PlanTable p={p} month={month} />
    </Dialog>
  );
}

/** Where the money comes from (an envelope, or FREE: what no envelope holds) and where it goes. */
export const FREE = "free";
export interface Pour {
  to: string;
  from?: string;
}
/** From one chest to another: the two stand face to face and their levels move with the amount. */
export function MoveDialog({ month, items, to, from: first, free = 0, onClose, onDone }: Pour & { month: string; items: BudgetEnvelope[]; free?: number; onClose: () => void; onDone?: (from: string, to: string) => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const target = items.find((e) => e.categoryId === to)!;
  const givers = [...items.filter((e) => e.categoryId !== to && e.left > 0).sort((a, b) => b.left - a.left).map((e) => ({ id: e.categoryId, left: e.left, of: e.amount + e.carried + e.moved })), ...(free > 0 ? [{ id: FREE, left: free, of: free }] : [])];
  const nameOf = (id: string) => (id === FREE ? t("vault.freeName") : name(id));
  const [from, setFrom] = useState(first && givers.some((g) => g.id === first) ? first : (givers[0]?.id ?? ""));
  const giver = givers.find((e) => e.id === from);
  const short = Math.max(0, -target.left);
  const [amount, setAmount] = useState(short ? centsInput(Math.min(short, giver?.left ?? 0)) : "");
  const cents = typedCents(amount) ?? 0;
  const ok = !!giver && cents > 0 && cents <= giver.left;
  const save = useBudgetAction(
    () => (from === FREE ? send("PUT", `/envelopes/${to}`, { month, amount: target.amount + cents, only: true }) : send("POST", "/envelopes/move", { month, from, to, cents })),
    () => (onClose(), onDone?.(from, to)),
  );
  const max = giver?.left ?? 0;
  const moved = Math.min(Math.max(0, cents), max);
  const total = target.amount + target.carried + target.moved;
  const quick = [...new Set([...(short && short <= max ? [short] : []), 500, 1000, 2000, 5000].filter((v) => v <= max)), ...(max > 0 ? [max] : [])];
  return (
    <Dialog
      title={t("budget.moveTo", { name: name(to) })}
      onClose={onClose}
      wide
      footer={
        <button className="pill-red" form="move" disabled={!ok || save.isPending}>
          {t("budget.move")}
        </button>
      }
    >
      {!givers.length ? (
        <p className="text-sm leading-relaxed text-ivory-300">{t("budget.noGiver")}</p>
      ) : (
        <form id="move" className="space-y-6" onSubmit={(e) => (e.preventDefault(), ok && save.mutate(undefined))}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-x-3 pt-9 sm:gap-x-6">
            <div>
              {from === FREE ? <Purse className="mx-auto w-1/2 max-w-[9rem]" /> : <Chest level={giver ? (giver.left - moved) / Math.max(1, giver.of) : 0} seed={2} open={moved > 0} />}
              <span className="v-ledge block" />
            </div>
            <Icon name="back" className="mb-10 size-6 rotate-180 text-ivory-400" />
            <div>
              <Chest level={Math.max(0, target.left + moved) / Math.max(1, total + moved)} over={target.left + moved < 0} seed={5} open={moved > 0 && target.left + moved >= 0} />
              <span className="v-ledge block" />
            </div>
            <div className="min-w-0 pt-3">
              <select className="field" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t("budget.takeFrom")}>
                {givers.map((e) => (
                  <option key={e.id} value={e.id}>
                    {nameOf(e.id)}
                  </option>
                ))}
              </select>
              <p className="figure mt-3 text-[1.9rem] text-ivory-100">{euro(max - moved)}</p>
            </div>
            <span />
            <div className="min-w-0 pt-3">
              <p className="flex h-10 items-center truncate text-[15px] font-semibold text-ivory-100">{name(to)}</p>
              <p className={`figure mt-3 text-[1.9rem] ${target.left + moved < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(target.left + moved)}</p>
            </div>
          </div>
          <input type="range" className="v-range" min={0} max={max} step={100} value={moved} onChange={(e) => setAmount(centsInput(Number(e.target.value) + 100 > max ? max : Number(e.target.value)))} aria-label={t("budget.amount")} aria-valuetext={euro(moved)} style={{ "--f": max ? moved / max : 0 } as CSSProperties} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-36">
              <MoneyInput autoFocus value={amount} onChange={setAmount} aria-label={t("budget.amount")} />
            </span>
            {quick.map((v) => (
              <button key={v} type="button" className="pill-line num px-3.5" aria-pressed={v === cents} onClick={() => setAmount(centsInput(v))}>
                {v === short ? t("vault.justEnough", { amount: euro(v) }) : v === max ? t("vault.allOf", { amount: euro(v) }) : euro(v, { round: true })}
              </button>
            ))}
          </div>
          <p className={`min-h-5 text-[13px] ${cents > max ? "text-ember-400" : "text-ivory-400"}`} role="status">
            {giver && cents > giver.left ? t("budget.tooMuch", { amount: euro(giver.left) }) : giver && cents > 0 ? t("budget.afterMove", { from: nameOf(from), a: euro(giver.left - cents), to: name(to), b: euro(target.left + cents) }) : from === FREE ? t("vault.freeHint") : ""}
          </p>
        </form>
      )}
    </Dialog>
  );
}

/** What went from one chest to another this month, on slips one can take back. */
export function Moves({ moves, onUndo }: { moves: { id: string; from: string; to: string; cents: number }[]; onUndo: (id: string) => void }) {
  const t = useT();
  const { name } = useCategoryName();
  return (
    <div className="mt-9">
      <h3 className="mb-3 text-sm font-medium text-ivory-200">{t("budget.moves")}</h3>
      <FlipList as="ul" className="flex flex-wrap gap-2.5">
        {moves.map((m) => (
          <li key={m.id} className="panel flex items-center gap-3 py-1 pl-4 pr-1 text-[14px] text-ivory-300">
            <span>{name(m.from)}</span>
            <span className="num flex items-center gap-1.5 text-ivory-50">
              <Icon name="back" className="size-3.5 rotate-180 text-ivory-500" />
              {euro(m.cents)}
              <Icon name="back" className="size-3.5 rotate-180 text-ivory-500" />
            </span>
            <span>{name(m.to)}</span>
            <button className="pill-ghost relative z-[1] size-10 px-0 text-ivory-500" onClick={() => onUndo(m.id)} aria-label={t("budget.undoMove", { from: name(m.from), to: name(m.to) })} title={t("budget.undo")}>
              <Icon name="refresh" className="size-4 -scale-x-100" />
            </button>
          </li>
        ))}
      </FlipList>
    </div>
  );
}
