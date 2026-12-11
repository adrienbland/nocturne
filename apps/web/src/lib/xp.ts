import type { XpChange } from "@nocturne/shared";

/** App-wide bus for XP feedback (floating essence, level-up banner). */
type Listener = (c: XpChange) => void;
const listeners = new Set<Listener>();

export function emitXp(change: XpChange | null | undefined) {
  if (change && change.deltaXp !== 0) listeners.forEach((l) => l(change));
}
export function onXp(l: Listener) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
