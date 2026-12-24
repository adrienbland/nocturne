import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

/**
 * What every engraved chart shares (docs/DIRECTION.md, rule 4): the width it is really drawn at, one
 * point at a time under the pointer, a finger or the arrow keys, and the plate that says its value
 * and date. For a screen reader a chart is a slider: its name, then the point one stands on.
 */
export function useWidth<E extends HTMLElement>(): [(el: E | null) => void, number] {
  const [w, setW] = useState(0);
  const o = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: E | null) => {
    o.current?.disconnect();
    if (!el) return;
    setW(el.clientWidth);
    o.current = new ResizeObserver(() => setW(el.clientWidth));
    o.current.observe(el);
  }, []);
  return [ref, w];
}

interface Walk {
  n: number;
  /** What the point says: "24 déc., 14:00: 45 %". */
  say: (i: number) => string;
  label: string;
  /** Point under a place, 0 to 1 across. */
  find: (x: number, y: number) => number | null;
  /** Up and down move by that many (a calendar: 1, left and right 7). */
  up?: number;
  side?: number;
  onPick?: (i: number) => void;
}
export function useWalk({ n, say, label, find, up = 0, side = 1, onPick }: Walk) {
  const [at, setAt] = useState<number | null>(null);
  const [keys, setKeys] = useState(false);
  const here = at !== null && at < n ? at : null;
  const spot = (e: PointerEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return find((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const from = here ?? n - 1;
    const step = { ArrowLeft: -side, ArrowRight: side, ArrowUp: up ? -up : side, ArrowDown: up || -side, PageUp: -10, PageDown: 10 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : step !== undefined ? from + (here === null ? 0 : step) : null;
    if (to !== null) (e.preventDefault(), setKeys(true), setAt(Math.min(n - 1, Math.max(0, to))));
    else if (e.key === "Escape") setAt(null);
    else if ((e.key === "Enter" || e.key === " ") && onPick && here !== null) (e.preventDefault(), onPick(here));
  };
  return {
    at: here,
    props: {
      tabIndex: 0,
      role: "slider" as const,
      "aria-label": label,
      "aria-valuemin": 0,
      "aria-valuemax": Math.max(0, n - 1),
      "aria-valuenow": here ?? Math.max(0, n - 1),
      "aria-valuetext": n ? say(here ?? n - 1) : undefined,
      onKeyDown,
      onFocus: (e: { currentTarget: HTMLElement }) => e.currentTarget.matches(":focus-visible") && (setKeys(true), setAt((v) => v ?? n - 1)),
      onBlur: () => (setKeys(false), setAt(null)),
      onPointerDown: (e: PointerEvent<HTMLElement>) => setAt(spot(e)),
      onPointerMove: (e: PointerEvent<HTMLElement>) => setAt(spot(e)),
      onPointerLeave: () => !keys && setAt(null),
      onClick: () => onPick && here !== null && onPick(here),
      className: `chart ${onPick ? "cursor-pointer" : ""}`,
    },
  };
}

/** The plate that says the point: kept inside the drawing, above it. */
export function Said({ x, w, top, title, children }: { x: number; w: number; top?: number; title: ReactNode; children: ReactNode }) {
  const right = x > w * 0.6;
  return (
    <span className="chart-said" style={{ top: top ?? 0, ...(right ? { right: Math.max(0, w - x + 12) } : { left: x + 12 }) }} aria-hidden="true">
      <span className="num block whitespace-nowrap text-ivory-400">{title}</span>
      {children}
    </span>
  );
}

/** Three or four round figures up the side. */
export function steps(max: number, n = 3): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / n;
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * ten).find((s) => s >= raw * 0.999)!;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => Number((i * step).toPrecision(6)));
}
