import { MasteryChip, RevisionPanel, useMasteries } from "../components/Revision";
import type { LibraryFile, LibraryFileKind, LibraryGroup, LibraryNote, LibraryOverview, LibrarySearchHit, LibraryUnitSummary } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Icon } from "../components/Icon";
import { AddFilesButton, DropOverlay, InboxSection, KindPicker, LinksPanel, sizeLabel, UnitSchedule, UploadStatus, useUploader } from "../components/Library";
import { Empty, LoadError, PageHeader, Skeleton } from "../components/ui";
import { FileView, ViewerActions, type ViewerTarget } from "../components/Viewer";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { useLibrary, useLibrarySearch, useUnit } from "../lib/queries";
import { useMenu } from "../components/ContextMenu";
import { pickFiles, useLibraryOps } from "../components/LibraryMenus";
import { dragProps, useDropTarget } from "../lib/dnd";
import { markSeen, unitIsNew, unitMissing, useSeen, type Missing } from "../lib/badges";
import { Dot } from "../components/Dot";
import { useMinWidth } from "../lib/ui";
import { fmtAgo, fmtDateTime } from "../lib/date";

const pad = (n: number) => String(n).padStart(2, "0");
const targetKey = (t: { root: string; path: string }) => `${t.root}:${t.path}`;

function noteTarget(n: LibraryNote): ViewerTarget {
  return { root: "vault", path: n.path, name: n.title, preview: "markdown" };
}
function fileTarget(f: LibraryFile): ViewerTarget {
  return { root: f.root, path: f.path, name: f.name, preview: f.preview, kind: f.kind };
}

/* ── Overview ─────────────────────────────────────────── */

