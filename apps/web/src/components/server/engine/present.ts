import { useEffect } from "react";
import { life } from "../../realm/alive";

/**
 * Alive while you are there: `data-present` stands on the page as long as the hand moved in the last
 * seconds, and the scenes of the server (engine.css) only move under it. At rest nothing is drawn.
 */
const REST = 9000;
export function usePresent() {
  useEffect(() => {
    const d = document.documentElement.dataset;
    let id: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    const off = () => (clearTimeout(id), (id = undefined), delete d.present);
    const look = () => {
      const left = REST - (performance.now() - last);
      if (left <= 0 || document.hidden) off();
      else id = setTimeout(look, left);
    };
    const on = () => {
      last = performance.now();
      if (id || life() < 2) return;
      d.present = "";
      id = setTimeout(look, REST);
    };
    const kinds = ["pointermove", "pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const k of kinds) addEventListener(k, on, { passive: true });
    on();
    return () => {
      for (const k of kinds) removeEventListener(k, on);
      off();
    };
  }, []);
}
