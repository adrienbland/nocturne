import { RevisionPanel, useMasteries } from "../components/Revision";
import { readiness } from "../components/Study";
import type { LibraryFile, LibraryFileKind, LibraryNote, LibrarySearchHit } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Icon } from "../components/Icon";
import { AddFilesButton, DropOverlay, InboxSection, LinksPanel, sizeLabel, UnitSchedule, UploadStatus, useUploader } from "../components/Library";
import { Empty, LoadError, PageHeader, Skeleton } from "../components/ui";
import type { ViewerTarget } from "../components/Viewer";
import { LocalSky } from "../components/realm/constellation/LocalSky";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { useExams, useLibrary, useLibrarySearch, useUnit } from "../lib/queries";
import { useMenu } from "../components/ContextMenu";
import { pickFiles, useLibraryOps } from "../components/LibraryMenus";
import { dragProps } from "../lib/dnd";
import { markSeen } from "../lib/badges";
import { OpenBook, Shelves, skinOf } from "../components/school/Shelves";
import { examOf, Neighbours, Reader, Road } from "../components/school/Codex";
import { readAt, unitsOf } from "../components/school/library";
import { calmMotion } from "../lib/transition";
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
      />
      <DropOverlay show={up.dragging} label={t("import.dropInbox")} />
      <UploadStatus progress={up.progress} message={up.message} onDismiss={up.clearMessage} />
      <div className="mb-10 flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 basis-72">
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
          <OpenBook library={lib.data} onAdd={(unit) => void pickFiles().then((f) => up.send(f, unit))} />
          <InboxSection library={lib.data} />
          <Shelves library={lib.data} send={up.send} />
          <p className="num mt-16 text-[13px] text-ivory-400">
            {t("courses.totals", { files: lib.data.fileCount, notes: lib.data.noteCount })}. {t("courses.scanned", { at: fmtDateTime(lib.data.scannedAt) })}
          </p>
          <p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">{t("import.hint")}</p>
        </>
      )}
    </>
  );
}

