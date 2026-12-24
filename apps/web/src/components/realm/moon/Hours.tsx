import { useMemo, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { useWidth } from "../../charts";
import type { Day } from "./heavens";

/**
 * The twenty-four hours of the day looked at: the night hatched, the path of the moon and of the sun
 * over the ground line, when they rise and set. The hand is pulled along to see her at any hour.
 */
const H = 132;
const LINE = 92;
export function Hours({ sky, from, to, at, now, onAt, hm }: { sky: Day; from: number; to: number; at: number; now: number | null; onAt: (ms: number) => void; hm: (ms: number) => string }) {
  const t = useT();
  const [ref, w] = useWidth<HTMLDivElement>();
  const box = useRef<HTMLDivElement>(null);
  const x = (ms: number) => ((ms - from) / (to - from)) * w;
  const y = (alt: number) => (alt > 0 ? LINE - (alt / 90) * 84 : LINE - (alt / 90) * 36);
  const d = useMemo(() => {
    if (!w) return null;
    const line = (k: "moon" | "sun") => sky.curve.map((c, i) => `${i ? "L" : "M"}${x(c.t).toFixed(1)} ${y(c[k]).toFixed(1)}`).join("");
    // The dark, in strokes: closer as the sun is lower.
    let night = "";
    let dusk = "";
    for (let px = 1; px < w; px += 3) {
      const c = sky.curve[Math.min(sky.curve.length - 1, Math.round((px / w) * (sky.curve.length - 1)))]!;
      if (c.sun < -12) night += `M${px} 4V${LINE}`;
      else if (c.sun < -0.8 && px % 2) dusk += `M${px} ${4 + (LINE - 4) * Math.max(0, (c.sun + 12) / 24)}V${LINE}`;
    }
    // Under her path, her light.
    let light = "";
    for (let px = 2; px < w; px += 4) {
      const c = sky.curve[Math.min(sky.curve.length - 1, Math.round((px / w) * (sky.curve.length - 1)))]!;
      if (c.moon > 0.5) light += `M${px} ${y(c.moon).toFixed(1)}V${LINE}`;
    }
    return { moon: line("moon"), sun: line("sun"), night, dusk, light };
  }, [sky, w]);
  const pull = (e: PointerEvent<HTMLDivElement>) => {
    const b = box.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - b.left) / b.width));
    onAt(from + Math.round((f * (to - from)) / 300_000) * 300_000);
  };
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15, PageUp: -60, PageDown: 60 }[e.key];
    if (!by) return;
    e.preventDefault();
    onAt(Math.max(from, Math.min(to - 60_000, at + by * 60_000)));
  };
  const cx = x(at);
  const here = sky.curve[Math.max(0, Math.min(sky.curve.length - 1, Math.round((at - from) / 600_000)))]!;
  /** Two labels never sit on each other: the second goes up a line. */
  const marks = (
    [
      ["moonrise", sky.moonrise, "is-moon"],
      ["moonset", sky.moonset, "is-moon"],
      ["sunrise", sky.sunrise, "is-sun"],
      ["sunset", sky.sunset, "is-sun"],
    ] as const
  ).flatMap(([k, ms, c]) => (ms === null ? [] : [{ k, ms, c, x: x(ms) }]));
  return (
    <div
      ref={(el) => ((box.current = el), ref(el))}
      className="obs-hours"
      role="slider"
      tabIndex={0}
      aria-label={t("sky.hours")}
      aria-valuemin={0}
      aria-valuemax={24}
      aria-valuenow={Math.round((at - from) / 3_600_000)}
      aria-valuetext={t("sky.hourSay", { h: hm(at), alt: Math.round(here.moon) })}
      onKeyDown={keys}
      onPointerDown={(e) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pull(e);
      }}
      onPointerMove={(e) => e.buttons && e.currentTarget.hasPointerCapture(e.pointerId) && pull(e)}
    >
      {d && (
        <svg width={w} height={H} aria-hidden="true">
          <path d={d.dusk} className="dusk" />
          <path d={d.night} className="night" />
          <path d={d.light} className="light" />
          <path d={d.sun} className="sun" />
          <path d={d.moon} className="moon" />
          <path d={`M0 ${LINE + 0.5}H${w}`} className="ground" />
          {marks.map((m) => (
            <g key={m.k} className={m.c}>
              <path d={`M${m.x.toFixed(1)} ${LINE - 6}V${LINE + 6}`} />
              <text x={Math.max(20, Math.min(w - 20, m.x))} y={m.c === "is-moon" ? LINE + 21 : LINE + 35} textAnchor="middle">
                {hm(m.ms)}
              </text>
            </g>
          ))}
          {now !== null && <path d={`M${x(now).toFixed(1)} 2V${LINE}`} className="now" />}
          <g className="hand" transform={`translate(${cx.toFixed(1)} 0)`}>
            <path d={`M0 0V${LINE + 4}`} />
            <circle cy={y(here.moon)} r="6.5" />
          </g>
        </svg>
      )}
    </div>
  );
}
