import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Said, useWalk, useWidth } from "../charts";
import { Axes, FOOT, LEFT, nearest, RIGHT, ticks } from "./Curve";
import { ramp } from "./draw/base";
import { HEAT_H, HEAT_W, type Row } from "./sim/journal";
import { num } from "./worlds";

/** The charts of a run that a line cannot tell: a fan, a crowd by its results, how the time is used, where they go, what is in a head. */

export const TINTS = ["#D7263D", "#E8C47A", "#4FA884", "#6C8FD6", "#EE8A3A", "#CFC9BE", "#C97B5A", "#58AFA6", "#9A958D", "#7A2B38"];
const GRID = "#26262B";
const LABEL = "#9A958D";

/** A canvas as sharp as the screen, painted again when its size or its figures change. */
function useSheet(paint: (g: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef(paint);
  last.current = paint;
  const draw = () => {
    const c = ref.current;
    if (!c || !c.clientWidth) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) ((c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr)));
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    last.current(g, w, h);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(draw, deps);
  useEffect(() => {
    const ro = new ResizeObserver(draw);
    ro.observe(ref.current!);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

const L = 40;
const R = 10;
const B = 24;
/** Marks of an axis of generations. */
function foot(g: CanvasRenderingContext2D, w: number, h: number, x0: number, x1: number) {
  g.font = "12px Archivo, sans-serif";
  g.fillStyle = LABEL;
  g.textAlign = "center";
  const whole = x1 - x0 > 4;
  for (const v of ticks(x1, x0, w < 420 ? 4 : 6)) if (!whole || Number.isInteger(v)) g.fillText(num(v, whole ? 0 : 1), L + ((v - x0) / (x1 - x0 || 1)) * (w - L - R), h - 6);
}
/** The line of the journal under the finger. */
function useFinger(rows: Row[]) {
  const [at, setAt] = useState<number | null>(null);
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (rows.length < 2) return;
    const r = e.currentTarget.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - r.left - L) / (r.width - L - R)));
    const x = rows[0]!.x + k * (rows.at(-1)!.x - rows[0]!.x);
    let i = 0;
    while (i < rows.length - 1 && Math.abs(rows[i + 1]!.x - x) <= Math.abs(rows[i]!.x - x)) i++;
    setAt(i);
  };
  const i = at !== null && at < rows.length ? at : null;
  return { i, on: { onPointerMove: move, onPointerDown: move, onPointerLeave: () => setAt(null) } };
}
function needle(g: CanvasRenderingContext2D, x: number, h: number) {
  g.strokeStyle = "#F2EDE3";
  g.globalAlpha = 0.55;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(x, 8);
  g.lineTo(x, h - B);
  g.stroke();
  g.globalAlpha = 1;
}

export function Key({ items }: { items: { name: string; color: string; value?: string }[] }) {
  return (
    <figcaption className="mb-2.5 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ivory-300">
      {items.map((s) => (
        <span key={s.name} className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-[2px]" style={{ background: s.color }} aria-hidden="true" />
          {s.name}
          {s.value !== undefined && <span className="num text-ivory-50">{s.value}</span>}
        </span>
      ))}
    </figcaption>
  );
}

