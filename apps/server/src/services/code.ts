import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import yauzl from "yauzl";

/**
 * Code projects for the in-app editor: plain folders under <data>/code/<id>, with a meta.json.
 * Imported from a course file or zip (text files only) or started empty.
 */

export type CodeLang = "python" | "node" | "bash" | "powershell";
export interface CodeProject {
  id: string;
  name: string;
  lang: CodeLang;
  entry: string;
  source: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CODE_LIMITS = { files: 300, fileBytes: 256 * 1024, totalBytes: 2 * 1024 * 1024 };
const TEXT = new Set(
  "py js mjs cjs ts sh bash ps1 psm1 psd1 bat cmd txt md json csv tsv yml yaml xml html htm css sql ini cfg conf toml env log c h cpp hpp cs java php rb go rs ipynb".split(
    " ",
  ),
);
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|node_modules|__pycache__|\.git|\.venv|venv|\._[^/]*)(\/|$)/i;
const META = ".nocturne.json";

export const langOf = (path: string): CodeLang | null => {
  const e = extname(path).slice(1).toLowerCase();
  return e === "py"
    ? "python"
    : ["js", "mjs", "cjs"].includes(e)
      ? "node"
      : ["sh", "bash"].includes(e)
        ? "bash"
        : ["ps1", "psm1"].includes(e)
          ? "powershell"
          : null;
};
const isText = (path: string) => TEXT.has(extname(path).slice(1).toLowerCase()) || /(^|\/)(Makefile|Dockerfile|README)$/i.test(path);

/** A relative path we accept inside a project. */
export function cleanPath(p: string): string | null {
  const c = p.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!c || c.length > 240 || /[\0]/.test(c)) return null;
  const parts = c.split("/");
  if (parts.some((s) => !s || s === "." || s === "..")) return null;
  if (c === META) return null;
  return c;
}

/** The most likely file to run: main/index/app of the language, else its first file. */
export function guessEntry(paths: string[], lang?: CodeLang): { lang: CodeLang; entry: string } {
  const counts = new Map<CodeLang, number>();
  for (const p of paths) {
    const l = langOf(p);
    if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  const l = lang ?? [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "python";
  const mine = paths.filter((p) => langOf(p) === l).sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  const entry =
    mine.find((p) => /(^|\/)(main|index|app|run|start)\.[a-z0-9]+$/i.test(p)) ??
    mine[0] ??
    paths[0] ??
    (l === "python" ? "main.py" : l === "node" ? "main.js" : l === "bash" ? "main.sh" : "main.ps1");
  return { lang: l, entry };
}

export class CodeStore {
  readonly dir: string;
  constructor(dataDir: string) {
    this.dir = join(dataDir, "code");
    mkdirSync(this.dir, { recursive: true });
  }

  private root(id: string) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return null;
    const r = join(this.dir, id);
    return existsSync(join(r, META)) ? r : null;
  }

  list(): CodeProject[] {
    return readdirSync(this.dir)
      .map((id) => this.meta(id))
      .filter((m): m is CodeProject => !!m)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  meta(id: string): CodeProject | null {
    const r = this.root(id);
    if (!r) return null;
    try {
      return JSON.parse(readFileSync(join(r, META), "utf8")) as CodeProject;
    } catch {
      return null;
    }
  }

  private writeMeta(m: CodeProject) {
    writeFileSync(join(this.dir, m.id, META), JSON.stringify(m, null, 2));
  }

  files(id: string): Record<string, string> | null {
    const r = this.root(id);
    if (!r) return null;
    const out: Record<string, string> = {};
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const abs = join(d, e.name);
        const rel = relative(r, abs).split(sep).join("/");
        if (rel === META) continue;
        if (e.isDirectory()) walk(abs);
        else if (e.isFile()) out[rel] = readFileSync(abs, "utf8");
      }
    };
    walk(r);
    return out;
  }

  create(name: string, files: Record<string, string>, opts: { lang?: CodeLang; source?: string | null } = {}): CodeProject {
    const id = randomUUID();
    const r = join(this.dir, id);
    mkdirSync(r, { recursive: true });
    const paths = Object.keys(files);
    const g = guessEntry(paths, opts.lang);
    if (!paths.length) files = { [g.entry]: starter(g.lang) };
    for (const [p, c] of Object.entries(files)) {
      const abs = join(r, p);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, c);
    }
    const now = new Date().toISOString();
    const m: CodeProject = {
      id,
      name: name.slice(0, 120) || "Projet",
      lang: g.lang,
      entry: g.entry,
      source: opts.source ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.writeMeta(m);
    return m;
  }

  update(id: string, patch: Partial<Pick<CodeProject, "name" | "lang" | "entry">>): CodeProject | null {
    const m = this.meta(id);
    if (!m) return null;
    const next = { ...m, ...patch, updatedAt: new Date().toISOString() };
    this.writeMeta(next);
    return next;
  }

  /** Writes one file; null when the path or the size is refused. */
  write(id: string, path: string, content: string): boolean {
    const r = this.root(id);
    const p = cleanPath(path);
    if (!r || !p || Buffer.byteLength(content) > CODE_LIMITS.fileBytes) return false;
    const abs = resolve(r, p);
    if (!abs.startsWith(r + sep)) return false;
    const all = this.files(id) ?? {};
    const total = Object.entries(all).reduce((n, [k, v]) => n + (k === p ? 0 : Buffer.byteLength(v)), 0) + Buffer.byteLength(content);
    if (total > CODE_LIMITS.totalBytes || (!(p in all) && Object.keys(all).length >= CODE_LIMITS.files)) return false;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    this.update(id, {});
    return true;
  }

  remove(id: string, path?: string): boolean {
    const r = this.root(id);
    if (!r) return false;
    if (path === undefined) {
      rmSync(r, { recursive: true, force: true });
      return true;
    }
    const p = cleanPath(path);
    if (!p) return false;
    const abs = resolve(r, p);
    if (!abs.startsWith(r + sep) || !existsSync(abs)) return false;
    rmSync(abs, { force: true });
    this.update(id, {});
    return true;
  }
}

