import type { BudgetYear } from "@nocturne/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "wouter";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { sound } from "../../lib/sound";
import { calmMotion } from "../../lib/transition";
import { Dial } from "../charts";
import { LoadError, PageHeader, Segmented, Skeleton, Switch } from "../ui";
import { euro, fmtDay, fmtDayFull, fmtMonth, fmtPercent, operationsLink, useYear } from "./data";
import { BigMoney, Shop } from "./parts";
import { Bare, Bring } from "./vault/Bare";
import { Months } from "./vault/Drawn";
import { keepsake } from "./vault/Keepsake";
import { Coin, Pile } from "./vault/pieces";
import { Podium } from "./vault/Shares";

/** One year told by scrolling: a chapter at a time, what stayed first, the seal last. */
export function YearPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const asked = Number(params.get("year"));
  const q = useYear(asked >= 2000 && asked <= 2100 ? asked : null);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const y = q.data;
  if (!y) return <Skeleton className="h-96" />;
  const years = [...y.years].sort((a, b) => a - b).slice(-6);
  return (
    <>
      <PageHeader
        title={t("budget.yearTitle", { year: y.year })}
        action={years.length > 1 ? <Segmented label={t("budget.yearPick")} value={String(y.year)} options={years.map((n) => [String(n), String(n)] as const)} onChange={(n) => setParams({ year: n }, { replace: true })} /> : undefined}
      />
      {!y.operations ? <Bare what="piles" title={t("budget.yearEmpty")} action={<Bring />}>{t("budget.noOperationsLead")}</Bare> : <Story key={y.year} y={y} dim={q.isPlaceholderData} />}
    </>
  );
}

/** A chapter: it comes up the first time it is reached, and says to the rail that it is being read. */
function Chapter({ id, title, onRead, children, tall = true }: { id: string; title: string; onRead: (id: string) => void; children: ReactNode; tall?: boolean }) {
  const box = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(calmMotion);
  useEffect(() => {
    const el = box.current!;
    const come = new IntersectionObserver(([e]) => e!.isIntersecting && (setSeen(true), come.disconnect()), { rootMargin: "0px 0px -18% 0px" });
    const read = new IntersectionObserver(([e]) => e!.isIntersecting && onRead(id), { rootMargin: "-45% 0px -50% 0px" });
    come.observe(el);
    read.observe(el);
    return () => (come.disconnect(), read.disconnect());
  }, [id, onRead]);
  return (
    <section ref={box} id={`v-${id}`} aria-labelledby={`v-${id}-t`} className={`v-chapter ${tall ? "is-tall" : ""} ${seen ? "is-seen" : ""}`}>
      <h2 id={`v-${id}-t`} className="title mb-6 text-[clamp(1.25rem,2vw,1.6rem)] text-ivory-50">
        {title}
      </h2>
      {children}
    </section>
  );
}
const Say = ({ children }: { children: ReactNode }) => <p className="voice max-w-[40ch] text-[clamp(1.15rem,2vw,1.6rem)] leading-snug text-ivory-200">{children}</p>;
const monthName = (m: string) => fmtMonth(m).replace(/ \d{4}$/, "");

