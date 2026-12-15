import { useSyncExternalStore } from "react";

/** Which global overlays are open. */
export interface UiState {
  palette: boolean;
  focus: boolean;
  day: boolean;
  scratch: boolean;
  notifs: boolean;
  /** Contract preselected when the focus sheet opens. */
  focusContractId?: string;
}

let state: UiState = { palette: false, focus: false, day: false, scratch: false, notifs: false };
const listeners = new Set<() => void>();

export function setUi(patch: Partial<UiState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
export function useUi(): UiState {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
}

/** True when the viewport is at least `min` px wide (reactive). */
export function useMinWidth(min: number): boolean {
  const q = `(min-width: ${min}px)`;
  return useSyncExternalStore(
    (l) => {
      const m = matchMedia(q);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => matchMedia(q).matches
  );
}
