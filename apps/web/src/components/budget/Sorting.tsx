import type { BudgetDuplicate } from "@nocturne/shared";
import { useId, useState } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Field, Skeleton } from "../ui";
import { euro, fmtDayShort, fmtSpan, send, useAccounts, useBudgetAction, useDelete, useDuplicates, useMerchants, useTags } from "./data";
import { Amount, CategoryDialog, CategoryField, useCategoryName } from "./parts";

/** Labels of the user's own: typed, or picked among those already used. */
export function TagsField({ value, onChange, label, known }: { value: string[]; onChange: (tags: string[]) => void; label: string; known?: string[] }) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState("");
  const used = useTags().data ?? [];
  const add = (raw: string) => {
    const next = raw.split(",").map((x) => x.trim().replace(/^#+/, "").trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    if (next.length) onChange([...new Set([...value, ...next])].slice(0, 10));
    setText("");
  };
  const ideas = (known ?? used.map((x) => x.tag)).filter((x) => !value.includes(x));
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-ivory-200">
        {label} <span className="font-normal text-ivory-500">({t("common.optional")})</span>
      </label>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((x) => (
            <li key={x}>
              <button type="button" className="flex min-h-9 items-center gap-1.5 rounded-full bg-ivory-100/[.1] py-1 pl-3.5 pr-2.5 text-sm text-ivory-100 hover:bg-ivory-100/[.16] [@media(pointer:coarse)]:min-h-11" onClick={() => onChange(value.filter((y) => y !== x))} aria-label={t("budget.removeTag", { name: x })}>
                {x}
                <svg viewBox="0 0 16 16" className="size-3 text-ivory-400" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        className="field"
        list={`${id}list`}
        value={text}
        maxLength={40}
        autoComplete="off"
        placeholder={t("budget.tagExample")}
        // Choosing in the list fills the field in one go: taken at once.
        onChange={(e) => (e.target.value.includes(",") || (ideas.includes(e.target.value) && !(e.nativeEvent as InputEvent).inputType?.startsWith("insertText")) ? add(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => e.key === "Enter" && text.trim() && (e.preventDefault(), add(text))}
        onBlur={() => text.trim() && add(text)}
      />
      <datalist id={`${id}list`}>
        {ideas.slice(0, 50).map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </div>
  );
}

/** One change for many operations: only what is filled in is touched. */
export function BulkDialog({ ids, tags, onClose, onDone }: { ids: string[]; /** Tags seen on the selection, that can be removed. */ tags: string[]; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [category, setCategory] = useState<string | null>(null);
  const [add, setAdd] = useState<string[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const empty = !category && !add.length && !remove.length && !note.trim();
  const save = useBudgetAction(
    () => send<{ changed: number }>("POST", "/operations/edit", { ids, ...(category ? { categoryId: category } : {}), ...(add.length ? { addTags: add } : {}), ...(remove.length ? { removeTags: remove } : {}), ...(note.trim() ? { note: note.trim() } : {}) }),
    () => (toast(t(ids.length > 1 ? "budget.changedN" : "budget.changed1", { n: ids.length })), onDone()),
  );
  return (
    <Dialog
      title={t(ids.length > 1 ? "budget.editN" : "budget.edit1", { n: ids.length })}
      onClose={onClose}
      footer={
        <button className="pill-red" form="bulk" disabled={empty || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="bulk" className="space-y-6" onSubmit={(e) => (e.preventDefault(), !empty && save.mutate(undefined))}>
        <p className="text-sm text-ivory-400">{t("budget.bulkLead")}</p>
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.category")}</p>
          <CategoryField value={category} onChange={setCategory} empty={t("budget.unchanged")} />
        </div>
        <TagsField label={t("budget.addTags")} value={add} onChange={setAdd} />
        {tags.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.dropTags")}</p>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((x) => (
                <button key={x} type="button" aria-pressed={remove.includes(x)} onClick={() => setRemove(remove.includes(x) ? remove.filter((y) => y !== x) : [...remove, x])} className={`min-h-9 rounded-full px-3.5 text-sm [@media(pointer:coarse)]:min-h-11 ${remove.includes(x) ? "bg-ivory-100 text-ink-950 line-through" : "bg-ivory-100/[.06] text-ivory-200 hover:bg-ivory-100/[.13]"}`}>
                  {x}
                </button>
              ))}
            </div>
          </div>
        )}
        <Field label={t("budget.noteForAll")} hint={t("common.optional")}>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
      </form>
    </Dialog>
  );
}

/** What is left to sort, shop by shop: one choice files all its operations and the ones to come. */
export function MerchantList({ limit = 60 }: { limit?: number }) {
  const t = useT();
  const { name } = useCategoryName();
  const q = useMerchants();
  const [pick, setPick] = useState<string | null>(null);
  const sort = useBudgetAction((v: { key: string; categoryId: string }) => send<{ changed: number }>("POST", "/merchants/sort", v), (r) => toast(t(r.changed > 1 ? "budget.labelledN" : "budget.labelled1", { n: r.changed })));
  if (q.isPending) return <Skeleton className="h-48" />;
  const all = q.data ?? [];
  if (!all.length) return <p className="py-2 text-[15px] text-ivory-300">{t("budget.allSorted")}</p>;
  const busy = sort.isPending ? sort.variables?.key : null;
  return (
    <>
      <ul>
        {all.slice(0, limit).map((m) => (
          <li key={m.key} className={`row flex flex-wrap items-center gap-x-4 gap-y-1.5 py-2.5 transition-opacity ${busy === m.key ? "opacity-40" : ""}`}>
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate text-[15px] text-ivory-100">{m.label}</span>
              <span className="num block text-[13px] text-ivory-500">
                {t(m.count > 1 ? "budget.timesN" : "budget.times1", { n: m.count })}, {euro(m.total, { sign: true })}, {fmtDayShort(m.lastDate)}
              </span>
            </span>
            <span className="flex gap-1">
              {m.proposal && (
                <button className="pill-line" onClick={() => sort.mutate({ key: m.key, categoryId: m.proposal! })} disabled={sort.isPending}>
                  <Icon name="check" className="size-4" />
                  {name(m.proposal)}
                </button>
              )}
              <button className={m.proposal ? "pill-ghost" : "pill-line"} onClick={() => setPick(m.key)} disabled={sort.isPending} aria-label={t("budget.chooseFor", { name: m.label })}>
                {t(m.proposal ? "budget.other" : "budget.choose")}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {all.length > limit && <p className="mt-3 text-[13px] text-ivory-500">{t("budget.moreShops", { n: all.length - limit })}</p>}
      {pick && <CategoryDialog title={all.find((m) => m.key === pick)?.label} allowNone={false} onPick={(categoryId) => categoryId && sort.mutate({ key: pick, categoryId })} onClose={() => setPick(null)} />}
    </>
  );
}
export function MerchantDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <Dialog title={t("budget.byMerchant")} onClose={onClose} wide>
      <p className="mb-4 max-w-[60ch] text-sm leading-relaxed text-ivory-400">{t("budget.byMerchantLead")}</p>
      <MerchantList />
    </Dialog>
  );
}

export function DuplicatesDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const q = useDuplicates();
  const accounts = useAccounts().data ?? [];
  const keep = useBudgetAction((d: BudgetDuplicate) => send("POST", "/duplicates/keep", { a: d.a.id, b: d.b.id }));
  const del = useDelete();
  const busy = keep.isPending || del.isPending;
  return (
    <Dialog title={t("budget.duplicates")} onClose={onClose} wide>
      <p className="mb-4 max-w-[60ch] text-sm leading-relaxed text-ivory-400">{t("budget.duplicatesLead")}</p>
      {q.isPending ? (
        <Skeleton className="h-40" />
      ) : !q.data?.length ? (
        <p className="py-2 text-[15px] text-ivory-300">{t("budget.noDuplicates")}</p>
      ) : (
        <ul>
          {q.data.map((d) => (
            <li key={`${d.a.id}${d.b.id}`} className="row py-3">
              {[d.a, d.b].map((o) => (
                <p key={o.id} className="flex items-baseline gap-3 py-0.5 text-[15px]">
                  <span className="min-w-0 flex-1 truncate text-ivory-100">{o.label}</span>
                  <span className="shrink-0 text-[13px] text-ivory-500">{fmtSpan(o.date)}</span>
                  <Amount cents={o.cents} />
                </p>
              ))}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-ivory-500">
                  {t(d.kind === "again" ? "budget.dupAgain" : "budget.dupTwice")} {accounts.length > 1 && accounts.find((a) => a.id === d.a.accountId)?.name}
                </p>
                <span className="flex gap-1">
                  <button className="pill-ghost" disabled={busy} onClick={() => keep.mutate(d)}>
                    {t("budget.dupKeep")}
                  </button>
                  <button className="pill-line" disabled={busy} onClick={() => del.mutate([d.b.id])}>
                    {t("budget.dupDelete")}
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
