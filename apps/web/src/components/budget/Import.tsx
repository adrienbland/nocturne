import type { BudgetAccount, BudgetAccountKind, BudgetImportResult, BudgetMapping, BudgetPreview } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Dialog, Empty, Field, Segmented, Skeleton } from "../ui";
import { errorText, euro, fmtDay, fmtDayShort, fmtSpan, send, typedCents, useAccounts, useBudgetAction } from "./data";
import { OperationDialog } from "./OperationForm";
import { Amount, MoneyInput, useCategoryName } from "./parts";

const ACCEPT = ".csv,.txt,.tsv,.ofx,.qfx,.qif";
const MAX = 9_000_000;

/** The place to drop a statement, or to choose one. */
export function DropZone({ onFile, children, className = "" }: { onFile: (f: File) => void; children: ReactNode; className?: string }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX) return void toast(t("budget.fileTooBig"), { tone: "err" });
    onFile(f);
  };
  return (
    <div
      onDragOver={(e: DragEvent) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => (e.preventDefault(), setOver(false), take(e.dataTransfer.files[0]))}
      className={`rounded-xl transition-shadow ${over ? "shadow-[inset_0_0_0_2px_#D7263D]" : ""} ${className}`}
    >
      {children}
      <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ""))} />
      <button type="button" className="pill-red" onClick={() => input.current?.click()}>
        {t("budget.chooseFile")}
      </button>
    </div>
  );
}

/** Nothing yet: name the account, drop the statement. Everything else follows from it. */
export function FirstImport() {
  const t = useT();
  const accounts = useAccounts().data ?? [];
  const known = accounts.find((a) => !a.archived);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<BudgetAccountKind>("current");
  const [job, setJob] = useState<{ file: File; account: string } | null>(null);
  const [typing, setTyping] = useState(false);
  const create = useBudgetAction((v: { file: File | null }) => send<BudgetAccount>("POST", "/accounts", { name: name.trim() || t("budget.kind.current"), kind }).then((a) => ({ a, file: v.file })), ({ a, file }) => {
    if (file) setJob({ file, account: a.id });
    else setTyping(true);
  });
  const start = (file: File) => (known ? setJob({ file, account: known.id }) : create.mutate({ file }));
  return (
    <>
      <Empty title={t("budget.firstTitle")}>{t("budget.firstLead")}</Empty>
      <div className="mx-auto max-w-md space-y-6">
        {!known && (
          <>
            <Field label={t("budget.accountName")}>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t("budget.kind.current")} />
            </Field>
            <KindPicker value={kind} onChange={setKind} />
          </>
        )}
        <DropZone onFile={start} className="panel-quiet px-6 py-8 text-center">
          <p className="mb-5 text-sm leading-relaxed text-ivory-300">{t("budget.dropHere")}</p>
        </DropZone>
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("budget.whereFile")}</p>
        <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => (known ? setTyping(true) : create.mutate({ file: null }))} disabled={create.isPending}>
          {t(known ? "budget.addOperation" : "budget.noFile")}
        </button>
      </div>
      {typing && <OperationDialog onClose={() => setTyping(false)} />}
      {job && <ImportDialog file={job.file} account={job.account} onClose={() => setJob(null)} />}
    </>
  );
}
export function KindPicker({ value, onChange }: { value: BudgetAccountKind; onChange: (k: BudgetAccountKind) => void }) {
  const t = useT();
  return (
    <Segmented
      label={t("budget.kind")}
      value={value}
      options={(["current", "savings", "cash", "credit"] as const).map((k) => [k, t(`budget.kindShort.${k}`)] as const)}
      onChange={onChange}
      className="flex w-full"
    />
  );
}

async function base64(f: File): Promise<string> {
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(f);
  });
  return url.slice(url.indexOf(",") + 1);
}