/** From the worst to the best of each generation, the middle half darker. */
export function Fan({ rows, names, digits = 1, label, height = 260 }: { rows: Row[]; names: { best: string; mid: string; worst: string; half: string; x: string }; digits?: number; label: string; height?: number }) {
  const { i, on } = useFinger(rows);
  const row = rows[i ?? rows.length - 1];
  const ref = useSheet(
    (g, w, h) => {
      if (rows.length < 2) return;
      const x0 = rows[0]!.x;
      const x1 = rows.at(-1)!.x;
      let lo = Infinity;
      let hi = -Infinity;
      for (const r of rows) ((lo = Math.min(lo, r.v.worst ?? 0)), (hi = Math.max(hi, r.v.best ?? 0)));
      lo = Math.min(0, lo);
      const marks = ticks(hi * 1.04, lo, 4);
      const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (w - L - R);
      const Y = (v: number) => h - B - ((v - lo) / (hi * 1.04 - lo || 1)) * (h - B - 10);
      g.font = "12px Archivo, sans-serif";
      for (const m of marks) {
        g.fillStyle = m === 0 ? "#54545C" : GRID;
        g.fillRect(L, Math.round(Y(m)), w - L - R, 1);
        g.fillStyle = LABEL;
        g.textAlign = "right";
        g.fillText(num(m, Number.isInteger(m) ? 0 : 1), L - 8, Y(m) + 4);
      }
      const band = (a: string, b: string, alpha: number) => {
        g.beginPath();
        rows.forEach((r) => g.lineTo(X(r.x), Y(r.v[a]!)));
        for (let k = rows.length - 1; k >= 0; k--) g.lineTo(X(rows[k]!.x), Y(rows[k]!.v[b]!));
        g.closePath();
        g.globalAlpha = alpha;
        g.fillStyle = "#CFC9BE";
        g.fill();
        g.globalAlpha = 1;
      };
      band("worst", "best", 0.08);
      band("q1", "q3", 0.16);
      for (const [k, color, width] of [["worst", "#6B6760", 1.2], ["mid", "#CFC9BE", 2], ["best", "#D7263D", 2.2]] as const) {
        g.beginPath();
        rows.forEach((r) => g.lineTo(X(r.x), Y(r.v[k]!)));
        g.strokeStyle = color;
        g.lineWidth = width;
        g.lineJoin = "round";
        g.stroke();
      }
      foot(g, w, h, x0, x1);
      if (i !== null) needle(g, X(rows[i]!.x), h);
    },
    [rows, i, height],
  );
  const f = (k: string) => num(row?.v[k] ?? 0, digits);
  return (
    <figure>
      <Key items={[{ name: names.best, color: "#D7263D", value: f("best") }, { name: names.half, color: "#4A4844", value: `${f("q1")} – ${f("q3")}` }, { name: names.mid, color: "#CFC9BE", value: f("mid") }, { name: names.worst, color: "#6B6760", value: f("worst") }]} />
      <canvas ref={ref} role="img" aria-label={label} className="block w-full touch-pan-y" style={{ height }} {...on} />
      <p className="num mt-1 text-right text-[13px] text-ivory-400">{row ? `${names.x} ${num(row.x, Number.isInteger(row.x) ? 0 : 1)}` : ""}</p>
    </figure>
  );
}

const WARM = ramp(["#121214", "#3B1118", "#8E1B2C", "#D7263D", "#EE8A3A", "#F6E3B4"], 96);
const COOL = ramp(["#121214", "#1C2A3C", "#34527E", "#6C8FD6", "#CFE0F5"], 96);

/** Every generation is a column: bright where many of them ended. The one under the finger is shown in full above. */
export function Crowd({ rows, label, names, digits = 1 }: { rows: Row[]; label: string; names: { x: string; people: string }; digits?: number }) {
  const list = rows.filter((r) => r.hist);
  const { i, on } = useFinger(list);
  const row = list[i ?? list.length - 1];
  const top = useSheet(
    (g, w, h) => {
      if (!row?.hist) return;
      const most = Math.max(...row.hist);
      const n = row.hist.length;
      const bw = (w - L - R) / n;
      row.hist.forEach((c, k) => {
        const bh = (c / most) * (h - 34);
        g.fillStyle = k === n - 1 ? "#D7263D" : "#CFC9BE";
        g.globalAlpha = c ? 1 : 0.2;
        g.fillRect(L + k * bw + 1, h - 20 - Math.max(1, bh), Math.max(1, bw - 2), Math.max(1, bh));
        if (c && bw > 17) {
          g.globalAlpha = 1;
          g.fillStyle = LABEL;
          g.font = "11px Archivo, sans-serif";
          g.textAlign = "center";
          g.fillText(String(c), L + (k + 0.5) * bw, h - 25 - bh);
        }
      });
      g.globalAlpha = 1;
      g.fillStyle = LABEL;
      g.font = "12px Archivo, sans-serif";
      for (const p of [0, 0.5, 1]) {
        g.textAlign = p === 0 ? "left" : p === 1 ? "right" : "center";
        g.fillText(num(row.lo! + (row.hi! - row.lo!) * p, digits), L + p * (w - L - R), h - 5);
      }
    },
    [row],
  );
  const all = useSheet(
    (g, w, h) => {
      if (list.length < 2) return;
      let lo = Infinity;
      let hi = -Infinity;
      for (const r of list) ((lo = Math.min(lo, r.lo!)), (hi = Math.max(hi, r.hi!)));
      const x0 = list[0]!.x;
      const x1 = list.at(-1)!.x;
      const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (w - L - R);
      const Y = (v: number) => h - B - ((v - lo) / (hi - lo || 1)) * (h - B - 8);
      g.fillStyle = "#121214";
      g.fillRect(L, 8, w - L - R, h - B - 8);
      list.forEach((r, k) => {
        const a = k ? (X(list[k - 1]!.x) + X(r.x)) / 2 : X(r.x);
        const b = k < list.length - 1 ? (X(r.x) + X(list[k + 1]!.x)) / 2 : X(r.x);
        const total = r.hist!.reduce((s, c) => s + c, 0) || 1;
        r.hist!.forEach((c, q) => {
          if (!c) return;
          const step = (r.hi! - r.lo!) / r.hist!.length;
          const y1 = Y(r.lo! + step * (q + 1));
          g.fillStyle = WARM[Math.round(Math.min(1, 0.22 + (c / total) * 2.4) * 95)]!;
          g.fillRect(a, y1, Math.max(1, b - a + 0.5), Math.max(1.5, Y(r.lo! + step * q) - y1 + 0.5));
        });
      });
      g.font = "12px Archivo, sans-serif";
      g.fillStyle = LABEL;
      g.textAlign = "right";
      for (const m of ticks(hi, lo, 4)) g.fillText(num(m, Number.isInteger(m) ? 0 : 1), L - 8, Y(m) + 4);
      foot(g, w, h, x0, x1);
      if (i !== null) needle(g, X(list[i]!.x), h);
    },
    [list.length, rows, i],
  );
  return (
    <figure>
      <figcaption className="mb-1 text-[13px] text-ivory-300">{row ? `${names.x} ${num(row.x)}, ${names.people.replace("{n}", String(row.hist!.reduce((s, c) => s + c, 0)))}` : ""}</figcaption>
      <canvas ref={top} className="block h-32 w-full" aria-hidden="true" />
      <canvas ref={all} role="img" aria-label={label} className="mt-3 block h-52 w-full touch-pan-y" {...on} />
    </figure>
  );
}

