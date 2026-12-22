import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "wouter";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let last = 0;
/** Runs a change of the page inside a view transition; at once where the browser has none. */
export function withTransition(change: () => void) {
  if (!document.startViewTransition || reducedMotion() || document.hidden) return change();
  const root = document.documentElement;
  root.classList.add("vt");
  const vt = document.startViewTransition(() => flushSync(change));
  const mine = ++last;
  // A transition cut short by the next one is not an error.
  vt.ready.catch(() => undefined);
  vt.finished.catch(() => undefined).then(() => void (mine === last && root.classList.remove("vt")));
}

/** Every link and `navigate()` of the app goes through the transition (wouter's `aroundNav`). */
export function usePageTransitions() {
  const router = useRouter() as { aroundNav: (nav: (to: string, o?: unknown) => void, to: string, o?: unknown) => void };
  useEffect(() => {
    const before = router.aroundNav;
    router.aroundNav = (nav, to, o) => {
      const same = new URL(to, location.href).pathname === location.pathname;
      if (same || (o as { replace?: boolean } | undefined)?.replace) return before(nav, to, o);
      withTransition(() => {
        before(nav, to, o);
        // A new page starts at its top, except when the link points inside it.
        if (!to.includes("#")) window.scrollTo(0, 0);
      });
    };
    return () => void (router.aroundNav = before);
  }, [router]);
}
