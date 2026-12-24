import { useMemo } from "react";
import { useMinWidth } from "../../lib/ui";
import { useWalk, useWidth } from "./walk";

/**
 * The recorder: several needles on one roll of paper. The rows share the time across, so that one
 * line under the pointer tells what all of them were doing at that moment.
 *
 *   <Strips at={["14:00", …]} rows={[{ name: "Processeur", v: [0.4, …], max: 1, say }]} label />
 *
 * `hot`: from that value on, the stroke is crimson.
 */
export interface Strip {
  name: string;
  v: (number | null)[];
  max: number;
  say: (v: number) => string;
  hot?: number;
  note?: string;
}
export function Strips({ at: times, rows, label, row = 76 }: { at: string[]; rows: Strip[]; label: string; row?: number }) {
  const [box, w] = useWidth<HTMLDivElement>();
  const wide = useMinWidth(768);
  const n = times.length;
  const left = wide ? 178 : 0;
  const head = wide ? 0 : 26;
  const each = row + head;
  const H = each * rows.length + 24;
  const x = (i: number) => left + (n > 1 ? i / (n - 1) : 0) * Math.max(1, w - left - 5);
  const { at, props } = useWalk({
    n,
    label,
    say: (i) => `${times[i]}: ${rows.map((r) => `${r.name} ${r.v[i] == null ? "–" : r.say(r.v[i]!)}`).join(", ")}`,
    find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * w - left) / Math.max(1, w - left - 5)) * (n - 1)))),
  });
  const paths = useMemo(() => {
    if (!w) return [];
    return rows.map((r, k) => {
      const y = (v: number) => k * each + head + 9 + (1 - Math.min(1, v / r.max)) * (row - 14);
      let line = "";
      let hot = "";
      let area = "";
      let from = -1;
      r.v.forEach((v, i) => {
        const end = () => from >= 0 && (area += `L${x(i - 1).toFixed(1)} ${k * each + head + row - 5}Z`);
        if (v === null) return end(), void (from = -1);
        const p = `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        area += from < 0 ? `M${x(i).toFixed(1)} ${k * each + head + row - 5}L${p}` : `L${p}`;
        line += from < 0 ? `M${p}` : `L${p}`;
        const was = r.v[i - 1];
        if (r.hot !== undefined && from >= 0 && was != null && v >= r.hot && was >= r.hot) hot += `M${x(i - 1).toFixed(1)} ${y(was).toFixed(1)}L${p}`;
        if (from < 0) from = i;
        if (i === r.v.length - 1) area += `L${x(i).toFixed(1)} ${k * each + head + row - 5}Z`;
      });
      return { line, hot, area, y };
    });
  }, [rows, w, each, head, row]);
  const marks = Math.max(2, Math.floor((w - left) / 120));
  const here = at ?? n - 1;
  return (
    <div {...props} ref={box} className={`${props.className} strips`} style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} aria-hidden="true">
          <pattern id="strips-lines" width="6" height="3.400" patternUnits="userSpaceOnUse">
            <rect width="6" height=".9" fill="rgb(var(--ivory-300))" />
          </pattern>
          {rows.map((r, k) => {
            const v = r.v[here];
            const base = k * each + head + row - 5;
            return (
              <g key={r.name}>
                <line x1={left} x2={w} y1={base} y2={base} className="chart-floor" />
                <path d={paths[k]!.area} fill="url(#strips-lines)" opacity=".34" />
                <path d={paths[k]!.line} className="chart-line" />
                <path d={paths[k]!.hot} className="chart-line chart-hot" />
                {v != null && <circle cx={x(here)} cy={paths[k]!.y(v)} r="4.2" className={at === null ? "chart-now" : "chart-dot"} />}
              </g>
            );
          })}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={0} y2={H - 22} className="chart-here" />}
          {Array.from({ length: marks + 1 }, (_, m) => {
            const i = Math.round((m / marks) * (n - 1));
            if (at !== null && Math.abs(x(i) - x(at)) < 62) return null;
            return (
              <text key={m} x={x(i)} y={H - 5} textAnchor={m === 0 ? "start" : m === marks ? "end" : "middle"}>
                {times[i]}
              </text>
            );
          })}
          {at !== null && (
            <text x={Math.min(w - 2, Math.max(left, x(at)))} y={H - 5} textAnchor={x(at) > w - 50 ? "end" : x(at) < left + 50 ? "start" : "middle"} className="strips-when">
              {times[at]}
            </text>
          )}
        </svg>
      )}
      {rows.map((r, k) => {
        const v = r.v[here];
        const hot = r.hot !== undefined && v != null && v >= r.hot;
        return (
          <div key={r.name} className={`strips-name ${wide ? "" : "strips-flat"}`} style={{ top: k * each, height: wide ? row - 5 : head, width: wide ? left - 20 : undefined }}>
            <span className="min-w-0">
              <span className="title line-clamp-2 block text-[15px] leading-tight text-ivory-100">{r.name}</span>
              {r.note && wide && <span className="block truncate text-[12.5px] text-ivory-500">{r.note}</span>}
            </span>
            <span className={`figure shrink-0 text-[1.45rem] ${hot ? "text-crimson-400" : "text-ivory-50"}`}>{v == null ? "–" : r.say(v)}</span>
          </div>
        );
      })}
    </div>
  );
}
