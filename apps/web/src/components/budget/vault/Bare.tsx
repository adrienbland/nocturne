import type { ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { Safe } from "./Doors";
import { Bar, Ledger, Slips } from "./Things";
import { Pile, Scale } from "./pieces";

const Hook = ({ x, n }: { x: number; n: number }) => (
  <g transform={`translate(${x} 0)`} fill="none">
    {Array.from({ length: n }, (_, i) => (
      <g key={i} transform={`translate(0 ${8 + i * 15})`}>
        <ellipse rx={i % 2 ? 2 : 6} ry="10.500" stroke="#0c0b0d" strokeWidth="7" />
        <ellipse rx={i % 2 ? 2 : 6} ry="10.500" stroke="#8d8b90" strokeWidth="3.800" />
      </g>
    ))}
    <path d={`M0 ${n * 15 + 2}v12c12 2 12 20 0 20-8 0-11-6-10-11`} stroke="#0c0b0d" strokeWidth="8" strokeLinecap="round" />
    <path d={`M0 ${n * 15 + 2}v12c12 2 12 20 0 20-8 0-11-6-10-11`} stroke="#a5a4ab" strokeWidth="4.400" strokeLinecap="round" />
  </g>
);
const arts = {
  book: (
    <>
      <Slips n={1} className="h-[52%]" />
      <Ledger className="h-[88%]" />
    </>
  ),
  chains: (
    <svg viewBox="0 0 420 150" className="h-full" aria-hidden="true">
      <path d="M0 0H420V9H0Z" fill="url(#v-grain)" stroke="#17100d" strokeWidth="1.500" />
      {[4, 7, 3, 6, 5].map((n, i) => (
        <Hook key={i} x={48 + i * 81} n={n} />
      ))}
    </svg>
  ),
  niches: (
    <svg viewBox="0 0 520 170" className="h-full" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${90 + i * 170} 160)`}>
          <path d="M-72 0V-70C-72-118-36-140 0-150 36-140 72-118 72-70V0Z" fill="#0b090a" stroke="#4b4a52" strokeWidth="8" />
          {Array.from({ length: 4 - i }, (_, k) => (
            <Bar key={k} x={((k % 2) - 0.5) * 56} y={-3 - Math.floor(k / 2) * 18} ghost />
          ))}
        </g>
      ))}
    </svg>
  ),
  scale: <Scale lean={0} left={0} right={0} className="h-full" />,
  piles: Array.from({ length: 12 }, (_, i) => <Pile key={i} level={0} h={54 + ((i * 29) % 60)} seed={i} className="h-full w-auto max-w-[7.4%]" />),
  friends: (
    <svg viewBox="0 0 560 170" className="h-full" aria-hidden="true">
      {[-1, 0, 1].map((k) => (
        <g key={k} transform={`translate(${280 + k * 140} ${46 + Math.abs(k) * 12})`}>
          <circle r="32" fill="#141216" stroke="#8f887b" strokeWidth="2" strokeDasharray="5 5" />
          <path d="M-9 0H9M0-9V9" stroke="#8f887b" strokeWidth="2.400" strokeLinecap="round" />
        </g>
      ))}
      <ellipse cx="280" cy="134" rx="272" ry="30" fill="#2b1d17" />
      <ellipse cx="280" cy="126" rx="272" ry="30" fill="#5f4638" stroke="#17100d" strokeWidth="2" />
      <path d="M10 122C60 88 500 88 550 122" fill="none" stroke="#b98a66" strokeWidth="1.600" />
    </svg>
  ),
  safes: [0, 1, 2].map((i) => (
    <span key={i} className="block w-[30%] max-w-52">
      <Safe kind="current" />
    </span>
  )),
};

/** A page with nothing on it yet: its own furniture, empty and in the shade; it wakes under the pointer. */
export function Bare({ what, title, action, children }: { what: keyof typeof arts; title: ReactNode; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="v-bare group">
      <span className="v-bare-art" aria-hidden="true">
        {arts[what]}
      </span>
      {what !== "chains" && what !== "friends" && what !== "scale" && <span className="v-ledge block" aria-hidden="true" />}
      <h2 className="display mt-8 text-[clamp(1.4rem,2.6vw,2rem)] text-ivory-50">{title}</h2>
      {children && <p className="voice mt-3 max-w-[48ch] text-[18px] leading-snug text-ivory-300">{children}</p>}
      {action && <div className="mt-6 flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}
/** Where nearly every empty page sends: a statement to bring. */
export const Bring = () => {
  const t = useT();
  return (
    <Link className="pill-ivory" href="/budget/accounts">
      {t("budget.importTitle")}
    </Link>
  );
};
