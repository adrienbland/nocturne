import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerStats } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, LoadError, SectionTitle, Segmented, Skeleton, Stat } from "../ui";
import { bytes, useAdmin } from "./admin";
import { clock, Confirm, Jobs, StateDot, useAgo, useSend } from "./kit";

type Action = "start" | "stop" | "restart" | "pause" | "unpause" | "crash";
const GAME = /^[0-9a-f]{8}-/;
/** Stopping one of these cuts something the whole house uses. */
const VITAL = /proxy|adguard|vaultwarden|nextcloud$|portainer|sslh/;

const tone = (c: Container) =>
  c.state === "restarting" || c.health === "unhealthy" || (c.state === "exited" && c.exitCode !== 0 && !GAME.test(c.name)) ? "bad" : c.state === "running" ? (c.health === "starting" ? "wait" : "on") : "off";
const useContainers = () => useQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), refetchInterval: 10_000, retry: false });

export function ContainersView() {
  const t = useT();
  const q = useContainers();
  const stats = useQuery({ queryKey: ["container-stats"], queryFn: () => api<ContainerStats>("/api/server/containers/stats"), refetchInterval: 6000, retry: false }).data;
  const asked = new URLSearchParams(useSearch()).get("c");
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");
  const [open, setOpen] = useState<string | null>(asked);
  useEffect(() => setOpen(asked), [asked]);

  const groups = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (q.data ?? []).filter(
      (c) => (show === "all" || (c.state === "running") === (show === "on")) && words.every((w) => `${c.name} ${c.image} ${c.project ?? ""}`.toLowerCase().includes(w)),
    );
    const m = new Map<string, Container[]>();
    for (const c of list) {
      const k = c.owner === "game" ? "\u0001games" : c.project ?? "\u0002alone";
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    const bad = (l: Container[]) => (l.some((c) => tone(c) === "bad") ? 0 : 1);
    return [...m.entries()].sort(([a, x], [b, y]) => bad(x) - bad(y) || Number(a < " ") - Number(b < " ") || a.localeCompare(b));
  }, [q.data, find, show]);

  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const mine = q.data.filter((c) => c.owner !== "game");
  const on = mine.filter((c) => c.state === "running").length;
  const mem = stats ? Object.values(stats).reduce((a, s) => a + s.mem, 0) : null;
  const cpu = stats ? Object.values(stats).reduce((a, s) => a + s.cpu, 0) : null;
  const top = stats ? Math.max(...Object.values(stats).map((s) => s.mem), 1) : 1;
  const sel = q.data.find((c) => c.name === open);
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-x-10 gap-y-5">
        <Stat size="lg" value={on} unit={`/ ${mine.length}`} label={t("server.c.running")} />
        <Stat value={mem === null ? "–" : bytes(mem)} label={t("server.c.mem")} />
        <Stat value={cpu === null ? "–" : (cpu * 1).toLocaleString(undefined, { maximumFractionDigits: 1 })} label={t("server.c.cpu")} />
      </div>
      <Jobs onDone={() => void q.refetch()} />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input className="field flex-1 basis-60 md:max-w-xs" type="search" placeholder={t("server.c.find")} aria-label={t("server.c.find")} value={find} onChange={(e) => setFind(e.target.value)} />
        <Segmented
          label={t("server.c.show")}
          value={show}
          options={[
            ["all", t("server.c.all")],
            ["on", t("server.c.on")],
            ["off", t("server.c.off")],
          ]}
          onChange={setShow}
        />
      </div>
      <div className="gap-x-10 lg:columns-2">
        {groups.map(([name, list]) => (
          <section key={name} className="mb-7 break-inside-avoid">
            <h3 className="mb-1 text-sm font-medium text-ivory-400">{name === "\u0001games" ? t("server.c.games") : name === "\u0002alone" ? t("server.c.alone") : name}</h3>
            <ul>
              {list.map((c) => (
                <Row key={c.name} c={c} s={stats?.[c.name]} top={top} onOpen={() => setOpen(c.name)} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!groups.length && <p className="py-8 text-ivory-400">{t("server.c.none")}</p>}
      <DockerDisk />
      {sel && <Details c={sel} s={stats?.[sel.name]} onClose={() => setOpen(null)} />}
    </>
  );
}

function Row({ c, s, top, onOpen }: { c: Container; s?: ContainerStats[string]; top: number; onOpen: () => void }) {
  const t = useT();
  const ago = useAgo();
  return (
    <li className="row">
      <button className="group flex min-h-12 w-full items-center gap-3 py-2 text-left" onClick={onOpen}>
        <StateDot tone={tone(c)} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] ${c.state === "running" ? "text-ivory-100" : "text-ivory-400"} group-hover:text-ivory-50`}>{GAME.test(c.name) ? t("server.c.game", { id: c.name.slice(0, 8) }) : c.name}</span>
          <span className="block truncate text-[13px] text-ivory-500">
            {c.state === "running" ? t("server.c.since", { t: ago(c.startedAt) }) : c.state === "paused" ? t("server.c.paused") : c.finishedAt && c.state === "exited" ? t("server.c.stopped", { t: ago(c.finishedAt) }) : c.state}
            {c.health === "unhealthy" && <span className="text-crimson-400">, {t("server.c.sick")}</span>}
          </span>
        </span>
        {s && (
          <span className="w-24 shrink-0 text-right">
            <span className="num block text-[13px] text-ivory-300">{bytes(s.mem)}</span>
            <span className="mt-1.5 ml-auto block h-[3px] rounded-full bg-ivory-300/80" style={{ width: `${Math.max(2, (s.mem / top) * 100)}%` }} aria-hidden="true" />
          </span>
        )}
      </button>
    </li>
  );
}

const OWNER: Record<Container["owner"], MessageKey> = {
  portainer: "server.c.by.portainer",
  compose: "server.c.by.compose",
  git: "server.c.by.git",
  game: "server.c.by.game",
  nocturne: "server.c.by.nocturne",
  manual: "server.c.by.manual",
};

function Details({ c, s, onClose }: { c: Container; s?: ContainerStats[string]; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const ago = useAgo();
  const [ask, setAsk] = useState<Action | null>(null);
  const [logs, setLogs] = useState(false);
  const act = useSend(
    (a: Action) => (a === "crash" ? api<{ recovered: boolean; ms: number | null }>(`/api/server/containers/${c.name}/crash`, { method: "POST" }) : api(`/api/server/containers/${c.name}`, { body: { action: a } })),
    ["containers", "pulse", "hub-events"],
    (r, a) => {
      if (a !== "crash") return void toast(t(`server.done.${a}`, { name: c.name }));
      const x = r as { recovered: boolean; ms: number | null };
      toast(x.recovered ? t("server.done.crash", { s: ((x.ms ?? 0) / 1000).toFixed(1) }) : t("server.done.dead"), { tone: x.recovered ? "ok" : "err", ms: 9000 });
    },
  );
  const press = (a: Action) => (a === "stop" || a === "crash" || (a === "restart" && (VITAL.test(c.name) || c.self)) ? setAsk(a) : act.mutate(a));
  const list: Action[] = c.state === "running" ? (c.self ? ["restart"] : ["restart", "stop", "pause", ...(c.chaos ? (["crash"] as const) : [])]) : c.state === "paused" ? ["unpause"] : ["start"];
  const rows: [MessageKey, string][] = [
    ["server.c.image", c.image],
    ["server.c.owner", t(OWNER[c.owner])],
    ["server.c.policy", c.policy === "no" ? t("server.c.policy.no") : t("server.c.policy.yes")],
    ...(c.restarts ? ([["server.c.restarts", String(c.restarts)]] as [MessageKey, string][]) : []),
    ...(c.state !== "running" && c.exitCode !== null ? ([["server.c.exit", String(c.exitCode)]] as [MessageKey, string][]) : []),
  ];
  return (
    <Dialog
      wide
      title={c.name}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          {list.map((a) => (
            <button key={a} className={a === "start" || a === "unpause" ? "pill-red" : a === "crash" ? "pill-ghost text-crimson-400" : "pill-line"} disabled={!admin.open || act.isPending} onClick={() => press(a)}>
              {act.isPending && act.variables === a ? "…" : t(`server.do.${a}`)}
            </button>
          ))}
          <button className="pill-ghost ml-auto" disabled={!admin.open} onClick={() => setLogs(!logs)} aria-expanded={logs}>
            <Icon name="terminal" className="size-4" /> {t("server.c.logs")}
          </button>
          {!admin.open && <p className="w-full text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
        </div>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-4">
        <p className="flex items-center gap-2.5 text-[15px]">
          <StateDot tone={tone(c)} />
          {c.state === "running" ? t("server.c.since", { t: ago(c.startedAt) }) : c.state === "paused" ? t("server.c.paused") : t("server.c.stopped", { t: ago(c.finishedAt) })}
        </p>
        {s && <Stat size="sm" value={bytes(s.mem)} label={c.memLimit ? t("server.c.memOf", { n: bytes(c.memLimit) }) : t("server.c.memory")} />}
        {s && <Stat size="sm" value={(s.cpu * 100).toFixed(s.cpu < 0.1 ? 1 : 0)} unit="%" label={t("server.c.oneCore")} />}
        {s && <Stat size="sm" value={bytes(s.rx + s.tx)} label={t("server.c.net")} />}
      </div>
      {logs && admin.open ? (
        <Logs name={c.name} />
      ) : (
        <dl className="text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className="row flex items-baseline justify-between gap-6 py-2.5">
              <dt className="shrink-0 text-ivory-400">{t(k)}</dt>
              <dd className="min-w-0 break-all text-right text-ivory-100">{v}</dd>
            </div>
          ))}
          {c.ports.length > 0 && (
            <div className="row flex items-baseline justify-between gap-6 py-2.5">
              <dt className="shrink-0 text-ivory-400">{t("server.c.ports")}</dt>
              <dd className="flex flex-wrap justify-end gap-x-3 gap-y-1">
                {c.ports.map((p) =>
                  p.container.endsWith("/tcp") ? (
                    <a key={`${p.host}${p.container}`} className="link num text-ivory-100" href={`http://${location.hostname}:${p.host}`} target="_blank" rel="noopener">
                      {p.host}
                    </a>
                  ) : (
                    <span key={`${p.host}${p.container}`} className="num text-sm text-ivory-400">
                      {p.host} udp
                    </span>
                  ),
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
      {ask && (
        <Confirm
          title={t(ask === "crash" ? "server.crash.title" : ask === "stop" ? "server.stop.title" : "server.restart.title", { name: c.name })}
          action={t(`server.do.${ask}`)}
          typed={ask === "stop" && VITAL.test(c.name) ? c.name : undefined}
          onYes={() => act.mutate(ask)}
          onClose={() => setAsk(null)}
        >
          <p>{t(ask === "crash" ? "server.crash.lead" : c.self ? "server.self.lead" : VITAL.test(c.name) ? "server.vital.lead" : "server.stop.lead")}</p>
        </Confirm>
      )}
    </Dialog>
  );
}

function Logs({ name }: { name: string }) {
  const t = useT();
  const [find, setFind] = useState("");
  const [tail, setTail] = useState(300);
  const q = useQuery({
    queryKey: ["container-logs", name, tail],
    queryFn: () => api<{ lines: { at: string; text: string }[] }>(`/api/server/containers/${name}/logs?tail=${tail}`),
    refetchInterval: 3000,
    placeholderData: (d) => d,
  });
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    if (stick.current) box.current?.scrollTo(0, box.current.scrollHeight);
  }, [q.data]);
  const lines = (q.data?.lines ?? []).filter((l) => !find || l.text.toLowerCase().includes(find.toLowerCase()));
  return (
    <div>
      <div className="mb-3 flex gap-2">
        <input className="field flex-1" type="search" placeholder={t("server.c.findLog")} aria-label={t("server.c.findLog")} value={find} onChange={(e) => setFind(e.target.value)} />
        <button className="pill-line" onClick={() => setTail(Math.min(5000, tail * 4))} disabled={tail >= 5000}>
          {t("server.c.more")}
        </button>
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="log"
        aria-label={t("server.c.logs")}
        className="panel-quiet scrollbar-thin h-[44vh] overflow-auto p-3 font-mono text-xs leading-relaxed"
        onScroll={(e) => (stick.current = e.currentTarget.scrollHeight - e.currentTarget.scrollTop - e.currentTarget.clientHeight < 40)}
      >
        {lines.map((l, i) => (
          <p key={i} className="flex gap-3">
            <span className="shrink-0 select-none text-ivory-600">{clock(l.at)}</span>
            <span className={`min-w-0 whitespace-pre-wrap break-all ${/\b(error|fatal|panic|exception)\b/i.test(l.text) ? "text-crimson-400" : /\bwarn/i.test(l.text) ? "text-ember-400" : "text-ivory-300"}`}>{l.text}</span>
          </p>
        ))}
        {q.data && !lines.length && <p className="text-ivory-500">{t("server.c.noLog")}</p>}
      </div>
    </div>
  );
}

