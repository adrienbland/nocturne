import { moonLitPath, moonPhase } from "../lib/moon";

/**
 * The signature element: tonight's real moon phase, ringed by a crimson arc that fills
 * as essence accumulates toward the next level. Twelve ticks mark the hours like a clock face.
 */
export function MoonRing({ progress, size, className = "", bloodmoon = false, label }: { progress: number; size?: number; className?: string; bloodmoon?: boolean; label: string }) {
  const phase = moonPhase();
  const R = 92; // ring radius in a 200×200 box
  const C = 2 * Math.PI * R;
  const p = Math.min(1, Math.max(0, progress));
  const moonR = 66;
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={label} className={`shrink-0 overflow-visible ${className}`}>
      <defs>
        <radialGradient id="moon-lit" cx="40%" cy="35%" r="75%">
          <stop offset="0" stopColor={bloodmoon ? "#F59AA6" : "#F7F3EC"} />
          <stop offset="1" stopColor={bloodmoon ? "#B01E32" : "#C9C1B2"} />
        </radialGradient>
        <filter id="moon-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * 2 * Math.PI;
        const r1 = R + 6;
        const r2 = R + (i % 3 === 0 ? 12 : 9);
        return (
          <line
            key={i}
            x1={100 + r1 * Math.sin(a)}
            y1={100 - r1 * Math.cos(a)}
            x2={100 + r2 * Math.sin(a)}
            y2={100 - r2 * Math.cos(a)}
            stroke="#3A3A40"
            strokeWidth={i % 3 === 0 ? 1.6 : 1}
          />
        );
      })}
      <circle cx="100" cy="100" r={R} fill="none" stroke="#2C2C31" strokeWidth="2" />
      <circle
        cx="100"
        cy="100"
        r={R}
        fill="none"
        stroke="#D7263D"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeDasharray={`${C * p} ${C}`}
        transform="rotate(-90 100 100)"
        style={{ transition: "stroke-dasharray .9s cubic-bezier(.2,.8,.2,1)" }}
      />
      <g transform={`translate(${100 - moonR} ${100 - moonR})`}>
        <circle cx={moonR} cy={moonR} r={moonR} fill="#17171A" stroke="#26262B" />
        <path d={moonLitPath(phase, moonR)} fill="url(#moon-lit)" opacity=".18" filter="url(#moon-glow)" />
        <path d={moonLitPath(phase, moonR)} fill="url(#moon-lit)" />
      </g>
    </svg>
  );
}
