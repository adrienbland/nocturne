import type { ReactNode } from "react";
import { GOLD } from "./pieces";

/* Small things that stand for a page or an idea. Never alone: a name is always written under them. */
const Svg = ({ box, children, className = "" }: { box: string; children: ReactNode; className?: string }) => (
  <svg viewBox={box} className={`overflow-visible ${className}`} aria-hidden="true" focusable="false">
    {children}
  </svg>
);
/** One gold bar, seen three quarters. Its foot is at y = 0. */
export const Bar = ({ x = 0, y = 0, ghost = false }: { x?: number; y?: number; ghost?: boolean }) => (
  <g transform={`translate(${x} ${y})`}>
    {ghost ? (
      <path d="M-26 0-20-13H20L26 0Z" fill="url(#v-gone)" stroke="#8f887b" strokeOpacity=".55" strokeWidth="1" />
    ) : (
      <>
        <path d="M-26 0-20-13H20L26 0Z" fill={GOLD.mid} stroke={GOLD.line} strokeWidth="1.300" />
        <path d="M-20-13-16-17.500H24L20-13Z" fill={GOLD.lit} stroke={GOLD.line} strokeWidth="1.200" />
        <path d="M20-13 24-17.500 30-4.500 26 0Z" fill={GOLD.deep} stroke={GOLD.line} strokeWidth="1.200" />
        <path d="M-22.500-2-18.500-11H-2" fill="none" stroke={GOLD.lit} strokeWidth="1.200" />
        <path d="M-7-9.500H9L10-3.500H-8Z" fill="none" stroke={GOLD.deep} strokeWidth="1" />
      </>
    )}
  </g>
);
export const Slips = ({ n, className = "" }: { n: number; className?: string }) => (
  <Svg box="0 0 90 74" className={className}>
    <ellipse cx="45" cy="70" rx="38" ry="4" fill="#000" opacity=".4" />
    {Array.from({ length: Math.min(5, Math.max(1, n)) }, (_, i) => (
      <g key={i} transform={`translate(45 ${64 - i * 5}) rotate(${[-4, 5, -7, 3, -2][i]})`}>
        <path d="M-30-38H28L31 2 -28 4Z" fill={i % 2 ? "#cdbf9f" : "#e6dabd"} stroke="#4c3a18" strokeWidth="1.200" />
        <path d="M-22-29H4M-22-21H18M-22-13H12" stroke="#8d7a52" strokeWidth="1.600" />
      </g>
    ))}
  </Svg>
);
export const Ledger = ({ className = "" }: { className?: string }) => (
  <Svg box="0 0 96 74" className={className}>
    <ellipse cx="48" cy="70" rx="44" ry="4" fill="#000" opacity=".4" />
    <path d="M6 20 48 28 90 20V62L48 70 6 62Z" fill="#5d1a26" stroke="#1d060b" strokeWidth="1.600" />
    <path d="M10 14C24 10 40 14 48 22 56 14 72 10 86 14V57C72 53 56 57 48 65 40 57 24 53 10 57Z" fill="#e6dabd" stroke="#4c3a18" strokeWidth="1.400" />
    <path d="M48 22V65" stroke="#4c3a18" strokeWidth="1.400" />
    <path d="M17 22c8-1 17 1 24 6M17 30c8-1 17 1 24 6M17 38c8-1 17 1 24 6M55 28c7-5 16-7 24-6M55 36c7-5 16-7 24-6" fill="none" stroke="#8d7a52" strokeWidth="1.500" />
    <path d="M66 9v26l5-5 5 5V10Z" fill="rgb(var(--crimson-500))" stroke="#2a0710" strokeWidth="1" />
  </Svg>
);
