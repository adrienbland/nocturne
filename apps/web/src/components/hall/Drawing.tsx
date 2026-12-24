import { useLayoutEffect, useRef } from "react";

/**
 * A still picture made by code, sharp at the size it is shown. `box` is its own frame, in its own units:
 * left, top, width, height. It is drawn again only when `id` or its size changes.
 */
export function Drawing({ id, box, draw, className = "", label }: { id: string; box: readonly [number, number, number, number]; draw: (g: CanvasRenderingContext2D) => void; className?: string; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef(draw);
  last.current = draw;
  useLayoutEffect(() => {
    const c = ref.current!;
    let done = 0;
    const paint = () => {
      const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!w || w === done) return;
      done = c.width = w;
      c.height = Math.round((w * box[3]) / box[2]);
      const g = c.getContext("2d")!;
      const k = w / box[2];
      g.setTransform(k, 0, 0, k, -box[0] * k, -box[1] * k);
      last.current(g);
    };
    paint();
    const o = new ResizeObserver(paint);
    o.observe(c);
    return () => o.disconnect();
  }, [id]);
  return <canvas ref={ref} className={`block w-full ${className}`} style={{ aspectRatio: `${box[2]} / ${box[3]}` }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />;
}
