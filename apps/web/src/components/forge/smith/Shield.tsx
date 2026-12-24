import type { CSSProperties } from "react";
import { fmtShortDate } from "../../../lib/date";
import { useT } from "../../../i18n";
import { Logo } from "../../Logo";
import { strokes } from "./blade";

/**
 * A repository as a shield on the wall: its logo is the boss, the rim holds its eight last weeks,
 * a rivet a day, today at the top. Red hot while some work is not committed; a bolt for each commit
 * that waits to be sent.
 */
const C = 100;
const at = (r: number, a: number) => [C + Math.cos(a) * r, C + Math.sin(a) * r] as const;
export function Shield({ name, activity, hot, bolts, busy, logo = 62 }: { name: string; activity?: Record<string, number>; hot: boolean; bolts: number; busy?: "wait" | "done" | "bad"; logo?: number }) {
  const t = useT();
  const days = activity ? strokes(activity) : [];
  return (
    <span className="smith-shield" data-hot={hot || undefined} data-busy={busy}>
      <svg viewBox="0 0 200 200" className="block w-full overflow-visible" aria-hidden="true">
        <circle cx={C} cy={C} r="96" fill="#2c2d34" stroke="#050506" strokeWidth="3" />
        <circle cx={C} cy={C} r="92.500" fill="none" stroke="#d9d2c3" strokeOpacity=".55" strokeWidth="1.200" strokeDasharray="190 600" strokeDashoffset="-300" />
        {days.map((d, i) => {
          const a = -Math.PI / 2 + ((i - 55) / 56) * Math.PI * 2;
          const long = d.n ? Math.min(17, 4 + Math.sqrt(d.n) * 2.6) : 1.4;
          const [x0, y0] = at(91, a);
          const [x1, y1] = at(91 - long, a);
          return (
            <path key={d.key} d={`M${x0} ${y0}L${x1} ${y1}`} stroke={i === 55 && d.n ? "#D7263D" : d.n ? "#f2ede3" : "#8d8b90"} strokeWidth={d.n ? 4.6 : 2.2} strokeOpacity={d.n ? 0.5 + i / 112 : 0.5}>
              <title>{t("forge.strandDay", { date: fmtShortDate(`${d.key}T12:00:00`), n: d.n })}</title>
            </path>
          );
        })}
        {/* The boards, and the light that falls on them. */}
        <circle cx={C} cy={C} r="70" className="smith-face" stroke="#050506" strokeWidth="3" />
        <path d="M53 48V152M76 34V166M100 30V170M124 34V166M147 48V152" stroke="#050506" strokeOpacity=".65" strokeWidth="2" />
        <path d="M100 30A70 70 0 0 1 100 170Z" fill="#050506" fillOpacity=".28" />
        <path d="M37 72A70 70 0 0 1 92 31" fill="none" stroke="#f2ede3" strokeOpacity=".7" strokeWidth="1.600" />
        <g className="smith-cracks" stroke="#ffd08a" strokeWidth="2.400" fill="none" strokeLinejoin="round">
          <path d="M100 100 82 74 87 58 70 40M100 100 134 92 146 74 164 72M100 100 108 136 98 150 106 168" />
        </g>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const [x, y] = at(70, (i / 8) * Math.PI * 2 + 0.39);
          return <circle key={i} cx={x} cy={y} r="4.200" fill="#a58a5c" stroke="#050506" strokeWidth="1.500" />;
        })}
        <circle cx={C} cy={C} r="40" fill="#17171a" stroke="#050506" strokeWidth="3" />
        <circle cx={C} cy={C} r="37" fill="none" stroke="#a58a5c" strokeWidth="3.400" />
        <path d="M66 86A37 37 0 0 1 92 64" fill="none" stroke="#f7e6bd" strokeWidth="1.500" />
        {Array.from({ length: Math.min(6, bolts) }, (_, i) => {
          const a = [-0.5, 0.35, -1.15, 1.05, 2.4, -2.3][i]!;
          const [x, y] = at(55 + (i % 3) * 5, a);
          return (
            <g key={i} className="smith-bolt" style={{ "--i": i } as CSSProperties} transform={`translate(${x} ${y}) rotate(${-38 + (i % 3) * 7})`}>
              <path d="M0 0H62" stroke="#050506" strokeWidth="6" />
              <path d="M0 0H62" stroke="#c9a98a" strokeWidth="3" />
              <path d="M46 0 54 -9H70L62 0 70 9H54Z" fill="#d7263d" stroke="#050506" strokeWidth="1.600" />
            </g>
          );
        })}
      </svg>
      <span className="absolute inset-0 grid place-items-center">
        <Logo kind="project" name={name} size={logo} className="max-w-[31%]" />
      </span>
    </span>
  );
}
