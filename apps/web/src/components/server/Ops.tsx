import { useQuery } from "@tanstack/react-query";
import type { PortalUptime } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Dialog, Empty, Field, LoadError, SectionTitle, Skeleton, Stat, SwitchRow } from "../ui";
import { bytes, useAdmin } from "./admin";
import { Confirm, dayClock, say, StateDot, useAgo, useSend } from "./kit";

/* ── Game servers (Pterodactyl) ─────────────────────────── */

interface GameServer {
  id: string;
  name: string;
  description: string;
  state: string;
  cpu: number | null;
  memory: number | null;
  disk: number | null;
  uptime: number | null;
  limits: { memory: number; disk: number; cpu: number };
}
interface Watch {
  rules: Record<string, { autoStop: number; backup?: boolean }>;
  seen: Record<string, { players: number | null; max: number | null; names: string[]; emptySince: string | null }>;
}
type Signal = "start" | "stop" | "restart" | "kill";
const GAME_STATE: Record<string, MessageKey> = { running: "games.state.running", offline: "games.state.offline", starting: "games.state.starting", stopping: "games.state.stopping" };

export function GamesView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["ptero"], queryFn: () => api<{ servers: GameServer[] }>("/api/ptero/servers"), refetchInterval: 10_000, retry: false });
  const w = useQuery({ queryKey: ["games-watch"], queryFn: () => api<Watch>("/api/server/games"), refetchInterval: 30_000 }).data;
  const [open, setOpen] = useState<GameServer | null>(null);
  const [kill, setKill] = useState<GameServer | null>(null);
  const power = useSend(({ id, signal }: { id: string; signal: Signal }) => api(`/api/ptero/${id}/power`, { body: { signal } }), ["ptero"], () => void setTimeout(() => void q.refetch(), 1500));
  const rule = useSend(({ id, ...body }: { id: string; autoStop: number; backup: boolean }) => api(`/api/server/games/${id}`, { method: "PUT", body }), ["games-watch"]);
  const [copies, setCopies] = useState<GameServer | null>(null);
  if (q.isError)
    return (
      <Empty
        title={(q.error as Error).message.includes("not connected") ? t("games.notConnected") : (q.error as Error).message}
        action={
          <Link href="/settings" className="pill-red">
            {t("games.connect")}
          </Link>
        }
      />
    );
  if (!q.data) return <Skeleton className="h-64" />;
  return (
    <>
      <ul className="grid gap-5 lg:grid-cols-2">
        {q.data.servers.map((s) => {
          const on = s.state === "running";
          const moving = s.state === "starting" || s.state === "stopping";
          const seen = w?.seen[s.id];
          const stop = w?.rules[s.id]?.autoStop ?? 0;
          return (
            <li key={s.id} className={`${on || moving ? "panel" : "panel-quiet"} p-5`}>
              <header className="flex items-baseline gap-3">
                <h3 className={`title min-w-0 flex-1 truncate text-xl ${on ? "text-ivory-50" : "text-ivory-300"}`}>{s.name}</h3>
                <span className="flex items-center gap-2 text-sm text-ivory-400">
                  <StateDot tone={on ? "on" : moving ? "wait" : "off"} />
                  {GAME_STATE[s.state] ? t(GAME_STATE[s.state]!) : s.state}
                </span>
              </header>
              {on && (
                <>
                  <p className="voice mt-1 text-ivory-300">
                    {seen && seen.players !== null && (seen.players ? `${t("server.g.players", { n: `${seen.players}/${seen.max}` })}${seen.names.length ? ` : ${seen.names.join(", ")}` : ""}` : t("server.g.empty", { t: ago(seen.emptySince) || "0 min" }))}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
                    <Stat size="sm" value={s.cpu === null ? "–" : Math.round(s.cpu)} unit="%" label={t("server.g.cpu")} />
                    <Stat size="sm" value={bytes(s.memory)} unit={s.limits.memory ? `/ ${bytes(s.limits.memory * 1048576)}` : undefined} label={t("server.g.mem")} />
                    <Stat size="sm" value={bytes(s.disk)} label={t("server.g.disk")} />
                  </div>
                </>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {on || moving ? (
                  <>
                    <button className="pill-line" disabled={!admin.open || power.isPending || moving} onClick={() => power.mutate({ id: s.id, signal: "restart" })}>
                      {t("games.restart")}
                    </button>
                    <button className="pill-line" disabled={!admin.open || power.isPending || s.state === "stopping"} onClick={() => power.mutate({ id: s.id, signal: "stop" })}>
                      {t("games.stop")}
                    </button>
                    {moving && (
                      <button className="pill-ghost text-crimson-400" disabled={!admin.open || power.isPending} onClick={() => setKill(s)}>
                        {t("games.kill")}
                      </button>
                    )}
                  </>
                ) : (
                  <button className="pill-red" disabled={!admin.open || power.isPending} onClick={() => power.mutate({ id: s.id, signal: "start" })}>
                    <Icon name="play" className="size-4" /> {t("games.start")}
                  </button>
                )}
                <button className="pill-ghost" disabled={!admin.open} onClick={() => setOpen(s)}>
                  {t("games.console")}
                </button>
                <button className="pill-ghost" onClick={() => setCopies(s)}>
                  {t("watch.g.copies")}
                </button>
                <label className="ml-auto flex items-center gap-2 text-sm text-ivory-400">
                  {t("server.g.auto")}
                  <select className="field w-auto pr-8" value={stop} disabled={!admin.open} onChange={(e) => rule.mutate({ id: s.id, autoStop: Number(e.target.value), backup: w?.rules[s.id]?.backup ?? false })}>
                    {[...new Set([0, 10, 20, 30, 60, stop])]
                      .sort((a, b) => a - b)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n ? t("server.g.after", { n }) : t("server.g.never")}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 max-w-[64ch] text-[13px] leading-relaxed text-ivory-500">{t("server.g.hint")}</p>
      {open && (
        <Dialog wide title={open.name} onClose={() => setOpen(null)}>
          <GameConsole id={open.id} />
        </Dialog>
      )}
      {copies && <Copies server={copies} rule={w?.rules[copies.id]} canEdit={admin.open} onRule={(r) => rule.mutate({ id: copies.id, ...r })} onClose={() => setCopies(null)} />}
      {kill && (
        <Confirm title={t("games.kill")} action={t("games.kill")} onYes={() => power.mutate({ id: kill.id, signal: "kill" })} onClose={() => setKill(null)}>
          <p>{t("games.killConfirm", { name: kill.name })}</p>
        </Confirm>
      )}
    </>
  );
}

/** The copies of a game's world, kept by the panel. */
function Copies({ server, rule, canEdit, onRule, onClose }: { server: GameServer; rule?: { autoStop: number; backup?: boolean }; canEdit: boolean; onRule: (r: { autoStop: number; backup: boolean }) => void; onClose: () => void }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["game-copies", server.id],
    queryFn: () => api<{ limit: number; items: { id: string; name: string; bytes: number; locked: boolean; ok: boolean | null; at: string }[] }>(`/api/server/games/${server.id}/backups`),
    refetchInterval: (x) => (x.state.data?.items.some((b) => b.ok === null) ? 3000 : false),
    retry: false,
  });
  const now = useSend(() => api(`/api/server/games/${server.id}/backups`, { method: "POST" }), ["game-copies"], () => void toast(t("watch.g.copyStarted"), { tone: "ok" }));
  return (
    <Dialog
      title={t("watch.g.copies")}
      onClose={onClose}
      footer={
        <button className="pill-red ml-auto block" disabled={!canEdit || now.isPending || !q.data?.limit} onClick={() => now.mutate()}>
          {t("watch.g.copyNow")}
        </button>
      }
    >
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-32" />
      ) : (
        <>
          <p className="mb-3 text-sm leading-relaxed text-ivory-400">{q.data.limit ? t("watch.g.limit", { n: q.data.limit }) : t("watch.g.noLimit")}</p>
          {q.data.limit > 0 && <SwitchRow label={t("watch.g.onStop")} checked={!!rule?.backup} disabled={!canEdit} onChange={(backup) => onRule({ autoStop: rule?.autoStop ?? 0, backup })} />}
          <ul className="mt-2">
            {[...q.data.items]
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((b) => (
                <li key={b.id} className="row num flex min-h-11 items-center gap-4 text-sm">
                  <span className="flex-1 text-ivory-100">{dayClock(b.at)}</span>
                  <span className={b.ok === false ? "text-crimson-400" : "text-ivory-400"}>{b.ok === null ? t("watch.g.making") : b.ok ? bytes(b.bytes) : t("watch.g.failed")}</span>
                  {b.locked && <span className="text-ivory-500">{t("watch.g.locked")}</span>}
                </li>
              ))}
          </ul>
          {!q.data.items.length && q.data.limit > 0 && <p className="py-3 text-sm text-ivory-400">{t("watch.g.noCopy")}</p>}
        </>
      )}
    </Dialog>
  );
}

function GameConsole({ id }: { id: string }) {
  const t = useT();
  const [lines, setLines] = useState<string[]>([]);
  const [cmd, setCmd] = useState("");
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ptero/${id}/console`);
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as { line?: string };
      // Colour codes stripped: plain text here.
      if (m.line !== undefined) setLines((l) => [...l.slice(-400), m.line!.replace(/\x1b\[[0-9;]*m/g, "")]);
    };
    return () => ws.close();
  }, [id]);
  useEffect(() => box.current?.scrollTo(0, box.current.scrollHeight), [lines]);
  return (
    <div>
      <pre ref={box} className="scrollbar-thin h-[50vh] overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ivory-300">
        {lines.join("\n") || t("games.connecting")}
      </pre>
      <form
        className="mt-4 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!cmd.trim()) return;
          try {
            await api(`/api/ptero/${id}/command`, { body: { command: cmd } });
            setCmd("");
          } catch (err) {
            say(err);
          }
        }}
      >
        <input
          className="field flex-1 font-mono"
          placeholder={t("games.command")}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          aria-label={t("games.command")}
        />
        <button className="pill-red">{t("games.send")}</button>
      </form>
    </div>
  );
}

/* ── App portals ────────────────────────────────────────── */

interface Portal {
  id: string;
  name: string;
  url: string;
  category: string;
  healthUrl?: string;
  description?: string;
  online: boolean | null;
  ms: number | null;
}
const FIELDS: [keyof Portal, MessageKey, string][] = [
  ["name", "apps.name", "Jellyfin"],
  ["url", "apps.url", "https://… / rustdesk://…"],
  ["category", "apps.category", "Médias"],
  ["healthUrl", "apps.health", "http://host.docker.internal:8096"],
  ["description", "apps.desc", ""],
];

/** Thirty days in thirty strokes: whole when it always answered, crimson where it did not. */
function UptimeStrip({ u }: { u?: PortalUptime }) {
  const t = useT();
  if (!u || u.share === null) return null;
  const pc = (v: number) => (v === 1 ? "100" : (Math.floor(v * 1000) / 10).toLocaleString());
  return (
    <span className="mt-2.5 flex h-4 items-end gap-[2px]" role="img" aria-label={t("watch.uptime", { n: pc(u.share) })} title={t("watch.uptime", { n: pc(u.share) })}>
      {u.days.map((d) => (
        <span
          key={d.date}
          title={d.ok === null ? t("watch.uptimeNone") : t("watch.uptimeDay", { d: new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }), n: pc(d.ok) })}
          className={`h-full flex-1 rounded-[1px] ${d.ok === null ? "bg-ivory-100/[.08]" : d.ok >= 0.995 ? "bg-ivory-300/80" : d.ok >= 0.95 ? "bg-ember-400" : "bg-crimson-500"}`}
        />
      ))}
    </span>
  );
}

export function AppsView() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["portals"], queryFn: () => api<Portal[]>("/api/portals"), refetchInterval: 60_000 });
  const uptime = useQuery({ queryKey: ["uptime"], queryFn: () => api<PortalUptime[]>("/api/server/uptime"), refetchInterval: 180_000 }).data;
  const [form, setForm] = useState<Partial<Portal> | null>(null);
  const [frame, setFrame] = useState<Portal | null>(null);
  const save = useSend(
    (p: Partial<Portal>) => {
      const body = { name: p.name, url: p.url, category: p.category || "Apps", healthUrl: p.healthUrl || "", description: p.description || "" };
      return p.id ? api(`/api/portals/${p.id}`, { method: "PUT", body }) : api("/api/portals", { body });
    },
    ["portals"],
    () => setForm(null),
  );
  const drop = useSend((id: string) => api(`/api/portals/${id}`, { method: "DELETE" }), ["portals"], () => setForm(null));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const groups = new Map<string, Portal[]>();
  for (const p of q.data) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  if (frame)
    return (
      <div className="panel flex h-[78vh] flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-3 py-2">
          <button className="pill-ghost" onClick={() => setFrame(null)}>
            <Icon name="back" className="size-4" /> {t("apps.back")}
          </button>
          <span className="title text-ivory-50">{frame.name}</span>
          <a href={frame.url} target="_blank" rel="noopener" className="pill-line ml-auto">
            {t("apps.newTab")}
          </a>
        </div>
        <iframe src={frame.url} title={frame.name} className="min-h-0 flex-1 bg-white" referrerPolicy="no-referrer" />
        <p className="px-4 py-2 text-xs text-ivory-500">{t("apps.frameHint")}</p>
      </div>
    );
  return (
    <>
      {!q.data.length && (
        <Empty
          title={t("apps.none")}
          action={
            <button className="pill-red" disabled={!admin.open} onClick={() => setForm({ category: "Apps" })}>
              {t("apps.add")}
            </button>
          }
        />
      )}
      {[...groups].map(([cat, list], i) => (
        <section key={cat} className="mb-10">
          <SectionTitle
            action={
              i === 0 && (
                <button className="pill-line" disabled={!admin.open} onClick={() => setForm({ category: "Apps" })}>
                  {t("apps.add")}
                </button>
              )
            }
          >
            {cat}
          </SectionTitle>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.map((p) => (
              <li key={p.id} className={`relative ${p.online === false ? "panel-quiet" : "panel"} transition-transform hover:-translate-y-0.5`}>
                <a
                  href={p.url}
                  target={/^https?:/.test(p.url) ? "_blank" : undefined}
                  rel="noopener"
                  className="block p-4 pr-12"
                  onClick={(e) => {
                    // Shift-click: inside Nocturne (works only for apps that allow it).
                    if (e.shiftKey && /^https:/.test(p.url)) (e.preventDefault(), setFrame(p));
                  }}
                >
                  <span className="flex items-center gap-3">
                    <Logo kind="app" name={p.name} hint={p.url} size={32} />
                    <span className="title min-w-0 flex-1 truncate text-[17px] text-ivory-50">{p.name}</span>
                  </span>
                  <span className="mt-1 block truncate text-[13px] text-ivory-400">{p.description || p.url.replace(/^\w+:\/\//, "")}</span>
                  <span className={`num mt-3 block text-[13px] ${p.online === false ? "text-crimson-400" : "text-ivory-500"}`}>{p.online === false ? t("apps.offline") : p.ms !== null ? `${p.ms} ms` : "\u00a0"}</span>
                  <UptimeStrip u={uptime?.find((u) => u.id === p.id)} />
                </a>
                <button className="absolute right-1 top-1 grid size-10 place-items-center text-ivory-500 hover:text-ivory-100 disabled:opacity-30" disabled={!admin.open} onClick={() => setForm(p)} aria-label={t("apps.editName", { name: p.name })}>
                  <Icon name="more" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-[13px] text-ivory-500">{t("apps.shiftHint")}</p>
      {form && (
        <Dialog
          title={form.id ? t("apps.editName", { name: form.name ?? "" }) : t("apps.add")}
          onClose={() => setForm(null)}
          footer={
            <div className="flex gap-2">
              {form.id && (
                <button className="pill-ghost text-crimson-400" onClick={() => drop.mutate(form.id!)}>
                  {t("apps.remove")}
                </button>
              )}
              <button form="portal" className="pill-red ml-auto" disabled={save.isPending}>
                {t("apps.save")}
              </button>
            </div>
          }
        >
          {form.id && form.name && <Logo kind="app" name={form.name} hint={form.url} size={48} pick className="mb-4 block" />}
          <form id="portal" className="space-y-4" onSubmit={(e) => (e.preventDefault(), save.mutate(form))}>
            {FIELDS.map(([k, label, ph]) => (
              <Field key={k} label={t(label)}>
                <input className="field" placeholder={ph} value={(form[k] as string) ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} required={k === "name" || k === "url"} />
              </Field>
            ))}
          </form>
        </Dialog>
      )}
    </>
  );
}

/* ── Audit log ──────────────────────────────────────────── */

export function AuditView() {
  const t = useT();
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ at: string; ip: string | null; action: string; detail: string | null }[]>("/api/audit") });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  if (!q.data.length) return <Empty title={t("audit.none")}>{t("audit.lead")}</Empty>;
  return (
    <>
      <p className="mb-5 text-ivory-400">{t("audit.lead")}</p>
      <ul>
        {q.data.map((r, i) => (
          <li key={i} className="row flex flex-wrap items-baseline gap-x-5 gap-y-0.5 py-2.5">
            <span className="num w-40 shrink-0 text-sm text-ivory-500">{dayClock(r.at)}</span>
            <span className={`shrink-0 font-mono text-[13px] ${/denied|fail/.test(r.action) ? "text-crimson-400" : "text-ivory-100"}`}>{r.action}</span>
            <span className="min-w-0 flex-1 basis-40 truncate text-sm text-ivory-400" title={r.detail ?? undefined}>
              {r.detail}
            </span>
            <span className="shrink-0 font-mono text-xs text-ivory-600">{r.ip}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
