import { useLayoutEffect, useRef } from "react";
import { heavens, land } from "./heavens";

/** The night under the chart. The land sinks out of sight when one goes up among the stars. */
export function Ground() {
  const sky = useRef<HTMLCanvasElement>(null);
  const foot = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const paint = (c: HTMLCanvasElement, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
      const k = Math.min(2, devicePixelRatio || 1);
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h || (c.width === Math.round(w * k) && c.height === Math.round(h * k))) return;
      c.width = Math.round(w * k);
      c.height = Math.round(h * k);
      const g = c.getContext("2d")!;
      g.setTransform(k, 0, 0, k, 0, 0);
      draw(g, w, h);
    };
    const all = () => (paint(sky.current!, heavens), paint(foot.current!, land));
    all();
    const o = new ResizeObserver(all);
    o.observe(sky.current!);
    return () => o.disconnect();
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <canvas ref={sky} className="absolute inset-0 size-full" />
      <canvas ref={foot} className="absolute inset-x-0 bottom-0 h-[27%] w-full transition-transform duration-700 ease-out group-data-[near=true]/sky:translate-y-full motion-reduce:transition-none max-md:h-[24%]" />
    </div>
  );
}
