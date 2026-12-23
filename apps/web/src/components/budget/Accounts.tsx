import type { BudgetAccount, BudgetAccountKind } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { fmtAgo, todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { Dialog, Empty, Field, LoadError, PageHeader, SectionTitle, Skeleton } from "../ui";
import { Bank } from "./Bank";
import { centsInput, euro, fmtDay, fmtDayFull, send, typedCents, useAccounts, useBudgetAction, useImports } from "./data";
import { DropZone, ImportDialog, KindPicker } from "./Import";
import { BigMoney, MoneyInput } from "./parts";

export function Accounts() {
  const t = useT();
  const q = useAccounts();
  const [edit, setEdit] = useState<BudgetAccount | "new" | null>(null);
  const [check, setCheck] = useState<BudgetAccount | null>(null);
  const [file, setFile] = useState<{ file: File; account?: string } | null>(null);
  const [archived, setArchived] = useState(false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const all = q.data ?? [];
  const open = all.filter((a) => !a.archived);
  const old = all.filter((a) => a.archived);
  return (
    <>
      <PageHeader
        title={t("nav.accounts")}
        action={
          <button className={open.length ? "pill-line" : "pill-red"} onClick={() => setEdit("new")}>
            {t("budget.newAccount")}
          </button>
        }
      />
      <div className="space-y-16 md:space-y-20">
        {q.isPending ? (
          <Skeleton className="h-64" />
        ) : !open.length ? (
          <Empty
            title={t("budget.noAccount")}
            action={
              <Link className="pill-ivory" href="/budget/start">
                {t("budget.startGuide")}
              </Link>
            }
          >
            {t("budget.noAccountLead")}
          </Empty>
        ) : (
          <section>
            <BigMoney cents={open.reduce((n, a) => n + a.balance, 0)} className="text-[clamp(3.6rem,9vw,6.5rem)] text-ivory-50" />
            <p className="voice mb-8 mt-4 text-[17px] text-ivory-300">{t(open.length > 1 ? "budget.allTogetherN" : "budget.allTogether1", { n: open.length })}</p>
            <ul>
              {open.map((a) => (
                <Row key={a.id} a={a} onEdit={() => setEdit(a)} onCheck={() => setCheck(a)} />
              ))}
            </ul>
          </section>
        )}
        {old.length > 0 && (
          <section className="!mt-6">
            <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" aria-expanded={archived} onClick={() => setArchived(!archived)}>
              {t(old.length > 1 ? "budget.archivedN" : "budget.archived1", { n: old.length })}
            </button>
            {archived && (
              <ul className="mt-3 opacity-70">
                {old.map((a) => (
                  <Row key={a.id} a={a} onEdit={() => setEdit(a)} onCheck={() => setCheck(a)} />
                ))}
              </ul>
            )}
          </section>
        )}
        {open.length > 0 && (
          <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
            <section>
              <SectionTitle>{t("budget.importTitle")}</SectionTitle>
              <DropZone onFile={(f) => setFile({ file: f })} className="panel-quiet px-6 py-8 text-center">
                <p className="mb-5 text-sm leading-relaxed text-ivory-300">{t("budget.dropHere")}</p>
              </DropZone>
              <p className="mt-3 text-[13px] leading-relaxed text-ivory-400">
                {t("budget.whereFile")} {t("budget.importSafe")}
              </p>
            </section>
            <Imports accounts={all} />
          </div>
        )}
        <Bank accounts={open} />
        <section>
          <SectionTitle>{t("budget.export")}</SectionTitle>
          <p className="mb-4 max-w-[56ch] text-sm leading-relaxed text-ivory-400">{t("budget.exportLead")}</p>
          <div className="flex gap-2">
            <a className="pill-line" href="/api/budget/export.csv" download>
              CSV
            </a>
            <a className="pill-line" href="/api/budget/export.json" download>
              JSON
            </a>
          </div>
        </section>
      </div>
      {edit && <AccountDialog a={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {check && <ReconcileDialog a={check} onClose={() => setCheck(null)} />}
      {file && <ImportDialog file={file.file} account={file.account} onClose={() => setFile(null)} />}
    </>
  );
}

function Row({ a, onEdit, onCheck }: { a: BudgetAccount; onEdit: () => void; onCheck: () => void }) {
  const t = useT();
  const archive = useBudgetAction((archived: boolean) => send("PATCH", `/accounts/${a.id}`, { archived }));
  const del = useBudgetAction(() => send("DELETE", `/accounts/${a.id}`));
  const gap = a.bankBalance ? a.bankBalance.cents - a.bankBalance.computed : 0;
  const menu = () => [
    { label: t("common.edit"), icon: "note" as const, run: onEdit },
    { label: t("budget.reconcile"), icon: "check" as const, run: onCheck },
    "sep" as const,
    a.operations || a.archived ? { label: t(a.archived ? "budget.unarchive" : "budget.archive"), icon: "box" as const, run: () => archive.mutate(!a.archived) } : { label: t("common.delete"), icon: "trash" as const, danger: true, run: () => del.mutate(undefined) },
  ];
  return (
    <li className="row flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
      <button className="min-w-0 flex-1 py-1 text-left" onClick={onEdit}>
        <span className="block truncate text-[17px] text-ivory-100">{a.name}</span>
        <span className="block text-[13px] text-ivory-500">
          {t(`budget.kind.${a.kind}`)}
          {a.lastDate && `, ${t("budget.lastOperation", { date: fmtDay(a.lastDate) })}`}
        </span>
      </button>
      <span className={`num text-xl ${a.balance < 0 ? "text-loss-500" : "text-ivory-50"}`}>{euro(a.balance)}</span>
      <MenuButton build={menu} label={t("menu.more")} />
      {gap !== 0 && (
        <button className="basis-full text-left text-[13px] text-ember-400" onClick={onCheck}>
          {t("budget.gap", { amount: euro(Math.abs(gap)), date: fmtDay(a.bankBalance!.date) })}
        </button>
      )}
    </li>
  );
}

function AccountDialog({ a, onClose }: { a: BudgetAccount | null; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(a?.name ?? "");
  const [kind, setKind] = useState<BudgetAccountKind>(a?.kind ?? "current");
  const [opening, setOpening] = useState(a ? centsInput(a.openingCents) : "");
  const [date, setDate] = useState(a?.openingDate ?? todayLocal());
  const cents = opening.trim() ? typedCents(opening) : 0;
  const save = useBudgetAction(() => send(a ? "PATCH" : "POST", a ? `/accounts/${a.id}` : "/accounts", { name: name.trim(), kind, openingCents: cents, openingDate: date }), onClose);
  return (
    <Dialog
      title={a?.name ?? t("budget.newAccount")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="account" disabled={!name.trim() || cents === null || !date || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="account" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
        <Field label={t("budget.name")}>
          <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("budget.accountExample")} />
        </Field>
        <KindPicker value={kind} onChange={setKind} />
        {kind === "credit" && <p className="-mt-2 text-[13px] text-ivory-400">{t("budget.creditHint")}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("budget.opening")}>
            <MoneyInput value={opening} onChange={setOpening} />
          </Field>
          <Field label={t("budget.openingDate")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        </div>
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("budget.openingHint")}</p>
      </form>
    </Dialog>
  );
}

function ReconcileDialog({ a, onClose }: { a: BudgetAccount; onClose: () => void }) {
  const t = useT();
  const [value, setValue] = useState("");
  const cents = typedCents(value);
  const gap = cents === null ? 0 : cents - a.balance;
  const save = useBudgetAction(() => send("POST", `/accounts/${a.id}/reconcile`, { cents }), () => (toast(t(gap ? "budget.reconciled" : "budget.reconciledSame")), onClose()));
  return (
    <Dialog
      title={t("budget.reconcile")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="reconcile" disabled={cents === null || save.isPending}>
          {t(gap ? "budget.adjust" : "budget.confirm")}
        </button>
      }
    >
      <form id="reconcile" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
        <p className="mb-5 text-sm leading-relaxed text-ivory-300">{t("budget.reconcileLead", { name: a.name, amount: euro(a.balance) })}</p>
        <MoneyInput big autoFocus value={value} onChange={setValue} aria-label={t("budget.realBalance")} />
        <p className="mt-3 min-h-5 text-sm text-ivory-400" role="status">
          {cents === null ? "" : gap ? t("budget.willAdjust", { amount: euro(gap, { sign: true }) }) : t("budget.sameBalance")}
        </p>
      </form>
    </Dialog>
  );
}

function Imports({ accounts }: { accounts: BudgetAccount[] }) {
  const t = useT();
  const list = useImports().data ?? [];
  const [ask, setAsk] = useState<string | null>(null);
  const undo = useBudgetAction((id: string) => send<{ removed: number }>("DELETE", `/imports/${id}`), (r) => (setAsk(null), toast(t(r.removed > 1 ? "budget.undoneN" : "budget.undone1", { n: r.removed }))));
  return (
    <section>
      <SectionTitle>{t("budget.imports")}</SectionTitle>
      {!list.length && <p className="text-sm text-ivory-400">{t("budget.noImports")}</p>}
      <ul>
        {list.slice(0, 8).map((i) => (
          <li key={i.id} className="row flex items-center gap-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] text-ivory-200" title={fmtDayFull(i.at.slice(0, 10))}>
                {i.source === "bank" ? t("budget.fromBank") : i.filename || i.source.toUpperCase()}
              </span>
              <span className="block text-[13px] text-ivory-500">
                {accounts.find((a) => a.id === i.accountId)?.name}, {fmtAgo(i.at)}, {i.known ? t("budget.addedKnown", { n: i.added, m: i.known }) : t(i.added > 1 ? "budget.addedN" : "budget.added1", { n: i.added })}
              </span>
            </span>
            <button className={ask === i.id ? "pill-red" : "pill-ghost"} onClick={() => (ask === i.id ? undo.mutate(i.id) : setAsk(i.id))} onBlur={() => setAsk(null)} disabled={undo.isPending}>
              {ask === i.id ? t("budget.undoSure", { n: i.added }) : t("budget.undo")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
