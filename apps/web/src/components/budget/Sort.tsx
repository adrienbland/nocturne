import type { BudgetMerchant, BudgetSavingsDoubt, BudgetSorted } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Empty, LoadError, Meter, PageHeader, Skeleton } from "../ui";
import { errorText, euro, fmtDayFull, fmtPercent, linkClass, send, useAccounts, useSorting } from "./data";
import { CategoryDialog, Shop, useCategoryName, useWhy } from "./parts";

type Card = { id: string; shop: BudgetMerchant } | { id: string; move: BudgetSavingsDoubt };

/**
 * What Nocturne is not sure of, one card at a time: Enter or a swipe to the right says yes, a digit picks
 * another category. The card leaves at once, the server follows; every answer can be taken back.
 */
export function Sort() {
  const t = useT();
  const q = useSorting();
  const qc = useQueryClient();
  const { name } = useCategoryName();
  const accounts = useAccounts().data ?? [];
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [later, setLater] = useState<readonly string[]>([]);
  const [picking, setPicking] = useState<string | null>(null);
  const [last, setLast] = useState<{ card: string; r: BudgetSorted } | null>(null);
  const [done, setDone] = useState(0);
  const busy = useRef(0);
  const waiting = q.data?.ai.waiting ?? 0;
  // The local model works behind: its answers come in while the first cards are read.
  useEffect(() => {
    if (!q.data?.ai.on || !waiting) return;
    const timer = setInterval(() => !document.hidden && !busy.current && void q.refetch(), 15_000);
    return () => clearInterval(timer);
  }, [q.data?.ai.on, waiting > 0]);

  const all: Card[] = [...(q.data?.transfers ?? []).map((m) => ({ id: `t${m.id}`, move: m })), ...(q.data?.shops ?? []).map((s) => ({ id: s.key, shop: s }))].filter((c) => !gone.has(c.id));
  const cards = [...all.filter((c) => !later.includes(c.id)), ...later.flatMap((id) => all.filter((c) => c.id === id))];
  const card = cards[0];
  const show = (id: string, on: boolean) =>
    setGone((s) => {
      const n = new Set(s);
      on ? n.delete(id) : n.add(id);
      return n;
    });
  /** The card goes, then comes back if the server refuses. */
  const run = async <R,>(id: string, job: () => Promise<R>, then?: (r: R) => void) => {
    show(id, false);
    busy.current++;
    try {
      then?.(await job());
      setDone((n) => n + 1);
    } catch (e) {
      show(id, true);
      toast(errorText(e), { tone: "err" });
    } finally {
      // One refresh when the last answer is in, not one per card.
      if (!--busy.current) await qc.invalidateQueries({ queryKey: ["budget"] });
    }
  };
  const choose = (s: BudgetMerchant, categoryId: string) => void run(s.key, () => send<BudgetSorted>("POST", "/merchants/sort", { key: s.key, categoryId }), (r) => setLast({ card: s.key, r }));
  const settle = (m: BudgetSavingsDoubt, accountId: string | null) => void run(`t${m.id}`, () => send("POST", "/savings/settle", { operationId: m.id, accountId }), () => setLast(null));
  const undo = () => {
    if (!last) return;
    const { card: id, r } = last;
    setLast(null);
    void send("POST", "/merchants/unsort", { ids: r.ids, rule: r.rule })
      .then(() => qc.invalidateQueries({ queryKey: ["budget"] }))
      .then(() => (show(id, true), setLater((l) => l.filter((x) => x !== id)), setDone((n) => Math.max(0, n - 1))))
      .catch((e: unknown) => toast(errorText(e), { tone: "err" }));
  };
  const put = (c: Card) => setLater((l) => [...l.filter((x) => x !== c.id), c.id]);
  const options = card && "shop" in card ? [...(card.shop.proposal ? [card.shop.proposal] : []), ...card.shop.others.filter((o) => o !== card.shop.proposal)].slice(0, 4) : [];

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (picking || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea, select, [role=dialog]")) return;
      if ((e.key === "z" && e.ctrlKey) || (e.key === "u" && !e.ctrlKey)) return last && (e.preventDefault(), undo());
      if (e.ctrlKey || !card) return;
      // Enter on a button already presses it.
      if (e.key === "Enter" && !(e.target as HTMLElement).closest("a, button")) return "shop" in card ? (card.shop.proposal ? choose(card.shop, card.shop.proposal) : setPicking(card.shop.key)) : card.move.accounts.length === 1 && settle(card.move, card.move.accounts[0]!);
      if (e.key === "s" || e.key === "ArrowLeft") return cards.length > 1 && put(card);
      if ("shop" in card && e.key === "c") return (e.preventDefault(), setPicking(card.shop.key));
      const n = Number(e.key);
      if (!n) return;
      if ("shop" in card) options[n - 1] && choose(card.shop, options[n - 1]!);
      else if (card.move.accounts[n - 1]) settle(card.move, card.move.accounts[n - 1]!);
      else if (n === card.move.accounts.length + 1) settle(card.move, null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const share = q.data.total ? q.data.sure / q.data.total : 1;
  const accept = card && ("shop" in card ? (card.shop.proposal ? () => choose(card.shop, card.shop.proposal!) : null) : card.move.accounts.length === 1 ? () => settle(card.move, card.move.accounts[0]!) : null);
  return (
    <>
      <PageHeader title={t("budget.sortTitle")} lead={q.data.total ? t("budget.sortShare", { n: fmtPercent(share) }) : undefined} />
      <Meter value={share} label={t("budget.sortShare", { n: fmtPercent(share) })} tone="ivory" className="-mt-4 mb-10 h-1.5 md:-mt-6 md:mb-14" />
      {!card ? (
        <Empty
          title={t("budget.allSorted")}
          action={
            <Link href="/budget" className="pill-line">
              {t("budget.toBudget")}
            </Link>
          }
        >
          {t(done ? "budget.sortDone" : "budget.sortNothing", { n: done })}
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
          <div>
            <Swipe key={card.id} onRight={accept} onLeft={cards.length > 1 ? () => put(card) : null} yes={"shop" in card ? name(card.shop.proposal) : t("budget.confirm")}>
              {"shop" in card ? <ShopCard s={card.shop} options={options} onChoose={(c) => choose(card.shop, c)} onOther={() => setPicking(card.shop.key)} /> : <MoveCard m={card.move} names={card.move.accounts.map((a) => accounts.find((x) => x.id === a)?.name ?? "…")} onChoose={(i) => settle(card.move, i === null ? null : card.move.accounts[i]!)} />}
            </Swipe>
            <div className="mt-4 flex items-center justify-between gap-4 text-[13px]">
              <span className="text-ivory-500" role="status">
                {t("budget.sortLeft", { n: cards.length })}
              </span>
              <span className="flex gap-1">
                {last && (
                  <button className="pill-ghost" onClick={undo}>
                    {t("budget.undoLast")}
                  </button>
                )}
                {cards.length > 1 && (
                  <button className="pill-ghost" onClick={() => put(card)}>
                    {t("budget.skip")}
                  </button>
                )}
              </span>
            </div>
            <p className="mt-5 hidden text-[13px] leading-loose text-ivory-500 [@media(pointer:fine)]:block">
              <kbd className="kbd">Enter</kbd> {t("budget.keyYes")} <kbd className="kbd ml-3">1</kbd> <kbd className="kbd">4</kbd> {t("budget.keyPick")} <kbd className="kbd ml-3">C</kbd> {t("budget.keyOther")} <kbd className="kbd ml-3">S</kbd> {t("budget.keyLater")} <kbd className="kbd ml-3">U</kbd> {t("budget.keyUndo")}
            </p>
            <p className="mt-5 text-[13px] leading-relaxed text-ivory-500 [@media(pointer:fine)]:hidden">{t("budget.swipeHint")}</p>
          </div>
          {cards.length > 1 && (
            <section className="min-w-0">
              <h2 className="title mb-2 text-[17px] text-ivory-200">{t("budget.next")}</h2>
              <ul>
                {cards.slice(1, 9).map((c) => {
                  const [label, brand, cents] = "shop" in c ? [c.shop.label, c.shop.brand, c.shop.total] : [c.move.label, null, c.move.cents];
                  return (
                    <li key={c.id} className="row">
                      <button className="group flex min-h-12 w-full items-center gap-3 py-2 text-left" onClick={() => setLater((l) => [...l.filter((x) => x !== c.id), ...cards.slice(0, cards.indexOf(c)).map((x) => x.id)].filter((x, i, a) => a.indexOf(x) === i))}>
                        <Shop brand={brand} label={label} size={24} />
                        <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-300 group-hover:text-ivory-50">{label}</span>
                        <span className="num shrink-0 text-[13px] text-ivory-500">{euro(cents, { sign: true, round: true })}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {cards.length > 9 && <p className="mt-3 text-[13px] text-ivory-500">{t("budget.moreN", { n: cards.length - 9 })}</p>}
            </section>
          )}
        </div>
      )}
      <p className="mt-14 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">
        {q.data.ai.on ? (waiting ? t("budget.aiReading", { n: waiting }) : t("budget.aiOn")) : t("budget.aiOff")}{" "}
        <Link href="/budget/operations" className={linkClass}>
          {t("budget.seeOps")}
        </Link>
      </p>
      {picking && (
        <CategoryDialog
          title={all.flatMap((c) => ("shop" in c && c.id === picking ? [c.shop.label] : []))[0]}
          allowNone={false}
          onPick={(c) => {
            const s = q.data.shops.find((x) => x.key === picking);
            if (c && s) choose(s, c);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function ShopCard({ s, options, onChoose, onOther }: { s: BudgetMerchant; options: string[]; onChoose: (id: string) => void; onOther: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const why = useWhy();
  return (
    <>
      <div className="flex items-center gap-4">
        <Shop brand={s.brand} label={s.label} size={56} />
        <div className="min-w-0 flex-1">
          <h2 className="title truncate text-[22px] leading-tight text-ivory-50">{s.label}</h2>
          <p className="mt-1 truncate text-[13px] text-ivory-500" title={s.raw}>
            {s.raw}
          </p>
        </div>
      </div>
      <p className="mt-5 flex items-baseline justify-between gap-4">
        <span className={`figure text-[2.4rem] ${s.total > 0 ? "text-sage-400" : "text-ivory-50"}`}>{euro(s.total, { sign: true })}</span>
        <span className="text-right text-[13px] text-ivory-400">
          {t(s.count > 1 ? "budget.timesN" : "budget.times1", { n: s.count })}, {fmtDayFull(s.lastDate)}
        </span>
      </p>
      <p className="mt-5 min-h-10 text-[15px] leading-snug text-ivory-300">{s.proposal ? why(s.why, s.confidence) : t("budget.noIdea")}</p>
      <div className="mt-3 grid gap-1.5">
        {options.map((o, i) => (
          <Choice key={o} n={i + 1} main={o === s.proposal} onClick={() => onChoose(o)}>
            {name(o)}
          </Choice>
        ))}
        <Choice n="C" main={!options.length} onClick={onOther}>
          {t("budget.otherCategory")}
        </Choice>
      </div>
    </>
  );
}
function MoveCard({ m, names, onChoose }: { m: BudgetSavingsDoubt; names: string[]; onChoose: (i: number | null) => void }) {
  const t = useT();
  return (
    <>
      <p className="text-[13px] text-ivory-400">{fmtDayFull(m.date)}</p>
      <h2 className="title mt-1 text-[22px] leading-tight text-ivory-50">{t(m.cents < 0 ? "budget.moveIn" : "budget.moveOut", { amount: euro(Math.abs(m.cents)) })}</h2>
      <p className="mt-1 text-[13px] text-ivory-500">{m.raw}</p>
      <div className="mt-6 grid gap-1.5">
        {names.map((n, i) => (
          <Choice key={i} n={i + 1} main={names.length === 1} onClick={() => onChoose(i)}>
            {n}
          </Choice>
        ))}
        <Choice n={names.length + 1} onClick={() => onChoose(null)}>
          {t("budget.notMine")}
        </Choice>
      </div>
    </>
  );
}
const Choice = ({ n, main = false, onClick, children }: { n: number | string; main?: boolean; onClick: () => void; children: string }) => (
  <button type="button" onClick={onClick} className={`flex min-h-12 items-center gap-3 rounded-lg px-4 text-left text-[15px] transition-[background-color,transform] active:translate-y-px ${main ? "bg-ivory-100 font-semibold text-ink-950 hover:bg-ivory-50" : "bg-ivory-100/[.06] text-ivory-100 hover:bg-ivory-100/[.12]"}`}>
    <span className="min-w-0 flex-1 truncate">{children}</span>
    <span className={`num hidden text-[13px] [@media(pointer:fine)]:inline ${main ? "text-ink-700" : "text-ivory-500"}`} aria-hidden="true">
      {n}
    </span>
  </button>
);

/** Pushed to the right: yes. To the left: later. Follows the finger, comes back when let go too soon. */
function Swipe({ onRight, onLeft, yes, children }: { onRight: (() => void) | null; onLeft: (() => void) | null; yes: string; children: ReactNode }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const [way, setWay] = useState<"yes" | "later" | null>(null);
  const move = (x: number) => box.current && (box.current.style.transform = x ? `translateX(${x}px) rotate(${x / 60}deg)` : "");
  const up = (e: PointerEvent) => {
    const s = from.current;
    from.current = null;
    setWay(null);
    move(0);
    if (!s?.on || e.type === "pointercancel") return;
    const x = e.clientX - s.x;
    if (x > 90) onRight?.();
    else if (x < -90) onLeft?.();
  };
  return (
    <div className="relative">
      <div className={`absolute inset-0 flex items-center justify-between px-5 text-[15px] font-semibold transition-opacity ${way ? "opacity-100" : "opacity-0"}`} aria-hidden="true">
        <span className={`flex items-center gap-2 text-sage-400 ${way === "yes" ? "" : "invisible"}`}>
          <Icon name="check" className="size-5" /> {yes}
        </span>
        <span className={`text-ivory-400 ${way === "later" ? "" : "invisible"}`}>{t("budget.skip")}</span>
      </div>
      <div
        ref={box}
        className="panel relative touch-pan-y animate-sheet-in p-5 sm:p-7"
        onPointerDown={(e) => e.pointerType === "touch" && (from.current = { x: e.clientX, y: e.clientY, on: false })}
        onPointerMove={(e) => {
          const s = from.current;
          if (!s) return;
          const [x, y] = [e.clientX - s.x, e.clientY - s.y];
          if (!s.on && Math.abs(x) > 12 && Math.abs(x) > Math.abs(y) * 1.4) {
            s.on = true;
            // The finger may leave the card, and the button under it is not pressed.
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (!s.on || (x > 0 ? !onRight : !onLeft)) return;
          move(x);
          setWay(Math.abs(x) < 24 ? null : x > 0 ? "yes" : "later");
        }}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {children}
      </div>
    </div>
  );
}
