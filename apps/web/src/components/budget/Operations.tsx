import type { BudgetOperation } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { sound } from "../../lib/sound";
import { useMenu } from "../ContextMenu";
import { Bars } from "../charts";
import { Icon } from "../Icon";
import { Field, LoadError, PageHeader, Skeleton } from "../ui";
import { CategoriesDialog } from "./Categories";
import { addMonth, centsInput, euro, fmtDay, fmtDayFull, fmtMonth, linkClass, send, thisMonth, typedCents, useAccounts, useBudgetAction, useCategories, useDelete, useDuplicates, useInsights, useLearning, useOperations, useTags } from "./data";
import { Ahead } from "./Month";
import { OperationDialog } from "./OperationForm";
import { Amount, CategoryDialog, MoneyInput, Shop, useCategoryName, useWhy } from "./parts";
import { ExpenseDialog } from "./Shared";
import { BulkDialog, DuplicatesDialog } from "./Sorting";
import { Bare, Bring } from "./vault/Bare";
import { daysIn } from "./vault/sums";

const FILTERS = ["q", "account", "category", "month", "from", "to", "min", "max", "way", "tag", "status", "sort", "page"] as const;
type Filters = Record<(typeof FILTERS)[number], string>;
/** Those behind "More filters". */
const MORE = ["from", "to", "min", "max", "way", "tag", "status", "sort"] as const;
const NONE = Object.fromEntries(FILTERS.map((k) => [k, ""])) as Filters;

