import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "wouter";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Runs a change of the page inside a view transition; at once where the browser has none. */
export function withTransition(change: () => void) {
  if (!document.startViewTransition || reducedMotion() || document.hidden) return change();
  const vt = document.startViewTransition(() => flushSync(change));
  // A transition cut short by the next one is not an error.
  vt.finished.catch(() => undefined);
  vt.ready.catch(() => undefined);
}

/** Every link and `navigate()` of the app goes through the transition (wouter's `aroundNav`). */
export function usePageTransitions() {
  const router = useRouter() as { aroundNav: (nav: (to: string, o?: unknown) => void, to: string, o?: unknown) => void };
  useEffect(() => {
    const before = router.aroundNav;
    router.aroundNav = (nav, to, o) => {
      const same = new URL(to, location.href).pathname === location.pathname;
      if (same) return before(nav, to, o);
      withTransition(() => {
        before(nav, to, o);
        // A new page starts at its top, except when the link points inside it.
        if (!to.includes("#")) window.scrollTo(0, 0);
      });
    };
    return () => void (router.aroundNav = before);
  }, [router]);
}
