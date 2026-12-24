import type { BudgetOperation, BudgetPerson, BudgetShared } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { todayLocal } from "../../lib/date";
import { copyText, toast } from "../../lib/menu";
import { sound } from "../../lib/sound";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { Dialog, Field, LoadError, PageHeader, SectionTitle, Segmented, Skeleton } from "../ui";
import { centsInput, euro, fmtDay, fmtDayFull, linkClass, locale, send, typedCents, useBudgetAction, useShared } from "./data";
import { BigMoney, MoneyInput } from "./parts";
import { Bare } from "./vault/Bare";
import { fly } from "./vault/carry";
import { seatOf, Seats } from "./vault/Seats";

type Open = { kind: "expense" } | { kind: "loan" } | { kind: "settle"; person: BudgetPerson } | null;

export function Shared() {
  const t = useT();
  const q = useShared();
  const [open, setOpen] = useState<Open>(null);
  const [who, setWho] = useState<string | null>(null);
  const [rename, setRename] = useState<BudgetPerson | null>(null);
  const [old, setOld] = useState(false);
  const [limit, setLimit] = useState(20);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const d = q.data;
  const people = d?.people.filter((p) => !p.archived || p.balance) ?? [];
  const gone = d?.people.filter((p) => p.archived && !p.balance) ?? [];
  const entries = (d?.entries ?? []).filter((e) => !who || e.payer === who || e.parts.some((p) => p.person === who));
  const net = d ? d.owedToMe - d.owedByMe : 0;
  return (
    <>
      <PageHeader
        title={t("budget.sharing")}
        action={
          <>
            <button className="pill-line" onClick={() => setOpen({ kind: "loan" })}>
              {t("budget.addLoan")}
            </button>
            <button className="pill-red" onClick={() => setOpen({ kind: "expense" })}>
              {t("budget.addShared")}
            </button>
          </>
        }
      />
      {!d ? (
        <Skeleton className="h-80" />
      ) : !d.people.length ? (
        <Bare what="friends" title={t("budget.noShared")}>
          {t("budget.noSharedLead")}
        </Bare>
      ) : (
        <div className="space-y-16">
          <section>
            <BigMoney cents={Math.abs(net)} className="text-[clamp(3.6rem,9vw,6.5rem)] text-ivory-50" />
            <p className="voice mb-6 mt-4 max-w-[44ch] text-[17px] text-ivory-300">
              {d.owedToMe && d.owedByMe ? t(net >= 0 ? "budget.sharedNetIn" : "budget.sharedNetOut", { a: euro(d.owedToMe), b: euro(d.owedByMe) }) : net > 0 ? t("budget.sharedIn") : net < 0 ? t("budget.sharedOut") : t("budget.sharedEven")}
            </p>
            <Seats people={people} who={who} onPick={(id) => setWho(who === id ? null : id)} />
            {who && people.some((p) => p.id === who) && <Person key={who} p={people.find((p) => p.id === who)!} entries={entries} onSettle={() => setOpen({ kind: "settle", person: people.find((p) => p.id === who)! })} onRename={() => setRename(people.find((p) => p.id === who)!)} />}
            {!who && people.length > 0 && <p className="mt-5 text-center text-[13px] text-ivory-500">{t("vault.seatHint")}</p>}
            {gone.length > 0 && (
              <button className={`${linkClass} mt-4`} aria-expanded={old} onClick={() => setOld(!old)}>
                {t(gone.length > 1 ? "budget.archivedPeopleN" : "budget.archivedPeople1", { n: gone.length })}
              </button>
            )}
            {old && (
              <div className="mt-2 opacity-80">
                {gone.map((p) => (
                  <Person key={p.id} p={p} entries={[]} onPick={() => setWho(who === p.id ? null : p.id)} onSettle={() => undefined} onRename={() => setRename(p)} />
                ))}
              </div>
            )}
          </section>
          <section>
            <SectionTitle
              action={
                who && (
                  <button className={linkClass} onClick={() => setWho(null)}>
                    {t("budget.everyone")}
                  </button>
                )
              }
            >
              {who ? t("budget.sharedWith", { name: d.people.find((p) => p.id === who)?.name ?? "" }) : t("budget.sharedHistory")}
            </SectionTitle>
            {!entries.length && <p className="text-sm text-ivory-400">{t("budget.sharedNone")}</p>}
            {entries.length > 0 && (
              <ul className="paper -mx-2 px-3 py-4 sm:mx-0 sm:px-7">
                {entries.slice(0, limit).map((e) => (
                  <Entry key={e.id} e={e} people={d.people} />
                ))}
              </ul>
            )}
            {entries.length > limit && (
              <button className={`${linkClass} mt-4`} onClick={() => setLimit(limit + 50)}>
                {t("budget.moreN", { n: entries.length - limit })}
              </button>
            )}
          </section>
        </div>
      )}
      {open?.kind === "expense" && <ExpenseDialog onClose={() => setOpen(null)} />}
      {open?.kind === "loan" && <LoanDialog onClose={() => setOpen(null)} />}
      {open?.kind === "settle" && <SettleDialog person={open.person} onClose={() => setOpen(null)} />}
      {rename && <RenameDialog p={rename} onClose={() => setRename(null)} />}
    </>
  );
}

