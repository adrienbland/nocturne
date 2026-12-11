import { useState } from "react";
import { sfx } from "../lib/sound";

/**
 * Checkbox drawn as a wax seal: an empty ring when open, a crimson seal stamped in when done.
 */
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
          sfx.seal();
        }
        onToggle();
      }}
      className="group relative -m-2 grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-40"
    >
      <span className={`grid ${dim} place-items-center rounded-full transition-colors ${checked ? "" : "border-[1.5px] border-ink-600 group-hover:border-crimson-500"}`}>
      {checked ? (
        <svg viewBox="0 0 32 32" className={`${dim} ${justStamped ? "animate-stamp" : "-rotate-[10deg]"}`} onAnimationEnd={() => setJustStamped(false)} aria-hidden="true">
          <path
            d="M16 1.5c2 0 2.6 1.6 4.4 2.1 1.9.5 3.3-.6 4.9.5 1.6 1.2 1.1 2.9 2 4.6.9 1.6 2.6 2.1 2.8 4 .2 2-1.3 2.8-1.6 4.7-.3 1.9.8 3.3-.2 5-1 1.7-2.8 1.5-4.3 2.7-1.5 1.2-1.7 3-3.6 3.6-1.9.6-3.1-.7-5.1-.7s-3.1 1.3-5.1.7c-1.9-.6-2.1-2.4-3.6-3.6-1.5-1.2-3.3-1-4.3-2.7-1-1.7.1-3.1-.2-5-.3-1.9-1.8-2.7-1.6-4.7.2-1.9 1.9-2.4 2.8-4 .9-1.7.4-3.4 2-4.6 1.6-1.1 3-.0 4.9-.5C13.4 3.1 14 1.5 16 1.5Z"
            fill="#B01E32"
          />
          <circle cx="16" cy="16" r="9.5" fill="#D7263D" stroke="#8C1828" strokeWidth="1" />
          <path d="M11.5 16.4l3 3 6-6.4" fill="none" stroke="#F7F3EC" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <span className="size-2 rounded-full bg-crimson-500 opacity-0 transition-opacity group-hover:opacity-60" />
      )}
      </span>
    </button>
  );
}
