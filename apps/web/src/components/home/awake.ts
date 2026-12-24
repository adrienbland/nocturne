import { useEffect, useState, type RefObject } from "react";
import { useLife } from "../realm/alive";

/**
 * What moves by itself does so while somebody is there: ten seconds after the last gesture the
 * element loses its `data-awake`, and what is drawn on it comes to rest (docs/DIRECTION.md).
 */
export function useAwake(box: RefObject<HTMLElement | null>) {
  const life = useLife();
  useEffect(() => {
    const el = box.current;
    if (!el || life < 2) return;
    let timer = 0;
    let shown = false;
    let last = 0;
    const rest = () => ((timer = 0), delete el.dataset.awake);
    const wake = () => {
      const now = performance.now();
      if (!shown || document.hidden || (timer && now - last < 1000)) return;
      last = now;
      clearTimeout(timer);
      el.dataset.awake = "";
      timer = window.setTimeout(rest, 10_000);
    };
    const look = new IntersectionObserver(([e]) => {
      shown = !!e?.isIntersecting;
      if (shown) wake();
      else (clearTimeout(timer), rest());
    });
    look.observe(el);
    const on = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
    for (const k of on) addEventListener(k, wake, { passive: true, capture: true });
    return () => {
      clearTimeout(timer);
      rest();
      look.disconnect();
      for (const k of on) removeEventListener(k, wake, { capture: true });
    };
  }, [life]);
}

/** True while somebody moves, types or scrolls, and for ten seconds after. */
export function useHere() {
  const life = useLife();
  const [here, setHere] = useState(true);
  useEffect(() => {
    if (life < 2) return;
    let last = performance.now();
    let timer = 0;
    const look = () => {
      const left = last + 10_000 - performance.now();
      if (left > 0) timer = window.setTimeout(look, left);
      else ((timer = 0), setHere(false));
    };
    const wake = () => {
      last = performance.now();
      if (!timer) (setHere(true), look());
    };
    look();
    const on = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
    for (const k of on) addEventListener(k, wake, { passive: true });
    return () => {
      clearTimeout(timer);
      for (const k of on) removeEventListener(k, wake);
    };
  }, [life]);
  return here;
}
