import { useQuery } from "@tanstack/react-query";
import type { PortalUptime } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Dialog, Empty, Field, LoadError, SectionTitle, Skeleton } from "../ui";
import { useAdmin } from "./admin";
import { dayClock, useSend } from "./kit";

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
  const [words, setWords] = useState("");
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
            if (words.trim() && first) window.open(first.url, /^https?:/.test(first.url) ? "_blank" : "_self", "noopener");
          }}
        >
          <input className="field min-w-0 flex-1 basis-64 md:max-w-md" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("tower.apps.find")} aria-label={t("tower.apps.find")} />
          <p className="voice text-[17px] text-ivory-300">
            {down ? <span className="text-crimson-400">{t("tower.apps.down", { n: down })}</span> : t("tower.apps.up")}
          </p>
        </form>
      )}
      {q.data.length > 0 && !groups.size && <p className="voice pb-10 text-lg text-ivory-300">{t("tower.log.none")}</p>}
      {[...groups].map(([cat, list], i) => (
        <section key={cat} className="mb-11">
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
          <ul className="shelf">
            {list.map((p) => (
              <li key={p.id} className="shelf-place group" data-off={p.online === false || undefined}>
                <a
                  href={p.url}
                  target={/^https?:/.test(p.url) ? "_blank" : undefined}
                  rel="noopener"
                  className="shelf-thing"
                  title={p.description || p.url.replace(/^\w+:\/\//, "")}
                  onClick={(e) => {
                    // Shift-click: inside Nocturne (works only for apps that allow it).
                    if (e.shiftKey && /^https:/.test(p.url)) (e.preventDefault(), setFrame(p));
                  }}
                >
                  <span className="shelf-icon">
                    <Logo kind="app" name={p.name} hint={p.url} size={60} />
                  </span>
                  <span className="shelf-ledge" aria-hidden="true" />
                  <span className="title mt-3 block truncate text-[16px] text-ivory-50">{p.name}</span>
                  <span className="block truncate text-[13px] text-ivory-400">{p.description || p.url.replace(/^\w+:\/\//, "")}</span>
                  <span className={`num mt-0.5 block text-[13px] ${p.online === false ? "font-semibold text-crimson-400" : "text-ivory-500"}`}>{p.online === false ? t("apps.offline") : p.ms !== null ? `${p.ms} ms` : "\u00a0"}</span>
                  <UptimeStrip u={uptime?.find((u) => u.id === p.id)} />
                </a>
                <button className="absolute -top-1 right-0 grid size-10 place-items-center text-ivory-500 hover:text-ivory-100 disabled:opacity-0 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100" disabled={!admin.open} onClick={() => setForm(p)} aria-label={t("apps.editName", { name: p.name })}>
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
  const [words, setWords] = useState("");
  const q = useQuery({ queryKey: ["audit"], queryFn: () => api<{ at: string; ip: string | null; action: string; detail: string | null }[]>("/api/audit") });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  if (!q.data.length) return <Empty title={t("audit.none")}>{t("audit.lead")}</Empty>;
  return (
    <>
      <p className="mb-5 text-ivory-400">{t("audit.lead")}</p>
      <input className="field mb-4 max-w-sm" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("tower.audit.find")} aria-label={t("tower.audit.find")} />
      <ul>
        {q.data.filter((r) => `${r.action} ${r.detail ?? ""} ${r.ip ?? ""}`.toLowerCase().includes(words.trim().toLowerCase())).map((r, i) => (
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
