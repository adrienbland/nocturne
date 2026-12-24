import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useT } from "../../i18n";
import { Sheet } from "../Overlay";
import { LabIcon } from "./LabIcon";
import "./lab.css";
import { useW } from "./words";

/* ── Full screen ── */

/**
 * The place covers the page, and the page covers the screen where the browser lets it (an iPhone does
 * not). It is the page that goes full screen, not the glass: menus, sheets and messages still show.
 */
export function useFull(onLeave?: () => void) {
  const [full, setFull] = useState(false);
  const left = useRef(onLeave);
  left.current = onLeave;
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = "hidden";
    const f = () => !document.fullscreenElement && setFull(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[aria-modal=true], [role=menu]") && setFull(false);
    document.addEventListener("fullscreenchange", f);
    addEventListener("keydown", esc);
    if (document.fullscreenEnabled) void root.requestFullscreen?.().catch(() => {});
    return () => {
      root.style.overflow = was;
      document.removeEventListener("fullscreenchange", f);
      removeEventListener("keydown", esc);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      left.current?.();
    };
  }, [full]);
  return [full, setFull] as const;
}

/** Full screen, the desk goes away when the hand rests, and comes back with it. */
export function useIdle(box: RefObject<HTMLElement | null>, on: boolean, after = 3200) {
  useEffect(() => {
    const el = box.current;
    if (!el || !on) return;
    let t = 0;
    const wake = () => {
      delete el.dataset.idle;
      clearTimeout(t);
      t = window.setTimeout(() => {
        // Never while it is used: under the mouse, or a setting being read. A finger leaves its last
        // place "hovered" for ever: there only the open settings hold the desk.
        const mouse = matchMedia("(hover: hover)").matches;
        if (el.querySelector(mouse ? ".sim-desk:hover, .sim-side[data-open]:hover, .sim-side[data-open] :focus-visible" : ".sim-side[data-open]")) return wake();
        el.dataset.idle = "";
      }, after);
    };
    wake();
    const list = ["pointermove", "pointerdown", "keydown"] as const;
    for (const k of list) el.addEventListener(k, wake, { passive: true });
    return () => {
      clearTimeout(t);
      delete el.dataset.idle;
      for (const k of list) el.removeEventListener(k, wake);
    };
  }, [box, on, after]);
}

/* ── Keys of brass ── */
export function BrassKey({ icon, label, onClick, big = false, on, className = "" }: { icon: Parameters<typeof LabIcon>[0]["name"]; label: string; onClick: () => void; big?: boolean; on?: boolean; className?: string }) {
  return (
    <button type="button" className={`brass-key ${className}`} data-big={big || undefined} aria-pressed={on} aria-label={label} title={label} onClick={onClick}>
      <LabIcon name={icon} className={big ? "size-6" : "size-[18px]"} />
    </button>
  );
}

/** The lever of the speeds: a cursor that falls in its notch. */
export function Lever({ value, options, onChange }: { value: number; options: readonly number[]; onChange: (v: number) => void }) {
  const t = useT();
  const at = Math.max(0, options.indexOf(value));
  const name = (s: number) => (s === -1 ? t("lab.max") : s === 0.25 ? "×¼" : `×${s}`);
  return (
    <div
      className="sim-lever"
      role="radiogroup"
      aria-label={t("lab.speed")}
      style={{ "--at": at, "--of": options.length } as React.CSSProperties}
      onKeyDown={(e) => {
        const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        const to = Math.min(options.length - 1, Math.max(0, at + d));
        onChange(options[to]!);
        e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[to]?.focus();
      }}
    >
      <span className="sim-lever-hand" aria-hidden="true" />
      {options.map((s, i) => (
        <button key={s} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} title={s === -1 ? t("lab.maxHint") : undefined} onClick={() => onChange(s)}>
          {name(s)}
        </button>
      ))}
    </div>
  );
}

/** Figures behind small panes, sunk in the desk. */
export function Counters({ items, children }: { items: { key: string; value: string; unit?: string; name: string }[] | null; children?: ReactNode }) {
  return (
    <dl className="sim-counters">
      {items ? (
        items.map((i) => (
          <div key={i.key} className="sim-counter">
            <dd className="num whitespace-nowrap">
              <span className="figure text-[1.6rem] text-ivory-50 sm:text-[1.9rem]">{i.value}</span>
              {i.unit && <span className="ml-1 text-sm text-ivory-400">{i.unit}</span>}
            </dd>
            <dt>{i.name}</dt>
          </div>
        ))
      ) : (
        <div className="sim-counter h-[4.6rem]" />
      )}
      {children}
    </dl>
  );
}

/** What the hand holds: one tool out of a tray, lifted when it is held. */
export function Tray({ value, options, onChange, children }: { value: string; options: (readonly [string, string])[]; onChange: (v: string) => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="sim-tray">
      {options.length > 0 && (
        <div role="group" aria-label={t("lab.life.mode")} className="contents">
          {options.map(([id, label]) => (
            <button key={id} type="button" className="sim-tool" aria-pressed={value === id} onClick={() => onChange(id)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/* ── The keyboard ── */
export interface Shortcut {
  /** As `KeyboardEvent.key`, in small letters; several keys may do the same. */
  keys: string[];
  /** What is written on the key in the help. */
  shown: string;
  does: string;
  run: (key: string) => void;
}
export function useShortcuts(list: Shortcut[]) {
  const last = useRef(list);
  last.current = list;
  useEffect(() => {
    let armed = 0;
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      const k = e.key.toLowerCase();
      // G, then a letter, goes to another page.
      if (k === "g") return void (armed = Date.now());
      if (Date.now() - armed < 1200) return;
      if (el?.closest("input:not([type=range]), textarea, select, [contenteditable=true], [role=dialog]") || document.querySelector("[aria-modal=true]")) return;
      if ((k === " " || k === "enter") && el?.closest("button, a, summary, [role=slider]")) return;
      if (k.startsWith("arrow") && el?.closest("input, [role=slider], [role=radiogroup]")) return;
      const s = last.current.find((x) => x.keys.includes(k));
      if (!s) return;
      e.preventDefault();
      s.run(k);
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
}
export function KeysSheet({ list, onClose }: { list: Shortcut[]; onClose: () => void }) {
  const { w } = useW();
  return (
    <Sheet title={w("keys.title")} onClose={onClose}>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 pb-2">
        {list.map((s) => (
          <div key={s.shown} className="contents">
            <dt className="text-right">
              <kbd className="lab-kbd">{s.shown}</kbd>
            </dt>
            <dd className="text-[15px] text-ivory-200">{s.does}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

/* ── The settings beside the glass ── */
const OPEN = "nocturne.lab.desk";
const wide = () => typeof matchMedia === "function" && matchMedia("(min-width: 1180px)").matches;
/** Open beside the glass on a wide screen, folded on a small one; the choice is kept. */
export function useSide() {
  const [open, setOpen] = useState(() => {
    try {
      return wide() && localStorage.getItem(OPEN) !== "0";
    } catch {
      return wide();
    }
  });
  const set = (v: boolean) => {
    setOpen(v);
    try {
      if (wide()) localStorage.setItem(OPEN, v ? "1" : "0");
    } catch {
      /* kept for this visit only */
    }
  };
  return [open, set] as const;
}
