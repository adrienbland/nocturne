import { useQuery } from "@tanstack/react-query";
import { nf } from "../../lib/intl";
import { Component, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo, fmtDayMonth } from "../../lib/date";
import { getPrefs } from "../../lib/prefs";
import { Gauge, Meter, SectionTitle } from "../ui";

/* What each area answers on /api/<area>/summary, or null / 404 when it has nothing to say. */
interface Money {
  remaining: number;
  balance: number | null;
  nextPayday: string | null;
  daysLeft: number | null;
  perDay: number | null;
  attention: number;
}
interface Forge {
  projects: { id?: string; name: string; title?: string | null; lastCommitAt: string | null; lastSubject?: string | null; dirty: number; ahead: number; openTasks: number }[];
  openTasks: number;
}
interface Server {
  cpu: number | null;
  mem: number | null;
  temp: number | null;
  containers: { running: number; stopped: number; unhealthy: number };
  disks: { label: string; use: number }[];
  alerts: number;
}
interface Learn {
  languages: { id: string; name: string; due: number; doneToday: number }[];
  typing: { bestWpm: number; avgWpm7d: number; runsToday: number } | null;
}
interface Lab {
  brains: number | unknown[];
  training: number | unknown[] | boolean | null;
}

const useSummary = <T,>(area: string, every = 60_000) =>
  useQuery({ queryKey: [area, "summary"], queryFn: () => api<T | null>(`/api/${area}/summary`), retry: false, staleTime: 30_000, refetchInterval: (q) => (q.state.status === "error" ? false : every) });

