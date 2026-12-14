import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

/**
 * Unpacks a zip (a OneDrive / Teams / Moodle download) one file at a time, never trusting
 * the paths inside: each file is written as `<dest(name)>/<base name>`, so "../" can't escape.
 */

export interface UnzippedFile {
  /** Path inside the zip ("Bloc 2/Prosit 7/sujet.pdf"): helps to guess where it belongs. */
  zipPath: string;
  name: string;
  abs: string;
  size: number;
}

export const ZIP_LIMITS = { files: 2000, totalBytes: 2 * 1024 ** 3, fileBytes: 300 * 1024 ** 2 };

const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._[^/]*|~\$[^/]*)(\/|$)/i;

export async function unzip(zipAbs: string, dest: (zipPath: string, name: string) => string, safeName: (n: string) => string): Promise<{ files: UnzippedFile[]; skipped: number }> {
  // Names decoded here, not by yauzl: it rejects the whole zip on one odd path ("../x"), and only base names are used anyway.
  const zip = await yauzl.openPromise(zipAbs, { lazyEntries: true, decodeStrings: false, validateEntrySizes: true });
  const files: UnzippedFile[] = [];
  let skipped = 0;
  let total = 0;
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
      const raw = entry.fileName as unknown as Buffer;
      const path = yauzl
        .getFileNameLowLevel(entry.generalPurposeBitFlag, raw, entry.extraFields, false)
        .replace(/\\/g, "/")
        .replace(/^(\.\.?\/|\/)+/, "");
      if (path.endsWith("/") || JUNK.test(path)) continue;
      // Encrypted (bit 0), oversized or over the totals: skipped, reported.
      if (entry.generalPurposeBitFlag & 1 || entry.uncompressedSize > ZIP_LIMITS.fileBytes || files.length >= ZIP_LIMITS.files || total + entry.uncompressedSize > ZIP_LIMITS.totalBytes) {
        skipped++;
        continue;
      }
      const name = safeName(path.split("/").pop() || "file");
      const dir = dest(path, name);
      mkdirSync(dir, { recursive: true });
      const abs = join(dir, name);
      // Counts real bytes too: a lying header cannot write more than announced.
      let written = 0;
      const guard = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          written += chunk.length;
          cb(written > entry.uncompressedSize || written > ZIP_LIMITS.fileBytes ? new Error("zip entry larger than announced") : null, chunk);
        },
      });
      await pipeline(await zip.openReadStreamPromise(entry), guard, createWriteStream(abs));
      total += written;
      files.push({ zipPath: path, name, abs, size: written });
    }
  } finally {
    zip.close();
  }
  return { files, skipped };
}
