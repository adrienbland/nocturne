import type { InboxItem, LibraryFileKind, LibraryLink, LibraryOverview, LibraryUnit } from "@nocturne/shared";
import { Link } from "wouter";
import { getPrefs } from "../lib/prefs";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../i18n";
import { api, ApiError } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { dragProps, droppedFiles, hasFiles } from "../lib/dnd";
import { useMenu } from "./ContextMenu";
import { useLibraryOps } from "./LibraryMenus";
import { toast } from "../lib/menu";
import { actions, uploadFiles, useAction, useInbox, type UploadResult } from "../lib/queries";
import { Icon } from "./Icon";
import { Sheet } from "./Overlay";
import { FileView, type ViewerTarget } from "./Viewer";

export const KINDS: LibraryFileKind[] = ["subject", "aller", "return", "workshop", "past_exam", "slides", "document", "notebook", "code", "image", "data", "archive", "other"];
export const sizeLabel = (b: number) => (b < 1024 ? `${b} o` : b < 1_048_576 ? `${Math.round(b / 1024)} Ko` : `${(b / 1_048_576).toFixed(1)} Mo`);

/* ── Upload: drop anywhere on the page, paste, or pick files / a folder ── */

/**
 * Whole-page drop target + paste (Ctrl+V a screenshot or files) + progress.
 * `unit` files straight into that unit; without it, files go to the inbox.
 * Zips (OneDrive, Teams, Moodle downloads) are unpacked by the server; dropped folders keep their paths as hints.
 */
export function useUploader(unit?: string) {
  const qc = useQueryClient();
  const t = useT();
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const send = async (files: File[], to = unit) => {
    if (!files.length) return;
    setMessage(null);
    setProgress(0);
    try {
      const res: UploadResult = await uploadFiles(files, { unit: to, onProgress: setProgress });
      const text = [to ? t("import.filedN", { n: res.filed.length }) : t("import.inboxN", { n: res.inbox.length }), res.skipped ? t("import.skipped", { n: res.skipped }) : ""]
        .filter(Boolean)
        .join(" ");
      setMessage({ tone: "ok", text });
      toast(text);
      await qc.invalidateQueries({ queryKey: ["library"] });
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof ApiError && e.status !== 0 ? e.message : t("common.error") });
    } finally {
      setProgress(null);
    }
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    };
    const end = () => {
      depth.current = 0;
      setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return end();
      e.preventDefault();
      end();
      if (e.dataTransfer) void droppedFiles(e.dataTransfer).then((f) => sendRef.current(f));
    };
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      // Screenshots arrive as "image.png": give them a dated name.
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "h");
      void sendRef.current(files.map((f) => (/^image\.(png|jpe?g|gif|webp)$/i.test(f.name) ? new File([f], `Capture ${stamp}.${f.name.split(".").pop()}`, { type: f.type }) : f)));
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("dragend", end);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("dragend", end);
      window.removeEventListener("paste", paste);
    };
  }, []);

  return { send, progress, message, dragging, clearMessage: () => setMessage(null) };
}

/** A frame around the page while files hover it: the page stays visible so a unit can be aimed at. */
export function DropOverlay({ show, label }: { show: boolean; label: string }) {
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      <div className="absolute inset-2 rounded-2xl border-2 border-dashed border-crimson-500/80" />
      <div className="absolute inset-x-0 bottom-24 flex justify-center md:bottom-8">
        <p className="flex items-center gap-3 rounded-full bg-crimson-600 px-5 py-2.5 text-sm text-white shadow-2xl shadow-black/50">
          <Icon name="download" className="size-4" />
          {label}
        </p>
      </div>
    </div>
  );
}

/** "Ajouter des fichiers" + "Un dossier" (keeps sub-folders as hints). */
export function AddFilesButton({ onFiles, label, primary }: { onFiles: (f: File[]) => void; label: string; primary?: boolean }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <button className={primary ? "pill-red" : "pill-line"} onClick={() => input.current?.click()}>
        <Icon name="download" className="size-4 rotate-180" />
        {label}
      </button>
      <button className="pill-ghost px-3 text-sm" onClick={() => folder.current?.click()} title={t("import.folderHint")}>
        {t("import.folder")}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        ref={folder}
        type="file"
        hidden
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []).filter((f) => !/^(\.|~\$)|^(Thumbs\.db|desktop\.ini)$/i.test(f.name)));
          e.target.value = "";
        }}
      />
    </span>
  );
}

