import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "wouter";
import { ahead } from "./ahead";
import { getPrefs } from "./prefs";
import { pass, passageTo } from "../components/realm/spells/passages";

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Less movement, asked by the system or by the "Calme" setting. */
export const calmMotion = () => reducedMotion() || getPrefs().life === 0;

let last = 0;
let turn = 0;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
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

/**
 * What was pressed becomes the title of what it opens: the name in the link travels to the heading
 * that says the same words on the new page. When none does, it only fades with the old page.
 */
let pressed: Element | null = null;
const carried = (a: Element | null) => (a?.closest("#page") ? (a.querySelector<HTMLElement>("[data-carry], .title") ?? a.closest<HTMLElement>(".title")) : null);
function carry(from: HTMLElement | null, change: () => void) {
  if (!from) return change;
  const words = from.textContent?.trim();
  from.style.viewTransitionName = "carried";
  return () => {
    change();
    from.style.viewTransitionName = "";
    const to = [...document.querySelectorAll<HTMLElement>("#page h1, #page h2, [role=dialog] h2")].find((h) => h !== from && !h.contains(from) && h.textContent?.trim() === words);
    if (!to) return;
    to.style.viewTransitionName = "carried";
    setTimeout(() => (to.style.viewTransitionName = ""), 700);
  };
}

/** Every link and `navigate()` of the app goes through the transition (wouter's `aroundNav`). */
export function usePageTransitions() {
  const router = useRouter() as { aroundNav: (nav: (to: string, o?: unknown) => void, to: string, o?: unknown) => void };
  useEffect(() => {
    const before = router.aroundNav;
    const press = (e: MouseEvent) => {
      pressed = (e.target as Element | null)?.closest?.("a") ?? null;
      setTimeout(() => (pressed = null));
    };
    document.addEventListener("click", press, true);
    router.aroundNav = (nav, to, o) => {
      const same = new URL(to, location.href).pathname === location.pathname;
      const from = "startViewTransition" in document && !calmMotion() ? carried(pressed) : null;
      if ((same && !from) || (o as { replace?: boolean } | undefined)?.replace) return before(nav, to, o);
      const go = () => withTransition(
        carry(from, () => {
          before(nav, to, o);
          // A new page starts at its top, except when the link points inside it.
          if (!to.includes("#")) window.scrollTo(0, 0);
        }),
        passageTo(to),
      );
      // The page opens whole rather than empty: its code is waited for, its figures only for a blink.
      const mine = ++turn;
      const { code, data } = same ? { code: null, data: null } : ahead(to);
      if (!code && !data) return go();
      const at = location.pathname;
      void Promise.all([code && Promise.race([code, pause(600)]), data && Promise.race([data, pause(140)])]).then(() => void (mine === turn && location.pathname === at && go()));
    };
    return () => (document.removeEventListener("click", press, true), void (router.aroundNav = before));
  }, [router]);
}
