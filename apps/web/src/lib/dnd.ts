import { useRef, useState, type DragEvent as ReactDragEvent } from "react";

/**
 * Drag and drop inside Nocturne (an inbox card onto a unit, a course file onto another unit)
 * and from the desktop (files, whole folders, links).
 */

export type DragPayload = { t: "inbox"; id: string; name: string } | { t: "file"; path: string; name: string; unitId: string };
const MIME = "application/x-nocturne";

/** A File that remembers where it sat in a dropped folder ("Prosit 7/sujet.pdf"). */
export type PathFile = File & { relPath?: string };

export function dragProps(p: DragPayload) {
  return {
    draggable: true,
    onDragStart: (e: ReactDragEvent) => {
      e.dataTransfer.setData(MIME, JSON.stringify(p));
      e.dataTransfer.setData("text/plain", p.name);
      e.dataTransfer.effectAllowed = "move";
      document.body.dataset.dragging = p.t;
    },
    onDragEnd: () => delete document.body.dataset.dragging,
  };
}

export const isOwnDrag = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes(MIME);
export const hasFiles = (e: { dataTransfer: DataTransfer | null }) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
const hasUrl = (e: { dataTransfer: DataTransfer | null }) => {
  const types = Array.from(e.dataTransfer?.types ?? []);
  return !types.includes("Files") && !types.includes(MIME) && types.includes("text/uri-list");
};

export function readPayload(e: { dataTransfer: DataTransfer | null }): DragPayload | null {
  try {
    return JSON.parse(e.dataTransfer?.getData(MIME) || "null") as DragPayload | null;
  } catch {
    return null;
  }
}

/** Every file of a drop, walking into dropped folders (Chrome, Edge, Firefox, Safari). */
export async function droppedFiles(dt: DataTransfer): Promise<PathFile[]> {
  const entries = Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.())
    .filter((x): x is FileSystemEntry => !!x);
  if (!entries.length || !entries.some((e) => e.isDirectory)) return Array.from(dt.files);
  const out: PathFile[] = [];
  const walk = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (out.length >= 500) return;
    if (entry.isFile) {
      const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
      if (!/^(\.|~\$|Thumbs\.db$|desktop\.ini$)/i.test(f.name)) out.push(Object.assign(f, { relPath: `${prefix}${f.name}` }));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      // readEntries returns at most ~100 entries per call.
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}

export interface DropHandlers {
  onFiles?: (files: PathFile[]) => void;
  onPayload?: (p: DragPayload) => void;
  onUrl?: (url: string, label: string) => void;
  /** Refuse a payload (a file dropped on the unit it is already in). */
  accepts?: (p: DragPayload | null) => boolean;
}

/** Spread on an element to make it a drop target; `over` is true while something hovers it. */
export function useDropTarget(h: DropHandlers) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const wants = (e: ReactDragEvent) => (isOwnDrag(e) && !!h.onPayload) || (hasFiles(e) && !!h.onFiles) || (hasUrl(e) && !!h.onUrl);
  return {
    over,
    props: {
      onDragEnter: (e: ReactDragEvent) => {
        if (!wants(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      },
      onDragOver: (e: ReactDragEvent) => {
        if (!wants(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = isOwnDrag(e) ? "move" : hasUrl(e) ? "link" : "copy";
      },
      onDragLeave: (e: ReactDragEvent) => {
        if (!wants(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      },
      onDrop: (e: ReactDragEvent) => {
        if (!wants(e)) return;
        e.preventDefault();
        e.stopPropagation(); // the page-wide "drop to inbox" must not also take it
        depth.current = 0;
        setOver(false);
        delete document.body.dataset.dragging;
        if (isOwnDrag(e)) {
          const p = readPayload(e);
          if (p && (h.accepts?.(p) ?? true)) h.onPayload?.(p);
        } else if (hasFiles(e)) void droppedFiles(e.dataTransfer).then((f) => f.length && h.onFiles?.(f));
        else {
          const url = (e.dataTransfer.getData("text/uri-list") || "").split(/\r?\n/).find((l) => l && !l.startsWith("#"));
          if (url && /^https?:\/\//i.test(url)) h.onUrl?.(url, e.dataTransfer.getData("text/plain") === url ? "" : e.dataTransfer.getData("text/plain").slice(0, 200));
        }
      },
    },
  };
}
