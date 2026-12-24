import { useEffect, useRef, type ReactNode } from "react";
import { citadel, mist, range, wood } from "../../rooms/country";
import { allFigures, allStars, figureNames, TINTS } from "./firmament";
import { lights, stand, type Place } from "./heavens";

/**
 * The whole sky behind the moon, turned so that she stays where she is and the rest goes round:
 * the stars at their true place, the figures, and the ground, which comes up as she goes down.
 */
const STRIP = 2600;
const KEEP = 600;
/** The land one sees from the tower, drawn once. */
function land(dpr: number) {
  const c = document.createElement("canvas");
  c.width = STRIP * dpr;
  c.height = 420 * dpr;
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 150 * dpr);
  g.fillStyle = "#0d0d10";
  g.fillRect(0, 8, STRIP, 280);
  range(g, 0, STRIP, 6, 2.1, 118, "#17171c", "#09090b", "#4b4951");
  mist(g, 0, STRIP, 22, 46, "20,20,25", 4);
  range(g, 0, STRIP, 40, 5.4, 78, "#111115", "#060607", "#3d3b42");
  citadel(g, KEEP, 34, 1.25, 14);
  mist(g, 0, STRIP, 52, 40, "14,14,18", 9);
  wood(g, 0, STRIP, 52, 8, 44);
  return c;
}
let kept: HTMLCanvasElement | null = null;