function SearchResults({ q }: { q: string }) {
  const t = useT();
  const res = useLibrarySearch(q);
  if (!res.data) return <Skeleton className="h-40" />;
  if (!res.data.length) return <Empty>{t("courses.noResults", { q })}</Empty>;
  return (
    <ul className="grid gap-2.5 md:grid-cols-2">
      {res.data.map((h, i) => (
        <li key={i}>
          <Link href={hitHref(h)} className="found" style={{ "--skin": skinOf({ id: h.unitId, group: Number(/^b(\d+)/.exec(h.unitId)?.[1] ?? 6) }) } as CSSProperties}>
            <Icon name={h.kind === "unit" ? "courses" : h.kind === "note" ? "note" : "file"} className="size-5 shrink-0 text-ivory-400" />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[15.5px] font-semibold leading-snug text-ivory-50">{h.title}</span>
              <span className="mt-0.5 block text-[13px] text-ivory-400">{h.unitLabel || t("courses.general")}</span>
            </span>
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
  const masteries = useMasteries();
  const exams = useExams();
  const codex = useRef<HTMLDivElement>(null);
  const bench = useRef<HTMLDivElement>(null);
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

  const order = [...u.notes.map(noteTarget), ...sections.flatMap(([, groups]) => groups.flatMap(([, fs]) => fs.map(fileTarget)))].filter((x) => x.preview !== "none");
  const next = selected ? order[order.findIndex((x) => targetKey(x) === targetKey(selected)) + 1] : undefined;
  const add = () => void pickFiles().then((f) => up.send(f));
  const siblings = unitsOf(lib.data);
  const block = u.groupTitle.replace(/^(\S+ \d+) — /, "");
  const title = general ? block || t("courses.other") : nb(u.title || u.label);
  return (
    <>
      <PageHeader
        title={title}
        lead={[general ? t("courses.general") : u.label, general ? /^\S+ \d+(?= — )/.exec(u.groupTitle)?.[0] : block].filter(Boolean).join(", ")}
      />
      <div className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ivory-400">
        <Link href="/courses" className="inline-flex min-h-10 items-center gap-2 font-semibold text-ivory-200 hover:text-ivory-50">
          <Icon name="back" className="size-4" />
          {t("courses.back")}
        </Link>
        {u.status && <span>{t("courses.status", { s: u.status })}</span>}
        {u.updatedAt && <span title={fmtDateTime(u.updatedAt)}>{t("courses.updated", { ago: fmtAgo(u.updatedAt) })}</span>}
        <span className="num">
          {t(u.fileCount === 1 ? "courses.file" : "courses.files", { n: u.fileCount })}, {t(u.noteCount === 1 ? "courses.notes1" : "courses.notesN", { n: u.noteCount })},{" "}
          {t(u.links.length === 1 ? "courses.links1" : "courses.linksN", { n: u.links.length })}
        </span>
        <span className="flex flex-wrap items-center gap-1 max-md:-ml-1 md:ml-auto">
          <AddFilesButton primary onFiles={(f) => void up.send(f)} label={t("import.addHere")} />
          <a className="pill-ghost" href={`/api/library/units/${u.id}/zip`} title={t("ops.downloadZip")}>
            <Icon name="download" className="size-4" />
            Zip
          </a>
        </span>
      </div>
      <DropOverlay show={up.dragging} label={t("import.dropUnit", { unit: u.label || u.groupTitle })} />
      <UploadStatus progress={up.progress} message={up.message} onDismiss={up.clearMessage} />
      {!general && (
        <Road
          unit={u}
          ready={readiness(masteries.data?.units[u.id])}
          exam={examOf(u.group, exams.data)}
          onOpen={(f) => {
            const x = f(u);
            if (!x) return;
            pick(x);
            if (wide) codex.current?.scrollIntoView({ block: "start", behavior: calmMotion() ? "auto" : "smooth" });
          }}
          onAdd={add}
          onBench={() => bench.current?.scrollIntoView({ block: "start", behavior: calmMotion() ? "auto" : "smooth" })}
          onExam={(x) => navigate(x ? `/exams#exam-${x}` : "/exams")}
        />
      )}
      {!general && (
        <div ref={bench} className="scroll-mt-24">
          <RevisionPanel unitId={u.id} label={u.label} />
        </div>
      )}

      {!targets.length && !u.links.length ? (
        <Empty
          action={
            <button className="pill-red" onClick={add}>
              {t("import.addHere")}
            </button>
          }
        >
          {t("courses.empty")}
        </Empty>
      ) : (
        <div ref={codex} className="codex mt-10 scroll-mt-20" style={{ "--skin": skinOf(u) } as CSSProperties}>
          {[0, 90, 180, 270].map((a, i) => (
            <span key={a} className="codex-corner" aria-hidden="true" style={{ rotate: `${a}deg`, [i === 0 || i === 3 ? "left" : "right"]: 0, [i < 2 ? "top" : "bottom"]: 0 }} />
          ))}
          <nav aria-label={u.title || u.label} className="paper codex-leaf space-y-7">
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
                  <section key={label} className="space-y-5 border-t border-ivory-100/20 pt-6">
                    <h3 className="title text-[18px] text-ivory-50">{t(label)}</h3>
                    {groups.map(([kind, files]) => (
                      <FileGroup key={kind} kind={kind} files={files} selected={selected} onPick={pick} unitId={u.id} />
                    ))}
                  </section>
                ),
            )}
            <LinksPanel unitId={u.id} links={u.links} />
            <p className="text-[13px] leading-relaxed text-ivory-400">{t("courses.kindTip")}</p>
          </nav>

          {(wide || selected) && (
            <div className={wide ? "codex-night" : "contents"}>
              {selected ? (
                <Reader
                  key={wide ? "page" : "phone"}
                  target={selected}
                  unit={{ id: u.id, label: u.label || u.groupTitle }}
                  vault={lib.data?.vaultName}
                  phone={!wide}
                  next={next}
                  onPick={pick}
                  onKind={() => void qc.invalidateQueries({ queryKey: ["library"] })}
                  onClose={() => {
                    setSelected(null);
                    navigate(`/courses/${u.id}`, { replace: true });
                  }}
                >
                  {sky(selected)}
                </Reader>
              ) : (
                <p className="grid min-h-80 place-items-center text-sm text-ivory-400">{t("courses.pick")}</p>
              )}
            </div>
          )}
        </div>
      )}
      {!general && <Neighbours units={siblings} id={u.id} />}
    </>
  );
}

function DocGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-1 text-[13.5px] text-ivory-400">{label}</h4>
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
  const t = useT();
  const read = readAt(target.root, target.path);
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
        className="leaf-line"
      >
        <Icon name={icon} className={`mt-0.5 size-[18px] shrink-0 ${active ? "text-crimson-400" : "text-ivory-400"}`} />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[14.5px] leading-snug">{target.name}</span>
          <span className="num mt-0.5 block text-[13px] font-normal text-ivory-400" title={title}>
            {sub ? `${sub}/, ` : ""}
            {meta}
          </span>
          {read > 0.01 && (
            <span className="leaf-read" role="img" aria-label={t("codex.read", { p: Math.round(read * 100) })} title={t("codex.read", { p: Math.round(read * 100) })}>
              <i style={{ width: `${read * 100}%` }} />
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