/** What Docker keeps on the disk, and what can go without losing anything. */
function DockerDisk() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: ["docker-disk"],
    queryFn: () => api<{ type: string; count: number; active: number; size: number; reclaimable: number }[]>("/api/server/docker-disk"),
    staleTime: 300_000,
    retry: false,
  });
  const clean = useSend((what: "cache" | "images") => api("/api/server/docker-disk", { body: { what } }), ["server-jobs", "docker-disk"]);
  if (!q.data) return null;
  const label: Record<string, MessageKey> = { Images: "server.disk.images", Containers: "server.disk.containers", "Local Volumes": "server.disk.volumes", "Build Cache": "server.disk.cache" };
  const max = Math.max(...q.data.map((d) => d.size), 1);
  return (
    <section className="mt-10">
      <SectionTitle>{t("server.disk.title")}</SectionTitle>
      <ul className="max-w-3xl">
        {q.data.map((d) => (
          <li key={d.type} className="row flex flex-wrap items-center gap-x-5 gap-y-1 py-3">
            <span className="w-40 shrink-0 text-[15px] text-ivory-100">{t(label[d.type] ?? "server.disk.images")}</span>
            <span className="relative h-2.5 min-w-32 flex-1" aria-hidden="true">
              <span className="absolute inset-y-0 left-0 bg-ivory-200" style={{ width: `${((d.size - d.reclaimable) / max) * 100}%` }} />
              <span className="hatch absolute inset-y-0 text-ivory-400" style={{ left: `${((d.size - d.reclaimable) / max) * 100}%`, width: `${(d.reclaimable / max) * 100}%` }} />
            </span>
            <span className="num w-20 shrink-0 text-right text-ivory-100">{bytes(d.size)}</span>
            <span className="w-full text-[13px] text-ivory-500 sm:w-44">
              {d.type === "Build Cache" ? (
                <button className="link text-[13px]" disabled={!admin.open || clean.isPending} onClick={() => clean.mutate("cache")}>
                  {t("server.disk.cleanCache")}
                </button>
              ) : d.type === "Images" ? (
                <button className="link text-[13px]" disabled={!admin.open || clean.isPending} onClick={() => clean.mutate("images")}>
                  {t("server.disk.cleanImages")}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-ivory-500">{t("server.disk.hint")}</p>
    </section>
  );
}