/** Who one has turned to: settle, ask kindly, rename, put away. */
function Person({ p, entries, onPick, onSettle, onRename }: { p: BudgetPerson; entries: BudgetShared[]; onPick?: () => void; onSettle: () => void; onRename: () => void }) {
  const t = useT();
  const archive = useBudgetAction(() => send("PATCH", `/shared/people/${p.id}`, { archived: !p.archived }));
  const del = useBudgetAction(() => send("DELETE", `/shared/people/${p.id}`));
  const menu = () => [
    { label: t("budget.rename"), icon: "note" as const, run: onRename },
    p.entries ? { label: t(p.archived ? "budget.unarchivePerson" : "budget.archive"), icon: "box" as const, run: () => archive.mutate(undefined) } : { label: t("common.delete"), icon: "trash" as const, danger: true, run: () => del.mutate(undefined) },
  ];
  // What the message is about: the last things paid for them, never more than three.
  const about = [...new Set(entries.filter((e) => e.kind !== "settlement" && e.payer === "me").map((e) => e.label))].slice(0, 3);
  const ask = () => void copyText(t(about.length ? "vault.askText" : "vault.askTextBare", { name: p.name, amount: euro(p.balance), what: new Intl.ListFormat(locale(), { type: "conjunction" }).format(about) }), t("vault.asked"));
  return (
    <div className="panel mx-auto mt-5 flex w-full max-w-2xl animate-sheet-in flex-wrap items-center gap-x-3 gap-y-3 px-5 py-4">
      <button className="min-w-0 flex-1 basis-40 text-left" onClick={onPick} disabled={!onPick}>
        <span className="title block truncate text-[18px] text-ivory-50">{p.name}</span>
        <span className="block text-[14px] text-ivory-300">
          {p.balance > 0 ? t("budget.owesMe") : p.balance < 0 ? t("budget.iOwe") : t("budget.even")}
          {p.balance !== 0 && <span className="num ml-1.5 font-semibold text-ivory-50">{euro(Math.abs(p.balance))}</span>}
        </span>
      </button>
      {p.balance > 0 && (
        <button className="pill-line" onClick={ask}>
          {t("vault.ask")}
        </button>
      )}
      {p.balance !== 0 && (
        <button className="pill-red" onClick={onSettle} aria-label={t("budget.settleNamed", { name: p.name })}>
          {t("budget.settle")}
        </button>
      )}
      <MenuButton build={menu} label={t("menu.more")} />
    </div>
  );
}

