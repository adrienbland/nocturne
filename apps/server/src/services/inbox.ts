import type { LibrarySuggestion } from "@nocturne/shared";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileKind, groupNumber, unitId, unitMatch, type LibraryIndex } from "./library.js";

/**
 * Import helpers: read what a dropped document says (text + links), then guess where it belongs.
 * Rules first (numbers in the name, then in the text), keywords of unit titles second. No AI needed.
 */

export interface Extracted {
  text: string;
  links: { url: string; label: string }[];
}

const MAX_TEXT = 6000;
const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  const clean = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, "")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180);
  return clean || "file";
}

function dedupeLinks(links: { url: string; label: string }[]) {
  const seen = new Map<string, { url: string; label: string }>();
  for (const l of links) {
    const url = l.url.replace(/[.,;]+$/, "");
    if (!/^https?:\/\//i.test(url) || url.length > 2000) continue;
    const prev = seen.get(url);
    if (!prev || (!prev.label && l.label)) seen.set(url, { url, label: l.label.trim().slice(0, 200) });
  }
  return [...seen.values()].slice(0, 200);
}

interface PdfTextItem {
  str: string;
  transform: number[];
}

export async function extractPdf(data: Uint8Array): Promise<Extracted> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  const doc = await task.promise;
  try {
    const parts: string[] = [];
    const links: { url: string; label: string }[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, 8); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items = content.items.filter((i): i is PdfTextItem & typeof i => "str" in i) as unknown as PdfTextItem[];
      // Keep the lines: a new baseline starts a new line (titles, "Date : …", "Salle : …" stay apart).
      if (parts.join(" ").length < MAX_TEXT)
        parts.push(items.map((i, k) => (k && Math.abs(i.transform[5]! - items[k - 1]!.transform[5]!) > 2 ? "\n" : k ? " " : "") + i.str).join(""));
      for (const a of (await page.getAnnotations()) as { subtype?: string; url?: string; rect?: number[] }[]) {
        if (a.subtype !== "Link" || !a.url || !a.rect) continue;
        const [x1, y1, x2, y2] = a.rect as [number, number, number, number];
        const label = items
          .filter((i) => i.transform[4]! >= x1 - 2 && i.transform[4]! <= x2 && i.transform[5]! >= y1 - 3 && i.transform[5]! <= y2 + 1)
          .map((i) => i.str)
          .join(" ")
          .replace(/\s+/g, " ");
        links.push({ url: a.url, label });
      }
    }
    const text = parts
      .join("\n")
      .replace(/[ \t]+/g, " ")
      .slice(0, MAX_TEXT);
    for (const m of text.match(URL_RE) ?? []) links.push({ url: m, label: "" });
    return { text, links: dedupeLinks(links) };
  } finally {
    await task.destroy();
  }
}

/**
 * The text of a PowerPoint (slide by slide) or Word file, read from its XML parts.
 * `max` bounds the text kept (long decks: the start is enough for a preview, not for revision).
 */