function Story({ y, dim }: { y: BudgetYear; dim: boolean }) {
  const t = useT();
  const [at, setAt] = useState("kept");
  const [by, setBy] = useState<"count" | "cents">("count");
  const kept = y.income - y.spent;
  const full = y.months.filter((m) => m.spent > 0 || m.income > 0);
  const done = y.partial ? full.slice(0, -1) : full;
  const heavy = done.length > 1 ? done.reduce((a, b) => (b.spent > a.spent ? b : a)) : null;
  const light = done.length > 1 ? done.reduce((a, b) => (b.spent < a.spent ? b : a)) : null;
  const gap = y.previous ? y.spent - y.previous.spent : 0;
  const top = Math.max(1, ...y.groups.map((g) => Math.max(g.cents, g.previous)));
  const span = { from: `${y.year}-01-01`, to: `${y.year}-12-31` };
  const shops = by === "count" ? y.often : y.most;
  const worth = Math.max(1, y.worth.from, y.worth.to);
  const rail = ([["kept", t("vault.chKept")], ["months", t("budget.yearMonths")], ["where", t("budget.yearWhere")], ["shops", t("vault.chShops")], ["days", t("vault.chDays")], ["worth", t("vault.chWorth")], ...(y.firsts.length ? [["firsts", t("budget.yearFirsts")]] : []), ["seal", t("vault.chSeal")]] as [string, string][]);
  return (
    <div className={`xl:grid xl:grid-cols-[minmax(0,1fr)_11rem] xl:gap-12 ${dim ? "opacity-60" : ""} transition-opacity`}>
      <div className="min-w-0">
        <Chapter id="kept" title={t(kept >= 0 ? (y.partial ? "budget.yearKeptSoFar" : "budget.yearKept") : "budget.yearLost")} onRead={setAt} tall={false}>
          <p className={kept < 0 ? "text-loss-500" : "text-ivory-50"}>
            <BigMoney cents={Math.abs(kept)} className="text-[clamp(4.4rem,16vw,11rem)]" />
          </p>
          <div className="v-hoard" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => {
              const rate = y.income > 0 ? Math.max(0, kept / y.income) : 0;
              return <Pile key={i} level={i < Math.round(rate * 24) ? 1 : 0} h={54 + ((i * 29) % 5) * 13} seed={i} className="v-drop min-w-0 flex-1" />;
            })}
          </div>
          <span className="v-ledge block" aria-hidden="true" />
          <p className="mt-3 text-[13px] text-ivory-400">{t("vault.hoard")}</p>
          <div className="mt-7">
            <Say>
              {t("budget.yearInOut", { in: euro(y.income, { round: true }), out: euro(y.spent, { round: true }) })} {y.saved > 0 && t("budget.yearSaved", { amount: euro(y.saved, { round: true }) })} {y.previous && Math.abs(gap) > 5000 && t(gap > 0 ? "budget.yearMore" : "budget.yearLess", { amount: euro(Math.abs(gap), { round: true }), year: y.year - 1 })}
            </Say>
          </div>
        </Chapter>

        <Chapter id="months" title={t("budget.yearMonths")} onRead={setAt}>
          {heavy && light && heavy !== light && <Say>{t("budget.yearHeavy", { heavy: monthName(heavy.month), a: euro(heavy.spent, { round: true }), light: monthName(light.month), b: euro(light.spent, { round: true }) })}</Say>}
          <div className="mt-9">
            <Months months={y.months} height={340} />
          </div>
        </Chapter>

        <Chapter id="where" title={t("budget.yearWhere")} onRead={setAt}>
          <ol>
            {y.groups.slice(0, 10).map((g, i) => (
              <li key={g.group} className="v-ingot v-late grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-2.5 md:grid-cols-[13rem_minmax(0,1fr)_11rem]" style={{ animationDelay: `${i * 55}ms` }}>
                <span className={`truncate text-ivory-100 ${i < 3 ? "title text-[19px]" : "text-[15px]"}`}>{g.group || t("budget.none")}</span>
                <span className={`relative block max-md:col-span-2 max-md:row-start-2 ${i < 3 ? "h-7" : "h-4"}`} aria-hidden="true">
                  <span className="v-ingot-bar" style={{ width: `max(6px, ${(Math.max(0, g.cents) / top) * 100}%)` }} />
                  {g.previous > 0 && <span className="absolute -inset-y-1 w-0.5 bg-ivory-50 shadow-[0_0_0_2px_rgb(var(--ink-950))]" style={{ left: `calc(${(g.previous / top) * 100}% - 1px)` }} />}
                </span>
                <span className={`num text-right text-ivory-50 ${i < 3 ? "text-[19px] font-semibold" : "text-[15px]"}`}>
                  {euro(g.cents, { round: true })} <span className="ml-1 inline-block w-11 text-[13px] font-normal text-ivory-400">{fmtPercent(g.cents / Math.max(1, y.spent))}</span>
                </span>
              </li>
            ))}
          </ol>
          {y.previous && y.groups.some((g) => g.previous) && <p className="mt-3 text-[13px] text-ivory-500">{t("budget.yearMark", { year: y.year - 1 })}</p>}
        </Chapter>

        {(y.often.length > 0 || y.most.length > 0) && (
          <Chapter id="shops" title={t(by === "count" ? "budget.yearOften" : "budget.yearMost")} onRead={setAt}>
            <Segmented label={t("vault.chShops")} value={by} options={[["count", t("vault.byTimes")], ["cents", t("vault.byMoney")]] as const} onChange={setBy} className="mb-10 self-start" />
            <div className="max-w-3xl">
              <Podium
                key={by}
                list={shops.slice(0, 7).map((s) => ({
                  key: s.label,
                  label: s.label,
                  brand: s.brand,
                  value: by === "count" ? s.count : s.cents,
                  big: by === "count" ? t(s.count > 1 ? "budget.timesN" : "budget.times1", { n: s.count }) : euro(s.cents, { round: true }),
                  small: by === "count" ? euro(s.cents, { round: true }) : t(s.count > 1 ? "budget.timesN" : "budget.times1", { n: s.count }),
                  href: operationsLink({ q: s.label, ...span }),
                }))}
              />
            </div>
          </Chapter>
        )}

        <Chapter id="days" title={t("vault.chDays")} onRead={setAt}>
          <div className="grid items-center gap-x-14 gap-y-10 md:grid-cols-[15rem_minmax(0,1fr)]">
            <div className="text-center">
              <Dial value={y.quietDays / Math.max(1, y.days)} warn={2} text={String(y.quietDays)} label={t("vault.quietDays")} className="mx-auto size-60 [&_.figure]:text-[4rem]" />
              <p className="text-[15px] text-ivory-200">{t("vault.quiet", { n: y.days })}</p>
            </div>
            <div className="space-y-7">
              {y.topDay && (
                <Link href={operationsLink({ from: y.topDay.date, to: y.topDay.date })} className="v-shop-row flex items-center gap-5 rounded-[3px] py-2">
                  <Coin size={52} face="!" className="shrink-0" />
                  <span className="text-[17px] leading-snug text-ivory-100">{t("budget.yearTopDay", { date: fmtDayFull(y.topDay.date), amount: euro(y.topDay.cents, { round: true }), shops: y.topDay.labels.join(", ") })}</span>
                </Link>
              )}
              {y.biggest && (
                <p className="flex items-center gap-5 py-2">
                  <Shop brand={y.biggest.brand} label={y.biggest.label} size={52} />
                  <span className="text-[17px] leading-snug text-ivory-100">{t("budget.yearBiggest", { shop: y.biggest.label, amount: euro(y.biggest.cents, { round: true }), date: fmtDay(y.biggest.date) })}</span>
                </p>
              )}
              <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
                {(
                  [
                    [euro(Math.round(y.spent / Math.max(1, y.days)), { round: true }), t("budget.factDay")],
                    [y.operations.toLocaleString(), t("budget.factOps")],
                    ...(y.subscriptions ? [[euro(y.subscriptions, { round: true }), t("budget.factSubs")]] : []),
                    ...(y.interest ? [[euro(y.interest, { round: true }), t("budget.factInterest")]] : []),
                  ] as [string, string][]
                ).map(([n, label]) => (
                  <div key={label} className="flex flex-col-reverse justify-end">
                    <dt className="mt-1.5 text-[13px] leading-snug text-ivory-400">{label}</dt>
                    <dd className="figure text-[2.2rem] text-ivory-50">{n}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Chapter>

        <Chapter id="worth" title={t("vault.chWorth")} onRead={setAt}>
          <div className="flex items-end gap-8 sm:gap-16">
            {([["from", y.worth.from, t("vault.worthFrom")], ["to", y.worth.to, t(y.partial ? "vault.worthNow" : "vault.worthTo")]] as const).map(([k, cents, label]) => (
              <div key={k} className="min-w-0 flex-1 text-center sm:max-w-[17rem]">
                <span className="flex items-end justify-center" aria-hidden="true">
                  {[0, 1, 2, 3].map((n) => (
                    <Pile key={n} level={1} h={Math.max(8, (Math.max(0, cents) / worth) * 190 - (n % 2) * 6)} seed={n + (k === "to" ? 5 : 0)} ghost={false} className="v-drop -mx-px w-[24%] max-w-12" />
                  ))}
                </span>
                <span className="v-ledge block" aria-hidden="true" />
                <span className="figure mt-3 block text-[clamp(1.7rem,4vw,2.8rem)] text-ivory-50">{euro(cents, { round: true })}</span>
                <span className="mt-1 block text-[14px] text-ivory-400">{label}</span>
              </div>
            ))}
          </div>
          <div className="mt-8">
            <Say>{t(y.worth.to >= y.worth.from ? "budget.yearWorthUp" : "budget.yearWorthDown", { from: euro(y.worth.from, { round: true }), to: euro(y.worth.to, { round: true }) })}</Say>
          </div>
        </Chapter>

        {y.firsts.length > 0 && (
          <Chapter id="firsts" title={t("budget.yearFirsts")} onRead={setAt} tall={false}>
            <ul className="flex flex-wrap gap-x-4 gap-y-7">
              {y.firsts.slice(0, 8).map((f) => (
                <li key={f.label + f.date} className="v-late w-[8.2rem] text-center">
                  <Shop brand={f.brand} label={f.label} size={56} />
                  <span className="mt-2.5 line-clamp-2 block text-[14px] font-medium leading-tight text-ivory-100">{f.label}</span>
                  <span className="mt-1 block text-[13px] text-ivory-500">{fmtDay(f.date)}</span>
                </li>
              ))}
            </ul>
          </Chapter>
        )}
        <Chapter id="seal" title={t("vault.chSeal")} onRead={setAt} tall={false}>
          <Seal y={y} />
        </Chapter>
      </div>
      <nav className="max-xl:hidden" aria-label={t("vault.chapters")}>
        <ol className="v-rope sticky top-28">
          {rail.map(([id, label]) => (
            <li key={id}>
              <a href={`#v-${id}`} className={at === id ? "is-here" : ""} aria-current={at === id || undefined} onClick={(e) => (e.preventDefault(), document.getElementById(`v-${id}`)?.scrollIntoView({ behavior: calmMotion() ? "auto" : "smooth" }))}>
                {label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}

const SEALED = "nocturne.budget.sealed";
const sealed = (): number[] => {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(SEALED) ?? "[]");
    return Array.isArray(x) ? x.filter((n): n is number => typeof n === "number") : [];
  } catch {
    return [];
  }
};
/** The last gesture: hold the seal down to close a finished year, and keep a picture of it. */
function Seal({ y }: { y: BudgetYear }) {
  const t = useT();
  const [on, setOn] = useState(() => sealed().includes(y.year));
  const [fresh, setFresh] = useState(false);
  const [hide, setHide] = useState(true);
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (on) return;
    sound.play("seal");
    setFresh(true);
    setOn(true);
    localStorage.setItem(SEALED, JSON.stringify([...sealed(), y.year]));
  };
  const save = async () => {
    setBusy(true);
    const blob = await keepsake(y, t, hide).catch(() => null);
    setBusy(false);
    if (!blob) return toast(t("common.error"), { tone: "err" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `nocturne-${y.year}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return (
    <div className="grid items-center gap-x-14 gap-y-8 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <div className="paper relative px-7 pb-9 pt-8">
        <p className="figure text-[4.6rem] leading-none text-ivory-50">{y.year}</p>
        <p className="mt-3 max-w-[26ch] text-[15px] leading-snug text-ivory-200">{t(y.partial ? "vault.sealWait" : on ? "vault.sealDone" : "vault.sealReady")}</p>
        <button className={`v-wax ${on ? "is-on" : ""} ${fresh ? "is-fresh" : ""}`} disabled={y.partial || on} onClick={close} aria-label={t(on ? "vault.sealDone" : "vault.sealDo")}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <path d="M50 5c12-4 17 6 27 9s17 12 15 23 6 17 0 27-10 12-14 21-17 8-27 11-18-5-28-8-13-14-17-23 3-18 1-29 10-17 19-20S39 9 50 5Z" fill="rgb(var(--crimson-600))" stroke="#2a0710" strokeWidth="2" />
            <circle cx="50" cy="51" r="29" fill="none" stroke="#2a0710" strokeWidth="2.500" />
            <path d="M24 33A33 33 0 0 1 46 17" fill="none" stroke="#ff8fa0" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" />
            <path d="M58 33A20 20 0 1 0 68 62 17 17 0 0 1 58 33Z" fill="#2a0710" />
          </svg>
        </button>
      </div>
      <div className="space-y-4">
        <p className="max-w-[46ch] text-[17px] leading-snug text-ivory-200">{t("vault.picLead")}</p>
        <label className="flex max-w-sm items-center justify-between gap-4 text-[15px] text-ivory-200">
          {t("vault.picHide")}
          <Switch checked={hide} onChange={setHide} label={t("vault.picHide")} />
        </label>
        <button className="pill-line" onClick={() => void save()} disabled={busy}>
          {t("vault.picSave")}
        </button>
      </div>
    </div>
  );
}