export function Operations() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ""])) as Filters;
  const set = (patch: Partial<Filters>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries({ page: "", ...patch })) v ? next.set(k, v) : next.delete(k);
        return next;
      },
      { replace: true },
    );
  const [text, setText] = useState(f.q);
  useEffect(() => {
    const id = setTimeout(() => text.trim() !== f.q && set({ q: text.trim() }), 250);
    return () => clearTimeout(id);
  }, [text]);
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
  const q = useOperations(query);
  const accounts = useAccounts().data ?? [];
  const categories = useCategories().data ?? [];
  const learning = useLearning().data;
  const [open, setOpen] = useState<BudgetOperation | "new" | null>(null);
  const [picking, setPicking] = useState<string[] | null>(null);
  const [manage, setManage] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [sharing, setSharing] = useState<BudgetOperation | null>(null);
  const duplicates = useDuplicates().data ?? [];
  const reviewing = params.get("review") === "duplicates";
  const review = (v: string | null) =>
    setParams((old) => {
      const next = new URLSearchParams(old);
      v ? next.set("review", v) : next.delete("review");
      return next;
    }, { replace: true });
  const extra = MORE.filter((k) => f[k]).length;
  const [more, setMore] = useState(extra > 0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => setPicked(new Set()), [query]);

  const items = q.data?.items ?? [];
  const days = useMemo(() => {
    const out: { date: string; ops: BudgetOperation[] }[] = [];
    for (const o of items) {
      const last = out[out.length - 1];
      if (last?.date === o.date) last.ops.push(o);
      else out.push({ date: o.date, ops: [o] });
    }
    return out;
  }, [items]);
  const months = useMemo(() => Array.from({ length: 39 }, (_, i) => addMonth(thisMonth(), 3 - i)), []);

  const clear = () => setPicked(new Set());
  const setCategory = useBudgetAction(
    (v: { ids: string[]; categoryId: string | null }) => send<{ changed: number }>("POST", "/operations/category", v),
    (r, v) => {
      setStamped(new Set(v.ids));
      sound.play("drop");
      if (v.ids.length > 1) toast(t("budget.labelledN", { n: r.changed }));
      clear();
    },
  );
  // The lines just labelled get their stamp, once.
  const [stamped, setStamped] = useState<ReadonlySet<string>>(new Set());
  const confirm = useBudgetAction((b: { ids?: string[]; all?: boolean }) => send<{ changed: number }>("POST", "/operations/confirm", b), (_, b) => (setStamped(new Set(b.ids ?? items.map((o) => o.id))), sound.play("drop"), clear()));
  const relearn = useBudgetAction(
    () => send<{ filled: number; transfers: number }>("POST", "/learning"),
    (r) => toast(r.filled || r.transfers ? t("budget.sorted", { n: r.filled, m: r.transfers }) : t("budget.sortedNone")),
  );
  const del = useDelete(clear);
  const filtered = Object.entries(f).some(([k, v]) => v && k !== "page" && k !== "sort");
  const exportQuery = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && k !== "page")).toString();
  const everything = useBudgetAction(() => api<{ ids: string[] }>(`/api/budget/operations/ids?${exportQuery}`), (r) => setPicked(new Set(r.ids.slice(0, 5000))));
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const accept = (o: BudgetOperation) => (o.proposal ? setCategory.mutate({ ids: [o.id], categoryId: o.proposal.categoryId }) : confirm.mutate({ ids: [o.id] }));
  // The register is read with the arrows; the letters act on the line one stands on.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest("input:not([type=checkbox]), textarea, select, [role=dialog], [role=slider], [role=menu]")) return;
      const rows = [...document.querySelectorAll<HTMLElement>("[data-op]")];
      const at = rows.findIndex((r) => r.contains(document.activeElement));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const next = rows[at < 0 ? 0 : at + (e.key === "ArrowDown" ? 1 : -1)];
        if (!next || (at < 0 && el !== document.body)) return;
        e.preventDefault();
        next.querySelector<HTMLElement>("[data-line]")?.focus();
        return next.scrollIntoView({ block: "nearest" });
      }
      const o = at < 0 ? undefined : items.find((x) => x.id === rows[at]!.dataset.op);
      if (!o) return;
      const free = !o.transfer && !o.splits.length;
      if (e.key === "x") toggle(o.id);
      else if (e.key === "c" && free) setPicking([o.id]);
      else if (e.key === "a" && free && (o.proposal || o.source === "guess")) accept(o);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const sum = items.filter((o) => picked.has(o.id));
  return (
    <>
      <PageHeader
        title={t("nav.operations")}
        action={
          <>
            <button className="pill-line" onClick={() => setManage(true)}>
              {t("budget.categoriesRules")}
            </button>
            <button className="pill-red" onClick={() => setOpen("new")}>
              {t("budget.addOperation")}
            </button>
          </>
        }
      />
      <Tape f={f} set={set} />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
        <input type="search" className="field max-lg:col-span-2" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("budget.searchOps")} aria-label={t("budget.searchOps")} />
        <select className="field" value={f.month} onChange={(e) => set({ month: e.target.value })} aria-label={t("budget.month")}>
          <option value="">{t("budget.allMonths")}</option>
          {[...new Set([...(f.month ? [f.month] : []), ...months])].sort().reverse().map((m) => (
            <option key={m} value={m}>
              {fmtMonth(m)}
            </option>
          ))}
        </select>
        <select className="field" value={f.category} onChange={(e) => set({ category: e.target.value })} aria-label={t("budget.category")}>
          <option value="">{t("budget.allCategories")}</option>
          <option value="none">{t("budget.none")}</option>
          {[...new Set(categories.map((c) => c.group))].map((g) => (
            <optgroup key={g} label={g}>
              {categories
                .filter((c) => c.group === g)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <select className="field max-lg:col-span-2" value={f.account} onChange={(e) => set({ account: e.target.value })} aria-label={t("budget.account")}>
          <option value="">{t("budget.allAccounts")}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      {more && <MoreFilters f={f} set={set} />}
      <div className="mt-4 flex min-h-10 flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-ivory-400">
        {q.data && (
          <p aria-live="polite">
            {t(q.data.total === 1 ? "budget.count1" : "budget.countN", { n: q.data.total.toLocaleString() })}
            {(q.data.inCents !== 0 || q.data.outCents !== 0) && (
              <>
                , <span className="num text-sage-400">{euro(q.data.inCents, { sign: true })}</span>, <span className="num text-ivory-200">{euro(q.data.outCents, { sign: true })}</span>
              </>
            )}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:ml-auto">
          {!!learning?.uncategorised && f.category !== "none" && (
            <>
              <button className={linkClass} onClick={() => (setText(""), set({ ...NONE, category: "none" }))}>
                {t("budget.toSort", { n: learning.uncategorised })}
              </button>
            </>
          )}
          {!!learning?.toConfirm && f.status !== "guess" && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (setText(""), set({ ...NONE, status: "guess" }))}>
              {t("budget.toConfirm", { n: learning.toConfirm })}
            </button>
          )}
          {f.status === "guess" && !!learning?.toConfirm && (
            <button className="pill-line" onClick={() => confirm.mutate({ all: true })}>
              {t("budget.confirmAll")}
            </button>
          )}
          {duplicates.length > 0 && (
            <button className={linkClass} onClick={() => review("duplicates")}>
              {t(duplicates.length > 1 ? "budget.duplicatesN" : "budget.duplicates1", { n: duplicates.length })}
            </button>
          )}
          {!!learning?.uncategorised && f.category === "none" && (
            <Link href="/budget/sort" className="pill-line">
              {t("budget.byMerchant")}
            </Link>
          )}
          {!!learning?.uncategorised && f.category === "none" && (
            <button className="pill-ghost max-sm:-ml-4" onClick={() => relearn.mutate(undefined)} disabled={relearn.isPending}>
              {t("budget.sortAuto")}
            </button>
          )}
          <button className={linkClass} aria-expanded={more} onClick={() => setMore(!more)}>
            {extra ? t("budget.moreFiltersN", { n: extra }) : t("budget.moreFilters")}
          </button>
          {!!q.data?.total && (
            <a className={linkClass} href={`/api/budget/export.csv?${exportQuery}`} download>
              {t("budget.export")}
            </a>
          )}
          {filtered && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (setText(""), set(NONE))}>
              {t("budget.clearFilters")}
            </button>
          )}
        </div>
      </div>

      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <Skeleton className="mt-6 h-96" />
      ) : !items.length && f.month > thisMonth() ? null : !items.length ? (
        <div className="mt-10">
          <Bare what="book" title={t(filtered ? "budget.nothingFound" : "budget.noOperations")} action={!filtered && <Bring />}>
            {t(filtered ? "budget.nothingFoundLead" : "budget.noOperationsLead")}
          </Bare>
        </div>
      ) : (
        <div className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""} ${picked.size ? "pb-24" : ""}`}>
          <div className="v-register paper -mx-2 mt-6 px-3 pb-8 pt-5 sm:mx-0 sm:px-6">
            {days.map((d, i) => {
              const total = d.ops.reduce((n, o) => n + (o.transfer ? 0 : o.cents), 0);
              return (
                <section key={`${d.date}${i}`} className="v-register-day">
                  <h2 className="flex items-baseline gap-2 lg:block lg:pt-2.5">
                    <span className="figure text-[1.9rem] leading-none text-ivory-50 lg:text-[2.3rem]">{Number(d.date.slice(8))}</span>
                    <span className="text-[13px] leading-tight text-ivory-300 first-letter:uppercase lg:mt-1 lg:block" title={fmtDayFull(d.date)}>
                      {`${fmtDay(d.date, { weekday: "short" })} ${fmtDay(d.date, { month: "short", ...(d.date.slice(0, 4) === thisMonth().slice(0, 4) ? {} : { year: "2-digit" }) }).toLowerCase()}`}
                    </span>
                    {d.ops.length > 1 && total !== 0 && (
                      <span className="num ml-auto text-[13px] font-semibold text-ivory-200 lg:mt-1 lg:block" title={t("vault.dayTotal")}>
                        <span className="sr-only">{t("vault.dayTotal")} </span>
                        {euro(total, { sign: true })}
                      </span>
                    )}
                  </h2>
                  <ul className="min-w-0">
                    {d.ops.map((o) => (
                      <Row
                        key={o.id}
                        o={o}
                        account={accounts.length > 1 ? (accounts.find((a) => a.id === o.accountId)?.name ?? "") : ""}
                        other={accounts.find((a) => a.id === o.transfer?.accountId)?.name}
                        selecting={picked.size > 0}
                        picked={picked.has(o.id)}
                        stamped={stamped.has(o.id)}
                        onPick={() => toggle(o.id)}
                        onOpen={() => setOpen(o)}
                        onCategory={() => setPicking([o.id])}
                        onAccept={() => accept(o)}
                        onDelete={() => del.mutate([o.id])}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="mt-4 hidden text-[13px] leading-loose text-ivory-500 [@media(pointer:fine)]:block">
            <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> {t("vault.keysOps")} <kbd className="kbd ml-3">Enter</kbd> {t("vault.keysOpen")} <kbd className="kbd ml-3">C</kbd> {t("vault.keysSort")} <kbd className="kbd ml-3">A</kbd> {t("vault.keysYes")} <kbd className="kbd ml-3">X</kbd> {t("vault.keysPick")}
          </p>
          <p className="mt-4 text-[13px] text-ivory-500 [@media(pointer:fine)]:hidden">{t("vault.swipeOps")}</p>
          {q.data!.pages > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-4 text-sm text-ivory-400" aria-label={t("budget.pages")}>
              <button className="pill-line" disabled={q.data!.page <= 1} onClick={() => (set({ page: String(q.data!.page - 1) }), scrollTo({ top: 0 }))}>
                {t("budget.newer")}
              </button>
              <span className="num">
                {q.data!.page} / {q.data!.pages}
              </span>
              <button className="pill-line" disabled={q.data!.page >= q.data!.pages} onClick={() => (set({ page: String(q.data!.page + 1) }), scrollTo({ top: 0 }))}>
                {t("budget.older")}
              </button>
            </nav>
          )}
        </div>
      )}

      {picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-3 pb-3 md:bottom-0 md:pb-6 md:pl-[var(--sidebar-w)]">
          <div className="panel flex max-w-full animate-sheet-in flex-wrap items-center gap-1 px-3 py-2 shadow-lift" role="toolbar" aria-label={t("budget.selection")}>
            <span className="px-2 text-sm text-ivory-200">{t(picked.size > 1 ? "budget.pickedN" : "budget.picked1", { n: picked.size })}{sum.length === picked.size && <span className="num ml-2 font-semibold text-ivory-50">{t("vault.pickedSum", { amount: euro(sum.reduce((n, o) => n + o.cents, 0), { sign: true }) })}</span>}</span>
            <button className="pill-ivory" onClick={() => setPicking([...picked])}>
              {t("budget.categorise")}
            </button>
            <button className="pill-ghost" onClick={() => setBulk(true)}>
              {t("common.edit")}
            </button>
            {picked.size < items.length ? (
              <button className="pill-ghost" onClick={() => setPicked(new Set(items.map((o) => o.id)))}>
                {t("budget.wholePage")}
              </button>
            ) : (
              picked.size < (q.data?.total ?? 0) && (
                <button className="pill-ghost" onClick={() => everything.mutate(undefined)} disabled={everything.isPending}>
                  {t("budget.pickAll", { n: q.data!.total.toLocaleString() })}
                </button>
              )
            )}
            <button className="pill-ghost text-crimson-300" onClick={() => del.mutate([...picked])}>
              {t("common.delete")}
            </button>
            <button className="pill-ghost" onClick={clear}>
              {t("common.cancel")}
            </button>
          </div>
        </div>
      )}
      {open && <OperationDialog op={open === "new" ? undefined : open} onShare={(op) => (setOpen(null), setSharing(op))} onClose={() => setOpen(null)} />}
      {sharing && <ExpenseDialog op={sharing} onClose={() => setSharing(null)} />}
      {bulk && <BulkDialog ids={[...picked]} tags={[...new Set(items.filter((o) => picked.has(o.id)).flatMap((o) => o.tags))]} onClose={() => setBulk(false)} onDone={() => (setBulk(false), clear())} />}
      {reviewing && <DuplicatesDialog onClose={() => review(null)} />}
      {picking && (
        <CategoryDialog
          value={picking.length === 1 ? (items.find((o) => o.id === picking[0])?.categoryId ?? null) : undefined}
          allowNone
          onPick={(categoryId) => setCategory.mutate({ ids: picking, categoryId })}
          onClose={() => setPicking(null)}
        />
      )}
      {manage && <CategoriesDialog onClose={() => setManage(false)} />}
    </>
  );
}

/** What each day cost, on the roll of the till: a day pressed is read alone, pressed again it goes back to its month. */
function Tape({ f, set }: { f: Filters; set: (p: Partial<Filters>) => void }) {
  const t = useT();
  const i = useInsights().data;
  const one = f.from && f.from === f.to ? f.from : "";
  const month = f.month || one.slice(0, 7) || thisMonth();
  const today = todayLocal();
  if (!i?.days.length) return null;
  const by = new Map(i.days.map((d) => [d.date, d]));
  const days = Array.from({ length: daysIn(month) }, (_, k) => `${month}-${String(k + 1).padStart(2, "0")}`);
  const first = i.days[0]!.date.slice(0, 7);
  // One rent does not flatten the other days: what goes over the top is said, not drawn.
  const all = days.map((d) => by.get(d)?.cents ?? 0).filter(Boolean).sort((a, b) => a - b);
  const top = Math.max(2000, (all[Math.floor(all.length * 0.85)] ?? 0) * 1.25);
  const go = (n: number) => set({ from: "", to: "", month: addMonth(month, n) });
  return (
    <section className="mb-7">
      <div className="mb-3 flex items-center gap-1">
        <h2 className="title min-w-0 flex-1 text-[17px] text-ivory-100">
          <span className="inline-block first-letter:uppercase">{one ? fmtDayFull(one) : fmtMonth(month)}</span>
          {month <= thisMonth() && <span className="ml-3 text-[13px] font-normal text-ivory-400 max-sm:hidden">{t("vault.tape")}</span>}
        </h2>
        {one && (
          <button className="pill-ghost" onClick={() => set({ from: "", to: "", month })}>
            {t("vault.tapeAll")}
          </button>
        )}
        <button className="pill-ghost size-11 justify-center !px-0" disabled={month <= first} onClick={() => go(-1)} aria-label={t("vault.monthBefore")}>
          <Icon name="back" className="size-4" />
        </button>
        <button className="pill-ghost size-11 justify-center !px-0" disabled={month >= addMonth(thisMonth(), 11)} onClick={() => go(1)} aria-label={t("vault.monthAfter")}>
          <Icon name="back" className="size-4 rotate-180" />
        </button>
      </div>
      {month > thisMonth() ? (
        <Ahead month={month} />
      ) : (
      <Bars
        key={month}
        className="v-tape"
        points={days.map((d) => ({ at: fmtDay(d, { weekday: "short", day: "numeric" }), v: d > today ? null : (by.get(d)?.cents ?? 0), note: by.get(d)?.top ?? t("vault.nothingThen"), bad: d === one }))}
        say={(c) => euro(c, { round: c >= 10_000 })}
        max={top}
        height={118}
        label={t("vault.tape")}
        onPick={(k) => days[k]! <= today && set(days[k] === one ? { from: "", to: "", month } : { from: days[k]!, to: days[k]!, month: "" })}
      />
      )}
    </section>
  );
}

/** A line under a finger: pushed right it is sorted, left it is selected. */
function useSwipe(right: (() => void) | null, left: () => void) {
  const from = useRef<{ x: number; y: number; dx: number; on: boolean } | null>(null);
  const place = (el: HTMLElement, dx: number) => {
    el.style.transform = dx ? `translateX(${dx}px)` : "";
    el.style.transition = dx ? "none" : "transform .25s cubic-bezier(.25,1.4,.45,1)";
  };
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void (e.pointerType === "touch" && e.isPrimary && (from.current = { x: e.clientX, y: e.clientY, dx: 0, on: false })),
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = from.current;
      if (!s) return;
      const [dx, dy] = [e.clientX - s.x, e.clientY - s.y];
      if (!s.on && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.6) (s.on = true), e.currentTarget.setPointerCapture(e.pointerId);
      if (s.on) place(e.currentTarget, (s.dx = Math.max(-96, Math.min(right ? 96 : 0, dx))));
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      const s = from.current;
      from.current = null;
      if (!s?.on) return;
      place(e.currentTarget, 0);
      if (s.dx > 64) right?.();
      else if (s.dx < -64) left();
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => ((from.current = null), place(e.currentTarget, 0)),
  };
}

function MoreFilters({ f, set }: { f: Filters; set: (p: Partial<Filters>) => void }) {
  const t = useT();
  const tags = useTags().data ?? [];
  const [min, setMin] = useState(f.min ? centsInput(Number(f.min)) : "");
  const [max, setMax] = useState(f.max ? centsInput(Number(f.max)) : "");
  useEffect(() => (f.min || setMin(""), f.max || setMax(""), undefined), [f.min, f.max]);
  /** Once the field is left or Enter is hit: the list does not jump at each digit. */
  const amount = (k: "min" | "max", v: string) => {
    const c = typedCents(v);
    set({ [k]: c === null ? "" : String(Math.abs(c)) });
  };
  const money = (k: "min" | "max", v: string, change: (v: string) => void) => (
    <Field label={t(k === "min" ? "budget.minAmount" : "budget.maxAmount")}>
      <MoneyInput value={v} onChange={change} onBlur={() => amount(k, v)} onKeyDown={(e) => e.key === "Enter" && amount(k, v)} />
    </Field>
  );
  const choice = (k: "way" | "status" | "tag" | "sort", label: string, options: (readonly [string, string])[]) => (
    <Field label={label}>
      <select className="field" value={f[k]} onChange={(e) => set({ [k]: e.target.value })}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="panel-quiet mt-3 grid animate-sheet-in grid-cols-2 gap-4 p-4 lg:grid-cols-4">
      <Field label={t("budget.fromDate")}>
        <input type="date" className="field num" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
      </Field>
      <Field label={t("budget.toDateLong")}>
        <input type="date" className="field num" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
      </Field>
      {money("min", min, setMin)}
      {money("max", max, setMax)}
      {choice("way", t("budget.way"), [["", t("budget.wayBoth")], ["out", t("budget.waysOut")], ["in", t("budget.waysIn")]])}
      {choice("status", t("budget.only2"), [["", t("budget.statusAll")], ["guess", t("budget.statusGuess")], ["transfer", t("budget.statusTransfer")], ["receipt", t("budget.statusReceipt")], ["note", t("budget.statusNote")], ["shared", t("budget.statusShared")]])}
      {choice("tag", t("budget.tag"), [["", t("budget.allTags")], ...[...new Set([...(f.tag ? [f.tag] : []), ...tags.map((x) => x.tag)])].map((x) => [x, x] as const)])}
      {choice("sort", t("budget.sortBy"), [["", t("budget.sortDate")], ["amount", t("budget.sortAmount")]])}
    </div>
  );
}

function Row({
  o,
  account,
  other,
  selecting,
  picked,
  stamped,
  onPick,
  onOpen,
  onCategory,
  onAccept,
  onDelete,
}: {
  o: BudgetOperation;
  account: string;
  other?: string;
  selecting: boolean;
  picked: boolean;
  stamped: boolean;
  onPick: () => void;
  onOpen: () => void;
  onCategory: () => void;
  onAccept: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { name } = useCategoryName();
  // Sure enough: shown as sorted, with its reason under the pointer.
  const guessed = !!o.proposal || (o.source === "guess" && (o.confidence ?? 0) < 0.9);
  const why = useWhy();
  const cat = o.categoryId ?? o.proposal?.categoryId ?? null;
  const fixed = o.transfer ? t("budget.transfer", { name: other ?? "" }) : o.adjustment && !o.categoryId ? t("budget.adjustment") : o.splits.length ? o.splits.map((s) => name(s.categoryId)).join(", ") : null;
  const menu = useMenu(
    () => [
      { label: t("common.edit"), icon: "note", run: onOpen },
      !o.transfer && !o.splits.length && { label: t("budget.categorise"), icon: "contracts", run: onCategory },
      guessed && { label: t("budget.accept"), icon: "check", run: onAccept },
      { label: t(picked ? "budget.unpick" : "budget.pick"), icon: "habits", run: onPick },
      "sep",
      { label: t("common.delete"), icon: "trash", danger: true, run: onDelete },
    ],
    o.label,
  );
  const free = !o.transfer && !o.splits.length;
  const swipe = useSwipe(free ? (guessed ? onAccept : onCategory) : null, onPick);
  return (
    <li {...menu} data-op={o.id} {...swipe} className={`row v-line group grid touch-pan-y grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-[2px] py-1.5 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,15rem)_8.5rem] md:gap-x-4 ${picked ? "bg-ivory-100/[.1]" : ""}`}>
      <label className={`grid h-11 w-8 cursor-pointer place-items-center transition-opacity ${selecting || picked ? "" : "opacity-40 focus-within:opacity-100 group-hover:opacity-100"}`}>
        <input type="checkbox" className="peer sr-only" checked={picked} onChange={onPick} aria-label={t("budget.pickNamed", { name: o.label })} />
        <span className="grid size-[18px] place-items-center rounded-[3px] text-ink-950 shadow-[inset_0_0_0_1.5px_#6b6760] peer-checked:bg-ivory-100 peer-checked:shadow-none peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crimson-500">
          {picked && <Icon name="check" className="size-3.5" />}
        </span>
      </label>
      <button type="button" data-line className="flex min-w-0 items-center gap-3 py-1 text-left" onClick={onOpen}>
        <Shop brand={o.brand} label={o.label} size={28} className={o.transfer ? "opacity-50" : ""} />
        <span className="min-w-0">
        <span className={`block truncate text-[15px] ${o.transfer ? "text-ivory-400" : "text-ivory-100"}`}>{o.label}</span>
        {(account || o.note || o.tags.length > 0 || o.receipts > 0) && (
          <span className="block truncate text-[13px] text-ivory-500">
            {[account, o.note].filter(Boolean).join(", ")}
            {o.tags.map((x) => (
              <span key={x} className={`text-ivory-300 ${account || o.note ? "ml-2" : "mr-2"}`}>
                #{x}
              </span>
            ))}
            {o.receipts > 0 && (
              <span className="ml-2" title={t("budget.hasReceipt")}>
                <Icon name="file" className="inline size-3.5 align-[-2px]" />
                <span className="sr-only">{t("budget.hasReceipt")}</span>
              </span>
            )}
          </span>
        )}
        </span>
      </button>
      <div className="col-start-2 row-start-2 flex min-w-0 items-center gap-1 md:col-start-auto md:row-start-auto">
        {fixed !== null ? (
          <button type="button" className="min-h-8 truncate text-left text-[13px] text-ivory-500" onClick={onOpen}>
            {fixed}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onCategory}
              key={cat ?? "none"}
              className={`${stamped ? "v-stamp" : ""} min-h-8 min-w-0 truncate [@media(pointer:coarse)]:min-h-10 rounded-key px-3 text-left text-[13px] transition-colors max-md:-ml-3 ${cat === null ? "text-crimson-400 hover:bg-crimson-500/15" : guessed ? "text-ivory-300 shadow-[inset_0_0_0_1px_rgb(var(--ivory-500)/.6)] hover:text-ivory-50 max-md:ml-0" : "text-ivory-300 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}
              title={why(o.why ?? o.proposal?.why ?? null, o.confidence ?? o.proposal?.confidence) || undefined}
            >
              {name(cat)}
              {guessed && <span className="text-ember-400"> ?</span>}
            </button>
            {guessed && (
              <button type="button" className="grid size-8 shrink-0 place-items-center rounded-full text-ivory-400 hover:bg-ivory-100/[.07] hover:text-sage-400 [@media(pointer:coarse)]:size-10" onClick={onAccept} aria-label={t("budget.acceptNamed", { name: name(cat) })} title={t("budget.accept")}>
                <Icon name="check" className="size-4" />
              </button>
            )}
          </>
        )}
      </div>
      <Amount cents={o.cents} muted={!!o.transfer} className="col-start-3 row-start-1 pr-1 text-right text-[15px] md:col-start-auto md:row-start-auto" />
    </li>
  );
}
