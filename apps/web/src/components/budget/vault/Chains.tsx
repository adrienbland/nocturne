import type { BudgetRecurring } from "@nocturne/shared";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { todayLocal } from "../../../lib/date";
import { sound } from "../../../lib/sound";
import { calmMotion } from "../../../lib/transition";
import { useMinWidth } from "../../../lib/ui";
import { Curve } from "../../charts";
import { aMonth, euro, fmtDay, fmtDayShort, fmtSpan } from "../data";
import { Shop, useCategoryName, useWidth } from "../parts";
import { nod } from "./carry";
import { breadth } from "./sums";

const DAY = 86_400_000;
export const until = (d: string) => Math.round((Date.parse(d) - Date.parse(todayLocal())) / DAY);

/** An iron weight with the shop on it, as heavy as its price. */
export function Weight({ r, size, off = false, className = "" }: { r: Pick<BudgetRecurring, "label" | "brand" | "cents">; size: number; off?: boolean; className?: string }) {
  return (
    <span className={`relative block ${off ? "grayscale" : ""} ${className}`} style={{ width: size, height: size * 1.04 }}>
      <svg viewBox="0 0 100 104" className="absolute inset-0 size-full overflow-visible" aria-hidden="true" focusable="false">
        <circle cx="50" cy="11" r="8.500" fill="none" stroke="#111" strokeWidth="6.500" />
        <circle cx="50" cy="11" r="8.500" fill="none" stroke="#a5a4ab" strokeWidth="3" />
        <path d="M21 24H79C84 24 86 26 87 30L97 94C98 100 95 103 90 103H10C5 103 2 100 3 94L13 30C14 26 16 24 21 24Z" fill="url(#v-iron)" stroke="#111" strokeWidth="2" />
        <path d="M66 24H79C84 24 86 26 87 30L97 94C98 100 95 103 90 103H74Z" fill="#0e0e12" opacity=".34" />
        <path d="M20 26.500H79M14.500 31 5 94" stroke="#bfbec5" strokeWidth="1.500" fill="none" strokeLinecap="round" />
        <path d="M12 74H88" stroke="#111" strokeWidth="1.200" />
        <path d="M11 75.400H89" stroke="#8d8b90" strokeWidth=".8" />
      </svg>
      <span className="absolute inset-x-0 top-[29%] flex justify-center">
        <Shop brand={r.brand} label={r.label} size={Math.round(size * 0.37)} />
      </span>
      <span className="figure absolute inset-x-0 bottom-[7%] text-center text-[#f7f2e8]" style={{ fontSize: Math.max(13, size * 0.17) }}>
        {euro(Math.abs(r.cents), { round: Math.abs(r.cents) >= 10_000 })}
      </span>
    </span>
  );
}

const RAIL = 40;
/**
 * The wall of chains: a weight per subscription, in the order they fall. The lower one hangs, the sooner it is
 * taken. Pulled down, its chain breaks and it lies on the floor: a trial, to see what a month would be without
 * it; nothing is changed anywhere until it is really cancelled.
 */
export function ChainWall({ items, off, onOff, onEdit, onCancel }: { items: BudgetRecurring[]; off: ReadonlySet<string>; onOff: (id: string) => void; onEdit: (r: BudgetRecurring) => void; onCancel: (r: BudgetRecurring) => void }) {
  const wide = useMinWidth(768);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [open, setOpen] = useState<string | null>(null);
  const sorted = [...items].sort((a, b) => (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999"));
  const most = Math.max(...items.map((r) => -r.cents));
  const step = Math.max(wide ? 84 : 92, Math.min(150, width / Math.max(1, sorted.length)));
  const long = Math.max(width, step * sorted.length);
  const big = Math.min(step * 1.12, wide ? 136 : 112);
  const reach = wide ? 150 : 118;
  const floor = RAIL + 26 + reach + big * 1.04 + 26;
  const shown = sorted.find((r) => r.id === open);
  const x = shown ? (sorted.indexOf(shown) + 0.5) * step : 0;
  const box = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref}>
      <div ref={box} className="scrollbar-none -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="v-chains relative" style={{ width: long || undefined, height: floor + 16 }}>
          <li className="v-rail" aria-hidden="true" />
          {width > 0 &&
            sorted.map((r, i) => {
              const days = r.nextDate ? Math.max(0, until(r.nextDate)) : 40;
              const size = breadth(-r.cents, most, Math.min(66, big), big);
              const drop = 26 + (1 - Math.min(days, 35) / 35) * reach;
              return <Hung key={r.id} r={r} x={(i + 0.5) * step} size={size} drop={drop} floor={floor - RAIL} off={off.has(r.id)} open={open === r.id} onOff={() => onOff(r.id)} onOpen={() => setOpen(open === r.id ? null : r.id)} />;
            })}
          <li className="v-ledge !absolute inset-x-0 bottom-0" aria-hidden="true" />
        </ul>
      </div>
      {shown && <Told key={shown.id} r={shown} x={x - (box.current?.scrollLeft ?? 0)} off={off.has(shown.id)} onOff={() => onOff(shown.id)} onEdit={() => onEdit(shown)} onCancel={() => onCancel(shown)} />}
    </div>
  );
}

