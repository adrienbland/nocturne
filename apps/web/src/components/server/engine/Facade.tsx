import { useEffect, useRef, useState } from "react";
import { BRASS, IRON } from "./pieces";

/** How often each app was opened from this device: the first ones get the ground floor and a number key. */
const KEY = "nocturne.apps-opened";
const read = (): Record<string, number> => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, number>) ?? {};
  } catch {
    return {};
  }
};
export function useOpened() {
  const [n, setN] = useState(read);
  const mark = (id: string) => {
    // Yesterday's habits fade: at a hundred, everything is halved.
    const next = { ...read(), [id]: (read()[id] ?? 0) + 1 };
    if (next[id]! > 100) for (const k of Object.keys(next)) next[k] = Math.floor(next[k]! / 2);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* a full storage only costs the order */
    }
    setN(next);
  };
  return { opened: n, mark };
}

/** The keys 1 to 9 of the page, when one is not writing. */
export function useDigits(run: (n: number) => void) {
  const now = useRef(run);
  now.current = run;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || el?.closest("input,textarea,select,[contenteditable],[role=dialog]") || document.querySelector("[role=dialog]")) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      if (n) now.current(Number(n));
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
}

const HOLE = "M18 146V66C18 38 38 20 60 8 82 20 102 38 102 66V146Z";
/** A window of the tower. Lit when the app answers; its iron shutter down, a red lamp above, when it does not. */
export function WindowArt({ on }: { on: boolean | null }) {
  return (
    <svg viewBox="0 0 120 160" className="e-win night" data-on={on === false ? "no" : "yes"} aria-hidden="true">
      <path d="M8 152V66C8 32 34 10 60-3 86 10 112 32 112 66V152Z" transform="translate(0 3)" fill="#3b3a42" stroke="#0c0b0d" strokeWidth="2.600" />
      <path d="M8 126H18M8 100H18M8 76H18M102 126H112M102 100H112M102 76H112M17 42 27 47M34 20 42 29M103 42 93 47M86 20 78 29" stroke="#0c0b0d" strokeWidth="2" />
      <path d={HOLE} fill={on === false ? "#141218" : "#4c2d16"} />
      <path className="e-win-light" d={HOLE} fill="url(#e-window)" />
      <path d="M60 8V146M18 72H102" stroke="#17120e" strokeWidth="3" opacity=".55" />
      {on === false && (
        <g>
          <path d={HOLE} fill="url(#e-iron)" />
          <path d="M20 58H100M18 78H102M18 98H102M18 118H102M18 136H102" stroke={IRON.line} strokeWidth="2.600" />
          <circle cx="60" cy="38" r="20" fill="url(#e-alarm)" />
          <circle cx="60" cy="38" r="5.500" fill="#ff6675" stroke="#2a0710" strokeWidth="2" />
        </g>
      )}
      <path d={HOLE} fill="none" stroke="#0c0b0d" strokeWidth="3" />
      <path d="M2 146H118V158H2Z" fill="#54525b" stroke="#0c0b0d" strokeWidth="2.600" />
    </svg>
  );
}

/** A lever on its plate: up it runs, down it rests. Pulled, it falls with its weight. */
export function Lever({ checked, onChange, label, disabled, tone = "red" }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean; tone?: "red" | "brass" }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} className="e-lever night">
      <svg viewBox="0 0 56 84" aria-hidden="true">
        <rect x="6" y="6" width="44" height="72" rx="6" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="2.600" />
        <path d="M9 9H47" stroke={IRON.lit} strokeWidth="1.400" opacity=".7" />
        <rect x="24" y="16" width="8" height="52" rx="4" fill="#0c0b0d" />
        <circle cx="13" cy="13" r="2" fill={IRON.lit} />
        <circle cx="43" cy="13" r="2" fill={IRON.lit} />
        <circle cx="13" cy="71" r="2" fill={IRON.lit} />
        <circle cx="43" cy="71" r="2" fill={IRON.lit} />
        <circle className="e-lever-lamp" cx="43" cy="42" r="3.600" fill="#8fe0b0" stroke="#0c0b0d" strokeWidth="1.600" />
        <g className="e-lever-arm">
          <path d="M28 42V20" stroke="#0c0b0d" strokeWidth="9" strokeLinecap="round" />
          <path d="M28 42V20" stroke={IRON.lit} strokeWidth="5" strokeLinecap="round" />
          <rect x="15" y="10" width="26" height="13" rx="6" fill={tone === "red" ? "url(#e-red)" : "url(#e-brass)"} stroke={tone === "red" ? "#2a0710" : BRASS.line} strokeWidth="2.400" />
        </g>
        <circle cx="28" cy="42" r="6" fill={IRON.mid} stroke={IRON.line} strokeWidth="2.400" />
      </svg>
    </button>
  );
}

