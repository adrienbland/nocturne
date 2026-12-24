import type { CSSProperties, ReactNode } from "react";
import "./vault.css";

/*
 * What the vault is furnished with. Drawn, never filled in by hand: a level is an amount, a tilt is a
 * difference, a stack is a number of days. Solid gold is money that is there, hatching what is gone or
 * not there yet, crimson the day we are or what went over.
 *
 * <VaultInk /> (once a page, in pages/Budget.tsx) holds the patterns the others fill themselves with.
 */
export const GOLD = { lit: "#f3dc9b", mid: "#d9b765", deep: "#8b6f3c", line: "#3f2f14" };
const WOOD = { lit: "#9a7a62", mid: "#5f4638", deep: "#3a2b24", line: "#17100d" };
const IRON = { lit: "#a5a4ab", mid: "#4b4a52", deep: "#26262b" };

export function VaultInk() {
  return (
    <svg className="pointer-events-none absolute size-0" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="v-coin" width="19" height="6.4" patternUnits="userSpaceOnUse">
          <rect width="19" height="6.4" fill={GOLD.line} />
          <rect x=".9" y=".7" width="17.2" height="5" rx="1.6" fill={GOLD.mid} />
          <rect x="1.8" y="1.2" width="5.400" height="1.300" rx=".6" fill={GOLD.lit} />
          <path d="M9 1.600v3.300M11.200 1.600v3.300M13.400 1.600v3.300M15.600 1.600v3.300" stroke={GOLD.deep} strokeWidth=".9" />
        </pattern>
        <pattern id="v-gone" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <line x1="0" x2="0" y1="0" y2="5" stroke="#8f887b" strokeOpacity=".5" strokeWidth="1.1" />
        </pattern>
        <pattern id="v-grain" width="60" height="21" patternUnits="userSpaceOnUse">
          <rect width="60" height="21" fill={WOOD.mid} />
          <path d="M0 .5H60" stroke={WOOD.line} strokeWidth="1.600" />
          <path d="M0 1.900H60" stroke={WOOD.lit} strokeWidth=".7" strokeOpacity=".7" />
          <path d="M3 7c14 2.500 26-2 40 0M22 12c10-1.500 22 2 36 .4M0 16.500c12 1 20-1 30 .2" stroke={WOOD.deep} strokeWidth=".9" fill="none" />
        </pattern>
        <pattern id="v-shade" width="3.400" height="3.400" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)">
          <line x1="0" x2="0" y1="0" y2="3.400" stroke="#0e0a08" strokeWidth="1.100" strokeOpacity=".6" />
        </pattern>
        <pattern id="v-iron" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <rect width="4" height="4" fill={IRON.mid} />
          <line x1="0" x2="0" y1="0" y2="4" stroke={IRON.deep} strokeWidth="1.300" />
        </pattern>
        <linearGradient id="v-glow" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffdf9a" stopOpacity="0" />
          <stop offset="1" stopColor="#ffcf73" stopOpacity=".75" />
        </linearGradient>
      </defs>
    </svg>
  );
}

const Rivet = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="1.700" fill={IRON.lit} stroke="#111" strokeWidth=".7" />;

/** Columns of coins that rise to `level` (0 to 1) of a box. */
export function Coins({ x, y, w, h, level, seed = 1 }: { x: number; y: number; w: number; h: number; level: number; seed?: number }) {
  const n = Math.max(1, Math.round(w / 19));
  const l = Math.min(1, Math.max(0, level));
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        // A heap is never flat, but it says the right height on the whole, and never nothing when a little is left.
        const loose = l > 0.04 && l < 0.97 ? ((((i + seed) * 37) % 5) - 2) * 2.1 : 0;
        const top = l <= 0 ? h + 8 : Math.min(h - 4, Math.max(1, h - l * h + loose));
        return (
          <g key={i} className="v-col" style={{ transform: `translateY(${top.toFixed(1)}px)`, transitionDelay: `${i * 24}ms` }}>
            <g transform={`translate(${x + i * 19} ${y})`}>
              <rect width="19" height={h + 12} y="0" fill="url(#v-coin)" />
              <ellipse cx="9.500" cy="1" rx="8.600" ry="2.500" fill={GOLD.lit} stroke={GOLD.line} strokeWidth=".9" />
              <ellipse cx="9.500" cy="1" rx="5.200" ry="1.300" fill="none" stroke={GOLD.deep} strokeWidth=".7" />
            </g>
          </g>
        );
      })}
    </g>
  );
}

