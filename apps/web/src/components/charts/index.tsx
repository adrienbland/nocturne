import { useId, useMemo, type ReactNode } from "react";
import { Said, steps, useWalk, useWidth } from "./walk";
import "./charts.css";

/**
 * THE ENGRAVED CHARTS. One hand, one meaning everywhere:
 *   solid ivory is what happened, hatched is what is expected or still empty, crimson only now or
 *   what is wrong. The point under the pointer always says its value and its date; arrow keys walk
 *   the points; a screen reader hears them.
 *
 *   <Curve points={[{ at: "14:00", v: 0.4 }]} say={(v) => "40 %"} label="Processeur" />
 *   <Bars  points={[{ at: "lun.", v: 3, expected: false, bad: false }]} say label />
 *   <Areas keys={["CPU", "GPU"]} points={[{ at, v: [1, 2] }]} say label />       stacked
 *   <Ring  parts={[{ name: "Docker", v: 12 }]} say label>centre</Ring>
 *   <Heat  days={[{ day: "2026-12-24", v: 3 }]} say label onPick={(day) => …} />  weeks as columns
 *   <Strips at={["14:00"]} rows={[{ name, v: [0.4], max: 1, say, hot: 0.9 }]} label />   several, one time
 *   <Dial  value={0.4} label="CPU" text="40" />                                  0 to 1, open below
 *
 * `say(v)` writes a value, unit included. `max` fixes the top (a share: 1); without it the chart
 * takes the nearest round figure. `limit` on a curve draws the line not to cross. A null value leaves a gap.
 */
export { Said, useWalk, useWidth } from "./walk";
export { Strips, type Strip } from "./strips";

export interface Point {
  /** What is written for it: an hour, a date. */
  at: string;
  v: number | null;
  /** Not yet: hatched. */
  expected?: boolean;
  /** A word more, under its value. */
  note?: string;
  /** Wrong: crimson. */
  bad?: boolean;
}
interface Base {
  label: string;
  say: (v: number) => string;
  height?: number;
  max?: number;
  className?: string;
}
const FOOT = 22;
const HEAD = 8;

/** The amounts of the scale keep a column of their own, on the left: nothing is drawn over them. */
const gutter = (max: number, say: (v: number) => string) => Math.max(0, ...steps(max, 3).filter((v) => v > 0 && v <= max * 1.001).map((v) => say(v).length)) * 6.6 + 12;
/** The top of the scale; one when there is nothing yet, so an empty chart keeps plain figures. */
const topOf = (v: number[]) => {
  const peak = Math.max(0, ...v);
  return peak > 0 ? steps(peak).at(-1) || 1 : 1;
};

