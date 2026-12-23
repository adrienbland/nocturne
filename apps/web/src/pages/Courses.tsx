import { MasteryChip, RevisionPanel, useMasteries } from "../components/Revision";
import type { LibraryFile, LibraryFileKind, LibraryGroup, LibraryNote, LibraryOverview, LibrarySearchHit, LibraryUnitSummary } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Icon } from "../components/Icon";
import { AddFilesButton, DropOverlay, InboxSection, KindPicker, LinksPanel, sizeLabel, UnitSchedule, UploadStatus, useUploader } from "../components/Library";
import { useOverlay } from "../components/Overlay";
import { Empty, LoadError, PageHeader, Skeleton } from "../components/ui";
import { FileView, ViewerActions, type ViewerTarget } from "../components/Viewer";
import { LocalSky } from "../components/realm/constellation/LocalSky";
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
import { nb } from "../lib/titles";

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
        <Icon name="search" className="pointer-events-none absolute left-4 top-1/2 z-[1] size-5 -translate-y-1/2 text-ivory-500" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("courses.search")}
          aria-label={t("courses.search")}
          className="field h-12 rounded-full pl-12 text-base"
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
          <div className="space-y-20">
            {lib.data.groups.map((g) => (
              <GroupSection key={g.number ?? "none"} group={g} send={up.send} />
            ))}
          </div>
          <p className="num mt-16 text-[13px] text-ivory-400">
            {t("courses.totals", { files: lib.data.fileCount, notes: lib.data.noteCount })}. {t("courses.scanned", { at: fmtDateTime(lib.data.scannedAt) })}
          </p>
          <p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">{t("import.hint")}</p>
        </>
      )}
    </>
  );
}

