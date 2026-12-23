import type { RpgStat } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { sfx, sound } from "../lib/sound";
import { useLife } from "./realm/alive";
import { center, tell } from "./realm/moments";

const EDGE =
  "M16 1.5c2 0 2.6 1.6 4.4 2.1 1.9.5 3.3-.6 4.9.5 1.6 1.2 1.1 2.9 2 4.6.9 1.6 2.6 2.1 2.8 4 .2 2-1.3 2.8-1.6 4.7-.3 1.9.8 3.3-.2 5-1 1.700-2.800 1.500-4.300 2.700-1.500 1.200-1.700 3-3.600 3.600-1.900.6-3.100-.7-5.100-.7s-3.100 1.300-5.100.7c-1.900-.6-2.100-2.400-3.600-3.600-1.500-1.200-3.300-1-4.300-2.700-1-1.700.1-3.100-.2-5-.3-1.900-1.800-2.700-1.600-4.700.2-1.900 1.900-2.400 2.800-4 .9-1.700.4-3.400 2-4.600 1.600-1.100 3 0 4.900-.5C13.400 3.100 14 1.500 16 1.500Z";

/** The seal itself, for tallies and marks (no interaction). */
export function SealMark({ className = "size-7", hot = false }: { className?: string; hot?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={`${className} ${hot ? "overflow-visible" : ""}`} aria-hidden="true">
      {/* what ran over the edge before it set */}
      {hot && <path className="wax-drip" d="M20.500 26c0 3 .2 5.200.2 6.600 0 1.500 1.100 2.100 1.100 3.500a1.900 1.900 0 0 1-3.800 0c0-1.400.7-2 .7-3.500 0-1.400-.2-3.600-.2-6.600Z" fill="#B01E32" />}
      <path d={EDGE} fill="#B01E32" />
      <circle cx="16" cy="16" r="9.500" fill="#D7263D" stroke="#7C1423" strokeWidth="1" />
      <path d="M8.600 12.700A8.200 8.200 0 0 1 20 8.900" fill="none" stroke="#F59AA6" strokeWidth="1" strokeLinecap="round" opacity=".7" />
      {hot && (
        // Still liquid: brighter, with the light of the candle in it; it goes as it cools.
        <g className="wax-hot">
          <path d={EDGE} fill="#EF5A4A" />
          <circle cx="16" cy="16" r="9.500" fill="#FF7A5C" stroke="#D7263D" strokeWidth="1.400" />
          <path d="M7.200 14.500A9 9 0 0 1 14.500 7.200M21.500 24.300a9 9 0 0 0 3.300-4.600" fill="none" stroke="#FFE2BF" strokeWidth="1.900" strokeLinecap="round" />
          <path d="M4.600 11.500c.6-1.800 2-2.300 2.700-3.700" fill="none" stroke="#FFE2BF" strokeWidth="1.200" strokeLinecap="round" />
        </g>
      )}
      <path d="M11.500 16.400l3 3 6-6.400" fill="none" stroke="#F7F3EC" strokeWidth="2.200" strokeLinecap="round" strokeLinejoin="round" />
      {hot && (
        <g fill="none" stroke="#CFC9BE" strokeLinecap="round" strokeWidth=".9">
          <path className="wax-wisp" pathLength={1} d="M14 5c-3-3.500 2.500-5.500.4-9.500s1.800-5.200.2-9" />
          <path className="wax-wisp wax-wisp-2" pathLength={1} d="M18.500 6c2.600-3-1.800-4.800.3-8.200s-1-4.300.4-6.600" />
        </g>
      )}
    </svg>
  );
}

/** A seal still hot whose row went to another list: the one that appears there takes it over. */
let moved = { label: "", when: -1e9 };

/**
 * Checkbox drawn as a wax seal: an empty ring when open, a crimson seal stamped in when done, which
 * then cools. It tells the realm about it: `stat` lets the spell start before the server answers.
 */
export function WaxSeal({ checked, onToggle, label, disabled, size = "md", stat }: { checked: boolean; onToggle: () => void; label: string; disabled?: boolean; size?: "sm" | "md"; stat?: RpgStat }) {
  const [fresh, setFresh] = useState(false);
  const alive = useLife();
  const cooling = useRef(0);
  const heat = () => {
    clearTimeout(cooling.current);
    setFresh(true);
    cooling.current = window.setTimeout(() => ((cooling.current = 0), setFresh(false)), 4200);
  };
  useEffect(() => {
    if (checked && moved.label === label && performance.now() - moved.when < 400) ((moved.when = -1e9), heat());
    return () => {
      if (!cooling.current) return;
      clearTimeout(cooling.current);
      moved = { label, when: performance.now() };
    };
  }, []);
  const dim = size === "sm" ? "size-6" : "size-7";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        if (!checked) {
          heat();
          navigator.vibrate?.(8);
          sfx.seal();
        } else {
          clearTimeout(cooling.current);
          cooling.current = 0;
          setFresh(false);
          sound.play("unseal");
        }
        onToggle();
        tell({ kind: "stamp", stat, at: center(e.currentTarget), undone: checked });
      }}
      className="group/seal relative -m-2 grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-60"
    >
      {fresh && checked && alive > 0 && <span className={`absolute ${dim} animate-ripple rounded-full border-2 border-crimson-500`} aria-hidden="true" />}
      {checked ? (
        <span className={`${dim} ${fresh && alive > 0 ? "animate-stamp" : "-rotate-[10deg]"}`}>
          <SealMark className="size-full" hot={fresh && alive > 0} />
        </span>
      ) : (
        <span className={`grid ${dim} place-items-center rounded-full bg-black/20 shadow-[inset_0_1px_2px_rgb(0_0_0/.6),inset_0_0_0_1.5px_#54545c] transition-shadow duration-150 group-hover/seal:shadow-[inset_0_1px_2px_rgb(0_0_0/.6),inset_0_0_0_1.5px_#D7263D] group-active/seal:scale-90`}>
          <span className="size-2.5 scale-50 rounded-full bg-crimson-500 opacity-0 transition-[opacity,transform] duration-150 group-hover/seal:scale-100 group-hover/seal:opacity-80" />
        </span>
      )}
    </button>
  );
}
