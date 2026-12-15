import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useT } from "../i18n";

const CHECK_EVERY = 30 * 60_000;
// The registration callback can run again when the component remounts (logout/login): poll once per page.
let polling = false;

/**
 * A new deploy is never applied behind your back: the app says a version is ready and
 * reloads when you choose (an open page keeps working with the files it already has).
 */
export function UpdatePrompt() {
  const t = useT();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg || polling) return;
      polling = true;
      const check = () => {
        if (navigator.onLine && document.visibilityState === "visible") void reg.update().catch(() => undefined);
      };
      setInterval(check, CHECK_EVERY);
      document.addEventListener("visibilitychange", check);
    },
  });

  // Lazy pages from an older build may be gone after a deploy: Vite reports it here. Reload once (taking the
  // new version if it is waiting) instead of leaving a blank page.
  useEffect(() => {
    const onError = (e: Event) => {
      if (sessionStorage.getItem("nocturne.reloaded")) return;
      e.preventDefault();
      sessionStorage.setItem("nocturne.reloaded", "1");
      if (needRefresh) void updateServiceWorker(true);
      else location.reload();
    };
    window.addEventListener("vite:preloadError", onError);
    const clear = setTimeout(() => sessionStorage.removeItem("nocturne.reloaded"), 10_000);
    return () => {
      window.removeEventListener("vite:preloadError", onError);
      clearTimeout(clear);
    };
  }, [needRefresh, updateServiceWorker]);

  if (!needRefresh) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-md animate-sheet-in items-center gap-3 rounded-xl border border-ink-600 bg-ink-900/95 px-4 py-3 shadow-press backdrop-blur md:bottom-6 md:right-6 md:left-auto md:mx-0"
    >
      <span className="size-2 shrink-0 rounded-full bg-crimson-500" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-sm text-ivory-100">{t("update.ready")}</p>
      <button className="pill-ghost h-8 px-3 text-xs text-ivory-400" onClick={() => setNeedRefresh(false)}>
        {t("update.later")}
      </button>
      <button
        className="pill-red h-8 px-3 text-xs"
        onClick={() => {
          void updateServiceWorker(true);
          // The new version may not take over (another tab, a desktop webview): reload anyway.
          setTimeout(() => location.reload(), 1500);
        }}
      >
        {t("update.reload")}
      </button>
    </div>
  );
}
