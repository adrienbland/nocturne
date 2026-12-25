import { useId, useMemo, type ReactNode } from "react";
import { dtf } from "../../../lib/intl";
import { useT } from "../../../i18n";
import { getPrefs } from "../../../lib/prefs";
import { useWidth } from "../../charts";
import { Logo } from "../../Logo";

/**
 * A project as a blade. Its eight last weeks are hammered along it, a stroke a day, today at the
 * point: the point is white hot the day of a commit, cools in a week, rusts after two months.
 */
const DAYS = 56;
export interface Stroke {
  key: string;
  /** The day in words. */
  day: string;
  n: number;
}
/** YYYY-MM-DD here: no formatter, there are hundreds of days on a page. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function strokes(activity: Record<string, number>, days = DAYS): Stroke[] {
  const now = new Date();
  const words = dtf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" });
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - i), 12);
    const key = dayKey(d);
    return { key, day: words.format(d), n: activity[key] ?? 0 };
  });
}
/** 1 the day of the last commit, 0 a week later. */
export const heatSince = (iso: string | null | undefined) => (iso ? Math.max(0, 1 - Math.max(0, (Date.now() - Date.parse(iso)) / 86_400_000 - 0.4) / 6.6) : 0);
const rustSince = (iso: string | null | undefined) => (iso ? Math.min(1, Math.max(0, (Date.now() - Date.parse(iso)) / 86_400_000 - 30) / 60) : 1);
const seedOf = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

