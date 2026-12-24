import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "wouter";
import { getPrefs } from "./prefs";
import { pass, passageTo } from "../components/realm/spells/passages";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Less movement, asked by the system or by the "Calme" setting. */
export const calmMotion = () => reducedMotion() || getPrefs().life === 0;

let last = 0;
/** Runs a change of the page inside a view transition; at once where the browser has none. `passage`: the space it enters, in its own manner. */
export function withTransition(change: () => void, passage?: string) {
  if (!document.startViewTransition || calmMotion() || document.hidden) return change();
  const root = document.documentElement;
  root.classList.add("vt");
  root.classList.toggle("vt-passage", !!passage);
  const was = passage ? document.getElementById("page")?.getBoundingClientRect() : undefined;
  const vt = document.startViewTransition(() => flushSync(change));
  const mine = ++last;
  // A transition cut short by the next one is not an error.
  let clear: (() => void) | undefined;
  vt.ready.then(() => void (passage && (clear = pass(passage, was)))).catch(() => undefined);
  vt.finished.catch(() => undefined).then(() => (clear?.(), void (mine === last && root.classList.remove("vt", "vt-passage"))));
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
      }, passageTo(to));
    };
    return () => void (router.aroundNav = before);
  }, [router]);
}
