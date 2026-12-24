import { useEffect, useState, type RefObject } from "react";
import { useLife } from "../realm/alive";

/**
 * True while somebody is there: the thing is on the screen and the hand moved in the last ten
 * seconds. A picture that lives only then costs nothing to a page left open.
 */
export function useNear(box: RefObject<HTMLElement | null>, rest = 10_000) {
  const life = useLife();
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || !life) return setNear(false);
    let timer = 0;
    let seen = false;
    let last = 0;
    const sleep = () => ((timer = 0), setNear(false));
    const wake = () => {
      const now = performance.now();
      if (!seen || document.hidden || (timer && now - last < 1000)) return;
      last = now;
      clearTimeout(timer);
      timer = window.setTimeout(sleep, rest);
      setNear(true);
    };
    const io = new IntersectionObserver(([e]) => {
      seen = !!e?.isIntersecting;
      if (seen) wake();
      else (clearTimeout(timer), sleep());
    });
    io.observe(el);
    const on = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
    for (const k of on) addEventListener(k, wake, { passive: true, capture: true });
    return () => {
      clearTimeout(timer);
      io.disconnect();
      for (const k of on) removeEventListener(k, wake, { capture: true });
    };
  }, [box, life, rest]);
  return near;
}