/** What the time was spent on, generation after generation: the whole height is all of it. */
export function Stacked({ rows, names, label, xName, height = 260 }: { rows: { x: number; acts?: number[] }[]; names: string[]; label: string; xName: string; height?: number }) {
  const list = rows.filter((r) => r.acts) as Row[];
  const { i, on } = useFinger(list);
  const row = list[i ?? list.length - 1];
  const ref = useSheet(
    (g, w, h) => {
      if (list.length < 2) return;
      const x0 = list[0]!.x;
      const x1 = list.at(-1)!.x;
      const X = (x: number) => L + ((x - x0) / (x1 - x0 || 1)) * (w - L - R);
      const H = h - B - 8;
      const under = new Float32Array(list.length);
      names.forEach((_, a) => {
        g.beginPath();
        list.forEach((r, k) => g.lineTo(X(r.x), 8 + H * (1 - under[k]!)));
        const over = list.map((r, k) => under[k]! + (r.acts![a] ?? 0));
        for (let k = list.length - 1; k >= 0; k--) g.lineTo(X(list[k]!.x), 8 + H * (1 - over[k]!));
        g.closePath();
        g.fillStyle = TINTS[a % TINTS.length]!;
        g.fill();
        g.strokeStyle = "#0E0E10";
        g.lineWidth = 1;
        g.stroke();
        over.forEach((v, k) => (under[k] = v));
      });
      g.font = "12px Archivo, sans-serif";
      g.fillStyle = LABEL;
      g.textAlign = "right";
      for (const p of [0, 0.5, 1]) g.fillText(`${p * 100}`, L - 8, 12 + H * (1 - p));
      foot(g, w, h, x0, x1);
      if (i !== null) needle(g, X(list[i]!.x), h);
    },
    [rows, i, names.length],
  );
  return (
    <figure>
      <Key items={names.map((name, a) => ({ name, color: TINTS[a % TINTS.length]!, value: row ? `${Math.round((row.acts![a] ?? 0) * 100)} %` : "" }))} />
      <canvas ref={ref} role="img" aria-label={label} className="block w-full touch-pan-y" style={{ height }} {...on} />
      <p className="num mt-1 text-right text-[13px] text-ivory-400">{row ? `${xName} ${num(row.x, Number.isInteger(row.x) ? 0 : 1)}` : ""}</p>
    </figure>
  );
}

