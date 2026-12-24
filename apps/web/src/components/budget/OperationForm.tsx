import type { BudgetOperation, BudgetSplit } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Field, Segmented, Switch } from "../ui";
import { centsInput, errorText, euro, fmtDayFull, linkClass, send, typedCents, useAccounts, useBudgetAction, useDelete } from "./data";
import { Receipts, sendReceipt } from "./Receipts";
import { TagsField } from "./Sorting";
import { Amount, CategoryField, MoneyInput, useCategoryName, useWhy } from "./parts";

type Way = "out" | "in" | "move";
const LAST = "nocturne.budget.account";
interface Part {
  categoryId: string | null;
  amount: string;
  note: string;
}

/** Entry and edition of one operation: the amount first, what is needed after, the rest folded. */
export function OperationDialog({ op, amount: given, onClose, onShare }: { op?: BudgetOperation; /** Cents already typed elsewhere. */ amount?: number; onClose: () => void; onShare?: (op: BudgetOperation) => void }) {
  const t = useT();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived || a.id === op?.accountId);
  const { name } = useCategoryName();
  const why = useWhy();
  const [way, setWay] = useState<Way>(op && op.cents > 0 ? "in" : "out");
  const [amount, setAmount] = useState(op ? centsInput(Math.abs(op.cents)) : given ? centsInput(given) : "");
  const [label, setLabel] = useState(op?.label ?? "");
  const [date, setDate] = useState(op?.date ?? todayLocal());
  const [chosen, setAccount] = useState(op?.accountId ?? localStorage.getItem(LAST) ?? "");
  const account = accounts.some((a) => a.id === chosen) ? chosen : (accounts[0]?.id ?? "");
  const [to, setTo] = useState("");
  const [category, setCategory] = useState(op?.categoryId ?? op?.proposal?.categoryId ?? null);
  const [touched, setTouched] = useState(false);
  const [note, setNote] = useState(op?.note ?? "");
  const [tags, setTags] = useState(op?.tags ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [parts, setParts] = useState<Part[]>(op?.splits.map((s) => ({ categoryId: s.categoryId, amount: centsInput(Math.abs(s.cents) * (Math.sign(s.cents) === Math.sign(op.cents) ? 1 : -1)), note: s.note })) ?? []);
  const [rule, setRule] = useState(false);
  const [contains, setContains] = useState(op?.label ?? "");

  const cents = Math.abs(typedCents(amount) ?? 0);
  const sign = way === "in" ? 1 : -1;
  const split = parts.length > 0;
  const rest = cents - parts.reduce((n, p) => n + (typedCents(p.amount) ?? 0), 0);
  const other = accounts.find((a) => a.id === to && a.id !== account) ?? accounts.find((a) => a.id !== account);
  const move = !op && way === "move";
  const ok = cents > 0 && !!account && !!date && (move ? !!other : !!label.trim()) && (!split || (rest === 0 && parts.every((p) => typedCents(p.amount)))) && (!rule || contains.trim().length > 1);

  const saveRule = useBudgetAction(
    () => send<{ changed: number }>("POST", "/rules", { contains: contains.trim(), categoryId: category, past: true }),
    (r) => toast(r.changed ? t(r.changed > 1 ? "budget.ruleSavedN" : "budget.ruleSaved1", { n: r.changed }) : t("budget.ruleSaved")),
  );
  const save = useBudgetAction(
    async () => {
      if (move) return send("POST", "/transfers", { from: account, to: other!.id, cents, date, label: label.trim() });
      const splits: BudgetSplit[] = parts.map((p) => ({ categoryId: p.categoryId, cents: sign * typedCents(p.amount)!, note: p.note }));
      if (!op) {
        const made = await send<BudgetOperation>("POST", "/operations", { accountId: account, date, cents: sign * cents, label: label.trim(), note, tags, categoryId: split ? null : category, splits });
        // The operation exists: a refused receipt is told, without asking to type everything again.
        for (const f of files) await sendReceipt(made.id, f).catch((e) => toast(errorText(e), { tone: "err" }));
        return made;
      }
      const wasSplit = op.splits.length > 0;
      return send("PATCH", `/operations/${op.id}`, {
        date,
        label: label.trim(),
        note,
        ...(tags.join() !== op.tags.join() ? { tags } : {}),
        ...(op.manual && account !== op.accountId ? { accountId: account } : {}),
        ...(sign * cents !== op.cents ? { cents: sign * cents } : {}),
        ...(op.transfer ? {} : split ? { splits } : wasSplit || touched || category !== op.categoryId || op.source === "guess" ? { categoryId: category } : {}),
      });
    },
    () => {
      localStorage.setItem(LAST, account);
      if (rule && category) saveRule.mutate(undefined);
      onClose();
    },
  );
  const del = useDelete(onClose);
  const unlink = useBudgetAction(() => send("DELETE", `/operations/${op!.id}/transfer`), onClose);

  const startSplit = () =>
    setParts([
      { categoryId: category, amount: amount, note: "" },
      { categoryId: null, amount: "", note: "" },
    ]);
  const setPart = (i: number, p: Partial<Part>) => setParts(parts.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <Dialog
      title={op ? t("budget.operation") : t("budget.addOperation")}
      onClose={onClose}
      footer={
        <>
          {op && (
            <button type="button" className="pill-ghost mr-auto text-crimson-300" onClick={() => del.mutate([op.id])} disabled={del.isPending}>
              {t("common.delete")}
            </button>
          )}
          <button type="submit" form="op-form" className="pill-red" disabled={!ok || save.isPending}>
            {t(op ? "common.save" : "common.add")}
          </button>
        </>
      }
    >
      <form id="op-form" className="space-y-5" onSubmit={(e) => (e.preventDefault(), ok && !save.isPending && save.mutate(undefined))}>
        {!op?.transfer && (
          <Segmented
            label={t("budget.way")}
            value={way}
            options={[["out", t("budget.wayOut")], ["in", t("budget.wayIn")], ...(!op && accounts.length > 1 ? ([["move", t("budget.wayMove")]] as const) : [])]}
            onChange={setWay}
            className="flex w-full"
          />
        )}
        <MoneyInput big autoFocus={!op} value={amount} onChange={setAmount} aria-label={t("budget.amount")} />
        {op?.transfer && (
          <div className="panel-quiet flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-ivory-300">
            <span>{t("budget.transferWith", { name: accounts.find((a) => a.id === op.transfer!.accountId)?.name ?? "" })}</span>
            <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => unlink.mutate(undefined)}>
              {t("budget.notTransfer")}
            </button>
          </div>
        )}
        <Field label={t("budget.label")} hint={move ? t("common.optional") : undefined}>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} placeholder={move ? "" : t("budget.labelExample")} />
        </Field>
        {op?.rawLabel && op.rawLabel !== op.label && <p className="-mt-3 break-words text-[13px] text-ivory-500">{t("budget.rawLabel", { label: op.rawLabel })}</p>}
        {!move && !op?.transfer && !split && (
          <div>
            <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.category")}</p>
            <CategoryField value={category} onChange={(c) => (setCategory(c), setTouched(true))} kinds={way === "in" ? undefined : ["expense", "transfer"]} />
            {op && (op.why || op.proposal) && !touched && (
              <p className={`mt-2 text-[13px] ${op.proposal || (op.confidence ?? 1) < 0.9 ? "text-ember-400" : "text-ivory-400"}`}>{why(op.why ?? op.proposal?.why ?? null, op.confidence ?? op.proposal?.confidence)}</p>
            )}
            {op && category && (
              <div className="mt-3">
                <div className="flex items-center justify-between gap-4 text-sm text-ivory-300">
                  <label htmlFor="op-rule">{t("budget.alwaysThis", { category: name(category) })}</label>
                  <Switch id="op-rule" checked={rule} onChange={setRule} />
                </div>
                {rule && (
                  <div className="mt-3">
                    <Field label={t("budget.ruleContains")}>
                      <input className="field" value={contains} onChange={(e) => setContains(e.target.value)} maxLength={80} />
                    </Field>
                  </div>
                )}
              </div>
            )}
            <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-3" onClick={startSplit} disabled={!cents}>
              {t("budget.split")}
            </button>
          </div>
        )}
        {split && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ivory-200">{t("budget.parts")}</legend>
            <ul className="space-y-2">
              {parts.map((p, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_7.5rem_2.5rem] items-center gap-2">
                  <CategoryField value={p.categoryId} onChange={(c) => setPart(i, { categoryId: c })} />
                  <MoneyInput value={p.amount} onChange={(v) => {
                    // With two parts, the other one is what remains.
                    const other = cents - (typedCents(v) ?? 0);
                    setParts(parts.map((x, k) => (k === i ? { ...x, amount: v } : parts.length === 2 && other > 0 ? { ...x, amount: centsInput(other) } : x)));
                  }} aria-label={t("budget.amount")} />
                  <button type="button" className="pill-ghost size-10 px-0 text-ivory-500" onClick={() => setParts(parts.length > 2 ? parts.filter((_, k) => k !== i) : [])} aria-label={t("budget.removePart")}>
                    <Icon name="trash" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex items-baseline justify-between text-sm">
              <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => setParts([...parts, { categoryId: null, amount: rest > 0 ? centsInput(rest) : "", note: "" }])}>
                {t("budget.addPart")}
              </button>
              <span className={rest ? "text-ember-400" : "text-ivory-500"} role="status">
                {rest ? t("budget.partsLeft", { amount: euro(rest) }) : t("budget.partsDone")}
              </span>
            </div>
          </fieldset>
        )}
        <div className={`grid gap-4 ${move || accounts.length > 1 ? "sm:grid-cols-2" : ""}`}>
          <Field label={t("budget.date")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          {(move || accounts.length > 1) && (
            <Field label={t(move ? "budget.from" : "budget.account")}>
              <select className="field" value={account} onChange={(e) => setAccount(e.target.value)} disabled={!!op && (!op.manual || !!op.transfer)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {move && (
            <Field label={t("budget.to")}>
              <select className="field" value={other?.id ?? ""} onChange={(e) => setTo(e.target.value)}>
                {accounts
                  .filter((a) => a.id !== account)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </Field>
          )}
        </div>
        {!move && (
          <Field label={t("budget.note")} hint={t("common.optional")}>
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          </Field>
        )}
        {!move && <TagsField label={t("budget.tags")} value={tags} onChange={setTags} />}
        {!move && <Receipts op={op?.id} pending={files} onPending={setFiles} />}
        {op?.sharedId && (
          <p className="text-sm text-ivory-400">
            {t("budget.opShared")}{" "}
            <Link href="/budget/shared" className="link">
              {t("budget.sharing")}
            </Link>
          </p>
        )}
        {op && onShare && op.cents < 0 && !op.sharedId && !op.transfer && !op.splits.length && (
          <button type="button" className={linkClass} onClick={() => onShare(op)}>
            {t("budget.shareOp")}
          </button>
        )}
        {op && !op.transfer && !op.adjustment && accounts.length > 1 && <Candidates op={op} onDone={onClose} />}
      </form>
    </Dialog>
  );
}

/** Operations of the other accounts that could be the other half of a transfer. */
function Candidates({ op, onDone }: { op: BudgetOperation; onDone: () => void }) {
  const t = useT();
  const { data } = useQuery({ queryKey: ["budget", "candidates", op.id], queryFn: () => api<BudgetOperation[]>(`/api/budget/operations/${op.id}/candidates`) });
  const accounts = useAccounts().data ?? [];
  const link = useBudgetAction((b: string) => send("POST", "/transfers/link", { a: op.id, b }), onDone);
  if (!data?.length) return null;
  return (
    <section>
      <p className="mb-1 text-sm font-medium text-ivory-200">{t("budget.maybeTransfer")}</p>
      <ul>
        {data.slice(0, 3).map((c) => (
          <li key={c.id} className="row flex items-center gap-3 py-2 text-[13px]">
            <span className="min-w-0 flex-1 truncate text-ivory-300">
              {c.label}, {accounts.find((a) => a.id === c.accountId)?.name}, {fmtDayFull(c.date)}
            </span>
            <Amount cents={c.cents} />
            <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => link.mutate(c.id)}>
              {t("budget.linkBoth")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