export function UploadStatus({ progress, message, onDismiss }: { progress: number | null; message: { tone: "ok" | "err"; text: string } | null; onDismiss: () => void }) {
  const t = useT();
  if (progress !== null)
    return (
      <div className="mb-6 rounded-xl border border-ink-700 bg-ink-900 px-4 py-3" role="status">
        <div className="mb-2 flex justify-between text-sm">
          <span className="text-ivory-200">{progress < 1 ? t("import.sending") : t("import.reading")}</span>
          <span className="num text-ivory-400">{Math.round(progress * 100)} %</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-ink-800">
          <div className="h-full bg-crimson-500 transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      </div>
    );
  if (!message) return null;
  return (
    <div
      role="status"
      className={`mb-6 flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-sm ${
        message.tone === "ok" ? "border-ink-700 bg-ink-900 text-ivory-200" : "border-crimson-700 bg-crimson-950/50 text-ivory-100"
      }`}
    >
      <span>{message.text}</span>
      <button className="pill-ghost h-8" onClick={onDismiss}>
        {t("common.close")}
      </button>
    </div>
  );
}

/* ── Inbox ("À ranger") ───────────────────────────────────────── */

const unitKey = (g: number | null, u: number | null) => `${g ?? ""}:${u ?? ""}`;

export function InboxSection({ library }: { library: LibraryOverview }) {
  const t = useT();
  const inbox = useInbox();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const items = inbox.data ?? [];
  if (!items.length) return null;
  const confident = items.filter((i) => i.suggestion?.confidence === "high" && i.suggestion.unit !== null).length;
  const fileAll = async () => {
    setBusy(true);
    try {
      await api("/api/library/inbox/file-confident", { method: "POST" });
    } finally {
      setBusy(false);
      await qc.invalidateQueries({ queryKey: ["library"] });
    }
  };
  return (
    <section className="mb-14" aria-labelledby="inbox-title">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="inbox-title" className="title text-[1.35rem] text-ivory-50">
          {t("import.inbox")} <span className="num text-base text-crimson-400">{items.length}</span>
        </h2>
        {confident > 0 && (
          <button className="pill-ivory" onClick={fileAll} disabled={busy}>
            {t("import.fileAll", { n: confident })}
          </button>
        )}
      </div>
      <ul className="grid gap-3 xl:grid-cols-2">
        {items.map((i) => (
          <InboxCard key={i.id} item={i} library={library} />
        ))}
      </ul>
    </section>
  );
}

