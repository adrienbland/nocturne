import type {
  LibraryFile,
  LibraryFileKind,
  LibraryGroup,
  LibraryNote,
  LibraryOverview,
  LibraryRoot,
  LibrarySearchHit,
  LibraryUnit,
  PreviewMode,
} from "@nocturne/shared";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, extname, join, normalize, relative, resolve, sep } from "node:path";

/**
 * Course library: indexes a folder of course files and a folder of notes, and links them by the
 * numbers already present in their paths ("Bloc 2/Prosit 7/…" ↔ "Bloc 2/Prosits/Prosit 7 - Title.md").
 * Nothing is moved or written: the index is rebuilt from disk.
 */

export interface LibraryRoots {
  courses: string; // absolute, "" = not configured
  vault: string; // absolute vault root, "" = not configured
  vaultCoursesDir: string; // sub-folder of the vault holding course notes ("" = whole vault)
  vaultName?: string; // Obsidian vault name, for obsidian:// links
  inbox?: string; // imported files waiting to be filed
  kindOf?: (path: string) => LibraryFileKind | undefined; // user overrides (courses root)
}

const SKIP_DIRS = new Set(["node_modules", "__pycache__", "site-packages", "venv", "env", "dist", "build", "target", "bin", "obj"]);
const MAX_FILES = 20_000;

const GROUP_RE = /\b(bloc|block|ue|semestre|semester|module)\s*[_-]?\s*(\d{1,2})\b/i;
const UNIT_RE = /\b(prosit|chapitre|chapter|unit[eé]?|lesson|le[cç]on|tp|td|lab|sprint)\s*[_-]?\s*(\d{1,2})\b/i;

const EXT_KIND: Record<string, LibraryFileKind> = {};
const setKind = (kind: LibraryFileKind, exts: string) => exts.split(" ").forEach((e) => (EXT_KIND[e] = kind));
setKind("slides", "pptx ppt odp key");
setKind("document", "pdf docx doc odt rtf md txt");
setKind("notebook", "ipynb");
setKind("image", "png jpg jpeg gif webp svg bmp");
setKind("code", "ps1 psm1 sh bash py js ts tsx jsx c h cpp hpp cs java php rb go rs sql html css vbs bat cmd yml yaml");
setKind("data", "csv xlsx xls ods json db sqlite xml tsv parquet mat");
setKind("archive", "zip 7z rar tar gz tgz");

const OFFICE = new Set(["docx", "doc", "odt", "rtf", "pptx", "ppt", "odp", "xlsx", "xls", "ods"]);
const TEXT = new Set([
  "txt",
  "csv",
  "tsv",
  "json",
  "xml",
  "yml",
  "yaml",
  "sql",
  "ps1",
  "psm1",
  "sh",
  "bash",
  "py",
  "js",
  "ts",
  "tsx",
  "jsx",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "java",
  "php",
  "rb",
  "go",
  "rs",
  "html",
  "css",
  "vbs",
  "bat",
  "cmd",
  "ini",
  "cfg",
  "conf",
  "log",
]);
const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"]);
const MAX_TEXT_PREVIEW = 1_000_000;

export function previewMode(ext: string, size: number): PreviewMode {
  if (ext === "pdf") return "pdf";
  if (OFFICE.has(ext)) return "office";
  if (IMAGE.has(ext)) return "image";
  if (ext === "ipynb") return size <= 25_000_000 ? "notebook" : "none";
  if (ext === "md") return "markdown";
  if (ext === "html" || ext === "htm") return size <= 20_000_000 ? "html" : "none";
  if (TEXT.has(ext)) return size <= MAX_TEXT_PREVIEW ? "text" : "none";
  return "none";
}

/** A folder of past papers ("Sujet CCTL", "Annales"): everything in it is one. */
const PAPERS_DIR = /(^|\/)[^/]*(cctl|annales?)[^/]*$/i;

