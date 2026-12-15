import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { toast } from "../../lib/menu";
import { useAdmin, bytes } from "./admin";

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

export function GamesView() {
  const t = useT();
  const admin = useAdmin();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ptero"], queryFn: () => api<{ servers: GameServer[] }>("/api/ptero/servers"), refetchInterval: 15_000, retry: false });
  const [console, setConsole] = useState<string | null>(null);
  const power = useMutation({
    mutationFn: ({ id, signal }: { id: string; signal: string }) => api(`/api/ptero/${id}/power`, { body: { signal } }),
    onSuccess: () => setTimeout(() => void qc.invalidateQueries({ queryKey: ["ptero"] }), 1500),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  if (q.isError)
    return (
      <div className="rounded-xl border border-dashed border-ink-700 p-6 text-sm text-ivory-300">
        <p>{(q.error as Error).message.includes("not connected") ? t("games.notConnected") : (q.error as Error).message}</p>
        <Link href="/settings" className="pill-line mt-3 inline-flex h-9 px-3">
          {t("games.connect")}
        </Link>
      </div>
    );
  if (!q.data) return <div className="h-48 animate-pulse rounded-2xl bg-ink-900" />;
  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {q.data.servers.map((s) => {
          const on = s.state === "running";
          const starting = s.state === "starting" || s.state === "stopping";
          return (
            <article key={s.id} className="rounded-xl border border-ink-700 bg-ink-900/60 p-4">
              <header className="flex items-center gap-2">
                <span className={`size-2.5 rounded-full ${on ? "bg-sage-500" : starting ? "animate-pulse bg-ember-400" : "bg-ink-600"}`} />
                <h3 className="title truncate text-lg text-ivory-50">{s.name}</h3>
                <span className="ml-auto text-xs text-ivory-500">{t(`games.state.${s.state}` as never) || s.state}</span>
              </header>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div>
                  <dt className="text-ivory-500">CPU</dt>
                  <dd className="num text-ivory-200">{s.cpu !== null ? `${Math.round(s.cpu)} %` : "—"}</dd>
                </div>
                <div>
                  <dt className="text-ivory-500">RAM</dt>
                  <dd className="num text-ivory-200">
                    {bytes(s.memory)}
                    {s.limits.memory ? <span className="text-ivory-600"> / {bytes(s.limits.memory * 1048576)}</span> : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-ivory-500">{t("games.disk")}</dt>
                  <dd className="num text-ivory-200">{bytes(s.disk)}</dd>
                </div>
              </dl>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {(on ? ["restart", "stop", "kill"] : ["start"]).map((sig) => (
                  <button
                    key={sig}
                    className={`${sig === "start" ? "pill-red" : sig === "kill" ? "pill-ghost text-crimson-300" : "pill-line"} h-8 px-3 text-xs`}
                    disabled={!admin.open || power.isPending}
                    onClick={() => (sig !== "kill" || confirm(t("games.killConfirm", { name: s.name }))) && power.mutate({ id: s.id, signal: sig })}
                  >
                    {t(`games.${sig}` as never)}
                  </button>
                ))}
                <button className="pill-ghost ml-auto h-8 px-3 text-xs" disabled={!admin.open} onClick={() => setConsole(console === s.id ? null : s.id)}>
                  {t("games.console")}
                </button>
              </div>
              {console === s.id && <GameConsole id={s.id} />}
            </article>
          );
        })}
      </div>
      {!admin.open && <p className="mt-4 text-sm text-ivory-500">{t("games.adminHint")}</p>}
    </>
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
    <div className="mt-3">
      <pre ref={box} className="num h-56 overflow-auto rounded-lg bg-[#09080c] p-2 text-[11.5px] leading-snug text-ivory-300">
        {lines.join("\n") || t("games.connecting")}
      </pre>
      <form
        className="mt-2 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!cmd.trim()) return;
          try {
            await api(`/api/ptero/${id}/command`, { body: { command: cmd } });
            setCmd("");
          } catch (err) {
            toast(err instanceof ApiError ? err.message : String(err), { tone: "err" });
          }
        }}
      >
        <input
          className="field num h-8 flex-1 text-xs"
          placeholder={t("games.command")}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          aria-label={t("games.command")}
        />
        <button className="pill-line h-8 px-3 text-xs">{t("games.send")}</button>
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

export function AppsView() {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["portals"], queryFn: () => api<Portal[]>("/api/portals"), refetchInterval: 60_000 });
  const [form, setForm] = useState<Partial<Portal> | null>(null);
  const [frame, setFrame] = useState<Portal | null>(null);
  const save = useMutation({
    mutationFn: (p: Partial<Portal>) => {
      const body = { name: p.name, url: p.url, category: p.category || "Apps", healthUrl: p.healthUrl || "", description: p.description || "" };
      return p.id ? api(`/api/portals/${p.id}`, { method: "PUT", body }) : api("/api/portals", { body });
    },
    onSuccess: () => (setForm(null), void qc.invalidateQueries({ queryKey: ["portals"] })),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  const groups = new Map<string, Portal[]>();
  for (const p of q.data ?? []) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
  if (frame)
    return (
      <div className="flex h-[78vh] flex-col overflow-hidden rounded-xl border border-ink-700">
        <div className="flex items-center gap-2 border-b border-ink-700 bg-ink-900 px-3 py-2 text-sm">
          <button className="pill-ghost h-8 px-3 text-xs" onClick={() => setFrame(null)}>
            ← {t("apps.back")}
          </button>
          <span className="text-ivory-100">{frame.name}</span>
          <a href={frame.url} target="_blank" rel="noopener" className="pill-line ml-auto h-8 px-3 text-xs">
            {t("apps.newTab")}
          </a>
        </div>
        <iframe src={frame.url} title={frame.name} className="min-h-0 flex-1 bg-white" referrerPolicy="no-referrer" />
        <p className="border-t border-ink-700 bg-ink-900 px-3 py-1.5 text-xs text-ivory-500">{t("apps.frameHint")}</p>
      </div>
    );
  return (
    <>
      <div className="mb-5 flex items-center gap-2">
        <p className="text-sm text-ivory-400">{t("apps.lead")}</p>
        <button className="pill-red ml-auto h-9 px-3 text-sm" onClick={() => setForm({ category: "Apps" })}>
          + {t("apps.add")}
        </button>
      </div>
      {form && (
        <form
          className="mb-6 grid gap-3 rounded-xl border border-ink-700 bg-ink-900/60 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(form);
          }}
        >
          {(
            [
              ["name", t("apps.name"), "Jellyfin"],
              ["url", t("apps.url"), "https://… / rustdesk://…"],
              ["category", t("apps.category"), "Médias"],
              ["healthUrl", t("apps.health"), "http://host.docker.internal:8096"],
              ["description", t("apps.desc"), ""],
            ] as const
          ).map(([k, label, ph]) => (
            <label key={k} className="text-xs text-ivory-400">
              {label}
              <input
                className="field mt-1 block w-full text-sm"
                placeholder={ph}
                value={(form[k] as string) ?? ""}
                onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                required={k === "name" || k === "url"}
              />
            </label>
          ))}
          <div className="flex items-end gap-2">
            <button className="pill-red h-9 px-4 text-sm" disabled={save.isPending}>
              {t("apps.save")}
            </button>
            <button type="button" className="pill-ghost h-9 px-3 text-sm" onClick={() => setForm(null)}>
              {t("common.close")}
            </button>
            {form.id && (
              <button
                type="button"
                className="pill-ghost ml-auto h-9 px-3 text-sm text-crimson-300"
                onClick={async () => (
                  await api(`/api/portals/${form.id}`, { method: "DELETE" }),
                  setForm(null),
                  void qc.invalidateQueries({ queryKey: ["portals"] })
                )}
              >
                {t("apps.remove")}
              </button>
            )}
          </div>
        </form>
      )}
      {q.data && !q.data.length && <p className="text-sm text-ivory-500">{t("apps.none")}</p>}
      {[...groups.entries()].map(([cat, list]) => (
        <section key={cat} className="mb-8">
          <h3 className="title mb-3 text-lg text-ivory-50">{cat}</h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {list.map((p) => (
              <article key={p.id} className="group relative rounded-xl border border-ink-700 bg-ink-900/60 p-4 transition-colors hover:border-ivory-400">
                <a
                  href={p.url}
                  target={/^https?:/.test(p.url) ? "_blank" : undefined}
                  rel="noopener"
                  className="block"
                  onClick={(e) => {
                    // Shift-click: inside Nocturne (works only for apps that allow it).
                    if (e.shiftKey && /^https:/.test(p.url)) (e.preventDefault(), setFrame(p));
                  }}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`size-2 shrink-0 rounded-full ${p.online === null ? "bg-ink-600" : p.online ? "bg-sage-500" : "bg-crimson-500"}`}
                      title={p.online === null ? "" : p.online ? t("apps.online") : t("apps.offline")}
                    />
                    <span className="title truncate text-ivory-50">{p.name}</span>
                  </span>
                  <span className="mt-1 block truncate text-xs text-ivory-500">{p.description || p.url.replace(/^\w+:\/\//, "")}</span>
                  <span className="num mt-3 block text-xs text-ivory-400">{p.ms !== null ? `${p.ms} ms` : p.online === false ? t("apps.offline") : " "}</span>
                </a>
                <button
                  className="absolute right-2 top-2 px-1 text-xs text-ivory-500 opacity-0 hover:text-ivory-100 group-hover:opacity-100"
                  onClick={() => setForm(p)}
                  aria-label={t("apps.editName", { name: p.name })}
                >
                  ✎
                </button>
              </article>
            ))}
          </div>
        </section>
      ))}
      <p className="text-xs text-ivory-500">{t("apps.shiftHint")}</p>
    </>
  );
}

/* ── Audit log ──────────────────────────────────────────── */

export function AuditView() {
  const t = useT();
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ at: string; ip: string | null; action: string; detail: string | null }[]>("/api/audit") });
  return (
    <>
      <p className="mb-4 text-sm text-ivory-400">{t("audit.lead")}</p>
      <ul className="divide-y divide-ink-800 border-y border-ink-800 text-sm">
        {(q.data ?? []).map((r, i) => (
          <li key={i} className="flex flex-wrap items-baseline gap-x-4 py-2">
            <span className="num w-36 shrink-0 text-xs text-ivory-500">
              {new Date(r.at).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </span>
            <span className={`num shrink-0 ${/denied/.test(r.action) ? "text-crimson-300" : "text-ivory-200"}`}>{r.action}</span>
            <span className="min-w-0 flex-1 truncate text-ivory-400">{r.detail}</span>
            <span className="num shrink-0 text-xs text-ivory-600">{r.ip}</span>
          </li>
        ))}
        {q.data && !q.data.length && <li className="py-3 text-ivory-500">{t("audit.none")}</li>}
      </ul>
    </>
  );
}
