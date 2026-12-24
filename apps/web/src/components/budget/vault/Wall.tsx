import type { BudgetEnvelope, BudgetEnvelopes } from "@nocturne/shared";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { todayLocal } from "../../../lib/date";
import { Icon } from "../../Icon";
import { useMinWidth } from "../../../lib/ui";
import { euro, fmtDayShort, monthEnd, operationsLink, useOperations } from "../data";
import { BigMoney, Shop, useCategoryName } from "../parts";
import { FREE, type Pour } from "../Plan";
import { useCarry } from "./carry";
import { Chest, Coin, Purse } from "./pieces";
import { breadth, pace } from "./sums";

export const chestAt = (id: string) => document.querySelector(`[data-chest="${id}"]`);
const totalOf = (e: BudgetEnvelope) => e.amount + e.carried + e.moved;
export const levelOf = (e: BudgetEnvelope) => (totalOf(e) > 0 ? Math.max(0, Math.min(1, e.left / totalOf(e))) : 0);

/**
 * The chests on their shelves. Wide ones hold more. One is opened under its own shelf, and money is taken
 * from one to put in another. The purse at the end holds the income no chest was given.
 */
export function ChestWall({ d, month, free, onEdit, onPour, onNew }: { d: BudgetEnvelopes; month: string; free: number; onEdit: (e: BudgetEnvelope) => void; onPour: (p: Pour) => void; onNew: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const wide = useMinWidth(640);
  const today = todayLocal();
  const [open, setOpen] = useState<string | null>(null);
  const items = [...d.items].sort((a, b) => Number(b.left < 0) - Number(a.left < 0) || b.amount - a.amount);
  const by = new Map(items.map((e) => [e.categoryId, e]));
  const most = Math.max(...items.map(totalOf));
  const has = (id: string) => (id === FREE ? free > 0 : (by.get(id)?.left ?? 0) > 0);
  const { state, take, hand } = useCarry((from, to) => onPour({ from, to }), (from, to) => from !== to && by.has(to) && has(from));
  const box = useRef<HTMLUListElement>(null);
  // The opened one unfolds under the row it stands in, wherever the window cuts the rows.
  const [after, setAfter] = useState({ order: 0, x: 0 });
  const shown = open ? by.get(open) : undefined;
  useLayoutEffect(() => {
    const ul = box.current;
    if (!ul || !open) return;
    const place = () => {
      // The rows are read as they are without the opened part between them.
      const part = ul.querySelector<HTMLElement>(":scope > [data-part]");
      if (part) part.style.display = "none";
      const seats = [...ul.querySelectorAll<HTMLElement>(":scope > [data-seat]")];
      const me = seats.find((s) => s.dataset.seat === open);
      if (!me) return void (part && (part.style.display = ""));
      const foot = (s: HTMLElement) => Math.round((s.offsetTop + s.offsetHeight) / 12);
      const mates = seats.filter((s) => Math.abs(foot(s) - foot(me)) <= 1);
      const next = { order: Number(mates[mates.length - 1]!.style.order) + 1, x: Math.round(me.offsetLeft + me.offsetWidth / 2) };
      if (part) part.style.display = "";
      setAfter((was) => (was.order === next.order && was.x === next.x ? was : next));
    };
    place();
    const o = new ResizeObserver(place);
    o.observe(ul);
    return () => o.disconnect();
  }, [open, items.length]);
  const going = state ? (state.what === FREE ? t("vault.freeName") : name(state.what)) : "";
  return (
    <>
      <ul ref={box} className="v-wall gap-y-9">
        {items.map((e, i) => {
          const id = e.categoryId;
          const over = e.left < 0;
          const p = pace(e.left, month, today);
          const low = !over && totalOf(e) > 0 && e.spent >= totalOf(e) * 0.9;
          const w = breadth(totalOf(e), most, wide ? 168 : 138, wide ? 292 : 180);
          const seen = open === id;
          return (
            <li key={id} data-seat={id} data-drop={id} className="v-seat" style={{ order: i * 2, flexBasis: w } as CSSProperties}>
              <button
                type="button"
                data-chest={id}
                className={`v-host mx-auto block w-[calc(100%-1.4rem)] ${state?.over === id ? "is-target" : ""} ${state?.what === id ? "is-giving" : ""} ${has(id) ? "cursor-grab" : ""}`}
                style={{ maxWidth: w * 1.12 }}
                aria-expanded={seen}
                aria-label={`${name(id)}, ${over ? t("budget.overBy", { amount: euro(-e.left) }) : t("budget.leftOf", { amount: euro(e.left) })}`}
                onPointerDown={(ev) => has(id) && take(ev, id)}
                onClick={() => setOpen(seen ? null : id)}
              >
                <Chest level={levelOf(e)} over={over} mark={p && totalOf(e) > 0 ? p.mark : undefined} open={seen || state?.over === id} seed={i + 1} />
              </button>
              <div className="v-ledge" aria-hidden="true" />
              <div className="relative h-[8.25rem] px-3 pt-3">
                <p className="truncate text-[15px] font-semibold text-ivory-100">{name(id)}</p>
                <p className={`figure mt-1 text-[1.75rem] ${over ? "text-loss-500" : low ? "text-ember-400" : "text-ivory-50"}`}>{euro(e.left, { round: Math.abs(e.left) >= 10_000 })}</p>
                <p className="num mt-1.5 h-5 truncate text-[13px] text-ivory-400">{over ? t("vault.overShort") : p && p.perDay > 0 && p.days > 1 ? t("vault.perDay", { amount: euro(p.perDay, { round: p.perDay >= 2000 }) }) : t("vault.of", { amount: euro(totalOf(e), { round: true }) })}</p>
                <button className={`${over ? "pill-red" : "pill-ghost text-ivory-400"} -ml-3 mt-1 h-9 text-[13px]`} onClick={() => onPour({ to: id })} aria-label={t("budget.moveTo", { name: name(id) })}>
                  {t(over ? "budget.cover" : "budget.feed")}
                </button>
              </div>
            </li>
          );
        })}
        {/* The end of the last shelf: what is not promised, and room for one more. */}
        <li data-seat="end" className="v-seat" style={{ order: items.length * 2, flexGrow: 40, flexBasis: wide ? 260 : 150 }}>
          <div className="flex items-end gap-5 px-4">
            {free > 0 && (
              <button type="button" data-chest={FREE} className={`v-host w-[5.6rem] shrink-0 cursor-grab ${state?.what === FREE ? "is-giving" : ""}`} onPointerDown={(ev) => take(ev, FREE)} onClick={() => onPour({ from: FREE, to: items[0]!.categoryId })} aria-label={t("vault.freeGive", { amount: euro(free) })}>
                <Purse />
              </button>
            )}
            <button type="button" className="v-new group relative mb-1 hidden h-24 w-32 place-items-center rounded-t-[1.4rem] text-ivory-500 transition-colors hover:text-ivory-100 sm:grid" onClick={onNew} aria-label={t("budget.newEnvelope")} title={t("budget.newEnvelope")}>
              <span className="text-3xl font-light" aria-hidden="true">
                +
              </span>
            </button>
          </div>
          <div className="v-ledge" aria-hidden="true" />
          <div className="h-[8.25rem] px-4 pt-3">
            {free > 0 && (
              <>
                <p className="truncate text-[15px] font-semibold text-ivory-100">{t("vault.freeTitle")}</p>
                <p className="figure mt-1 text-[1.75rem] text-ivory-50">{euro(free, { round: true })}</p>
                <p className="mt-1.5 max-w-[30ch] text-[13px] leading-snug text-ivory-400">{t("vault.freeSay")}</p>
              </>
            )}
          </div>
        </li>
        {shown && (
          <li key={shown.categoryId} data-part="" className="w-full px-1" style={{ order: after.order }}>
            <Opened e={shown} month={month} x={after.x} onEdit={() => onEdit(shown)} onPour={() => onPour({ to: shown.categoryId })} onClose={() => setOpen(null)} />
          </li>
        )}
      </ul>
      {items.length > 1 && <p className="mt-5 text-[13px] text-ivory-500">{t(wide ? "vault.carryHint" : "vault.carryHintFinger")}</p>}
      {state && (
        <div ref={hand} className="v-carried" aria-hidden="true">
          <div className="-translate-x-1/2 -translate-y-3">
            <span className="v-swing flex justify-center">
              <Coin size={40} className="-mr-4 -rotate-12" />
              <Coin size={46} />
              <Coin size={38} className="-ml-4 rotate-12" />
            </span>
            <span className="mt-1 block whitespace-nowrap rounded-key bg-ivory-100 px-3 py-1 text-center text-[13px] font-semibold text-ink-950">{state.over ? t("vault.into", { from: going, to: name(state.over) }) : going}</span>
          </div>
        </div>
      )}
    </>
  );
}

/** What was taken from the chest this month, and what it can still give each day. */
function Opened({ e, month, x, onEdit, onPour, onClose }: { e: BudgetEnvelope; month: string; x: number; onEdit: () => void; onPour: () => void; onClose: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const today = todayLocal();
  const span = { category: e.categoryId, from: `${month}-01`, to: monthEnd(month) };
  const ops = useOperations(new URLSearchParams({ ...span, way: "out", limit: "6" }).toString());
  const p = pace(e.left, month, today);
  const over = e.left < 0;
  const should = p ? Math.round(totalOf(e) * p.mark) : null;
  const gap = should === null ? 0 : e.left - should;
  return (
    <div className="v-unfold panel relative p-5 md:p-7" style={{ "--from": `${x}px` } as CSSProperties}>
      <span className="v-notch" aria-hidden="true" />
      <div className="relative z-[1] grid gap-x-12 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div>
          <h3 className="title text-[21px] text-ivory-50">{name(e.categoryId)}</h3>
          <p className={`mt-3 ${over ? "text-loss-500" : "text-ivory-50"}`}>
            <BigMoney cents={e.left} className="text-[3.4rem]" />
          </p>
          <p className="mt-3 max-w-[42ch] text-[15px] leading-relaxed text-ivory-300">
            {over
              ? t("vault.openOver", { amount: euro(-e.left) })
              : p
                ? `${t(p.days === 1 ? "vault.openLast" : "vault.openDays", { n: p.days, amount: euro(p.perDay) })} ${Math.abs(gap) < 200 || should === null ? t("vault.openEven") : t(gap > 0 ? "vault.openAhead" : "vault.openBehind", { amount: euro(Math.abs(gap), { round: Math.abs(gap) >= 1000 }) })}`
                : t("budget.spentOf", { spent: euro(e.spent), amount: euro(e.amount) })}
          </p>
          <p className="num mt-2 flex flex-wrap gap-x-4 text-[13px] text-ivory-400">
            {p && <span>{t("budget.spentOf", { spent: euro(e.spent), amount: euro(e.amount) })}</span>}
            {e.moved !== 0 && <span>{t(e.moved > 0 ? "budget.movedIn" : "budget.movedOut", { amount: euro(Math.abs(e.moved)) })}</span>}
            {e.carry && <span>{e.carried ? t("budget.carried", { amount: euro(e.carried, { sign: true }) }) : t("budget.carryOn")}</span>}
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button className={over ? "pill-red" : "pill-line"} onClick={onPour}>
              {t(over ? "budget.cover" : "budget.feed")}
            </button>
            <button className="pill-line" onClick={onEdit}>
              {t("vault.change")}
            </button>
            <button className="pill-ghost" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
        </div>
        <div>
          <h4 className="mb-1 text-sm font-medium text-ivory-200">{t("vault.taken")}</h4>
          {ops.data && !ops.data.items.length && <p className="py-3 text-sm text-ivory-400">{t("vault.takenNone")}</p>}
          <ul className="min-h-24">
            {ops.data?.items.map((o) => (
              <li key={o.id} className="row flex min-h-12 items-center gap-3 text-[15px]">
                <Shop brand={o.brand} label={o.label} size={26} />
                <span className="min-w-0 flex-1 truncate text-ivory-200">{o.label}</span>
                <span className="num text-[13px] text-ivory-500">{fmtDayShort(o.date)}</span>
                <span className="num w-20 text-right text-ivory-50">{euro(o.cents)}</span>
              </li>
            ))}
          </ul>
          {!!ops.data && ops.data.total > 0 && (
            <Link href={operationsLink(span)} className="link relative mt-3 inline-block before:absolute before:-inset-x-1 before:-inset-y-2.5">
              {t(ops.data.total > 1 ? "vault.allOps" : "vault.oneOp", { n: ops.data.total })}
            </Link>
          )}
        </div>
      </div>
      <button className="pill-ghost absolute right-3 top-3 z-[2] size-10 px-0" onClick={onClose} aria-label={t("common.close")}>
        <Icon name="next" className="size-4 -rotate-90" />
      </button>
    </div>
  );
}
