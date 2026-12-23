import { life } from "../alive";

/**
 * A small canvas of its own for one who passes: it covers what it needs, is moved by a transform,
 * draws thirty times a second, takes no click, and is gone when it ends.
 */
export interface Scene {
  /** The place of the canvas in the window. */
  put: (x: number, y: number) => void;
  /** Where the mouse is, or null (a finger, or not seen yet). */
  mouse: () => { x: number; y: number } | null;
  /** The page has moved since it began. */
  scrolled: () => boolean;
}
export type Draw = (g: CanvasRenderingContext2D, t: number, dt: number, s: Scene) => boolean;

const EVERY = 1000 / 31;
export function scene(w: number, h: number, draw: Draw, z = 16): () => void {
  if (life() === 0 || document.hidden) return () => undefined;
  const c = document.createElement("canvas");
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.setAttribute("aria-hidden", "true");
  c.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;pointer-events:none;z-index:${z};will-change:transform`;
  document.body.append(c);
  const g = c.getContext("2d")!;
  let mouse: { x: number; y: number } | null = null;
  const start = scrollY;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  const follow = (e: PointerEvent) => void (e.pointerType === "mouse" && (mouse = { x: e.clientX, y: e.clientY }));
  window.addEventListener("pointermove", follow, { passive: true });
  const s: Scene = { put: (x, y) => void (c.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`), mouse: () => mouse, scrolled: () => Math.abs(scrollY - start) > 40 };
  const stop = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", follow);
    c.remove();
  };
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < EVERY - 2) return;
    const dt = Math.min(0.07, (now - last) / 1000);
    last = now;
    t += dt;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    let on = false;
    try {
      on = draw(g, t, dt, s);
    } catch (e) {
      console.error(e);
    }
    if (!on || life() === 0) stop();
  };
  raf = requestAnimationFrame(frame);
  return stop;
}
