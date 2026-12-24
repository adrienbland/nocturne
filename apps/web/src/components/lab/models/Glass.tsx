import type { CSSProperties } from "react";

/** A lens lit by what its model is worth: the ring counts, the notch is where the simple method stands. */
export function Glass({ score, rival, busy = false, className = "" }: { score: number; rival?: number | null; busy?: boolean; className?: string }) {
  return (
    <span className={`mdl-glass ${className}`} data-busy={busy || undefined} style={{ "--s": score } as CSSProperties} aria-hidden="true">
      <svg viewBox="-60 -60 120 120">
        <circle r="48.500" className="mdl-glass-ring" pathLength="100" strokeDasharray=".45 1.55" />
        <circle r="48.500" className="mdl-glass-arc" pathLength="100" strokeDasharray={`${score * 100} 100`} transform="rotate(-90)" />
        {rival != null && <path d="M0-42-4.500-34.500h9Z" transform={`rotate(${rival * 360})`} className="mdl-glass-rival" />}
        <text y="9" textAnchor="middle" className="figure">
          {Math.round(score * 100)}
        </text>
      </svg>
    </span>
  );
}
