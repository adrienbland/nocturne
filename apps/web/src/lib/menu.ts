import { useSyncExternalStore } from "react";
import type { IconName } from "../components/Icon";

/* ── Context menu store ─────────────────────────────────────────── */

export interface MenuItem {
  label: string;
  icon?: IconName;
  /** Keyboard shortcut shown on the right ("Suppr", "Ctrl+K"). */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Ticked item in a choice list (priority, type…). */
  checked?: boolean;
  run?: () => void;
  /** Opens a second level ("Déplacer vers…"). */
  children?: MenuEntry[];
}
export type MenuEntry = MenuItem | "sep" | null | false | "" | undefined;

export interface MenuState {
  x: number;
  y: number;
  title?: string;
  entries: MenuEntry[];
  /** Opened from a touch: shown as a bottom sheet. */
  touch: boolean;
}

let menu: MenuState | null = null;
const menuListeners = new Set<() => void>();
const emitMenu = () => menuListeners.forEach((l) => l());

export function openMenu(m: MenuState) {
  menu = m;
  emitMenu();
}
export function closeMenu() {
  if (!menu) return;
  menu = null;
  emitMenu();
}
export const useMenuState = () => useSyncExternalStore((l) => (menuListeners.add(l), () => menuListeners.delete(l)), () => menu);

/* ── Toasts ─────────────────────────────────────────────────────── */

export interface Toast {
  id: number;
  text: string;
  tone: "ok" | "err" | "info";
  action?: { label: string; run: () => void };
}
let toasts: Toast[] = [];
let nextId = 1;
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

export function toast(text: string, opts: { tone?: Toast["tone"]; action?: Toast["action"]; ms?: number } = {}) {
  const id = nextId++;
  toasts = [...toasts.slice(-3), { id, text, tone: opts.tone ?? "ok", action: opts.action }];
  emitToasts();
  setTimeout(() => dismissToast(id), opts.ms ?? (opts.action ? 8000 : 4000));
  return id;
}
export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emitToasts();
}
export const useToasts = () => useSyncExternalStore((l) => (toastListeners.add(l), () => toastListeners.delete(l)), () => toasts);

/** The older way, for plain http and for windows that refuse the clipboard. */
function copyByEvent(text: string) {
  let took = false;
  const give = (e: ClipboardEvent) => {
    e.clipboardData?.setData("text/plain", text);
    e.preventDefault();
    e.stopImmediatePropagation();
    took = e.clipboardData !== null;
  };
  document.addEventListener("copy", give, true);
  try {
    return document.execCommand("copy") && took;
  } catch {
    return false;
  } finally {
    document.removeEventListener("copy", give, true);
  }
}

/** Copies text and says so (nothing said when `done` is empty). False: it is shown instead, to be selected by hand. */
export async function copyText(text: string, done: string): Promise<boolean> {
  const ok = (await navigator.clipboard?.writeText(text).then(() => true, () => false)) || copyByEvent(text);
  if (!ok) toast(text, { tone: "info", ms: 8000 });
  else if (done) toast(done);
  return ok;
}

/* ── Text prompt (rename, new title…) ──────────────────────────── */

export interface Ask {
  title: string;
  value: string;
  label?: string;
  /** Select only the name, not the extension ("sujet" in "sujet.pdf"). */
  selectStem?: boolean;
  resolve: (v: string | null) => void;
}
let ask: Ask | null = null;
const askListeners = new Set<() => void>();
export function askText(o: Omit<Ask, "resolve">): Promise<string | null> {
  return new Promise((resolve) => {
    ask?.resolve(null);
    ask = { ...o, resolve };
    askListeners.forEach((l) => l());
  });
}
export function closeAsk(v: string | null) {
  const a = ask;
  ask = null;
  askListeners.forEach((l) => l());
  a?.resolve(v);
}
export const useAsk = () => useSyncExternalStore((l) => (askListeners.add(l), () => askListeners.delete(l)), () => ask);
