import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "wouter";
import { useMinWidth } from "../../lib/ui";
import { useLife } from "../realm/alive";
import "./rooms.css";

/**
 * A ROOM: the engraved place a space opens on (docs/DIRECTION.md).
 *
 * One wide drawing per space, looked at through a window. Each page of the space is a place to
 * stand in it (a `Spot`): going from page to page, the eye walks along the wall.
 *
 *   1. `rooms/<Name>.tsx` exports a component that returns <Room layers objects fold world />.
 *   2. `rooms/index.tsx` names it for its space, with a spot per page: { x, h }.
 *   Nothing to change in the pages: <PageHeader> writes its title on the room by itself, <InRoom>
 *   puts anything else there.
 *
 * MEASURES. One unit is one pixel on a computer (less on a phone, the room is smaller). `y` is 0 on
 * the ground and goes up in negatives, as in sanctuary/pen.ts, whose tools draw the layers; the
 * full height is TALL. `x` is 0 at the left edge of the text when the eye stands at spot 0. The left
 * 600 units of a spot hold its title: keep them dark and quiet, put what is worth seeing after them.
 *
 * LAYERS go from far to near. `depth`: 0 stands still (sky), 1 passes at walking pace. Something of
 * a layer that must be seen at `sx` from the spot `spot` is drawn at `at(spot, sx, depth)`. `draw`
 * runs once, and again only when `key` changes: put in `key` the true data it shows.
 *
 * OBJECTS are real links or buttons laid on the drawing: a name, a value said on hover and focus.
 * `main` ones are kept on a phone (three at most). `children` draws what moves or changes often.
 *
 * LIFE. `useBeat(ms, on)` counts slowly while the room is really looked at (tab shown, room in
 * sight, "Ambiance" full): give it to a CSS variable, and let things move at once, in one drawing. No
 * transition on a beat (it costs a drawing every frame) and never a loop. At life 0 the beat never comes and the room is still, whole and just as true.
 */
export const TALL = 364;
/** `full`: the first page of a space. `low`: the others. `band`: deep pages, a strip and a small title. */
export type Height = "full" | "low" | "band";
export interface Spot {
  x: number;
  h?: Height;
  /** Phone: how far right of the spot the eye looks (its window is narrow). */
  phone?: number;
}
export interface RoomLayer {
  depth: number;
  /** `from`, `to`: what must be covered. The pencil is already at the right scale. */
  draw: (g: CanvasRenderingContext2D, from: number, to: number) => void;
  key?: string;
}
export interface RoomObject {
  id: string;
  /** Centre of its foot, on a layer of depth `depth` (1 when not said). */
  x: number;
  y: number;
  w: number;
  h: number;
  depth?: number;
  /** What it is, read aloud and written above it. */
  label: string;
  /** What it says today. */
  value?: string;
  to?: string;
  run?: () => void;
  main?: boolean;
  className?: string;
  children?: ReactNode;
}
export const at = (spot: number, sx: number, depth: number) => sx + spot * depth;

interface Seen {
  spot: Spot;
  title: HTMLElement | null;
  fold: HTMLElement | null;
  height: number;
  scale: number;
  phone: boolean;
}
const Here = createContext<Seen | null>(null);
export const useRoom = () => useContext(Here);

/** The page's own words, written on the room of its space; where they stand when there is none. */
export function InRoom({ children }: { children: ReactNode }) {
  const room = useRoom();
  if (!room) return <>{children}</>;
  return room.title ? createPortal(children, room.title) : null;
}

const HEIGHT: Record<Height, [computer: number, phone: number]> = { full: [TALL, 292], low: [236, 208], band: [148, 172] };

/** Shell only: the window on the room, and the places the page and the bar write in. */
export function RoomFrame({ spot, name, fold, children, page }: { spot: Spot; name: string; fold: HTMLElement | null; children: ReactNode; page: ReactNode }) {
  const wide = useMinWidth(768);
  const [title, setTitle] = useState<HTMLElement | null>(null);
  const h = spot.h ?? "low";
  const height = HEIGHT[h][wide ? 0 : 1];
  const seen = useMemo<Seen>(() => ({ spot, title, fold, height, scale: wide ? 1 : HEIGHT.full[1] / TALL, phone: !wide }), [spot, title, fold, height, wide]);
  return (
    <Here.Provider value={seen}>
      <section className={`room night room-${h}`} style={{ height }} aria-label={name}>
        {children}
        <span className="room-shade" aria-hidden="true" />
        <div className="room-words">
          <div ref={setTitle} />
          {/* until the page has written its own */}
          <p className="room-name display" aria-hidden="true">
            {name}
          </p>
        </div>
      </section>
      {page}
    </Here.Provider>
  );
}

