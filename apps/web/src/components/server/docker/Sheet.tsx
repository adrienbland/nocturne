import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerDetails, ContainerStats, RestartPolicy } from "@nocturne/shared";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Empty, Field, LoadError, Segmented, Skeleton, Stat, Tabs } from "../../ui";
import { bytes, useAdmin } from "../admin";
import { Logo } from "../../Logo";
import { heatOf, oilOf } from "../engine/Hall";
import { Lantern } from "../engine/pieces";
import { StateDot, useAgo, useSend } from "../kit";
import { actionsOf, useActs } from "./acts";
import { Line, OWNER, Panel, tone, useLinks } from "./common";
import { Logs } from "./Logs";
import { UpdateLine } from "./Updates";
import { Usage } from "./Usage";
import { lng } from "../engine/lng";

const Session = lazy(() => import("../Terminal").then((m) => ({ default: m.Session })));

export type Tab = "about" | "logs" | "term" | "limits";

/** One container: what it is, what it uses, its logs, a shell inside, its limits. */
export function ContainerSheet({ c, s, first = "about", onOpen, onClose }: { c: Container; s?: ContainerStats[string]; first?: Tab; onOpen: (name: string) => void; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const ago = useAgo();
  const [tab, setTab] = useState<Tab>(first);
  const q = useQuery({ queryKey: ["container", c.name, admin.open], queryFn: () => api<ContainerDetails>(`/api/server/docker/containers/${c.name}`), refetchInterval: 15_000, retry: false });
  const acts = useActs(onClose);
  return (
    <Panel
      title={c.name}
      onClose={onClose}
      lead={
        <span className="flex items-center gap-2.5">
          <StateDot tone={tone(c)} />
          {c.state === "running" ? t("server.c.since", { t: ago(c.startedAt) }) : c.state === "paused" ? t("server.c.paused") : c.finishedAt ? t("server.c.stopped", { t: ago(c.finishedAt) }) : c.state}
          {c.health === "unhealthy" && <span className="text-crimson-400">{t("server.c.sick")}</span>}
        </span>
      }
      tabs={
        <Tabs
          label={c.name}
          value={tab}
          options={[
            ["about", t("dk.tab.about")],
            ["logs", t("server.c.logs")],
            ["term", t("dk.tab.term")],
            ["limits", t("dk.tab.limits")],
          ]}
          onChange={setTab}
        />
      }
      footer={
        <>
          {actionsOf(c).map((a) => (
            <button key={a} className={a === "start" || a === "unpause" ? "pill-red" : a === "crash" ? "pill-ghost text-crimson-400" : "pill-line"} disabled={!admin.open || acts.busy} onClick={() => acts.press(c, a)}>
              {acts.doing?.a === a ? t("dk.doing") : t(`server.do.${a as Exclude<typeof a, "remove">}`)}
            </button>
          ))}
          {q.data?.can.remove && (
            <button className="pill-ghost ml-auto text-crimson-400" disabled={!admin.open || acts.busy} onClick={() => acts.press(c, "remove")}>
              {t("dk.remove")}
            </button>
          )}
          {!admin.open && <p className="w-full text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
        </>
      }
    >
      {tab === "logs" ? (
        <Gate>
          <Logs name={c.name} />
        </Gate>
      ) : tab === "term" ? (
        <Gate>
          {c.state === "running" ? (
            <Suspense fallback={<Skeleton className="h-64" />}>
              <p className="mb-3 max-w-[70ch] text-[13.5px] text-ivory-400">{t("dk.term.lead")}</p>
              <Session hidden={false} path={`/api/server/docker/containers/${c.name}/term`} macros={SHELL} tall="h-[48dvh] min-h-[260px]" />
            </Suspense>
          ) : (
            <Empty title={t("dk.term.off")} />
          )}
        </Gate>
      ) : q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96" />
      ) : tab === "limits" ? (
        <Limits key={q.data.id} d={q.data} />
      ) : (
        <About c={c} d={q.data} s={s} open={admin.open} onOpen={onOpen} />
      )}
      {acts.dialog}
    </Panel>
  );
}
const SHELL: [string, string][] = [
  ["ps", "ps"],
  ["env", "env | sort | cut -c1-120"],
  ["df -h", "df -h"],
  ["ls -la", "ls -la"],
];

/** What needs the admin mode, said in place. */
function Gate({ children }: { children: ReactNode }) {
  const t = useT();
  const admin = useAdmin();
  return admin.open ? <>{children}</> : <Empty title={t("admin.gateTitle")}>{t("dk.gate")}</Empty>;
}

const MOUNT: Record<string, MessageKey> = { volume: "dk.mount.volume", bind: "dk.mount.bind", tmpfs: "dk.mount.tmpfs" };

function About({ c, d, s, open, onOpen }: { c: Container; d: ContainerDetails; s?: ContainerStats[string]; open: boolean; onOpen: (name: string) => void }) {
  const t = useT();
  const links = useLinks();
  const needs = links?.[d.name] ?? [];
  const wanted = Object.entries(links ?? {})
    .filter(([, l]) => l.some((x) => x.name === d.name))
    .map(([n]) => n);
  const date = (iso: string) => new Date(iso).toLocaleDateString(lng(), { day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <div className="e-sheet-top">
        <span className="e-sheet-lamp">
          <Lantern glow={c.state === "paused" ? "paused" : tone(c)} fill={oilOf(c, s, d.machine.memory / 8)} heat={heatOf(s)} />
        </span>
        <div className="min-w-0">
          {s ? (
            <div className="flex flex-wrap gap-x-10 gap-y-4">
              <Stat size="sm" value={(s.cpu * 100).toLocaleString(lng(), { maximumFractionDigits: s.cpu < 0.1 ? 1 : 0 })} unit="%" label={t("server.c.oneCore")} />
              <Stat size="sm" value={bytes(s.mem)} label={d.memLimit ? t("server.c.memOf", { n: bytes(d.memLimit) }) : t("server.c.memory")} />
              <Stat size="sm" value={bytes(s.rx + s.tx)} label={t("server.c.net")} />
            </div>
          ) : (
            <p className="voice text-lg text-ivory-300">{t("eng.sheet.out")}</p>
          )}
          {(needs.length > 0 || wanted.length > 0) && (
            <div className="mt-5 space-y-2.5" aria-label={t("dk.links")} role="group">
              <Kin label={t("dk.needs")} names={needs.map((n) => n.name)} onOpen={onOpen} />
              <Kin label={t("dk.wanted")} names={wanted} onOpen={onOpen} />
            </div>
          )}
        </div>
      </div>
      <Usage name={d.name} limit={d.memLimit} />
      {d.health === "unhealthy" && d.healthLog && (
        <section className="mt-9">
          <h3 className="title mb-2 text-[17px] text-crimson-400">{t("dk.sick")}</h3>
          <pre className="panel-quiet whitespace-pre-wrap break-words p-3 font-mono text-xs text-ivory-300">{d.healthLog}</pre>
        </section>
      )}
      <div className="mt-9 grid gap-x-12 gap-y-9 lg:grid-cols-2">
        <section className="min-w-0">
          <h3 className="title mb-1 text-[17px] text-ivory-50">{t("server.c.image")}</h3>
          <dl>
            <Line k={t("dk.image.name")}>{d.image}</Line>
            {d.digest && (
              <Line k={t("dk.image.digest")}>
                <span className="font-mono text-xs" title={d.digest}>
                  {d.digest.slice(0, 23)}…
                </span>
              </Line>
            )}
            {d.imageCreated && (
              <Line k={t("dk.image.made")}>
                {date(d.imageCreated)}
                {d.imageSize ? `, ${bytes(d.imageSize)}` : ""}
              </Line>
            )}
          </dl>
          <UpdateLine d={d} />
        </section>
        <section className="min-w-0">
          <h3 className="title mb-1 text-[17px] text-ivory-50">{t("dk.home")}</h3>
          <dl>
            <Line k={t("server.c.owner")}>{t(OWNER[d.owner])}</Line>
            {d.project && <Line k={t("dk.project")}>{d.project}</Line>}
            {d.home.files.length > 0 && d.owner !== "portainer" && (
              <Line k={t("dk.file")}>
                <span className="break-all font-mono text-xs">{d.home.files.join(", ")}</span>
              </Line>
            )}
            <Line k={t("dk.created")}>{date(d.created)}</Line>
            {d.restarts > 0 && <Line k={t("server.c.restarts")}>{d.restarts}</Line>}
            {d.state !== "running" && d.exitCode !== null && <Line k={t("server.c.exit")}>{d.exitCode}</Line>}
          </dl>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ivory-400">
            {d.home.stack ? (
              <Link href={`/server/services?t=stacks&s=${d.home.stack}`} className="link text-ivory-100">
                {t("dk.home.edit")}
              </Link>
            ) : d.owner === "portainer" || d.owner === "game" || d.owner === "compose" || d.owner === "manual" ? (
              t(`dk.home.${d.owner}`)
            ) : null}
          </p>
        </section>
        <section className="min-w-0">
          <h3 className="title mb-1 text-[17px] text-ivory-50">{t("dk.net")}</h3>
          <dl>
            {d.networks.map((n) => (
              <Line key={n.name} k={n.name}>
                <span className="num">{n.ip ?? "–"}</span>
                {n.aliases.length > 0 && <span className="block text-[13px] text-ivory-500">{n.aliases.join(", ")}</span>}
              </Line>
            ))}
            {d.ports.length > 0 && (
              <Line k={t("server.c.ports")}>
                <span className="flex flex-wrap justify-end gap-x-4 gap-y-1 max-sm:justify-start">
                  {d.ports.map((p) =>
                    p.container.endsWith("/tcp") ? (
                      <a key={`${p.host}${p.container}`} className="link num text-ivory-100" href={`http://${p.address && !/^(0\.0\.0\.0|::)$/.test(p.address) ? p.address : location.hostname}:${p.host}`} target="_blank" rel="noopener">
                        {p.host}
                      </a>
                    ) : (
                      <span key={`${p.host}${p.container}`} className="num text-ivory-400">
                        {p.host} udp
                      </span>
                    ),
                  )}
                </span>
              </Line>
            )}
          </dl>
        </section>
        {d.mounts.length > 0 && (
          <section className="min-w-0 lg:col-span-2">
            <h3 className="title mb-1 text-[17px] text-ivory-50">{t("dk.mounts")}</h3>
            <ul>
              {d.mounts.map((m) => (
                <li key={m.target} className="row grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                  <span className="break-all font-mono text-xs leading-5 text-ivory-100">{m.target}</span>
                  <span className="min-w-0 break-all text-[13px] text-ivory-400">
                    {t(MOUNT[m.type] ?? "dk.mount.bind")} <span className="font-mono text-xs text-ivory-300">{/^[0-9a-f]{64}$/.test(m.source) ? `${m.source.slice(0, 12)}…` : m.source}</span>
                    {!m.rw && `, ${t("dk.mount.ro")}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="min-w-0 lg:col-span-2">
          <h3 className="title mb-1 text-[17px] text-ivory-50">{t("dk.env")}</h3>
          {d.env ? (
            <>
              <ul>
                {d.env.map((e) => (
                  <li key={e.key} className="row grid gap-x-6 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                    <span className="break-all font-mono text-xs leading-5 text-ivory-300">{e.key}</span>
                    <span className="break-all font-mono text-xs leading-5 text-ivory-100">{e.value === null ? <span className="font-sans text-[13px] text-ivory-500">{t("dk.env.hidden")}</span> : e.value}</span>
                  </li>
                ))}
              </ul>
              {(d.command?.length || d.entrypoint.length > 0) && (
                <p className="mt-4 text-[13px] text-ivory-400">
                  {t("dk.command")} <span className="break-all font-mono text-xs text-ivory-200">{[...d.entrypoint, ...(d.command ?? [])].join(" ")}</span>
                </p>
              )}
            </>
          ) : (
            <p className="py-2 text-[15px] text-ivory-400">{open ? "…" : t("dk.env.admin")}</p>
          )}
        </section>
      </div>
    </>
  );
}

/** Its kin: one step from one container to the next. */
function Kin({ label, names, onOpen }: { label: string; names: string[]; onOpen: (name: string) => void }) {
  if (!names.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 text-[13.5px] text-ivory-400">
      <span className="mr-1">{label}</span>
      {names.map((n) => (
        <button key={n} type="button" className="chip gap-2 text-ivory-100 hover:text-ivory-50" onClick={() => onOpen(n)}>
          <Logo kind="app" name={n} hint={n} size={16} />
          {n}
        </button>
      ))}
    </p>
  );
}

const POLICY: RestartPolicy[] = ["unless-stopped", "always", "on-failure", "no"];

function Limits({ d }: { d: ContainerDetails }) {
  const t = useT();
  const admin = useAdmin();
  const [mem, setMem] = useState(d.limits.memory ? String(Math.round(d.limits.memory / 1048576)) : "");
  const [cpu, setCpu] = useState(d.limits.cpus && d.limits.cpus < d.machine.cpus ? String(d.limits.cpus) : "");
  const [policy, setPolicy] = useState((d.policy || "no") as RestartPolicy);
  const send = useSend((b: object) => api(`/api/server/docker/containers/${d.name}/limits`, { body: b }), ["container", "containers"], () => toast(t("dk.limits.done")));
  if (!d.can.limits)
    return (
      <Empty title={t("dk.limits.elsewhere")}>{d.self ? t("dk.limits.self") : d.owner === "game" ? t("dk.home.game") : t("dk.home.portainer")}</Empty>
    );
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(",", ".")));
  const body: Record<string, number | string> = {};
  const m = Math.round(num(mem) * 1048576);
  if (Math.abs(m - (d.limits.memory ?? 0)) > 1048576 / 2) body.memory = m;
  const was = d.limits.cpus && d.limits.cpus < d.machine.cpus ? d.limits.cpus : 0;
  if (num(cpu) !== was) body.cpus = num(cpu);
  if (policy !== d.policy) body.policy = policy;
  const bad = !Number.isFinite(m) || m < 0 || (m > 0 && m < 16 * 1048576) || !Number.isFinite(num(cpu)) || num(cpu) < 0 || (num(cpu) > 0 && num(cpu) < 0.05);
  return (
    <form
      className="max-w-xl space-y-7"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad && Object.keys(body).length) send.mutate(body);
      }}
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label={t("dk.limits.mem")}>
          <input className="field num" inputMode="numeric" value={mem} onChange={(e) => setMem(e.target.value)} placeholder={t("dk.limits.none")} aria-invalid={m > 0 && m < 16 * 1048576} />
          <span className="mt-1.5 block text-[13px] text-ivory-500">{t("dk.limits.machine", { n: bytes(d.machine.memory) })}</span>
        </Field>
        <Field label={t("dk.limits.cpu")}>
          <input className="field num" inputMode="decimal" value={cpu} onChange={(e) => setCpu(e.target.value)} placeholder={t("dk.limits.none")} />
          <span className="mt-1.5 block text-[13px] text-ivory-500">{t("dk.limits.machine", { n: d.machine.cpus })}</span>
        </Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ivory-200">{t("dk.policy")}</legend>
        <Segmented className="flex-wrap max-sm:hidden" label={t("dk.policy")} value={policy} options={POLICY.map((p) => [p, t(`dk.policy.${p}`)] as const)} onChange={setPolicy} />
        <select className="field sm:hidden" aria-label={t("dk.policy")} value={policy} onChange={(e) => setPolicy(e.target.value as RestartPolicy)}>
          {POLICY.map((p) => (
            <option key={p} value={p}>
              {t(`dk.policy.${p}`)}
            </option>
          ))}
        </select>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ivory-400">{t(`dk.policy.${policy}.hint`)}</p>
      </fieldset>
      <p className="text-[13.5px] leading-relaxed text-ivory-400">
        {t(d.owner === "git" ? "dk.limits.git" : "dk.limits.live")}{" "}
        {d.home.stack && (
          <Link href={`/server/services?t=stacks&s=${d.home.stack}`} className="link text-ivory-100">
            {t("dk.home.edit")}
          </Link>
        )}
      </p>
      <button className="pill-red" disabled={!admin.open || bad || !Object.keys(body).length || send.isPending}>
        {t("dk.limits.save")}
      </button>
    </form>
  );
}
