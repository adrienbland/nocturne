import { getPrefs } from "./prefs";

/**
 * System notifications: native Windows toasts inside the desktop app (Tauri), browser notifications otherwise.
 * In the browser they only show while the tab is in the background (the page itself says the rest).
 */

type TauriCore = { invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T> };
const core = (): TauriCore | null => (window as unknown as { __TAURI__?: { core?: TauriCore } }).__TAURI__?.core ?? null;

export const isDesktopApp = () => core() !== null;

export function notifyPermission(): "granted" | "denied" | "default" | "unsupported" {
  if (isDesktopApp()) return "granted";
  return "Notification" in window ? Notification.permission : "unsupported";
}

export async function askNotifyPermission(): Promise<boolean> {
  const c = core();
  if (c) return c.invoke<string>("plugin:notification|request_permission").then((p) => p === "granted", () => true);
  if (!("Notification" in window)) return false;
  return (await Notification.requestPermission()) === "granted";
}

export function notify(title: string, body: string, opts: { force?: boolean } = {}) {
  if (!getPrefs().notify && !opts.force) return;
  const c = core();
  if (c) {
    void c.invoke("plugin:notification|notify", { options: { title, body } }).catch(() => undefined);
    return;
  }
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible" && !opts.force) return;
  try {
    const n = new Notification(title, { body, icon: "/icon.svg", tag: `${title}:${body}`.slice(0, 64) });
    n.onclick = () => (window.focus(), n.close());
  } catch {
    /* some mobile browsers only allow notifications from the service worker */
  }
}

/* ── Desktop app (Tauri) commands ─────────────────────────────── */

export interface DesktopInfo {
  version: string;
  autostart: boolean;
}
export const desktopInfo = () => core()?.invoke<DesktopInfo>("desktop_info") ?? Promise.resolve(null);
export const desktopCheckUpdates = () => core()?.invoke<string>("check_updates");
export const desktopChangeServer = () => core()?.invoke("change_server");
