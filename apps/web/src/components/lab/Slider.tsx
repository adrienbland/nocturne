/** A slider with a filled track; `onCommit` when the hand lets go. */
export function Slider({ min, max, step, value, label, onChange, onCommit }: { min: number; max: number; step: number; value: number; label: string; onChange: (n: number) => void; onCommit?: (n: number) => void }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit?.(Number(e.currentTarget.value))}
      onKeyUp={(e) => onCommit?.(Number(e.currentTarget.value))}
      style={{ background: `linear-gradient(90deg,#CFC9BE ${p}%,#3F3F46 ${p}%) center/100% 3px no-repeat` }}
      className="my-1 block h-8 w-full cursor-pointer appearance-none rounded-full [&::-moz-range-thumb]:size-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ivory-50 [&::-webkit-slider-thumb]:size-[18px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-ivory-50 [&::-webkit-slider-thumb]:shadow-[0_2px_0_#000]"
    />
  );
}