function Frame({ w, h, max, say, left, lines = 3 }: { w: number; left: number; h: number; max: number; say: (v: number) => string; lines?: number }) {
  const list = steps(max, lines).filter((v) => v <= max * 1.001);
  const y = (v: number) => h - FOOT - (v / max) * (h - FOOT - HEAD);
  return (
    <g className="chart-frame">
      {list.map((v) => (
        <g key={v}>
          <line x1={left} x2={w} y1={y(v)} y2={y(v)} className={v ? "" : "chart-ground"} />
          {v > 0 && (
            <text x={0} y={y(v) + 4}>
              {say(v)}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}
function Feet({ points, x, w, h }: { points: { at: string }[]; x: (i: number) => number; w: number; h: number }) {
  const n = points.length;
  const room = Math.max(2, Math.floor(w / 110));
  const each = Math.max(1, Math.ceil((n - 1) / room));
  const list = Array.from({ length: Math.floor((n - 1) / each) + 1 }, (_, i) => i * each).filter((i) => w - x(i) > 34 || i === n - 1);
  if (list.at(-1) !== n - 1 && n > 1 && w - x(list.at(-1)!) > 60) list.push(n - 1);
  return (
    <g className="chart-feet">
      {list.map((i) => (
        <text key={i} x={x(i)} y={h - 5} textAnchor={i === 0 ? "start" : x(i) > w - 26 ? "end" : "middle"}>
          {points[i]!.at}
        </text>
      ))}
    </g>
  );
}
/** Level strokes under a curve, as on the moon: closer and stronger near the line. */
function Engraving({ id, top, h }: { id: string; top: number; h: number }) {
  const list: ReactNode[] = [];
  let y = top;
  let gap = 2.6;
  for (let i = 0; y < h - FOOT && i < 60; i++) {
    const f = (y - top) / Math.max(1, h - FOOT - top);
    list.push(<rect key={i} x="0" width="100%" y={y} height={1.1 - f * 0.5} fill="currentColor" opacity={0.5 - f * 0.36} />);
    y += gap;
    gap *= 1.045;
  }
  return <g clipPath={`url(#${id})`}>{list}</g>;
}

/** What went up and down in time. `now`: the last point is the present, and is marked. */
export function Curve({ points, label, say, height = 170, max, now = true, className = "", bare = false, limit }: Base & { points: Point[]; now?: boolean; bare?: boolean; limit?: number }) {
  const id = useId();
  const [box, w] = useWidth<HTMLDivElement>();
  const n = points.length;
  const top = max ?? topOf(points.map((p) => p.v ?? 0));
  const h = height;
  const foot = bare ? 2 : FOOT;
  const left = bare ? 0 : gutter(top, say);
  const x = (i: number) => left + (n > 1 ? (i / (n - 1)) * (w - left - (now ? 6 : 1)) : 0);
  const y = (v: number) => h - foot - (Math.min(v, top) / top) * (h - foot - HEAD);
  const { at, props } = useWalk({ n, label, say: (i) => `${points[i]!.at}: ${points[i]!.v === null ? "–" : say(points[i]!.v!)}${points[i]!.note ? `, ${points[i]!.note}` : ""}`, find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * w - left) / Math.max(1, w - left)) * (n - 1)))) });
  const shape = useMemo(() => {
    if (!w) return null;
    let s = "";
    let d = "";
    let area = "";
    let run: number[] = [];
    const close = () => {
      if (run.length > 1) area += `M${x(run[0]!)} ${h - foot}${run.map((i) => `L${x(i).toFixed(1)} ${y(points[i]!.v!).toFixed(1)}`).join("")}L${x(run.at(-1)!)} ${h - foot}Z`;
      run = [];
    };
    points.forEach((p, i) => {
      if (p.v === null) return close();
      const from = points[i - 1];
      const step = `${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`;
      if (from && from.v !== null) {
        const seg = `M${x(i - 1).toFixed(1)} ${y(from.v).toFixed(1)}L${step}`;
        if (p.expected) d += seg;
        else s += s && !points[i - 1]!.expected && run.length > 1 ? `L${step}` : seg;
      }
      if (p.expected) close();
      else run.push(i);
    });
    close();
    const peak = Math.min(...points.map((p) => (p.v === null ? h : y(p.v))));
    return { s, d, area, peak };
  }, [points, w, h, top, left]);
  const last = points[n - 1];
  const p = at === null ? undefined : points[at];
  return (
    <div {...props} ref={box} className={`${props.className} ${className}`} style={{ height: h }}>
      {shape && (
        <svg width={w} height={h} aria-hidden="true">
          <clipPath id={id}>
            <path d={shape.area} />
          </clipPath>
          {!bare && <Frame w={w} h={h} max={top} say={say} left={left} />}
          <Engraving id={id} top={shape.peak} h={h - foot + FOOT} />
          {limit !== undefined && limit <= top && <line x1={0} x2={w} y1={y(limit)} y2={y(limit)} className="chart-limit" />}
          <path d={shape.s} className="chart-line" />
          <path d={shape.d} className="chart-line chart-expected" />
          {points.map((q, i) => q.bad && q.v !== null && <circle key={i} cx={x(i)} cy={y(q.v)} r="2.6" className="chart-bad" />)}
          {now && last?.v != null && at === null && <circle cx={x(n - 1)} cy={y(last.v)} r="4.5" className="chart-now" />}
          {!bare && <Feet points={points} x={x} w={w} h={h} />}
          {p && (
            <>
              <line x1={x(at!)} x2={x(at!)} y1={0} y2={h - foot} className="chart-here" />
              {p.v !== null && <circle cx={x(at!)} cy={y(p.v)} r="4.5" className="chart-dot" />}
            </>
          )}
        </svg>
      )}
      {p && (
        <Said x={x(at!)} w={w} title={p.at}>
          <span className="figure block text-[1.35rem] text-ivory-50">{p.v === null ? "–" : say(p.v)}</span>
          {p.note && <span className="block text-ivory-400">{p.note}</span>}
        </Said>
      )}
    </div>
  );
}

/** Amounts side by side. `now`: the last bar is the present one. */
export function Bars({ points, label, say, height = 170, max, now = false, onPick, className = "", bare = false }: Base & { points: Point[]; now?: boolean; onPick?: (i: number) => void; bare?: boolean }) {
  const id = useId();
  const [box, w] = useWidth<HTMLDivElement>();
  const n = points.length;
  const h = height;
  const foot = bare ? 2 : FOOT;
  const top = max ?? topOf(points.map((p) => p.v ?? 0));
  const left = bare ? 0 : gutter(top, say);
  const each = Math.max(1, w - left) / Math.max(1, n);
  const thick = Math.max(1.5, Math.min(44, each - Math.max(1.5, each * 0.22)));
  const x = (i: number) => left + each * (i + 0.5);
  const y = (v: number) => h - foot - (Math.min(v, top) / top) * (h - foot - HEAD);
  const { at, props } = useWalk({ n, label, onPick, say: (i) => `${points[i]!.at}: ${points[i]!.v === null ? "–" : say(points[i]!.v!)}${points[i]!.note ? `, ${points[i]!.note}` : ""}`, find: (f) => Math.min(n - 1, Math.max(0, Math.floor((f * w - left) / each))) });
  const p = at === null ? undefined : points[at];
  return (
    <div {...props} ref={box} className={`${props.className} ${className}`} style={{ height: h }}>
      {w > 0 && (
        <svg width={w} height={h} aria-hidden="true">
          <pattern id={id} width="4.600" height="4.600" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <path d="M0 0V4.600" stroke="rgb(var(--ivory-300))" strokeWidth="1.300" />
          </pattern>
          {!bare && <Frame w={w} h={h} max={top} say={say} left={left} />}
          {points.map((q, i) => {
            if (q.v === null) return null;
            const t = Math.min(y(q.v), h - foot - (q.v > 0 ? 2 : 0.8));
            const on = at === i;
            const red = q.bad || (now && i === n - 1);
            return (
              <g key={i} opacity={at !== null && !on ? 0.55 : 1}>
                <rect x={x(i) - thick / 2} y={t} width={thick} height={h - foot - t} fill={q.expected ? `url(#${id})` : undefined} className={q.expected ? "chart-bar-expected" : red ? "chart-bar-red" : "chart-bar"} />
                {!q.expected && thick > 7 && q.v > 0 && <rect x={x(i) + thick / 2 - 2} y={t + 1} width="1.200" height={Math.max(0, h - foot - t - 1)} className="chart-cut" />}
              </g>
            );
          })}
          {!bare && <Feet points={points} x={x} w={w} h={h} />}
        </svg>
      )}
      {p && (
        <Said x={x(at!)} w={w} title={p.at}>
          <span className="figure block text-[1.35rem] text-ivory-50">{p.v === null ? "–" : say(p.v)}</span>
          {p.note && <span className="block text-ivory-400">{p.note}</span>}
        </Said>
      )}
    </div>
  );
}

/* Tones of a set: told apart by their cut as much as by their colour. */
const CUT = [
  { a: 0, gap: 0, c: "--ivory-200" },
  { a: 62, gap: 4, c: "--ivory-300" },
  { a: 0, gap: 3.4, c: "--ivory-400" },
  { a: -62, gap: 5, c: "--ember-400" },
  { a: 90, gap: 5, c: "--ivory-300" },
  { a: 28, gap: 7, c: "--ivory-500" },
] as const;
function Cuts({ id, n }: { id: string; n: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const c = CUT[i % CUT.length]!;
        if (!c.gap)
          return (
            <pattern key={i} id={`${id}${i}`} width="8" height="8" patternUnits="userSpaceOnUse">
              <rect width="8" height="8" fill={`rgb(var(${c.c}))`} />
            </pattern>
          );
        return (
          <pattern key={i} id={`${id}${i}`} width={c.gap} height={c.gap} patternUnits="userSpaceOnUse" patternTransform={`rotate(${c.a})`}>
            <rect width={c.gap} height={c.gap} fill="rgb(var(--ink-900))" />
            <rect width={c.gap} height={c.gap * 0.42} fill={`rgb(var(${c.c}))`} />
          </pattern>
        );
      })}
    </>
  );
}
/** The square that says which cut is which. */
export function CutMark({ i }: { i: number }) {
  const id = useId();
  return (
    <svg width="14" height="14" className="inline-block shrink-0 align-[-2px]" aria-hidden="true">
      <Cuts id={id} n={i + 1} />
      <rect width="14" height="14" rx="1.500" fill={`url(#${id}${i})`} />
    </svg>
  );
}

