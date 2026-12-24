import { createEngine, readBrain } from "./sim";
import type { BrainData, PlaceId } from "./sim/core";

/** A brain as a file: to keep, to send to someone, to bring back. */
export function saveFile(b: BrainData) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(b)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `nocturne-${b.world}-${b.generation}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Does a real engine take it? The senses of a world may have changed since it was saved. */
export function works(brain: BrainData): boolean {
  const e = createEngine(brain.world, { seed: 1, brain, replay: true });
  e.tick();
  return e.accepted;
}

/** Nothing from a file is trusted: its outline, then its weights, are tried on a real engine. */
export async function readFile(file: File, world: PlaceId): Promise<{ brain: BrainData } | { problem: "size" | "shape" | "world" }> {
  if (file.size > 1_000_000) return { problem: "size" };
  try {
    const raw = JSON.parse(await file.text()) as { world?: unknown };
    if (raw?.world !== world) return { problem: typeof raw?.world === "string" ? "world" : "shape" };
    const brain = readBrain(raw, world);
    if (!brain) return { problem: "shape" };
    return works(brain) ? { brain } : { problem: "shape" };
  } catch {
    return { problem: "shape" };
  }
}

/** Opens the file chooser. */
export const pickFile = () =>
  new Promise<File | null>((resolve) => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = "application/json,.json";
    i.onchange = () => resolve(i.files?.[0] ?? null);
    i.oncancel = () => resolve(null);
    i.click();
  });