/** What the file holds, before anything is added. */
export function ImportDialog({ file, account: initial, onClose }: { file: File; account?: string; onClose: () => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const [chosen, setAccount] = useState(initial ?? "");
  const account = chosen || accounts[0]?.id || "";
  const [mapping, setMapping] = useState<BudgetMapping | undefined>();
  const [statement, setStatement] = useState(0);
  const [columns, setColumns] = useState(false);
  const [balance, setBalance] = useState<string | null>(null);
  const body = (content: string) => ({ accountId: account, filename: file.name, content, statement, ...(mapping ? { mapping } : {}) });
  const content = useQuery({ queryKey: ["budget-file", file.name, file.size, file.lastModified], queryFn: () => base64(file), staleTime: Infinity, gcTime: 0 });
  const preview = useQuery({
    queryKey: ["budget-preview", file.name, file.size, file.lastModified, account, mapping, statement],
    queryFn: () => send<BudgetPreview>("POST", "/import/preview", body(content.data!)),
    enabled: !!content.data && !!account,
    placeholderData: (p) => p,
    retry: false,
    gcTime: 0,
  });
  const p = preview.data;
  const typed = balance === null ? (p?.balance?.cents ?? null) : typedCents(balance);
  const run = useBudgetAction(
    () =>
      send<BudgetImportResult>("POST", "/import", {
        ...body(content.data!),
        ...(p?.mapping ? { mapping: p.mapping } : {}),
        balance: p?.first && typed !== null ? { cents: typed, date: balance === null && p.balance ? p.balance.date : todayLocal() } : null,
      }),
    (r) => {
      toast(r.import.added ? t(r.import.added > 1 ? "budget.importedN" : "budget.imported1", { n: r.import.added }) : t("budget.importedNone"));
      onClose();
    },
  );
  const set = (patch: Partial<BudgetMapping>) => p?.mapping && setMapping({ ...p.mapping, ...patch });
  const fresh = p ? p.counts.new + p.counts.manual : 0;
  const error = content.error ?? preview.error;

  return (
    <Dialog
      title={t("budget.importTitle")}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="pill-ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button className="pill-red" disabled={!fresh || preview.isPlaceholderData || run.isPending || (balance !== null && balance.trim() !== "" && typed === null)} onClick={() => run.mutate(undefined)}>
            {fresh ? t(fresh > 1 ? "budget.importN" : "budget.import1", { n: fresh }) : t("budget.importNothing")}
          </button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("budget.account")}>
          <select className="field" value={account} onChange={(e) => (setAccount(e.target.value), setMapping(undefined))}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        {p && p.statements.length > 1 && (
          <Field label={t("budget.statement")}>
            <select className="field" value={statement} onChange={(e) => setStatement(Number(e.target.value))}>
              {p.statements.map((s, i) => (
                <option key={i} value={i}>
                  {s || i + 1}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-6 text-sm text-crimson-300">
          {errorText(error)}
        </p>
      ) : !p ? (
        <Skeleton className="mt-6 h-64" />
      ) : (
        <div className={`mt-6 space-y-6 ${preview.isPlaceholderData ? "opacity-60" : ""}`}>
          <p className="voice text-[17px] text-ivory-200" aria-live="polite">
            {p.rows.length ? t("budget.previewLine", { n: p.counts.new + p.counts.known + p.counts.manual, from: p.from!.slice(0, 4) === p.to!.slice(0, 4) ? fmtDay(p.from!) : fmtSpan(p.from!), to: fmtSpan(p.to!) }) : t("budget.previewNone")}{" "}
            {p.counts.known > 0 && t(p.counts.known > 1 ? "budget.previewKnownN" : "budget.previewKnown1", { n: p.counts.known })} {p.counts.manual > 0 && t(p.counts.manual > 1 ? "budget.previewManualN" : "budget.previewManual1", { n: p.counts.manual })}
          </p>

          {p.first && p.rows.length > 0 && (
            <div className="panel-quiet p-4">
              <Field label={p.balance && balance === null ? t("budget.balanceOn", { date: fmtDay(p.balance.date) }) : t("budget.balanceNow")}>
                <MoneyInput value={balance ?? (p.balance ? euro(p.balance.cents).replace(/[€\s\u202f\u00a0]/g, "") : "")} onChange={setBalance} />
              </Field>
              <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{t("budget.balanceWhy")}</p>
            </div>
          )}

          {p.mapping && (
            <div>
              <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" aria-expanded={columns || !p.rows.length} onClick={() => setColumns(!columns)}>
                {t("budget.columns")}
              </button>
              {(columns || !p.rows.length) && <Mapping p={p} set={set} />}
            </div>
          )}

          {p.rows.length > 0 && (
            <ul className="scrollbar-thin max-h-[22rem] overflow-y-auto pr-2" tabIndex={0} aria-label={t("budget.previewList")}>
              {p.rows.map((r, i) => (
                <li key={i} className={`row grid grid-cols-[3.8rem_minmax(0,1fr)_auto] items-baseline gap-3 py-2 text-sm ${r.state === "new" ? "" : "opacity-50"}`}>
                  <span className="num text-[13px] text-ivory-500">{fmtDayShort(r.date)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-ivory-100" title={r.rawLabel}>
                      {r.label}
                    </span>
                    <span className="block truncate text-[13px] text-ivory-500">{r.state === "known" ? t("budget.alreadyThere") : r.state === "manual" ? t("budget.typedByHand") : r.categoryId ? name(r.categoryId) : r.rawLabel}</span>
                  </span>
                  <Amount cents={r.cents} />
                </li>
              ))}
            </ul>
          )}
          {p.skipped.length > 0 && (
            <details className="text-[13px] text-ivory-400">
              <summary className="cursor-pointer py-1">{t(p.skipped.length > 1 ? "budget.skippedN" : "budget.skipped1", { n: p.skipped.length })}</summary>
              <ul className="mt-2 space-y-1">
                {p.skipped.map((s, i) => (
                  <li key={i} className="truncate">
                    <span className="num text-ivory-500">{t("budget.line", { n: s.line })}</span> {s.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </Dialog>
  );
}

function Mapping({ p, set }: { p: BudgetPreview; set: (m: Partial<BudgetMapping>) => void }) {
  const t = useT();
  const m = p.mapping!;
  const two = m.amount === null;
  const pick = (label: string, value: number | null, onChange: (c: number) => void) => (
    <Field label={label}>
      <select className="field" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))}>
        {value === null && <option value="">–</option>}
        {p.columns.map((c, i) => (
          <option key={i} value={i}>
            {c}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="panel-quiet mt-3 space-y-4 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {pick(t("budget.date"), m.date, (date) => set({ date }))}
        {pick(t("budget.label"), m.labels[0] ?? null, (c) => set({ labels: [c, ...m.labels.slice(1).filter((x) => x !== c)] }))}
        <Field label={t("budget.labelMore")} hint={t("common.optional")}>
          <select className="field" value={m.labels[1] ?? ""} onChange={(e) => set({ labels: [...m.labels.slice(0, 1), ...(e.target.value ? [Number(e.target.value)] : [])] })}>
            <option value="">–</option>
            {p.columns.map((c, i) => (i === m.labels[0] ? null : <option key={i} value={i}>{c}</option>))}
          </select>
        </Field>
        <Field label={t("budget.headerLine")} hint={t("budget.headerHint")}>
          <input type="number" className="field num" min={0} max={100} value={m.headerRow + 1} onChange={(e) => set({ headerRow: Math.max(-1, Number(e.target.value) - 1) })} />
        </Field>
      </div>
      <Segmented
        label={t("budget.amount")}
        value={two ? "two" : "one"}
        options={[
          ["one", t("budget.oneColumn")],
          ["two", t("budget.twoColumns")],
        ]}
        onChange={(v) => set(v === "two" ? { amount: null, debit: m.amount ?? 0, credit: Math.min(p.columns.length - 1, (m.amount ?? 0) + 1) } : { amount: m.debit ?? 0, debit: null, credit: null })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {two ? (
          <>
            {pick(t("budget.debit"), m.debit, (debit) => set({ debit }))}
            {pick(t("budget.credit"), m.credit, (credit) => set({ credit }))}
          </>
        ) : (
          pick(t("budget.amount"), m.amount, (amount) => set({ amount }))
        )}
      </div>
      {p.sample.length > 0 && (
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full text-left text-[13px] text-ivory-400">
            <thead>
              <tr>
                {p.columns.map((c, i) => (
                  <th key={i} className="whitespace-nowrap pb-1.5 pr-4 font-medium text-ivory-200">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {p.sample.map((r, i) => (
                <tr key={i}>
                  {p.columns.map((_, k) => (
                    <td key={k} className="max-w-[14rem] truncate py-1 pr-4">
                      {r[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
