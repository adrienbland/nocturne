import { useCallback, useEffect, useRef } from "react";
import { life } from "../alive";

/**
 * Something heavy that slides along notches (days on a ribbon, months on a wheel): pushed with the
 * finger or the mouse, it goes on, slows down and falls into a notch. `paint` is called with the
 * position each time it moves and nothing runs once it has settled; `settle` hears the notch.
 */
export interface Glide {
  /** To put on the element that is pushed. */
  bind: { onPointerDown: (e: React.PointerEvent<HTMLElement>) => void };
  /** Goes there by itself. */
  to: (pos: number) => void;
  at: () => number;
  /** True just after a push: the click that ends it is not one. */
  pushed: () => boolean;
}
export function useGlide({ from, step, paint, settle, min = -Infinity, max = Infinity, axis = "x" }: { from: number; step: (e: PointerEvent, last: PointerEvent, el: HTMLElement) => number; paint: (pos: number) => void; settle: (pos: number) => void; min?: number; max?: number; axis?: "x" | "both" }): Glide {
  const s = useRef({ pos: from, v: 0, goal: null as number | null, raf: 0, last: 0, held: false, when: -1e9, said: from });
  const cb = useRef({ step, paint, settle, min, max });
  cb.current = { step, paint, settle, min, max };
  const keep = (p: number) => Math.max(cb.current.min, Math.min(cb.current.max, p));
  const run = useCallback((now: number) => {
    const m = s.current;
    const dt = Math.min(0.05, (now - (m.last || now - 16)) / 1000);
    m.last = now;
    m.raf = 0;
    if (m.held) return;
    if (m.goal === null) {
      m.pos = keep(m.pos + m.v * dt);
      m.v *= Math.exp(-dt * 2.6);
      if (Math.abs(m.v) < 2.2) m.goal = keep(Math.round(m.pos + m.v * 0.22));
    } else {
      const d = m.goal - m.pos;
      m.pos += d * (1 - Math.exp(-dt * 9));
      if (Math.abs(d) < 0.004) {
        m.pos = m.goal;
        cb.current.paint(m.pos);
        m.last = 0;
        if (m.said !== m.pos) cb.current.settle((m.said = m.pos));
        return;
      }
    }
    cb.current.paint(m.pos);
    m.raf = requestAnimationFrame(run);
  }, []);
  const go = useCallback(() => {
    const m = s.current;
    if (!m.raf) ((m.last = 0), (m.raf = requestAnimationFrame(run)));
  }, [run]);
  useEffect(() => () => cancelAnimationFrame(s.current.raf), []);

  const to = useCallback(
    (pos: number) => {
      const m = s.current;
      m.goal = keep(pos);
      m.v = 0;
      if (life() === 0) {
        m.pos = m.goal;
        cb.current.paint(m.pos);
        if (m.said !== m.pos) cb.current.settle((m.said = m.pos));
      } else go();
    },
    [go],
  );
  const down = useCallback(
    (e0: React.PointerEvent<HTMLElement>) => {
      if (e0.button) return;
      const el = e0.currentTarget;
      const m = s.current;
      let last = e0.nativeEvent;
      const first = last;
      let far = false;
      const move = (e: PointerEvent) => {
        if (e.pointerId !== first.pointerId) return;
        if (!far) {
          const [dx, dy] = [Math.abs(e.clientX - first.clientX), Math.abs(e.clientY - first.clientY)];
          if (axis === "x" ? dx < 5 : Math.hypot(dx, dy) < 5) return;
          far = m.held = true;
          m.goal = null;
          m.v = 0;
          cancelAnimationFrame(m.raf);
          m.raf = 0;
          el.setPointerCapture(first.pointerId);
          el.classList.add("is-held");
        }
        const d = cb.current.step(e, last, el);
        const dt = Math.max(4, e.timeStamp - last.timeStamp) / 1000;
        m.v = m.v * 0.55 + (d / dt) * 0.45;
        last = e;
        m.pos = keep(m.pos + d);
        cb.current.paint(m.pos);
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId !== first.pointerId) return;
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        el.classList.remove("is-held");
        if (!far) return;
        m.held = false;
        m.when = performance.now();
        if (e.timeStamp - last.timeStamp > 90 || life() === 0) m.v = 0;
        go();
      };
      addEventListener("pointermove", move);
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
    },
    [go, axis],
  );
  return { bind: { onPointerDown: down }, to, at: () => s.current.pos, pushed: () => performance.now() - s.current.when < 120 };
}
