import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { Icon } from "../../Icon";
import { drawSign, signOf } from "./glyphs";
import { search, type Mark, type Model, type Star } from "./model";

/** The sign of a star, as on the chart. */
export function Sign({ star, mark, kind = "note", size = 18, className = "" }: { star?: Star; mark?: Mark; kind?: Star["kind"]; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sign = star ? signOf(star) : mark!;
  const what = star?.kind ?? kind;
  useEffect(() => {
    const c = ref.current!;
    const d = Math.min(3, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(size * d);
    const g = c.getContext("2d")!;
    g.setTransform(d, 0, 0, d, (size * d) / 2, (size * d) / 2);
    drawSign(g, sign, what, size * (sign === "revise" ? 0.27 : sign === "orphan" ? 0.42 : 0.32));
  }, [sign, what, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={`shrink-0 ${className}`} aria-hidden="true" />;
}

const GLYPH = {
  filter: "M3 4.5h14l-5.5 6.5v5l-3 1.5v-6.500Z",
  path: "M4 16a1.6 1.6 0 1 0 0-.01M16 4a1.6 1.6 0 1 0 0 .01M5.5 15c4-.5 1.5-5 4.5-5.500s1.5-4 4.5-5",
  todo: "M4 5.5 5.3 7 7.5 4M10 5.500h7M4 14 5.3 15.5 7.5 12.500M10 14h7",
  list: "M6.5 5h10M6.5 10h10M6.5 15h10M3.2 5h.01M3.2 10h.01M3.2 15h.01",
  full: "M3.5 7.500v-4h4M12.5 3.500h4v4M16.5 12.500v4h-4M7.5 16.500h-4v-4",
  picture: "M3 4.500h14v11H3ZM3 13l4-4 3.5 3.500L13 10l4 4M12.5 7.500h.01",
  plus: "M10 4.500v11M4.5 10h11",
  minus: "M4.5 10h11",
  whole: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM10 7.500a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  pause: "M7 4.500v11M13 4.500v11",
  x: "M5 5l10 10M15 5 5 15",
  swap: "M7 4v12M7 16l-3-3M13 16V4M13 4l3 3",
} as const;
export function Line({ name, className = "size-[18px]" }: { name: keyof typeof GLYPH; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={GLYPH[name]} />
    </svg>
  );
}

/** Folder of a star in words. */
export function useWhere() {
  const t = useT();
  return (s: Star) => (s.item ? t(`sky.l.${s.item.kind}` as MessageKey) : s.folder ? s.folder.split("/").slice(-2).join(", ") : t("sky.root"));
}

/** A field that proposes stars while one writes; arrows and Enter choose. */
export function StarField({ model, value, onPick, label, autoFocus, className = "", notesOnly }: { model: Model; value?: number | null; onPick: (i: number) => void; label: string; autoFocus?: boolean; className?: string; notesOnly?: boolean }) {
  const t = useT();
  const id = useId();
  const where = useWhere();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const chosen = value !== null && value !== undefined ? model.stars[value] : undefined;
  const hits = useMemo(() => search(model, q, 24).filter((i) => !notesOnly || i < model.n).slice(0, 8), [model, q, notesOnly]);
  const pick = (i: number) => {
    onPick(i);
    setQ("");
    setOpen(false);
  };
  const shown = open && q.trim() !== "";
  return (
    <div className={`relative ${className}`} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ivory-400" />
      <input
        className="field h-10 rounded-full bg-ink-950 pl-9 pr-4"
        role="combobox"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={id}
        aria-activedescendant={shown && hits[at] !== undefined ? `${id}-${at}` : undefined}
        placeholder={chosen ? "" : label}
        autoFocus={autoFocus}
        autoComplete="off"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => (setQ(e.target.value), setAt(0), setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), hits.length && setAt((at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length));
          else if (e.key === "Enter" && hits[at] !== undefined) (e.preventDefault(), pick(hits[at]!));
          else if (e.key === "Escape" && q) (e.stopPropagation(), setQ(""));
        }}
      />
      {chosen && !q && <span className="pointer-events-none absolute inset-y-0 left-9 right-4 flex items-center truncate text-base text-ivory-50 md:text-sm">{chosen.title}</span>}
      {shown && (
        <ul id={id} role="listbox" aria-label={label} className="panel absolute inset-x-0 top-12 z-10 overflow-hidden bg-ink-950 py-1.5 shadow-lift">
          {hits.map((i, k) => {
            const s = model.stars[i]!;
            return (
              <li
                key={s.id}
                id={`${id}-${k}`}
                role="option"
                aria-selected={k === at}
                onMouseEnter={() => setAt(k)}
                onMouseDown={(e) => (e.preventDefault(), pick(i))}
                className={`flex min-h-11 cursor-pointer items-center gap-2.5 px-3 py-1.5 ${k === at ? "bg-ivory-100/[.08]" : ""}`}
              >
                <Sign star={s} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ivory-50">{s.title}</span>
                  <span className="block truncate text-[12px] text-ivory-500">{where(s)}</span>
                </span>
              </li>
            );
          })}
          {!hits.length && <li className="px-4 py-3 text-sm text-ivory-400">{t("sky.noMatch")}</li>}
        </ul>
      )}
    </div>
  );
}

/** One side panel of the sky: its name, a way out, and what it holds. On a phone, a sheet over the ruler. */
export function Side({ title, onClose, children, head }: { title: string; onClose: () => void; children: ReactNode; head?: ReactNode }) {
  const t = useT();
  return (
    <section
      data-over
      aria-label={title}
      className="panel absolute inset-x-0 bottom-0 z-20 flex max-h-[48%] animate-sheet-up flex-col rounded-b-none bg-ink-950 shadow-lift md:inset-x-auto md:bottom-4 md:right-4 md:top-[7.6rem] md:max-h-none md:w-[21.5rem] md:animate-sheet-in md:rounded-xl"
      onKeyDown={(e) => e.key === "Escape" && !e.defaultPrevented && (e.stopPropagation(), onClose())}
    >
      <header className="flex shrink-0 items-start gap-2 px-5 pt-3.5">
        {head ?? <h2 className="title min-w-0 flex-1 pt-1.5 text-[19px]">{title}</h2>}
        <button className="pill-ghost -mr-2.5 size-10 shrink-0 px-0 text-ivory-400" onClick={onClose} aria-label={t("sky.s.close")}>
          <Line name="x" className="size-4" />
        </button>
      </header>
      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-2">{children}</div>
    </section>
  );
}

export function StarRow({ star, sub, onPick, end }: { star: Star; sub?: ReactNode; onPick: () => void; end?: ReactNode }) {
  return (
    <li className="row flex items-center gap-1">
      <button className="tap flex min-h-11 min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left hover:text-white" onClick={onPick}>
        <Sign star={star} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] text-ivory-100">{star.title}</span>
          {sub && <span className="block truncate text-[12.5px] text-ivory-500">{sub}</span>}
        </span>
      </button>
      {end}
    </li>
  );
}