function InboxCard({ item, library }: { item: InboxItem; library: LibraryOverview }) {
  const t = useT();
  const qc = useQueryClient();
  const s = item.suggestion;
  const units = library.groups.flatMap((g) =>
    g.units.map((u) => ({ key: unitKey(u.group, u.number), label: `${g.label ? `${g.label} · ` : ""}${u.number === null ? t("courses.general") : `${u.label}${u.title ? ` — ${u.title}` : ""}`}` }))
  );
  const suggestedKey = s && (s.group !== null || s.unit !== null) ? unitKey(s.group, s.unit) : "";
  const [target, setTarget] = useState(suggestedKey && units.some((u) => u.key === suggestedKey) ? suggestedKey : suggestedKey ? "new" : "");
  const [newGroup, setNewGroup] = useState(String(s?.group ?? library.groups.find((g) => g.number !== null)?.number ?? 1));
  const [newUnit, setNewUnit] = useState(String(s?.unit ?? ""));
  const [kind, setKind] = useState<LibraryFileKind>(s?.kind ?? "document");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosen = (): { group: number | null; unit: number | null } | null => {
    if (target === "new") {
      const g = Number(newGroup);
      const u = Number(newUnit);
      return Number.isInteger(g) && g >= 0 && Number.isInteger(u) && u > 0 ? { group: g, unit: u } : null;
    }
    if (!target) return null;
    const [g, u] = target.split(":");
    return { group: g ? Number(g) : null, unit: u ? Number(u) : null };
  };
  const dest = chosen();

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["library"] });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  const ops = useLibraryOps();
  const menu = useMenu(() => ops.inboxMenu(item, item.preview !== "none" ? () => setPreview(true) : undefined), item.name);
  const conf: Record<string, MessageKey> = { high: "import.conf.high", medium: "import.conf.medium", low: "import.conf.low" };
  const viewer: ViewerTarget = { root: "inbox", path: `${item.id}/${item.name}`, name: item.name, preview: item.preview };

  return (
    <li className="panel flex cursor-grab flex-col gap-3 p-4 active:cursor-grabbing" {...menu} {...dragProps({ t: "inbox", id: item.id, name: item.name })} title={t("ops.dragHint")}>
      <div className="flex items-start gap-3">
        <Icon name="file" className="mt-0.5 size-5 shrink-0 text-ivory-500" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] leading-snug text-ivory-50">{item.name}</p>
          <p className="num mt-0.5 text-[11px] text-ivory-500">
            {sizeLabel(item.size)} · {fmtAgo(item.createdAt)}
            {item.links.length > 0 && ` · ${t("import.links", { n: item.links.length })}`}
          </p>
        </div>
        {s && (
          <span
            title={t(`import.reason.${s.reason}` as MessageKey)}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${
              s.confidence === "high" ? "bg-crimson-500 text-white" : s.confidence === "medium" ? "border border-crimson-700 text-crimson-300" : "border border-ink-600 text-ivory-400"
            }`}
          >
            {t(conf[s.confidence]!)}
          </span>
        )}
      </div>

      {item.excerpt && <p className="line-clamp-2 text-[13px] leading-relaxed text-ivory-400">{item.excerpt}</p>}

      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <select className="field" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t("import.where")}>
          <option value="">{t("import.where")}</option>
          {units.map((u) => (
            <option key={u.key} value={u.key}>
              {u.label}
            </option>
          ))}
          <option value="new">{t("import.newUnit")}</option>
        </select>
        <select className="field sm:w-44" value={kind} onChange={(e) => setKind(e.target.value as LibraryFileKind)} aria-label={t("import.kind")}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`courses.kind.${k}` as MessageKey)}
            </option>
          ))}
        </select>
      </div>
      {target === "new" && (
        <div className="flex items-center gap-2 text-sm text-ivory-300">
          <span>{t("import.group")}</span>
          <input className="field num w-16" inputMode="numeric" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} aria-label={t("import.group")} />
          <span>{library.unitWord}</span>
          <input className="field num w-16" inputMode="numeric" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} aria-label={library.unitWord} />
        </div>
      )}
      {error && <p className="text-sm text-crimson-300">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button
          className="pill-red"
          disabled={!dest || busy}
          onClick={() => void act(() => api(`/api/library/inbox/${item.id}/file`, { body: { ...dest!, kind } }))}
        >
          {t("import.file")}
        </button>
        {item.preview !== "none" && (
          <button className="pill-ghost" onClick={() => setPreview(true)}>
            {t("courses.open")}
          </button>
        )}
        <button className="pill-ghost ml-auto text-ivory-400" disabled={busy} onClick={() => void act(() => api(`/api/library/inbox/${item.id}`, { method: "DELETE" }))}>
          <Icon name="trash" className="size-4" />
          {t("common.delete")}
        </button>
      </div>

      {preview && (
        <Sheet title={item.name} onClose={() => setPreview(false)} wide>
          <div className="scrollbar-thin -mx-5 max-h-[70vh] overflow-y-auto sm:-mx-6">
            <FileView target={viewer} />
          </div>
        </Sheet>
      )}
    </li>
  );
}

/* ── Links found in documents ──────────────────────────────────── */

function prettyUrl(url: string) {
  try {
    const u = new URL(url);
    const tail = decodeURIComponent(u.pathname.split("/").filter(Boolean).slice(-1)[0] ?? "");
    return `${u.hostname.replace(/^www\./, "")}${tail ? ` › ${tail}` : ""}`;
  } catch {
    return url;
  }
}

export function LinksPanel({ unitId, links }: { unitId: string; links: LibraryLink[] }) {
  const t = useT();
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["library", "unit", unitId] });
  const add = async () => {
    if (!/^https?:\/\//.test(url.trim())) return;
    await api(`/api/library/units/${unitId}/links`, { body: { url: url.trim() } });
    setUrl("");
    setAdding(false);
    await refresh();
  };
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-xs font-medium text-ivory-500">{t("courses.links")}</h2>
        <button className="text-xs text-ivory-500 hover:text-ivory-200" onClick={() => setAdding((v) => !v)}>
          {adding ? t("common.cancel") : t("common.add")}
        </button>
      </div>
      {adding && (
        <form
          className="mb-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input className="field" type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus />
          <button className="pill-line shrink-0">{t("common.add")}</button>
        </form>
      )}
      {!links.length && !adding && <p className="px-2 text-[13px] leading-relaxed text-ivory-500">{t("courses.noLinks")}</p>}
      <ul className="-mx-2">
        {links.map((l) => (
          <li key={l.id} className="group flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-ink-900">
            <Icon name="link" className="mt-0.5 size-[18px] shrink-0 text-ivory-500" />
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1">
              <span className="block break-words text-[14px] leading-snug text-ivory-200 group-hover:text-white">{l.label || prettyUrl(l.url)}</span>
              <span className="num mt-0.5 block truncate text-[11px] text-ivory-500">{l.label ? prettyUrl(l.url) : l.sourcePath?.split("/").pop() ?? ""}</span>
            </a>
            <button
              className="shrink-0 text-ivory-600 opacity-0 transition-opacity hover:text-crimson-400 focus:opacity-100 group-hover:opacity-100"
              aria-label={t("common.delete")}
              onClick={() => void api(`/api/library/links/${l.id}`, { method: "DELETE" }).then(refresh)}
            >
              <Icon name="trash" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Reassigns the type of a filed course file (Sujet, Retour…). */
export function KindPicker({ path, kind, onChanged }: { path: string; kind: LibraryFileKind; onChanged: () => void }) {
  const t = useT();
  return (
    <select
      className="field h-8 w-auto py-0 pr-8 text-xs"
      value={kind}
      aria-label={t("import.kind")}
      onChange={(e) => void api("/api/library/file-kind", { method: "PUT", body: { path, kind: e.target.value } }).then(onChanged)}
    >
      {KINDS.map((k) => (
        <option key={k} value={k}>
          {t(`courses.kind.${k}` as MessageKey)}
        </option>
      ))}
    </select>
  );
}

export function Meta({ children }: { children: ReactNode }) {
  return <span className="num text-[11px] text-ivory-500">{children}</span>;
}

/* ── Unit schedule: aller / retour, deliverables, exams ───────── */

const dayFmt = (d: string) => new Intl.DateTimeFormat(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short" }).format(new Date(d.length === 10 ? `${d}T00:00:00` : d));
const daysTo = (d: string) => {
  const a = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  a.setHours(0, 0, 0, 0);
  const b = new Date();
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
};

export function UnitSchedule({ unit }: { unit: LibraryUnit }) {
  const t = useT();
  const qc = useQueryClient();
  const [editDates, setEditDates] = useState(false);
  const [startsOn, setStartsOn] = useState(unit.dates.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(unit.dates.endsOn ?? "");
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(unit.dates.endsOn ?? "");
  const [dueTime, setDueTime] = useState("23:59");
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["library"] }), qc.invalidateQueries({ queryKey: ["timeline"] }), qc.invalidateQueries({ queryKey: ["deadlines"] })]);
  const toggle = useAction((id: string) => actions.toggleDeadline(id));

  const saveDates = async () => {
    try {
      await api(`/api/library/units/${unit.id}/dates`, { method: "PUT", body: { startsOn: startsOn || null, endsOn: endsOn || null } });
      setErr(null);
      setEditDates(false);
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const addDeliverable = async () => {
    if (!title.trim() || !due) return;
    await api("/api/deadlines", { body: { title: title.trim(), category: "academic", dueAt: new Date(`${due}T${dueTime || "23:59"}`).toISOString(), unitId: unit.id } });
    setTitle("");
    setAdding(false);
    await refresh();
  };

  const { startsOn: s, endsOn: e } = unit.dates;
  const items = [
    ...unit.exams.map((x) => ({ id: x.id, title: x.title, at: x.startsAt, done: daysTo(x.startsAt) < 0, exam: true })),
    ...unit.deadlines.map((d) => ({ id: d.id, title: d.title, at: d.dueAt, done: d.completed, exam: false })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-xs font-medium text-ivory-500">{t("unit.schedule")}</h2>
        <button className="text-xs text-ivory-500 hover:text-ivory-200" onClick={() => setEditDates((v) => !v)}>
          {editDates ? t("common.cancel") : s || e ? t("common.edit") : t("unit.setDates")}
        </button>
      </div>

      {editDates ? (
        <form className="mb-3 space-y-2" onSubmit={(ev) => { ev.preventDefault(); void saveDates(); }}>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-ivory-500">{t("unit.aller")}<input type="date" className="field num mt-1 h-9" value={startsOn} onChange={(ev) => setStartsOn(ev.target.value)} /></label>
            <label className="text-[11px] text-ivory-500">{t("unit.retour")}<input type="date" className="field num mt-1 h-9" value={endsOn} onChange={(ev) => setEndsOn(ev.target.value)} /></label>
          </div>
          {err && <p className="text-xs text-crimson-300">{err}</p>}
          <button className="pill-line h-8 text-xs">{t("common.save")}</button>
        </form>
      ) : s || e ? (
        <div className="mb-3 flex items-stretch gap-2 px-0.5">
          <DatePill label={t("unit.aller")} date={s} />
          <span aria-hidden="true" className="self-center text-ivory-600">→</span>
          <DatePill label={t("unit.retour")} date={e} />
        </div>
      ) : null}

      <ul className="-mx-2">
        {items.map((i) => {
          const n = daysTo(i.at);
          return (
            <li key={i.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-ink-900">
              {i.exam ? (
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-crimson-500 text-[10px] font-bold text-white" aria-hidden="true">!</span>
              ) : (
                <button className="grid size-6 shrink-0 place-items-center" onClick={() => toggle.mutate(i.id, { onSuccess: () => void refresh() })} aria-label={i.title} aria-pressed={i.done}>
                  <span className={`size-2.5 rotate-45 ${i.done ? "border border-ivory-500" : "bg-ivory-100"}`} />
                </button>
              )}
              {i.exam ? (
                <Link href={`/exams#${i.id}`} className="min-w-0 flex-1 truncate text-[14px] text-ivory-100 hover:text-white">{i.title}</Link>
              ) : (
                <span className={`min-w-0 flex-1 truncate text-[14px] ${i.done ? "text-ivory-500 line-through decoration-ink-600" : "text-ivory-200"}`}>{i.title}</span>
              )}
              <span className={`num shrink-0 text-[11px] ${!i.done && n >= 0 && n <= 3 ? "text-crimson-300" : "text-ivory-500"}`} title={dayFmt(i.at)}>
                {n === 0 ? t("timeline.d0") : n > 0 ? t("timeline.dIn", { n }) : dayFmt(i.at)}
              </span>
            </li>
          );
        })}
      </ul>

      {adding ? (
        <form className="mt-2 space-y-2" onSubmit={(ev) => { ev.preventDefault(); void addDeliverable(); }}>
          <input className="field h-9" placeholder={t("unit.deliverablePh")} value={title} onChange={(ev) => setTitle(ev.target.value)} autoFocus maxLength={200} />
          <div className="flex gap-2">
            <input type="date" className="field num h-9" value={due} onChange={(ev) => setDue(ev.target.value)} required />
            <input type="time" className="field num h-9 w-28" value={dueTime} onChange={(ev) => setDueTime(ev.target.value)} />
          </div>
          <div className="flex gap-2">
            <button className="pill-line h-8 text-xs">{t("common.add")}</button>
            <button type="button" className="pill-ghost h-8 text-xs" onClick={() => setAdding(false)}>{t("common.cancel")}</button>
          </div>
        </form>
      ) : (
        <button className="mt-1 text-xs text-ivory-500 hover:text-ivory-200" onClick={() => setAdding(true)}>+ {t("unit.addDeliverable")}</button>
      )}
    </div>
  );
}

function DatePill({ label, date }: { label: string; date: string | null }) {
  return (
    <div className="min-w-0 flex-1 rounded-lg border border-ink-700 px-2.5 py-1.5">
      <span className="block text-[10.5px] text-ivory-500">{label}</span>
      <span className="block truncate text-[13px] capitalize-first text-ivory-100">{date ? dayFmt(date) : "—"}</span>
    </div>
  );
}