/** What Git says and what runs: two wheels that hold each other, or not. */
const TEETH = (cx: number, cy: number, r: number, n: number, turn = 0) =>
  Array.from({ length: n }, (_, i) => {
    const a = (k: number) => ((i + k) / n) * 2 * Math.PI + turn;
    const p = (rr: number, k: number) => `${(cx + rr * Math.cos(a(k))).toFixed(1)} ${(cy + rr * Math.sin(a(k))).toFixed(1)}`;
    return `${i ? "L" : "M"}${p(r, 0)}L${p(r + 6, 0.12)}L${p(r + 6, 0.38)}L${p(r, 0.5)}`;
  }).join("") + "Z";
const ONE = TEETH(28, 40, 19, 10);
const TWO = TEETH(72, 40, 14, 8, 0.24);
export function Mesh({ state }: { state: "synced" | "drift" | "extra" | "off" | "error" }) {
  const still = state === "off";
  return (
    <svg viewBox="0 0 100 80" className="e-mesh night" data-state={state} aria-hidden="true">
      <path d={ONE} fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="2.400" strokeLinejoin="round" />
      <circle cx="28" cy="40" r="6" fill="#17120e" stroke={BRASS.lit} strokeWidth="1.800" />
      <g className="e-mesh-two">
        <path d={TWO} fill={still ? "url(#e-empty)" : state === "error" ? "url(#e-red)" : "url(#e-iron)"} stroke={still ? "#8b888f" : "#0c0b0d"} strokeWidth="2.200" strokeLinejoin="round" strokeDasharray={still ? "4 3" : undefined} />
        <circle cx="72" cy="40" r="4.500" fill="#17120e" stroke={still ? "#8b888f" : IRON.lit} strokeWidth="1.600" />
      </g>
      {(state === "drift" || state === "extra") && <path d="M52 14 60 27H44Z" fill="#f0a03a" stroke="#2a1605" strokeWidth="2.200" strokeLinejoin="round" />}
    </svg>
  );
}

/** A bucket of the store: the water is what it holds, its rim what it may hold. */
export function Pail({ id, level, bound, sealed }: { id: string; level: number; bound: boolean; sealed: boolean }) {
  const top = 134 - 100 * Math.max(level > 0 ? 0.04 : 0, Math.min(1, level));
  const clip = `e-pail-${id.slice(0, 12)}`;
  const body = "M18 30H122L110 138H30Z";
  return (
    <svg viewBox="0 0 140 150" className="e-pail night" aria-hidden="true">
      <clipPath id={clip}>
        <path d={body} />
      </clipPath>
      <path className="e-pail-arc" d="M20 32C24-14 116-14 120 32" fill="none" stroke="#0c0b0d" strokeWidth="8" />
      <path className="e-pail-arc" d="M20 32C24-14 116-14 120 32" fill="none" stroke={IRON.lit} strokeWidth="4" />
      <g clipPath={`url(#${clip})`}>
        <rect width="140" height="150" fill="#2a1a10" />
        <g className="e-pail-water" style={{ transform: `translateY(${top}px)` }}>
          <rect x="0" y="0" width="140" height="140" fill="url(#e-water)" />
          <path className="e-pail-wave" d="M-20 1c12-5 24 5 36 0s24 5 36 0 24 5 36 0 24 5 36 0 24 5 36 0" fill="none" stroke="#d8f0f5" strokeWidth="3" />
        </g>
        <path d="M42 24 48 144M66 24 67 144M94 24 90 144" stroke="#160d06" strokeWidth="2" opacity=".55" />
        <path d="M16 24 28 144H48L38 24Z" fill="#fff" opacity=".07" />
      </g>
      <path d={body} fill="none" stroke="#0c0b0d" strokeWidth="4" strokeLinejoin="round" />
      <path d="M20.500 52H119.500M28 118H112" stroke="#0c0b0d" strokeWidth="11" />
      <path d="M21 52H119M28.500 118H111.500" stroke={bound ? BRASS.mid : IRON.mid} strokeWidth="6.500" />
      {sealed && (
        <g>
          <circle cx="70" cy="86" r="15" fill="url(#e-red)" stroke="#2a0710" strokeWidth="2.400" />
          <path d="M70 77 76 80V87C76 92 73 94 70 96 67 94 64 92 64 87V80Z" fill="none" stroke="#ffd9d9" strokeWidth="2" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
}
