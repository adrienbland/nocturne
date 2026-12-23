import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clamp } from "../stage";
import { buds, drawBud, drawSnake, drawStem, hold, opened, reach, type VineShape } from "./serpent";
import { expose } from "./try";
import "./creatures.css";

/**
 * The scrollbar of the page, on a computer: a thorny vine, and a snake whose head is where one reads.
 * It is a real scrollbar (drag the snake, press elsewhere to go there) but the keys and the wheel stay
 * the browser's, so it is hidden from screen readers. It draws when the page moves, and for a second
 * after; never otherwise.
 */
const MOUSE = "(hover: hover) and (pointer: fine)";
const useMouse = () =>
  useSyncExternalStore(
    (l) => {
      const m = matchMedia(MOUSE);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => matchMedia(MOUSE).matches,
  );
const WIDTH = 30;
const root = () => document.documentElement;
const length = () => root().scrollHeight - innerHeight;

export function Vine() {
  const mouse = useMouse();
  const [long, setLong] = useState(false);
  // a page that holds in the window has no vine
  useEffect(() => {
    if (!mouse) return;
    const look = () => setLong(length() > 24);
    const seen = new ResizeObserver(look);
    seen.observe(document.body);
    window.addEventListener("resize", look);
    look();
    return () => (seen.disconnect(), window.removeEventListener("resize", look));
  }, [mouse]);
  return mouse && long ? <Bar /> : null;
}

function Bar() {
  const strip = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // the browser's own bar leaves, its place stays: nothing on the page moves
  useEffect(() => {
    const gutter = innerWidth - root().clientWidth;
    root().style.setProperty("--vine-gutter", `${gutter}px`);
    root().classList.add("vined");
    return () => root().classList.remove("vined");
  }, []);

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext("2d")!;
    const el = strip.current!;
    let v: VineShape = { w: WIDTH, h: innerHeight, pages: 1, k: 1 };
    let grown = buds(v);
    let solid: HTMLCanvasElement | null = null;
    let etched: HTMLCanvasElement | null = null;
    let dpr = 1;
    let raf = 0;
    let last = 0;
    let at = scrollY;
    let moved = performance.now() - 5000;
    let way = 0;
    let turn = 1;
    let tongue = 0;
    let over = false;
    let drag: { from: number; y: number } | null = null;

    const layer = (live: boolean) => {
      const l = document.createElement("canvas");
      l.width = c.width;
      l.height = c.height;
      const q = l.getContext("2d")!;
      q.scale(dpr, dpr);
      drawStem(q, v, live);
      if (!live) for (const d of grown) drawBud(q, v, d, 0);
      return l;
    };
    const fit = () => {
      dpr = Math.min(3, devicePixelRatio || 1);
      const next: VineShape = { w: WIDTH, h: innerHeight, pages: Math.round((root().scrollHeight / innerHeight) * 2) / 2, k: 1 };
      if (solid && next.h === v.h && next.pages === v.pages && c.width === Math.round(WIDTH * dpr)) return draw();
      v = next;
      grown = buds(v);
      c.width = Math.round(v.w * dpr);
      c.height = Math.round(v.h * dpr);
      solid = layer(true);
      etched = layer(false);
      draw();
    };
    const fraction = () => clamp(scrollY / Math.max(1, length()));
    const head = () => {
      const r = reach(v);
      return r.from + (r.to - r.from) * fraction();
    };
    const draw = () => {
      // A canvas without a size yet cannot be drawn, and saying so stops the page.
      if (!solid?.width || !solid.height || !etched?.width || !etched.height) return;
      const y = head();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      const cutAt = Math.round(y * dpr);
      const rest = () => {
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (cutAt > 0) g.drawImage(solid!, 0, 0, c.width, cutAt, 0, 0, c.width, cutAt);
        if (cutAt < c.height) g.drawImage(etched!, 0, cutAt, c.width, c.height - cutAt, 0, cutAt, c.width, c.height - cutAt);
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const d of grown) if (d.y < y) drawBud(g, v, d, opened(d, y));
      };
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawSnake(g, v, { y, long: hold(v, fraction()), turn, tongue }, rest);
    };
    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const quiet = (now - moved) / 1000;
      // the head goes the way of the page; when it stops, it looks at what is being read
      const goal = quiet > 0.16 && !drag ? 1 : way < 0 ? 1.9 : 0;
      turn += (goal - turn) * Math.min(1, dt * 11);
      const s = quiet - 0.42;
      tongue = drag || s < 0 || s > 0.95 ? 0 : Math.max(0, Math.sin((s / 0.95) * Math.PI)) * (0.62 + 0.38 * Math.sin(s * 42));
      draw();
      if (quiet < 1.45 || Math.abs(goal - turn) > 0.01 || drag) raf = requestAnimationFrame(frame);
    };
    const go = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const scrolled = () => {
      const now = scrollY;
      if (Math.abs(now - at) > 0.5) ((way = now > at ? 1 : -1), (moved = performance.now()));
      at = now;
      go();
    };

    /* ── A scrollbar ── */
    const to = (y: number, smooth: boolean) => {
      const r = reach(v);
      window.scrollTo({ top: clamp((y - r.from) / (r.to - r.from)) * length(), behavior: smooth ? "smooth" : "instant" });
    };
    const onSnake = (y: number) => y > head() - hold(v, fraction()) - 16 && y < head() + 14;
    const down = (e: PointerEvent) => {
      if (e.button) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (!onSnake(e.clientY)) {
        to(e.clientY, true);
        drag = null;
        return;
      }
      drag = { from: e.clientY, y: head() };
      el.dataset.held = "";
      go();
    };
    const move = (e: PointerEvent) => {
      if (drag) to(drag.y + e.clientY - drag.from, false);
      else {
        const on = onSnake(e.clientY);
        if (on !== over) ((over = on), on ? (el.dataset.near = "") : delete el.dataset.near);
      }
    };
    const up = () => {
      if (drag) ((drag = null), (moved = performance.now()));
      delete el.dataset.held;
      go();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    window.addEventListener("scroll", scrolled, { passive: true });
    window.addEventListener("resize", fit);
    const size = new ResizeObserver(fit);
    size.observe(document.body);
    fit();
    const hide = expose("vine", (f?: number, smooth = true) => {
      if (f !== undefined) window.scrollTo({ top: f * length(), behavior: smooth ? "smooth" : "instant" });
      moved = performance.now();
      go();
    });
    return () => {
      hide();
      cancelAnimationFrame(raf);
      size.disconnect();
      window.removeEventListener("scroll", scrolled);
      window.removeEventListener("resize", fit);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

  return (
    <div ref={strip} className="vine" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