export function CoursesPage() {
  const t = useT();
  const lib = useLibrary();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const up = useUploader();
  const rescan = async () => {
    setBusy(true);
    try {
      qc.setQueryData(["library"], await api("/api/library/rescan", { method: "POST" }));
      await qc.invalidateQueries({ queryKey: ["library"] });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("nav.courses")}
        lead={t("courses.lead")}
        action={
          <div className="flex items-center gap-2">
            <button
              className="pill-ghost"
              onClick={rescan}
              disabled={busy}
              title={lib.data ? t("courses.scanned", { at: fmtDateTime(lib.data.scannedAt) }) : undefined}
            >
              <Icon name="refresh" className={`size-4 ${busy ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{t("courses.rescan")}</span>
            </button>
            <AddFilesButton primary onFiles={(f) => void up.send(f)} label={t("import.add")} />
          </div>
        }
      />
      <DropOverlay show={up.dragging} label={t("import.dropInbox")} />
      <UploadStatus progress={up.progress} message={up.message} onDismiss={up.clearMessage} />
      <div className="relative mb-10 max-w-2xl">
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ivory-500" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("courses.search")}
          aria-label={t("courses.search")}
          className="field h-12 rounded-full pl-12 text-[15px]"
        />
      </div>

      {q.trim().length >= 2 ? (
        <SearchResults q={q.trim()} />
      ) : lib.isError ? (
        <LoadError onRetry={() => void lib.refetch()} />
      ) : !lib.data ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : !lib.data.configured.courses && !lib.data.configured.vault ? (
        <Empty>{t("courses.notConfigured")}</Empty>
      ) : (
        <>
          <InboxSection library={lib.data} />
          <RecentStrip library={lib.data} />
          <div className="space-y-16">
            {lib.data.groups.map((g) => (
              <GroupSection key={g.number ?? "none"} group={g} send={up.send} />
            ))}
          </div>
          <p className="num mt-14 text-xs text-ivory-600">
            {t("courses.totals", { files: lib.data.fileCount, notes: lib.data.noteCount })} · {t("courses.scanned", { at: fmtDateTime(lib.data.scannedAt) })}
          </p>
          <p className="mt-2 max-w-[60ch] text-xs leading-relaxed text-ivory-600">{t("import.hint")}</p>
        </>
      )}
    </>
  );
}

function RecentStrip({ library }: { library: LibraryOverview }) {
  const t = useT();
  if (!library.recent.length) return null;
  return (
    <section className="mb-14" aria-labelledby="recent-title">
      <h2 id="recent-title" className="mb-3 text-sm text-ivory-400">
        {t("courses.recent")}
      </h2>
      <ul className="scrollbar-thin -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {library.recent.map((r) => (
          <li key={`${r.root}:${r.path}`} className="w-56 shrink-0 snap-start">
            <Link
              href={`/courses/${r.unitId}?f=${encodeURIComponent(`${r.root}:${r.path}`)}`}
              className="flex h-full flex-col rounded-xl border border-ink-700 bg-ink-900/70 p-3 transition-colors hover:border-ink-600 hover:bg-ink-900"
            >
              <span className="text-[11px] text-ivory-500">{r.unitLabel || t("courses.general")}</span>
              <span className="mt-1 line-clamp-2 break-words text-[13.5px] leading-snug text-ivory-100">{r.name}</span>
              <span className="num mt-auto pt-2 text-[11px] text-ivory-500" title={fmtDateTime(r.mtime)}>
                {fmtAgo(r.mtime)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GroupSection({ group, send }: { group: LibraryGroup; send: (f: File[], unit?: string) => Promise<void> }) {
  const t = useT();
  const units = group.units.filter((u) => u.number !== null);
  const general = group.units.find((u) => u.number === null);
  return (
    <section aria-labelledby={`g-${group.number}`}>
      <header className="mb-5 flex items-end gap-5 border-b border-ink-700 pb-4">
        {group.number !== null && (
          <span aria-hidden="true" className="display -mb-1 text-[clamp(3.5rem,8vw,5.5rem)] leading-none text-crimson-500">
            {group.number}
          </span>
        )}
        <div className="min-w-0 flex-1 pb-1">
          <p className="text-sm text-ivory-500">{group.number !== null ? group.label : t("courses.other")}</p>
          <h2 id={`g-${group.number}`} className="title text-[clamp(1.25rem,2.4vw,1.6rem)] leading-tight text-ivory-50">
            {group.title || group.label || t("courses.other")}
          </h2>
        </div>
      </header>

      <ul className="grid gap-x-10 md:grid-cols-2">
        {units.map((u) => (
          <UnitRow key={u.id} unit={u} send={send} />
        ))}
        {general && <UnitRow unit={general} send={send} />}
      </ul>
    </section>
  );
}

function Flag({ on, children }: { on: boolean; children: string }) {
  if (!on) return null;
  return <span className="rounded-full border border-ink-600 px-2 py-0.5 text-[11px] text-ivory-300">{children}</span>;
}

function UnitRow({ unit, send }: { unit: LibraryUnitSummary; send: (f: File[], unit?: string) => Promise<void> }) {
  const t = useT();
  const ops = useLibraryOps();
  const general = unit.number === null;
  const done = unit.status && /termin|done|ma[iî]tris/i.test(unit.status);
  const name = general ? t("courses.general") : `${unit.label}${unit.title ? ` — ${unit.title}` : ""}`;
  // Drop here: desktop files go straight into this unit, inbox cards are filed, course files are moved, links are added.
  const drop = useDropTarget({
    onFiles: (f) => void send(f, unit.id),
    onPayload: (p) => (p.t === "inbox" ? void ops.fileInbox(p, unit.id) : void ops.move(p.path, unit.id)),
    accepts: (p) => !(p?.t === "file" && p.unitId === unit.id),
    onUrl: (url, label) => void ops.addLink(unit.id, url, label || undefined),
  });
  const menu = useMenu(() => ops.unitMenu(unit.id, name, () => void pickFiles().then((f) => send(f, unit.id))), name);
  const seen = useSeen();
  const fresh = unitIsNew(unit, seen);
  const missing = unitMissing(unit);
  const mastery = useMasteries();
  return (
    <li className={`relative min-w-0 border-b border-ink-800 transition-colors ${drop.over ? "bg-crimson-950/60" : ""}`} {...drop.props} {...menu}>
      {drop.over && (
        <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-end rounded-lg border-2 border-crimson-500 pr-4 text-sm text-crimson-200">
          {t("ops.dropHere", { unit: general ? t("courses.general") : unit.label })}
        </span>
      )}
      <Link href={`/courses/${unit.id}`} className="group flex min-h-[72px] items-center gap-4 py-3">
        <span className={`relative display w-12 shrink-0 text-right text-[30px] leading-none ${general ? "text-ink-600" : "text-ivory-100"}`}>
          {general ? "·" : pad(unit.number!)}
          {fresh && <Dot badge={{ tone: "new", hint: t("badge.newFiles") }} className="absolute -right-2 -top-1" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-ivory-500">{general ? t("courses.general") : unit.label}</span>
          <span className={`line-clamp-2 text-[15px] leading-snug group-hover:text-white md:truncate ${unit.title ? "text-ivory-100" : "text-ivory-500"}`}>
            {general ? t("courses.items", { n: unit.noteCount + unit.fileCount }) : unit.title || t("courses.noTitle")}
          </span>
          {missing.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ember-400">
              {missing.map((m) => (
                <span key={m} className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-ember-400" aria-hidden="true" />
                  {t(`badge.missing.${m}` as MessageKey)}
                </span>
              ))}
            </span>
          )}
        </span>
        {!general && <MasteryChip m={mastery.data?.units[unit.id]} />}
        <span className="hidden shrink-0 items-center gap-1.5 sm:flex">
          <Flag on={!general && unit.noteCount > 0}>{t("courses.hasNote")}</Flag>
          <Flag on={unit.hasSubject}>{t("courses.hasSubject")}</Flag>
          <Flag on={unit.hasReturn}>{t("courses.hasReturn")}</Flag>
        </span>
        <span
          className="num w-[5.5rem] shrink-0 whitespace-nowrap text-right text-[11px] leading-tight text-ivory-500"
          title={unit.updatedAt ? fmtDateTime(unit.updatedAt) : undefined}
        >
          {unit.updatedAt ? fmtAgo(unit.updatedAt) : ""}
          {unit.fileCount > 0 && (
            <span className="block text-ivory-600">{t(unit.fileCount === 1 ? "courses.file" : "courses.files", { n: unit.fileCount })}</span>
          )}
        </span>
        {done && <span title={unit.status!} className="size-2 shrink-0 rounded-full bg-crimson-500" />}
      </Link>
    </li>
  );
}

function SearchResults({ q }: { q: string }) {
  const t = useT();
  const res = useLibrarySearch(q);
  if (!res.data) return <Skeleton className="h-40" />;
  if (!res.data.length) return <Empty>{t("courses.noResults", { q })}</Empty>;
  return (
    <ul className="max-w-3xl divide-y divide-ink-800 border-y border-ink-800">
      {res.data.map((h, i) => (
        <li key={i}>
          <Link href={hitHref(h)} className="flex items-center gap-3 py-3 hover:text-white">
            <Icon name={h.kind === "unit" ? "courses" : h.kind === "note" ? "note" : "file"} className="size-[18px] shrink-0 text-ivory-500" />
            <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-100">{h.title}</span>
            <span className="shrink-0 text-xs text-ivory-500">{h.unitLabel}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const hitHref = (h: LibrarySearchHit) => `/courses/${h.unitId}${h.path ? `?f=${encodeURIComponent(`${h.root}:${h.path}`)}` : ""}`;

/* ── Unit ─────────────────────────────────────────────── */

const ORDER: LibraryFileKind[] = [
  "subject",
  "aller",
  "return",
  "workshop",
  "past_exam",
  "slides",
  "document",
  "notebook",
  "code",
  "image",
  "data",
  "archive",
  "other",
];
const COLLAPSE_AT = 6;

export function UnitPage({ id }: { id: string }) {
  const t = useT();
  const unit = useUnit(id);
  const lib = useLibrary();
  const search = useSearch();
  const [, navigate] = useLocation();
  const wide = useMinWidth(1024);
  const [selected, setSelected] = useState<ViewerTarget | null>(null);
  const up = useUploader(id);
  const qc = useQueryClient();
  // Opening a unit clears its "new" dot (again when leaving, so files added meanwhile count as seen).
  useEffect(() => {
    markSeen(`unit:${id}`);
    return () => markSeen(`unit:${id}`);
  }, [id]);

  const targets = useMemo(() => {
    const u = unit.data;
    if (!u) return [];
    return [...u.notes.map(noteTarget), ...u.files.map(fileTarget)];
  }, [unit.data]);

  // Pre-select: ?f=root:path, else (desktop only) the first note or previewable file.
  useEffect(() => {
    if (!targets.length) return;
    const wanted = new URLSearchParams(search).get("f");
    const hit = wanted ? targets.find((x) => targetKey(x) === wanted) : null;
    if (hit) setSelected(hit);
    else if (wide) setSelected((cur) => cur ?? targets.find((x) => x.preview !== "none") ?? null);
  }, [targets, search, wide]);

  if (unit.isError) return <LoadError onRetry={() => void unit.refetch()} />;
  if (!unit.data)
    return (
      <div className="space-y-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-14 w-2/3" />
        <Skeleton className="h-64" />
      </div>
    );
  const u = unit.data;
  const general = u.number === null;
  // The school's documents, the student's own work, and what Nocturne wrote: never mixed.
  const generated = (f: LibraryFile) => /\(IA\)|^Révision - /.test(f.name);
  const SCHOOL: LibraryFileKind[] = ["subject", "workshop", "past_exam"];
  const byKind = (files: LibraryFile[]) => ORDER.map((k) => [k, files.filter((f) => f.kind === k)] as const).filter(([, fs]) => fs.length);
  const sections = [
    ["courses.from.school", byKind(u.files.filter((f) => !generated(f) && SCHOOL.includes(f.kind)))],
    ["courses.from.you", byKind(u.files.filter((f) => !generated(f) && !SCHOOL.includes(f.kind)))],
    ["courses.from.app", byKind(u.files.filter(generated))],
  ] as const;
  const pick = (x: ViewerTarget) => {
    setSelected(x);
    navigate(`/courses/${u.id}?f=${encodeURIComponent(targetKey(x))}`, { replace: true });
  };

  return (
    <>
      <Link href="/courses" className="mb-6 inline-flex items-center gap-2 text-sm text-ivory-400 hover:text-ivory-100">
        <Icon name="back" className="size-4" />
        {t("courses.back")}
      </Link>
      <header className="mb-8">
        <p className="text-sm text-ivory-500">{[general ? t("courses.general") : u.label, u.groupTitle].filter(Boolean).join(" · ")}</p>
        <h1 className="display mt-2 max-w-[22ch] text-[clamp(2rem,4.6vw,3.4rem)]">{general ? u.groupTitle || t("courses.other") : u.title || u.label}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ivory-400">
          {u.status && <span>{t("courses.status", { s: u.status })}</span>}
          {u.updatedAt && <span title={fmtDateTime(u.updatedAt)}>{t("courses.updated", { ago: fmtAgo(u.updatedAt) })}</span>}
          <span className="num text-xs text-ivory-500">
            {t(u.fileCount === 1 ? "courses.file" : "courses.files", { n: u.fileCount })} ·{" "}
            {t(u.noteCount === 1 ? "courses.notes1" : "courses.notesN", { n: u.noteCount })} ·{" "}
            {t(u.links.length === 1 ? "courses.links1" : "courses.linksN", { n: u.links.length })}
          </span>
          <span className="ml-auto flex items-center gap-1">
            <AddFilesButton onFiles={(f) => void up.send(f)} label={t("import.addHere")} />
            <a className="pill-ghost px-3 text-sm" href={`/api/library/units/${u.id}/zip`} title={t("ops.downloadZip")}>
              <Icon name="download" className="size-4" />
              <span className="hidden sm:inline">Zip</span>
            </a>
          </span>
        </div>
      </header>
      <DropOverlay show={up.dragging} label={t("import.dropUnit", { unit: u.label || u.groupTitle })} />
      <MissingBanner
        missing={unitMissing({ ...u, startsOn: u.dates.startsOn, endsOn: u.dates.endsOn })}
        onAdd={() => void pickFiles().then((f) => up.send(f))}
      />
      <UploadStatus progress={up.progress} message={up.message} onDismiss={up.clearMessage} />
      {!general && u.number !== null && <RevisionPanel unitId={u.id} label={u.label} />}

      {!targets.length && !u.links.length ? (
        <Empty>{t("courses.empty")}</Empty>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(260px,330px)_1fr]">
          <nav aria-label={u.title || u.label} className="space-y-7">
            <UnitSchedule unit={u} />
            {u.notes.length > 0 && (
              <DocGroup label={t("courses.obsidianNotes")}>
                {u.notes.map((n) => (
                  <DocItem
                    key={n.path}
                    unitId={u.id}
                    vault={lib.data?.vaultName}
                    target={noteTarget(n)}
                    selected={selected}
                    onPick={pick}
                    meta={[n.status, fmtAgo(n.mtime)].filter(Boolean).join(" · ")}
                    title={n.created ? t("courses.created", { d: n.created }) : undefined}
                    sub={noteFolder(n.path)}
                    icon="note"
                  />
                ))}
              </DocGroup>
            )}
            {sections.map(
              ([label, groups]) =>
                groups.length > 0 && (
                  <section key={label} className="space-y-5 border-t border-ink-800 pt-5 first:border-t-0 first:pt-0">
                    <h3 className="title text-[15px] text-ivory-100">{t(label)}</h3>
                    {groups.map(([kind, files]) => (
                      <FileGroup key={kind} kind={kind} files={files} selected={selected} onPick={pick} unitId={u.id} />
                    ))}
                  </section>
                ),
            )}
            <p className="text-xs text-ivory-500">{t("courses.kindTip")}</p>
            <LinksPanel unitId={u.id} links={u.links} />
          </nav>

          {wide ? (
            <section className="panel sticky top-6 flex h-[calc(100vh-3rem)] min-w-0 flex-col overflow-hidden">
              {selected ? (
                <>
                  <ViewerBar target={selected} vault={lib.data?.vaultName} onKind={() => void qc.invalidateQueries({ queryKey: ["library"] })} />
                  <div className="scrollbar-thin flex-1 overflow-y-auto">
                    <FileView target={selected} />
                  </div>
                </>
              ) : (
                <p className="grid flex-1 place-items-center text-sm text-ivory-500">{t("courses.pick")}</p>
              )}
            </section>
          ) : (
            selected && (
              <MobileViewer
                target={selected}
                vault={lib.data?.vaultName}
                onKind={() => void qc.invalidateQueries({ queryKey: ["library"] })}
                onClose={() => {
                  setSelected(null);
                  navigate(`/courses/${u.id}`, { replace: true });
                }}
              />
            )
          )}
        </div>
      )}
    </>
  );
}

/** What this unit still lacks, with the way to fix it. */
function MissingBanner({ missing, onAdd }: { missing: Missing[]; onAdd: () => void }) {
  const t = useT();
  if (!missing.length) return null;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-ember-400/30 bg-ember-400/5 px-4 py-3 text-sm">
      <span className="flex items-center gap-2 text-ember-400">
        <span className="size-2 rounded-full bg-ember-400" aria-hidden="true" />
        {t("badge.missingTitle")}
      </span>
      <span className="min-w-0 flex-1 text-ivory-300">{missing.map((m) => t(`badge.missingHelp.${m}` as MessageKey)).join(" · ")}</span>
      <button className="pill-ghost h-8 px-3 text-sm" onClick={onAdd}>
        {t("import.addHere")}
      </button>
    </div>
  );
}

function ViewerBar({ target, vault, onClose, onKind }: { target: ViewerTarget; vault?: string | null; onClose?: () => void; onKind?: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 border-b border-ink-700 px-4 py-2.5">
      {onClose && (
        <button className="pill-ghost size-9 shrink-0 px-0" onClick={onClose} aria-label={t("common.close")}>
          <Icon name="back" className="size-[18px]" />
        </button>
      )}
      <p className="min-w-0 flex-1 truncate text-sm text-ivory-100" title={target.name}>
        {target.name}
      </p>
      {target.root === "courses" && target.kind && onKind && (
        <span className="hidden sm:block">
          <KindPicker path={target.path} kind={target.kind} onChanged={onKind} />
        </span>
      )}
      <ViewerActions target={target} obsidianVault={vault} />
    </div>
  );
}

function MobileViewer({ target, vault, onClose, onKind }: { target: ViewerTarget; vault?: string | null; onClose: () => void; onKind?: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = o;
    };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={target.name} className="fixed inset-0 z-40 flex animate-drawer-in flex-col bg-ink-950">
      <ViewerBar target={target} vault={vault} onClose={onClose} onKind={onKind} />
      <div className="flex-1 overflow-y-auto pb-safe">
        <FileView target={target} />
      </div>
    </div>
  );
}

function DocGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-1.5 text-xs font-medium text-ivory-500">{label}</h2>
      <ul className="-mx-2">{children}</ul>
    </div>
  );
}

function FileGroup({
  kind,
  files,
  selected,
  onPick,
  unitId,
}: {
  kind: LibraryFileKind;
  files: LibraryFile[];
  selected: ViewerTarget | null;
  onPick: (t: ViewerTarget) => void;
  unitId: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const shown = open || files.length <= COLLAPSE_AT ? files : files.slice(0, COLLAPSE_AT - 1);
  return (
    <DocGroup label={t(`courses.kind.${kind}` as MessageKey)}>
      {shown.map((f) => (
        <DocItem
          key={f.path}
          unitId={unitId}
          target={fileTarget(f)}
          selected={selected}
          onPick={onPick}
          meta={`${f.ext} · ${sizeLabel(f.size)} · ${fmtAgo(f.mtime)}`}
          title={fmtDateTime(f.mtime)}
          sub={subPath(f.path)}
        />
      ))}
      {shown.length < files.length && (
        <li>
          <button className="px-2 py-2 text-sm text-crimson-300 hover:text-crimson-400" onClick={() => setOpen(true)}>
            {t("courses.showAll", { n: files.length })}
          </button>
        </li>
      )}
    </DocGroup>
  );
}

/** Folder of a note under the courses folder, to tell apart notes with the same title. */
const noteFolder = (path: string) => path.split("/").slice(1, -1).join("/");

/** Folder inside the unit folder, e.g. "scripts" for "Bloc 2/Prosit 7/scripts/run.ps1". */
function subPath(path: string): string {
  const parts = path.split("/");
  return parts.length > 3 ? parts.slice(2, -1).join("/") : "";
}

function DocItem({
  target,
  selected,
  onPick,
  meta,
  sub,
  title,
  icon = "file",
  unitId,
  vault,
}: {
  target: ViewerTarget;
  selected: ViewerTarget | null;
  onPick: (t: ViewerTarget) => void;
  meta: string;
  sub?: string;
  title?: string;
  icon?: "file" | "note";
  unitId: string;
  vault?: string | null;
}) {
  const active = selected && targetKey(selected) === targetKey(target);
  const ops = useLibraryOps();
  const menu = useMenu(() => ops.fileMenu(target, unitId, () => onPick(target), vault), target.name);
  const editable = target.root === "courses";
  return (
    <li>
      <button
        {...menu}
        {...(editable ? dragProps({ t: "file", path: target.path, name: target.name, unitId }) : {})}
        onKeyDown={(e) => {
          menu.onKeyDown(e);
          if (!editable || e.defaultPrevented) return;
          if (e.key === "F2") (e.preventDefault(), void ops.rename(target.path, target.name));
          if (e.key === "Delete") (e.preventDefault(), void ops.trash(target.path, target.name));
        }}
        onClick={() => onPick(target)}
        aria-current={active ? "true" : undefined}
        className={`relative flex w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors ${active ? "bg-ink-800 text-white" : "text-ivory-200 hover:bg-ink-900"}`}
      >
        {active && <span className="absolute -left-1 top-2 bottom-2 w-[3px] rounded-full bg-crimson-500" />}
        <Icon name={icon} className={`mt-0.5 size-[18px] shrink-0 ${active ? "text-crimson-400" : "text-ivory-500"}`} />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[14px] leading-snug">{target.name}</span>
          <span className="num mt-0.5 block text-[11px] text-ivory-500" title={title}>
            {sub ? `${sub}/ · ` : ""}
            {meta}
          </span>
        </span>
      </button>
    </li>
  );
}