/* Drawings are kept: coming back to a room, or to the same data, draws nothing again. */
const kept = new Map<string, HTMLCanvasElement>();
const KEEP = 14;
function plate(id: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  let c = kept.get(id);
  if (c) kept.delete(id);
  else {
    c = document.createElement("canvas");
    c.width = Math.ceil(w);
    c.height = Math.ceil(h);
    const g = c.getContext("2d");
    if (g) draw(g);
  }
  kept.set(id, c);
  while (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return c;
}

const SLACK = 30;
export function Room({ id, world, layers, objects = [], fold, children }: { id: string; world: number; layers: RoomLayer[]; objects?: RoomObject[]; fold?: ReactNode; children?: ReactNode }) {
  const seen = useContext(Here)!;
  const { spot, scale, phone } = seen;
  const life = useLife();
  const box = useRef<HTMLDivElement>(null);
  const [vw, setVw] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const read = () => setVw(el.clientWidth);
    read();
    let late = 0;
    const o = new ResizeObserver(() => (clearTimeout(late), (late = window.setTimeout(read, 120))));
    o.observe(el);
    return () => (o.disconnect(), clearTimeout(late));
  }, []);
  // Where the text begins, so that a spot is the same on every window.
  const margin = phone ? 16 : Math.max(0, (vw - 1280) / 2) + 40;
  const cam = Math.min(world, spot.x + (phone ? (spot.phone ?? 0) : 0));
  const view = vw / scale;
  const left = margin / scale;

  /* The far things drift while one scrolls; at the top, and once the room is out of sight, that clock is taken away:
     a scroll timeline at rest still costs every drawing of the page. */
  useEffect(() => {
    const el = box.current!;
    const look = () => el.classList.toggle("room-away", scrollY > 0 && scrollY < TALL + 80);
    look();
    addEventListener("scroll", look, { passive: true });
    return () => removeEventListener("scroll", look);
  }, []);

  /* The near things follow the pointer a little, the far ones less. */
  useEffect(() => {
    const el = box.current?.parentElement;
    if (!el || life < 1 || phone || !matchMedia("(pointer: fine)").matches) return;
    let on = 0;
    const move = (e: PointerEvent) => {
      if (on) return;
      on = requestAnimationFrame(() => ((on = 0), box.current?.style.setProperty("--lean", ((0.5 - e.clientX / innerWidth) * 2).toFixed(2))));
    };
    const out = () => box.current?.style.setProperty("--lean", "0");
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", out);
    return () => (el.removeEventListener("pointermove", move), el.removeEventListener("pointerleave", out), cancelAnimationFrame(on));
  }, [life, phone]);

  const byDepth = new Map<number, RoomObject[]>();
  let mains = 0;
  for (const o of objects) {
    if (phone && !(o.main && ++mains <= 3)) continue;
    const d = o.depth ?? 1;
    byDepth.set(d, [...(byDepth.get(d) ?? []), o]);
  }
  const depths = [...new Set([...layers.map((l) => l.depth), ...byDepth.keys()])].sort((a, b) => a - b);
  const from = -left - SLACK;
  return (
    <div ref={box} className="room-view" style={{ "--s": scale } as CSSProperties}>
      {vw > 0 &&
        depths.map((d) => (
          <div key={d} className="room-layer" style={{ "--x": `${(-cam * d * scale + margin).toFixed(1)}px`, "--d": d } as CSSProperties}>
            <div className="room-drift">
              {layers
                .filter((l) => l.depth === d)
                .map((l, i) => (
                  <Drawn key={i} id={`${id}/${d}/${i}`} layer={l} from={from} to={from + view + SLACK * 2 + world * d} scale={scale} />
                ))}
              {byDepth.get(d)?.map((o) => <Thing key={o.id} o={o} scale={scale} off={cam * d} left={-left} view={view} />)}
            </div>
          </div>
        ))}
      {children}
      {seen.fold && fold && createPortal(fold, seen.fold)}
    </div>
  );
}

function Drawn({ id, layer, from, to, scale }: { id: string; layer: RoomLayer; from: number; to: number; scale: number }) {
  const host = useRef<HTMLDivElement>(null);
  const k = scale * Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(to - from);
  const key = `${id}/${layer.key ?? ""}/${w}/${Math.round(from)}/${k.toFixed(2)}`;
  const draw = useRef(layer.draw);
  draw.current = layer.draw;
  useLayoutEffect(() => {
    const el = host.current!;
    const c = plate(key, w * k, TALL * k, (g) => {
      g.setTransform(k, 0, 0, k, -from * k, TALL * k);
      draw.current(g, from, from + w);
    });
    c.style.width = `${w * scale}px`;
    c.style.height = `${TALL * scale}px`;
    el.replaceChildren(c);
  }, [key]);
  return <div ref={host} className="room-plate" style={{ left: from * scale }} aria-hidden="true" />;
}

/** A thing of the room one can name and open. Out of sight, it cannot be reached either. */
function Thing({ o, scale, off, left, view }: { o: RoomObject; scale: number; off: number; left: number; view: number }) {
  const x = o.x - off - left;
  const out = x < 20 || x > view - 20;
  const side = x < 130 / scale ? "start" : x > view - 130 / scale ? "end" : "mid";
  const props = {
    className: `room-thing ${o.className ?? ""}`,
    style: { left: (o.x - o.w / 2) * scale, bottom: -o.y * scale, width: o.w * scale, height: o.h * scale, visibility: out ? "hidden" : undefined } as CSSProperties,
    "aria-label": o.value ? `${o.label}: ${o.value}` : o.label,
    "data-side": side,
  };
  const body = (
    <>
      {o.children}
      <span className="room-tag" aria-hidden="true">
        <span className="block truncate font-semibold text-ivory-50">{o.label}</span>
        {o.value && <span className="num block truncate text-ivory-300">{o.value}</span>}
      </span>
    </>
  );
  if (o.to)
    return (
      <Link href={o.to} {...props}>
        {body}
      </Link>
    );
  return (
    <button type="button" onClick={o.run} {...props}>
      {body}
    </button>
  );
}

/** Counts, every `ms`, while somebody can see the room and wants it alive. */
export function useBeat(ms: number, on = true): number {
  const life = useLife();
  const [n, setN] = useState(0);
  const go = useCallback(() => !document.hidden && scrollY < TALL * 0.7 && document.hasFocus() && setN((v) => v + 1), []);
  useEffect(() => {
    if (life < 2 || !on) return;
    const id = setInterval(go, ms);
    return () => clearInterval(id);
  }, [life, on, ms, go]);
  return n;
}