export function fileKind(name: string, ext: string): LibraryFileKind {
  const n = name.toLowerCase();
  // A past exam paper, its correction included ("…-securite-du-s-i-cctl_Correction-1.pdf").
  if (/(^|[^a-z])cctl([^a-z]|$)|annale|past[ _-]?exam|partiel|examen[ _-]?blanc|sujet[ _-]?d['’ _-]?examen/.test(n)) return "past_exam";
  // The school's page of a prosit holds its subject.
  if (/^parcours - prosit/.test(n)) return "subject";
  // "Workshop Active Directory - Corrigé" is the workshop's, not the prosit's return.
  if (/^(workshop|ws[ _-]?\d)|atelier/.test(n)) return "workshop";
  // A prosit's deck is its return (presented at the retour).
  if ((ext === "pptx" || ext === "ppt") && /prosit|pr[eé]sentation/.test(n)) return "return";
  if (/\bretour\b|[_ -]retour|return|correction|corrig[eé]|^pr\d*\.|^pr[ _-]/.test(n)) return "return";
  // The student's own aller (analysis of the subject), not the subject itself.
  if (/\baller\b|[_ -]aller|^pa\d*\.|^pa[ _-]/.test(n)) return "aller";
  if (/sujet|subject|[eé]nonc[eé]/.test(n)) return "subject";
  if (/annale|past[ _-]?exam|partiel|examen[ _-]?blanc|sujet[ _-]?d['’ _-]?examen/.test(n)) return "past_exam";
  if (/workshop|\bws[ _-]?\d|^ws\d|atelier/.test(n)) return "workshop";
  return EXT_KIND[ext] ?? "other";
}

export function groupNumber(text: string): number | null {
  const m = GROUP_RE.exec(text);
  return m ? Number(m[2]) : null;
}
export function unitMatch(text: string): { word: string; number: number } | null {
  const m = UNIT_RE.exec(text);
  return m ? { word: m[1]!, number: Number(m[2]) } : null;
}

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

/** Minimal YAML frontmatter reader: top-level `key: value` pairs only. */
export function frontmatter(text: string): Record<string, string> {
  if (!text.startsWith("---")) return {};
  const end = text.indexOf("\n---", 3);
  if (end < 0) return {};
  const out: Record<string, string> = {};
  for (const line of text.slice(3, end).split("\n")) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (m && m[2]) out[m[1]!] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

/** "Prosit 7 - Automatisation PowerShell" → "Automatisation PowerShell"; "Index Bloc 2 - SI et Sécurité" → "SI et Sécurité". */
function titleAfterDash(name: string): string | null {
  const i = name.indexOf(" - ");
  return i >= 0 ? name.slice(i + 3).trim() : null;
}

interface Walked {
  rel: string;
  size: number;
  mtimeMs: number;
}

function walk(root: string, limit = MAX_FILES): Walked[] {
  const out: Walked[] = [];
  const stack = [root];
  while (stack.length && out.length < limit) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name.toLowerCase())) stack.push(full);
      } else if (e.isFile()) {
        try {
          const st = statSync(full);
          out.push({ rel: relative(root, full).split(sep).join("/"), size: st.size, mtimeMs: st.mtimeMs });
        } catch {
          /* vanished */
        }
        if (out.length >= limit) break;
      }
    }
  }
  return out;
}

interface UnitAcc {
  group: number | null;
  number: number | null;
  word: string | null;
  title: string | null;
  status: string | null;
  notes: LibraryNote[];
  files: LibraryFile[];
  folders: Map<string, number>;
}

export interface LibraryIndex {
  overview: LibraryOverview;
  units: Map<string, LibraryUnit>;
  groupFolders: Map<number, string>;
}

/** The folder that ends with the segment matching `re`, e.g. "Bloc 2/Prosit 7" for "Bloc 2/Prosit 7/scripts/a.ps1". */
function folderUpTo(rel: string, re: RegExp): string | null {
  const parts = rel.split("/").slice(0, -1);
  const i = parts.findIndex((p) => re.test(p));
  return i >= 0 ? parts.slice(0, i + 1).join("/") : null;
}

