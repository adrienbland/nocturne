import { useEffect, useRef } from "react";
import { useLife } from "../../realm/alive";

/**
 * The fire of the smithy: the same in the room and under what is on the bench. It moves while a hand
 * moves (or did so ten seconds ago) and only where it can be seen; then it is a still picture.
 */

/* ── Somebody is there: one set of listeners for all the fires ── */
const REST = 9000;
let last = 0;
let up = false;
let timer = 0;
const woken = new Set<(on: boolean) => void>();
const say = (on: boolean) => {
  up = on;
  woken.forEach((f) => f(on));
};
const watch = () => {
  const left = REST - (performance.now() - last);
  if (left > 0 && !document.hidden) timer = window.setTimeout(watch, Math.max(400, left));
  else ((timer = 0), say(false));
};
const stir = () => {
  last = performance.now();
  if (up || document.hidden) return;
  say(true);
  timer ||= window.setTimeout(watch, REST);
};
const SIGNS = ["pointermove", "pointerdown", "keydown", "scroll"] as const;
function listen(f: (on: boolean) => void) {
  if (!woken.size) SIGNS.forEach((s) => addEventListener(s, stir, { passive: true }));
  woken.add(f);
  if (up) f(true);
  return () => {
    woken.delete(f);
    if (woken.size) return;
    SIGNS.forEach((s) => removeEventListener(s, stir));
    clearTimeout(timer);
    timer = 0;
    up = false;
  };
}

/** Calls `draw(seconds)` about twelve times a second while the element is seen and the hand is there; once otherwise. */
export function useAlive(ref: React.RefObject<HTMLElement | null>, draw: (t: number) => void, key: unknown = "") {
  const life = useLife();
  const now = useRef(draw);
  now.current = draw;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const start = performance.now() - 4000;
    const frame = () => now.current((performance.now() - start) / 1000);
    frame();
    if (life < 2) return;
    let clock = 0;
    let [here, awake] = [false, false];
    const set = () => {
      const on = here && awake;
      if (on && !clock) clock = window.setInterval(frame, 84);
      else if (!on) (clearInterval(clock), (clock = 0));
    };
    const eye = new IntersectionObserver(([e]) => ((here = !!e?.isIntersecting), set()));
    eye.observe(el);
    const off = listen((on) => ((awake = on), set()));
    return () => (clearInterval(clock), eye.disconnect(), off());
  }, [life, ref, key]);
}

const TAU = Math.PI * 2;
const wave = (t: number, k: number) => 0.5 + 0.22 * Math.sin(t * 5.1 + k * 2.7) + 0.17 * Math.sin(t * 8.3 + k * 5.9) + 0.11 * Math.sin(t * 13.9 + k * 1.3);
const noise = (n: number) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;

