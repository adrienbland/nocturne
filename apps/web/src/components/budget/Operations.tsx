import type { BudgetOperation } from "@nocturne/shared";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { useMenu } from "../ContextMenu";
import { Icon } from "../Icon";
import { Empty, LoadError, PageHeader, Skeleton } from "../ui";
import { CategoriesDialog } from "./Categories";
import { addMonth, euro, fmtDay, fmtDayFull, fmtMonth, send, thisMonth, useAccounts, useBudgetAction, useCategories, useDelete, useLearning, useOperations } from "./data";
import { OperationDialog } from "./OperationForm";
import { Amount, CategoryDialog, useCategoryName } from "./parts";

const FILTERS = ["q", "account", "category", "month", "status", "page"] as const;

export function Operations() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) ?? ""])) as Record<(typeof FILTERS)[number], string>;
  const set = (patch: Partial<typeof f>) =>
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
  const months = useMemo(() => Array.from({ length: 36 }, (_, i) => addMonth(thisMonth(), -i)), []);

  const clear = () => setPicked(new Set());
  const setCategory = useBudgetAction(
    (v: { ids: string[]; categoryId: string | null }) => send<{ changed: number }>("POST", "/operations/category", v),
    (r, v) => {
      if (v.ids.length > 1) toast(t("budget.labelledN", { n: r.changed }));
      clear();
    },
  );
  const confirm = useBudgetAction((b: { ids?: string[]; all?: boolean }) => send<{ changed: number }>("POST", "/operations/confirm", b), clear);
  const relearn = useBudgetAction(
    () => send<{ filled: number; transfers: number }>("POST", "/learning"),
    (r) => toast(r.filled || r.transfers ? t("budget.sorted", { n: r.filled, m: r.transfers }) : t("budget.sortedNone")),
  );
  const del = useDelete(clear);
  const filtered = Object.entries(f).some(([k, v]) => v && k !== "page");
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });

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
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {!!learning?.uncategorised && f.category !== "none" && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (setText(""), set({ q: "", account: "", month: "", status: "", category: "none" }))}>
              {t("budget.toSort", { n: learning.uncategorised })}
            </button>
          )}
          {!!learning?.toConfirm && f.status !== "guess" && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (setText(""), set({ q: "", account: "", month: "", category: "", status: "guess" }))}>
              {t("budget.toConfirm", { n: learning.toConfirm })}
            </button>
          )}
          {f.status === "guess" && !!learning?.toConfirm && (
            <button className="pill-line" onClick={() => confirm.mutate({ all: true })}>
              {t("budget.confirmAll")}
            </button>
          )}
          {!!learning?.uncategorised && (
            <button className="pill-ghost max-sm:-ml-4" onClick={() => relearn.mutate(undefined)} disabled={relearn.isPending}>
              {t("budget.sortAuto")}
            </button>
          )}
          {filtered && (
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (setText(""), set({ q: "", account: "", month: "", category: "", status: "" }))}>
              {t("budget.clearFilters")}
            </button>
          )}
        </div>
      </div>

      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <Skeleton className="mt-4 h-96" />
      ) : !items.length ? (
        <Empty title={t(filtered ? "budget.nothingFound" : "budget.noOperations")}>{t(filtered ? "budget.nothingFoundLead" : "budget.noOperationsLead")}</Empty>
      ) : (
        <div className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""} ${picked.size ? "pb-24" : ""}`}>
          {days.map((d) => (
            <section key={d.date} className="mt-6 border-ivory-100/[.075] first:mt-2 lg:mt-0 lg:grid lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:gap-4 lg:border-t lg:py-1 lg:first:mt-2 lg:first:border-t-0">
              <h2 className="mb-1 text-[13px] text-ivory-500 first-letter:uppercase lg:pt-[1.15rem] lg:leading-5">
                <span className="lg:hidden">{fmtDayFull(d.date)}</span>
                <span className="hidden first-letter:uppercase lg:block" title={fmtDayFull(d.date)}>
                  {fmtDay(d.date, { weekday: "short", day: "numeric", month: "short", ...(d.date.slice(0, 4) === thisMonth().slice(0, 4) ? {} : { year: "2-digit" }) })}
                </span>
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
                    onPick={() => toggle(o.id)}
                    onOpen={() => setOpen(o)}
                    onCategory={() => setPicking([o.id])}
                    onAccept={() => (o.proposal ? setCategory.mutate({ ids: [o.id], categoryId: o.proposal.categoryId }) : confirm.mutate({ ids: [o.id] }))}
                    onDelete={() => del.mutate([o.id])}
                  />
                ))}
              </ul>
            </section>
          ))}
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
            <span className="px-2 text-sm text-ivory-200">{t(picked.size > 1 ? "budget.pickedN" : "budget.picked1", { n: picked.size })}</span>
            <button className="pill-ivory" onClick={() => setPicking([...picked])}>
              {t("budget.categorise")}
            </button>
            {picked.size < items.length && (
              <button className="pill-ghost" onClick={() => setPicked(new Set(items.map((o) => o.id)))}>
                {t("budget.wholePage")}
              </button>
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
      {open && <OperationDialog op={open === "new" ? undefined : open} onClose={() => setOpen(null)} />}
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

function Row({
  o,
  account,
  other,
  selecting,
  picked,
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
  onPick: () => void;
  onOpen: () => void;
  onCategory: () => void;
  onAccept: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const { name } = useCategoryName();
  const guessed = o.source === "guess" || !!o.proposal;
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
  return (
    <li {...menu} className={`row group grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-[2px] py-1.5 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,15rem)_8.5rem] md:gap-x-4 ${picked ? "bg-ivory-100/[.07]" : "hover:bg-ivory-100/[.03]"}`}>
      <label className={`grid h-11 w-8 cursor-pointer place-items-center transition-opacity ${selecting || picked ? "" : "opacity-40 focus-within:opacity-100 group-hover:opacity-100"}`}>
        <input type="checkbox" className="peer sr-only" checked={picked} onChange={onPick} aria-label={t("budget.pickNamed", { name: o.label })} />
        <span className="grid size-[18px] place-items-center rounded-[3px] text-ink-950 shadow-[inset_0_0_0_1.5px_#6b6760] peer-checked:bg-ivory-100 peer-checked:shadow-none peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crimson-500">
          {picked && <Icon name="check" className="size-3.5" />}
        </span>
      </label>
      <button type="button" className="min-w-0 py-1 text-left" onClick={onOpen}>
        <span className={`block truncate text-[15px] ${o.transfer ? "text-ivory-400" : "text-ivory-100"}`}>{o.label}</span>
        {(account || o.note) && <span className="block truncate text-[13px] text-ivory-500">{[account, o.note].filter(Boolean).join(", ")}</span>}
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
              className={`min-h-8 min-w-0 truncate [@media(pointer:coarse)]:min-h-10 rounded-full px-3 text-left text-[13px] transition-colors max-md:-ml-3 ${cat === null ? "text-crimson-400 hover:bg-crimson-950" : guessed ? "text-ivory-300 shadow-[inset_0_0_0_1px_#54545C] hover:text-ivory-50 max-md:ml-0" : "text-ivory-300 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}
              title={guessed ? t("budget.guessed", { n: Math.round((o.confidence ?? o.proposal?.confidence ?? 0) * 100) }) : undefined}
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
