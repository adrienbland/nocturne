import { useEffect, useRef, useState } from "react";
import { calmMotion } from "../../../lib/transition";

/** A figure that runs to its new value when it changes under the eyes; never when it is first shown. */
export function useTally(value: number, ms = 480): number {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    if (calmMotion() || document.hidden) return void setShown((at.current = value));
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(now) {
      const f = Math.min(1, (now - t0) / ms);
      setShown((at.current = f === 1 ? value : Math.round(from + (value - from) * (1 - (1 - f) ** 3))));
      if (f < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}
