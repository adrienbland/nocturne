import type { BudgetAccount, BudgetBankSession, BudgetBankState, BudgetInstitution } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { copyText, toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { AdminBar, useAdmin } from "../server/admin";
import { Dialog, Field, SectionTitle, Skeleton } from "../ui";
import { errorText, send, useBank, useBudgetAction } from "./data";

const redirectUrl = () => `${location.origin}/budget/callback`;

/** Automatic sync: optional, folded into three steps until it is set up. */
export function Bank({ accounts }: { accounts: BudgetAccount[] }) {
  const t = useT();
  const bank = useBank();
  const [setup, setSetup] = useState(false);
  const [choose, setChoose] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash === "#bank" && bank.data) box.current?.scrollIntoView({ block: "start" });
  }, [bank.data === undefined]);
  const sync = useBudgetAction(
    () => send<{ added: number; errors: string[] }>("POST", "/bank/sync"),
    (r) => (r.errors.length ? toast(r.errors[0]!, { tone: "err" }) : toast(r.added ? t(r.added > 1 ? "budget.importedN" : "budget.imported1", { n: r.added }) : t("budget.importedNone"))),
  );
  const b = bank.data;
  if (!b) return null;
  const linked = b.sessions.some((s) => s.accounts.some((a) => a.accountId));
  return (
    <section ref={box} id="bank" className="scroll-mt-24">
      <SectionTitle>{t("budget.bankTitle")}</SectionTitle>
      <p className="max-w-[60ch] text-sm leading-relaxed text-ivory-400">{t(b.configured ? "budget.bankOn" : "budget.bankLead")}</p>
      {b.configured && (
        <div className="mt-4 flex flex-wrap gap-2">
          {linked && (
            <button className="pill-line" onClick={() => sync.mutate(undefined)} disabled={sync.isPending}>
              <Icon name="refresh" className={`size-4 ${sync.isPending ? "animate-spin" : ""}`} />
              {t("budget.syncNow")}
            </button>
          )}
          <button className={b.sessions.length ? "pill-ghost" : "pill-ivory"} onClick={() => setChoose(true)}>
            {t("budget.connectBank")}
          </button>
        </div>
      )}
      {!b.configured && (
        <dl className="mt-5 grid max-w-3xl gap-x-12 gap-y-4 text-sm leading-relaxed text-ivory-400 sm:grid-cols-2">
          <div>
            <dt className="mb-1 text-ivory-200">{t("budget.bankFile")}</dt>
            <dd>{t("budget.bankFileLead")}</dd>
          </div>
          <div>
            <dt className="mb-1 text-ivory-200">{t("budget.bankAuto")}</dt>
            <dd>{t("budget.bankAutoLead")}</dd>
          </div>
        </dl>
      )}
      {!b.configured && (
        <button className="pill-line mt-4" onClick={() => setSetup(true)}>
          {t("budget.bankSetup")}
        </button>
      )}
      {b.sessions.map((s) => (
        <Session key={s.id} s={s} accounts={accounts} />
      ))}
      {b.configured && (
        <button className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-5" onClick={() => setSetup(true)}>
          {t("budget.bankKey")}
        </button>
      )}
      {setup && <SetupDialog state={b} onClose={() => setSetup(false)} />}
      {choose && <BankDialog onClose={() => setChoose(false)} />}
    </section>
  );
}

