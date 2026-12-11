import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../i18n";

/** Close on Escape, restore focus, lock scroll. */
function useDismiss(onClose: () => void) {
  const prev = useRef<Element | null>(null);
  useEffect(() => {
    prev.current = document.activeElement;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = overflow;
      (prev.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);
}

/** Centered dialog on desktop, bottom sheet on mobile. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useDismiss(onClose);
  const t = useT();
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink-950/75 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`panel w-full animate-sheet-in rounded-b-none bg-ink-900 p-5 pb-safe sm:rounded-xl sm:p-6 ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="title text-xl">{title}</h2>
          <button className="pill-ghost size-9 px-0" onClick={onClose} aria-label={t("common.close")}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Right-side drawer (full screen on mobile). */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useDismiss(onClose);
  const t = useT();
  return (
    <div className="fixed inset-0 z-40 bg-ink-950/60 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside role="dialog" aria-modal="true" aria-label={title} className="absolute inset-y-0 right-0 flex w-full animate-drawer-in flex-col border-l border-ink-700 bg-ink-900 sm:max-w-md">
        <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
          <h2 className="title text-lg">{title}</h2>
          <button className="pill-ghost size-9 px-0" onClick={onClose} aria-label={t("common.close")}>
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto p-5 pb-safe">{children}</div>
      </aside>
    </div>
  );
}
