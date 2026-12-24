import type { CSSProperties } from "react";
import "./lab.css";

/** A brass cursor on a graduated rule; `onCommit` when the hand lets go. `notches`: the places it can take, when they can be counted. */
export function Slider({ min, max, step, value, label, onChange, onCommit, text }: { min: number; max: number; step: number; value: number; label: string; onChange: (n: number) => void; onCommit?: (n: number) => void; text?: string }) {
  const p = ((value - min) / (max - min || 1)) * 100;
  const n = Math.round((max - min) / step);
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={text}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
      onKeyUp={(e) => onCommit?.(Number(e.currentTarget.value))}
      style={{ "--p": `${p}%`, "--n": n > 1 && n <= 40 ? n : 20 } as CSSProperties}
      className="lab-rule"
    />
  );
}
