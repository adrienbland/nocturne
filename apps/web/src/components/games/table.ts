import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { life } from "../realm/alive";
import { grains, type Grain } from "../realm/stage";

/**
 * The canvas a game is played on: its size, its clock, and the weight of its gestures. The clock only
 * runs while `live`; a pause leaves the last picture, and nothing is drawn.
 */
export interface Frame {
  /** Seconds of game, and since the last picture: a blow holds them back for an instant. */
  t: number;
  dt: number;
  /** The same, never held back. */
  real: number;
  w: number;
  h: number;
}
export type G = CanvasRenderingContext2D;

export class Weight {
  private kick = 0;
  private held = 0;
  /** Seconds the clock is slowed for, and how much. */
  private slow = 0;
  private pace = 1;
  readonly dust: Grain[] = [];
  /** The picture trembles by `k` pixels. */
  shake(k: number) {
    if (life()) this.kick = Math.min(16, Math.max(this.kick, k));
  }
  /** Everything stops for an instant: the blow has met something. */
  hold(ms: number) {
    this.held = Math.max(this.held, ms / 1000);
  }
  slowly(seconds: number, pace: number) {
    if (life()) ((this.slow = seconds), (this.pace = pace));
  }
  sparks(x: number, y: number, n: number, o: { speed?: number; color?: string | string[]; size?: number; life?: number; aim?: number; wide?: number; up?: number } = {}) {
    if (!life()) return;
    const { speed = 260, color = ["#F2EDE3", "#F7B27C", "#EE8A3A"], size = 1.7, life: long = 0.55, aim = 0, wide = Math.PI * 2, up = 0 } = o;
    const list = Array.isArray(color) ? color : [color];
    for (let i = 0; i < n && this.dust.length < 420; i++) {
      const a = aim + (Math.random() - 0.5) * wide;
      const v = speed * (0.25 + Math.random() * 0.9);
      const all = long * (0.5 + Math.random());
      this.dust.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - up, life: all, all, size: size * (0.5 + Math.random()), color: list[i % list.length]! });
    }
  }
  /** Turns real time into the time of the game. */
  step(real: number) {
    this.kick *= Math.exp(-real * 11);
    if (this.kick < 0.15) this.kick = 0;
    if (this.held > 0) {
      this.held -= real;
      return real * 0.04;
    }
    if (this.slow > 0) {
      this.slow -= real;
      return real * this.pace;
    }
    return real;
  }
  offset(real: number): [number, number] {
    return this.kick ? [Math.sin(real * 91) * this.kick, Math.cos(real * 77) * this.kick * 0.7] : [0, 0];
  }
  draw(g: G, dt: number, fall = 520) {
    if (!this.dust.length) return;
    g.save();
    grains(g, this.dust, dt, { fall, drag: 1.4, glow: true });
    g.restore();
    for (let i = this.dust.length - 1; i >= 0; i--) if (this.dust[i]!.life <= 0) this.dust.splice(i, 1);
  }
}

/** `draw` is called for every picture, in CSS pixels; what it returns is not looked at. */
export function useTable(draw: (g: G, f: Frame) => void, live: boolean): { ref: RefObject<HTMLCanvasElement | null>; weight: Weight; paint: () => void; size: () => { w: number; h: number } } {
  const ref = useRef<HTMLCanvasElement>(null);
  const weight = useRef<Weight>(null as unknown as Weight);
  weight.current ??= new Weight();
  const cb = useRef(draw);
  cb.current = draw;
  const clock = useRef({ t: 0, real: 0 });
  const dims = useRef({ w: 0, h: 0 });

  const picture = useCallback((dt: number) => {
    const c = ref.current;
    if (!c || !dims.current.w) return;
    const g = c.getContext("2d")!;
    const k = c.width / dims.current.w;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, dims.current.w, dims.current.h);
    const [ox, oy] = weight.current.offset(clock.current.real);
    g.translate(ox, oy);
    cb.current(g, { t: clock.current.t, dt, real: clock.current.real, ...dims.current });
  }, []);

  useLayoutEffect(() => {
    const c = ref.current!;
    const fit = () => {
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h) return;
      // A little less than the screen's own points: the picture moves, nobody counts them.
      const k = Math.min(1.6, devicePixelRatio || 1);
      dims.current = { w, h };
      c.width = Math.round(w * k);
      c.height = Math.round(h * k);
      picture(0);
    };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(c);
    return () => o.disconnect();
  }, [picture]);

  useEffect(() => {
    if (!live) {
      picture(0);
      return;
    }
    let last = performance.now();
    let raf = requestAnimationFrame(function tick(now) {
      raf = requestAnimationFrame(tick);
      const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const dt = weight.current.step(real);
      clock.current.real += real;
      clock.current.t += dt;
      picture(dt);
    });
    return () => cancelAnimationFrame(raf);
  }, [live, picture]);

  return { ref, weight: weight.current, paint: () => picture(0), size: () => dims.current };
}

/** A picture drawn once and kept, at the size asked for. */
export function kept(): (key: string, w: number, h: number, draw: (g: G) => void) => HTMLCanvasElement {
  const all = new Map<string, HTMLCanvasElement>();
  const k = Math.min(1.6, devicePixelRatio || 1);
  return (name, w, h, draw) => {
    const key = `${name}/${Math.round(w)}/${Math.round(h)}`;
    let c = all.get(key);
    if (!c) {
      for (const old of all.keys()) if (old.startsWith(`${name}/`)) all.delete(old);
      c = document.createElement("canvas");
      c.width = Math.max(1, Math.ceil(w * k));
      c.height = Math.max(1, Math.ceil(h * k));
      const g = c.getContext("2d")!;
      g.scale(k, k);
      draw(g);
      all.set(key, c);
    }
    return c;
  };
}

/** The four ways a hand can go: an arrow, a letter of the keyboard, a swipe. */
export type Way = "up" | "right" | "down" | "left";
export const WAYS: readonly Way[] = ["up", "right", "down", "left"];
const CODES: Record<string, Way> = { ArrowUp: "up", ArrowRight: "right", ArrowDown: "down", ArrowLeft: "left", KeyW: "up", KeyD: "right", KeyS: "down", KeyA: "left" };
/** By place on the keyboard: Z Q S D on a French one, W A S D elsewhere. */
export const wayOf = (e: KeyboardEvent): Way | undefined => CODES[e.code];
export const STEP: Record<Way, readonly [number, number]> = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
export const wayTo = (dx: number, dy: number): Way => (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");

/** Keys of a game, only while it runs. `true` when the key was taken. */
export function useKeys(live: boolean, on: (e: KeyboardEvent) => boolean | void) {
  const cb = useRef(on);
  cb.current = on;
  useEffect(() => {
    if (!live) return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key === "Escape" || e.key === "Tab") return;
      // A button in focus keeps its own keys.
      if ((e.key === "Enter" || e.key === " ") && (e.target as Element | null)?.closest?.("button, a")) return;
      if (cb.current(e)) e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [live]);
}
