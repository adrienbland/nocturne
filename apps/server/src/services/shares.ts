import type Database from "better-sqlite3";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Files and texts shared by link. The browser encrypts them before sending: the server keeps
 * bytes it cannot read, and the key travels only in the part of the link after "#".
 */

export const SHARE_MAX = 200 * 1024 * 1024;
export interface Share {
  id: string;
  kind: "file" | "text";
  /** The owner's own reminder of what it is; never given by the public link. */
  label: string;
  /** Encrypted name and type, base64: opaque here. */
  meta: string;
  size: number;
  createdAt: string;
  expiresAt: string;
  maxDownloads: number | null;
  downloads: number;
}
interface Row {
  id: string;
  kind: Share["kind"];
  label: string;
  meta: string;
  size: number;
  created_at: string;
  expires_at: string;
  max_downloads: number | null;
  downloads: number;
}
const shape = (r: Row): Share => ({
  id: r.id,
  kind: r.kind,
  label: r.label,
  meta: r.meta,
  size: r.size,
  createdAt: r.created_at,
  expiresAt: r.expires_at,
  maxDownloads: r.max_downloads,
  downloads: r.downloads,
});

export class Shares {
  private dir: string;
  constructor(
    private db: Database.Database,
    dataDir: string,
  ) {
    this.dir = join(dataDir, "shares");
  }
  path = (id: string) => join(this.dir, id);

  async add(body: Readable, o: { kind: Share["kind"]; label: string; meta: string; hours: number; max: number | null }): Promise<Share> {
    mkdirSync(this.dir, { recursive: true });
    const id = randomBytes(12).toString("base64url");
    try {
      // Counted as it comes: the size announced may be missing, or false.
      let left = SHARE_MAX;
      const count = new Transform({
        transform: (chunk: Buffer, _enc, done) => ((left -= chunk.length) < 0 ? done(Object.assign(new Error("Too big."), { statusCode: 413 })) : done(null, chunk)),
      });
      await pipeline(body, count, createWriteStream(this.path(id)));
      const now = Date.now();
      const { size } = await stat(this.path(id));
      this.db
        .prepare("INSERT INTO hub_shares (id, kind, label, meta, size, created_at, expires_at, max_downloads) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, o.kind, o.label, o.meta, size, new Date(now).toISOString(), new Date(now + o.hours * 3_600_000).toISOString(), o.max);
    } catch (e) {
      await rm(this.path(id), { force: true });
      throw e;
    }
    return this.get(id)!;
  }

  /** Null once expired or used up, as if it had never existed. */
  get(id: string, now = new Date()): Share | null {
    const r = this.db.prepare("SELECT * FROM hub_shares WHERE id = ?").get(id) as Row | undefined;
    if (!r || r.expires_at <= now.toISOString() || (r.max_downloads !== null && r.downloads >= r.max_downloads) || !existsSync(this.path(id))) return null;
    return shape(r);
  }
  /** Counts one download; false when there is none left (two at the same instant included). */
  take(id: string, now = new Date()): boolean {
    return (
      this.db
        // The last one ends the share now: the file stays ten more minutes, the time to finish.
        .prepare("UPDATE hub_shares SET downloads = downloads + 1, expires_at = CASE WHEN downloads + 1 >= max_downloads THEN @now ELSE expires_at END WHERE id = @id AND expires_at > @now AND (max_downloads IS NULL OR downloads < max_downloads)")
        .run({ id, now: now.toISOString() }).changes > 0
    );
  }
  list = () => (this.db.prepare("SELECT * FROM hub_shares ORDER BY created_at DESC").all() as Row[]).map(shape);
  async remove(id: string) {
    this.db.prepare("DELETE FROM hub_shares WHERE id = ?").run(id);
    if (/^[\w-]+$/.test(id)) await rm(this.path(id), { force: true });
  }
  /** Ten minutes after its end: the last download may still be running. */
  async clean(now = new Date()) {
    const late = new Date(now.getTime() - 10 * 60_000).toISOString();
    for (const s of this.list()) if (s.expiresAt <= late) await this.remove(s.id);
  }
}
