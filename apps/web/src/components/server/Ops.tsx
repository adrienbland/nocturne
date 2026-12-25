import { useQuery } from "@tanstack/react-query";
import type { PortalUptime } from "@nocturne/shared";
import { memo, useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { copyText, type MenuEntry } from "../../lib/menu";
import { useMenu } from "../ContextMenu";
import { Dialog, Empty, Field, LoadError, Skeleton } from "../ui";
import { useDigits, useOpened, WindowArt } from "./engine/Facade";
import { useAdmin } from "./admin";
import { Day, Scroll, Stamp } from "./engine/Scroll";
import { clock, useSend } from "./kit";
import { lng, when } from "./engine/lng";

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
const UptimeStrip = memo(function UptimeStrip({ u }: { u?: PortalUptime }) {
  const t = useT();
  if (!u || u.share === null) return null;
  const pc = (v: number) => (v === 1 ? "100" : (Math.floor(v * 1000) / 10).toLocaleString(lng()));
  return (
    <span className="mx-auto mt-2 flex h-3 w-full max-w-28 items-end gap-px" role="img" aria-label={t("watch.uptime", { n: pc(u.share) })} title={t("watch.uptime", { n: pc(u.share) })}>
      {u.days.map((d) => (
        <span
          key={d.date}
          title={d.ok === null ? t("watch.uptimeNone") : t("watch.uptimeDay", { d: when(`${d.date}T12:00:00`, { day: "numeric", month: "short" }), n: pc(d.ok) })}
          className={`h-full flex-1 rounded-[1px] ${d.ok === null ? "bg-ivory-100/[.08]" : d.ok >= 0.995 ? "bg-ivory-300/80" : d.ok >= 0.95 ? "bg-ember-400" : "bg-crimson-500"}`}
        />
      ))}
    </span>
  );
});

export function AppsView() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["portals"], queryFn: () => api<Portal[]>("/api/portals"), refetchInterval: 60_000 });
  const uptime = useQuery({ queryKey: ["uptime"], queryFn: () => api<PortalUptime[]>("/api/server/uptime"), refetchInterval: 180_000 }).data;
  const [form, setForm] = useState<Partial<Portal> | null>(null);
  const [frame, setFrame] = useState<Portal | null>(null);
  const [words, setWords] = useState("");
  const { opened, mark } = useOpened();
  const usual = (q.data ?? []).filter((p) => opened[p.id]).sort((a, b) => opened[b.id]! - opened[a.id]!).slice(0, 6);
  const open = (p: Portal) => (mark(p.id), void window.open(p.url, /^https?:/.test(p.url) ? "_blank" : "_self", "noopener"));
  useDigits((n) => usual[n - 1] && open(usual[n - 1]!));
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
  const seek = words.trim().toLowerCase();
  const down = q.data.filter((p) => p.online === false).length;
  for (const p of q.data) if (`${p.name} ${p.description ?? ""} ${p.category}`.toLowerCase().includes(seek)) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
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
      {q.data.length > 0 && (
        <form
          className="mb-9 flex flex-wrap items-center gap-x-6 gap-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const first = [...groups.values()][0]?.[0];
            if (words.trim() && first) open(first);
          }}
        >
          <input className="field min-w-0 flex-1 basis-64 md:max-w-md" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("tower.apps.find")} aria-label={t("tower.apps.find")} />
          <p className="voice text-[17px] text-ivory-300">
            {down ? <span className="font-semibold text-crimson-400">{t(down === 1 ? "eng.app.down1" : "tower.apps.down", { n: down })}</span> : t("tower.apps.up")}
          </p>
          <button type="button" className="pill-line ml-auto" disabled={!admin.open} onClick={() => setForm({ category: "Apps" })}>
            {t("apps.add")}
          </button>
        </form>
      )}
      {q.data.length > 0 && !groups.size && <p className="voice pb-10 text-lg text-ivory-300">{t("tower.log.none")}</p>}
      {groups.size > 0 && (
        <div className="e-facade night">
          {!seek && usual.length > 0 && (
            <section className="e-storey" style={{ "--n": 9 } as CSSProperties}>
              <div className="e-storey-name">
                <h2 className="title text-[19px] text-ivory-50">{t("eng.app.usual")}</h2>
                <p className="text-[13px] leading-snug text-ivory-300 max-md:hidden">{t("eng.app.keys", { n: usual.length })}</p>
              </div>
              <ul className="e-wins">
                {usual.map((p, i) => (
                  <Window key={p.id} p={p} n={i + 1} onOpen={mark} onFrame={setFrame} onEdit={admin.open ? setForm : undefined} />
                ))}
              </ul>
            </section>
          )}
          {[...groups].map(([cat, list]) => (
            <section key={cat} className="e-storey" style={{ "--n": Math.min(8, list.length) } as CSSProperties}>
              <h2 className="e-storey-name title text-[19px] text-ivory-50">{cat}</h2>
              <ul className="e-wins">
                {list.map((p) => (
                  <Window key={p.id} p={p} u={uptime?.find((u) => u.id === p.id)} onOpen={mark} onFrame={setFrame} onEdit={admin.open ? setForm : undefined} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="mt-5 text-[13px] text-ivory-400 max-md:hidden">{t("apps.shiftHint")}</p>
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

/** One app, one window: pressed, it opens. */
function Window({ p, u, n, onOpen, onFrame, onEdit }: { p: Portal; u?: PortalUptime; n?: number; onOpen: (id: string) => void; onFrame: (p: Portal) => void; onEdit?: (p: Portal) => void }) {
  const t = useT();
  const web = /^https?:/.test(p.url);
  const menu = useMenu(
    (): MenuEntry[] => [
      { label: t("eng.app.open"), icon: "external", run: () => (onOpen(p.id), void window.open(p.url, web ? "_blank" : "_self", "noopener")) },
      ...(/^https:/.test(p.url) ? [{ label: t("eng.app.inside"), icon: "server" as const, run: () => onFrame(p) }] : []),
      { label: t("eng.app.copy"), icon: "link", run: () => void copyText(p.url, t("eng.app.copied")) },
      ...(onEdit ? [{ label: t("eng.app.edit"), icon: "settings" as const, run: () => onEdit(p) }] : []),
    ],
    p.name,
  );
  return (
    <li className="group relative min-w-0" {...menu}>
      <a
        href={p.url}
        target={web ? "_blank" : undefined}
        rel="noopener"
        className="e-window"
        title={p.description || p.url.replace(/^\w+:\/\//, "")}
        onClick={(e) => {
          onOpen(p.id);
          // Shift-click: inside Nocturne (works only for apps that allow it).
          if (e.shiftKey && /^https:/.test(p.url)) (e.preventDefault(), onFrame(p));
        }}
      >
        <span className="relative mx-auto block w-full max-w-28">
          <WindowArt on={p.online} />
          <span className="e-window-logo">
            <Logo kind="app" name={p.name} hint={p.url} size={44} />
          </span>
          {n && <span className="e-window-key max-md:hidden">{n}</span>}
        </span>
        <span className="mt-2 block truncate text-center text-[15px] font-semibold text-ivory-50">{p.name}</span>
        {n ? null : <span className={`num block truncate text-center text-[13px] ${p.online === false ? "font-semibold text-crimson-400" : "text-ivory-300"}`}>{p.online === false ? t("apps.offline") : p.ms !== null ? `${p.ms} ms` : "\u00a0"}</span>}
        <UptimeStrip u={u} />
      </a>
      {onEdit && !n && (
        <button className="absolute -right-1 -top-2 grid size-10 place-items-center text-ivory-300 hover:text-ivory-50 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100" onClick={() => onEdit(p)} aria-label={t("apps.editName", { name: p.name })}>
          <Icon name="more" className="size-5" />
        </button>
      )}
    </li>
  );
}

/* ── Audit log ──────────────────────────────────────────── */

export function AuditView() {
  const t = useT();
  const [no, setNo] = useState(false);
  const [words, setWords] = useState("");
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ at: string; ip: string | null; action: string; detail: string | null }[]>("/api/audit") });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  if (!q.data.length) return <Empty title={t("audit.none")}>{t("audit.lead")}</Empty>;
  const bad = (action: string) => /denied|fail/.test(action);
  const refused = q.data.filter((r) => bad(r.action)).length;
  const list = q.data.filter((r) => (!no || bad(r.action)) && `${r.action} ${r.detail ?? ""} ${r.ip ?? ""}`.toLowerCase().includes(words.trim().toLowerCase()));
  const days = new Map<string, typeof list>();
  for (const r of list) {
    const d = new Date(r.at).toLocaleDateString("sv");
    days.set(d, [...(days.get(d) ?? []), r]);
  }
  return (
    <>
      <p className="mb-5 max-w-prose text-ivory-300">{t("audit.lead")}</p>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <input className="field min-w-0 flex-1 basis-60 md:max-w-sm" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("tower.audit.find")} aria-label={t("tower.audit.find")} />
        {refused > 0 && (
          <button className={no ? "pill-ivory" : "pill-line"} aria-pressed={no} onClick={() => setNo(!no)}>
            {t("eng.audit.refused", { n: refused })}
          </button>
        )}
      </div>
      {!list.length && <p className="voice py-6 text-lg text-ivory-300">{t("tower.log.none")}</p>}
      {list.length > 0 && (
        <Scroll>
          {[...days].map(([day, rows]) => (
            <Day key={day} at={rows[0]!.at}>
              {rows.map((r, i) => (
                <li key={i} className="e-entry" data-bad={bad(r.action) || undefined}>
                  <span className="num text-sm text-ivory-400">{clock(r.at)}</span>
                  <Stamp type={r.action} tone={bad(r.action) ? "error" : "info"} />
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                    <span className={`font-mono text-[13px] ${bad(r.action) ? "font-semibold text-crimson-400" : "text-ivory-50"}`}>{r.action}</span>
                    <span className="min-w-0 max-w-full truncate text-sm text-ivory-200" title={r.detail ?? undefined}>
                      {r.detail}
                    </span>
                    <span className="ml-auto font-mono text-xs text-ivory-400">{r.ip}</span>
                  </span>
                </li>
              ))}
            </Day>
          ))}
        </Scroll>
      )}
    </>
  );
}
