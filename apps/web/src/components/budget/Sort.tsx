import type { BudgetMerchant, BudgetSavingsDoubt, BudgetSorted } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { LoadError, Meter, PageHeader, Skeleton } from "../ui";
import { errorText, fmtPercent, linkClass, send, useAccounts, useSorting } from "./data";
import { CategoryDialog, useCategoryName } from "./parts";
import { Coin } from "./vault/pieces";
import { Drawers, Fan, MoveSlip, ShopSlip, Slip, type Drawer, type SlipHand } from "./vault/Table";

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
  const hand = useRef<SlipHand>(null);
  const [over, setOver] = useState<string | null>(null);
  const choose = (s: BudgetMerchant, categoryId: string) => {
    hand.current?.send(options.includes(categoryId) ? categoryId : "other");
    void run(s.key, () => send<BudgetSorted>("POST", "/merchants/sort", { key: s.key, categoryId }), (r) => setLast({ card: s.key, r }));
  };
  const settle = (m: BudgetSavingsDoubt, accountId: string | null) => {
    hand.current?.send(accountId ?? "none");
    void run(`t${m.id}`, () => send("POST", "/savings/settle", { operationId: m.id, accountId }), () => setLast(null));
  };
  const undo = () => {
    if (!last) return;
    const { card: id, r } = last;
    setLast(null);
    void send("POST", "/merchants/unsort", { ids: r.ids, rule: r.rule })
      .then(() => qc.invalidateQueries({ queryKey: ["budget"] }))
      .then(() => (show(id, true), setLater((l) => l.filter((x) => x !== id)), setDone((n) => Math.max(0, n - 1))))
      .catch((e: unknown) => toast(errorText(e), { tone: "err" }));
  };
  const put = (c: Card) => {
    hand.current?.send("later");
    setLater((l) => [...l.filter((x) => x !== c.id), c.id]);
  };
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
  const drawers: Drawer[] = !card
    ? []
    : "shop" in card
      ? [...options.map((o, n) => ({ id: o, name: name(o), key: String(n + 1), main: o === card.shop.proposal, run: () => choose(card.shop, o) })), { id: "other", name: t("budget.otherCategory"), key: "C", main: !options.length, run: () => setPicking(card.shop.key) }]
      : [...card.move.accounts.map((a, n) => ({ id: a, name: accounts.find((x) => x.id === a)?.name ?? "…", key: String(n + 1), main: card.move.accounts.length === 1, run: () => settle(card.move, a) })), { id: "none", name: t("budget.notMine"), key: String(card.move.accounts.length + 1), run: () => settle(card.move, null) }];
  const first = (id: string) => setLater((l) => [...l.filter((x) => x !== id), ...cards.slice(0, cards.findIndex((x) => x.id === id)).map((x) => x.id)].filter((x, i, a) => a.indexOf(x) === i));
  return (
    <>
      <PageHeader title={t("budget.sortTitle")} />
      <div className="mb-9 flex flex-wrap items-center gap-x-5 gap-y-3 md:mb-12">
        <Meter value={share} label={t("budget.sortShare", { n: fmtPercent(share) })} tone="ivory" className="h-2 !w-auto min-w-[14rem] flex-1" />
        {q.data.total > 0 && <p className="voice max-w-[34ch] text-[15px] text-ivory-300">{t("budget.sortShare", { n: fmtPercent(share) })}</p>}
      </div>
      {!card ? (
        <Tidy done={done} />
      ) : (
        <div>
          <div className="grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)]">
            <div className="relative">
              {cards.length > 2 && <span className="v-under rotate-[2.4deg]" aria-hidden="true" />}
              {cards.length > 1 && <span className="v-under -rotate-[1.3deg] brightness-110" aria-hidden="true" />}
              <Slip key={card.id} ref={hand} onDrop={(id) => drawers.find((d) => d.id === id)?.run()} onOver={setOver} onRight={accept} onLeft={cards.length > 1 ? () => put(card) : null} yes={"shop" in card ? name(card.shop.proposal) : t("budget.confirm")}>
                {"shop" in card ? <ShopSlip s={card.shop} /> : <MoveSlip m={card.move} />}
              </Slip>
            </div>
            <div className="flex min-w-0 flex-col max-lg:order-last">
              {cards.length > 1 ? (
                <>
                  <h2 className="title mb-4 text-[17px] text-ivory-200">{t("budget.next")}</h2>
                  <Fan
                    list={cards.slice(1, 7).map((c) => ("shop" in c ? { id: c.id, label: c.shop.label, brand: c.shop.brand, cents: c.shop.total } : { id: c.id, label: c.move.label, brand: null, cents: c.move.cents }))}
                    onPick={first}
                  />
                  {cards.length > 7 && <p className="mt-4 text-[13px] text-ivory-500">{t("budget.moreN", { n: cards.length - 7 })}</p>}
                </>
              ) : (
                <p className="voice text-[19px] text-ivory-300">{t("vault.lastSlip")}</p>
              )}
            </div>
            <div className="lg:col-span-2">
              <Drawers key={card.id} list={drawers} over={over} />
              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13px]">
                <span className="flex items-center gap-1">
                  <span className="mr-3 text-ivory-400" role="status">
                    {t("budget.sortLeft", { n: cards.length })}
                  </span>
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
                <p className="hidden leading-loose text-ivory-500 [@media(pointer:fine)]:block">
                  <kbd className="kbd">Enter</kbd> {t("budget.keyYes")} <kbd className="kbd ml-3">1</kbd> <kbd className="kbd">4</kbd> {t("budget.keyPick")} <kbd className="kbd ml-3">C</kbd> {t("budget.keyOther")} <kbd className="kbd ml-3">S</kbd> {t("budget.keyLater")} <kbd className="kbd ml-3">U</kbd> {t("budget.keyUndo")}
                </p>
                <p className="leading-relaxed text-ivory-500 [@media(pointer:fine)]:hidden">{t("budget.swipeHint")}</p>
              </div>
            </div>
          </div>
        </div>
      )}
      <p className="mt-14 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">
        {q.data.ai.on ? (waiting ? t("budget.aiReading", { n: waiting }) : t("budget.aiOn")) : t("budget.aiOff")} {q.data.registry && `${t("budget.registryOn")} `}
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

/** Nothing left on the table: the chest of drawers is shut, a lamp stays on. */
function Tidy({ done }: { done: number }) {
  const t = useT();
  return (
    <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="v-tidy" aria-hidden="true">
        <Coin size={64} face="✓" className="mx-auto mb-[-6px] block" />
        <div className="v-drawers pointer-events-none" style={{ "--n": 2 } as CSSProperties}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="v-drawer block" style={{ animationDelay: `${i * 90}ms` }}>
              <span className="v-drawer-front">
                <span className="v-drawer-ring" />
              </span>
            </span>
          ))}
        </div>
      </div>
      <div>
        <p className="display text-[clamp(1.6rem,3vw,2.4rem)] leading-[1.05] text-ivory-50">{t("budget.allSorted")}</p>
        <p className="voice mt-3 max-w-[42ch] text-[18px] text-ivory-300">{t(done ? "budget.sortDone" : "budget.sortNothing", { n: done })}</p>
        <Link href="/budget" className="pill-line mt-6">
          {t("budget.toBudget")}
        </Link>
      </div>
    </div>
  );
}
