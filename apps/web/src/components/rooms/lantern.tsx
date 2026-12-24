import { useId } from "react";

/** A lantern standing on its foot, 40 × 62. Lit it holds what is still to do; out, what is done. */
export function Lantern({ lit, tone = "#EE8A3A", beat = 0 }: { lit: boolean; tone?: string; beat?: number }) {
  const id = useId();
  const lean = lit ? [0, 5, -4, 2, -6][beat % 5]! : 0;
  return (
    <svg viewBox="-20 -62 40 62" className="size-full overflow-visible" aria-hidden="true">
      {lit && (
        <>
          <radialGradient id={id}>
            <stop offset="0" stopColor={tone} stopOpacity=".5" />
            <stop offset=".35" stopColor={tone} stopOpacity=".16" />
            <stop offset="1" stopColor={tone} stopOpacity="0" />
          </radialGradient>
          <circle cy="-25" r="68" fill={`url(#${id})`} />
        </>
      )}
      <path d="M-5 -51a5 5 0 1 1 10 0" fill="none" stroke="#8d8b90" strokeWidth="1.6" />
      <path d="M-13 -42 0 -52 13 -42Z" fill="#26262b" stroke="#8d8b90" />
      <path d="M-9 -44.500 0 -51" stroke="#d9d2c3" strokeWidth="1.2" fill="none" />
      <rect x="-10" y="-41" width="20" height="33" fill={lit ? "#3a1f12" : "#121215"} />
      {lit ? (
        <g style={{ transform: `rotate(${lean}deg) scaleY(${1 + lean / 60})`, transformOrigin: "0 -11px", transition: "transform .5s ease-in-out" }}>
          <path d="M0 -10C-7 -13 -6 -21 0 -34 6 -21 7 -13 0 -10Z" fill={tone} />
          <path d="M0 -10.500C-4 -13 -3 -18 0 -26 3 -18 4 -13 0 -10.500Z" fill="#ffd9a3" />
          <ellipse cy="-13" rx="1.700" ry="3" fill="#fffaf0" />
        </g>
      ) : (
        <>
          <path d="M-9 -12h6M-9 -16h8M-9 -20h10M-9 -24h12M-9 -28h14M-9 -32h16M-9 -36h18" stroke="#34343a" strokeWidth=".8" />
          <path d="M0 -10v-7" stroke="#8f887b" />
        </>
      )}
      <path d="M-10 -41V-8M10 -41V-8M0 -41V-36" stroke="#0b0b0d" strokeWidth="3.400" />
      <path d="M-10.500 -41V-8M9.500 -41V-8" stroke={lit ? "#e2cd9f" : "#77747a"} strokeWidth="1.300" />
      <path d="M-13 -42h26v3h-26z" fill="#26262b" stroke="#8d8b90" strokeWidth=".8" />
      <path d="M-14 -8h28l-3 8h-22z" fill="#26262b" stroke="#8d8b90" strokeWidth=".8" />
      <path d="M-13 -7.300h20" stroke="#d9d2c3" strokeWidth="1" />
    </svg>
  );
}
