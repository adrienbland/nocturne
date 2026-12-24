import type { ReactNode } from "react";
import { SectionTitle, Segmented, SwitchRow } from "../ui";
import type { ParamDef } from "./sim/core";
import { Slider } from "./Slider";
import { useW } from "./words";
import { num } from "./worlds";

/** What one setting is called, what it does, and the names of its choices. */
export interface Naming {
  label: (id: string) => string;
  hint: (id: string) => string;
  option: (id: string, v: number) => string;
}
const digits = (p: ParamDef) => (p.step < 0.01 ? 3 : p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0);

/** What can be turned while it lives. A setting that was moved is marked, and goes back to its usual place in one press. */
export function Settings({
  title,
  lead,
  defs,
  naming,
  again,
  switches = [],
  shown,
  onSlide,
  onChange,
  children,
}: {
  title: string;
  lead?: string;
  defs: ParamDef[];
  naming: Naming;
  /** Said of a setting that needs a fresh start. */
  again: string;
  switches?: readonly string[];
  shown: Record<string, number>;
  /** While the hand moves a slider that needs a fresh start. */
  onSlide: (id: string, v: number) => void;
  onChange: (id: string, v: number, reset?: boolean) => void;
  children?: ReactNode;
}) {
  const { w } = useW();
  return (
    <section className="min-w-0">
      <SectionTitle>{title}</SectionTitle>
      {lead && <p className="-mt-2 mb-2 text-[13.5px] leading-relaxed text-ivory-400">{lead}</p>}
      <div className="sim-settings">
        {defs.map((p) => {
          const label = naming.label(p.id);
          const hint = `${naming.hint(p.id)}${p.reset ? ` (${again})` : ""}`;
          const v = shown[p.id] ?? p.value;
          const moved = v !== p.value;
          const back = moved && (
            <button type="button" className="sim-back" onClick={(e) => (e.preventDefault(), onChange(p.id, p.value, p.reset))} aria-label={w("set.back", { p: label })} title={w("set.usual", { v: p.choice ? naming.option(p.id, p.value) : num(p.value, digits(p)) })}>
              <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M7 4 3.500 7.500 7 11M4 7.500h7.500a4 4 0 0 1 0 8H8" />
              </svg>
            </button>
          );
          if (switches.includes(p.id)) return <SwitchRow key={p.id} label={label} hint={hint} checked={v > 0} onChange={(on) => onChange(p.id, on ? 1 : 0, p.reset)} />;
          if (p.choice)
            return (
              <div key={p.id} className="py-3" data-moved={moved || undefined}>
                <p className="mb-2 flex min-h-8 items-center justify-between gap-3 text-[15px] text-ivory-100">
                  {label}
                  {back}
                </p>
                <Segmented className="[&_button]:px-3" label={label} value={v} options={Array.from({ length: p.choice }, (_, i) => [p.min + i, naming.option(p.id, p.min + i)] as const)} onChange={(n) => onChange(p.id, n, p.reset)} />
                <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{hint}</p>
              </div>
            );
          return (
            <div key={p.id} className="py-2.5" data-moved={moved || undefined}>
              <p className="flex min-h-8 items-center justify-between gap-3 text-[15px] text-ivory-100">
                <span className="min-w-0">{label}</span>
                <span className="flex items-center gap-1">
                  {back}
                  <span className="sim-value num">{num(v, digits(p))}</span>
                </span>
              </p>
              <Slider min={p.min} max={p.max} step={p.step} value={v} label={label} onChange={(n) => (p.reset ? onSlide(p.id, n) : onChange(p.id, n))} onCommit={(n) => p.reset && onChange(p.id, n, true)} />
              <p className="text-[13px] leading-relaxed text-ivory-400">{hint}</p>
            </div>
          );
        })}
        {children}
      </div>
    </section>
  );
}

/** The number all the chance of a run comes from. */
export function Seed({ seed, label, hint, onSeed }: { seed: number; label: string; hint: string; onSeed: (n: number) => void }) {
  return (
    <label className="block py-3">
      <span className="flex items-center justify-between gap-3 text-[15px] text-ivory-100">
        {label}
        <input
          className="field num h-10 w-28 text-right"
          inputMode="numeric"
          key={seed}
          defaultValue={seed}
          onBlur={(e) => {
            const n = Math.max(1, Math.min(999999, Math.floor(Number(e.target.value)) || 1));
            e.target.value = String(n);
            if (n !== seed) onSeed(n);
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </span>
      <span className="mt-1.5 block text-[13px] leading-relaxed text-ivory-400">{hint}</span>
    </label>
  );
}
