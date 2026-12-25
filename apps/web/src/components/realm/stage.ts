import { life } from "./alive";

/**
 * One canvas over the whole window, for what crosses the page: sparks, runes, a bat. It takes no
 * click, exists only while something plays, and draws nothing the rest of the time.
 *
 *   play((g, t, dt) => { …draw at time t (seconds since it began)…; return t < 1.2; });
 *
 * An actor returns false when it is over. Coordinates are CSS pixels of the window.
 */
export type Actor = (g: CanvasRenderingContext2D, t: number, dt: number, size: { w: number; h: number }) => boolean;

let canvas: HTMLCanvasElement | null = null;
let raf = 0;
let last = 0;
/** Put away for a while before it is thrown: a new one costs a moment each time. */
let leaving: ReturnType<typeof setTimeout> | undefined;
const cast: { actor: Actor; start: number }[] = [];

function fit(c: HTMLCanvasElement) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (c.width !== Math.round(innerWidth * dpr) || c.height !== Math.round(innerHeight * dpr)) {
    c.width = Math.round(innerWidth * dpr);
    c.height = Math.round(innerHeight * dpr);
  }
  return dpr;
}
function frame(now: number) {
  if (!canvas) return;
  const dpr = fit(canvas);
  const g = canvas.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const size = { w: innerWidth, h: innerHeight };
  for (let i = cast.length - 1; i >= 0; i--) {
    const c = cast[i]!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.save();
    let on = false;
    try {
      on = c.actor(g, (now - c.start) / 1000, dt, size);
    } catch (e) {
      console.error(e);
    }
    g.restore();
    if (!on) cast.splice(i, 1);
  }
  if (cast.length) raf = requestAnimationFrame(frame);
  else {
    raf = 0;
    canvas.style.display = "none";
    leaving = setTimeout(() => (canvas?.remove(), (canvas = null)), 30_000);
  }
}

/** Plays an actor; `need` is the least life it asks for. Returns a way to stop it. */
export function play(actor: Actor, need: 1 | 2 = 1): () => void {
  if (life() < need || document.hidden) return () => undefined;
  const entry = { actor, start: performance.now() };
  cast.push(entry);
  clearTimeout(leaving);
  if (canvas) canvas.style.display = "";
  else {
    canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:55";
    document.body.append(canvas);
  }
  if (!raf) {
    last = entry.start;
    raf = requestAnimationFrame(frame);
  }
  return () => {
    const i = cast.indexOf(entry);
    if (i >= 0) cast.splice(i, 1);
  };
}

/* ── Small things every effect needs ── */

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
export const easeOut = (f: number) => 1 - (1 - clamp(f)) ** 3;
export const easeIn = (f: number) => clamp(f) ** 3;
export const easeInOut = (f: number) => ((f = clamp(f)), f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2);
/** Goes past the end a little, then comes back. */
export const easeBack = (f: number) => 1 + 2.7 * (clamp(f) - 1) ** 3 + 1.7 * (clamp(f) - 1) ** 2;

export interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left, and at the beginning. */
  life: number;
  all: number;
  size: number;
  color: string;
}
/** Moves grains and draws them; `fall` in px/s², `drag` per second. Returns true while one is left. */
export function grains(g: CanvasRenderingContext2D, list: Grain[], dt: number, { fall = 0, drag = 0, glow = false }: { fall?: number; drag?: number; glow?: boolean } = {}): boolean {
  if (glow) g.globalCompositeOperation = "lighter";
  let any = false;
  for (const p of list) {
    if (p.life <= 0) continue;
    p.life -= dt;
    if (p.life <= 0) continue;
    any = true;
    const k = Math.max(0, 1 - drag * dt);
    p.vx *= k;
    p.vy = p.vy * k + fall * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const f = p.life / p.all;
    g.globalAlpha = f < 0.7 ? f / 0.7 : 1;
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(p.x, p.y, p.size * (0.4 + 0.6 * f), 0, 7);
    g.fill();
  }
  return any;
}