function Entry({ e, people }: { e: BudgetShared; people: BudgetPerson[] }) {
  const t = useT();
  const [ask, setAsk] = useState(false);
  const del = useBudgetAction(() => send("DELETE", `/shared/${e.id}`), () => toast(t("budget.sharedRemoved")));
  const name = (id: string) => (id === "me" ? t("budget.meIn") : (people.find((p) => p.id === id)?.name ?? "…"));
  const list = new Intl.ListFormat(locale(), { type: "conjunction" });
  const mine = e.parts.find((p) => p.person === "me")?.cents ?? 0;
  const other = e.parts[0]!.person;
  const detail =
    e.kind === "expense"
      ? `${e.payer === "me" ? t("budget.iPaid") : t("budget.theyPaid", { name: name(e.payer) })}, ${t("budget.sharedBetween", { names: list.format(e.parts.map((p) => name(p.person))) })}`
      : t(e.kind === "loan" ? (e.payer === "me" ? "budget.iLent" : "budget.theyLent") : e.payer === "me" ? "budget.iRepaid" : "budget.theyRepaid", { name: name(e.payer === "me" ? other : e.payer) });
    const late = e.kind === "loan" && e.dueDate && e.dueDate < todayLocal() && people.some((p) => (e.payer === "me" ? p.id === other && p.balance > 0 : p.id === e.payer && p.balance < 0));
  return (
    <li className="row flex items-center gap-x-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] text-ivory-100">{e.label}</p>
        <p className="text-[13px] leading-relaxed text-ivory-500">
          <span className="inline-block first-letter:uppercase">{fmtDay(e.date)}</span>. {detail}.{e.operationId && ` ${t("budget.sharedTied")}`} {e.dueDate && <span className={late ? "text-ember-400" : ""}>{t("budget.dueOn", { date: fmtDay(e.dueDate, { day: "numeric", month: "long", year: "numeric" }) })}</span>}
        </p>
      </div>
      <span className="num text-right text-[15px] text-ivory-50">
        {euro(e.total)}
        {e.kind === "expense" && <span className="block text-[13px] text-ivory-500">{e.payer === "me" ? t("budget.sharedBack", { amount: euro(e.total - mine) }) : t("budget.sharedMine", { amount: euro(mine) })}</span>}
      </span>
      <button className={ask ? "pill-red" : "pill-ghost size-10 px-0 text-ivory-500"} onClick={() => (ask ? del.mutate(undefined) : setAsk(true))} onBlur={() => setAsk(false)} aria-label={ask ? undefined : t("budget.removeShared", { name: e.label })}>
        {ask ? t("budget.removeSure") : <Icon name="trash" className="size-4" />}
      </button>
    </li>
  );
}

/** The people to share with: tap to add or remove, type to add someone new. */
function PeoplePicker({ picked, onChange, single = false, withMe = false }: { picked: string[]; onChange: (ids: string[]) => void; single?: boolean; withMe?: boolean }) {
  const t = useT();
  const people = (useShared().data?.people ?? []).filter((p) => !p.archived || picked.includes(p.id));
  const [text, setText] = useState("");
  const add = useBudgetAction((name: string) => send<BudgetPerson>("POST", "/shared/people", { name }), (p) => (setText(""), onChange(single ? [p.id] : [...new Set([...picked, p.id])])));
  const toggle = (id: string) => onChange(single ? [id] : picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const submit = (e: { preventDefault: () => void }) => (e.preventDefault(), text.trim() && !add.isPending && add.mutate(text.trim()));
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[...(withMe ? [{ id: "me", name: t("budget.me") }] : []), ...people].map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={picked.includes(p.id)}
            onClick={() => toggle(p.id)}
            className={`min-h-9 rounded-key px-3.5 py-1.5 text-sm transition-colors [@media(pointer:coarse)]:min-h-11 ${picked.includes(p.id) ? "bg-ivory-100 text-ink-950" : "bg-ivory-100/[.06] text-ivory-200 hover:bg-ivory-100/[.13]"}`}
          >
            {p.name}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="field" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit(e)} maxLength={80} placeholder={t("budget.newPerson")} aria-label={t("budget.newPerson")} autoComplete="off" />
        <button type="button" className="pill-line" onClick={submit} disabled={!text.trim() || add.isPending}>
          {t("common.add")}
        </button>
      </div>
    </div>
  );
}

