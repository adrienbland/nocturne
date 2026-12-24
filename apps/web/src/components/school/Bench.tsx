import type { ReactNode } from "react";
import "./bench.css";

/**
 * The workbench of a book or of an exam: each way to study is a thing standing on it, and says its
 * own number. What is not made yet is only etched.
 */
export type Art = "sheet" | "quiz" | "exos" | "tools" | "cards" | "annales" | "papers" | "misses";

export function Bench({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`bench ${className}`}>
      {children}
    </div>
  );
}

export function Tool({
  art,
  value,
  share,
  etched = false,
  hot = false,
  title,
  hint,
  onClick,
  disabled,
}: {
  art: Art;
  /** Written on the thing itself. */
  value?: string | number;
  /** 0 to 1: how far the needle of a quiz has gone. */
  share?: number | null;
  etched?: boolean;
  hot?: boolean;
  title: string;
  hint?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="bench-tool" data-etched={etched || undefined} data-art={art}>
      <span className="bench-thing" aria-hidden="true">
        <Drawn art={art} value={value} share={share ?? 0} hot={hot} />
      </span>
      <span className="bench-ledge" aria-hidden="true" />
      <span className="title mt-3 block text-[15.5px] leading-snug text-ivory-50">
        <span className="bench-name">{title}</span>
      </span>
      {hint && <span className="mt-1 block pr-3 text-[13px] leading-snug text-ivory-400">{hint}</span>}
    </button>
  );
}

const INK = "#17120d";
const PAPER = "#ece2cb";
const lines = (x: number, y: number, w: number, n: number, gap = 6) => Array.from({ length: n }, (_, i) => `M${x} ${y + i * gap}h${i === n - 1 ? w * 0.6 : i % 3 === 1 ? w * 0.86 : w}`).join("");

function Sheet({ x, y, a, w = 50, h = 66, children, cls = "" }: { x: number; y: number; a: number; w?: number; h?: number; children?: ReactNode; cls?: string }) {
  return (
    <g className={cls}>
      <g transform={`translate(${x} ${y}) rotate(${a})`}>
        <path className="art-paper" d={`M${-w / 2} ${-h}H${w / 2 - 9}L${w / 2} ${9 - h}V0H${-w / 2}Z`} />
        <path className="art-fold" d={`M${w / 2 - 9} ${-h}V${9 - h}H${w / 2}`} />
        {children}
      </g>
    </g>
  );
}
const Num = ({ x, y, size = 30, children, fill = INK }: { x: number; y: number; size?: number; children: ReactNode; fill?: string }) => (
  <text x={x} y={y} textAnchor="middle" className="art-num" style={{ fontSize: size, fill }}>
    {children}
  </text>
);