function Hung({ r, x, size, drop, floor, off, open, onOff, onOpen }: { r: BudgetRecurring; x: number; size: number; drop: number; floor: number; off: boolean; open: boolean; onOff: () => void; onOpen: () => void }) {
  const t = useT();
  const el = useRef<HTMLButtonElement>(null);
  const link = useRef<HTMLSpanElement>(null);
  const pulled = useRef(false);
  const was = useRef(off);
  const down = floor - drop - size * 1.04;
  useEffect(() => {
    if (was.current === off) return;
    was.current = off;
    if (off) {
      sound.play("stone");
      const id = setTimeout(() => nod(el.current?.firstElementChild ?? null), 330);
      return () => clearTimeout(id);
    }
  }, [off]);
  const pull = (e: PointerEvent) => {
    if (e.button !== 0 || off) return;
    const y0 = e.clientY;
    const id = e.pointerId;
    pulled.current = false;
    const set = (d: number) => {
      if (el.current) el.current.style.transform = d ? `translate(-50%, ${d}px)` : "";
      if (link.current) link.current.style.transform = d ? `translateX(-50%) scaleY(${1 + d / drop})` : "";
    };
    const move = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== id) return;
      const d = Math.max(0, m.clientY - y0);
      if (d < 6 && !pulled.current) return;
      pulled.current = true;
      set(Math.min(64, d * 0.55));
      if (d > 104) (stop(), onOff());
    };
    const stop = () => {
      set(0);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
  };
  const warn = r.rise || (r.trialEnd && until(r.trialEnd) >= 0) || (r.cancelBy && until(r.cancelBy) >= 0 && until(r.cancelBy) <= 60);
  const when = r.nextDate ? fmtDayShort(r.nextDate) : "";
  return (
    <li className={`v-hung ${off ? "is-off" : ""} ${open ? "is-open" : ""}`} style={{ left: x, top: RAIL } as CSSProperties}>
      <span className={`num absolute -top-[38px] left-0 -translate-x-1/2 whitespace-nowrap text-[12px] ${r.late ? "text-ember-400" : r.nextDate && until(r.nextDate) <= 3 ? "text-crimson-300" : "text-ivory-400"}`}>{when}</span>
      <span className="v-hook" aria-hidden="true" />
      <span ref={link} className="v-chain" style={{ height: off ? 18 : drop }} aria-hidden="true" />
      <span className="v-pendulum" style={{ "--drop": `${drop}px` } as CSSProperties}>
        <button
          ref={el}
          type="button"
          data-weight={r.id}
          className="v-weight"
          style={{ top: drop - 3, "--fall": `${down + 3}px` } as CSSProperties}
          aria-expanded={open}
          aria-label={`${r.label}, ${euro(-r.cents)}, ${off ? t("vault.offNow") : r.nextDate ? t("budget.nextOn", { date: fmtDay(r.nextDate) }) : ""}`}
          onPointerDown={pull}
          onClick={() => (pulled.current ? (pulled.current = false) : onOpen())}
        >
          <Weight r={r} size={size} off={off} />
          {r.paidBack && !off && <span className="absolute inset-x-0 top-full mt-1.5 text-center text-[12px] font-medium text-sage-400">{t("budget.paidBack")}</span>}
          {warn && !off && <span className="absolute -right-0.5 top-[22%] size-3 rounded-full bg-ember-400 ring-2 ring-ink-950" aria-hidden="true" />}
        </button>
      </span>
    </li>
  );
}