export interface View {
  /** Where she is on the page, and pixels per degree. */
  x: number;
  y: number;
  r: number;
  k: number;
  /** The ground line, when it does not follow her. */
  horizon?: number;
  /** Where words stand: no name of the sky is written there. */
  quiet?: { x: number; y: number; w: number; h: number };
}
export function Firmament({ ms, place, view, figures, fr, children }: { ms: number; place: Place; view: View; /** The lines between the stars, with their names or without. */ figures: boolean | "lines"; fr: boolean; children: ReactNode }) {
  const sky = useRef<HTMLCanvasElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const now = useRef({ ms, to: ms, raf: 0 });
  const all = useRef({ place, view, figures, fr });
  all.current = { place, view, figures, fr };

  const draw = (t: number) => {
    const c = sky.current;
    if (!c) return;
    const { place, view: seenFrom, figures, fr } = all.current;
    const view = { ...seenFrom, k: seenFrom.k || 11 };
    const flat = !seenFrom.k;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const [w, h] = [c.clientWidth, c.clientHeight];
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) (c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr));
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const l = lights(t, place);
    const day = Math.max(0, Math.min(1, (l.sun.alt + 12) / 16));
    // With no scale, the ground is taken away.
    const horizon = view.horizon ?? (flat ? h + 400 : view.y + l.moon.alt * view.k);
    const v = g.createLinearGradient(0, Math.min(0, horizon - 700), 0, Math.max(200, horizon));
    const m = (a: number[], b: number[]) => `rgb(${a.map((x, i) => Math.round(x + (b[i]! - x) * day)).join(",")})`;
    v.addColorStop(0, m([8, 8, 12], [26, 27, 34]));
    v.addColorStop(0.7, m([15, 15, 22], [44, 42, 47]));
    v.addColorStop(1, m([26, 24, 33], [88, 62, 54]));
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
    // Level lines, closer to the ground.
    g.lineWidth = 0.6;
    g.strokeStyle = "rgba(200,206,226,.055)";
    g.beginPath();
    for (let y = ((horizon % 6) + 6) % 6; y < h; y += 6) (g.moveTo(0, y), g.lineTo(w, y));
    g.stroke();
    const at = (ra: number, dec: number): [number, number, number] | null => {
      const s = stand(ra, dec, t, place);
      if (s.alt < -1 && !flat) return null;
      const d = ((s.az - l.moon.az + 540) % 360) - 180;
      const c = Math.cos((Math.min(80, (s.alt + Math.max(0, l.moon.alt)) / 2) * Math.PI) / 180);
      return [view.x + d * view.k * c, view.y - (s.alt - l.moon.alt) * view.k, s.alt];
    };
    const share = 1 - day * 0.94;
    const near = (x: number, y: number) => x > -40 && x < w + 40 && y > -40 && y < h + 40;
    const q = view.quiet;
    const free = (x: number, y: number) => !q || x < q.x - 50 || x > q.x + q.w || y < q.y - 10 || y > q.y + q.h;
    if (figures) {
      g.strokeStyle = `rgba(196,206,232,${0.26 * share})`;
      g.lineWidth = 0.8;
      g.beginPath();
      for (const line of allFigures())
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [at(...line[i - 1]!), at(...line[i]!)];
          if (!a || !b || !(near(a[0], a[1]) || near(b[0], b[1])) || Math.abs(a[0] - b[0]) > 700) continue;
          const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (n < 14) continue;
          const [ux, uy] = [((b[0] - a[0]) / n) * 6, ((b[1] - a[1]) / n) * 6];
          g.moveTo(a[0] + ux, a[1] + uy);
          g.lineTo(b[0] - ux, b[1] - uy);
        }
      g.stroke();
      g.fillStyle = `rgba(196,206,232,${0.5 * share})`;
      g.font = "300 13px 'Archivo Variable', Archivo, sans-serif";
      g.textAlign = "center";
      for (const f of figures === true ? figureNames(fr) : []) {
        const p = at(f.ra, f.dec);
        if (p && near(p[0], p[1]) && free(p[0], p[1]) && Math.hypot(p[0] - view.x, p[1] - view.y) > view.r * 1.25) g.fillText(f.name, p[0], p[1]);
      }
    }
    for (const s of allStars()) {
      const p = at(s.ra, s.dec);
      if (!p || !near(p[0], p[1])) continue;
      const size = Math.max(0, (4.9 - s.mag) / 5.4) ** 1.35 * 3.1 + 0.4;
      const [x, y] = p;
      g.fillStyle = `rgba(${TINTS[s.tint]},${(share * (free(x, y) ? 1 : 0.4) * Math.min(1, 0.3 + size / 2.3)).toFixed(2)})`;
      g.beginPath();
      g.arc(x, y, size * 0.75, 0, 7);
      g.fill();
      if (s.mag < 1.7 && free(x, y)) {
        const q = size * (s.mag < 0.3 ? 5 : 3.2);
        g.strokeStyle = `rgba(${TINTS[s.tint]},${(share * 0.7).toFixed(2)})`;
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(x - q, y);
        g.lineTo(x + q, y);
        g.moveTo(x, y - q);
        g.lineTo(x, y + q);
        g.stroke();
        if (figures === true && s.name && Math.hypot(x - view.x, y - view.y) > view.r * 1.2) {
          g.fillStyle = `rgba(242,237,227,${0.72 * share})`;
          g.textAlign = "left";
          g.font = "500 12px 'Archivo Variable', Archivo, sans-serif";
          g.fillText(s.name, x + q + 4, y + 4);
        }
      }
    }
    if (ground.current) ground.current.style.transform = `translate3d(${(view.horizon ? 0 : -l.moon.az * 0.35).toFixed(1)}px, ${Math.min(h + 160, horizon - 150).toFixed(1)}px, 0)`;
  };

  useEffect(() => {
    const el = ground.current!;
    kept ??= land(Math.min(1.5, window.devicePixelRatio || 1));
    kept.style.cssText = "display:block;width:2600px;max-width:none;height:420px";
    el.prepend(kept);
  }, []);
  // The sky turns to the minute asked, the short way round the clock.
  useEffect(() => {
    const n = now.current;
    n.to = ms;
    const still = document.documentElement.dataset.life === "0";
    const day = 86_164_000;
    const run = () => {
      n.raf = 0;
      const gap = n.to - n.ms;
      // Whole turns of the sky change nothing to see: they are skipped.
      if (Math.abs(gap) > day) n.ms += Math.trunc(gap / day) * day;
      const left = n.to - n.ms;
      n.ms = still || Math.abs(left) < 20_000 ? n.to : n.ms + left * 0.13;
      draw(n.ms);
      if (n.ms !== n.to) n.raf = requestAnimationFrame(run);
    };
    if (!n.raf) run();
  });
  useEffect(() => () => cancelAnimationFrame(now.current.raf), []);
  useEffect(() => {
    const o = new ResizeObserver(() => draw(now.current.ms));
    o.observe(sky.current!);
    return () => o.disconnect();
  }, []);
  return (
    <>
      <canvas ref={sky} className="obs-sky" aria-hidden="true" />
      {children}
      <div className="obs-ground" aria-hidden="true">
        <div ref={ground} className="obs-land">
          <div className="obs-earth" />
        </div>
      </div>
    </>
  );
}