/** Where they go, or where it ends: one square per place, brighter when it is used more. */
export function Ground({ heat, under, label, cool = false, aspect }: { heat: Float32Array; under?: HTMLCanvasElement | null; label: string; cool?: boolean; aspect: string }) {
  const ref = useSheet(
    (g, w, h) => {
      let top = 0;
      for (const v of heat) top = Math.max(top, v);
      const c = document.createElement("canvas");
      c.width = HEAT_W;
      c.height = HEAT_H;
      const q = c.getContext("2d")!;
      const img = q.createImageData(HEAT_W, HEAT_H);
      const pal = (cool ? COOL : WARM).map((s) => s.match(/\d+/g)!.map(Number));
      for (let k = 0; k < heat.length; k++) {
        const v = top ? Math.log1p((heat[k]! / top) * 40) / Math.log1p(40) : 0;
        const [r, gr, b] = pal[Math.round(v * 95)]!;
        img.data.set([r!, gr!, b!, under ? Math.round(90 + 165 * v) : 255], k * 4);
      }
      q.putImageData(img, 0, 0);
      g.fillStyle = "#0E0E10";
      g.fillRect(0, 0, w, h);
      if (under?.width) ((g.globalAlpha = 0.5), g.drawImage(under, 0, 0, w, h), (g.globalAlpha = 1));
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(c, 0, 0, w, h);
    },
    [heat, cool, under],
  );
  return <canvas ref={ref} role="img" aria-label={label} className={`block w-full rounded-[3px] ${aspect}`} />;
}

/** All the weights of a network: ivory pulls, crimson pushes back. One block per layer, one line per neuron. */
export function Weights({ sizes, weights, label }: { sizes: number[]; weights: Float32Array; label: string }) {
  const ref = useSheet(
    (g, w, h) => {
      const blocks = sizes.slice(1).map((n, l) => ({ rows: n, cols: sizes[l]! + 1 }));
      const wide = blocks.reduce((s, b) => s + b.cols, 0);
      const cw = (w - (blocks.length - 1) * 18) / wide;
      let k = 0;
      let x = 0;
      for (const b of blocks) {
        const ch = Math.min(26, (h - 4) / b.rows);
        const y0 = (h - ch * b.rows) / 2;
        for (let j = 0; j < b.rows; j++)
          for (let i = 0; i < b.cols; i++) {
            const v = Math.max(-1, Math.min(1, weights[k++]! / 2));
            g.fillStyle = v >= 0 ? `rgba(242,237,227,${0.05 + v * 0.9})` : `rgba(215,38,61,${0.05 - v * 0.95})`;
            g.fillRect(x + i * cw, y0 + j * ch, Math.max(0.6, cw - 1), Math.max(0.6, ch - 1));
          }
        x += b.cols * cw + 18;
      }
    },
    [weights, sizes.join()],
  );
  return <canvas ref={ref} role="img" aria-label={label} className="block h-64 w-full" />;
}

/** Several runs on the same axes: one colour each, the newest in crimson. */
export function Overlay({ runs, label, digits = 1 }: { runs: { name: string; x: number[]; y: number[] }[]; label: string; digits?: number }) {
  const [box, w] = useWidth<HTMLDivElement>();
  const all = runs.filter((r) => r.x.length > 1);
  const long = all.reduce<number[]>((a, r) => (r.x.length > a.length ? r.x : a), []);
  const x1 = Math.max(1e-6, ...all.map((r) => r.x.at(-1)!));
  const lo = Math.min(0, ...all.map((r) => Math.min(...r.y)));
  const hi = Math.max(1e-6, ...all.map((r) => Math.max(...r.y))) * 1.05;
  const h = 250;
  const X = (v: number) => LEFT + (v / x1) * (w - LEFT - RIGHT);
  const Y = (v: number) => h - FOOT - ((v - lo) / (hi - lo)) * (h - FOOT - 10);
  const value = (r: { x: number[]; y: number[] }, v: number) => (v > r.x.at(-1)! ? null : (r.y[nearest(r.x, v)] ?? 0));
  const { at, props } = useWalk({
    n: long.length,
    label,
    say: (i) => `${num(long[i]!)}: ${all.map((r) => [r.name, value(r, long[i]!)] as const).filter(([, v]) => v !== null).map(([n, v]) => `${n} ${num(v!, digits)}`).join(", ")}`,
    find: (f) => (long.length ? nearest(long, ((f * w - LEFT) / Math.max(1, w - LEFT - RIGHT)) * x1) : null),
  });
  if (!all.length) return null;
  const here = at === null ? null : long[at]!;
  return (
    <figure>
      <Key items={all.map((r, k) => ({ name: r.name, color: TINTS[k % TINTS.length]!, value: num(r.y.at(-1) ?? 0, digits) }))} />
      <div {...props} ref={box} style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            <Axes w={w} h={h} ys={ticks(hi, lo, 4)} xs={ticks(x1, 0, w < 420 ? 4 : 6)} X={X} Y={Y} />
            {[...all].reverse().map((r, q) => {
              const k = all.length - 1 - q;
              return <path key={k} d={r.x.map((v, i) => `${i ? "L" : "M"}${X(v).toFixed(1)} ${Y(r.y[i]!).toFixed(1)}`).join("")} className="chart-line" style={{ stroke: TINTS[k % TINTS.length], strokeWidth: k ? 1.7 : 2.5 }} />;
            })}
            {here !== null && (
              <>
                <line x1={X(here)} x2={X(here)} y1={4} y2={h - FOOT} className="chart-here" />
                {all.map((r, k) => {
                  const v = value(r, here);
                  return v === null ? null : <circle key={k} cx={X(here)} cy={Y(v)} r="4" className="chart-dot" style={{ fill: TINTS[k % TINTS.length] }} />;
                })}
              </>
            )}
          </svg>
        )}
        {here !== null && (
          <Said x={X(here)} w={w} title={num(here, Number.isInteger(here) ? 0 : 1)}>
            {all.map((r, k) => {
              const v = value(r, here);
              return v === null ? null : (
                <span key={k} className="flex items-baseline justify-between gap-4 whitespace-nowrap">
                  <span className="max-w-[11rem] truncate" style={{ color: TINTS[k % TINTS.length] }}>
                    {r.name}
                  </span>
                  <span className="num text-ivory-50">{num(v, digits)}</span>
                </span>
              );
            })}
          </Said>
        )}
      </div>
    </figure>
  );
}