function RecentStrip({ library }: { library: LibraryOverview }) {
  const t = useT();
  if (!library.recent.length) return null;
  return (
    <section className="mb-16" aria-labelledby="recent-title">
      <h2 id="recent-title" className="title mb-2 text-[19px] text-ivory-50">
        {t("courses.recent")}
      </h2>
      <ul className="grid gap-x-12 md:grid-cols-2">
        {library.recent.slice(0, 6).map((r) => (
          <li key={`${r.root}:${r.path}`} className="min-w-0 border-t border-ivory-100/[.075] max-md:[&:nth-child(n+5)]:hidden">
            <Link href={`/courses/${r.unitId}?f=${encodeURIComponent(`${r.root}:${r.path}`)}`} className="group flex min-h-14 items-center gap-3 py-2">
              <Icon name="file" className="size-[18px] shrink-0 text-ivory-500" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ivory-100 group-hover:text-white">{r.name}</span>
                <span className="block truncate text-[13px] text-ivory-400">{r.unitLabel || t("courses.general")}</span>
              </span>
              <span className="num shrink-0 text-[13px] text-ivory-400" title={fmtDateTime(r.mtime)}>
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
      <header className="mb-4 flex items-end gap-5">
        {group.number !== null && (
          <span aria-hidden="true" className="figure shrink-0 text-[clamp(5rem,11vw,8rem)] text-ivory-50">
            {group.number}
          </span>
        )}
        <h2 id={`g-${group.number}`} className="title min-w-0 break-words pb-1 text-[clamp(1.35rem,3vw,2rem)] leading-tight text-ivory-50">
          {group.title || group.label || t("courses.other")}
        </h2>
      </header>

      <ul className="grid gap-x-12 md:grid-cols-2">
        {units.map((u) => (
          <UnitRow key={u.id} unit={u} send={send} />
        ))}
        {general && <UnitRow unit={general} send={send} />}
      </ul>
    </section>
  );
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
  const parts = [unit.noteCount > 0 && t("courses.parts.note"), unit.hasSubject && t("courses.parts.subject"), unit.hasReturn && t("courses.parts.return")].filter(Boolean).join(", ");
  const meta = general
    ? t("courses.items", { n: unit.noteCount + unit.fileCount })
    : [parts && parts[0]!.toUpperCase() + parts.slice(1), unit.fileCount > 0 && t(unit.fileCount === 1 ? "courses.file" : "courses.files", { n: unit.fileCount }), unit.updatedAt && fmtAgo(unit.updatedAt)]
        .filter(Boolean)
        .join(", ");
  return (
    <li className={`relative min-w-0 border-t border-ivory-100/[.075] transition-colors ${drop.over ? "bg-crimson-950/60" : ""}`} {...drop.props} {...menu}>
      {drop.over && (
        <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-end rounded-lg border-2 border-crimson-500 pr-4 text-sm text-crimson-200">
          {t("ops.dropHere", { unit: general ? t("courses.general") : unit.label })}
        </span>
      )}
      <Link href={`/courses/${unit.id}`} className="group flex min-h-[4.75rem] items-center gap-4 py-3">
        <span className="relative w-11 shrink-0">
          {general ? (
            <Icon name="courses" className="size-6 text-ivory-500" />
          ) : (
            <span className={`figure block text-[2.4rem] transition-transform duration-200 ease-night group-hover:translate-x-0.5 ${done || unit.hasReturn ? "text-ivory-50" : "etched"}`}>{unit.number}</span>
          )}
          {fresh && <Dot badge={{ tone: "new", hint: t("badge.newFiles") }} className="absolute right-0 top-0" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`line-clamp-2 break-words text-[15.5px] leading-snug group-hover:text-white ${unit.title || general ? "font-semibold text-ivory-50" : "text-ivory-400"}`}>
            {general ? t("courses.general") : unit.title || t("courses.noTitle")}
          </span>
          <span className="num mt-1 block text-[13px] leading-snug text-ivory-400" title={unit.updatedAt ? fmtDateTime(unit.updatedAt) : undefined}>
            {meta}
          </span>
          {missing.length > 0 && <span className="mt-0.5 block text-[13px] text-ember-400 capitalize-first">{missing.map((m) => t(`badge.missing.${m}` as MessageKey)).join(", ")}</span>}
        </span>
        {!general && <MasteryChip m={mastery.data?.units[unit.id]} />}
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
    <ul className="max-w-3xl">
      {res.data.map((h, i) => (
        <li key={i} className="row -mx-2 rounded-lg hover:bg-ivory-100/[.04]">
          <Link href={hitHref(h)} className="flex min-h-12 items-center gap-3 px-2 py-2.5">
            <Icon name={h.kind === "unit" ? "courses" : h.kind === "note" ? "note" : "file"} className="size-[18px] shrink-0 text-ivory-500" />
            <span className="min-w-0 flex-1 break-words text-[15px] text-ivory-100">{h.title}</span>
            <span className="shrink-0 text-[13px] text-ivory-400">{h.unitLabel}</span>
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

  // Under a note, the ones it touches: opened here when they belong to the unit, in the sky otherwise.
  const sky = (x: ViewerTarget) =>
    x.root === "vault" && (
      <LocalSky
        path={x.path}
        room={wide ? 520 : 300}
        className="border-t border-ink-700/80 px-4 py-6 sm:px-6"
        onPick={(p) => {
          const here = targets.find((y) => y.root === "vault" && y.path === p);
          if (here) pick(here);
          else navigate(`/constellation?n=${encodeURIComponent(p)}`);
        }}
      />
    );

  return (
    <>
      <Link href="/courses" className="mb-4 inline-flex min-h-10 items-center gap-2 text-sm text-ivory-400 hover:text-ivory-50">
        <Icon name="back" className="size-4" />
        {t("courses.back")}
      </Link>
      <header className="mb-8">
        <p className="voice text-lg text-ivory-300">{[general ? t("courses.general") : u.label, u.groupTitle].filter(Boolean).join(", ")}</p>
        <h1 className="display mt-2 max-w-[20ch] break-words text-[clamp(2.1rem,5.2vw,4rem)] !leading-[1]">{general ? u.groupTitle || t("courses.other") : nb(u.title || u.label)}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ivory-400">
          {u.status && <span>{t("courses.status", { s: u.status })}</span>}
          {u.updatedAt && <span title={fmtDateTime(u.updatedAt)}>{t("courses.updated", { ago: fmtAgo(u.updatedAt) })}</span>}
          <span className="num">
            {t(u.fileCount === 1 ? "courses.file" : "courses.files", { n: u.fileCount })},{" "}
            {t(u.noteCount === 1 ? "courses.notes1" : "courses.notesN", { n: u.noteCount })},{" "}
            {t(u.links.length === 1 ? "courses.links1" : "courses.linksN", { n: u.links.length })}
          </span>
          <span className="flex items-center gap-1 md:ml-auto">
            <AddFilesButton onFiles={(f) => void up.send(f)} label={t("import.addHere")} />
            <a className="pill-ghost" href={`/api/library/units/${u.id}/zip`} title={t("ops.downloadZip")}>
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
                    meta={[n.status, fmtAgo(n.mtime)].filter(Boolean).join(", ")}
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
                  <section key={label} className="space-y-5 border-t border-ivory-100/[.09] pt-6 first:border-t-0 first:pt-0">
                    <h3 className="title text-[17px] text-ivory-50">{t(label)}</h3>
                    {groups.map(([kind, files]) => (
                      <FileGroup key={kind} kind={kind} files={files} selected={selected} onPick={pick} unitId={u.id} />
                    ))}
                  </section>
                ),
            )}
            <p className="text-[13px] leading-relaxed text-ivory-500">{t("courses.kindTip")}</p>
            <LinksPanel unitId={u.id} links={u.links} />
          </nav>

          {wide ? (
            <section className="panel sticky top-[4.75rem] flex h-[calc(100dvh-6rem)] min-w-0 flex-col overflow-hidden">
              {selected ? (
                <>
                  <ViewerBar target={selected} vault={lib.data?.vaultName} onKind={() => void qc.invalidateQueries({ queryKey: ["library"] })} />
                  <div className="scrollbar-thin flex-1 overflow-y-auto">
                    <FileView target={selected} />
                    {sky(selected)}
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
              >
                {sky(selected)}
              </MobileViewer>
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
    <div className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-l-[3px] border-ember-400 py-1 pl-4 text-sm">
      <span className="font-semibold text-ember-400">
        {t("badge.missingTitle")}
      </span>
      <span className="min-w-0 flex-1 text-ivory-300">{missing.map((m) => t(`badge.missingHelp.${m}` as MessageKey)).join(" ")}</span>
      <button className="pill-ghost" onClick={onAdd}>
        {t("import.addHere")}
      </button>
    </div>
  );
}

function ViewerBar({ target, vault, onClose, onKind }: { target: ViewerTarget; vault?: string | null; onClose?: () => void; onKind?: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 border-b border-ink-700/80 px-3 py-2 sm:px-4">
      {onClose && (
        <button className="pill-ghost size-10 shrink-0 px-0" onClick={onClose} aria-label={t("common.close")}>
          <Icon name="back" className="size-[18px]" />
        </button>
      )}
      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ivory-50" title={target.name}>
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

function MobileViewer({ target, vault, onClose, onKind, children }: { target: ViewerTarget; vault?: string | null; onClose: () => void; onKind?: () => void; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={target.name} className="fixed inset-0 z-40 flex animate-sheet-up flex-col bg-ink-950 pt-safe outline-none">
      <ViewerBar target={target} vault={vault} onClose={onClose} onKind={onKind} />
      <div className="flex-1 overflow-y-auto pb-safe">
        <FileView target={target} />
        {children}
      </div>
    </div>
  );
}

function DocGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-[13px] text-ivory-400">{label}</h4>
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
          meta={`${f.ext}, ${sizeLabel(f.size)}, ${fmtAgo(f.mtime)}`}
          title={fmtDateTime(f.mtime)}
          sub={subPath(f.path)}
        />
      ))}
      {shown.length < files.length && (
        <li>
          <button className="link ml-2 inline-flex min-h-10 items-center" onClick={() => setOpen(true)}>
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
        className={`relative flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors ${active ? "bg-ivory-100/[.09] text-white" : "text-ivory-200 hover:bg-ivory-100/[.04]"}`}
      >
        {active && <span className="absolute -left-1 top-2 bottom-2 w-[3px] rounded-full bg-crimson-500" />}
        <Icon name={icon} className={`mt-0.5 size-[18px] shrink-0 ${active ? "text-crimson-400" : "text-ivory-500"}`} />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[14px] leading-snug">{target.name}</span>
          <span className="num mt-0.5 block text-[12.5px] text-ivory-400" title={title}>
            {sub ? `${sub}/, ` : ""}
            {meta}
          </span>
        </span>
      </button>
    </li>
  );
}
