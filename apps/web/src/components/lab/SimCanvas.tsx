import { useEffect, useMemo, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { createDrawer, type Drawer } from "./draw";
import { useT } from "../../i18n";
import type { PlaceId } from "./sim/core";
import { type Source } from "./source";

export interface CanvasHandle {
  canvas: HTMLCanvasElement | null;
  drawer: Drawer | null;
}

/**
 * The window on a world: draws at the pace of the screen, between the last two pictures received.
 * Off screen or in a hidden tab nothing is drawn, and a local world stops with it.
 */
export function SimCanvas({
  world,
  source,
  mini = false,
  still = false,
  idle = false,
  follow = false,
  layer = "value",
  label,
  className = "",
  handle,
  onPointer,
}: {
  world: PlaceId;
  source: Source | null;
  mini?: boolean;
  /** One picture only (reduced motion): redrawn when the size or the picture changes. */
  still?: boolean;
  /** Paused: nothing is drawn any more until a picture comes or something changes. */
  idle?: boolean;
  follow?: boolean;
  layer?: string;
  label: string;
  className?: string;
  handle?: RefObject<CanvasHandle | null>;
  /** Where the pointer is in the world. */
  onPointer?: (kind: "down" | "move" | "up", x: number, y: number, e: ReactPointerEvent) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawer = useRef<Drawer | null>(null);
  const t = useT();
  const words = useMemo(() => ({ goal: t("lab.draw.goal"), gen: t("lab.draw.gen") }), [t]);
  const live = useRef({ follow, layer, still, idle, words });
  const was = live.current;
  if (was.follow !== follow || was.layer !== layer || was.still !== still || was.idle !== idle || was.words !== words) live.current = { follow, layer, still, idle, words };
  const again = useRef(() => {});
  // Asleep, the picture is woken by what changes around it.
  useEffect(() => again.current(), [follow, layer, still, idle, words]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !source) return;
    const g = canvas.getContext("2d", { alpha: false })!;
    canvas.style.opacity = "0"; // black until the first picture
    const d = createDrawer(world);
    drawer.current = d;
    if (handle) handle.current = { canvas, drawer: d };
    let raf = 0;
    let seen = false;
    let last = 0;
    let rev = -1;
    let shown: unknown = null;
    let drawn: unknown = null; // the settings of the last picture
    let until = 0;
    let dirty = true;
    // A machine that cannot follow draws fewer points rather than fewer pictures.
    let quality = 1;
    let late = 0;
    let count = 0;
    let calm = 6000;
    let changed = 0;
    const judge = (now: number, gap: number) => {
      if (mini || gap > 200) return;
      count++;
      if (gap > 21) late++;
      if (count < 40) return;
      const share = late / count;
      count = late = 0;
      if (share > 0.4 && quality > 0.6) ((quality = Math.max(0.6, quality - 0.14)), (calm = now - changed < 4000 ? calm * 2 : calm));
      else if (share < 0.05 && quality < 1 && now - changed > calm) quality = Math.min(1, quality + 0.14);
      else return;
      changed = now;
      dpr = size();
    };
    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1) * quality;
      const w = Math.max(1, Math.round(r.width * dpr));
      const h = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) ((canvas.width = w), (canvas.height = h));
      dirty = true;
      return dpr;
    };
    let dpr = size();
    const paint = (now: number) => {
      const o = live.current;
      const rest = (o.still || o.idle) && !dirty && !!source.cur && shown === source.cur && drawn === o && now > until && source.settled;
      raf = seen && !document.hidden && !rest ? requestAnimationFrame(paint) : 0;
      if (!o.still || !mini) source.beat(now);
      const { cur } = source;
      if (!cur) return;
      // Nothing moves by itself: the same picture is not drawn twice (a moment more, for the way between two).
      if (dirty || shown !== cur || drawn !== o) until = now + 300;
      if (o.still && now > until) return;
      drawn = o;
      if (source.sceneRev !== rev) ((rev = source.sceneRev), d.scene(source.scene));
      if (last) judge(now, now - last);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      d.draw(g, canvas.width / dpr, canvas.height / dpr, source.prev ?? cur, cur, source.blend, { mini, follow: o.follow, layer: o.layer, now, dt, still: o.still, words: o.words });
      shown = cur;
      dirty = false;
      canvas.style.opacity = "";
    };
    const wake = () => {
      if (!seen || document.hidden || raf) return;
      last = 0;
      source.rest();
      raf = requestAnimationFrame(paint);
    };
    again.current = wake;
    const off = source.onPicture(wake);
    const io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), wake()), { rootMargin: "40px" });
    io.observe(canvas);
    const ro = new ResizeObserver(() => ((dpr = size()), wake()));
    ro.observe(canvas);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(raf);
      off();
      again.current = () => {};
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", wake);
      drawer.current = null;
    };
  }, [world, source, mini, handle]);

  const point = (kind: "down" | "move" | "up") => (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!onPointer || !drawer.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = drawer.current.world(e.clientX - r.left, e.clientY - r.top);
    if (kind === "down") e.currentTarget.setPointerCapture(e.pointerId);
    onPointer(kind, x, y, e);
  };
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      className={`block size-full transition-opacity duration-200 ${className}`}
      onPointerDown={onPointer && point("down")}
      onPointerMove={onPointer && point("move")}
      onPointerUp={onPointer && point("up")}
      onPointerCancel={onPointer && point("up")}
    />
  );
}