const starter = (l: CodeLang) =>
  l === "python"
    ? 'nom = input("Ton nom ? ")\nprint(f"Bonjour {nom} !")\n'
    : l === "node"
      ? 'console.log("Bonjour depuis Node", process.version);\n'
      : l === "bash"
        ? '#!/usr/bin/env bash\necho "Bonjour depuis $(uname -s)"\n'
        : 'Write-Output "Bonjour depuis PowerShell $($PSVersionTable.PSVersion)"\n';

/** Text files of one course file (itself) or a zip (its text entries), within the limits. */
export async function readImport(abs: string): Promise<{ files: Record<string, string>; skipped: number }> {
  const files: Record<string, string> = {};
  let skipped = 0;
  let total = 0;
  const add = (path: string, buf: Buffer) => {
    const p = cleanPath(path);
    if (
      !p ||
      JUNK.test(p) ||
      !isText(p) ||
      buf.length > CODE_LIMITS.fileBytes ||
      total + buf.length > CODE_LIMITS.totalBytes ||
      Object.keys(files).length >= CODE_LIMITS.files ||
      buf.includes(0)
    ) {
      skipped++;
      return;
    }
    files[p] = buf.toString("utf8");
    total += buf.length;
  };
  if (extname(abs).toLowerCase() !== ".zip") {
    if (statSync(abs).size > CODE_LIMITS.fileBytes) return { files, skipped: 1 };
    add(abs.split(sep).pop()!, readFileSync(abs));
    return { files: withNotebooks(files), skipped };
  }
  const zip = await yauzl.openPromise(abs, { lazyEntries: true, decodeStrings: false, validateEntrySizes: true });
  const raw: [string, Buffer][] = [];
  try {
    for (;;) {
      const entry = await new Promise<yauzl.Entry | null>((res, rej) => {
        zip.once("entry", res);
        zip.once("end", () => res(null));
        zip.once("error", rej);
        zip.readEntry();
      });
      if (!entry) break;
      zip.removeAllListeners("entry").removeAllListeners("end").removeAllListeners("error");
      const path = yauzl
        .getFileNameLowLevel(entry.generalPurposeBitFlag, entry.fileName as unknown as Buffer, entry.extraFields, false)
        .replace(/\\/g, "/")
        .replace(/^(\.\.?\/|\/)+/, "");
      if (path.endsWith("/")) continue;
      if (
        entry.generalPurposeBitFlag & 1 ||
        entry.uncompressedSize > CODE_LIMITS.fileBytes ||
        !isText(path) ||
        JUNK.test(path) ||
        raw.length >= CODE_LIMITS.files
      ) {
        skipped++;
        continue;
      }
      const chunks: Buffer[] = [];
      let n = 0;
      for await (const c of await zip.openReadStreamPromise(entry)) {
        n += (c as Buffer).length;
        if (n > CODE_LIMITS.fileBytes) break;
        chunks.push(c as Buffer);
      }
      raw.push([path, Buffer.concat(chunks)]);
    }
  } finally {
    zip.close();
  }
  // A zip with everything under one folder: that folder becomes the project root.
  const tops = new Set(raw.map(([p]) => p.split("/")[0]));
  const strip = tops.size === 1 && raw.every(([p]) => p.includes("/"));
  for (const [p, b] of raw) add(strip ? p.slice(p.indexOf("/") + 1) : p, b);
  return { files: withNotebooks(files), skipped };
}

/** Each notebook also as a runnable .py: code cells in order, markdown as comments, "# %%" between. */
export function withNotebooks(files: Record<string, string>): Record<string, string> {
  for (const [p, c] of Object.entries(files)) {
    if (!/\.ipynb$/i.test(p)) continue;
    const py = p.replace(/\.ipynb$/i, ".py");
    if (files[py] !== undefined) continue;
    try {
      const nb = JSON.parse(c) as { cells?: { cell_type: string; source: string | string[] }[] };
      const text = (nb.cells ?? [])
        .map((cell) => {
          const src = Array.isArray(cell.source) ? cell.source.join("") : cell.source;
          if (cell.cell_type === "code")
            return `# %%\n${src
              .split("\n")
              .filter((l) => !/^\s*[!%]/.test(l))
              .join("\n")}`;
          if (cell.cell_type === "markdown")
            return `# %% [markdown]\n${src
              .split("\n")
              .map((l) => `# ${l}`)
              .join("\n")}`;
          return "";
        })
        .filter(Boolean)
        .join("\n\n");
      files[py] = text + "\n";
    } catch {
      /* not a notebook after all */
    }
  }
  return files;
}
