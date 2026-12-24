import type { ParamDef, PlaceId } from "./sim/core";

/**
 * A run in one short text: its seed and what was changed from the usual settings. It goes in an
 * address, so a run can be sent, or taken up again days later.
 *   "7~mutation:1.4~population:96"
 */
export interface Setup {
  seed: number;
  params: Record<string, number>;
}
export function write({ seed, params }: Setup, defs: ParamDef[]): string {
  const moved = defs.filter((p) => params[p.id] !== undefined && params[p.id] !== p.value).map((p) => `${p.id}:${params[p.id]}`);
  return [String(seed), ...moved].join("~");
}
/** What the text says, inside what the settings allow; null when it says nothing. */
export function read(text: string | null, defs: ParamDef[]): Setup | null {
  if (!text) return null;
  const [first, ...rest] = text.split("~");
  const seed = Math.floor(Number(first));
  if (!(seed >= 1 && seed <= 999_999)) return null;
  const params: Record<string, number> = Object.fromEntries(defs.map((p) => [p.id, p.value]));
  for (const r of rest) {
    const [id, v] = r.split(":");
    const p = defs.find((d) => d.id === id);
    const n = Number(v);
    if (!p || !v || !Number.isFinite(n)) continue;
    const max = p.choice ? p.min + p.choice - 1 : p.max;
    params[p.id] = Math.max(p.min, Math.min(max, n));
  }
  return { seed, params };
}

/* ── The last run of this device ── */
const KEY = "nocturne.lab.last";
export interface Last {
  place: PlaceId;
  code: string;
  /** Generations (or seconds) it had reached. */
  reached: number;
  at: number;
}
export function lastRun(): Last | null {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "null") as Last | null;
    return l && typeof l.place === "string" && typeof l.code === "string" ? l : null;
  } catch {
    return null;
  }
}
export function keepLast(l: Last) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* private window: nothing to take up again */
  }
}
/* What the last run had learned: only for this device, one world at a time. */
const MIND = "nocturne.lab.mind";
export function keepMind(world: PlaceId, mind: unknown) {
  try {
    const text = JSON.stringify({ world, mind });
    if (text.length < 1_500_000) localStorage.setItem(MIND, text);
    else localStorage.removeItem(MIND);
  } catch {
    /* too big or refused: the run starts again from its settings */
  }
}
export function lastMind(world: PlaceId): unknown {
  try {
    const m = JSON.parse(localStorage.getItem(MIND) ?? "null") as { world?: string; mind?: unknown } | null;
    return m?.world === world ? m.mind : null;
  } catch {
    return null;
  }
}
