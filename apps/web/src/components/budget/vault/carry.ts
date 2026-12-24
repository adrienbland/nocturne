import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { calmMotion } from "../../../lib/transition";

const COIN = `<svg viewBox="0 0 40 40" width="100%" height="100%"><circle cx="20" cy="20" r="18" fill="#d9b765" stroke="#3f2f14" stroke-width="2"/><circle cx="20" cy="20" r="13" fill="none" stroke="#8b6f3c" stroke-width="1.5"/><path d="M8 15A13 13 0 0 1 26 8" fill="none" stroke="#f3dc9b" stroke-width="2.500" stroke-linecap="round"/></svg>`;
type Where = Element | string | null | undefined;
const boxOf = (w: Where) => (typeof w === "string" ? document.querySelector(w) : w)?.getBoundingClientRect();

/** Coins go from one place to another in a curve, then the place they reach nods. Nothing to see when movement is not wanted. */
export function fly(from: Where, to: Where, n = 9): Promise<void> {
  const a = boxOf(from);
  const target = typeof to === "string" ? document.querySelector(to) : to;
  const b = target?.getBoundingClientRect();
  if (!a || !b || calmMotion() || document.hidden) return Promise.resolve();
  const at = (r: DOMRect) => [r.left + r.width / 2, r.top + r.height * 0.4] as const;
  const [x0, y0] = at(a);
  const [x1, y1] = at(b);
  const high = Math.min(y0, y1) - 60 - Math.abs(x1 - x0) * 0.12;
  const all = Array.from({ length: n }, (_, i) => {
    const el = document.createElement("span");
    el.className = "v-flying";
    el.setAttribute("aria-hidden", "true");
    const s = 18 + ((i * 7) % 9);
    el.style.width = el.style.height = `${s}px`;
    el.innerHTML = COIN;
    document.body.append(el);
    const j = (k: number) => (((i * 53 + k * 31) % 17) / 17 - 0.5) * 46;
    const frames = Array.from({ length: 9 }, (_, k) => {
      const f = k / 8;
      const x = (1 - f) * (x0 + j(1)) + f * (x1 + j(2) * 0.5);
      const y = (1 - f) ** 2 * y0 + 2 * f * (1 - f) * high + f * f * y1;
      return { transform: `translate(${x - s / 2}px, ${y - s / 2}px) rotate(${f * 300 + i * 40}deg) scaleX(${(0.35 + 0.65 * Math.abs(Math.cos(f * 7 + i))).toFixed(2)})`, opacity: k === 0 || k === 8 ? 0 : 1 };
    });
    const run = el.animate(frames, { duration: 560, delay: i * 34, easing: "cubic-bezier(.45,.05,.55,.95)", fill: "both" });
    return run.finished.catch(() => undefined).then(() => el.remove());
  });
  setTimeout(() => nod(target!), 520);
  return Promise.all(all).then(() => undefined);
}
/** Receives something: a small weight, then back. */
export function nod(el: Element | null) {
  if (!el || calmMotion()) return;
  el.animate([{ transform: "none" }, { transform: "translateY(4px) scale(1.012,.985)" }, { transform: "translateY(-2px)" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,.7,.3,1)" });
}

/**
 * Takes something by the hand and puts it on something else: at once with the mouse, after a short press
 * with a finger (so that the page still scrolls). Places are marked data-drop="id". What is carried hangs
 * from the pointer and swings behind it.
 */
export function useCarry(drop: (what: string, on: string) => void, fits: (what: string, on: string) => boolean = (a, b) => a !== b) {
  const [state, setState] = useState<{ what: string; over: string | null } | null>(null);
  const hand = useRef<HTMLDivElement>(null);
  const clean = useRef<(() => void) | null>(null);
  const live = useRef({ drop, fits });
  live.current = { drop, fits };
  useEffect(() => () => clean.current?.(), []);
  const take = useCallback((e: ReactPointerEvent, what: string) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const finger = e.pointerType !== "mouse";
    const [x0, y0] = [e.clientX, e.clientY];
    let [x, y] = [x0, y0];
    let on = false;
    let lean = 0;
    let over: string | null = null;
    const show = () => hand.current && ((hand.current.style.transform = `translate(${x}px, ${y}px)`), hand.current.style.setProperty("--lean", `${lean.toFixed(1)}deg`));
    const start = () => {
      on = true;
      document.body.style.cursor = "grabbing";
      setState({ what, over: null });
      requestAnimationFrame(show);
      if (finger) navigator.vibrate?.(12);
    };
    const wait = finger ? window.setTimeout(start, 330) : 0;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      const dx = m.clientX - x;
      [x, y] = [m.clientX, m.clientY];
      if (!on) {
        if (Math.hypot(x - x0, y - y0) < 7) return;
        if (finger) return stop();
        start();
      }
      lean = Math.max(-26, Math.min(26, lean * 0.8 - dx * 1.1));
      show();
      const place = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null;
      const next = place && live.current.fits(what, place) ? place : null;
      if (next !== over) setState({ what, over: (over = next) });
      // Near an edge of the window, the page follows.
      if (y < 90) scrollBy(0, -14);
      else if (y > innerHeight - 90) scrollBy(0, 14);
    };
    const hold = (t: TouchEvent) => on && t.preventDefault();
    const swallow = (c: MouseEvent) => (c.preventDefault(), c.stopPropagation());
    const up = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      const was = on;
      const place = over;
      stop();
      if (!was) return;
      // The click that ends a carry opens nothing.
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, true), 60);
      if (place && u.type === "pointerup") live.current.drop(what, place);
    };
    const key = (k: KeyboardEvent) => k.key === "Escape" && on && (k.stopPropagation(), stop());
    const stop = () => {
      clearTimeout(wait);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      removeEventListener("touchmove", hold);
      removeEventListener("keydown", key, true);
      document.body.style.cursor = "";
      clean.current = null;
      if (on) setState(null);
      on = false;
    };
    clean.current?.();
    clean.current = stop;
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("touchmove", hold, { passive: false });
    addEventListener("keydown", key, true);
  }, []);
  return { state, take, hand };
}