export async function officeText(absPath: string, ext: "pptx" | "docx", max = 200_000): Promise<string> {
  const yauzl = (await import("yauzl")).default;
  const zip = await yauzl.openPromise(absPath, { lazyEntries: true, validateEntrySizes: true });
  const parts = new Map<string, string>();
  const want = ext === "pptx" ? /^ppt\/slides\/slide(\d+)\.xml$/ : /^word\/document\.xml$/;
  try {
    await new Promise<void>((res, rej) => {
      zip.on("entry", (e: import("yauzl").Entry) => {
        if (!want.test(e.fileName) || e.uncompressedSize > 20_000_000) return zip.readEntry();
        zip.openReadStream(e, (err, stream) => {
          if (err || !stream) return rej(err);
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("end", () => (parts.set(e.fileName, Buffer.concat(chunks).toString("utf8")), zip.readEntry()));
          stream.on("error", rej);
        });
      });
      zip.on("end", () => res());
      zip.on("error", rej);
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  const num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0);
  const xmlText = (x: string, para: RegExp, run: RegExp) =>
    x
      .split(para)
      .map((p) => [...p.matchAll(run)].map((m) => m[1]).join(""))
      .filter((l) => l.trim())
      .join("\n")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  const out =
    ext === "pptx"
      ? [...parts]
          .sort((a, b) => num(a[0]) - num(b[0]))
          .map(([n, x]) => `[Diapo ${num(n)}]\n${xmlText(x, /<\/a:p>/, /<a:t>([^<]*)<\/a:t>/g)}`)
          .join("\n\n")
      : xmlText(parts.get("word/document.xml") ?? "", /<\/w:p>/, /<w:t[^>]*>([^<]*)<\/w:t>/g);
  return out.slice(0, max);
}

/** Never throws: an unreadable document just gives no text. */
export async function extractDocument(absPath: string): Promise<Extracted> {
  const ext = extname(absPath).slice(1).toLowerCase();
  try {
    if (ext === "pdf") return await extractPdf(new Uint8Array(await readFile(absPath)));
    if (ext === "ipynb") {
      const nb = JSON.parse(await readFile(absPath, "utf8")) as { cells?: { cell_type: string; source: string | string[] }[] };
      const text = (nb.cells ?? [])
        .filter((c) => c.cell_type === "markdown")
        .map((c) => (Array.isArray(c.source) ? c.source.join("") : c.source))
        .join("\n")
        .slice(0, MAX_TEXT);
      return { text, links: dedupeLinks((text.match(URL_RE) ?? []).map((url) => ({ url, label: "" }))) };
    }
    if (ext === "pptx" || ext === "docx") {
      const text = (await officeText(absPath, ext)).slice(0, MAX_TEXT);
      return { text, links: dedupeLinks((text.match(URL_RE) ?? []).map((url) => ({ url, label: "" }))) };
    }
    if (["md", "txt", "csv", "html", "htm"].includes(ext)) {
      const raw = (await readFile(absPath, "utf8")).slice(0, 200_000);
      const text = (ext.startsWith("htm") ? raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi, " ") : raw)
        .replace(/\s+/g, " ")
        .slice(0, MAX_TEXT);
      const md = [...raw.matchAll(/\[([^\]]{1,200})\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => ({ url: m[2]!, label: m[1]! }));
      const href = [...raw.matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]{0,300}?)<\/a>/gi)].map((m) => ({
        url: m[1]!,
        label: m[2]!.replace(/<[^>]+>/g, " "),
      }));
      return { text, links: dedupeLinks([...md, ...href, ...(raw.match(URL_RE) ?? []).map((url) => ({ url, label: "" }))]) };
    }
  } catch {
    /* unreadable or encrypted */
  }
  return { text: "", links: [] };
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const STOP = new Set(["avec", "dans", "pour", "les", "des", "une", "sur", "and", "the", "with", "from", "bonnes", "pratiques", "etat", "lieux"]);

/** Picks the most recent group that has this unit number (units restart at 1 in every block). */
function groupForUnit(index: LibraryIndex, unit: number): number | null {
  const candidates = [...index.units.values()].filter((u) => u.number === unit && u.group !== null).map((u) => u.group!);
  return candidates.length ? Math.max(...candidates) : null;
}

export function suggest(index: LibraryIndex, name: string, text: string): LibrarySuggestion {
  const ext = extname(name).slice(1).toLowerCase();
  let kind = fileKind(name, ext);
  const head = text.slice(0, 1500);
  if ((kind === "document" || kind === "other") && /\b(prosit|sujet)\s+aller\b|probl[eé]matique|mots[- ]cl[eé]s/i.test(head)) kind = "subject";
  if ((kind === "document" || kind === "slides") && /\bretour\b/i.test(name + " " + head.slice(0, 300))) kind = "return";

  const make = (
    group: number | null,
    unit: number | null,
    confidence: LibrarySuggestion["confidence"],
    reason: LibrarySuggestion["reason"],
  ): LibrarySuggestion => ({
    group,
    unit,
    unitId: group === null && unit === null ? null : unitId(group, unit),
    kind,
    confidence,
    reason,
  });

  for (const [source, reason] of [
    [name, "name"],
    [head, "text"],
  ] as const) {
    const u = unitMatch(source);
    const g = groupNumber(source) ?? groupNumber(name) ?? groupNumber(head);
    if (u) return g !== null ? make(g, u.number, "high", reason) : make(groupForUnit(index, u.number), u.number, "medium", reason);
  }

  // Keywords of known unit titles.
  const hay = norm(`${name} ${text}`);
  let best: { id: string; group: number | null; number: number | null; score: number } | null = null;
  for (const u of index.units.values()) {
    if (u.number === null || !u.title) continue;
    const words = [
      ...new Set(
        norm(u.title)
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3 && !STOP.has(w)),
      ),
    ];
    if (!words.length) continue;
    const hits = words.filter((w) => new RegExp(`\\b${w}\\b`).test(hay)).length;
    const score = hits / words.length + hits * 0.05;
    if (hits >= 2 && score >= 0.5 && (!best || score > best.score)) best = { id: u.id, group: u.group, number: u.number, score };
  }
  if (best) return make(best.group, best.number, "medium", "keywords");

  const g = groupNumber(name) ?? groupNumber(head);
  return make(g, null, "low", "none");
}
