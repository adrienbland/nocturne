import { useSyncExternalStore } from "react";

/** What covers the window while it is asked for: at most one. */
export type Overlay = { kind: "coffin" } | { kind: "candle" } | { kind: "night" } | { kind: "prop"; art: string } | null;
let now: Overlay = null;
const listeners = new Set<() => void>();
export const show = (o: Overlay) => ((now = o), listeners.forEach((l) => l()));
export const shown = () => now;
export const useShown = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => now);
/** The moon's observatory, from any moon of the app. */
export const openNight = () => show({ kind: "night" });
