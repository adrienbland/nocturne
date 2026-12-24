import type { Story } from "./sim/core";
import type { Diary } from "./sim/journal";

/** What can be taken away from a run: its figures, a picture, a short film. */

export function give(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");

/** One line per generation, everything that was written down. Commas in the numbers and semicolons between: what a French spreadsheet opens. */
export function saveCsv(place: string, curves: Story, diary: Diary | null, french: boolean) {
  const cell = (v: number | undefined) => (v === undefined ? "" : french ? String(v).replace(".", ",") : String(v));
  const sep = french ? ";" : ",";
  const rows = new Map<number, Record<string, number>>();
  curves.x.forEach((x, i) => rows.set(x, Object.fromEntries(Object.entries(curves.y).map(([k, v]) => [k, v[i]!]))));
  for (const r of diary?.rows ?? []) rows.set(r.x, { ...rows.get(r.x), ...r.v, ...Object.fromEntries((r.acts ?? []).map((v, i) => [`time_${diary!.acts[i]}`, v])) });
  const keys = [...new Set([...rows.values()].flatMap((r) => Object.keys(r)))];
  const lines = [["x", ...keys].join(sep), ...[...rows].sort((a, b) => a[0] - b[0]).map(([x, r]) => [cell(x), ...keys.map((k) => cell(r[k]))].join(sep))];
  give(`nocturne-${place}-${stamp()}.csv`, new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
}

export const savePicture = (place: string, canvas: HTMLCanvasElement) => canvas.toBlob((b) => b && give(`nocturne-${place}-${stamp()}.png`, b), "image/png");

const KINDS = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];
export const canFilm = () => typeof MediaRecorder !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;
/** Films the picture until `stop` is called; the file is given at the end. */
export function film(place: string, canvas: HTMLCanvasElement, onEnd: () => void): () => void {
  const mimeType = KINDS.find((k) => MediaRecorder.isTypeSupported(k));
  const stream = canvas.captureStream(30);
  const r = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const parts: Blob[] = [];
  r.ondataavailable = (e) => e.data.size && parts.push(e.data);
  r.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    if (parts.length) give(`nocturne-${place}-${stamp()}.${mimeType?.includes("mp4") ? "mp4" : "webm"}`, new Blob(parts, { type: mimeType }));
    onEnd();
  };
  r.start(500);
  // A forgotten camera stops by itself.
  const end = setTimeout(() => r.state !== "inactive" && r.stop(), 60_000);
  return () => (clearTimeout(end), void (r.state !== "inactive" && r.stop()));
}
