import { memo, useId } from "react";
import { COLOURS, type Finger } from "./keyboard";
import { BOARD_W } from "./Keyboard";

/** Two hands under the keyboard, each fingertip below the key it rests on. At rest they are engraved; the finger to use is solid. */

const H = 172;
/** Room above for a raised finger. */
const UP = 8;
/** Left hand: tip, knuckle, width. The right hand is its mirror. */
const SHAPE: Record<"p" | "r" | "m" | "i" | "t", [tx: number, ty: number, mx: number, my: number, bx: number, by: number, w: number]> = {
  p: [137, 74, 146, 104, 172, 150, 33],
  r: [195, 38, 200, 76, 212, 140, 38],
  m: [255, 22, 255, 66, 252, 138, 40],
  i: [314, 42, 309, 80, 294, 142, 38],
  t: [374, 104, 352, 128, 306, 176, 40],
};
const PALM = "M158 146C176 126 206 124 250 124C286 124 306 130 312 146C322 176 318 210 306 240H180C164 212 146 172 158 146Z";
/** Mirror line: half way between F and J. */
const AXIS = 405;

export const Hands = memo(function Hands({ active, label, className = "" }: { active: ReadonlySet<Finger>; label: string; className?: string }) {
  const id = useId();
  return (
    <svg viewBox={`0 ${-UP} ${BOARD_W} ${H + UP}`} className={`block w-full select-none ${className}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id={`${id}fade`} x1="0" x2="0" y1="0" y2={H} gradientUnits="userSpaceOnUse">
          <stop offset=".62" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </linearGradient>
        <mask id={`${id}wrist`} maskUnits="userSpaceOnUse" x="0" y={-UP} width={BOARD_W} height={H + UP}>
          <rect y={-UP} width={BOARD_W} height={H + UP} fill={`url(#${id}fade)`} />
        </mask>
        <pattern id={`${id}palm`} width="4" height="4" patternUnits="userSpaceOnUse">
          <line x2="4" y1="1" y2="1" stroke="#CFC9BE" strokeWidth=".9" opacity=".34" />
        </pattern>
        {(Object.keys(COLOURS) as Finger[]).map((f) => (
          <pattern key={f} id={`${id}${f}`} width="4" height="4" patternUnits="userSpaceOnUse">
            <rect width="4" height="4" fill="#121214" />
            <line x2="4" y1="1" y2="1" stroke={COLOURS[f].screen} strokeWidth="1.5" opacity=".78" />
          </pattern>
        ))}
      </defs>
      <g mask={`url(#${id}wrist)`}>
        {(["l", "r"] as const).map((side) => (
          <g key={side} transform={side === "r" ? `translate(${2 * AXIS} 0) scale(-1 1)` : undefined}>
            <path d={PALM} fill="#121214" />
            <path d={PALM} fill={`url(#${id}palm)`} />
            {(["t", "p", "r", "m", "i"] as const).map((n) => {
              const f = `${side}${n}` as Finger;
              const [tx, ty, mx, my, bx, by, w] = SHAPE[n];
              const d = `M${bx} ${by}Q${mx} ${my} ${tx} ${ty}`;
              const on = active.has(f);
              return (
                <g key={n} style={{ transform: on ? `translate(${n === "t" ? "3px, -3px" : "0, -7px"})` : "none", transition: "transform 90ms cubic-bezier(.2,.8,.2,1)" }}>
                  <path d={d} fill="none" stroke="#0E0E10" strokeWidth={w + 6} strokeLinecap="round" />
                  <path d={d} fill="none" stroke={on ? COLOURS[f].screen : `url(#${id}${f})`} strokeWidth={w} strokeLinecap="round" />
                  {/* the nail */}
                  <ellipse
                    cx={tx + (n === "t" ? -2 : 0)}
                    cy={ty - 5}
                    rx={w * 0.25}
                    ry={w * 0.31}
                    transform={n === "t" ? `rotate(42 ${tx} ${ty})` : n === "p" ? `rotate(-14 ${tx} ${ty})` : undefined}
                    fill={on ? "#0E0E10" : "none"}
                    opacity={on ? 0.24 : 0.9}
                    stroke={on ? "none" : COLOURS[f].screen}
                    strokeWidth="1.2"
                  />
                </g>
              );
            })}
          </g>
        ))}
      </g>
    </svg>
  );
});