/** Where files for a unit go: its existing folder, else "<group folder>/<Word> <n>". */
export function targetFolder(index: LibraryIndex, group: number | null, unit: number | null): string {
  const existing = index.units.get(unitId(group, unit))?.folder;
  if (existing) return existing;
  const g = group === null ? "Divers" : (index.groupFolders.get(group) ?? `Bloc ${group}`);
  return unit === null ? g : `${g}/${index.overview.unitWord} ${unit}`;
}

export const unitId = (group: number | null, number: number | null) =>
  `${group === null ? "nogroup" : `b${group}`}-${number === null ? "general" : `u${number}`}`;

export function buildIndex(roots: LibraryRoots): LibraryIndex {
  const units = new Map<string, UnitAcc>();
  const groupInfo = new Map<number | null, { word: string; title: string | null; notes: LibraryNote[] }>();
  const unit = (g: number | null, n: number | null) => {
    const id = unitId(g, n);
    let u = units.get(id);
    if (!u) units.set(id, (u = { group: g, number: n, word: null, title: null, status: null, notes: [], files: [], folders: new Map() }));
    if (!groupInfo.has(g)) groupInfo.set(g, { word: "Bloc", title: null, notes: [] });
    return u;
  };
  let fileCount = 0;
  let noteCount = 0;

  // 1. Notes: frontmatter first, then the path.
  const notesRoot = roots.vault ? resolve(roots.vault, roots.vaultCoursesDir) : "";
  if (notesRoot && existsSync(notesRoot)) {
    for (const w of walk(notesRoot)) {
      if (!w.rel.toLowerCase().endsWith(".md")) continue;
      noteCount++;
      const name = basename(w.rel, ".md");
      let fm: Record<string, string> = {};
      try {
        fm = frontmatter(readFileSync(join(notesRoot, w.rel), "utf8").slice(0, 4000));
      } catch {
        /* unreadable */
      }
      const note: LibraryNote = {
        path: relative(roots.vault, join(notesRoot, w.rel)).split(sep).join("/"),
        title: fm.titre || fm.title || name,
        type: fm.type || null,
        status: fm.statut || fm.status || null,
        mtime: new Date(w.mtimeMs).toISOString(),
        created: fm.date_creation || fm.date || fm.created || null,
      };
      const g = groupNumber(fm.bloc ?? "") ?? groupNumber(w.rel);
      const dir = w.rel.includes("/") ? w.rel.slice(0, w.rel.lastIndexOf("/")) : "";
      const um = unitMatch(name) ?? unitMatch(dir);
      const isGroupIndex = /^(type: )?(bloc|hub|index)$/i.test(fm.type ?? "") || /^index\b/i.test(name);
      if (isGroupIndex && g !== null && !um) {
        unit(g, null);
        const gi = groupInfo.get(g)!;
        gi.title ??= titleAfterDash(name);
        gi.notes.push(note);
        continue;
      }
      const u = unit(g, um?.number ?? null);
      u.notes.push(note);
      if (um) {
        u.word ??= cap(um.word);
        const t = titleAfterDash(name);
        if (t && (!u.title || /prosit|chapitre|chapter/i.test(fm.type ?? ""))) u.title = t;
        if (fm.type && /prosit/i.test(fm.type)) u.status = note.status;
      }
    }
  }

  // 2. Course files.
  const groupFolders = new Map<number, string>();
  const words = new Map<string, number>();
  if (roots.courses && existsSync(roots.courses)) {
    for (const w of walk(roots.courses)) {
      fileCount++;
      const name = basename(w.rel);
      const ext = extname(name).slice(1).toLowerCase();
      const g = groupNumber(w.rel);
      const um = unitMatch(w.rel);
      const u = unit(g, um?.number ?? null);
      if (um) {
        u.word ??= cap(um.word);
        words.set(cap(um.word), (words.get(cap(um.word)) ?? 0) + 1);
        const f = folderUpTo(w.rel, UNIT_RE);
        if (f) u.folders.set(f, (u.folders.get(f) ?? 0) + 1);
        // No note title yet: "Prosit 8 - Réseaux d'entreprise" (folder made by the Moodle sync) gives one.
        if (f && !u.title) u.title = titleAfterDash(f.split("/").pop()!) ?? null;
        // Or the prosit page the Moodle sync filed in it: "Parcours - Prosit 2 - Statistique descriptive.html".
        const fromPage = /^Parcours - \S+ \d{1,2} - (.+)\.html$/i.exec(name)?.[1];
        if (fromPage && !u.title) u.title = fromPage;
      }
      if (g !== null && !groupFolders.has(g)) {
        const gf = folderUpTo(w.rel, GROUP_RE);
        if (gf && !gf.includes("/")) groupFolders.set(g, gf);
      }
      u.files.push({
        root: "courses",
        path: w.rel,
        name,
        ext,
        size: w.size,
        mtime: new Date(w.mtimeMs).toISOString(),
        kind: roots.kindOf?.(w.rel) ?? (PAPERS_DIR.test(dirname(w.rel)) && !["image"].includes(EXT_KIND[ext] ?? "") ? "past_exam" : fileKind(name, ext)),
        preview: previewMode(ext, w.size),
      });
    }
  }

  // 3. The files a prosit's page links to (its workshop's statement and solution, kept in "Parcours/res").
  if (roots.courses && existsSync(roots.courses))
    for (const u of units.values())
      for (const page of u.files.filter((f) => f.root === "courses" && /^parcours - /i.test(f.name) && f.ext === "html" && f.size < 20_000_000)) {
        let html = "";
        try {
          html = readFileSync(join(roots.courses, page.path), "utf8");
        } catch {
          continue;
        }
        for (const m of html.matchAll(/href="([^"#?:]+\.(pdf|docx?|pptx?|xlsx?|zip|ipynb|py|sql|csv))"/gi)) {
          const rel = normalize(join(dirname(page.path), decodeURIComponent(m[1]!.replace(/&amp;/g, "&"))))
            .split(sep)
            .join("/");
          if (rel.startsWith("..") || u.files.some((f) => f.path === rel)) continue;
          let st;
          try {
            st = statSync(join(roots.courses, rel));
          } catch {
            continue;
          }
          const name = basename(rel);
          const ext = extname(name).slice(1).toLowerCase();
          u.files.push({
            root: "courses",
            path: rel,
            name,
            ext,
            size: st.size,
            mtime: st.mtime.toISOString(),
            kind: "workshop",
            preview: previewMode(ext, st.size),
          });
        }
      }

  const out = new Map<string, LibraryUnit>();
  const groups = new Map<number | null, LibraryGroup>();
  for (const [g, info] of groupInfo) {
    groups.set(g, {
      number: g,
      label: g === null ? "" : `${info.word} ${g}`,
      title: info.title ?? "",
      notes: info.notes.sort((a, b) => a.title.localeCompare(b.title)),
      units: [],
    });
  }
  for (const [id, u] of units) {
    if (u.number === null && !u.files.length && !u.notes.length) continue;
    const kindOrder: LibraryFileKind[] = [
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
    u.files.sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) || a.path.localeCompare(b.path));
    const latest = [...u.files, ...u.notes].reduce<string | null>((m, f) => (!m || f.mtime > m ? f.mtime : m), null);
    const folder = [...u.folders.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const label = u.number === null ? "" : `${u.word ?? "Unité"} ${u.number}`;
    const summary = {
      id,
      group: u.group,
      number: u.number,
      label,
      title: u.title ?? "",
      fileCount: u.files.length,
      noteCount: u.notes.length,
      hasSubject: u.files.some((f) => f.kind === "subject"),
      hasReturn: u.files.some((f) => f.kind === "return"),
      status: u.status,
      updatedAt: latest,
    };
    const grp = groups.get(u.group)!;
    grp.units.push(summary);
    out.set(id, {
      ...summary,
      groupTitle: [grp.label, grp.title].filter(Boolean).join(" — "),
      notes: u.notes,
      files: u.files,
      links: [],
      folder,
      dates: { startsOn: null, endsOn: null },
      deadlines: [],
      exams: [],
    });
  }
  const sortedGroups = [...groups.values()]
    .filter((g) => g.units.length || g.notes.length)
    .sort((a, b) => (a.number === null ? 1 : b.number === null ? -1 : b.number - a.number));
  for (const g of sortedGroups) g.units.sort((a, b) => (a.number ?? 999) - (b.number ?? 999));

  return {
    overview: {
      configured: { courses: Boolean(roots.courses && existsSync(roots.courses)), vault: Boolean(notesRoot && existsSync(notesRoot)) },
      vaultName: roots.vault ? roots.vaultName || basename(roots.vault) : null,
      groups: sortedGroups,
      scannedAt: new Date().toISOString(),
      fileCount,
      noteCount,
      recent: [...out.values()]
        .flatMap((u) =>
          u.files
            .filter((f) => f.kind !== "data" && f.kind !== "other")
            .map((f) => ({
              unitId: u.id,
              unitLabel: u.label,
              unitTitle: u.title,
              name: f.name,
              root: f.root,
              path: f.path,
              preview: f.preview,
              mtime: f.mtime,
            })),
        )
        .sort((a, b) => b.mtime.localeCompare(a.mtime))
        .slice(0, 8),
      inboxCount: 0,
      unitWord: [...words.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Unit",
    },
    units: out,
    groupFolders,
  };
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchIndex(index: LibraryIndex, query: string, limit = 30): LibrarySearchHit[] {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const hits: (LibrarySearchHit & { score: number })[] = [];
  const match = (text: string) => {
    const t = norm(text);
    return terms.every((w) => t.includes(w));
  };
  for (const u of index.units.values()) {
    const ctx = `${u.groupTitle} ${u.label} ${u.title}`;
    if (u.number !== null && match(`${ctx} ${u.title}`)) hits.push({ unitId: u.id, unitLabel: u.label, kind: "unit", title: u.title || u.label, score: 0 });
    for (const n of u.notes)
      if (match(`${ctx} ${n.title}`))
        hits.push({ unitId: u.id, unitLabel: u.label, kind: "note", title: n.title, root: "vault", path: n.path, preview: "markdown", score: 1 });
    for (const f of u.files)
      if (match(`${ctx} ${f.path}`))
        hits.push({
          unitId: u.id,
          unitLabel: u.label,
          kind: "file",
          title: f.name,
          root: f.root,
          path: f.path,
          preview: f.preview,
          score: f.kind === "data" || f.kind === "other" ? 3 : 2,
        });
  }
  return hits
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(({ score: _s, ...h }) => h);
}

/** Resolves a client-supplied relative path inside a root; null if it escapes (`..`, symlinks) or does not exist. */
export function safeResolve(rootDir: string, rel: string): string | null {
  if (!rootDir || !rel || rel.includes("\0")) return null;
  const root = realpathSync(rootDir);
  const target = resolve(root, rel);
  if (target !== root && !target.startsWith(root + sep)) return null;
  if (!existsSync(target)) return null;
  const real = realpathSync(target);
  if (real !== root && !real.startsWith(root + sep)) return null;
  return statSync(real).isFile() ? real : null;
}

export function rootDir(roots: LibraryRoots, root: LibraryRoot): string {
  return root === "courses" ? roots.courses : root === "inbox" ? (roots.inbox ?? "") : roots.vault;
}

export const MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
};
