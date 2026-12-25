import { memo, type CSSProperties, type ReactNode } from "react";
import "./engine.css";

/*
 * What the engine tower is furnished with, under its room: lanterns, tanks, pistons, plates. One hand
 * with the wheels of the room (rooms/wheels.tsx): iron for what works, brass for what measures, glass
 * for what is held. A level is always an amount, a flame a load, hatching what is empty or still.
 *
 * <EngineInk /> (once a page: pages/Server.tsx, pages/Lights.tsx) holds the patterns the others use.
 * The colours are of matter, not of the theme: a lantern stays iron on paper.
 */
export const IRON = { lit: "#a9a6ab", mid: "#4a4950", deep: "#28272c", line: "#0c0b0d" };
export const BRASS = { lit: "#e4cf9f", mid: "#a98d5d", deep: "#6c5735", line: "#1f1709" };
export const FIRE = { lit: "#ffe9b4", mid: "#f6b75c", deep: "#d8682a" };
export const RED = { lit: "#f59aa7", mid: "#d8273f", deep: "#8a1729", line: "#2a0710" };

export function EngineInk() {
  return (
    <svg className="pointer-events-none absolute size-0" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="e-iron" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <rect width="4" height="4" fill={IRON.mid} />
          <line x1="0" x2="0" y1="0" y2="4" stroke={IRON.deep} strokeWidth="1.500" />
        </pattern>
        <pattern id="e-brass" width="3.400" height="3.400" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <rect width="3.400" height="3.400" fill={BRASS.mid} />
          <line x1="0" x2="0" y1="0" y2="3.400" stroke={BRASS.deep} strokeWidth="1.100" />
        </pattern>
        <pattern id="e-empty" width="4.600" height="4.600" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <line x1="0" x2="0" y1="0" y2="4.600" stroke="#8f8a84" strokeOpacity=".36" strokeWidth="1" />
        </pattern>
        <pattern id="e-red" width="3.600" height="3.600" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <rect width="3.600" height="3.600" fill={RED.mid} />
          <line x1="0" x2="0" y1="0" y2="3.600" stroke={RED.deep} strokeWidth="1.300" />
        </pattern>
        <pattern id="e-oil" width="60" height="5" patternUnits="userSpaceOnUse">
          <rect width="60" height="5" fill="#c98f3f" />
          <path d="M0 1.200c10 1.400 20-1.200 30 0s20 1.200 30 0" stroke="#f0c883" strokeWidth=".8" fill="none" />
          <path d="M0 3.800H60" stroke="#8a5a22" strokeWidth="1" />
        </pattern>
        <pattern id="e-ink" width="60" height="6" patternUnits="userSpaceOnUse">
          <rect width="60" height="6" fill="#d8d0c0" />
          <path d="M0 1.500c10 1.500 20-1.300 30 0s20 1.300 30 0" stroke="#fffaf0" strokeWidth=".9" fill="none" />
          <path d="M0 4.600H60" stroke="#8e867a" strokeWidth="1.100" />
        </pattern>
        <linearGradient id="e-round" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity=".5" />
          <stop offset=".2" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".34" stopColor="#fff" stopOpacity=".02" />
          <stop offset="1" stopColor="#000" stopOpacity=".56" />
        </linearGradient>
        <radialGradient id="e-window" cx=".5" cy=".62" r=".7">
          <stop offset="0" stopColor="#ffe0a0" />
          <stop offset=".5" stopColor="#e9a552" />
          <stop offset="1" stopColor="#9b5a26" />
        </radialGradient>
        <linearGradient id="e-water" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#6fb3c2" />
          <stop offset="1" stopColor="#24505f" />
        </linearGradient>
        <radialGradient id="e-warm">
          <stop offset="0" stopColor="#ffd58a" stopOpacity=".9" />
          <stop offset=".45" stopColor="#f0a24c" stopOpacity=".34" />
          <stop offset="1" stopColor="#ee8a3b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="e-alarm">
          <stop offset="0" stopColor="#ff6d6d" stopOpacity=".95" />
          <stop offset=".5" stopColor="#d8273f" stopOpacity=".5" />
          <stop offset="1" stopColor="#d8273f" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

export const Rivet = ({ x, y, r = 1.8, brass }: { x: number; y: number; r?: number; brass?: boolean }) => <circle cx={x} cy={y} r={r} fill={brass ? BRASS.lit : IRON.lit} stroke="#0c0b0d" strokeWidth=".7" />;

/** A flame on its wick; `size` 0 to 1. It flickers only while somebody is there. */
export function Flame({ x, y, size, cold, seed = 0 }: { x: number; y: number; size: number; cold?: boolean; seed?: number }) {
  const k = 0.42 + size * 0.95;
  const [a, b, c] = cold ? ["#7f95a8", "#b9cad8", "#eef6fb"] : [FIRE.deep, FIRE.mid, FIRE.lit];
  return (
    <g transform={`translate(${x} ${y}) scale(${k.toFixed(2)})`}>
      <g className="e-flame" style={{ "--late": `${-((seed * 0.37) % 1.1).toFixed(2)}s` } as CSSProperties}>
        <path d="M0-34C5-25 13-19 13-9 13-2 7 2 0 2S-13-2-13-9C-13-17-6-21-5-27-3-24-2-22-1-19 1-24 1-29 0-34Z" fill={a} />
        <path d="M0-24C3-18 8-14 8-7 8-2 4 1 0 1S-8-2-8-7C-8-12-4-15-3-19-2-17-1-15-1-13 0-16 1-20 0-24Z" fill={b} />
        <path d="M0-13C2-10 4-8 4-4S2 1 0 1-4-1-4-4-1-9 0-13Z" fill={c} />
      </g>
    </g>
  );
}

export type Glow = "on" | "off" | "bad" | "wait" | "paused";
/**
 * A ship's lantern, one for each container. The oil is the memory it holds, the flame the processor
 * it burns. Out: nothing but glass and hatching. Red and smoking: something is wrong. A shutter half
 * down: asleep. `fill` and `heat` go from 0 to 1.
 */
/** A processor never stands still: under a few hundredths the drawing stays as it is. */
const alike = (a: { fill: number; heat: number }, b: { fill: number; heat: number }) => Math.abs(a.fill - b.fill) < 0.03 && Math.abs(a.heat - b.heat) < 0.07;
export const Lantern = memo(function Lantern({ glow, fill, heat, seed = 0, className = "" }: { glow: Glow; fill: number; heat: number; seed?: number; className?: string }) {
  const lit = glow === "on" || glow === "wait";
  // The bottom of the glass is at 96, its shoulders at 33.
  const level = 94 - Math.max(0, Math.min(1, fill)) * 34;
  return (
    <svg viewBox="0 0 100 122" className={`e-lantern ${className}`} data-glow={glow} aria-hidden="true" focusable="false">
      {(lit || glow === "bad") && <circle className="e-halo" cx="50" cy="64" r={glow === "bad" ? 50 : 34 + heat * 16} fill={glow === "bad" ? "url(#e-alarm)" : "url(#e-warm)"} opacity={glow === "bad" ? 0.75 : 0.34 + heat * 0.6} />}
      {/* ring and hood */}
      <circle cx="50" cy="8" r="6" fill="none" stroke={IRON.line} strokeWidth="5" />
      <circle cx="50" cy="8" r="6" fill="none" stroke={IRON.lit} strokeWidth="2.200" />
      <path d="M43 14H57L60 20H40Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1.400" />
      <path d="M40 20H60C70 21 77 26 80 33H20C23 26 30 21 40 20Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1.600" />
      <path d="M22.500 32C26 26 32 22.500 41 21.600" fill="none" stroke="#d6d2ca" strokeWidth="1.300" />
      {/* the glass and what it holds */}
      <path d="M26 34H74C81 48 81 80 74 96H26C19 80 19 48 26 34Z" fill={glow === "bad" ? "#3c0a14" : lit ? "#241910" : "#111013"} stroke={IRON.line} strokeWidth="2" />
      <svg x="20" y="34" width="60" height="62" viewBox="20 34 60 62" overflow="hidden">
        {!lit && glow !== "bad" && <rect x="20" y="34" width="60" height="62" fill="url(#e-empty)" />}
        {fill > 0 && glow !== "off" && (
          <g className="e-oil" style={{ transform: `translateY(${level.toFixed(1)}px)` }}>
            <rect x="20" width="60" height="70" fill={glow === "bad" ? "url(#e-red)" : "url(#e-oil)"} opacity={glow === "paused" ? 0.45 : 1} />
            <path d="M20 0H80" stroke={glow === "bad" ? RED.lit : "#ffe2a6"} strokeWidth="1.600" />
          </g>
        )}
        {lit && <Flame x={50} y={level + 1} size={heat} seed={seed} />}
        {glow === "bad" && <path d="M50 46v22M50 76v5" stroke="#ffd9dd" strokeWidth="7" strokeLinecap="round" />}
      </svg>
      <path d="M26 34H74C81 48 81 80 74 96H26C19 80 19 48 26 34Z" fill="url(#e-round)" />
      {glow === "paused" && (
        <g>
          {[36, 44, 52, 60, 68].map((y) => (
            <path key={y} d={`M22 ${y}H78V${y + 6.600}H22Z`} fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1" />
          ))}
        </g>
      )}
      {glow === "bad" && <path className="e-crack" d="M33 38 40 50 35 58 44 66M66 92 61 82 68 76" fill="none" stroke="#ffc4cb" strokeWidth="1.200" />}
      <path d="M30 40C26 52 26 70 29 84" fill="none" stroke="#fff" strokeOpacity={lit ? 0.5 : 0.22} strokeWidth="2.400" strokeLinecap="round" />
      {/* the cage */}
      {[37, 63].map((x) => (
        <g key={x}>
          <path d={`M${x} 33C${x + (x < 50 ? -5 : 5)} 52 ${x + (x < 50 ? -5 : 5)} 78 ${x} 97`} fill="none" stroke={IRON.line} strokeWidth="3.600" />
          <path d={`M${x} 33C${x + (x < 50 ? -5 : 5)} 52 ${x + (x < 50 ? -5 : 5)} 78 ${x} 97`} fill="none" stroke="#6b6970" strokeWidth="1.600" />
        </g>
      ))}
      <path d="M21 95H79L84 104H16Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1.600" />
      <path d="M22 96H78" stroke="#d6d2ca" strokeWidth="1.200" />
      <path d="M14 104H86V112C86 115 84 117 81 117H19C16 117 14 115 14 112Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1.600" />
      <path d="M15 105H85" stroke={IRON.lit} strokeWidth="1" />
      <Rivet x={20} y={110.500} />
      <Rivet x={80} y={110.500} />
      {glow === "bad" && (
        <g className="e-smoke" fill="none" stroke="#cfc8bd" strokeWidth="2" strokeLinecap="round">
          <path d="M44 14C38 6 46 2 41-8" opacity=".6" />
          <path d="M56 13C62 5 54-1 60-12" opacity=".4" />
        </g>
      )}
    </svg>
  );
}, (a, b) => a.glow === b.glow && a.seed === b.seed && a.className === b.className && alike(a, b));

/**
 * A glass tank between two brass caps, for what fills slowly: a disk, a bucket. `value` is solid, the
 * rest hatched; `soon` draws where it will be in a month at this pace; `mark` a line not to cross.
 */
export function Tank({ value, soon, hot, className = "", children }: { value: number; soon?: number | null; hot?: boolean; className?: string; children?: ReactNode }) {
  const y = (v: number) => 24 + (1 - Math.min(1, Math.max(0, v))) * 176;
  return (
    <svg viewBox="0 0 200 224" className={`e-tank ${className}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <rect x="20" y="20" width="160" height="184" fill="#121114" stroke="#0c0b0d" strokeWidth="2" />
      <rect x="21" y="21" width="158" height="182" fill="url(#e-empty)" />
      {soon != null && soon > value + 0.004 && (
        <g>
          <rect x="21" y={y(soon)} width="158" height={y(value) - y(soon)} fill={soon >= 0.98 ? "#c4581f" : "#cfc8bc"} opacity=".28" />
          <path d={`M21 ${y(soon)}H179`} stroke={soon >= 0.98 ? "#ef8b3c" : "#cfc8bc"} strokeWidth="1.500" strokeDasharray="5 4" />
        </g>
      )}
      <svg x="21" y="21" width="158" height="182" viewBox="0 0 158 182" overflow="hidden" preserveAspectRatio="none">
        <g className="e-oil" style={{ transform: `translateY(${(y(value) - 21).toFixed(1)}px)` }}>
          <rect width="158" height="200" fill={hot ? "url(#e-red)" : "url(#e-ink)"} />
          <ellipse cx="79" cy="0" rx="79" ry="4.500" fill={hot ? RED.lit : "#fffaf0"} />
        </g>
      </svg>
      {[0.25, 0.5, 0.75].map((v) => (
        <path key={v} d={`M21 ${y(v)}H${v === 0.5 ? 45 : 36}M179 ${y(v)}H${v === 0.5 ? 155 : 164}`} stroke="#0c0b0d" strokeOpacity=".75" strokeWidth="1.600" />
      ))}
      <rect x="20" y="20" width="160" height="184" fill="url(#e-round)" />
      <path d="M36 30V194" stroke="#fff" strokeOpacity=".4" strokeWidth="4" strokeLinecap="round" />
      {[4, 200].map((t) => (
        <g key={t}>
          <rect x="8" y={t} width="184" height="20" rx="3" fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="1.800" />
          <path d={`M10 ${t + 2}H190`} stroke={BRASS.lit} strokeWidth="1.500" />
          <Rivet x={18} y={t + 11} r={2.600} brass />
          <Rivet x={182} y={t + 11} r={2.600} brass />
        </g>
      ))}
      {children}
    </svg>
  );
}

/** A name on a brass plate, screwed to what it names. */
export function Plaque({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`e-plaque ${className}`}>{children}</span>;
}

/** A piston in its glass: `v` (0 to 1) lifts the rod, and the head at its top carries `children`. */
export function Piston({ v, seed = 0, children }: { v: number; seed?: number; children: ReactNode }) {
  const x = Math.min(1, Math.max(0, v));
  return (
    <span className="e-piston-well night" aria-hidden="true" style={{ "--beat": `${(2.4 - x * 1.5 + (seed % 3) * 0.1).toFixed(2)}s`, "--deep": `${(1 + x * 5).toFixed(1)}px` } as CSSProperties}>
      <svg viewBox="0 0 84 214" width="84" height="214">
        <rect x="12" y="104" width="60" height="98" fill="#121114" stroke="#0c0b0d" strokeWidth="2" />
        <rect x="13" y="105" width="58" height="96" fill="url(#e-empty)" />
      </svg>
      <span className="e-piston-rod" style={{ transform: `translateY(${((1 - x) * 50).toFixed(1)}px)` }}>
        <span className="e-piston-beat">
          <svg viewBox="0 0 84 214" width="84" height="214">
            <clipPath id={`e-pist-${seed}`}>
              <path d={`M0 0H84V${(200 - (1 - x) * 50).toFixed(1)}H0Z`} />
            </clipPath>
            <g clipPath={`url(#e-pist-${seed})`}>
              <rect x="13" y="152" width="58" height="60" fill="url(#e-oil)" />
            </g>
            <path d="M38 40H46V142H38Z" fill="#c9c5c8" stroke="#0c0b0d" strokeWidth="1.400" />
            <path d="M40.500 42V140" stroke="#fff" strokeWidth="1.400" />
            <rect x="13" y="138" width="58" height="15" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="1.400" />
            <path d="M14 139.500H70M14 145H70M14 149H70" stroke={IRON.lit} strokeWidth=".9" />
          </svg>
        </span>
        <span className="e-piston-head">{children}</span>
      </span>
      <svg viewBox="0 0 84 214" width="84" height="214">
        <rect x="12" y="104" width="60" height="98" fill="url(#e-round)" />
        <path d="M20 110V196" stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
        <path d="M6 96H78V106H6Z" fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="1.600" />
        <path d="M7 97.500H77" stroke={BRASS.lit} strokeWidth="1.400" />
        <path d="M2 200H82V212H2Z" fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="1.600" />
        <path d="M3 201.500H81" stroke={BRASS.lit} strokeWidth="1.400" />
        <Rivet x={10} y={206.500} brass />
        <Rivet x={74} y={206.500} brass />
      </svg>
    </span>
  );
}
