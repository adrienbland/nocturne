import type { BudgetMerchant, BudgetSavingsDoubt } from "@nocturne/shared";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { sound } from "../../../lib/sound";
import { calmMotion } from "../../../lib/transition";
import { euro, fmtDayFull, fmtDayShort, useOperations } from "../data";
import { Shop, useWhy } from "../parts";
import { nod } from "./carry";

/** A category waiting under the table. `key` is what the keyboard calls it. */
export interface Drawer {
  id: string;
  name: string;
  key: string;
  main?: boolean;
  run: () => void;
}
/** The chest of drawers: press one, press its number, or let the slip fall in it. */
export function Drawers({ list, over }: { list: Drawer[]; over: string | null }) {
  return (
    <div className="v-drawers" style={{ "--n": list.length } as React.CSSProperties}>
      {list.map((d) => (
        <button key={d.id} type="button" data-drawer={d.id} onClick={d.run} className={`v-drawer ${d.main ? "is-main" : ""} ${over === d.id ? "is-open" : ""}`}>
          <span className="v-drawer-front">
            <span className="v-drawer-name">
              <span className="min-w-0 break-words">{d.name}</span>
            </span>
            <span className="v-drawer-ring" aria-hidden="true" />
            <span className="num absolute right-2.5 top-1.5 hidden text-[12px] text-ivory-400 [@media(pointer:fine)]:block" aria-hidden="true">
              {d.key}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export interface SlipHand {
  /** Sends the slip on top into a drawer ("later": back under the pile). */
  send: (to: string) => void;
}
/**
 * The slip on top of the pile. Held and thrown: on a drawer it goes in, to the right it says yes, to the
 * left it waits. The answer is given at once; what flies is only its picture.
 */
export const Slip = forwardRef<SlipHand, { onDrop: (id: string) => void; onRight: (() => void) | null; onLeft: (() => void) | null; onOver: (id: string | null) => void; yes: string; children: ReactNode }>(function Slip({ onDrop, onRight, onLeft, onOver, yes, children }, ref) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; id: number; on: boolean } | null>(null);
  const [way, setWay] = useState<"yes" | "later" | null>(null);
  const over = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!calmMotion()) box.current?.animate([{ transform: "translate(46px, -18px) rotate(5deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.25,1.3,.45,1)" });
  }, []);
  const send = (to: string) => {
    const el = box.current;
    const target = to === "later" ? null : document.querySelector<HTMLElement>(`[data-drawer="${CSS.escape(to)}"]`);
    sound.play(to === "later" ? "page" : "drop");
    if (!el || calmMotion()) return;
    const a = el.getBoundingClientRect();
    const b = target?.getBoundingClientRect();
    const ghost = el.cloneNode(true) as HTMLElement;
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    ghost.style.cssText = `position:fixed;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;margin:0;z-index:70;pointer-events:none;overflow:hidden;`;
    document.body.append(ghost);
    const dx = b ? b.left + b.width / 2 - (a.left + a.width / 2) : -a.width * 0.9;
    const dy = b ? b.top + 14 - (a.top + a.height / 2) : 40;
    const at = b ? Math.min(0.5, (b.width * 0.8) / a.width) : 0.85;
    ghost
      .animate(
        b
          ? [{ transform: "none" }, { transform: `translate(${dx * 0.75}px, ${Math.min(dy, 0) * 0.5 - 40}px) scale(${(1 + at) / 2}) rotate(${dx / 90}deg)`, offset: 0.55 }, { transform: `translate(${dx}px, ${dy}px) scale(${at}, ${at * 0.25}) rotate(0deg)`, opacity: 0.2 }]
          : [{ transform: "none", opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) rotate(-9deg) scale(.85)`, opacity: 0 }],
        { duration: b ? 400 : 260, easing: "cubic-bezier(.4,.1,.5,1)" },
      )
      .finished.catch(() => undefined)
      .then(() => (ghost.remove(), nod(target?.firstElementChild ?? null)));
  };
  useImperativeHandle(ref, () => ({ send }));
  const say = (id: string | null) => over.current !== id && onOver((over.current = id));
  const place = (x: number, y: number) => box.current && ((box.current.style.transform = x || y ? `translate(${x}px, ${y}px) rotate(${Math.max(-9, Math.min(9, x / 32))}deg)` : ""), (box.current.style.transition = x || y ? "none" : ""), (box.current.parentElement!.parentElement!.style.zIndex = x || y ? "20" : ""));
  const up = (e: PointerEvent) => {
    const s = from.current;
    from.current = null;
    setWay(null);
    const id = over.current;
    say(null);
    const x = s ? e.clientX - s.x : 0;
    const go = s?.on && e.type !== "pointercancel";
    // Flown from where it was let go.
    if (go && id) onDrop(id);
    else if (go && x > 110 && onRight) onRight();
    else if (go && x < -110 && onLeft) onLeft();
    place(0, 0);
  };
  return (
    <div className="relative">
      <div className={`pointer-events-none absolute -inset-x-3 -top-9 flex justify-between text-[15px] font-semibold transition-opacity ${way ? "opacity-100" : "opacity-0"}`} aria-hidden="true">
        <span className={`text-ivory-300 ${way === "later" ? "" : "invisible"}`}>{t("budget.skip")}</span>
        <span className={`text-sage-400 ${way === "yes" ? "" : "invisible"}`}>{yes}</span>
      </div>
      <div
        ref={box}
        className="v-slip paper relative touch-pan-y cursor-grab select-none active:cursor-grabbing"
        onPointerDown={(e) => e.isPrimary && e.button === 0 && !(e.target as HTMLElement).closest("button, a") && (from.current = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false })}
        onPointerMove={(e) => {
          const s = from.current;
          if (!s || s.id !== e.pointerId) return;
          const [x, y] = [e.clientX - s.x, e.clientY - s.y];
          if (!s.on) {
            const enough = e.pointerType === "mouse" ? Math.hypot(x, y) > 6 : Math.abs(x) > 12 && Math.abs(x) > Math.abs(y) * 1.4;
            if (!enough) return;
            s.on = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          place(x, y);
          e.currentTarget.style.visibility = "hidden";
          const at = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-drawer]")?.dataset.drawer ?? null;
          e.currentTarget.style.visibility = "";
          say(at);
          setWay(at || Math.abs(x) < 40 ? null : x > 0 ? (onRight ? "yes" : null) : onLeft ? "later" : null);
        }}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {children}
      </div>
    </div>
  );
});

/** A shop still to sort, as its till would print it: the last times, then the sum. */
export function ShopSlip({ s }: { s: BudgetMerchant }) {
  const t = useT();
  const why = useWhy();
  const lines = useOperations(new URLSearchParams({ q: s.key, limit: "4" }).toString());
  const list = lines.isPlaceholderData ? [] : (lines.data?.items ?? []);
  return (
    <>
      <div className="flex items-center gap-4">
        <Shop brand={s.brand} label={s.label} size={50} className="v-on-paper mx-1" />
        <div className="min-w-0 flex-1">
          <h2 className="title text-[23px] leading-tight text-ivory-50">{s.label}</h2>
          <p className="mt-1 truncate text-[13px] text-ivory-500" title={s.raw}>
            {s.raw}
          </p>
        </div>
      </div>
      <ul className="v-till num mt-5 border-y border-dashed border-ivory-500/60 py-2.5 text-[14px] leading-[1.7rem]">
        {(list.length ? list : [{ id: s.key, date: s.lastDate, cents: s.total }]).map((o) => (
          <li key={o.id} className="flex justify-between gap-4">
            <span className="text-ivory-400">{fmtDayFull(o.date)}</span>
            <span className="text-ivory-200">{euro(o.cents)}</span>
          </li>
        ))}
        {list.length > 0 && s.count > list.length && <li className="text-ivory-500">{t("vault.andMore", { n: s.count - list.length })}</li>}
      </ul>
      <p className="mt-4 flex items-baseline justify-between gap-4">
        <span className="text-[14px] text-ivory-400">{t(s.count > 1 ? "budget.timesN" : "budget.times1", { n: s.count })}</span>
        <span className={`figure text-[2.7rem] ${s.total > 0 ? "text-sage-400" : "text-ivory-50"}`}>{euro(s.total, { sign: true })}</span>
      </p>
      <p className="mt-3 text-[15px] md:min-h-11 leading-snug text-ivory-300">{s.proposal ? why(s.why, s.confidence) : t("budget.noIdea")}</p>
    </>
  );
}
export function MoveSlip({ m }: { m: BudgetSavingsDoubt }) {
  const t = useT();
  return (
    <>
      <p className="num text-[14px] text-ivory-400">{fmtDayFull(m.date)}</p>
      <h2 className="title mt-2 text-[23px] leading-tight text-ivory-50">{t(m.cents < 0 ? "budget.moveIn" : "budget.moveOut", { amount: euro(Math.abs(m.cents)) })}</h2>
      <p className="mt-2 text-[13px] text-ivory-500">{m.raw}</p>
      <p className="mt-6 border-t border-dashed border-ivory-500/60 pt-4 text-right">
        <span className="figure text-[2.7rem] text-ivory-50">{euro(m.cents, { sign: true })}</span>
      </p>
    </>
  );
}

/** The slips that wait, fanned beside the table: any of them can be pulled out first. */
export function Fan({ list, onPick }: { list: { id: string; label: string; brand: string | null; cents: number; date?: string }[]; onPick: (id: string) => void }) {
  return (
    <ul className="v-fan">
      {list.map((c, i) => (
        <li key={c.id} style={{ "--i": i } as React.CSSProperties}>
          <button className="v-fan-slip" onClick={() => onPick(c.id)}>
            <Shop brand={c.brand} label={c.label} size={28} />
            <span className="min-w-0 flex-1 truncate text-left text-[15px] font-medium">{c.label}</span>
            <span className="num shrink-0 text-[14px]">{euro(c.cents, { sign: true, round: true })}</span>
            {c.date && <span className="sr-only">{fmtDayShort(c.date)}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
