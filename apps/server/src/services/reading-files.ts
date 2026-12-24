import type { ReadingBook, ReadingFile } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { bestOf, readFileName } from "./reading-text.js";
import { unzip } from "./unzip.js";

/**
 * The files the user brings himself: comic archives (CBZ, ZIP) or loose pictures. Each becomes a folder
 * of numbered pictures in DATA_DIR/reading/files; the archive itself is not kept.
 */
type Ext = "jpg" | "png" | "webp" | "gif" | "avif";
export const PICTURE: Record<Ext, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif" };
type PageOf = [ext: Ext, width: number, height: number];

/** What a picture is, by its first bytes, and its size; null when it is not one. */
export function sniff(b: Buffer): PageOf | null {
  const ok = (e: Ext, w: number, h: number): PageOf | null => (w > 0 && h > 0 && w < 60_000 && h < 200_000 ? [e, w, h] : null);
  const s = (a: number, z: number) => b.toString("latin1", a, z);
  if (b.length < 30) return null;
  if (s(0, 8) === "\x89PNG\r\n\x1a\n") return ok("png", b.readUInt32BE(16), b.readUInt32BE(20));
  if (s(0, 4) === "GIF8") return ok("gif", b.readUInt16LE(6), b.readUInt16LE(8));
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") {
    const kind = s(12, 16);
    if (kind === "VP8X") return ok("webp", 1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3));
    if (kind === "VP8L") return ok("webp", 1 + (b.readUInt16LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff));
    return ok("webp", b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1]!;
      if (m === 0xff) {
        i++;
        continue;
      }
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return ok("jpg", b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (s(4, 8) === "ftyp" && /avi[fs]/.test(s(8, 32))) {
    const i = b.indexOf("ispe");
    return i > 0 && i + 16 <= b.length ? ok("avif", b.readUInt32BE(i + 8), b.readUInt32BE(i + 12)) : null;
  }
  return null;
}
const HEAD = 512 * 1024;
function look(abs: string): PageOf | null {
  const size = statSync(abs).size;
  const b = Buffer.alloc(Math.min(size, HEAD));
  const f = openSync(abs, "r");
  try {
    readSync(f, b, 0, b.length, 0);
  } finally {
    closeSync(f);
  }
  return sniff(b);
}

interface Row {
  id: string;
  title: string;
  chapter: number | null;
  series_id: number | null;
  size: number;
  pages_json: string;
  added_at: string;
  page: number;
  offset: number;
  read_at: string | null;
}
const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const refuse = (status: number, message: string) => Object.assign(new Error(message), { status });

export class ReadingFiles {
  private dir: string;
  constructor(
    private db: Database.Database,
    dataDir: string,
  ) {
    this.dir = join(dataDir, "reading", "files");
  }
  /** Where an upload is written before it is looked at. */
  room() {
    const d = join(this.dir, `.in-${randomUUID()}`);
    mkdirSync(d, { recursive: true });
    return d;
  }

  private shape = (r: Row): ReadingFile => ({
    id: r.id,
    title: r.title,
    chapter: r.chapter,
    seriesId: r.series_id,
    pages: (JSON.parse(r.pages_json) as PageOf[]).length,
    size: r.size,
    addedAt: r.added_at,
    page: r.page,
    offset: r.offset,
    readAt: r.read_at,
  });
  list = (seriesId?: number) =>
    (this.db.prepare(`SELECT * FROM reading_files ${seriesId === undefined ? "" : "WHERE series_id = ?"} ORDER BY title COLLATE NOCASE, chapter, added_at`).all(...(seriesId === undefined ? [] : [seriesId])) as Row[]).map(this.shape);
  private row(id: string): Row {
    const r = this.db.prepare("SELECT * FROM reading_files WHERE id = ?").get(id) as Row | undefined;
    if (!r) throw refuse(404, "Ce fichier n'est plus là.");
    return r;
  }
  one = (id: string) => this.shape(this.row(id));
  book(id: string): ReadingBook {
    const r = this.row(id);
    const same = this.list().filter((f) => f.id !== id && f.chapter !== null && r.chapter !== null && f.chapter > r.chapter && (r.series_id ? f.seriesId === r.series_id : f.title === r.title));
    const type = r.series_id ? (this.db.prepare("SELECT c.type FROM reading_series s JOIN reading_catalog c ON c.id = s.catalog_id WHERE s.id = ?").get(r.series_id) as { type: string | null } | undefined)?.type : null;
    return { ...this.shape(r), sizes: (JSON.parse(r.pages_json) as PageOf[]).map(([, w, h]) => [w, h]), next: same.sort((a, b) => a.chapter! - b.chapter!)[0]?.id ?? null, manga: type === "Manga" };
  }

