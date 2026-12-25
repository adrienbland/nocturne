import { useMemo } from "react";
import { dtf } from "../../../lib/intl";
import { useT } from "../../../i18n";
import { getPrefs } from "../../../lib/prefs";
import { Icon } from "../../Icon";
import { Line } from "./kit";
import type { Model } from "./model";

const day = (s: number) => dtf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(s * 1000));

/** The life of the vault on a graduated rule: each mark is as long as the notes born then. */
export function Ruler({ model, rank, playing, marks: N, onRank, onPlay }: { model: Model; marks: number; rank: number | null; playing: boolean; onRank: (r: number | null) => void; onPlay: (on: boolean) => void }) {
  const t = useT();
  const { from, to, bars, top } = useMemo(() => {
    const born = model.births.map((i) => model.stars[i]!.born);
    const from = born[0] ?? 0;
    const to = Math.max(Math.floor(Date.now() / 1000), from + 86_400);
    const bars = new Array<number>(N).fill(0);
    for (const b of born) bars[Math.min(N - 1, Math.floor(((b - from) / (to - from)) * N))]!++;
    return { from, to, bars, top: Math.max(...bars) };
  }, [model, N]);
  const n = rank === null ? model.n : Math.floor(rank);
  const at = rank === null ? to : model.stars[model.births[Math.max(0, Math.min(model.n - 1, n - 1))]!]!.born;
  const f = (at - from) / (to - from);
  // The value of the rule is a date; the sky wants how many notes were born by then.
  const until = (s: number) => {
    let a = 0;
    let b = model.n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (model.stars[model.births[m]!]!.born <= s) a = m + 1;
      else b = m;
    }
    return a;
  };
  return (
    <div data-over className="absolute inset-x-0 bottom-0 z-[2] flex items-end gap-3 px-4 pb-3 md:px-6 md:pb-4">
      <button className="pill-line size-10 shrink-0 bg-ink-950 px-0" onClick={() => onPlay(!playing)} aria-label={playing ? t("sky.time.pause") : t("sky.time.play")} title={playing ? t("sky.time.pause") : t("sky.time.play")}>
        {playing ? <Line name="pause" className="size-4" /> : <Icon name="play" className="size-4" />}
      </button>
      <div className="relative h-11 min-w-0 flex-1">
        <svg viewBox={`0 0 ${N} 44`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
          {bars.map((b, i) => {
            const past = (i + 0.5) / N <= f;
            return (
              <line key={i} x1={i + 0.5} x2={i + 0.5} y1={40} y2={40 - (b ? 6 + 28 * Math.sqrt(b / top) : 3)} stroke={past ? "#F2EDE3" : "#54545C"} strokeOpacity={b ? 0.95 : 0.45} strokeWidth={past && b ? 1.6 : 1} vectorEffect="non-scaling-stroke" />
            );
          })}
          <line x1="0" x2={N} y1="42" y2="42" stroke="#F2EDE3" strokeOpacity=".5" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="pointer-events-none absolute -bottom-0.5 top-0 w-0" style={{ left: `${f * 100}%` }} aria-hidden="true">
          <span className="absolute inset-y-0 -left-px w-0.5 bg-crimson-500" />
          <span className="absolute -left-[5px] -top-1 size-[11px] rotate-45 bg-crimson-500" />
        </span>
        <input
          type="range"
          className="absolute inset-0 size-full cursor-ew-resize opacity-0"
          aria-label={t("sky.time")}
          aria-valuetext={t("sky.time.value", { date: day(at), n })}
          min={from}
          max={to}
          step={86_400}
          value={at}
          onChange={(e) => {
            const v = Number(e.target.value);
            onRank(v >= to - 86_400 ? null : until(v));
          }}
        />
      </div>
      <div className="num w-[6.4rem] shrink-0 pb-0.5 text-right text-[13px] leading-tight md:w-[7.5rem]">
        {rank === null ? (
          <span className="text-ivory-400">{t("sky.time.now")}</span>
        ) : (
          <button className="link tap" onClick={() => onRank(null)}>
            {t("sky.time.now")}
          </button>
        )}
        <span className="block whitespace-nowrap text-ivory-100">{day(at)}</span>
        <span className="block text-ivory-400">{t("sky.count", { n })}</span>
      </div>
    </div>
  );
}
