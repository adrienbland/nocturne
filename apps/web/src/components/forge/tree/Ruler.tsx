import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { dtf } from "../../../lib/intl";
import { useT } from "../../../i18n";
import { toneOf } from "./look";
import type { Model } from "./model";

/**
 * The whole tree in the height of the screen, with its dates, beside the real one: pressed or dragged,
 * it goes there. Drawn once; only the frame around what is shown moves with the scroll.
 */
const LANES = 9;
const X = 3;

export function Ruler({ model: m, H, over, box }: { model: Model; H: number; over: number; box: RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
  const n = m.list.length;
  useLayoutEffect(() => {
    const fit = () => setTall(Math.min(innerHeight - over - 24, n * H));
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [over, n, H]);

  useEffect(() => {
    const move = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r || !frame.current || !tall) return;
      const k = tall / (n * H);
      const from = Math.max(0, over - r.top) * k;
      const to = Math.min(n * H, innerHeight - r.top) * k;
      frame.current.style.transform = `translateY(${from}px)`;
      frame.current.style.height = `${Math.max(10, to - from)}px`;
    };
    move();
    addEventListener("scroll", move, { passive: true });
    return () => removeEventListener("scroll", move);
  }, [box, tall, n, H, over]);

  useEffect(() => {
    const draw = () => {
      const c = canvas.current;
      const g = c?.getContext("2d");
      if (!c || !g || !tall) return;
      const css = getComputedStyle(c);
      const color = (tone: number) => toneOf(tone).replace(/var\((--[\w-]+)\)/g, (_, v: string) => css.getPropertyValue(v).trim());
      const d = devicePixelRatio;
      c.width = (LANES * X + 4) * d;
      c.height = tall * d;
      g.scale(d, d);
      const y = (r: number) => ((r + 0.5) / n) * tall;
      // A lane at a time: the lines of a strand become one stroke.
      for (const s of [...m.g.strands].reverse()) {
        if (s.lane >= LANES) continue;
        g.globalAlpha = s.lane ? 0.75 : 1;
        g.fillStyle = color(s.tone);
        const to = s.fork < 0 ? s.last : s.fork;
        g.fillRect(2 + s.lane * X, y(s.first), 1.6, Math.max(1.6, y(to) - y(s.first)));
      }
    };
    draw();
    const o = new MutationObserver(draw);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => o.disconnect();
  }, [m, tall, n]);

  /** Months, then years when they would touch each other. */
  const marks = useMemo(() => {
    if (!tall) return [];
    const all: { y: number; text: string; year: boolean }[] = [];
    let before = "";
    for (let r = 0; r < n; r++) {
      const d = new Date(m.list[r]!.t * 1000);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (key === before) continue;
      const year = before.split("-")[0] !== String(d.getFullYear());
      before = key;
      all.push({ y: (r / n) * tall, year, text: year ? String(d.getFullYear()) : dtf(document.documentElement.lang || "fr", { month: "short" }).format(d) });
    }
    const out: typeof all = [];
    for (const x of all.filter((x) => x.year)) if (!out.length || x.y - out[out.length - 1]!.y > 18) out.push(x);
    for (const x of all) if (!x.year && x.y < tall - 12 && out.every((o) => Math.abs(o.y - x.y) > 24)) out.push(x);
    return out;
  }, [m, n, tall]);

  const go = (y: number) => {
    const r = box.current!.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, y / tall));
    scrollTo(0, scrollY + r.top + k * n * H - innerHeight / 2);
  };
  const held = useRef(false);
  const at = (e: { currentTarget: Element; clientY: number }) => e.clientY - e.currentTarget.getBoundingClientRect().top;
  return (
    <div className="absolute -right-[4.75rem] top-0 hidden h-full w-[4.25rem] lg:block" onClick={(e) => e.stopPropagation()}>
      <div
        className="sticky cursor-pointer touch-none"
        style={{ top: over + 8, height: tall }}
        aria-label={t("tree.ruler")}
        role="img"
        onPointerDown={(e) => (e.stopPropagation(), e.currentTarget.setPointerCapture(e.pointerId), (held.current = true), go(at(e)))}
        onPointerMove={(e) => held.current && (e.stopPropagation(), go(at(e)))}
        onPointerUp={() => (held.current = false)}
        onPointerCancel={() => (held.current = false)}
      >
        <canvas ref={canvas} className="absolute left-0 top-0 h-full" style={{ width: LANES * X + 4 }} />
        {marks.map((x) => (
          <span key={`${x.text}${x.y}`} className={`absolute left-[2.15rem] -translate-y-1/2 text-[10.5px] leading-none ${x.year ? "font-semibold text-ivory-300" : "text-ivory-500"}`} style={{ top: Math.max(6, x.y) }}>
            {x.text}
          </span>
        ))}
        <div ref={frame} className="pointer-events-none absolute left-0 top-0 w-full rounded-[3px] bg-ivory-100/[.08] shadow-[inset_0_0_0_1px_#6B6760]" />
      </div>
    </div>
  );
}