function Drawn({ art, value, share, hot }: { art: Art; value?: string | number; share: number; hot: boolean }) {
  const red = hot ? "#D7263D" : INK;
  const box = { viewBox: "0 0 130 100", className: "h-[6.6rem] w-[8.6rem] overflow-visible" };
  if (art === "sheet")
    return (
      <svg {...box}>
        <Sheet x={56} y={100} a={-9} cls="art-a" />
        <Sheet x={74} y={100} a={5} cls="art-b" />
        <Sheet x={64} y={100} a={-2} cls="art-c" w={54} h={74}>
          <path className="art-ink" d={lines(-20, -58, 40, 8)} />
          <path d="M-20-65h22" stroke="#D7263D" strokeWidth="3.200" className="art-red" />
        </Sheet>
      </svg>
    );
  if (art === "papers" || art === "annales") {
    const n = Math.max(1, Math.min(6, art === "papers" ? Number(value) || 1 : 3));
    return (
      <svg {...box}>
        {art === "papers" ? (
          <>
            {Array.from({ length: n }, (_, i) => (
              <g key={i} className={i === n - 1 ? "art-c" : ""}>
                <path className="art-paper" d={`M${26 + ((i * 7) % 5)} ${98 - i * 9}h76l6-9h-74Z`} />
                <path className="art-fold" d={`M${26 + ((i * 7) % 5)} ${98 - i * 9}h76l6-9`} />
              </g>
            ))}
            <path d={`M64 99C60 ${92 - n * 5} 66 ${92 - n * 8} 70 ${88 - n * 9}`} stroke="#D7263D" strokeWidth="6" fill="none" className="art-red" />
            <g transform={`translate(70 ${84 - n * 9})`}>
              <circle r="17" fill="#B01E32" />
              <circle r="13" fill="#D7263D" stroke="#7C1423" />
              <Num x={0} y={8} size={22} fill="#F7F3EC">
                {value}
              </Num>
            </g>
          </>
        ) : (
          <>
            <Sheet x={56} y={100} a={-5} w={58} h={78}>
              {[0, 1, 2, 3].map((i) => (
                <g key={i} transform={`translate(-22 ${-64 + i * 15})`}>
                  <rect className="art-box" width="8" height="8" />
                  {i !== 2 && <path d="M1.500 4l2.200 2.400L9 -1" stroke="#D7263D" strokeWidth="2.300" fill="none" className="art-red" />}
                  <path className="art-ink" d="M13 2h27M13 6.500h19" />
                </g>
              ))}
            </Sheet>
            {/* time runs */}
            <g className="art-b" transform="translate(98 62)">
              <path d="M-12-32H12M-12 38H12" stroke="#c49b56" strokeWidth="5" strokeLinecap="round" />
              <path d="M-10-29C-10-10-2-4-2 3S-10 16-10 35H10C10 16 2 10 2 3S10-10 10-29Z" fill="rgb(242 237 227 / .14)" stroke="#e6dfd1" strokeWidth="1.600" />
              <path d="M-7-14C-5-6-1-2 0 2 1-2 5-6 7-14ZM-8 34C-7 24-3 22 0 20 3 22 7 24 8 34Z" fill="#D7263D" />
            </g>
          </>
        )}
      </svg>
    );
  }
  if (art === "quiz") {
    const a = -120 + Math.max(0, Math.min(1, share)) * 240;
    return (
      <svg {...box}>
        <path d="M36 100C42 88 88 88 94 100Z" fill="#6a4d31" stroke={INK} />
        <circle cx="65" cy="52" r="43" fill="#1a1510" stroke="#0b0b0d" strokeWidth="2" />
        <circle cx="65" cy="52" r="40" fill="none" stroke="#c49b56" strokeWidth="4" />
        <path d="M33 26a43 43 0 0 1 32-15" stroke="#f6e3ad" strokeWidth="1.600" fill="none" />
        {Array.from({ length: 25 }, (_, i) => {
          const t = -120 + i * 10;
          const on = t <= a && share > 0;
          return <path key={i} d={`M0-33.500v${i % 6 ? 5 : 8}`} transform={`translate(65 52) rotate(${t})`} stroke={on ? "#f2ede3" : "#6a655c"} strokeWidth={on ? 2.2 : 1.1} />;
        })}
        <g className="art-needle" style={{ transform: `translate(65px, 52px) rotate(${a}deg)` }}>
          <path d="M-2.600 5 0-29 2.600 5Z" fill="#D7263D" />
        </g>
        <circle cx="65" cy="52" r="4" fill="#c49b56" />
        <Num x={65} y={85} size={21} fill="#f2ede3">
          {value}
        </Num>
      </svg>
    );
  }
  if (art === "cards")
    return (
      <svg {...box}>
        {[-19, -10, 0].map((a, i) => (
          <g key={a} className={["art-a", "art-d", "art-c"][i]} style={{ transformOrigin: "65px 104px" }}>
            <g transform={`translate(${65 + a * 0.7} 99) rotate(${a})`}>
              <rect className="art-paper" x="-26" y="-74" width="52" height="74" rx="4" />
              <rect className="art-line" x="-22" y="-70" width="44" height="66" rx="2" />
              {i === 2 && (
                <Num x={0} y={-26} size={String(value ?? "").length > 2 ? 27 : 36} fill={red}>
                  {value}
                </Num>
              )}
            </g>
          </g>
        ))}
      </svg>
    );
  if (art === "exos")
    return (
      <svg {...box}>
        <Sheet x={48} y={100} a={-4} w={54} h={70}>
          <Num x={0} y={-22} size={36}>
            {value}
          </Num>
        </Sheet>
        <path d="M82 99c-6-2-7-20-1-25h24c6 5 5 23-1 25Z" fill="#26313c" stroke="#0b0b0d" />
        <path d="M80 80c-1 6 0 12 1 15" stroke="#9fb0c2" strokeWidth="1.600" fill="none" />
        <path d="M80 74h26" stroke="#c49b56" strokeWidth="4" strokeLinecap="round" />
        <g className="art-b">
          <path d="M94 76C98 52 106 26 124 4 126 30 116 54 97 73Z" fill={PAPER} stroke={INK} strokeWidth="1.200" />
          <path d="M94 77C100 50 110 26 123 6M101 55l10-4M104 46l11-5M108 36l10-5M99 63l8-2" stroke="#8d7a5a" fill="none" />
        </g>
      </svg>
    );
  if (art === "tools")
    return (
      <svg {...box}>
        <path d="M14 99V74H116V99Z" fill="#5c4128" stroke="#0b0b0d" strokeWidth="1.500" />
        <path d="M14 75H116M14 87H116" stroke="#c9a877" strokeWidth="1.200" opacity=".7" />
        <Num x={65} y={96} size={20} fill="#f4ead6">
          {value}
        </Num>
        <g className="art-a">
          <path d="M34 74 44 26" stroke="#8a6338" strokeWidth="6" />
          <path d="M28 28 34 14 60 20 57 32Z" fill="#8a8780" stroke="#0b0b0d" strokeWidth="1.500" />
          <path d="M34 15 59 21" stroke="#f2ede3" strokeWidth="1.500" />
        </g>
        <g className="art-b" stroke="#c49b56" fill="none" strokeWidth="4.200" strokeLinecap="round">
          <path d="M88 12 76 74M88 12 104 74" />
          <circle cx="88" cy="12" r="4" fill="#c49b56" />
          <path d="M81 46C87 50 93 50 98 47" strokeWidth="2.200" />
        </g>
      </svg>
    );
  return (
    <svg {...box}>
      <g className="art-c">
        <path d="M30 98V20c0-3 2-5 5-5h58c3 0 5 2 5 5v78Z" fill="#3a1219" stroke="#0b0b0d" strokeWidth="1.500" />
        <path d="M38 98V16" stroke="#0b0b0d" strokeWidth="2" />
        <path d="M32 96V21c0-2 1-4 4-4h55" stroke="#c56a75" fill="none" />
        <rect x="48" y="28" width="38" height="36" className="art-paper" />
        <Num x={67} y={56} size={28} fill="#B01E32">
          {value}
        </Num>
        <path d="M50 76l8 9M58 76l-8 9M66 76l8 9M74 76l-8 9" stroke="#e2354b" strokeWidth="2.600" strokeLinecap="round" />
      </g>
    </svg>
  );
}