  /** An archive: one entry per folder that holds pictures. */
  async archive(abs: string, name: string, hint = ""): Promise<ReadingFile[]> {
    const work = this.room();
    try {
      let n = 0;
      const { files } = await unzip(abs, () => join(work, String(n++)), (x) => x.replace(/[^\w.-]+/g, "_").slice(-80) || "x").catch(() => {
        throw refuse(415, `« ${name} » n'est pas une archive lisible. Il faut un CBZ ou un ZIP.`);
      });
      const by = new Map<string, { path: string; abs: string }[]>();
      for (const f of files) {
        const d = f.zipPath.split("/").slice(0, -1).join("/");
        by.set(d, [...(by.get(d) ?? []), { path: f.zipPath, abs: f.abs }]);
      }
      const made: ReadingFile[] = [];
      const own = readFileName(name);
      const folders = [...by].sort((a, b) => order.compare(a[0], b[0]));
      const full = folders.filter(([, l]) => l.some((f) => look(f.abs)));
      for (const [d, l] of full) {
        // A single folder says nothing the archive does not.
        const said = full.length > 1 ? readFileName(d) : own;
        const m = this.make(l, full.length > 1 ? { title: said.title || own.title || hint, chapter: said.chapter } : { title: own.title || hint || readFileName(d).title, chapter: own.chapter ?? readFileName(d).chapter });
        if (m) made.push(m);
      }
      if (!made.length) throw refuse(415, `Aucune image dans « ${name} ».`);
      return made;
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
  /** Loose pictures, in the order of their names. */
  pictures(list: { path: string; abs: string }[], name: string): ReadingFile {
    const m = this.make(list, readFileName(name));
    if (!m) throw refuse(415, "Ces fichiers ne sont pas des images reconnues.");
    return m;
  }
  private make(list: { path: string; abs: string }[], said: { title: string; chapter: number | null }): ReadingFile | null {
    const good = [...list].sort((a, b) => order.compare(a.path, b.path)).flatMap((f) => {
      const p = look(f.abs);
      return p ? [{ ...f, p }] : [];
    });
    if (!good.length) return null;
    const id = randomUUID();
    const to = join(this.dir, id);
    mkdirSync(to, { recursive: true });
    let size = 0;
    good.forEach((f, i) => {
      size += statSync(f.abs).size;
      renameSync(f.abs, join(to, `${i}.${f.p[0]}`));
    });
    const title = said.title || "Sans titre";
    // Its series is found by its name, when it is followed.
    const near = (this.db.prepare("SELECT s.id, s.title, c.alt_json FROM reading_series s LEFT JOIN reading_catalog c ON c.id = s.catalog_id").all() as { id: number; title: string; alt_json: string | null }[])
      .map((s) => ({ s, n: bestOf(title, [s.title, ...(JSON.parse(s.alt_json ?? "[]") as string[])]) }))
      .sort((a, b) => b.n - a.n)[0];
    this.db
      .prepare("INSERT INTO reading_files (id, title, chapter, series_id, size, pages_json, added_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, near && near.n >= 0.9 ? near.s.title : title, said.chapter, near && near.n >= 0.9 ? near.s.id : null, size, JSON.stringify(good.map((f) => f.p)), new Date().toISOString());
    return this.one(id);
  }

  page(id: string, n: number) {
    const [ext] = (JSON.parse(this.row(id).pages_json) as PageOf[])[n] ?? [];
    const abs = ext && join(this.dir, id, `${n}.${ext}`);
    if (!abs || !existsSync(abs)) throw refuse(404, "Cette page n'est plus là.");
    return { mime: PICTURE[ext], stream: createReadStream(abs), size: statSync(abs).size };
  }
  change(id: string, c: { title?: string; chapter?: number | null; seriesId?: number | null; page?: number; offset?: number; read?: boolean }): ReadingFile {
    this.row(id);
    const set: Record<string, unknown> = { title: c.title?.trim() || undefined, chapter: c.chapter, series_id: c.seriesId, page: c.page, offset: c.offset, read_at: c.read === undefined ? undefined : c.read ? new Date().toISOString() : null };
    const keys = Object.keys(set).filter((k) => set[k] !== undefined);
    if (keys.length) this.db.prepare(`UPDATE reading_files SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => set[k]), id);
    return this.one(id);
  }
  remove(id: string) {
    this.row(id);
    this.db.prepare("DELETE FROM reading_files WHERE id = ?").run(id);
    rmSync(join(this.dir, id), { recursive: true, force: true });
  }
}
