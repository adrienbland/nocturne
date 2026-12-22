import { moonLitPath, moonPhase } from "../lib/moon";
import { moonEngraving } from "./Etching";

const TICKS = 72;

/**
 * The signature element: tonight's real moon, engraved, inside a graduated ring. The ticks already
 * passed on the way to the next level are lit; the last one is the hand.
 */
export function MoonRing({ progress, size, className = "", bloodmoon = false, label, lines = 74 }: { progress: number; size?: number; className?: string; bloodmoon?: boolean; label: string; lines?: number }) {
  const phase = moonPhase();
  const done = Math.min(1, Math.max(0, progress)) * TICKS;
  return (
    <svg viewBox="0 0 260 260" width={size} height={size} role="img" aria-label={label} className={`shrink-0 overflow-visible ${className}`}>
      {Array.from({ length: TICKS }, (_, i) => {
        const a = (i / TICKS) * 2 * Math.PI;
        const lit = i < done;
        const hand = lit && i + 1 >= done;
        const major = i % 18 === 0;
        const r1 = 113;
        const r2 = hand ? 130 : major ? 124 : 119.5;
        return (
          <line
            key={i}
            x1={130 + r1 * Math.sin(a)}
            y1={130 - r1 * Math.cos(a)}
            x2={130 + r2 * Math.sin(a)}
            y2={130 - r2 * Math.cos(a)}
            stroke={lit ? "#D7263D" : "#3F3F46"}
            strokeWidth={hand ? 3 : lit ? 2.2 : 1.2}
          />
        );
      })}
      <g transform="translate(30 30)">
        <circle cx="100" cy="100" r="99.5" fill="#0E0E10" />
        <path d={moonEngraving(phase, lines)} fill={bloodmoon ? "#F0707F" : "#F2EDE3"} />
      </g>
    </svg>
  );
}

/** A small plain moon: tonight's, or any phase (0 new, 0.5 full). */
export function PhaseDisc({ phase = moonPhase(), className = "size-5" }: { phase?: number; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="9.4" fill="#26262B" stroke="#3F3F46" strokeWidth=".8" />
      <path d={moonLitPath(phase, 9)} transform="translate(1 1)" fill="currentColor" />
    </svg>
  );
}
