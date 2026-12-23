import { useSyncExternalStore } from "react";

/** A line said by the house, at the foot of the window. The next one takes its place. */
export interface Said {
  id: number;
  text: string;
  /** Who said it first. */
  by?: string;
  /** Something walks at the foot of the window: said at the top. */
  high?: boolean;
}
let said: Said | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const listeners = new Set<() => void>();
const set = (s: Said | null) => ((said = s), listeners.forEach((l) => l()));

export function whisper(text: string, { by, ms, high }: { by?: string; ms?: number; high?: boolean } = {}) {
  clearTimeout(timer);
  set({ id: ++seq, text, by, high });
  // Long enough to be read twice.
  timer = setTimeout(() => set(null), ms ?? Math.max(4200, 1800 + (text.length + (by?.length ?? 0)) * 75));
}
export const hush = () => (clearTimeout(timer), said && set(null));
export const useWhisper = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => said);