/** The result of a "what if": the setting across, the measure up, every try as a dot and their mean as a line. */
export function Answer({ points, label, xName, yName, digits, xDigits, option }: { points: { x: number; ys: number[] }[]; label: string; xName: string; yName: string; digits: number; xDigits: number; option?: (x: number) => string }) {
  const [box, w] = useWidth<HTMLDivElement>();
  const h = 270;
  const done = points.filter((p) => p.ys.length);
  if (!done.length) return null;
  const ys = done.flatMap((p) => p.ys);
  const lo = Math.min(0, ...ys);
  const hi = Math.max(1e-6, ...ys) * 1.12;
  const x0 = points[0]!.x;
  const x1 = points.at(-1)!.x;
  const X = (v: number) => LEFT + 22 + ((v - x0) / (x1 - x0 || 1)) * (w - LEFT - RIGHT - 44);
  const Y = (v: number) => h - 44 - ((v - lo) / (hi - lo)) * (h - 58);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  return (
    <figure>
      <figcaption className="mb-1 text-[13px] text-ivory-300">{yName}</figcaption>
      <div ref={box} className="chart" style={{ height: h }} role="img" aria-label={`${label}: ${done.map((p) => `${option?.(p.x) || num(p.x, xDigits)}: ${num(mean(p.ys), digits)}`).join(", ")}`}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            <Axes w={w} h={h} ys={ticks(hi, lo, 4)} xs={[]} X={X} Y={Y} />
            <path d={done.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(mean(p.ys)).toFixed(1)}`).join("")} className="chart-line" style={{ stroke: "#D7263D", strokeWidth: 2.4 }} />
            {done.map((p) => (
              <g key={p.x}>
                <line x1={X(p.x)} x2={X(p.x)} y1={Y(Math.max(...p.ys))} y2={Y(Math.min(...p.ys))} stroke="#CFC9BE" strokeOpacity=".35" strokeWidth="5" strokeLinecap="round" />
                {p.ys.map((y, k) => (
                  <circle key={k} cx={X(p.x)} cy={Y(y)} r="2.600" fill="#CFC9BE" className="answer-dot" />
                ))}
                <circle cx={X(p.x)} cy={Y(mean(p.ys))} r="5.500" className="chart-now" />
                <text x={X(p.x)} y={Y(Math.max(...p.ys)) - 11} textAnchor="middle" style={{ fill: "#F2EDE3", fontWeight: 650 }}>
                  {num(mean(p.ys), digits)}
                </text>
              </g>
            ))}
            {points.map((p) => (
              <text key={p.x} x={X(p.x)} y={h - 25} textAnchor="middle">
                {option?.(p.x) || num(p.x, xDigits)}
              </text>
            ))}
            <text x={(w + LEFT) / 2} y={h - 5} textAnchor="middle" style={{ fill: "#CFC9BE", fontSize: 12.5 }}>
              {xName}
            </text>
          </svg>
        )}
      </div>
    </figure>
  );
}