/** Several amounts that make a whole, one on the other. */
export function Areas({ keys, points, label, say, height = 190, max, className = "" }: Base & { keys: string[]; points: { at: string; v: number[] }[] }) {
  const id = useId();
  const [box, w] = useWidth<HTMLDivElement>();
  const n = points.length;
  const h = height;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const top = max ?? topOf(points.map((p) => sum(p.v)));
  const left = gutter(top, say);
  const x = (i: number) => left + (n > 1 ? (i / (n - 1)) * (w - left) : 0);
  const y = (v: number) => h - FOOT - (Math.min(v, top) / top) * (h - FOOT - HEAD);
  const { at, props } = useWalk({ n, label, say: (i) => `${points[i]!.at}: ${keys.map((k, j) => `${k} ${say(points[i]!.v[j] ?? 0)}`).join(", ")}`, find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * w - left) / Math.max(1, w - left)) * (n - 1)))) });
  const p = at === null ? undefined : points[at];
  const low = points.map(() => 0);
  return (
    <div>
      <div {...props} ref={box} className={`${props.className} ${className}`} style={{ height: h }}>
        {w > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            <Cuts id={id} n={keys.length} />
            <Frame w={w} h={h} max={top} say={say} left={left} />
            {keys.map((k, j) => {
              const under = points.map((_, i) => `${x(i).toFixed(1)} ${y(low[i]!).toFixed(1)}`);
              points.forEach((q, i) => (low[i]! += q.v[j] ?? 0));
              const over = points.map((_, i) => `${x(i).toFixed(1)} ${y(low[i]!).toFixed(1)}`);
              return (
                <g key={k}>
                  <path d={`M${over.join("L")}L${[...under].reverse().join("L")}Z`} fill={`url(#${id}${j})`} />
                  <path d={`M${over.join("L")}`} className="chart-edge" />
                </g>
              );
            })}
            <Feet points={points} x={x} w={w} h={h} />
            {p && <line x1={x(at!)} x2={x(at!)} y1={0} y2={h - FOOT} className="chart-here" />}
          </svg>
        )}
        {p && (
          <Said x={x(at!)} w={w} title={p.at}>
            {keys.map((k, j) => (
              <span key={k} className="flex items-center gap-2 whitespace-nowrap">
                <CutMark i={j} />
                <span className="flex-1 pr-3 text-ivory-300">{k}</span>
                <span className="num font-semibold text-ivory-50">{say(p.v[j] ?? 0)}</span>
              </span>
            )).reverse()}
          </Said>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ivory-300">
        {keys.map((k, j) => (
          <li key={k} className="flex items-center gap-2">
            <CutMark i={j} />
            {k}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The parts of a whole. The centre says the part one stands on, else what is given. */
export function Ring({ parts, label, say, size = 210, children, onPick, className = "" }: { parts: { name: string; v: number; bad?: boolean }[]; label: string; say: (v: number) => string; size?: number; children?: ReactNode; onPick?: (i: number) => void; className?: string }) {
  const id = useId();
  const all = parts.reduce((a, p) => a + p.v, 0) || 1;
  const ends: number[] = [];
  let run = 0;
  for (const p of parts) ends.push((run += p.v / all));
  const { at, props } = useWalk({
    n: parts.length,
    label,
    onPick,
    say: (i) => `${parts[i]!.name}: ${say(parts[i]!.v)}`,
    find: (fx, fy) => {
      const [dx, dy] = [fx - 0.5, fy - 0.5];
      const r = Math.hypot(dx, dy);
      if (r < 0.27 || r > 0.52) return null;
      const a = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) % 1;
      const i = ends.findIndex((e) => a <= e);
      return i < 0 ? parts.length - 1 : i;
    },
  });
  const p = at === null ? undefined : parts[at];
  const arc = (a: number, b: number, o: number) => {
    const big = b - a > 0.5 ? 1 : 0;
    const pt = (f: number, r: number) => `${(100 + Math.sin(f * Math.PI * 2) * r).toFixed(2)} ${(100 - Math.cos(f * Math.PI * 2) * r).toFixed(2)}`;
    const e = Math.min(b, a + 0.99995);
    return `M${pt(a, o)}A${o} ${o} 0 ${big} 1 ${pt(e, o)}L${pt(e, 66)}A66 66 0 ${big} 0 ${pt(a, 66)}Z`;
  };
  return (
    <div {...props} className={`${props.className} chart-ring ${className}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 200 200" className="size-full" aria-hidden="true">
        <Cuts id={id} n={Math.min(CUT.length, parts.length)} />
        {parts.map((q, i) => (
          <path key={q.name + i} d={arc(i ? ends[i - 1]! : 0, ends[i]!, at === i ? 99 : 94)} fill={q.bad ? "rgb(var(--crimson-500))" : `url(#${id}${i % CUT.length})`} stroke="rgb(var(--ink-950))" strokeWidth="2" />
        ))}
        <circle cx="100" cy="100" r="61" className="chart-ring-in" />
      </svg>
      <span className="absolute inset-[21%] flex flex-col items-center justify-center text-center">
        {p ? (
          <>
            <span className="figure text-[1.5rem] text-ivory-50">{say(p.v)}</span>
            <span className="mt-1.5 line-clamp-2 text-[12.5px] leading-tight text-ivory-300">{p.name}</span>
          </>
        ) : (
          children
        )}
      </span>
    </div>
  );
}

/** Days as a wall of small stones, weeks in columns, Monday on top. `v`: 0 to `max`; null is before the beginning. */
export function Heat({ days, label, say, max, onPick, locale = "fr-FR", className = "" }: { days: { day: string; v: number | null }[]; label: string; say: (v: number, day: string) => string; max?: number; onPick?: (day: string) => void; locale?: string; className?: string }) {
  const id = useId();
  const [box, w] = useWidth<HTMLDivElement>();
  const lead = days.length ? (new Date(`${days[0]!.day}T12:00`).getDay() + 6) % 7 : 0;
  const cols = Math.ceil((days.length + lead) / 7);
  const names = 26;
  const s = Math.min(20, Math.max(9, (w - names) / Math.max(1, cols)));
  const top = max ?? Math.max(1, ...days.map((d) => d.v ?? 0));
  const H = s * 7 + 20;
  // The latest weeks stay in sight when there is no room for all.
  const skip = Math.max(0, cols - Math.floor((w - names) / s));
  const full = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const cell = (i: number) => [Math.floor((i + lead) / 7) - skip, (i + lead) % 7] as const;
  const { at, props } = useWalk({
    n: days.length,
    label,
    up: 1,
    side: 7,
    onPick: onPick && ((i) => onPick(days[i]!.day)),
    say: (i) => `${full(days[i]!.day)}: ${days[i]!.v === null ? "–" : say(days[i]!.v!, days[i]!.day)}`,
    find: (fx, fy) => {
      const c = Math.floor((fx * w - names) / s) + skip;
      const r = Math.floor((fy * H - 18) / s);
      const i = c * 7 + r - lead;
      return r >= 0 && r < 7 && c >= skip && i >= 0 && i < days.length ? i : null;
    },
  });
  const p = at === null ? undefined : days[at];
  let month = "";
  let written = -9;
  return (
    <div {...props} ref={box} className={`${props.className} ${className}`} style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} aria-hidden="true">
          <pattern id={id} width="3.400" height="3.400" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <path d="M0 0V3.400" stroke="rgb(var(--ink-600))" strokeWidth="1" />
          </pattern>
          {[0, 2, 4, 6].map((r) => (
            <text key={r} x={0} y={18 + s * r + s * 0.72} className="chart-small">
              {new Date(2024, 0, 1 + r).toLocaleDateString(locale, { weekday: "short" }).slice(0, 2)}
            </text>
          ))}
          {days.map((d, i) => {
            const [c, r] = cell(i);
            if (c < 0) return null;
            const m = d.day.slice(0, 7);
            const first = m !== month && r === 0;
            if (first) month = m;
            // A month cut short at the edge leaves its place to the next.
            const next = first && days[i + Math.ceil(40 / s) * 7]?.day.slice(0, 7);
            const head = first && next === m && (c - written) * s > 34;
            if (head) written = c;
            const f = d.v === null ? 0 : Math.min(1, d.v / top);
            const [cx, cy] = [names + c * s, 18 + r * s];
            return (
              <g key={d.day}>
                {head && names + c * s < w - 24 && (
                  <text x={cx} y={11} className="chart-small">
                    {new Date(`${d.day}T12:00`).toLocaleDateString(locale, { month: "short" })}
                  </text>
                )}
                {d.v === null && <circle cx={cx + s / 2} cy={cy + s / 2} r="1" fill="rgb(var(--ink-600))" />}
                {d.v !== null && <rect x={cx + 1} y={cy + 1} width={s - 2} height={s - 2} rx="1.500" fill={f ? "rgb(var(--ivory-200))" : `url(#${id})`} opacity={f ? 0.26 + 0.74 * f : 1} />}
                {i === days.length - 1 && <rect x={cx + 0.5} y={cy + 0.5} width={s - 1} height={s - 1} rx="2" className="chart-today" />}
                {at === i && <rect x={cx} y={cy} width={s} height={s} rx="2" className="chart-square" />}
              </g>
            );
          })}
        </svg>
      )}
      {p && (
        <Said x={names + cell(at!)[0] * s + s} w={w} top={-6} title={full(p.day)}>
          <span className="block font-semibold text-ivory-50">{p.v === null ? "–" : say(p.v, p.day)}</span>
        </Said>
      )}
    </div>
  );
}

