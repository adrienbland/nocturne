import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { BRASS, IRON } from "./pieces";

const JAR = "M16 38C16 32 20 30 26 30H64C70 30 74 32 74 38V140C74 146 70 150 64 150H26C20 150 16 146 16 140Z";
/** One jar of the battery. A worn one no longer fills to the top: what it lost stays marked on the glass. */
function Jar({ i, fill, health, shut, low }: { i: number; fill: number; health: number; shut: boolean; low: boolean }) {
  const room = 108 * health;
  return (
    <svg viewBox="0 0 90 156" className="e-jar night" aria-hidden="true">
      <clipPath id={`e-jar-${i}`}>
        <path d={JAR} />
      </clipPath>
      <g clipPath={`url(#e-jar-${i})`}>
        <path d={JAR} fill="#15161b" />
        <rect x="14" y="30" width="62" height={148 - room - 30} fill="#8a5a2c" opacity={health < 0.98 ? 0.22 : 0} />
        <path d="M33 34V142M57 34V142" stroke={IRON.mid} strokeWidth="7" />
        <g className="e-jar-water" opacity={fill > 0 ? 1 : 0} style={{ transform: `translateY(${(148 - room * fill).toFixed(1)}px)`, transitionDelay: `${i * 50}ms` }}>
          <rect x="14" width="62" height="130" fill={low ? "url(#e-red)" : "url(#e-ink)"} opacity=".94" />
          <ellipse cx="45" cy="0" rx="31" ry="3.500" fill={low ? "#f59aa7" : "#fffaf0"} />
        </g>
        {health < 0.98 && <path d={`M14 ${148 - room}H76`} stroke="#d99a4e" strokeWidth="2" strokeDasharray="4 3" />}
        <rect x="14" y="30" width="62" height="122" fill="url(#e-round)" />
        <path d="M25 40V136" stroke="#fff" strokeOpacity=".42" strokeWidth="4" strokeLinecap="round" />
        {shut && <rect x="14" y="30" width="62" height="122" fill="url(#e-empty)" />}
      </g>
      <path d={JAR} fill="none" stroke="#0c0b0d" strokeWidth="3" />
      <path d="M12 22H78V34H12Z" fill={shut ? "url(#e-iron)" : "url(#e-brass)"} stroke="#0c0b0d" strokeWidth="2.600" />
      <path d="M26 22V10H64V22" fill="none" stroke="#0c0b0d" strokeWidth="8" />
      <path d="M26 22V10H64V22" fill="none" stroke={shut ? IRON.mid : BRASS.lit} strokeWidth="4" />
    </svg>
  );
}

/** Ten jars, ten per cent each. Those above the limit are lidded with iron: the charge stops before them. */
export function Cells({ level, limit, health }: { level: number; limit: number; health: number | null }) {
  const t = useT();
  return (
    <div className="e-cells" role="meter" aria-label={t("server.w.battery")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} data-limit={(limit < 100 && limit === (i + 1) * 10) || undefined}>
          <Jar i={i} fill={Math.max(0, Math.min(1, level / 10 - i))} health={health ?? 1} shut={(i + 1) * 10 > limit} low={level < 20} />
          {limit < 100 && limit === (i + 1) * 10 && <b className="num">{limit} %</b>}
        </span>
      ))}
    </div>
  );
}

const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const text = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** From noon to noon: the night stands in the middle, whole. */
const at = (m: number) => ((((m - 720) % 1440) + 1440) % 1440) / 14.4;

/** The hours of rest, taken by their two ends. A step is a quarter of an hour. */
export function NightBand({ from, to, on, disabled, onChange }: { from: string; to: string; on: boolean; disabled: boolean; onChange: (from: string, to: string) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ end: "from" | "to"; m: number } | null>(null);
  const a = drag?.end === "from" ? drag.m : mins(from);
  const b = drag?.end === "to" ? drag.m : mins(to);
  const [pa, pb] = [at(a), at(b)];
  const parts = pb >= pa ? [[pa, pb]] : [[pa, 100], [0, pb]];
  const now = new Date();
  const read = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const x = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width));
    return (Math.round((x * 1440 + 720) / 15) * 15) % 1440;
  };
  const done = (end: "from" | "to", m: number) => onChange(end === "from" ? text(m) : from, end === "to" ? text(m) : to);
  const handle = (end: "from" | "to", m: number) => ({
    role: "slider",
    tabIndex: disabled ? -1 : 0,
    "aria-label": t(end === "from" ? "server.q.from" : "server.q.until"),
    "aria-valuemin": 0,
    "aria-valuemax": 1439,
    "aria-valuenow": m,
    "aria-valuetext": text(m),
    "aria-disabled": disabled || undefined,
    onPointerDown: (e: PointerEvent<HTMLSpanElement>) => {
      if (disabled || e.button) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ end, m });
    },
    onPointerMove: (e: PointerEvent) => drag?.end === end && setDrag({ end, m: read(e) }),
    onPointerUp: () => drag?.end === end && (drag.m !== mins(end === "from" ? from : to) && done(end, drag.m), setDrag(null)),
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: KeyboardEvent) => {
      const d = { ArrowLeft: -15, ArrowDown: -15, ArrowRight: 15, ArrowUp: 15, PageUp: 60, PageDown: -60 }[e.key];
      if (!d || disabled) return;
      e.preventDefault();
      done(end, (m + d + 1440) % 1440);
    },
  });
  return (
    <div className="e-night night" data-off={!on || undefined}>
      <div ref={box} className="e-night-sky">
        <svg viewBox="0 0 1000 110" preserveAspectRatio="none" aria-hidden="true">
          <path d="M250 22h.1M312 60h.1M360 30h.1M410 74h.1M455 24h.1M540 52h.1M590 20h.1M640 70h.1M690 34h.1M735 58h.1M480 88h.1M330 92h.1" stroke="#fff" strokeOpacity=".7" strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <i className="e-moon" aria-hidden="true" />
        {parts.map(([x, y], i) => (
          <span key={i} className="e-night-rest" style={{ left: `${x}%`, width: `${y! - x!}%` }} />
        ))}
        <span className="e-night-now" style={{ left: `${at(now.getHours() * 60 + now.getMinutes())}%` }} title={t("eng.night.now")} />
        {on && (
          <>
            <span className="e-night-end" style={{ left: `${pa}%` }} data-held={drag?.end === "from" || undefined} {...handle("from", a)}>
              <b className="num">{text(a)}</b>
            </span>
            <span className="e-night-end" style={{ left: `${pb}%` }} data-held={drag?.end === "to" || undefined} {...handle("to", b)}>
              <b className="num">{text(b)}</b>
            </span>
          </>
        )}
      </div>
      <div className="e-night-hours num" aria-hidden="true">
        {[12, 15, 18, 21, 0, 3, 6, 9, 12].map((h, i) => (
          <span key={i} style={{ left: `${i * 12.5}%` }} className={i % 2 ? "max-sm:hidden" : ""}>
            {h} h
          </span>
        ))}
      </div>
    </div>
  );
}