/** Flames on a bed `w` wide whose foot is at (0, 0), as high as `h` times the heat. */
export function blaze(g: CanvasRenderingContext2D, w: number, h: number, t: number, heat: number) {
  const n = Math.max(3, Math.round(w / 30));
  if (heat > 0.02) {
    const list = Array.from({ length: n }, (_, i) => {
      const u = (i + 0.5) / n;
      const top = Math.sin(u * Math.PI) ** 0.55;
      return { x: u * w + (noise(i) - 0.5) * 10, r: (w / n) * (0.8 + noise(i + 9) * 0.5), h: h * heat * top * (0.4 + 0.8 * wave(t, i)) * (0.55 + noise(i + 4) * 0.6), b: Math.sin(t * 3.3 + i * 1.7) * (w / n) * 0.55 };
    });
    for (const [k, wide, color] of [
      [1, 1, "#a8261c"],
      [0.8, 0.78, "#e8622a"],
      [0.56, 0.54, "#ffb45e"],
      [0.32, 0.32, "#fff3d6"],
    ] as const) {
      g.fillStyle = color;
      g.beginPath();
      for (const f of list) {
        const [r, H] = [f.r * wide, f.h * k];
        g.moveTo(f.x - r, 0);
        // An S from the bed to the tip: fat below, thin and bent above.
        g.bezierCurveTo(f.x - r * 1.35, -H * 0.3, f.x - r * 0.1 - f.b * 0.9, -H * 0.55, f.x + f.b, -H);
        g.bezierCurveTo(f.x + r * 0.1 - f.b * 0.3, -H * 0.66, f.x + r * 1.5, -H * 0.36, f.x + r, 0);
        g.closePath();
      }
      g.fill();
    }
    // The cuts of the engraver, in the dark part.
    g.strokeStyle = "rgba(20,6,4,.5)";
    g.lineWidth = 1;
    g.beginPath();
    for (const f of list) for (const s of [-0.7, 0.72]) (g.moveTo(f.x + s * f.r, -2), g.quadraticCurveTo(f.x + s * f.r * 0.95, -f.h * 0.36, f.x + f.b * 0.7 + s * f.r * 0.16, -f.h * 0.72));
    g.stroke();
    // What flies off.
    for (let i = 0; i < 4 + heat * 9; i++) {
      const life = (t * (0.32 + noise(i + 20) * 0.34) + noise(i + 40)) % 1;
      g.globalAlpha = (1 - life) * 0.9;
      g.fillStyle = life < 0.4 ? "#ffe0a4" : "#f0803a";
      g.beginPath();
      g.arc(w * (0.2 + noise(i + 60) * 0.6) + Math.sin(life * 7 + i) * 9, -h * heat * (0.5 + life * 0.95), 1.6 * (1 - life * 0.5), 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // The coals.
  for (let i = 0; i < w / 6; i++) {
    const x = noise(i + 80) * w;
    const r = 3 + noise(i + 90) * 4;
    const hot = heat > 0.02 && noise(i + 70) < 0.35 + heat * 0.4;
    const glow = hot ? 0.55 + 0.45 * wave(t * 0.4, i) : 0;
    g.fillStyle = "#141013";
    g.beginPath();
    g.ellipse(x, -r * 0.5 + 1, r, r * 0.75, noise(i) * 3, 0, TAU);
    g.fill();
    if (hot || (heat <= 0.02 && i % 9 === 0)) {
      g.globalAlpha = heat <= 0.02 ? 0.5 : glow;
      g.fillStyle = i % 3 ? "#ef6a2e" : "#ffc078";
      g.beginPath();
      g.ellipse(x, -r * 0.5 + 1, r * 0.72, r * 0.42, noise(i) * 3, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    }
  }
}

/** The fire, filling its box from the bottom. `heat`: 0 (embers under the ash) to 1. */
export function Fire({ heat, className = "", side = 6 }: { heat: number; className?: string; side?: number }) {
  const box = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const draw = (t: number) => {
    const c = box.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const k = Math.min(1.5, devicePixelRatio || 1);
    const { w, h } = size.current;
    if (!w || !h) return;
    if (c.width !== Math.round(w * k)) ((c.width = Math.round(w * k)), (c.height = Math.round(h * k)));
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, side * k, (h - 5) * k);
    blaze(g, w - side * 2, h * 0.78, t, heat);
  };
  const redraw = useRef(draw);
  redraw.current = draw;
  useEffect(() => {
    const c = box.current!;
    const o = new ResizeObserver(() => ((size.current = { w: c.clientWidth, h: c.clientHeight }), (c.width = 0), redraw.current(4)));
    o.observe(c);
    return () => o.disconnect();
  }, []);
  useAlive(box, draw, heat);
  return <canvas ref={box} className={`pointer-events-none block ${className}`} aria-hidden="true" />;
}

/** Commits of a week to a fire: a few already burn, fifty roar. */
export const heatOf = (commits: number) => (commits ? Math.min(1, 0.28 + Math.log1p(commits) / Math.log1p(80) * 0.72) : 0);
