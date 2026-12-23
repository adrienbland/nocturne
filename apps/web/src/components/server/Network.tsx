import { useQuery } from "@tanstack/react-query";
import type { Count, Honeypot, ListeningPort, Traffic } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Empty, LoadError, SectionTitle, Segmented, Skeleton, Stat } from "../ui";
import { clock, dayClock, useAgo } from "./kit";

type Part = "traffic" | "doors" | "pot";

export function NetworkView() {
  const t = useT();
  const [part, setPart] = useState<Part>("traffic");
  return (
    <>
      <Segmented
        label={t("nav.network")}
        className="mb-8"
        value={part}
        options={[
          ["traffic", t("server.n.traffic")],
          ["doors", t("server.n.doors")],
          ["pot", t("server.n.pot")],
        ]}
        onChange={setPart}
      />
      {part === "traffic" ? <TrafficPart /> : part === "doors" ? <Doors /> : <Pot />}
    </>
  );
}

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
            <span className="num w-12 text-right text-ivory-400">{r.count.toLocaleString()}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function TrafficPart() {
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
  const max = Math.max(...n.hours.map((h) => h.events), 1);
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-x-12 gap-y-6">
        <Stat size="lg" value={serious} tone={serious ? "late" : undefined} etched={!serious} label={t(serious > 1 ? "server.n.seriousN" : "server.n.serious1")} />
        <Stat value={n.alerts.length - serious} label={t("server.n.minor")} />
        <Stat value={n.hours.reduce((a, h) => a + h.events, 0).toLocaleString()} label={t("server.n.seen")} />
      </div>
      <figure className="mb-10">
        <div className="flex h-28 items-end gap-[3px] border-b border-ivory-100/10" role="img" aria-label={t("server.n.hours")}>
          {n.hours.map((h) => (
            <span key={h.at} className="group relative flex-1" style={{ height: `${Math.max(2, (h.events / max) * 100)}%` }}>
              <span className={`absolute inset-0 ${h.alerts ? "bg-crimson-500" : "bg-ivory-300/70 group-hover:bg-ivory-100"}`} />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink-800 px-2 py-1 text-xs text-ivory-100 group-hover:block">
                {clock(h.at)}, {h.events.toLocaleString()}
              </span>
            </span>
          ))}
        </div>
        <figcaption className="mt-2 flex justify-between text-xs text-ivory-500">
          <span>{n.hours[0] && clock(n.hours[0].at)}</span>
          <span>{n.last && t("server.n.last", { t: ago(n.last) })}</span>
        </figcaption>
      </figure>
      <SectionTitle>{t("server.n.alerts")}</SectionTitle>
      {n.alerts.length ? (
        <ul className="mb-10">
          {n.alerts.slice(0, 25).map((a) => (
            <li key={a.title} className="row flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5">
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
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Ranked title={t("server.n.names")} rows={n.names} />
        <Ranked title={t("server.n.hosts")} rows={n.hosts} />
      </div>
    </>
  );
}

const REACH: ListeningPort["reach"][] = ["all", "lan", "tailscale", "docker", "local"];
const REACH_T: Record<ListeningPort["reach"], [MessageKey, MessageKey]> = {
  all: ["server.n.all", "server.n.allLead"],
  lan: ["server.n.lan", "server.n.lanLead"],
  tailscale: ["server.n.ts", "server.n.tsLead"],
  docker: ["server.n.docker", "server.n.dockerLead"],
  local: ["server.n.local", "server.n.localLead"],
};

/** Every port something listens on, from the most to the least exposed. */
function Doors() {
  const t = useT();
  const q = useQuery({ queryKey: ["net-ports"], queryFn: () => api<{ ports: ListeningPort[] }>("/api/server/network"), refetchInterval: 60_000, retry: false });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  return (
    <>
      {REACH.map((r) => {
        const list = q.data.ports.filter((p) => p.reach === r);
        if (!list.length) return null;
        const [title, lead] = REACH_T[r];
        return (
          <section key={r} className="mb-10">
            <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 className="title text-[19px] text-ivory-50">{t(title)}</h2>
              <p className="text-sm text-ivory-400">{t(lead)}</p>
            </div>
            <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((p) => (
                <li key={`${p.proto}${p.port}`} className="flex items-baseline gap-3 border-t border-ivory-100/[.075] py-2">
                  <span className="figure w-16 text-xl text-ivory-50">{p.port}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ivory-300">{p.who ?? <span className="text-ivory-500">{t("server.n.system")}</span>}</span>
                  {p.proto === "udp" && <span className="text-xs text-ivory-500">udp</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** Who came when: a line per address, a dot per visit, bigger when it insisted. */
function Visits({ sessions }: { sessions: Honeypot["sessions"] }) {
  const t = useT();
  if (sessions.length < 2) return null;
  const times = sessions.map((s) => Date.parse(s.at));
  const [from, to] = [Math.min(...times), Math.max(...times)];
  const span = Math.max(1, to - from);
  const ips = [...new Set(sessions.map((s) => s.ip))].slice(0, 14);
  return (
    <section className="mb-10">
      <SectionTitle>{t("watch.p.timeline")}</SectionTitle>
      <div role="img" aria-label={t("watch.p.timelineLabel")}>
        {ips.map((ip) => (
          <div key={ip} className="flex h-8 items-center gap-4">
            <span className="w-32 shrink-0 truncate font-mono text-xs text-ivory-400">{ip}</span>
            <span className="relative h-px flex-1 bg-ivory-100/10">
              {sessions
                .filter((s) => s.ip === ip)
                .map((s) => {
                  const size = Math.min(20, 7 + Math.sqrt(s.tries + s.commands.length) * 2.5);
                  return (
                    <span
                      key={s.id}
                      title={`${dayClock(s.at)}, ${t(s.inside ? "watch.p.in" : "watch.p.out")}`}
                      className={`absolute top-1/2 rounded-full ${s.inside ? "bg-ember-400" : "bg-ivory-300/55"}`}
                      style={{ width: size, height: size, left: `calc(${((Date.parse(s.at) - from) / span) * 100}% - ${size / 2}px)`, marginTop: -size / 2 }}
                    />
                  );
                })}
            </span>
          </div>
        ))}
      </div>
      <p className="num ml-36 mt-1 flex justify-between text-xs text-ivory-500">
        <span>{dayClock(new Date(from).toISOString())}</span>
        <span>{dayClock(new Date(to).toISOString())}</span>
      </p>
    </section>
  );
}

function Pot() {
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
  return (
    <>
      <div className="mb-10 flex flex-wrap items-end gap-x-12 gap-y-6">
        <Stat size="lg" value={h.total.toLocaleString()} label={t("server.p.visits")} />
        <Stat value={h.ips.length >= 12 ? "12+" : h.ips.length} label={t("server.p.ips")} />
        <Stat value={h.sessions.filter((s) => s.inside).length} label={t("server.p.inside")} />
      </div>
      <Visits sessions={h.sessions} />
      <SectionTitle>{t("server.p.last")}</SectionTitle>
      <ul className="mb-10">
        {h.sessions.slice(0, 20).map((s) => (
          <li key={s.id} className="row">
            <button className="flex min-h-12 w-full flex-wrap items-baseline gap-x-5 gap-y-0.5 py-2.5 text-left" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
              <span className="font-mono text-sm text-ivory-100">{s.ip}</span>
              <span className={`flex-1 text-sm ${s.inside ? "text-ember-400" : "text-ivory-400"}`}>{s.inside ? t("server.p.in", { n: s.commands.length }) : t("server.p.tries", { n: s.tries })}</span>
              <span className="num text-sm text-ivory-500">{dayClock(s.at)}</span>
            </button>
            {open === s.id && (
              <pre className="panel-quiet mb-3 overflow-x-auto p-3 font-mono text-xs leading-relaxed text-ivory-300">
                {s.commands.map((c) => `$ ${c}`).join("\n") || t("server.p.nothing")}
                {s.files.length > 0 && `\n\n${t("server.p.files")}\n${s.files.join("\n")}`}
              </pre>
            )}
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
