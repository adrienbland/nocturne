import { useState } from "react";
import { sfx } from "../lib/sound";

/** The seal itself, for tallies and marks (no interaction). */
export function SealMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M16 1.5c2 0 2.6 1.6 4.4 2.1 1.9.5 3.3-.6 4.9.5 1.6 1.2 1.1 2.9 2 4.6.9 1.6 2.6 2.1 2.8 4 .2 2-1.3 2.8-1.6 4.7-.3 1.9.8 3.3-.2 5-1 1.700-2.800 1.500-4.300 2.700-1.500 1.200-1.700 3-3.600 3.600-1.900.6-3.100-.7-5.100-.7s-3.100 1.300-5.100.7c-1.900-.6-2.100-2.400-3.600-3.600-1.500-1.200-3.300-1-4.300-2.700-1-1.700.1-3.100-.2-5-.3-1.900-1.800-2.700-1.600-4.700.2-1.900 1.900-2.400 2.800-4 .9-1.700.4-3.400 2-4.600 1.600-1.100 3 0 4.900-.5C13.400 3.100 14 1.500 16 1.500Z"
        fill="#B01E32"
      />
      <circle cx="16" cy="16" r="9.5" fill="#D7263D" stroke="#7C1423" strokeWidth="1" />
      <path d="M8.600 12.700A8.200 8.200 0 0 1 20 8.900" fill="none" stroke="#F59AA6" strokeWidth="1" strokeLinecap="round" opacity=".7" />
      <path d="M11.500 16.400l3 3 6-6.400" fill="none" stroke="#F7F3EC" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Checkbox drawn as a wax seal: an empty ring when open, a crimson seal stamped in when done. */
export function WaxSeal({ checked, onToggle, label, disabled, size = "md" }: { checked: boolean; onToggle: () => void; label: string; disabled?: boolean; size?: "sm" | "md" }) {
  const [justStamped, setJustStamped] = useState(false);
  const dim = size === "sm" ? "size-6" : "size-7";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => {
        if (!checked) {
          setJustStamped(true);
          navigator.vibrate?.(8);
          sfx.seal();
        }
        onToggle();
      }}
      className="group/seal relative -m-2 grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-60"
    >
      {justStamped && checked && <span className={`absolute ${dim} animate-ripple rounded-full border-2 border-crimson-500`} aria-hidden="true" />}
      {checked ? (
        <span className={`${dim} ${justStamped ? "animate-stamp" : "-rotate-[10deg]"}`} onAnimationEnd={() => setTimeout(() => setJustStamped(false), 120)}>
          <SealMark className="size-full" />
        </span>
      ) : (
        <span className={`grid ${dim} place-items-center rounded-full bg-black/20 shadow-[inset_0_1px_2px_rgb(0_0_0/.6),inset_0_0_0_1.5px_#54545c] transition-shadow duration-150 group-hover/seal:shadow-[inset_0_1px_2px_rgb(0_0_0/.6),inset_0_0_0_1.5px_#D7263D] group-active/seal:scale-90`}>
          <span className="size-2.5 scale-50 rounded-full bg-crimson-500 opacity-0 transition-[opacity,transform] duration-150 group-hover/seal:scale-100 group-hover/seal:opacity-80" />
        </span>
      )}
    </button>
  );
}
