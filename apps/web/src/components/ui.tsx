import type { RpgStat } from "@nocturne/shared";
import { Children, lazy, Suspense, useId, useLayoutEffect, useRef, type ComponentPropsWithoutRef, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../i18n";
import { reducedMotion } from "../lib/transition";
import { StatGlyph } from "./StatGlyph";

export { Sheet as Dialog } from "./Overlay";
export { Etching } from "./Etching";
export { PhaseDisc } from "./MoonRing";

export const STATS: RpgStat[] = ["arcana", "forge", "dominion", "vitality"];

export function PageHeader({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <header className="mb-8 grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 md:mb-12 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <h1 className={`display min-w-0 break-words ${title.length > 12 ? "text-[clamp(1.9rem,6vw,4.5rem)]" : "text-[clamp(2.4rem,6vw,4.5rem)]"}`}>{title}</h1>
      {lead && <p className="voice max-w-[46ch] text-[clamp(1.05rem,1.6vw,1.25rem)] text-ivory-300 lg:col-span-2 lg:row-start-2">{lead}</p>}
      {action && <div className="flex flex-wrap items-center gap-2 max-lg:mt-1 lg:col-start-2 lg:row-start-1 lg:pb-1.5">{action}</div>}
    </header>
  );
}

/** Tabs of a page, scrollable on a phone. */
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: (readonly [T, ReactNode])[]; onChange: (v: T) => void }) {
  const active = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = active.current;
    const strip = el?.parentElement;
    if (el && strip) strip.scrollLeft = el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2;
  }, [value]);
  return (
    <div className="mb-7 border-b border-ink-700/80">
      <nav className="scrollbar-none relative -mb-px flex gap-5 overflow-x-auto max-md:fade-x max-md:pr-9" aria-label={label}>
        {options.map(([id, text]) => {
          const on = id === value;
          return (
            <button
              key={id}
              ref={on ? active : undefined}
              onClick={() => onChange(id)}
              aria-current={on ? "page" : undefined}
              className={`group relative h-11 shrink-0 text-[15px] transition-colors ${on ? "font-semibold text-ivory-50" : "text-ivory-400 hover:text-ivory-100"}`}
            >
              {text}
              <span className={`absolute inset-x-0 bottom-0 h-[3px] origin-left transition-transform duration-200 ease-night ${on ? "bg-crimson-500" : "scale-x-0 bg-ink-600 group-hover:scale-x-100"}`} aria-hidden="true" />
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Small section heading inside a page or panel. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="title min-w-0 text-[19px] leading-snug text-ivory-50">{children}</h2>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** A block of a long form: its name and what it is for on the left, the controls on the right. */
export function Group({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-4 border-t border-ivory-100/[.09] py-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="title text-[19px] leading-snug text-ivory-50">{title}</h2>
        {lead && <p className="mt-1.5 max-w-[44ch] text-[13.5px] leading-relaxed text-ivory-400">{lead}</p>}
      </div>
      <div className="min-w-0 max-w-2xl">{children}</div>
    </section>
  );
}

/** Arrow keys inside a radio group: move to the next choice and take it. */
function arrows(e: KeyboardEvent<HTMLElement>) {
  const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  const list = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const next = list[(list.indexOf(document.activeElement as HTMLElement) + d + list.length) % list.length];
  next?.focus();
  next?.click();
}

/** Two to five exclusive choices; the chosen one is a plate of ivory that slides under the words. */
export function Segmented<T extends string | number>({ label, value, options, onChange, className = "" }: { label: string; value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLSpanElement>(null);
  const shown = useRef(false);
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current?.querySelector<HTMLElement>('[aria-checked="true"]');
      const p = plate.current;
      if (!p) return;
      p.style.opacity = el ? "1" : "0";
      if (!el) return;
      p.style.transition = shown.current ? "" : "none";
      p.style.width = `${el.offsetWidth}px`;
      p.style.transform = `translateX(${el.offsetLeft}px)`;
      shown.current = true;
    };
    place();
    const o = new ResizeObserver(place);
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, [value, options.length]);
  return (
    <div ref={box} role="radiogroup" aria-label={label} onKeyDown={arrows} className={`panel-quiet inline-flex max-w-full rounded-full ${className}`}>
      <span ref={plate} className="absolute inset-y-0 left-0 rounded-full bg-ivory-100 transition-[transform,width] duration-200 ease-night" aria-hidden="true" />
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={id === value}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
          className={`relative h-10 min-w-10 flex-auto whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors duration-200 md:h-9 ${id === value ? "text-ink-950" : "text-ivory-400 hover:text-ivory-100"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** On or off: a new moon that turns full. */
export function Switch({ checked, onChange, label, id, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group/sw relative grid h-10 w-14 shrink-0 place-items-center disabled:opacity-40"
    >
      <span className={`relative h-7 w-[3.25rem] rounded-full transition-colors duration-200 ${checked ? "bg-crimson-500 shadow-[inset_0_1px_3px_rgb(0_0_0/.35)]" : "bg-black/40 shadow-[inset_0_1px_3px_rgb(0_0_0/.7),inset_0_0_0_1px_#3F3F46] group-hover/sw:bg-black/20"}`}>
        <span
          className={`absolute left-1 top-1 size-5 overflow-hidden rounded-full bg-ivory-100 transition-transform duration-200 ease-night group-active/sw:scale-90 ${checked ? "translate-x-6" : ""}`}
        >
          {/* The shadow of the night slides off the moon. */}
          <span className={`absolute inset-0 rounded-full bg-ink-700 transition-transform duration-300 ease-night ${checked ? "translate-x-[110%]" : "translate-x-[22%]"}`} />
        </span>
      </span>
    </button>
  );
}

/** A settings line: words on the left, switch on the right, all of it clickable. */
export function SwitchRow({ label, hint, checked, onChange, disabled }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="row flex min-h-14 items-center justify-between gap-5 py-2">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer py-1">
        <span className="block text-[15px] text-ivory-100">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] leading-relaxed text-ivory-400">{hint}</span>}
      </label>
      <Switch id={id} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/** One figure and what it counts. `etched`: not there yet. */
export function Stat({ value, unit, label, size = "md", tone, etched = false, className = "" }: { value: ReactNode; unit?: ReactNode; label?: ReactNode; size?: "sm" | "md" | "lg"; tone?: "late" | "good"; etched?: boolean; className?: string }) {
  const big = { sm: "text-[1.75rem]", md: "text-[2.6rem]", lg: "text-[clamp(3.4rem,7vw,5.5rem)]" }[size];
  return (
    <div className={`min-w-0 ${className}`}>
      <p className={`flex items-baseline gap-1.5 ${tone === "late" ? "text-loss-500" : tone === "good" ? "text-sage-400" : "text-ivory-50"}`}>
        <span className={`figure ${big} ${etched ? "etched py-[.06em]" : ""}`}>{value}</span>
        {unit && <span className={`text-ivory-400 ${size === "lg" ? "text-lg" : "text-sm"}`}>{unit}</span>}
      </p>
      {label && <p className="mt-2 text-[13px] leading-snug text-ivory-400">{label}</p>}
    </div>
  );
}

const FILL = { crimson: "bg-crimson-500", ivory: "bg-ivory-200", ember: "bg-ember-400", sage: "bg-sage-500" } as const;
export type MeterTone = keyof typeof FILL;

/** A bar: what is done is solid, what is left is only hatched. */
export function Meter({ value, label, tone = "crimson", marks, className = "h-2" }: { value: number; label: string; tone?: MeterTone; marks?: number; className?: string }) {
  const v = Math.min(1, Math.max(0, value || 0));
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} className={`relative w-full overflow-hidden rounded-[2px] ${className}`}>
      <span className="hatch absolute inset-0 text-ink-600" />
      <span className={`absolute inset-0 origin-left transition-transform duration-700 ease-night ${FILL[tone]}`} style={{ transform: `scaleX(${v})` }} />
      {marks && Array.from({ length: marks - 1 }, (_, i) => <span key={i} className="absolute inset-y-0 w-[2px] bg-ink-950" style={{ left: `calc(${((i + 1) / marks) * 100}% - 1px)` }} />)}
    </div>
  );
}

/** A dial of engraved ticks, open at the bottom. */
export function Gauge({ value, label, text, warn = 0.85, className = "size-28" }: { value: number | null; label: string; text?: string; warn?: number; className?: string }) {
  const v = Math.min(1, Math.max(0, value ?? 0));
  const hot = value !== null && v >= warn;
  const N = 40;
  return (
    <figure className={`relative ${className}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
        {Array.from({ length: N + 1 }, (_, i) => {
          const a = ((-135 + (270 * i) / N) * Math.PI) / 180;
          const on = value !== null && i / N <= v && v > 0;
          return (
            <line
              key={i}
              x1={50 + 38 * Math.sin(a)}
              y1={50 - 38 * Math.cos(a)}
              x2={50 + (on ? 48 : 44) * Math.sin(a)}
              y2={50 - (on ? 48 : 44) * Math.cos(a)}
              stroke={on ? (hot ? "#D7263D" : "#E6DFD1") : "#3F3F46"}
              strokeWidth={on ? 2.2 : 1.1}
            />
          );
        })}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`figure text-[1.6rem] ${hot ? "text-crimson-400" : "text-ivory-50"}`}>{text ?? (value === null ? "–" : `${Math.round(v * 100)}`)}</span>
        <span className="mt-1 text-xs text-ivory-400">{label}</span>
      </figcaption>
    </figure>
  );
}

/** Rows that slide to their new place when their order changes, and appear softly when added. */
export function FlipList({ as: Tag = "ul", children, ...rest }: { as?: "ul" | "ol" | "div"; children: ReactNode } & Omit<ComponentPropsWithoutRef<"div">, "children">) {
  const box = useRef<HTMLElement>(null);
  const seen = useRef(new Map<Element, number>());
  const first = useRef(true);
  useLayoutEffect(() => {
    if (!box.current) return;
    const now = new Map<Element, number>();
    const still = first.current || reducedMotion();
    for (const el of box.current.children) {
      const y = (el as HTMLElement).offsetTop;
      now.set(el, y);
      if (still) continue;
      const was = seen.current.get(el);
      const ease = { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" };
      if (was === undefined) el.animate([{ opacity: 0, transform: "translateY(-8px)" }, { opacity: 1, transform: "none" }], ease);
      else if (Math.abs(was - y) > 1) el.animate([{ transform: `translateY(${was - y}px)` }, { transform: "none" }], ease);
    }
    seen.current = now;
    first.current = false;
  });
  const T = Tag as "div";
  return (
    <T ref={box as never} {...rest}>
      {Children.toArray(children)}
    </T>
  );
}

export function StatPicker({ value, onChange }: { value: RpgStat; onChange: (s: RpgStat) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("focus.chooseStat")} onKeyDown={arrows} className="grid grid-cols-4 gap-1.5">
      {STATS.map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          tabIndex={value === s ? 0 : -1}
          title={t(`stat.${s}.hint`)}
          onClick={() => onChange(s)}
          className={`flex h-[4.25rem] min-w-0 flex-col items-center justify-center gap-2 rounded-lg px-1 text-[12px] transition-[background-color,color,box-shadow] duration-150 active:scale-[.97] ${
            value === s
              ? "bg-ivory-100 font-semibold text-ink-950 shadow-[0_2px_0_#a8a192]"
              : "text-ivory-400 shadow-[inset_0_0_0_1px_#3F3F46] hover:text-ivory-100 hover:shadow-[inset_0_0_0_1px_#858078]"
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
  return <Segmented label={t("contracts.priority")} value={value} options={[1, 2, 3, 4, 5].map((p) => [p, `P${p}`] as const)} onChange={onChange} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-ivory-200">
        {label}
        {hint && <span className="ml-1.5 font-normal text-ivory-500">({hint})</span>}
      </span>
      {children}
    </label>
  );
}

/** The moon, low over still water: nothing here yet. */
function StillWater({ className }: { className: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 240 96" className={className} aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <rect width="240" height="60" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`} stroke="#CFC9BE">
        {/* the disc, cut in lines that get finer towards the water */}
        {Array.from({ length: 12 }, (_, i) => {
          const y = 18 + i * 3.5;
          const half = Math.sqrt(Math.max(0, 27 * 27 - (y - 42) ** 2));
          return <line key={i} x1={120 - half} x2={120 + half} y1={y} y2={y} strokeWidth={2.1 - i * 0.13} />;
        })}
      </g>
      <line x1="0" x2="240" y1="60.500" y2="60.500" stroke="#54545C" />
      {/* its reflection breaks up as it comes closer */}
      <g stroke="#CFC9BE" strokeLinecap="round">
        <path d="M97 66h46" strokeWidth="1.500" opacity=".75" />
        <path d="M104 71h13M121 71h19" strokeWidth="1.300" opacity=".6" />
        <path d="M100 76.500h20M127 76.500h9" strokeWidth="1.200" opacity=".45" />
        <path d="M108 82h9M122 82h14" strokeWidth="1" opacity=".32" />
        <path d="M112 88h17" strokeWidth="1" opacity=".22" />
      </g>
      <g stroke="#3F3F46">
        <path d="M10 70h34M196 68h28M24 79h22M190 78h38M52 88h26M168 89h22" />
      </g>
    </svg>
  );
}

const Web = lazy(() => import("./realm/creatures/Web").then((m) => ({ default: m.Web })));
export function Empty({ children, title, action, compact = false }: { children?: ReactNode; title?: ReactNode; action?: ReactNode; compact?: boolean }) {
  if (compact)
    return (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 py-1">
        <StillWater className="h-11 w-[6.9rem] shrink-0" />
        <div className="min-w-[12rem] flex-1 text-sm leading-relaxed text-ivory-400">
          {title && <p className="title text-ivory-100">{title}</p>}
          {children}
        </div>
        {action}
      </div>
    );
  return (
    <div className="relative px-5 py-10 text-center sm:py-14">
      <Suspense fallback={null}>
        <Web />
      </Suspense>
      <StillWater className="mx-auto h-24 w-60 max-w-full" />
      {title && <p className="title mt-6 text-xl text-ivory-50">{title}</p>}
      {children && <div className={`voice mx-auto max-w-[34ch] text-[17px] text-ivory-300 ${title ? "mt-2" : "mt-6"}`}>{children}</div>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="panel flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 text-sm">
      <span className="flex min-w-0 items-center gap-3">
        <span className="hatch h-8 w-1.5 shrink-0 rounded-[2px] text-loss-500" aria-hidden="true" />
        {t("common.error")}
      </span>
      <button className="pill-line" onClick={onRetry}>
        {t("common.retry")}
      </button>
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`relative animate-breathe overflow-hidden rounded-lg bg-ivory-100/[.035] ${className}`} aria-hidden="true">
      <span className="hatch absolute inset-0 text-ivory-100/[.05]" />
    </div>
  );
}

export function PlusIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M8 3v10M3 8h10" />
    </svg>
  );
}
