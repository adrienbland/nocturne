import { memo, useId, type CSSProperties } from "react";
import { COLOURS, KEYS, WIDTH, type Finger, type Key, type Stroke } from "./keyboard";

/** One key is 60 units wide; the hands below use the same units, so each finger stands under its key. */
export const U = 60;
const GAP = 5;
const LIP = 4;
const ROW_H = 54;
export const BOARD_W = WIDTH * U;
export const BOARD_H = 5 * ROW_H;

const INK = "#0E0E10";
const mix = (c: string, pct: number, on = "#17171A") => `color-mix(in srgb, ${c} ${pct}%, ${on})`;
const holder = { ShiftLeft: "lp", ShiftRight: "rp", AltRight: "rt" } as const;

export interface Tint {
  /** 0 to 1. */
  level: number;
  title: string;
}

/** The Enter of an ISO keyboard comes down on the row below, narrower. */
function enterPath(y0: number, h: number): string {
  const [l, r, l2] = [13.5 * U + GAP / 2, 15 * U - GAP / 2, 13.75 * U + GAP / 2];
  const top = ROW_H + GAP / 2 + y0;
  const step = 2 * ROW_H - GAP / 2 + y0 - 1;
  const bottom = 2 * ROW_H + GAP / 2 + h + y0;
  const q = 7;
  return `M${l + q} ${top}H${r - q}Q${r} ${top} ${r} ${top + q}V${bottom - q}Q${r} ${bottom} ${r - q} ${bottom}H${l2 + q}Q${l2} ${bottom} ${l2} ${bottom - q}V${step + 3}Q${l2} ${step} ${l2 - 4} ${step}H${l + q}Q${l} ${step} ${l} ${step - q}V${top + q}Q${l} ${top} ${l + q} ${top}Z`;
}

type Look = "learnt" | "ahead" | "next" | "hold";

const Cap = memo(function Cap({ k, look, pressed, letters, tint, hatch }: { k: Key; look: Look; pressed: boolean; letters: boolean; tint?: Tint; hatch: string }) {
  const c = COLOURS[k.finger].screen;
  const x = k.x * U + GAP / 2;
  const y = k.row * ROW_H + GAP / 2;
  const w = k.w * U - GAP;
  const h = ROW_H - GAP - LIP;
  const lit = look === "next" || look === "hold";
  const face = tint ? mix("#D7263D", Math.round(tint.level * 92)) : lit ? c : look === "ahead" ? "#121214" : mix(c, 21);
  const lip = tint ? mix("#D7263D", Math.round(tint.level * 60), "#26262B") : lit ? mix(c, 55, INK) : look === "ahead" ? "#1D1D21" : mix(c, 78, INK);
  const text = tint ? (tint.level > 0.55 ? "#fff" : "#E6DFD1") : lit ? INK : look === "ahead" ? "#858078" : "#F2EDE3";
  const shape = (dy: number, props: { fill: string; className?: string }) =>
    k.code === "Enter" ? <path d={enterPath(dy, h)} {...props} /> : <rect x={x} y={y + dy} width={w} height={h} rx="6" {...props} />;
  const letter = !!k.base && /[a-z]/.test(k.base);
  const down: CSSProperties = { transform: pressed ? `translateY(${LIP - 1}px)` : "none", transition: "transform 60ms linear" };
  return (
    <g>
      {tint && <title>{tint.title}</title>}
      {shape(LIP, { fill: lip })}
      <g style={down}>
        {shape(0, { fill: face })}
        {look === "ahead" && !tint && shape(0, { fill: `url(#${hatch})` })}
        {k.label ? (
          <text x={k.w > 1.2 ? x + 10 : x + w / 2} textAnchor={k.w > 1.2 ? "start" : "middle"} y={y + h / 2 + 4} fontSize={k.label === "⌫" ? 17 : 11.5} fill={lit ? INK : "#9A958D"}>
            {k.label}
          </text>
        ) : !letters && !lit && !tint ? null : letter ? (
          <>
            <text x={x + 13} y={y + 29} fontSize="21" fontWeight="650" fill={text}>
              {k.shift}
            </text>
            {k.altGr && (
              <text x={x + w - 9} y={y + h - 8} textAnchor="end" fontSize="13" fill={text} opacity=".75">
                {k.altGr}
              </text>
            )}
          </>
        ) : k.code === "Space" ? null : (
          <>
            <text x={x + 10} y={y + h - 9} fontSize="17" fontWeight="600" fill={text}>
              {k.base}
            </text>
            {k.shift && (
              <text x={x + 10} y={y + 17} fontSize="13" fill={text} opacity=".85">
                {k.shift}
              </text>
            )}
            {k.altGr && (
              <text x={x + w - 9} y={y + h - 9} textAnchor="end" fontSize="14" fill={text} opacity=".85">
                {k.altGr}
              </text>
            )}
          </>
        )}
        {/* The two marks one feels without looking. */}
        {(k.code === "KeyF" || k.code === "KeyJ") && <rect x={x + w / 2 - 9} y={y + h - 8} width="18" height="3" rx="1.5" fill={lit ? INK : "#F2EDE3"} />}
      </g>
    </g>
  );
});

/**
 * The user's keyboard, one colour a finger. A key not learnt yet is only etched; the next one is
 * cast in its finger's colour. With `tint`, a heat map instead.
 */
export function Keyboard({
  next = null,
  pressed,
  learned,
  letters = true,
  tint,
  label,
  className = "",
}: {
  next?: Stroke | null;
  pressed?: ReadonlySet<string>;
  /** Codes met in the course; all of them when absent. */
  learned?: ReadonlySet<string>;
  letters?: boolean;
  tint?: ReadonlyMap<string, Tint>;
  label: string;
  className?: string;
}) {
  const id = useId();
  return (
    <svg viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} className={`num block w-full select-none ${className}`} role="img" aria-label={label}>
      <defs>
        {(["lp", "lr", "lm", "li", "ri", "rm", "rr", "rp", "lt", "rt"] as Finger[]).map((f) => (
          <pattern key={f} id={`${id}${f}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <line x1="0" x2="0" y2="5" stroke={COLOURS[f].screen} strokeWidth="1.1" opacity=".42" />
          </pattern>
        ))}
      </defs>
      {KEYS.map((k) => (
        <Cap
          key={k.code}
          k={k}
          look={next?.code === k.code ? "next" : next?.hold === k.code ? "hold" : !learned || learned.has(k.code) ? "learnt" : "ahead"}
          pressed={!!pressed?.has(k.code)}
          letters={letters}
          tint={tint?.get(k.code) ?? (tint ? { level: 0, title: "" } : undefined)}
          hatch={`${id}${k.finger}`}
        />
      ))}
    </svg>
  );
}

export const activeFingers = (next: Stroke | null): ReadonlySet<Finger> => new Set(next ? [next.finger, ...(next.hold ? [holder[next.hold]] : [])] : []);