function Session({ s, accounts }: { s: BudgetBankSession; accounts: BudgetAccount[] }) {
  const t = useT();
  const [sure, setSure] = useState(false);
  const link = useBudgetAction((v: { hash: string; accountId: string | null }) => send("PUT", `/bank/accounts/${encodeURIComponent(v.hash)}`, { accountId: v.accountId }).then(() => (v.accountId ? send<{ added: number; errors: string[] }>("POST", "/bank/sync") : null)), (r) => r?.errors[0] && toast(r.errors[0], { tone: "err" }));
  const drop = useBudgetAction(() => send("DELETE", `/bank/sessions/${encodeURIComponent(s.id)}`));
  const renew = useBudgetAction(() => send<{ url: string }>("POST", "/bank/connect", { bank: s.bank, country: "FR", redirectUrl: redirectUrl() }), (r) => location.assign(r.url));
  const soon = s.status === "expired" || s.daysLeft <= 10;
  return (
    <div className="mt-6 border-t border-ivory-100/[.075] pt-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-[17px] text-ivory-100">{s.bank}</p>
          <p className={`text-[13px] ${soon ? "text-crimson-400" : "text-ivory-500"}`}>
            {s.status === "expired" ? t("budget.accessEnded") : t(s.daysLeft === 1 ? "budget.accessEnds1" : "budget.accessEnds", { n: s.daysLeft })}
            {s.lastSyncAt && `, ${t("budget.syncedAgo", { ago: fmtAgo(s.lastSyncAt) })}`}
          </p>
          {s.lastError && s.status !== "expired" && <p className="mt-1 text-[13px] text-ember-400">{s.lastError}</p>}
        </div>
        {soon && (
          <button className="pill-red" onClick={() => renew.mutate(undefined)} disabled={renew.isPending}>
            {t("budget.renew")}
          </button>
        )}
        <button className="pill-ghost" onClick={() => (sure ? drop.mutate(undefined) : setSure(true))} onBlur={() => setSure(false)}>
          {t(sure ? "budget.disconnectSure" : "budget.disconnect")}
        </button>
      </div>
      <ul className="mt-3">
        {s.accounts.map((a) => (
          <li key={a.hash} className="row grid items-center gap-x-4 gap-y-2 py-2.5 sm:grid-cols-2">
            <span className="text-[15px] text-ivory-200">
              {a.name} {a.ibanEnd && <span className="num text-[13px] text-ivory-500">••{a.ibanEnd}</span>}
            </span>
            {a.currency !== "EUR" ? (
              <span className="text-[13px] text-ivory-500">{t("budget.notEuro", { currency: a.currency })}</span>
            ) : (
              <select className="field" value={a.accountId ?? ""} onChange={(e) => link.mutate({ hash: a.hash, accountId: e.target.value || null })} disabled={link.isPending} aria-label={t("budget.followIn", { name: a.name })}>
                <option value="">{t("budget.notFollowed")}</option>
                <option value="new">{t("budget.followNew")}</option>
                {accounts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {t("budget.followIn", { name: x.name })}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const Step = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="grid grid-cols-[2.2rem_1fr] gap-2">
    <span className="figure text-[1.9rem] text-ivory-500">{n}</span>
    <div className="pt-0.5 text-[15px] leading-relaxed text-ivory-300">{children}</div>
  </li>
);

function SetupDialog({ state, onClose }: { state: BudgetBankState; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [appId, setAppId] = useState(state.appId ?? "");
  const [key, setKey] = useState("");
  const save = useBudgetAction(() => send("PUT", "/bank/credentials", { appId: appId.trim(), key }), () => (toast(t("budget.keySaved")), onClose()));
  const drop = useBudgetAction(() => send("DELETE", "/bank/credentials"), onClose);
  const input = useRef<HTMLInputElement>(null);
  const file = async (f?: File) => {
    if (!f || f.size > 20_000) return;
    setKey(await f.text());
    // The file is named after the application.
    if (/^[0-9a-f-]{36}\.pem$/i.test(f.name)) setAppId(f.name.slice(0, 36));
  };
  return (
    <Dialog
      title={t("budget.bankTitle")}
      onClose={onClose}
      wide
      footer={
        <>
          {state.configured && (
            <button className="pill-ghost mr-auto text-crimson-300" onClick={() => drop.mutate(undefined)} disabled={!admin.open}>
              {t("budget.removeKey")}
            </button>
          )}
          <button className="pill-red" form="bank-key" disabled={!admin.open || !appId.trim() || key.length < 100 || save.isPending}>
            {t("budget.saveKey")}
          </button>
        </>
      }
    >
      <ol className="mb-7 space-y-5">
        <Step n={1}>
          {t("budget.step1")}{" "}
          <a className="text-ivory-50 underline decoration-crimson-500 underline-offset-4" href="https://enablebanking.com/cp/applications" target="_blank" rel="noreferrer noopener">
            enablebanking.com
          </a>
          {t("budget.step1b")}
          <span className="mt-2 flex items-center gap-2">
            <code className="min-w-0 break-all rounded bg-black/30 px-2 py-1 text-[13px] text-ivory-100">{redirectUrl()}</code>
            <button type="button" className="pill-ghost shrink-0" onClick={() => void copyText(redirectUrl(), t("ops.copied"))}>
              {t("budget.copy")}
            </button>
          </span>
        </Step>
        <Step n={2}>{t("budget.step2")}</Step>
        <Step n={3}>{t("budget.step3")}</Step>
      </ol>
      {!admin.open && <AdminBar />}
      <form id="bank-key" className="space-y-4" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
        <Field label={t("budget.appId")}>
          <input className="field" value={appId} onChange={(e) => setAppId(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <div>
          <Field label={t("budget.privateKey")}>
            <textarea className="field h-24 resize-none py-2 font-mono text-xs [-webkit-text-security:disc]" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <input ref={input} type="file" accept=".pem,.key" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void file(e.target.files?.[0])} />
          <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5 mt-2" onClick={() => input.current?.click()}>
            {t("budget.choosePem")}
          </button>
        </div>
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("budget.keySafe")}</p>
      </form>
    </Dialog>
  );
}

function BankDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const list = useQuery({ queryKey: ["budget-banks"], queryFn: () => api<BudgetInstitution[]>("/api/budget/bank/institutions?country=FR"), staleTime: 3_600_000, retry: false });
  const go = useBudgetAction((b: BudgetInstitution) => send<{ url: string }>("POST", "/bank/connect", { bank: b.name, country: b.country, redirectUrl: redirectUrl() }), (r) => location.assign(r.url));
  const hits = (list.data ?? []).filter((b) => b.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog title={t("budget.connectBank")} onClose={onClose}>
      <p className="mb-4 text-sm leading-relaxed text-ivory-400">{t("budget.connectLead")}</p>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("budget.findBank")} aria-label={t("budget.findBank")} />
      {list.isPending ? (
        <Skeleton className="mt-4 h-60" />
      ) : list.isError ? (
        <p role="alert" className="mt-4 text-sm text-crimson-300">
          {errorText(list.error)}
        </p>
      ) : (
        <ul className="mt-3 min-h-[16rem]">
          {hits.map((b) => (
            <li key={b.name} className="row">
              <button className="flex min-h-12 w-full items-center justify-between gap-3 text-left text-[15px] text-ivory-100 hover:text-white" onClick={() => go.mutate(b)} disabled={go.isPending}>
                {b.name}
                {b.beta && <span className="chip">{t("budget.beta")}</span>}
              </button>
            </li>
          ))}
          {!hits.length && <li className="py-3 text-sm text-ivory-400">{t("budget.noBank")}</li>}
        </ul>
      )}
    </Dialog>
  );
}

/** Where the bank sends the browser back: exchanges the code, once, then goes to the accounts. */
export function BankCallback() {
  const t = useT();
  const [, go] = useLocation();
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const p = new URLSearchParams(location.search);
    const [code, state] = [p.get("code"), p.get("state")];
    // The code is single use: out of the address bar and the history.
    history.replaceState(null, "", "/budget/callback");
    if (!code || !state) return setError(p.get("error") === "access_denied" ? t("budget.denied") : t("budget.noCode"));
    send<{ errors: string[] }>("POST", "/bank/callback", { code, state })
      .then((r) => {
        void qc.invalidateQueries({ queryKey: ["budget"] });
        toast(r.errors[0] ?? t("budget.bankConnected"), { tone: r.errors[0] ? "err" : "ok" });
        go("/budget/accounts#bank", { replace: true });
      })
      .catch((e: unknown) => setError(errorText(e)));
  }, []);
  return (
    <div className="mx-auto max-w-md py-20 text-center" role="status">
      <p className="voice text-xl text-ivory-200">{error || t("budget.finishing")}</p>
      {error && (
        <button className="pill-line mt-6" onClick={() => go("/budget/accounts#bank", { replace: true })}>
          {t("budget.backToAccounts")}
        </button>
      )}
    </div>
  );
}
