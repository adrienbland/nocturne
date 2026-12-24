import { useQuery } from "@tanstack/react-query";
import type { Count, Honeypot, ListeningPort, Traffic } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { copyText } from "../../lib/menu";
import { Bars } from "../charts";
import { Empty, LoadError, SectionTitle, Skeleton, Stat } from "../ui";
import { Gates } from "./engine/Gates";
import { NetMap } from "./engine/NetMap";
import { Web } from "./engine/Web";
import { clock, dayClock, useAgo } from "./kit";
import { lng } from "./engine/lng";

/** A ranked list: the name, its count, a bar for the eye. */
function Ranked({ title, rows, mono }: { title: string; rows: Count[]; mono?: boolean }) {
  const max = Math.max(...rows.map((r) => r.count), 1);
  if (!rows.length) return null;
  return (
    <section className="min-w-0">
      <SectionTitle>{title}</SectionTitle>
      <ol>
        {rows.slice(0, 10).map((r) => (
          <li key={r.name} className="row flex items-center gap-4 py-2 text-sm">
            <span className={`min-w-0 flex-1 truncate text-ivory-200 ${mono ? "font-mono text-[13px]" : ""}`} title={r.name}>
              {r.name || "∅"}
            </span>
            <span className="flex h-1.5 w-20 justify-end" aria-hidden="true">
              <span className="bg-ivory-300/80" style={{ width: `${(r.count / max) * 100}%` }} />
            </span>
            <span className="num w-12 text-right text-ivory-400">{r.count.toLocaleString(lng())}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TrafficView() {
  const t = useT();
  const ago = useAgo();
  const q = useQuery({ queryKey: ["net-traffic"], queryFn: () => api<{ traffic: Traffic | null }>("/api/server/network/traffic"), refetchInterval: 30_000, retry: false });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const n = q.data.traffic;
  if (!n)
    return (
      <Empty title={t("server.n.noSensor")} action={<Link className="pill-red" href="/server/services?t=stacks">{t("server.n.toServices")}</Link>}>
        {t("server.n.noSensorLead")}
      </Empty>
    );
  const serious = n.alerts.filter((a) => a.severity === 1).length;
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-x-12 gap-y-6">
        <Stat size="lg" value={serious} tone={serious ? "late" : undefined} etched={!serious} label={t(serious > 1 ? "server.n.seriousN" : "server.n.serious1")} />
        <Stat value={n.alerts.length - serious} label={t("server.n.minor")} />
        <Stat value={n.hours.reduce((a, h) => a + h.events, 0).toLocaleString(lng())} label={t("server.n.seen")} />
      </div>
      <NetMap n={n} />
      <p className="mt-2 max-w-[64ch] text-[13px] leading-relaxed text-ivory-500">{t("eng.net.how")}</p>
      <div className="mt-14 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <figure>
        <Bars label={t("server.n.hours")} say={(v) => v.toLocaleString(lng())} height={170} points={n.hours.map((h) => ({ at: clock(h.at), v: h.events, bad: h.alerts > 0, note: h.alerts ? t("tower.net.alerts", { n: h.alerts }) : undefined }))} />
        <figcaption className="mt-1 text-right text-xs text-ivory-500">{n.last && t("server.n.last", { t: ago(n.last) })}</figcaption>
      </figure>
        <Tongues rows={n.protocols} />
      </div>
      <div className="mt-12">
      <SectionTitle>{t("server.n.alerts")}</SectionTitle>
      {n.alerts.length ? (
        <ul className="mb-10">
          {n.alerts.slice(0, 25).map((a) => (
            <li key={`${a.title}${a.from}${a.at}`} className="row flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5">
              <span className={`w-20 shrink-0 text-sm ${a.severity === 1 ? "text-crimson-400" : a.severity === 2 ? "text-ember-400" : "text-ivory-500"}`}>{t(a.severity === 1 ? "server.n.sev1" : a.severity === 2 ? "server.n.sev2" : "server.n.sev3")}</span>
              <span className="min-w-0 flex-1 basis-60 text-[15px] text-ivory-100">
                {a.title}
                {a.count > 1 && <span className="num ml-2 text-ivory-500">× {a.count}</span>}
              </span>
              <span className="font-mono text-xs text-ivory-500">
                {a.from && `${a.from} → ${a.to}, `}
                {clock(a.at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-10 text-ivory-400">{t("server.n.calm")}</p>
      )}
      </div>
      <div className="grid gap-x-14 gap-y-10 md:grid-cols-2">
        <Ranked title={t("server.n.names")} rows={n.names} />
        <Ranked title={t("server.n.hosts")} rows={n.hosts} />
      </div>
    </>
  );
}

/** What is spoken on the network, as one band. */
function Tongues({ rows }: { rows: Count[] }) {
  const t = useT();
  const all = rows.reduce((a, r) => a + r.count, 0);
  if (!all) return null;
  const main = rows.filter((r) => r.count / all >= 0.04).slice(0, 6);
  return (
    <section className="min-w-0">
      <SectionTitle>{t("eng.net.tongues")}</SectionTitle>
      <div className="flex h-9 gap-[2px]" aria-hidden="true">
        {main.map((r, i) => (
          <span key={r.name} className={i % 2 ? "bg-ivory-400" : "bg-ivory-200"} style={{ flexGrow: r.count }} />
        ))}
        <span className="hatch text-ivory-500" style={{ flexGrow: Math.max(all * 0.01, all - main.reduce((a, r) => a + r.count, 0)) }} />
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-ivory-300">
        {rows.map((r) => (
          <li key={r.name}>
            <span className="font-semibold uppercase text-ivory-50">{r.name}</span> <span className="num">{((r.count / all) * 100).toLocaleString(lng(), { maximumFractionDigits: r.count / all < 0.05 ? 1 : 0 })} %</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Every port something listens on, from the most to the least exposed. */
export function DoorsView() {
  const t = useT();
  const q = useQuery({ queryKey: ["net-ports"], queryFn: () => api<{ ports: ListeningPort[] }>("/api/server/network"), refetchInterval: 60_000, retry: false });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  return <Gates ports={q.data.ports} />;
}

export function PotView() {
  const t = useT();
  const q = useQuery({ queryKey: ["net-pot"], queryFn: () => api<{ honeypot: Honeypot | null }>("/api/server/network/honeypot"), refetchInterval: 30_000, retry: false });
  const [open, setOpen] = useState<string | null>(null);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const h = q.data.honeypot;
  if (!h)
    return (
      <Empty title={t("server.p.none")} action={<Link className="pill-red" href="/server/services?t=stacks">{t("server.n.toServices")}</Link>}>
        {t("server.p.noneLead")}
      </Empty>
    );
  if (!h.total) return <Empty title={t("server.p.quiet")}>{t("server.p.quietLead")}</Empty>;
  const seen = h.sessions.find((s) => s.id === open) ?? h.sessions.find((s) => s.inside) ?? h.sessions[0];
  return (
    <>
      <div className="mb-10 flex flex-wrap items-end gap-x-12 gap-y-6">
        <Stat size="lg" value={h.total.toLocaleString(lng())} label={t("server.p.visits")} />
        <Stat value={h.ips.length >= 12 ? "12+" : h.ips.length} label={t("server.p.ips")} />
        <Stat value={h.sessions.filter((s) => s.inside).length} label={t("server.p.inside")} />
      </div>
      <div className="mb-14 grid items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="mx-auto w-full max-w-[35rem]">
          <Web sessions={h.sessions} open={open} onOpen={setOpen} />
          <p className="mt-4 text-center text-[13px] leading-relaxed text-ivory-500">{t("eng.web.how")}</p>
        </div>
        {seen && <Caught key={seen.id} s={seen} times={h.sessions.filter((x) => x.ip === seen.ip).length} />}
      </div>
      <SectionTitle>{t("server.p.last")}</SectionTitle>
      <ul className="mb-12 gap-x-14 md:columns-2">
        {h.sessions.slice(0, 20).map((s) => (
          <li key={s.id} className="row">
            <button className="flex min-h-11 w-full flex-wrap items-baseline gap-x-5 gap-y-0.5 py-2 text-left" onClick={() => (setOpen(s.id), document.querySelector(".e-web")?.scrollIntoView({ block: "center", behavior: "smooth" }))} aria-pressed={seen?.id === s.id}>
              <span className={`font-mono text-sm ${seen?.id === s.id ? "font-bold text-ivory-50" : "text-ivory-100"}`}>{s.ip}</span>
              <span className={`flex-1 text-sm ${s.inside ? "text-crimson-400" : "text-ivory-400"}`}>{s.inside ? t("server.p.in", { n: s.commands.length }) : t("server.p.tries", { n: s.tries })}</span>
              <span className="num text-sm text-ivory-500">{dayClock(s.at)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Ranked title={t("server.p.passwords")} rows={h.passwords} mono />
        <Ranked title={t("server.p.commands")} rows={h.commands} mono />
        <Ranked title={t("server.p.users")} rows={h.users} mono />
        <Ranked title={t("server.p.from")} rows={h.ips} mono />
      </div>
    </>
  );
}

/** One visitor of the trap, laid flat: when, how many tries, what was typed, what was left behind. */
function Caught({ s, times }: { s: Honeypot["sessions"][number]; times: number }) {
  const t = useT();
  return (
    <section className="paper px-6 py-5 sm:px-8" aria-live="polite">
      <h2 className="title flex flex-wrap items-baseline justify-between gap-x-4 text-[21px] text-ivory-50">
        <span className="num">{s.ip}</span>
        <button className="link text-[13px] font-normal" onClick={() => void copyText(s.ip, t("eng.net.copied"))}>
          {t("eng.gate.copy")}
        </button>
      </h2>
      <p className="num mt-1 text-[14px] text-ivory-400">
        {dayClock(s.at)}, {t("eng.web.times", { n: times })}
      </p>
      <p className={`mt-3 text-[15px] font-semibold ${s.inside ? "text-crimson-400" : "text-ivory-100"}`}>{s.inside ? t("server.p.in", { n: s.commands.length }) : t("server.p.tries", { n: s.tries })}</p>
      {s.inside && <p className="text-[14px] text-ivory-400">{t("server.p.tries", { n: s.tries })}</p>}
      <pre className="mt-4 whitespace-pre-wrap break-words border-t border-ivory-100/20 pt-3 font-mono text-[12.5px] leading-relaxed text-ivory-200">
        {s.commands.map((c) => `$ ${c}`).join("\n") || t("server.p.nothing")}
        {s.files.length > 0 && `\n\n${t("server.p.files")}\n${s.files.join("\n")}`}
      </pre>
    </section>
  );
}
