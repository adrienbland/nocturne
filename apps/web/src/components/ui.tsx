import type { RpgStat } from "@nocturne/shared";
import type { ReactNode } from "react";
import { useT } from "../i18n";
import { StatGlyph } from "./StatGlyph";

export const STATS: RpgStat[] = ["arcana", "forge", "dominion", "vitality"];

export function PageHeader({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <header className="mb-8 md:mb-10">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="display text-[clamp(2.4rem,6vw,4.25rem)]">{title}</h1>
        {action}
      </div>
      {lead && <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ivory-400">{lead}</p>}
    </header>
  );
}

/** Tabs of a page, scrollable on a phone. */
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <nav className="scrollbar-none mb-6 flex gap-1 overflow-x-auto border-b border-ink-800" aria-label={label}>
      {options.map(([id, text]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          aria-current={id === value ? "page" : undefined}
          className={`-mb-px h-11 shrink-0 border-b-2 px-3 text-sm transition-colors ${id === value ? "border-crimson-500 text-ivory-50" : "border-transparent text-ivory-400 hover:text-ivory-100"}`}
        >
          {text}
        </button>
      ))}
    </nav>
  );
}

/** Small section heading inside a page or panel. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="title text-[17px] text-ivory-100">{children}</h2>
      {action}
    </div>
  );
}

export function StatPicker({ value, onChange }: { value: RpgStat; onChange: (s: RpgStat) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("focus.chooseStat")} className="grid grid-cols-4 gap-1.5">
      {STATS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          title={t(`stat.${s}.hint`)}
          onClick={() => onChange(s)}
          className={`flex h-16 flex-col items-center justify-center gap-1.5 rounded-lg border px-1 text-[11px] transition-colors sm:text-xs ${
            value === s ? "border-crimson-500 bg-crimson-950 text-ivory-100" : "border-ink-600 text-ivory-400 hover:border-ivory-500"
          }`}
        >
          <StatGlyph stat={s} className="size-[18px]" />
          <span className="max-w-full truncate">{t(`stat.${s}`)}</span>
        </button>
      ))}
    </div>
  );
}

export function PrioritySelect({ value, onChange }: { value: number; onChange: (p: number) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("contracts.priority")} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={value === p}
          onClick={() => onChange(p)}
          className={`num h-9 w-10 rounded-md border text-sm transition-colors ${
            value === p ? "border-crimson-500 bg-crimson-500 text-white" : "border-ink-600 text-ivory-400 hover:border-ivory-500"
          }`}
        >
          P{p}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-ivory-200">
        {label}
        {hint && <span className="ml-1.5 text-ivory-500">({hint})</span>}
      </span>
      {children}
    </label>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-600 px-5 py-8 text-center">
      <p className="mx-auto max-w-sm text-sm leading-relaxed text-ivory-400">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-crimson-700 bg-crimson-950/50 px-4 py-3 text-sm">
      <span>{t("common.error")}</span>
      <button className="pill-line h-8" onClick={onRetry}>{t("common.retry")}</button>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-ink-800/70 ${className}`} />;
}

export function PlusIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}
