import type { BudgetSavings, BudgetSavingsAccount, BudgetSavingsKind } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { sound } from "../../lib/sound";
import { Dialog, Field, LoadError, PageHeader, SectionTitle, Skeleton, SwitchRow } from "../ui";
import { centsInput, euro, fmtDay, fmtRate, fmtSpan, linkClass, send, typedCents, useBudgetAction, useSavings } from "./data";
import { BigMoney, MoneyInput } from "./parts";
import { Bare } from "./vault/Bare";
import { Worth } from "./vault/Drawn";
import { Coin } from "./vault/pieces";
import { Cushion, Grow, Niches } from "./vault/Niches";

const KINDS: BudgetSavingsKind[] = ["livret_a", "ldds", "lep", "livret_jeune", "cel", "pel", "pea", "other"];
const typedRate = (s: string) => {
  const n = Number(s.replace(",", ".").replace("%", "").trim());
  return s.trim() && n >= 0 && n <= 20 ? n : null;
};

export function SavingsPage() {
  const t = useT();
  const q = useSavings();
  const [edit, setEdit] = useState<BudgetSavingsAccount | "new" | null>(null);
  const settle = useBudgetAction((v: { operationId: string; accountId: string | null }) => send("POST", "/savings/settle", v));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const s = q.data;
  if (!s) return <Skeleton className="h-96" />;
  const known = s.accounts.filter((a) => a.kind);
  const worth = s.accounts[0]?.history.map((h, i) => ({ month: h.month, cents: s.accounts.reduce((n, a) => n + (a.history[i]?.cents ?? 0), 0), savings: 0 })) ?? [];
  return (
    <>
      <PageHeader
        title={t("budget.savings")}
        action={
          <button className={s.accounts.length ? "pill-line" : "pill-red"} onClick={() => setEdit("new")}>
            {t("budget.newLivret")}
          </button>
        }
      />
      {!s.accounts.length ? (
        <Bare what="niches" title={t("budget.noSavings")}>
          {t("budget.noSavingsLead")}
        </Bare>
      ) : (
        <div className="space-y-16 md:space-y-20">
          <section className="grid items-end gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              <BigMoney cents={s.total} className="text-[clamp(3.6rem,10vw,7rem)] text-ivory-50" />
              {known.some((a) => a.percent) && <p className="voice mt-4 max-w-[40ch] text-[17px] text-ivory-300">{t("budget.interestLine", { earned: euro(s.earned), year: euro(s.expected) })}</p>}
            </div>
            <Cushion total={s.total} monthly={s.monthly} />
          </section>
          <section>
            <h2 className="sr-only">{t("budget.myLivrets")}</h2>
            <Niches s={s} onEdit={setEdit} />
          </section>
          {s.doubts.length > 0 && (
            <section>
              <SectionTitle>{t("budget.doubts")}</SectionTitle>
              <p className="-mt-1 mb-4 max-w-[58ch] text-sm leading-relaxed text-ivory-400">{t("budget.doubtsLead")}</p>
              <ul className="grid gap-4 md:grid-cols-2">
                {s.doubts.slice(0, 6).map((d) => (
                  <li key={d.id} className="panel flex flex-col gap-4 px-5 py-4">
                    <span className="flex items-start gap-4">
                      <Coin size={38} face={d.cents < 0 ? "+" : "−"} className="shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] leading-snug text-ivory-100">{t(d.cents < 0 ? "budget.moveIn" : "budget.moveOut", { amount: euro(Math.abs(d.cents)) })}</span>
                        <span className="block truncate text-[13px] text-ivory-500">
                          {fmtDay(d.date)}, {d.raw}
                        </span>
                      </span>
                    </span>
                    <span className="mt-auto flex flex-wrap gap-1.5">
                      {d.accounts.slice(0, 4).map((a) => (
                        <button key={a} className="pill-line" disabled={settle.isPending} onClick={() => (sound.play("drop"), settle.mutate({ operationId: d.id, accountId: a }))}>
                          {s.accounts.find((x) => x.accountId === a)?.name}
                        </button>
                      ))}
                      <button className="pill-ghost" disabled={settle.isPending} onClick={() => settle.mutate({ operationId: d.id, accountId: null })}>
                        {t("budget.none2")}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {worth.filter((w) => w.cents).length > 1 && (
            <section>
              <SectionTitle>{t("budget.savingsCurve")}</SectionTitle>
              <Worth points={worth.map((w) => ({ ...w, savings: 0 }))} name={t("budget.savings")} />
            </section>
          )}
          <Grow s={s} />
        </div>
      )}
      <div className="mt-16 space-y-16 md:mt-20 md:space-y-20">
        <Compare s={s} />
        <Rates s={s} />
      </div>
      {edit && <LivretDialog a={edit === "new" ? null : edit} s={s} onClose={() => setEdit(null)} />}
    </>
  );
}

function LivretDialog({ a, s, onClose }: { a: BudgetSavingsAccount | null; s: BudgetSavings; onClose: () => void }) {
  const t = useT();
  const [kind, setKind] = useState<BudgetSavingsKind>(a?.kind ?? KINDS.find((k) => !s.accounts.some((x) => x.kind === k)) ?? "livret_a");
  const [name, setName] = useState(a?.name ?? "");
  const [balance, setBalance] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [opened, setOpened] = useState(a?.openedOn ?? "");
  const [rate, setRate] = useState(a?.ownPercent && a.percent !== null ? String(a.percent).replace(".", ",") : "");
  const [follow, setFollow] = useState(a?.kind ? a.follow : true);
  const [match, setMatch] = useState(a?.match ?? "");
  const cents = typedCents(balance);
  const percent = typedRate(rate);
  const official = s.products.find((p) => p.kind === kind)?.percent ?? null;
  const ok = (a || cents !== null) && (!rate.trim() || percent !== null) && (kind !== "other" || !!percent || !rate.trim());
  const save = useBudgetAction(() => {
    const common = { name: name.trim() || t(`budget.product.${kind}`), kind, openedOn: opened || null, percent: rate.trim() ? percent : null, follow, match };
    return a ? send("PUT", `/savings/${a.accountId}`, common) : send("POST", "/savings", { ...common, cents, date });
  }, () => (toast(t(a ? "budget.saved" : "budget.livretAdded")), onClose()));
  return (
    <Dialog
      title={a?.name ?? t("budget.newLivret")}
      onClose={onClose}
      footer={
        <button className="pill-red" form="livret" disabled={!ok || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="livret" className="space-y-5" onSubmit={(e) => (e.preventDefault(), ok && save.mutate(undefined))}>
        <Field label={t("budget.kind")}>
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value as BudgetSavingsKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`budget.product.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        {a ? (
          <p className="text-[13px] leading-relaxed text-ivory-400">
            {t("budget.balanceElse", { amount: euro(a.balance) })}{" "}
            <Link href="/budget/accounts" className="link">
              {t("budget.reconcile")}
            </Link>
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("budget.balance")}>
              <MoneyInput autoFocus value={balance} onChange={setBalance} required />
            </Field>
            <Field label={t("budget.seenOn")}>
              <input type="date" className="field num" value={date} max={todayLocal()} onChange={(e) => setDate(e.target.value)} required />
            </Field>
          </div>
        )}
        <Field label={t("budget.name")} hint={t("common.optional")}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t(`budget.product.${kind}`)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("budget.ownRate")} hint={official === null ? undefined : t("budget.officialRate", { rate: fmtRate(official) })}>
            <input className="field num" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder={official === null ? "0" : String(official).replace(".", ",")} aria-invalid={(rate.trim() !== "" && percent === null) || undefined} />
          </Field>
          <Field label={t("budget.openedOn")} hint={t("common.optional")}>
            <input type="date" className="field num" value={opened} max={todayLocal()} onChange={(e) => setOpened(e.target.value)} />
          </Field>
        </div>
        {a?.source !== "bank" && (
          <>
            <SwitchRow label={t("budget.follow")} hint={t("budget.followHint")} checked={follow} onChange={setFollow} />
            {follow && (
              <Field label={t("budget.matchWords")} hint={t("common.optional")}>
                <input className="field" value={match} onChange={(e) => setMatch(e.target.value)} maxLength={60} placeholder={t("budget.matchExample")} />
              </Field>
            )}
          </>
        )}
      </form>
    </Dialog>
  );
}

/** The same sum everywhere for a year: facts, no advice. */
function Compare({ s }: { s: BudgetSavings }) {
  const t = useT();
  const [typed, setTyped] = useState("1000");
  const cents = Math.max(0, typedCents(typed) ?? 0);
  const rows = s.products
    .filter((p) => p.kind !== "other" && p.percent !== null)
    .map((p) => {
      const net = p.percent! * (1 - p.tax / 100);
      const inside = p.ceiling === null ? cents : Math.min(cents, p.ceiling);
      return { ...p, net, inside, gain: Math.round((inside * net) / 100), mine: s.accounts.find((a) => a.kind === p.kind) };
    })
    .sort((a, b) => b.net - a.net || (a.ceiling ?? 0) - (b.ceiling ?? 0));
  const best = Math.max(1, ...rows.map((r) => r.gain));
  return (
    <section>
      <SectionTitle>{t("budget.where")}</SectionTitle>
      <div className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-ivory-300">
        <span>{t("budget.whereFor")}</span>
        <span className="w-32">
          <MoneyInput value={typed} onChange={setTyped} aria-label={t("budget.amount")} />
        </span>
        <span>{t("budget.whereYear")}</span>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.kind} className="row grid gap-x-8 gap-y-2 py-4 md:grid-cols-[minmax(0,1fr)_19rem]">
            <div className="min-w-0">
              <p className="flex flex-wrap items-baseline gap-x-3 text-[17px] text-ivory-100">
                {t(`budget.product.${r.kind}`)}
                <span className="num text-[13px] text-ivory-400">
                  {fmtRate(r.percent!)}
                  {r.tax > 0 && ` ${t("budget.netRate", { rate: fmtRate(Math.round(r.net * 100) / 100) })}`}
                </span>
                {r.mine && <span className="text-[13px] text-sage-400">{t("budget.youHave")}</span>}
              </p>
              <p className="mt-1 max-w-[62ch] text-[13px] leading-relaxed text-ivory-400">
                {t(`budget.about.${r.kind}`)} {r.ceiling !== null && t("budget.upToCeiling", { amount: euro(r.ceiling, { round: true }) })}{" "}
                <a className="link" href={r.source} target="_blank" rel="noreferrer noopener">
                  service-public.gouv.fr
                </a>
              </p>
            </div>
            <div>
              <p className="figure text-[1.7rem] text-ivory-50">{euro(r.gain, { sign: true })}</p>
              <span className="relative mt-2 block h-4" aria-hidden="true">
                <span className="v-ingot-bar" style={{ width: `max(8px, ${(r.gain / best) * 100}%)` }} />
              </span>
              {r.inside < cents && <p className="mt-1.5 text-[13px] text-ivory-500">{t("budget.onlyOn", { amount: euro(r.inside, { round: true }) })}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 max-w-[62ch] text-[13px] leading-relaxed text-ivory-500">{t("budget.whereNote")}</p>
    </section>
  );
}

/** The table of rates, dated. The user can write the next one before Nocturne knows it. */
function Rates({ s }: { s: BudgetSavings }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<BudgetSavingsKind>("livret_a");
  const [from, setFrom] = useState(todayLocal());
  const [rate, setRate] = useState("");
  const save = useBudgetAction((v: { kind: BudgetSavingsKind; from: string; percent: number | null }) => send("PUT", "/savings/rates", v), () => setRate(""));
  const late = todayLocal() > s.ratesUntil;
  const mine = s.rates.filter((r) => r.kind === kind).reverse();
  return (
    <section>
      <SectionTitle>{t("budget.rates")}</SectionTitle>
      <p className={`max-w-[62ch] text-sm leading-relaxed ${late ? "text-ember-400" : "text-ivory-400"}`}>{t(late ? "budget.ratesOld" : "budget.ratesLead", { until: fmtSpan(s.ratesUntil), checked: fmtSpan(s.ratesChecked) })}</p>
      <button type="button" className={`${linkClass} mt-4`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {t(open ? "budget.less" : "budget.ratesOpen")}
      </button>
      {open && (
        <div className="mt-5 grid max-w-3xl gap-x-12 gap-y-8 md:grid-cols-2">
          <div>
            <Field label={t("budget.kind")}>
              <select className="field" value={kind} onChange={(e) => setKind(e.target.value as BudgetSavingsKind)}>
                {KINDS.filter((k) => k !== "pea" && k !== "other").map((k) => (
                  <option key={k} value={k}>
                    {t(`budget.product.${k}`)}
                  </option>
                ))}
              </select>
            </Field>
            <ul className="mt-3">
              {mine.map((r) => (
                <li key={r.from} className="row flex min-h-10 items-center justify-between gap-4 text-[15px]">
                  <span className="text-ivory-400">{t("budget.since", { date: fmtSpan(r.from) })}</span>
                  <span className="flex items-center gap-3">
                    {r.own && (
                      <button className={linkClass} onClick={() => save.mutate({ kind, from: r.from, percent: null })}>
                        {t("budget.removeRate")}
                      </button>
                    )}
                    <span className="num text-ivory-50">{fmtRate(r.percent)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const percent = typedRate(rate);
              if (percent !== null) save.mutate({ kind, from, percent });
            }}
          >
            <Field label={t("budget.newRate", { name: t(`budget.product.${kind}`) })}>
              <input className="field num" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="1,7" />
            </Field>
            <Field label={t("budget.rateFrom")}>
              <input type="date" className="field num" value={from} onChange={(e) => setFrom(e.target.value)} required />
            </Field>
            <button className="pill-line" disabled={typedRate(rate) === null || save.isPending}>
              {t("common.save")}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