/**
 * A chest, its front cut open: what is left stands in it, what is spent is hatched. `mark`: where it would
 * be today if spent evenly. `open`: lid thrown back (something is over it). Under the pointer, it lifts a little.
 */
export function Chest({ level, over = false, mark, open = false, seed = 1, className = "", children }: { level: number; over?: boolean; mark?: number; open?: boolean; seed?: number; className?: string; children?: ReactNode }) {
  return (
    <svg viewBox="0 0 200 152" className={`v-chest ${open ? "is-open" : ""} ${over ? "is-over" : ""} ${className}`} aria-hidden="true" focusable="false">
      {/* its shadow on the shelf, and the light inside */}
      <ellipse cx="100" cy="147" rx="96" ry="4.500" fill="#000" opacity=".45" />
      <path d="M14 60V38H186V60Z" fill="#0b0806" />
      <path className="v-chest-glow" d="M16 60 4 4H196L184 60Z" fill="url(#v-glow)" />
      <g className="v-chest-lid">
        <path d="M8 59V39C8 20 24 13 42 13H158C176 13 192 20 192 39V59Z" fill="url(#v-grain)" stroke={WOOD.line} strokeWidth="2" />
        <path d="M12 38C13 23 26 17 42 17H158" fill="none" stroke={WOOD.lit} strokeWidth="1.500" />
        <path d="M118 13H158C176 13 192 20 192 39V59H118Z" fill="url(#v-shade)" />
        <path d="M6 52H194V60H6Z" fill="url(#v-iron)" stroke="#111" strokeWidth="1.200" />
        <path d="M7 53H193" stroke={IRON.lit} strokeWidth=".9" />
        {[34, 154].map((x) => (
          <g key={x}>
            <path d={`M${x} 13.500h12V59h-12Z`} fill="url(#v-iron)" stroke="#111" strokeWidth="1.200" />
            <path d={`M${x + 1} 14V58`} stroke={IRON.lit} strokeWidth=".8" />
            <Rivet x={x + 6} y={22} />
            <Rivet x={x + 6} y={42} />
          </g>
        ))}
      </g>
      <path d="M10 60H190V146H10Z" fill="url(#v-grain)" stroke={WOOD.line} strokeWidth="2" />
      <path d="M11 62H189" stroke={WOOD.lit} strokeWidth="1.200" />
      {/* the window cut in its front */}
      <path d="M23 70H177V135H23Z" fill="#0c0a0a" />
      <svg x="24" y="71" width="152" height="63" viewBox="0 0 152 63" overflow="hidden">
        <rect width="152" height="63" fill="url(#v-gone)" />
        <Coins x={0} y={0} w={152} h={63} level={over ? 0 : level} seed={seed} />
        {children}
      </svg>
      <path d="M23 70H177V135H23Z" fill="none" stroke="url(#v-iron)" strokeWidth="5" />
      <path d="M20.500 67.500H179.500V137.500H20.500Z" fill="none" stroke="#111" strokeWidth="1" />
      <path d="M21.500 68.500H178.500" stroke={IRON.lit} strokeWidth=".9" />
      {[21, 100, 179].flatMap((x) => [68.500, 136.500].map((y) => (x === 100 && y < 70 ? null : <Rivet key={`${x}${y}`} x={x} y={y} />)))}
      {/* the lock */}
      <g className="v-chest-lock">
        <path d="M88 52h24v17l-12 8-12-8Z" fill="#a58a5c" stroke="#211809" strokeWidth="1.300" />
        <path d="M89.500 53.500h21" stroke="#f0dcae" strokeWidth="1" />
        <circle cx="100" cy="61" r="2.700" fill="#120d06" />
        <path d="M100 62v7" stroke="#120d06" strokeWidth="2" />
      </g>
      {mark !== undefined && !over && (
        <g className="v-chest-mark" style={{ transform: `translateY(${(71 + (1 - mark) * 63).toFixed(1)}px)` }}>
          <path d="M20 0H180" stroke="rgb(var(--crimson-500))" strokeWidth="1.600" strokeDasharray="3 4" />
          <path d="M8 -5 18 0 8 5Z" fill="rgb(var(--crimson-500))" stroke="#111" strokeWidth=".8" />
        </g>
      )}
      {over && (
        <g>
          <path d="M7 128 193 76V96L7 148Z" fill="rgb(var(--crimson-600))" stroke="#2a0710" strokeWidth="1.400" />
          <path d="M8 132 192 80.500" stroke="rgb(var(--crimson-400))" strokeWidth="1.200" />
          <circle cx="100" cy="112" r="15" fill="rgb(var(--crimson-500))" stroke="#2a0710" strokeWidth="1.600" />
          <path d="M94 106l12 12M106 106l-12 12" stroke="#2a0710" strokeWidth="2.600" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/** One coin, seen from the front. `face`: what is struck on it. */
export function Coin({ size = 28, face = "€", className = "", style }: { size?: number; face?: string; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} style={style} aria-hidden="true" focusable="false">
      <circle cx="20" cy="21.500" r="17.500" fill={GOLD.line} />
      <circle cx="20" cy="19.500" r="17.500" fill={GOLD.mid} stroke={GOLD.line} strokeWidth="1.200" />
      <circle cx="20" cy="19.500" r="14" fill="none" stroke={GOLD.deep} strokeWidth="1.200" strokeDasharray="1.500 1.700" />
      <path d="M7.500 14A14 14 0 0 1 27 6.500" fill="none" stroke={GOLD.lit} strokeWidth="2" strokeLinecap="round" />
      <text x="20" y="26" textAnchor="middle" fontSize="17" fontWeight="800" fill={GOLD.line} style={{ fontFamily: "Archivo" }}>
        {face}
      </text>
    </svg>
  );
}

/** A pile of coins seen from the side, `level` of `h` high; what is missing up to 1 is only traced. */
export function Pile({ level, h = 96, seed = 0, ghost = true, className = "" }: { level: number; h?: number; seed?: number; ghost?: boolean; className?: string }) {
  const l = Math.max(0, Math.min(1, level));
  const n = Math.round((l * h) / 6.4);
  return (
    <svg viewBox={`-12 ${-h - 6} 24 ${h + 9}`} className={`v-pile ${className}`} aria-hidden="true" focusable="false">
      {ghost && l < 0.97 && <rect x="-9.500" y={-h} width="19" height={h} fill="url(#v-gone)" stroke="#8f887b" strokeOpacity=".35" strokeWidth=".6" />}
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${(Math.sin((i + seed) * 2.3) * 0.9).toFixed(2)} ${(-i * 6.4 - 6.4).toFixed(1)})`}>
          <g className="v-pile-coin" style={{ animationDelay: `${Math.min(i, 14) * 14}ms` }}>
            <rect x="-9.500" width="19" height="6.400" rx="1.800" fill={GOLD.mid} stroke={GOLD.line} strokeWidth="1" />
            <path d="M-8 1.500h5" stroke={GOLD.lit} strokeWidth="1.300" />
            <path d="M-1 1.600v3.300M1.600 1.600v3.300M4.200 1.600v3.300M6.800 1.600v3.300" stroke={GOLD.deep} strokeWidth=".9" />
          </g>
        </g>
      ))}
      {n > 0 && <ellipse cx={(Math.sin((n - 1 + seed) * 2.3) * 0.9).toFixed(2)} cy={-n * 6.4 + 0.6} rx="9.200" ry="2.300" fill={GOLD.lit} stroke={GOLD.line} strokeWidth=".9" />}
      {n === 0 && l > 0 && <ellipse cy="-2" rx="9" ry="2.200" fill={GOLD.mid} stroke={GOLD.line} strokeWidth=".9" />}
    </svg>
  );
}

/** A leather purse: what is not promised to anything yet. */
export function Purse({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 90 92" className={`v-purse ${className}`} aria-hidden="true" focusable="false">
      <ellipse cx="45" cy="87" rx="38" ry="4" fill="#000" opacity=".45" />
      <path d="M32 24C10 38 4 62 12 78 18 88 72 88 78 78 86 62 80 38 58 24Z" fill="#6b4632" stroke="#1b100a" strokeWidth="2" />
      <path d="M50 26C70 40 76 62 70 78 66 84 58 86 48 86 62 70 60 44 50 26Z" fill="url(#v-shade)" />
      <path d="M31 26C14 40 9 58 14 74" fill="none" stroke="#b98a66" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M30 24C24 12 28 6 34 10 38 3 45 3 47 9 53 3 60 6 61 11 66 10 66 18 60 24Z" fill="#7d553c" stroke="#1b100a" strokeWidth="1.800" />
      <path d="M28 25C38 30 52 30 62 25" fill="none" stroke="#e2cd9f" strokeWidth="3.600" strokeLinecap="round" />
      <path d="M60 27c8 4 8 12 5 18M58 28c2 8 0 14-4 18" fill="none" stroke="#e2cd9f" strokeWidth="2" strokeLinecap="round" />
      <path d="M38 50l7 7 7-7M38 62l7 7 7-7" fill="none" stroke="#3a2318" strokeWidth="1.800" />
    </svg>
  );
}

/**
 * The scale. It leans to the heavier side, `lean` from -1 (left) to 1 (right). Pans carry what is given.
 * Its beam moves only when the figures do.
 */
export function Scale({ lean, left, right, className = "" }: { lean: number; left: number; right: number; className?: string }) {
  const a = Math.max(-1, Math.min(1, lean)) * 9;
  const heap = (v: number, s: number) => {
    const n = Math.min(21, Math.max(v > 0 ? 1 : 0, Math.round(v * 21)));
    const rows = [6, 5, 4, 3, 2, 1];
    const out: ReactNode[] = [];
    let k = 0;
    rows.forEach((count, y) => {
      for (let i = 0; i < count && k < n; i++, k++) out.push(<ellipse key={k} cx={(i - (count - 1) / 2) * 13 + Math.sin(k * 3 + s) * 1.500} cy={-4 - y * 7} rx="8" ry="4.200" fill={k % 3 ? GOLD.mid : GOLD.lit} stroke={GOLD.line} strokeWidth="1" />);
    });
    return out;
  };
  const Pan = ({ x, v }: { x: number; v: number }) => (
    <g transform={`translate(${x} 0)`}>
      <g className="v-scale-pan" style={{ transform: `rotate(${-a}deg)` }}>
        <path d="M0 0-46 92M0 0 46 92M0 0V88" stroke="#c9b27c" strokeWidth="1.300" fill="none" />
        <g transform="translate(0 90)">{heap(v, x)}</g>
        <path d="M-54 90H54C46 114 24 118 0 118S-46 114-54 90Z" fill="#a58a5c" stroke="#211809" strokeWidth="1.800" />
        <path d="M8 92H50C44 110 26 115 6 116Z" fill="url(#v-shade)" />
        <path d="M-52 92H52" stroke="#f0dcae" strokeWidth="1.500" />
        <circle r="4" fill="#e2cd9f" stroke="#211809" strokeWidth="1.200" />
      </g>
    </g>
  );
  return (
    <svg viewBox="0 0 440 262" className={`v-scale ${className}`} aria-hidden="true" focusable="false">
      <ellipse cx="220" cy="254" rx="88" ry="6" fill="#000" opacity=".4" />
      <path d="M150 252h140l-10-14h-22c-20 0-28-10-30-26V60h-16v152c-2 16-10 26-30 26h-22Z" fill="#a58a5c" stroke="#211809" strokeWidth="2" />
      <path d="M221 62v150c2 16 12 26 34 28h22l7 10h-62Z" fill="url(#v-shade)" />
      <path d="M213.500 64V210" stroke="#f0dcae" strokeWidth="1.600" />
      <path d="M196 36a24 24 0 0 1 48 0" fill="none" stroke="#c9b27c" strokeWidth="1.400" />
      {[-9, -4.500, 0, 4.500, 9].map((d) => (
        <path key={d} d="M220 5v7" stroke="#c9b27c" strokeWidth="1.300" transform={`rotate(${d * 3} 220 44)`} />
      ))}
      <g transform="translate(220 44)">
        <g className="v-scale-beam" style={{ transform: `rotate(${a}deg)` }}>
          <path d="M-150-3C-100-9-40-10 0-13 40-10 100-9 150-3V3C100 3 40 6 0 9-40 6-100 3-150 3Z" fill="#a58a5c" stroke="#211809" strokeWidth="1.800" />
          <path d="M-146-2.500C-100-7-40-8 0-11 40-8 100-7 146-2.500" fill="none" stroke="#f0dcae" strokeWidth="1.300" />
          <path d="M-2.500-12 0-38 2.500-12Z" fill="rgb(var(--crimson-500))" stroke="#211809" strokeWidth="1" />
          <Pan x={-150} v={left} />
          <Pan x={150} v={right} />
        </g>
        <circle r="8" fill="#e2cd9f" stroke="#211809" strokeWidth="1.600" />
        <circle r="2.500" fill="#211809" />
      </g>
    </svg>
  );
}