/** An area that answers something unexpected disappears; the page stays. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

const count = (v: number | unknown[] | boolean | null | undefined) => (Array.isArray(v) ? v.length : Number(v) || 0);
const euros = (cents: number) => nf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Math.floor(cents / 100));

function Cell({ grow, href, title, aside, children }: { grow: number; href: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 basis-full p-5 shadow-[0_0_0_1px_rgb(242_237_227/.055)] sm:p-7 lg:basis-[26rem]" style={{ flexGrow: grow }}>
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h3 className="title text-[17px] text-ivory-50">
          <Link href={href} className="-my-2 inline-block py-2 decoration-crimson-500 decoration-2 underline-offset-[6px] hover:underline">
            {title}
          </Link>
        </h3>
        {aside && <span className="shrink-0 text-[13px]">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function MoneyCell({ d }: { d: Money }) {
  const t = useT();
  const low = d.remaining < 0;
  const payday = d.nextPayday ? new Date(d.nextPayday) : null;
  const facts = [d.daysLeft != null && t("home.money.days", { n: d.daysLeft }), d.balance != null && t("home.money.balance", { n: euros(d.balance) })].filter(Boolean);
  return (
    <Cell grow={5} href="/budget" title={t("space.money")} aside={d.attention > 0 && <span className="text-ember-400">{t("home.money.attention", { n: d.attention })}</span>}>
      <p className={`figure whitespace-nowrap text-[clamp(4rem,17vw,5.75rem)] ${low ? "text-loss-500" : "text-ivory-50"}`}>{euros(d.remaining)}</p>
      <p className="voice mt-3 text-[17px] text-ivory-200">{payday && !Number.isNaN(+payday) ? t("home.money.left", { d: fmtDayMonth(payday) }) : t("home.money.leftNoDate")}</p>
      {d.daysLeft != null && d.daysLeft <= 31 && (
        <Meter className="mt-5 h-2.5" tone="ivory" value={1 - d.daysLeft / 31} marks={31} label={t("home.money.days", { n: d.daysLeft })} />
      )}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ivory-400">
        {d.perDay != null && <span className="font-semibold text-ivory-200">{t("home.money.perDay", { n: euros(d.perDay) })}</span>}
        {facts.map((f) => (
          <span key={String(f)}>{f}</span>
        ))}
      </p>
    </Cell>
  );
}

function ServerCell({ d }: { d: Server }) {
  const t = useT();
  const { running = 0, stopped = 0, unhealthy = 0 } = d.containers ?? {};
  // A summary may count the unhealthy ones among those running.
  const dots = [...Array(Math.max(0, unhealthy)).fill("bad"), ...Array(Math.max(0, running - unhealthy)).fill("on"), ...Array(Math.max(0, stopped)).fill("off")].slice(0, 96) as string[];
  return (
    <Cell grow={7} href="/server" title={t("space.server")} aside={d.alerts > 0 && <span className="text-loss-500">{t("home.server.alerts", { n: d.alerts })}</span>}>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-6">
        <div className="flex gap-3 max-sm:w-full max-sm:justify-between">
          <Gauge value={d.cpu} label={t("home.server.cpu")} text={d.cpu == null ? undefined : `${Math.round(d.cpu * 100)} %`} className="size-[6.4rem] sm:size-28" />
          <Gauge value={d.mem} label={t("home.server.mem")} text={d.mem == null ? undefined : `${Math.round(d.mem * 100)} %`} className="size-[6.4rem] sm:size-28" />
          {d.temp != null && <Gauge value={d.temp / 100} label={t("home.server.temp")} text={`${Math.round(d.temp)}°`} warn={0.8} className="size-[6.4rem] sm:size-28" />}
        </div>
        <div className="min-w-[11rem] flex-1">
          <div className="flex max-w-[17rem] flex-wrap gap-[5px]" aria-hidden="true">
            {dots.map((k, i) => (
              <span key={i} className={`size-2.5 rounded-full ${k === "bad" ? "bg-loss-500" : k === "on" ? "bg-ivory-200" : "shadow-[inset_0_0_0_1px_#54545c]"}`} />
            ))}
          </div>
          <p className="mt-3 text-[13px] leading-relaxed text-ivory-400">
            <span className="text-ivory-200">{t("home.server.running", { n: running })}</span>
            {stopped > 0 && `, ${t("home.server.stopped", { n: stopped })}`}
            {unhealthy > 0 && <span className="text-loss-500">, {t("home.server.unhealthy", { n: unhealthy })}</span>}
          </p>
        </div>
      </div>
      {d.disks?.length > 0 && (
        <ul className="mt-6 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {d.disks.slice(0, 4).map((k) => (
            <li key={k.label}>
              <p className="mb-1.5 flex justify-between gap-3 text-[13px]">
                <span className="truncate text-ivory-300">{k.label}</span>
                <span className="num text-ivory-400">{Math.round(k.use * 100)} %</span>
              </p>
              <Meter value={k.use} tone={k.use > 0.9 ? "crimson" : k.use > 0.75 ? "ember" : "ivory"} label={k.label} className="h-1.5" />
            </li>
          ))}
        </ul>
      )}
    </Cell>
  );
}

function ForgeCell({ d }: { d: Forge }) {
  const t = useT();
  const list = [...(d.projects ?? [])].sort((a, b) => String(b.lastCommitAt ?? "").localeCompare(String(a.lastCommitAt ?? ""))).slice(0, 4);
  return (
    <Cell grow={7} href="/projects" title={t("space.forge")} aside={d.openTasks > 0 && <span className="text-ivory-400">{t("home.forge.tasks", { n: d.openTasks })}</span>}>
      <ul className="-mt-2">
        {list.map((p) => (
          <li key={p.id ?? p.name} className="row grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-2.5">
            <span className="title truncate text-[16px] text-ivory-100">{p.title || p.name}</span>
            <span className="flex items-baseline gap-3 text-[13px]">
              {p.dirty > 0 && (
                <span className="num text-ember-400" title={t("home.forge.dirty", { n: p.dirty })} aria-label={t("home.forge.dirty", { n: p.dirty })}>
                  ±{p.dirty}
                </span>
              )}
              {p.ahead > 0 && (
                <span className="num text-crimson-400" title={t("home.forge.ahead", { n: p.ahead })} aria-label={t("home.forge.ahead", { n: p.ahead })}>
                  ↑{p.ahead}
                </span>
              )}
              <span className="text-ivory-400">{p.lastCommitAt ? fmtAgo(p.lastCommitAt) : ""}</span>
            </span>
            {p.lastSubject && <span className="col-span-2 mt-0.5 truncate text-[13px] text-ivory-400">{p.lastSubject}</span>}
          </li>
        ))}
      </ul>
    </Cell>
  );
}

function LearnCell({ learn, lab }: { learn: Learn | null; lab: Lab | null }) {
  const t = useT();
  const brains = count(lab?.brains);
  const training = count(lab?.training);
  const typing = learn?.typing && learn.typing.bestWpm > 0 ? learn.typing : null;
  return (
    <Cell grow={5} href={learn ? "/languages" : "/models"} title={t("space.lab")}>
      {!!learn?.languages?.length && (
        <ul className="flex flex-wrap gap-x-9 gap-y-5">
          {learn.languages.slice(0, 4).map((l) => (
            <li key={l.id}>
              <Link href="/languages" className="block">
                <span className={`figure block text-[3.1rem] ${l.due ? "text-ivory-50" : "etched"}`}>{l.due}</span>
                <span className="mt-1.5 block text-[15px] font-semibold text-ivory-100">{l.name}</span>
                <span className="block text-[13px] text-ivory-400">{l.due ? t("home.lab.due") : l.doneToday ? t("home.lab.doneToday", { n: l.doneToday }) : t("home.lab.upToDate")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {typing && (
        <Link href="/typing" className="mt-6 flex items-baseline gap-3">
          <span className="figure text-[1.9rem] text-ivory-50">{Math.round(typing.bestWpm)}</span>
          <span className="text-[13px] leading-snug text-ivory-400">
            <span className="block text-ivory-200">{t("home.lab.wpm")}</span>
            {typing.avgWpm7d > 0 && t("home.lab.avg", { n: Math.round(typing.avgWpm7d) })}
          </span>
        </Link>
      )}
      {(training > 0 || brains > 0) && (
        <Link href="/models" className="mt-5 flex min-h-10 items-center gap-2.5 text-[14px] text-ivory-200">
          <span className={`size-2 rounded-full ${training ? "bg-crimson-500" : "bg-ivory-500"}`} aria-hidden="true" />
          {training > 1 ? t("home.lab.trainingN", { n: training }) : training ? t("home.lab.training") : t("home.lab.brains", { n: brains })}
        </Link>
      )}
    </Cell>
  );
}

/** One instrument plate, cut in unequal parts: whatever area has something to say. */
export function Extracts() {
  const t = useT();
  const money = useSummary<Money>("budget").data;
  const server = useSummary<Server>("server", 30_000).data;
  const forge = useSummary<Forge>("forge").data;
  const learn = useSummary<Learn>("learn").data ?? null;
  const lab = useSummary<Lab>("lab").data ?? null;
  const labSpeaks = !!learn?.languages?.length || !!learn?.typing?.bestWpm || count(lab?.brains) + count(lab?.training) > 0;
  const cells = [
    money && typeof money.remaining === "number" && <MoneyCell d={money} />,
    server && server.containers && <ServerCell d={server} />,
    forge?.projects?.length && <ForgeCell d={forge} />,
    labSpeaks && <LearnCell learn={learn} lab={lab} />,
  ].filter(Boolean) as ReactNode[];
  if (!cells.length) return null;
  return (
    <section aria-labelledby="h-hub">
      <SectionTitle>
        <span id="h-hub">{t("home.hub")}</span>
      </SectionTitle>
      <div className="panel flex flex-wrap gap-px overflow-hidden max-sm:-mx-4 max-sm:rounded-none">
        {cells.map((c, i) => (
          <Safe key={i}>{c}</Safe>
        ))}
      </div>
    </section>
  );
}