/** Shares an expense, equally or not. From an operation, the amount and the date are the bank's. */
export function ExpenseDialog({ op, onClose }: { op?: BudgetOperation; onClose: () => void }) {
  const t = useT();
  const people = useShared().data?.people ?? [];
  const [amount, setAmount] = useState(op ? centsInput(Math.abs(op.cents)) : "");
  const [label, setLabel] = useState(op?.label ?? "");
  const [date, setDate] = useState(op?.date ?? todayLocal());
  const [payer, setPayer] = useState("me");
  const [between, setBetween] = useState<string[]>(["me"]);
  const [equal, setEqual] = useState(true);
  const [parts, setParts] = useState<Record<string, string>>({});
  const total = Math.abs(typedCents(amount) ?? 0);
  const name = (id: string) => (id === "me" ? t("budget.me") : (people.find((p) => p.id === id)?.name ?? "…"));
  const given = between.map((person) => ({ person, cents: typedCents(parts[person] ?? "") ?? 0 }));
  const rest = total - given.reduce((n, p) => n + p.cents, 0);
  const others = between.filter((x) => x !== "me");
  const ok = total > 0 && !!label.trim() && !!date && between.some((x) => x !== payer) && (payer === "me" || between.includes("me")) && (equal || (rest === 0 && given.every((p) => p.cents >= 0)));
  const save = useBudgetAction(
    () => send("POST", "/shared", { kind: "expense", date, label: label.trim(), total, payer, ...(equal ? { between } : { parts: given.filter((p) => p.cents) }), ...(op ? { operationId: op.id } : {}) }),
    () => (toast(t("budget.sharedAdded")), onClose()),
  );
  const custom = () => {
    // Starts from equal parts, to correct only what differs.
    const base = Math.floor(total / Math.max(1, between.length));
    setParts(Object.fromEntries(between.map((id, i) => [id, centsInput(base + (i < total - base * between.length ? 1 : 0))])));
    setEqual(false);
  };
  return (
    <Dialog
      title={t(op ? "budget.shareOp" : "budget.addShared")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="shared" disabled={!ok || save.isPending}>
          {t(op ? "budget.share" : "common.add")}
        </button>
      }
    >
      <form id="shared" className="space-y-6" onSubmit={(e: FormEvent) => (e.preventDefault(), ok && save.mutate(undefined))}>
        {op ? (
          <p className="text-sm leading-relaxed text-ivory-300">
            <span className="block text-[17px] text-ivory-50">
              {op.label}, <span className="num">{euro(total)}</span>
            </span>
            {t("budget.shareOpLead")}
          </p>
        ) : (
          <>
            <MoneyInput big autoFocus value={amount} onChange={setAmount} aria-label={t("budget.amount")} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("budget.label")}>
                <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} placeholder={t("budget.sharedExample")} />
              </Field>
              <Field label={t("budget.date")}>
                <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
              </Field>
            </div>
          </>
        )}
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.sharedFor")}</p>
          <PeoplePicker picked={between} onChange={setBetween} withMe />
        </div>
        {!op && others.length > 0 && (
          <Field label={t("budget.whoPaid")}>
            <select className="field" value={between.includes(payer) || payer === "me" ? payer : "me"} onChange={(e) => setPayer(e.target.value)}>
              {["me", ...others].map((id) => (
                <option key={id} value={id}>
                  {name(id)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {others.length > 0 && total > 0 && (
          <div>
            <Segmented
              label={t("budget.parts")}
              value={equal ? "equal" : "custom"}
              options={[
                ["equal", t("budget.equalParts")],
                ["custom", t("budget.customParts")],
              ]}
              onChange={(v) => (v === "equal" ? setEqual(true) : custom())}
            />
            {equal ? (
              <p className="mt-3 text-sm text-ivory-400">{t("budget.eachPays", { amount: euro(Math.round(total / between.length)) })}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {between.map((id) => (
                  <li key={id} className="grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-3">
                    <span className="truncate text-[15px] text-ivory-200">{name(id)}</span>
                    <MoneyInput value={parts[id] ?? ""} onChange={(v) => setParts({ ...parts, [id]: v })} aria-label={t("budget.partOf", { name: name(id) })} />
                  </li>
                ))}
                <li className={`text-right text-sm ${rest ? "text-ember-400" : "text-ivory-500"}`} role="status">
                  {rest ? t("budget.partsLeft", { amount: euro(rest) }) : t("budget.partsDone")}
                </li>
              </ul>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}

function LoanDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [way, setWay] = useState<"lent" | "borrowed">("lent");
  const [who, setWho] = useState<string[]>([]);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [due, setDue] = useState("");
  const total = Math.abs(typedCents(amount) ?? 0);
  const ok = total > 0 && who.length === 1 && !!date;
  const save = useBudgetAction(
    () => send("POST", "/shared", { kind: "loan", date, label: label.trim() || t("budget.loan"), total, payer: way === "lent" ? "me" : who[0], parts: [{ person: way === "lent" ? who[0] : "me", cents: total }], dueDate: due || null }),
    () => (toast(t("budget.sharedAdded")), onClose()),
  );
  return (
    <Dialog
      title={t("budget.addLoan")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="loan" disabled={!ok || save.isPending}>
          {t("common.add")}
        </button>
      }
    >
      <form id="loan" className="space-y-6" onSubmit={(e) => (e.preventDefault(), ok && save.mutate(undefined))}>
        <Segmented
          label={t("budget.way")}
          value={way}
          options={[
            ["lent", t("budget.lent")],
            ["borrowed", t("budget.borrowed")],
          ]}
          onChange={setWay}
          className="flex w-full"
        />
        <MoneyInput big autoFocus value={amount} onChange={setAmount} aria-label={t("budget.amount")} />
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t(way === "lent" ? "budget.lentTo" : "budget.borrowedFrom")}</p>
          <PeoplePicker single picked={who} onChange={setWho} />
        </div>
        <Field label={t("budget.label")} hint={t("common.optional")}>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("budget.date")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label={t("budget.dueBy")} hint={t("common.optional")}>
            <input type="date" className="field num" value={due} min={date} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
      </form>
    </Dialog>
  );
}

/** Notes a repayment, and ties it to the bank's line when there is one of that amount. */
function SettleDialog({ person, onClose }: { person: BudgetPerson; onClose: () => void }) {
  const t = useT();
  const toMe = person.balance > 0;
  const [amount, setAmount] = useState(centsInput(Math.abs(person.balance)));
  const [date, setDate] = useState(todayLocal());
  const [op, setOp] = useState<string | null>(null);
  const total = Math.abs(typedCents(amount) ?? 0);
  const signed = toMe ? total : -total;
  const matches = useQuery({ queryKey: ["budget", "matches", signed], queryFn: () => api<BudgetOperation[]>(`/api/budget/shared/matches?cents=${signed}`), enabled: total > 0 }).data ?? [];
  const tied = matches.find((m) => m.id === op);
  const save = useBudgetAction(
    () => send("POST", "/shared", { kind: "settlement", date: tied?.date ?? date, label: t("budget.repayment"), total, payer: toMe ? person.id : "me", parts: [{ person: toMe ? "me" : person.id, cents: total }], ...(tied ? { operationId: tied.id } : {}) }),
    () => {
      toast(t(total === Math.abs(person.balance) ? "budget.nowEven" : "budget.repaymentNoted", { name: person.name }));
      onClose();
      // The coins cross the table, once the window is out of the way.
      setTimeout(() => {
        sound.play("drop");
        void (toMe ? fly(seatOf(person.id), seatOf("me")) : fly(seatOf("me"), seatOf(person.id)));
      }, 260);
    },
  );
  return (
    <Dialog
      title={t("budget.settleNamed", { name: person.name })}
      onClose={onClose}
      footer={
        <button className="pill-red" form="settle" disabled={!total || !date || save.isPending}>
          {t("budget.settleDone")}
        </button>
      }
    >
      <form id="settle" className="space-y-6" onSubmit={(e) => (e.preventDefault(), total && save.mutate(undefined))}>
        <p className="text-sm leading-relaxed text-ivory-300">{t(toMe ? "budget.settleToMe" : "budget.settleFromMe", { name: person.name, amount: euro(Math.abs(person.balance)) })}</p>
        <MoneyInput big value={amount} onChange={(v) => (setAmount(v), setOp(null))} aria-label={t("budget.amount")} />
        {matches.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-ivory-200">{t("budget.settleMatch")}</legend>
            {[{ id: null, label: t("budget.settleNoMatch"), date: "" }, ...matches.slice(0, 5)].map((m) => (
              <label key={m.id ?? "none"} className="row flex min-h-11 cursor-pointer items-center gap-3 py-1.5 text-[15px]">
                <input type="radio" name="match" className="size-4 accent-crimson-500" checked={op === m.id} onChange={() => setOp(m.id)} />
                <span className="min-w-0 flex-1 truncate text-ivory-200">{m.label}</span>
                {m.date && <span className="text-[13px] text-ivory-500">{fmtDayFull(m.date)}</span>}
              </label>
            ))}
          </fieldset>
        )}
        {!tied && (
          <Field label={t("budget.date")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        )}
      </form>
    </Dialog>
  );
}

function RenameDialog({ p, onClose }: { p: BudgetPerson; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(p.name);
  const save = useBudgetAction(() => send("PATCH", `/shared/people/${p.id}`, { name: name.trim() }), onClose);
  return (
    <Dialog
      title={t("budget.rename")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="person" disabled={!name.trim() || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="person" onSubmit={(e) => (e.preventDefault(), name.trim() && save.mutate(undefined))}>
        <Field label={t("budget.name")}>
          <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </Field>
      </form>
    </Dialog>
  );
}