export function Blade({ name, activity, last, height = 62, logo, className = "" }: { name: string; activity: Record<string, number>; last?: string | null; height?: number; logo?: ReactNode; className?: string }) {
  const t = useT();
  const id = useId().replace(/:/g, "");
  const [box, W] = useWidth<HTMLDivElement>();
  const days = useMemo(() => strokes(activity), [activity]);
  const total = days.reduce((a, d) => a + d.n, 0);
  const H = height;
  const seed = seedOf(name);
  const kind = seed % 3;
  const hilt = (seed >> 3) % 3;
  const [heat, rust] = [heatSince(last), rustSince(last)];
  const c = H / 2;
  const r = H * 0.36;
  const guard = r * 2 + H * 0.62;
  const B = guard + H * 0.12;
  const th = H * 0.3;
  const E = Math.max(B + 60, W - 5);
  const tip = H * (kind === 1 ? 1.5 : 1.15);
  const shape =
    kind === 0
      ? `M${B} ${c - th}L${E - tip} ${c - th * 0.84}L${E} ${c}L${E - tip} ${c + th * 0.84}L${B} ${c + th}Z`
      : kind === 1
        ? `M${B} ${c - th * 0.86}C${B + (E - B) * 0.3} ${c - th * 0.72} ${B + (E - B) * 0.6} ${c - th * 1.08} ${E - tip} ${c - th * 0.98}Q${E - tip * 0.4} ${c - th * 0.8} ${E} ${c}Q${E - tip * 0.4} ${c + th * 0.8} ${E - tip} ${c + th * 0.98}C${B + (E - B) * 0.6} ${c + th * 1.08} ${B + (E - B) * 0.3} ${c + th * 0.72} ${B} ${c + th * 0.86}Z`
        : `M${B} ${c - th}L${E - tip * 1.1} ${c - th * 0.9}Q${E - tip * 0.6} ${c - th * 0.5} ${E} ${c - th * 0.55}Q${E - tip * 0.35} ${c + th * 1.05} ${E - tip * 1.3} ${c + th * 1.08}L${B} ${c + th * 0.92}Z`;
  const x0 = B + H * 0.22;
  const x1 = E - tip * 0.86;
  const step = (x1 - x0) / DAYS;
  const most = th * 0.82;
  const long = (n: number) => (n ? Math.min(most, most * 0.2 + Math.sqrt(n) * most * 0.13) : 0);
  return (
    <div ref={box} className={`relative ${className}`} style={{ height: H }}>
      {W > 0 && (
        <svg width={W} height={H} className="smith-blade block overflow-visible" role="img" aria-label={t("forge.strand", { n: total })}>
          <defs>
            <linearGradient id={`${id}h`} x1={B} x2={E} y1="0" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset={1 - 0.9 * heat} stopColor="#8a2a20" stopOpacity="0" />
              <stop offset={1 - 0.55 * heat} stopColor="#c43a22" stopOpacity=".85" />
              <stop offset={1 - 0.26 * heat} stopColor="#f0853a" />
              <stop offset={1 - 0.09 * heat} stopColor="#ffd08a" />
              <stop offset="1" stopColor="#fffaf0" />
            </linearGradient>
            <pattern id={`${id}k`} width="3.200" height="3.200" patternUnits="userSpaceOnUse" patternTransform="rotate(-58)">
              <path d="M0 0V3.200" stroke="#0b0b0d" strokeWidth="1.300" strokeOpacity=".55" />
            </pattern>
            <clipPath id={`${id}c`}>
              <path d={shape} />
            </clipPath>
          </defs>
          <path d={shape} fill="#a9a6a2" stroke="#050506" strokeWidth="2.400" strokeLinejoin="round" />
          <g clipPath={`url(#${id}c)`}>
            {/* The side away from the light. */}
            <rect x={B} y={c} width={E - B} height={th * 1.3} fill="#55545c" />
            <rect x={B} y={c + th * 0.42} width={E - B} height={th} fill={`url(#${id}k)`} />
            {rust > 0 && <rect x={B} y={c - th * 1.2} width={E - B} height={th * 2.4} fill="#7a4526" fillOpacity={0.22 + rust * 0.4} />}
            {heat > 0 && <rect x={B} y={c - th * 1.2} width={E - B} height={th * 2.4} fill={`url(#${id}h)`} />}
            {/* The fuller, where the days are struck. */}
            <rect x={B} y={c - most / 2 - 3} width={Math.max(0, x1 - B + 2)} height={most + 6} rx={3} fill="#0b0b0d" fillOpacity=".5" />
            {days.map((d, i) => {
              const h = long(d.n);
              const warm = heat * Math.max(0, (i - 20) / (DAYS - 20));
              return h ? <rect key={d.key} x={x0 + i * step + step * 0.14} y={c - h / 2} width={Math.max(1.6, step * 0.72)} height={h} rx={0.8} fill={i === DAYS - 1 ? "#fff" : warm > 0.45 ? "#ffd9a0" : "#f2ede3"} fillOpacity={0.55 + (0.45 * i) / DAYS} /> : <rect key={d.key} x={x0 + i * step + step * 0.3} y={c - 0.5} width={Math.max(1, step * 0.4)} height={1} fill="#f2ede3" fillOpacity=".32" />;
            })}
            <path className="smith-shine" d={`M${B - 90} ${c - th * 2}h46l-26 ${th * 4}h-46z`} fill="#fff" fillOpacity=".5" style={{ "--run": `${E - B + 180}px` } as React.CSSProperties} />
          </g>
          <path d={shape} fill="none" stroke="#f2ede3" strokeWidth=".9" strokeOpacity=".75" strokeLinejoin="round" transform={`translate(0 -.6)`} />
          {/* The hilt. */}
          <path d={`M${r * 2 - 3} ${c - H * 0.085}H${guard}V${c + H * 0.085}H${r * 2 - 3}Z`} fill="#6a1424" stroke="#050506" strokeWidth="1.600" />
          {Array.from({ length: 6 }, (_, i) => (
            <path key={i} d={`M${r * 2 + 1 + (i * (guard - r * 2)) / 6} ${c + H * 0.085}l${H * 0.07} ${-H * 0.17}`} stroke="#e2cd9f" strokeWidth="1.200" />
          ))}
          <path
            d={
              hilt === 0
                ? `M${guard} ${c - H * 0.46}h${H * 0.12}v${H * 0.92}h${-H * 0.12}z`
                : hilt === 1
                  ? `M${guard} ${c - H * 0.3}Q${guard - 1} ${c - H * 0.46} ${guard + H * 0.24} ${c - H * 0.47}Q${guard + H * 0.1} ${c - H * 0.38} ${guard + H * 0.13} ${c}Q${guard + H * 0.1} ${c + H * 0.38} ${guard + H * 0.24} ${c + H * 0.47}Q${guard - 1} ${c + H * 0.46} ${guard} ${c + H * 0.3}z`
                  : `M${guard + H * 0.06} ${c - H * 0.47}l${H * 0.09} ${H * 0.09}v${H * 0.76}l${-H * 0.09} ${H * 0.09}l${-H * 0.09} ${-H * 0.09}v${-H * 0.76}z`
            }
            fill="#a58a5c"
            stroke="#050506"
            strokeWidth="1.600"
          />
          <path d={`M${guard + 1.500} ${c - H * 0.36}V${c + H * 0.36}`} stroke="#f7e6bd" strokeWidth="1.200" />
          {last && new Date(last).getHours() < 5 && <path d={`M${B + H * 0.13} ${c - th * 0.62}a${H * 0.075} ${H * 0.075} 0 1 0 ${H * 0.07} ${H * 0.1}a${H * 0.06} ${H * 0.06} 0 0 1 ${-H * 0.07} ${-H * 0.1}z`} fill="#fff" fillOpacity=".9" stroke="#050506" strokeWidth=".8" />}
          <circle cx={r} cy={c} r={r - 1} fill="#17171a" stroke="#050506" strokeWidth="2" />
          <circle cx={r} cy={c} r={r - 2.500} fill="none" stroke="#a58a5c" strokeWidth="2.600" />
          <circle cx={r} cy={c} r={r - 2.500} fill="none" stroke="#f7e6bd" strokeWidth=".8" strokeDasharray={`${r * 1.6} ${r * 9}`} strokeDashoffset={r * -3.2} />
          {days.map((d, i) => (
            <rect key={d.key} x={x0 + i * step} y={c - th} width={step} height={th * 2} fill="transparent">
              <title>{t("forge.strandDay", { date: d.day, n: d.n })}</title>
            </rect>
          ))}
        </svg>
      )}
      <span className="absolute grid place-items-center" style={{ left: 0, top: c - r, width: r * 2, height: r * 2 }}>
        {logo ?? <Logo kind="project" name={name} size={Math.round(r * 1.24)} />}
      </span>
    </div>
  );
}