/** A dial cut in copper, open below: solid ticks up to the value, a hand, crimson from `warn` on. */
export function Dial({ value, label, text, warn = 0.85, className = "size-28" }: { value: number | null; label: string; text?: string; warn?: number; className?: string }) {
  const v = Math.min(1, Math.max(0, value ?? 0));
  const hot = value !== null && v >= warn;
  const N = 54;
  const at = (f: number) => ((-135 + 270 * f) * Math.PI) / 180;
  const p = (f: number, r: number) => `${(50 + r * Math.sin(at(f))).toFixed(2)} ${(50 - r * Math.cos(at(f))).toFixed(2)}`;
  return (
    <figure className={`relative ${className}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      <svg viewBox="0 0 100 100" className="size-full overflow-visible" aria-hidden="true">
        <path d={`M${p(0, 49.4)}A49.4 49.4 0 1 1 ${p(1, 49.4)}`} fill="none" stroke="rgb(var(--ink-600))" strokeWidth=".8" />
        {Array.from({ length: N + 1 }, (_, i) => {
          const f = i / N;
          const on = value !== null && v > 0 && f <= v + 0.001;
          const major = i % 9 === 0;
          return <path key={i} d={`M${p(f, on ? 36 : major ? 38 : 41)}L${p(f, 47)}`} stroke={on ? (hot ? "rgb(var(--crimson-500))" : "rgb(var(--ivory-200))") : "rgb(var(--ink-550))"} strokeWidth={on ? 2.1 : 0.9} />;
        })}
        {value !== null && (
          <g className="chart-hand" style={{ transform: `rotate(${-135 + 270 * v}deg)` }}>
            <path d="M50 0.500l2.600 5h-5.200z" fill={hot ? "rgb(var(--crimson-400))" : "rgb(var(--ivory-50))"} transform="translate(0 -4)" />
          </g>
        )}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`figure text-[1.6rem] ${hot ? "text-crimson-400" : "text-ivory-50"}`}>{text ?? (value === null ? "–" : `${Math.round(v * 100)}`)}</span>
        <span className="mt-1 text-xs text-ivory-400">{label}</span>
      </figcaption>
    </figure>
  );
}