/** What one of them says when it is asked, under the wall. */
function Told({ r, x, off, onOff, onEdit, onCancel }: { r: BudgetRecurring; x: number; off: boolean; onOff: () => void; onEdit: () => void; onCancel: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const flat = new Set(r.history.map((h) => h.cents)).size < 2;
  return (
    <div className="v-unfold panel relative mt-6 p-5 md:p-7" style={{ "--from": `${x}px` } as CSSProperties}>
      <span className="v-notch" aria-hidden="true" />
      <div className="relative z-[1] grid items-center gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <h3 className="title text-[21px] text-ivory-50">{r.label}</h3>
          <p className="mt-2 text-[15px] leading-relaxed text-ivory-300">
            <span className="num font-semibold text-ivory-50">{euro(-r.cents)}</span> {t(`budget.per.${r.period}`).toLowerCase()}{r.period !== "month" && `, ${t("budget.aMonth", { amount: euro(aMonth(r)) })}`}. {r.nextDate && (r.late ? t("vault.lateOn", { date: fmtDay(r.nextDate) }) : t("vault.takenOn", { date: fmtDay(r.nextDate) }))} {r.endsOn && t("budget.endsOn", { date: fmtDay(r.endsOn) })} {r.categoryId && <span className="text-ivory-500">{name(r.categoryId)}</span>}
          </p>
          <div className="mt-1 text-[14px] leading-relaxed text-ember-400">
            {r.rise && <p>{t("budget.rose", { from: euro(r.rise.from), to: euro(r.rise.to), date: fmtDay(r.rise.date) })}</p>}
            {r.trialEnd && until(r.trialEnd) >= 0 && <p>{t("budget.trialUntil", { date: fmtDay(r.trialEnd) })}</p>}
            {r.cancelBy && until(r.cancelBy) >= 0 && until(r.cancelBy) <= 60 && r.cancelBy !== r.trialEnd && <p>{t("budget.cancelByLine", { date: fmtDay(r.cancelBy) })}</p>}
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="pill-line" aria-pressed={off} onClick={onOff}>
              {t(off ? "vault.hangBack" : "vault.tryWithout")}
            </button>
            <button className="pill-line" onClick={onCancel}>
              {t("budget.howCancel")}
            </button>
            <button className="pill-ghost" onClick={onEdit}>
              {t("vault.edit")}
            </button>
          </div>
        </div>
        <div className="min-w-0">
          {r.since && r.paid > 0 && <p className="mb-2 text-[13px] text-ivory-400">{t("budget.paidSince", { amount: euro(r.paid), date: fmtSpan(r.since) })}</p>}
          {r.history.length > 1 && !flat && <Curve points={r.history.map((h) => ({ at: fmtDayShort(h.date), v: Math.abs(h.cents) / 100 }))} say={(v) => euro(Math.round(v * 100))} label={r.label} height={110} now={false} />}
          {r.history.length > 1 && flat && <p className="text-[15px] text-ivory-300">{t("vault.neverMoved", { n: r.history.length })}</p>}
        </div>
      </div>
    </div>
  );
}

/** What is saved while some are on the floor. */
export function Relief({ month, n, onClear }: { month: number; n: number; onClear: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2" role="status">
      <p className="voice text-[17px] text-sage-400">{t(n > 1 ? "vault.lighterN" : "vault.lighter1", { amount: euro(month, { round: month >= 10_000 }), n })}</p>
      <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={onClear}>
        {t("vault.hangAll")}
      </button>
    </div>
  );
}

/** One really cancelled: its chain breaks, once. A press, or Escape, and it is over. */
export function ChainBreaks({ r, onDone }: { r: BudgetRecurring; onDone: () => void }) {
  const t = useT();
  const done = useRef(onDone);
  done.current = onDone;
  useLayoutEffect(() => {
    if (calmMotion()) return done.current();
    const a = setTimeout(() => sound.play("anvil"), 520);
    const b = setTimeout(() => done.current(), 2600);
    const key = () => done.current();
    addEventListener("keydown", key);
    return () => (clearTimeout(a), clearTimeout(b), removeEventListener("keydown", key));
  }, []);
  if (calmMotion()) return null;
  return (
    <div className="v-breaks" onPointerDown={onDone} role="status">
      <span className="v-breaks-chain" aria-hidden="true" />
      <span className="v-breaks-weight" aria-hidden="true">
        <Weight r={r} size={190} />
      </span>
      <div className="v-breaks-say">
        <p className="figure text-[clamp(4rem,12vw,8rem)] text-ivory-50">{euro(aMonth(r))}</p>
        <p className="voice text-[19px] text-ivory-200">{t("vault.freed", { name: r.label })}</p>
      </div>
    </div>
  );
}
