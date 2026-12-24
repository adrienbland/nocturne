import type { BudgetAccount, BudgetBankState, BudgetInstitution } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { copyText } from "../../lib/menu";
import { Icon } from "../Icon";
import { AdminBar, useAdmin } from "../server/admin";
import { LoadError, PageHeader, Skeleton } from "../ui";
import { KeyDialog, redirectUrl, Session } from "./Bank";
import { errorText, linkClass, send, useAccounts, useBank, useBudgetAction } from "./data";
import { Tube } from "./vault/Doors";
import { departmentName, departmentsOf, fold } from "./departments";

const SITE = "https://enablebanking.com";
const STEPS = ["account", "app", "activate", "bank", "place"] as const;
type Step = (typeof STEPS)[number];

/** Where one stopped, from what the server knows: closing the page loses nothing. */
function reached(b: BudgetBankState): Step {
  if (b.sessions.length) return "place";
  if (b.configured) return "bank";
  if (b.setup.app && b.setup.app.production && b.setup.app.redirectOk) return "activate";
  return b.setup.certificate ? "app" : "account";
}

export function BankSetup() {
  const t = useT();
  const bank = useBank();
  const accounts = useAccounts();
  const [chosen, setChosen] = useState<Step | null>(null);
  const [key, setKey] = useState(false);
  const b = bank.data;
  const far = b && reached(b);
  const title = useRef<HTMLHeadingElement>(null);
  const step = chosen ?? far;
  useEffect(() => {
    // A new step starts at its title, for the eyes and for a screen reader.
    if (chosen) title.current?.focus({ preventScroll: false });
  }, [step]);
  if (bank.isError) return <LoadError onRetry={() => void bank.refetch()} />;
  if (!b || !far || !step || !accounts.data) return <Skeleton className="h-96" />;
  const at = STEPS.indexOf(step);
  const go = (s: Step) => {
    setChosen(s);
    window.scrollTo({ top: 0 });
  };
  return (
    <>
      <PageHeader title={t("budget.bankTitle")} lead={at < 3 ? t("budget.setupLead") : undefined} />
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <ol className="flex gap-1.5 max-lg:-mt-2 lg:flex-col lg:gap-0" aria-label={t("budget.startSteps")}>
          {STEPS.map((s, i) => {
            const done = i < STEPS.indexOf(far);
            const open = i <= STEPS.indexOf(far);
            return (
              <li key={s} className="flex-1 lg:flex-none">
                <button type="button" disabled={!open} onClick={() => go(s)} aria-current={s === step ? "step" : undefined} aria-label={t(`budget.setup.${s}`)} className="group block w-full py-3 text-left lg:flex lg:items-center lg:gap-3 lg:py-2.5">
                  <span className={`block h-1.5 rounded-[2px] lg:h-7 lg:w-1.5 ${s === step ? "bg-crimson-500" : done ? "bg-ivory-200" : "hatch text-ivory-600"}`} aria-hidden="true" />
                  <span className={`text-[15px] max-lg:sr-only ${s === step ? "font-semibold text-ivory-50" : open ? "text-ivory-300 group-hover:text-ivory-50" : "text-ivory-500"}`}>{t(`budget.setup.${s}`)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <section className="min-w-0 max-w-2xl">
          <div className="mb-8 max-w-[34rem]">
            <Tube linked={b.sessions.some((s) => s.accounts.some((a) => a.accountId))} part={at / STEPS.length} />
          </div>
          <p className="mb-1 text-[13px] text-ivory-400">{t("budget.stepOf", { n: at + 1, m: STEPS.length })}</p>
          <h2 ref={title} tabIndex={-1} className="title mb-3 text-[clamp(1.5rem,3.4vw,2.1rem)] leading-tight text-ivory-50 outline-none">
            {t(`budget.setup.${step}`)}
          </h2>
          {step === "account" && <Account b={b} onNext={() => go("app")} onKey={() => setKey(true)} />}
          {step === "app" && <Application b={b} onNext={() => go("activate")} />}
          {step === "activate" && <Activate b={b} onNext={() => go("bank")} onBack={() => go("app")} />}
          {step === "bank" && <Choose />}
          {step === "place" && <Place b={b} accounts={accounts.data.filter((a) => !a.archived)} onMore={() => go("bank")} />}
        </section>
      </div>
      {key && <KeyDialog state={b} onClose={() => (setKey(false), setChosen(null))} />}
    </>
  );
}

const Lead = ({ children }: { children: ReactNode }) => <p className="mb-6 max-w-[58ch] text-[15px] leading-relaxed text-ivory-300">{children}</p>;
const Out = ({ href, children, red = false }: { href: string; children: ReactNode; red?: boolean }) => (
  <a className={red ? "pill-red" : "pill-line"} href={href} target="_blank" rel="noreferrer noopener">
    {children}
    <Icon name="external" className="size-4" />
  </a>
);
const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="mt-4 flex max-w-[58ch] gap-3 text-[15px] leading-relaxed text-ivory-100">
    <span className="w-1 shrink-0 self-stretch rounded-[2px] bg-crimson-500" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

function Account({ b, onNext, onKey }: { b: BudgetBankState; onNext: () => void; onKey: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const make = useBudgetAction(() => send("POST", "/bank/setup/key", {}), onNext);
  const facts = ["Free", "Read", "Password", "End"] as const;
  return (
    <>
      <Lead>{t("budget.setupAccount")}</Lead>
      <ul className="mb-8 max-w-[58ch] text-[15px]">
        {facts.map((f) => (
          <li key={f} className="row py-2.5 text-ivory-200">
            {t(`budget.fact${f}`)}
          </li>
        ))}
      </ul>
      {location.protocol !== "https:" && <Problem>{t("budget.needHttps")}</Problem>}
      {!admin.open && (
        <div className="mt-6">
          <p className="mb-3 text-[13px] text-ivory-400">{t("budget.needAdmin")}</p>
          <AdminBar />
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Out href={`${SITE}/sign-in/`} red={!b.setup.certificate}>
          {t("budget.openSite")}
        </Out>
        <button className="pill-line" onClick={() => (b.setup.certificate ? onNext() : make.mutate(undefined))} disabled={(!admin.open && !b.setup.certificate) || make.isPending}>
          {t(make.isPending ? "budget.making" : "budget.haveAccount")}
        </button>
      </div>
      <p className="mt-10 max-w-[58ch] text-[13px] leading-relaxed text-ivory-500">
        {t("budget.otherLinks")}{" "}
        <button type="button" className={linkClass} onClick={onKey}>
          {t("budget.haveKey")}
        </button>
      </p>
    </>
  );
}

/** One field of their form: its name there, what to put in it, and the button that takes it along. */
function Paste({ label, value, note, long = false, children }: { label: string; value: string; note?: string; long?: boolean; children?: ReactNode }) {
  const t = useT();
  const [done, setDone] = useState(false);
  return (
    <li className="row py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-ivory-400">{label}</p>
          <p className={`mt-0.5 select-all text-[15px] text-ivory-50 ${long ? "truncate" : "break-words"}`}>{value}</p>
          {note && <p className="mt-1 text-[13px] leading-relaxed text-ivory-500">{note}</p>}
        </div>
        {children ?? (
          <button type="button" className={`${done ? "pill-ghost" : "pill-line"} shrink-0`} onClick={() => (void copyText(value, t("ops.copied")), setDone(true))} aria-label={`${t("budget.copy")} : ${label}`}>
            {done && <Icon name="check" className="size-4" />}
            {t(done ? "budget.copied" : "budget.copy")}
          </button>
        )}
      </div>
    </li>
  );
}

function Application({ b, onNext }: { b: BudgetBankState; onNext: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [id, setId] = useState(b.setup.appId ?? "");
  const check = useBudgetAction(
    () => send<BudgetBankState>("POST", "/bank/setup/check", { appId: id.trim(), redirectUrl: redirectUrl() }),
    (r) => r.setup.app?.production && r.setup.app.redirectOk && onNext(),
  );
  const again = useBudgetAction(() => send("POST", "/bank/setup/key", { again: true }), () => setId(""));
  const app = b.setup.app;
  const ok = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id.trim());
  const save = () => {
    const url = URL.createObjectURL(new Blob([b.setup.certificate!], { type: "application/x-pem-file" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "nocturne-certificat.pem";
    a.click();
    URL.revokeObjectURL(url);
  };
  if (!b.setup.certificate) return <Skeleton className="h-60" />;
  return (
    <>
      <Lead>{t("budget.setupApp")}</Lead>
      <Out href={`${SITE}/cp/applications`}>{t("budget.openApps")}</Out>
      <ol className="mt-7">
        <Paste label="Environment" value="Production" note={t("budget.pasteEnv")}>
          <span />
        </Paste>
        <Paste label={t("budget.pasteCertLabel")} value="nocturne-certificat.pem" note={t("budget.pasteCert")}>
          <span className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
            <button type="button" className="pill-line" onClick={save}>
              <Icon name="download" className="size-4" />
              {t("budget.download")}
            </button>
            <button type="button" className="pill-ghost" onClick={() => void copyText(b.setup.certificate!, t("ops.copied"))}>
              {t("budget.copyText")}
            </button>
          </span>
        </Paste>
        <Paste label="Application name" value="Nocturne" />
        <Paste label="Allowed redirect URLs" value={redirectUrl()} note={t("budget.pasteRedirect")} />
        <Paste label="Application description" value={t("budget.pasteDescription")} />
        <Paste label="Email for data protection matters" value={t("budget.yourEmail")} note={t("budget.pasteEmail")}>
          <span />
        </Paste>
        <Paste label="Privacy URL, Terms URL" value={`${location.origin}/`} note={t("budget.pasteUrls")} />
      </ol>
      <form className="mt-9" onSubmit={(e) => (e.preventDefault(), ok && check.mutate(undefined))}>
        <label className="block">
          <span className="mb-1 block text-[15px] font-medium text-ivory-100">{t("budget.pasteId")}</span>
          <span className="mb-3 block max-w-[58ch] text-[13px] leading-relaxed text-ivory-400">{t("budget.pasteIdLead")}</span>
          <input className="field num" value={id} onChange={(e) => setId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" spellCheck={false} aria-invalid={(id.trim() !== "" && !ok) || undefined} />
        </label>
        {id.trim() !== "" && !ok && <p className="mt-2 text-[13px] text-ivory-400">{t("budget.badId")}</p>}
        {!admin.open && (
          <div className="mt-5">
            <AdminBar />
          </div>
        )}
        <button className="pill-red mt-5" disabled={!ok || !admin.open || check.isPending}>
          {t(check.isPending ? "budget.checking" : "budget.check")}
        </button>
        {check.isError && <Problem>{errorText(check.error)}</Problem>}
        {!check.isError && app && !app.production && <Problem>{t("budget.notProduction")}</Problem>}
        {!check.isError && app?.production && !app.redirectOk && <Problem>{t("budget.badRedirect", { url: redirectUrl(), now: app.redirects.join(", ") || "–" })}</Problem>}
      </form>
      <p className="mt-10 text-[13px] text-ivory-500">
        {t("budget.keySafe")}{" "}
        <button type="button" className={linkClass} onClick={() => again.mutate(undefined)} disabled={!admin.open || again.isPending}>
          {t("budget.newKey")}
        </button>
      </p>
    </>
  );
}

function Activate({ b, onNext, onBack }: { b: BudgetBankState; onNext: () => void; onBack: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const check = useBudgetAction(() => send<BudgetBankState>("POST", "/bank/setup/check", { redirectUrl: redirectUrl() }), (r) => r.configured && onNext());
  const tried = check.isSuccess && !check.data.setup.app?.active;
  return (
    <>
      <Lead>{t("budget.setupActivate")}</Lead>
      <ol className="mb-7 space-y-4">
        {([1, 2, 3, 4] as const).map((n) => (
          <li key={n} className="grid grid-cols-[2.2rem_1fr] gap-2">
            <span className="figure text-[1.9rem] text-ivory-500">{n}</span>
            <span className="pt-0.5 text-[15px] leading-relaxed text-ivory-200">{t(`budget.activate${n}`)}</span>
          </li>
        ))}
      </ol>
      {!admin.open && <AdminBar />}
      <div className="flex flex-wrap gap-2">
        <Out href={`${SITE}/cp/applications`} red={!tried && !b.configured}>
          {t("budget.openApps")}
        </Out>
        <button className="pill-line" onClick={() => check.mutate(undefined)} disabled={!admin.open || check.isPending}>
          {t(check.isPending ? "budget.checking" : "budget.linkedThere")}
        </button>
      </div>
      {tried && <Problem>{t("budget.notActive")}</Problem>}
      {check.isError && <Problem>{errorText(check.error)}</Problem>}
      <button type="button" className={`${linkClass} mt-9 block`} onClick={onBack}>
        {t("budget.backToApp")}
      </button>
    </>
  );
}

/** Their name, or where one's branch is: a regional bank is found by its department. */
function Choose() {
  const t = useT();
  const [q, setQ] = useState("");
  const list = useQuery({ queryKey: ["budget-banks"], queryFn: () => api<BudgetInstitution[]>("/api/budget/bank/institutions?country=FR"), staleTime: 3_600_000, retry: false });
  const go = useBudgetAction((x: BudgetInstitution) => send<{ url: string }>("POST", "/bank/connect", { bank: x.name, country: x.country, redirectUrl: redirectUrl() }), (r) => location.assign(r.url));
  const all = list.data ?? [];
  const { hits, group, near } = useMemo(() => {
    const typed = fold(q);
    // "Banque X 35", "banque x bretagne": the place is whatever the names do not use.
    const words = q.trim().split(/\s+/);
    let place: string[] = [];
    let rest = typed;
    for (let from = 0; from < words.length && !place.length; from++) {
      place = departmentsOf(words.slice(from).join(" "));
      if (place.length) rest = fold(words.slice(0, from).join(" "));
    }
    const has = (x: BudgetInstitution, s: string) => s.split(" ").every((w) => fold(`${x.name} ${x.group ?? ""}`).includes(w));
    const named = all.filter((x) => has(x, typed));
    const local = place.length ? all.filter((x) => x.departments.some((d) => place.includes(d)) && (!rest || has(x, rest))) : [];
    const hits = [...local, ...named.filter((x) => !local.includes(x))];
    const groups = new Set(named.map((x) => x.group));
    // Only one regional bank left on screen, and no place given yet: say what would narrow it.
    return { hits: typed ? hits : all, group: typed && !place.length && named.length > 3 && groups.size === 1 ? [...groups][0]! : null, near: new Set(local) };
  }, [q, all]);
  return (
    <>
      <Lead>{t("budget.setupBank")}</Lead>
      <input className="field h-12" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("budget.findBankPlace")} aria-label={t("budget.findBankPlace")} autoFocus={matchMedia("(pointer: fine)").matches} />
      {group && <p className="mt-3 text-[15px] text-ivory-200">{t("budget.regional", { name: group })}</p>}
      {go.isPending && <p className="mt-3 text-[15px] text-ivory-200" role="status">{t("budget.goingToBank")}</p>}
      {list.isPending ? (
        <Skeleton className="mt-5 h-72" />
      ) : list.isError ? (
        <Problem>{errorText(list.error)}</Problem>
      ) : (
        <ul className="mt-4">
          {hits.slice(0, 40).map((x) => (
            <li key={x.name} className="row">
              <button className="group flex min-h-14 w-full items-center justify-between gap-4 py-2 text-left" onClick={() => go.mutate(x)} disabled={go.isPending}>
                <span className="min-w-0">
                  <span className={`block text-[15px] group-hover:text-ivory-50 ${near.has(x) ? "font-semibold text-ivory-50" : "text-ivory-100"}`}>{x.name}</span>
                  {x.departments.length > 0 && <span className="block text-[13px] text-ivory-500">{x.departments.map((d) => `${departmentName(d)} (${d})`).join(", ")}</span>}
                </span>
                {x.beta && <span className="chip shrink-0">{t("budget.beta")}</span>}
              </button>
            </li>
          ))}
          {!hits.length && <li className="py-3 text-[15px] text-ivory-400">{t("budget.noBank")}</li>}
          {hits.length > 40 && <li className="py-3 text-[13px] text-ivory-500">{t("budget.moreBanks", { n: hits.length - 40 })}</li>}
        </ul>
      )}
      <p className="mt-8 max-w-[58ch] text-[13px] leading-relaxed text-ivory-500">{t("budget.bankSignIn")}</p>
    </>
  );
}

function Place({ b, accounts, onMore }: { b: BudgetBankState; accounts: BudgetAccount[]; onMore: () => void }) {
  const t = useT();
  const [sure, setSure] = useState(false);
  const admin = useAdmin();
  const forget = useBudgetAction(() => send("DELETE", "/bank/credentials"));
  const linked = b.sessions.some((s) => s.accounts.some((a) => a.accountId));
  return (
    <>
      <Lead>{t(linked ? "budget.setupDone" : "budget.setupPlace")}</Lead>
      {b.sessions.map((s) => (
        <Session key={s.id} s={s} accounts={accounts} />
      ))}
      <div className="mt-8 flex flex-wrap gap-2">
        {linked && (
          <Link href="/budget/sort" className="pill-red">
            {t("budget.goSort")}
          </Link>
        )}
        <button className="pill-line" onClick={onMore}>
          {t("budget.anotherBank")}
        </button>
      </div>
      <div className="mt-10 space-y-4 border-t border-ivory-100/[.09] pt-6 text-[13px] leading-relaxed text-ivory-400">
        <p>
          {t("budget.noLivret")}{" "}
          <Link href="/budget/savings" className="link">
            {t("budget.addLivret")}
          </Link>
        </p>
        <p>
          {t("budget.consents")}{" "}
          <a className="link" href={`${SITE}/data-sharing-consents/`} target="_blank" rel="noreferrer noopener">
            enablebanking.com
          </a>
        </p>
        <button type="button" className={`${linkClass} ${sure ? "text-crimson-300" : ""}`} disabled={!admin.open || forget.isPending} onClick={() => (sure ? forget.mutate(undefined) : setSure(true))} onBlur={() => setSure(false)}>
          {t(sure ? "budget.forgetSure" : "budget.removeKey")}
        </button>
      </div>
    </>
  );
}
