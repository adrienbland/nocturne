import type { CSSProperties } from "react";
import "./lab.css";

/** The scales between the two: they lean to the better one, by as much as it is better. */
export function Balance({ lean }: { lean: number }) {
  return (
    <svg viewBox="0 0 220 130" className="balance" aria-hidden="true" style={{ "--lean": `${lean * 15}deg` } as CSSProperties}>
      <path d="M96 122h28M110 122V30" stroke="#a58a5c" strokeWidth="6" strokeLinecap="round" />
      <g className="balance-beam">
        <path d="M24 34 110 28l86 6" stroke="#e2cd9f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        {[24, 196].map((x, i) => (
          <g key={x} className="balance-pan" style={{ transformOrigin: `${x}px 34px` }}>
            <path d={`M${x} 34 ${x - 18} 78M${x} 34 ${x + 18} 78`} stroke="#a58a5c" strokeWidth="1.500" />
            <path d={`M${x - 23} 78h46c-3 11-12 16-23 16s-20-5-23-16Z`} fill={i ? "#CFC9BE" : "#D7263D"} stroke="#0a0e17" strokeWidth="1.500" />
          </g>
        ))}
      </g>
      <circle cx="110" cy="29" r="7" fill="#e2cd9f" stroke="#5d4824" strokeWidth="2" />
    </svg>
  );
}
