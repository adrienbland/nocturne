import type { BudgetOperation } from "@nocturne/shared";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { toast } from "../../lib/menu";
import { useMenu } from "../ContextMenu";
import { Icon } from "../Icon";
import { Empty, Field, LoadError, PageHeader, Skeleton } from "../ui";
import { CategoriesDialog } from "./Categories";
import { addMonth, centsInput, euro, fmtDay, fmtDayFull, fmtMonth, linkClass, send, thisMonth, typedCents, useAccounts, useBudgetAction, useCategories, useDelete, useDuplicates, useLearning, useOperations, useTags } from "./data";
import { OperationDialog } from "./OperationForm";
import { Amount, CategoryDialog, MoneyInput, Shop, useCategoryName, useWhy } from "./parts";
import { ExpenseDialog } from "./Shared";
import { BulkDialog, DuplicatesDialog } from "./Sorting";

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
  const filtered = Object.entries(f).some(([k, v]) => v && k !== "page" && k !== "sort");
  const exportQuery = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && k !== "page")).toString();
  const everything = useBudgetAction(() => api<{ ids: string[] }>(`/api/budget/operations/ids?${exportQuery}`), (r) => setPicked(new Set(r.ids.slice(0, 5000))));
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
        <Skeleton className="mt-4 h-96" />
      ) : !items.length ? (
        <Empty title={t(filtered ? "budget.nothingFound" : "budget.noOperations")}>{t(filtered ? "budget.nothingFoundLead" : "budget.noOperationsLead")}</Empty>
      ) : (
        <div className={`transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""} ${picked.size ? "pb-24" : ""}`}>
          {days.map((d, i) => (
            <section key={`${d.date}${i}`} className="mt-6 border-ivory-100/[.075] first:mt-2 lg:mt-0 lg:grid lg:grid-cols-[7.5rem_minmax(0,1fr)] lg:gap-4 lg:border-t lg:py-1 lg:first:mt-2 lg:first:border-t-0">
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
  return (
    <li {...menu} className={`row group grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-2 rounded-[2px] py-1.5 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,15rem)_8.5rem] md:gap-x-4 ${picked ? "bg-ivory-100/[.07]" : "hover:bg-ivory-100/[.03]"}`}>
      <label className={`grid h-11 w-8 cursor-pointer place-items-center transition-opacity ${selecting || picked ? "" : "opacity-40 focus-within:opacity-100 group-hover:opacity-100"}`}>
        <input type="checkbox" className="peer sr-only" checked={picked} onChange={onPick} aria-label={t("budget.pickNamed", { name: o.label })} />
        <span className="grid size-[18px] place-items-center rounded-[3px] text-ink-950 shadow-[inset_0_0_0_1.5px_#6b6760] peer-checked:bg-ivory-100 peer-checked:shadow-none peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crimson-500">
          {picked && <Icon name="check" className="size-3.5" />}
        </span>
      </label>
      <button type="button" className="flex min-w-0 items-center gap-3 py-1 text-left" onClick={onOpen}>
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
              className={`min-h-8 min-w-0 truncate [@media(pointer:coarse)]:min-h-10 rounded-full px-3 text-left text-[13px] transition-colors max-md:-ml-3 ${cat === null ? "text-crimson-400 hover:bg-crimson-950" : guessed ? "text-ivory-300 shadow-[inset_0_0_0_1px_#54545C] hover:text-ivory-50 max-md:ml-0" : "text-ivory-300 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}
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
