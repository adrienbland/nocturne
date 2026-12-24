import { useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { useT } from "../i18n";
import { calmMotion } from "../lib/transition";
import { lastPress } from "./realm/air/touch";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** Open overlays, the last one on top: only it answers the keyboard. */
const open: object[] = [];
/** How the page scrolled before the first of them: given back by the last one, in whatever order they close. */
let overflow = "";

/** Close on Escape, keep Tab inside, give the focus back, stop the page behind from scrolling. */
export function useOverlay(box: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const el = box.current;
    const veil = el?.closest<HTMLElement>(".veil");
    if (!el || !veil || calmMotion()) return;
    const drawer = el.tagName === "ASIDE";
    const from = lastPress();
    // It grows out of what was pressed.
    if (from && !drawer && innerWidth >= 640) {
      const b = el.getBoundingClientRect();
      const [dx, dy] = [from.x - (b.left + b.width / 2), from.y - (b.top + b.height / 2)];
      el.animate([{ opacity: 0, transform: `translate(${dx * 0.8}px, ${dy * 0.8}px) scale(.25)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.9,.2,1)" });
    }
    // Closed, its picture goes back while the page is already yours again.
    return () => {
      const ghost = veil.cloneNode(true) as HTMLElement;
      queueMicrotask(() => {
        if (veil.isConnected) return;
        ghost.inert = true;
        ghost.setAttribute("aria-hidden", "true");
        ghost.style.pointerEvents = "none";
        ghost.style.animation = "none";
        const body = ghost.querySelector<HTMLElement>("[role=dialog]");
        body?.removeAttribute("role");
        document.body.append(ghost);
        body?.animate([{}, { transform: drawer ? "translateX(100%)" : innerWidth < 640 ? "translateY(100%)" : "translateY(14px) scale(.93)" }], { duration: 200, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" });
        const gone = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
        gone.finished.catch(() => undefined).then(() => ghost.remove());
      });
    };
  }, [box]);
  useEffect(() => {
    const me = {};
    if (!open.length) overflow = document.body.style.overflow;
    open.push(me);
    const before = document.activeElement as HTMLElement | null;
    // A field with autoFocus already has it; otherwise the panel takes it, so Tab starts inside.
    if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (open[open.length - 1] !== me) return;
      if (e.key === "Escape" && !e.defaultPrevented) return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const list = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!list.length) return e.preventDefault();
      const first = list[0]!;
      const last = list[list.length - 1]!;
      const at = document.activeElement;
      if (!box.current.contains(at)) (e.preventDefault(), first.focus());
      else if (e.shiftKey && (at === first || at === box.current)) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && at === last) (e.preventDefault(), first.focus());
    };
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      open.splice(open.indexOf(me), 1);
      window.removeEventListener("keydown", key);
      if (!open.length) document.body.style.overflow = overflow;
      // Only when nothing else took it meanwhile (the palette opened right after, for instance).
      if (!document.activeElement || document.activeElement === document.body) before?.focus?.({ preventScroll: true });
    };
  }, [box]);
}

/** Phone: pull the handle down to close. */
function useSwipeDown(box: RefObject<HTMLElement | null>, onClose: () => void) {
  const start = useRef<number | null>(null);
  const move = (y: number) => box.current && (box.current.style.transform = y > 0 ? `translateY(${y}px)` : "");
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch" || (e.target as HTMLElement).closest("button")) return;
      start.current = e.clientY;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void (start.current !== null && move(e.clientY - start.current)),
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      if (start.current === null) return;
      const far = e.clientY - start.current > 90;
      start.current = null;
      if (far) onClose();
      else move(0);
    },
    onPointerCancel: () => ((start.current = null), void move(0)),
    style: { touchAction: "none" } as const,
  };
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <button type="button" className="pill-ghost -mr-2 size-10 shrink-0 px-0 text-ivory-400" onClick={onClose} aria-label={t("common.close")}>
      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
    </button>
  );
}

/** Centred dialog on a computer, bottom sheet on a phone. `footer` stays visible while the content scrolls. */
export function Sheet({ title, onClose, children, wide, footer }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  const swipe = useSwipeDown(box, onClose);
  return (
    <div className="veil fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`panel flex max-h-[92dvh] w-full animate-sheet-up flex-col rounded-b-none rounded-t-2xl shadow-lift outline-none sm:max-h-[88dvh] sm:animate-sheet-in sm:rounded-xl ${wide ? "sm:max-w-2xl" : "sm:max-w-md"}`}
      >
        <div className="shrink-0 px-5 pt-2 sm:px-6 sm:pt-5" {...swipe}>
          <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-ink-600 sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between gap-4">
            <h2 className="title min-w-0 break-words text-xl">{title}</h2>
            <CloseButton onClose={onClose} />
          </div>
        </div>
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-6">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-ink-700 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Right-side drawer (full screen on a phone). */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useOverlay(box, onClose);
  return (
    <div className="veil fixed inset-0 z-40" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel absolute inset-y-0 right-0 flex w-full animate-drawer-in flex-col rounded-none shadow-lift outline-none sm:max-w-md"
      >
        <div className="flex min-h-16 items-center justify-between gap-4 px-5 pt-safe">
          <h2 className="title text-xl">{title}</h2>
          <CloseButton onClose={onClose} />
        </div>
        <div className="scrollbar-thin flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2">{children}</div>
      </aside>
    </div>
  );
}
