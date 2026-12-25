import { useLayoutEffect, useRef } from "react";
import { calmMotion } from "../../lib/transition";

/** The pictures already drawn, by name and width: coming back to a page does not draw them again. */
const kept = new Map<string, HTMLCanvasElement>();
function keep(key: string, c: HTMLCanvasElement) {
  const copy = document.createElement("canvas");
  copy.width = c.width;
  copy.height = c.height;
  copy.getContext("2d")!.drawImage(c, 0, 0);
  kept.set(key, copy);
  if (kept.size > 16) kept.delete(kept.keys().next().value!);
}

/**
 * A still picture made by code, sharp at the size it is shown. `box` is its own frame, in its own units:
 * left, top, width, height. It is drawn again only when `id` or its size changes.
 * `name`: kept under that name for the next visits, and drawn once the page around it is there.
 */
export function Drawing({ id, name, box, draw, className = "", label }: { id: string; name?: string; box: readonly [number, number, number, number]; draw: (g: CanvasRenderingContext2D) => void; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef(draw);
  last.current = draw;
  useLayoutEffect(() => {
    const c = ref.current!;
    let done = 0;
    let waiting = 0;
    const paint = () => {
      const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!w || w === done) return;
      done = c.width = w;
      c.height = Math.round((w * box[3]) / box[2]);
      const g = c.getContext("2d")!;
      const k = w / box[2];
      const key = `${name}:${id}:${w}`;
      const old = name ? kept.get(key) : undefined;
      if (old) return g.drawImage(old, 0, 0);
      const now = () => {
        g.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k);
        last.current(g);
        if (name) keep(key, c);
      };
      clearTimeout(waiting);
      if (!name) return now();
      // After the passage that brings the page in.
      waiting = window.setTimeout(now, 550);
      if (!calmMotion()) c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], 950);
    };
    paint();
    const o = new ResizeObserver(paint);
    o.observe(c);
    return () => (o.disconnect(), clearTimeout(waiting));
  }, [id, name]);
  return <canvas ref={ref} className={`block w-full ${className}`} style={{ aspectRatio: `${box[2]} / ${box[3]}` }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}
