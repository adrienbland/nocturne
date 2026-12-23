import { useEffect, useRef } from "react";
import { drawPerson, type PersonLook } from "./draw";

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One of the little people in a page. It moves while it is on screen, unless the person asked for
 * less motion or `still` is given: then it is one picture.
 */
export function Person({ size = 64, still = false, className = "", label, ...look }: { size?: number; still?: boolean; className?: string; label?: string } & Omit<PersonLook, "t">) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef(look);
  now.current = look;
  const key = JSON.stringify(look);
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(size * dpr);
    let raf = 0;
    let seen = false;
    const quiet = still || calm();
    const paint = (ms: number) => {
      raf = 0;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, size, size);
      drawPerson(g, size / 2, size * 0.96, size * 0.8, { ...now.current, t: quiet ? 0 : ms / 1000 });
      if (!quiet && seen && !document.hidden) raf = requestAnimationFrame(paint);
    };
    const io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), !raf && paint(performance.now())));
    io.observe(canvas);
    const back = () => !raf && !document.hidden && paint(performance.now());
    document.addEventListener("visibilitychange", back);
    return () => (io.disconnect(), cancelAnimationFrame(raf), document.removeEventListener("visibilitychange", back));
  }, [size, still, key]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={`shrink-0 ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
