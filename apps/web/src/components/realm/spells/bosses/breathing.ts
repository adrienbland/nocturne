import { typing } from "../../alive";

/**
 * The chest that rises, the weight that goes from one foot to the other: so slow that six pictures
 * a second are enough, by one timer for all the beasts in sight. A style animated by the browser
 * would ask for sixty. It holds its breath while somebody writes, and when nobody is there.
 */
const beasts = new Map<HTMLElement, { rage: boolean; from: number; near: boolean }>();
/** Only what shows at least its half. */
const sight = new IntersectionObserver((l) => l.forEach((e) => { const b = beasts.get(e.target as HTMLElement); if (b) b.near = e.isIntersecting; }), { threshold: 0.5 });
let timer = 0;
let here = 0;
const awake = () => {
  here = performance.now();
  if (!timer && beasts.size) start();
};
/** Nobody has touched anything for a while. */
export const away = (ms = 30_000) => performance.now() - here > ms;

function start() {
  timer = window.setInterval(() => {
    if (document.hidden || typing()) return;
    if (away(12_000)) return stop();
    const t = performance.now() / 1000;
    for (const [el, b] of beasts) {
      if (!b.near) continue;
      const chest = 0.5 - 0.5 * Math.cos(((t + b.from) * 6.283) / (b.rage ? 2.7 : 5.1));
      const sway = 0.5 - 0.5 * Math.cos(((t + b.from) * 6.283) / 11.3);
      el.style.transform = `skewX(${(-0.45 * sway).toFixed(3)}deg) scale(${(1 + 0.004 * chest).toFixed(4)}, ${(1 + 0.016 * chest).toFixed(4)})`;
    }
  }, 166);
}
function stop() {
  clearInterval(timer);
  timer = 0;
}
/** Lets a drawing breathe; returns what stops it. */
export function breathing(el: HTMLElement, rage: boolean): () => void {
  if (!beasts.size) for (const e of ["pointermove", "keydown", "scroll", "pointerdown"]) addEventListener(e, awake, { passive: true });
  beasts.set(el, { rage, from: beasts.size * 1.7, near: false });
  sight.observe(el);
  awake();
  return () => {
    beasts.delete(el);
    sight.unobserve(el);
    el.style.transform = "";
    if (beasts.size) return;
    stop();
    for (const e of ["pointermove", "keydown", "scroll", "pointerdown"]) removeEventListener(e, awake);
  };
}
