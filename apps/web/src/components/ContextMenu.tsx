import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type TouchEvent as ReactTouchEvent } from "react";
import { useT } from "../i18n";
import { closeAsk, closeMenu, dismissToast, openMenu, useAsk, useMenuState, useToasts, type MenuEntry, type MenuItem } from "../lib/menu";
import { Sheet } from "./Overlay";
import { Icon } from "./Icon";

const LONG_PRESS_MS = 480;

/**
 * Right click, long press (touch), Shift+F10 / the Menu key: all open the same menu.
 * Spread the result on the element: `<li {...useMenu(() => [...])}>`.
 * The entries are built when the menu opens, so they always reflect the current data.
 */
export function useMenu(build: () => MenuEntry[], title?: string | (() => string)) {
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const open = (x: number, y: number, touch: boolean) => {
    const entries = build().filter(Boolean);
    if (entries.length) openMenu({ x, y, entries, touch, title: typeof title === "function" ? title() : title });
  };
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    onContextMenu: (e: ReactMouseEvent) => {
      // Let the browser menu through inside text fields and with Shift (copy / paste stay available).
      if (e.shiftKey || (e.target as HTMLElement).closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      e.stopPropagation();
      open(e.clientX, e.clientY, false);
    },
    onTouchStart: (e: ReactTouchEvent) => {
      // The innermost element with a menu claims the press; outer ones (the page) stand back.
      const ev = e.nativeEvent as TouchEvent & { menuClaimed?: boolean };
      if (ev.menuClaimed || e.touches.length !== 1) return cancel();
      ev.menuClaimed = true;
      const { clientX: x, clientY: y } = e.touches[0]!;
      cancel();
      press.current = {
        x,
        y,
        timer: window.setTimeout(() => {
          press.current = null;
          navigator.vibrate?.(12);
          // The click that ends this press must not also open the item.
          const eat = (ev: Event) => (ev.preventDefault(), ev.stopPropagation());
          window.addEventListener("click", eat, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 600);
          open(x, y, true);
        }, LONG_PRESS_MS),
      };
    },
    onTouchMove: (e: ReactTouchEvent) => {
      const p = press.current;
      const t = e.touches[0];
      if (p && t && Math.hypot(t.clientX - p.x, t.clientY - p.y) > 10) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
        e.preventDefault();
        e.stopPropagation();
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        open(r.left + 24, r.top + Math.min(r.height, 40), false);
      }
    },
  };
}

/** The "⋯" button: the same menu for people who don't right-click (and on mobile). */
export function MenuButton({ build, label, className = "" }: { build: () => MenuEntry[]; label: string; className?: string }) {
  return (
    <button
      type="button"
      className={`pill-ghost size-8 shrink-0 px-0 text-ivory-400 ${className}`}
      aria-label={label}
      aria-haspopup="menu"
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        openMenu({ x: r.right, y: r.bottom + 4, entries: build().filter(Boolean), touch: false, title: undefined });
      }}
    >
      <Icon name="more" className="size-4" />
    </button>
  );
}

const isItem = (e: MenuEntry): e is MenuItem => !!e && e !== "sep";

/** Mounted once (App): renders the open menu as a popover, or as a bottom sheet after a touch. */
export function ContextMenuHost() {
  const m = useMenuState();
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [stack, setStack] = useState<{ title?: string; entries: MenuEntry[] }[]>([]);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    setStack(m ? [{ title: m.title, entries: m.entries }] : []);
    setActive(-1);
    setPos(null);
  }, [m]);

  const level = stack[stack.length - 1];
  const entries = (level?.entries ?? []).filter((e, i, a) => e && !(e === "sep" && (i === 0 || a[i - 1] === "sep" || i === a.length - 1)));
  const items = entries.filter(isItem);

  // Keep the popover inside the window (flip left / up when needed).
  useLayoutEffect(() => {
    if (!m || m.touch || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(m.x, window.innerWidth - r.width - 8));
    const top = m.y + r.height + 8 > window.innerHeight ? Math.max(8, m.y - r.height) : m.y;
    setPos({ left, top });
    box.current.focus();
  }, [m, stack]);

  useEffect(() => {
    if (!m) return;
    const away = (e: Event) => box.current && !box.current.contains(e.target as Node) && closeMenu();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), stack.length > 1 ? setStack((s) => s.slice(0, -1)) : closeMenu());
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("blur", closeMenu);
    if (!m.touch) window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("blur", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [m, stack.length]);

  if (!m || !level) return null;

  const choose = (it: MenuItem) => {
    if (it.disabled) return;
    if (it.children) {
      setStack((s) => [...s, { title: it.label, entries: it.children! }]);
      setActive(0);
      return;
    }
    closeMenu();
    it.run?.();
  };

  const onKey = (e: ReactKeyboardEvent) => {
    const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0);
    const at = enabled.indexOf(active);
    if (e.key === "ArrowDown") setActive(enabled[(at + 1) % enabled.length] ?? -1);
    else if (e.key === "ArrowUp") setActive(enabled[(at - 1 + enabled.length) % enabled.length] ?? -1);
    else if (e.key === "Home") setActive(enabled[0] ?? -1);
    else if (e.key === "End") setActive(enabled[enabled.length - 1] ?? -1);
    else if ((e.key === "Enter" || e.key === " " || e.key === "ArrowRight") && items[active]) {
      if (e.key === "ArrowRight" && !items[active]!.children) return;
      choose(items[active]!);
    } else if (e.key === "ArrowLeft" && stack.length > 1) setStack((s) => s.slice(0, -1));
    else if (e.key === "Tab") closeMenu();
    else {
      // Type-ahead: first item starting with that letter.
      const k = e.key.toLowerCase();
      if (k.length !== 1) return;
      const hit = items.findIndex((it, i) => i > active && !it.disabled && it.label.toLowerCase().startsWith(k));
      const wrap = items.findIndex((it) => !it.disabled && it.label.toLowerCase().startsWith(k));
      if (hit >= 0 || wrap >= 0) setActive(hit >= 0 ? hit : wrap);
      else return;
    }
    e.preventDefault();
  };

  let idx = -1;
  const list = (
    <ul role="menu" className="py-1">
      {entries.map((e, i) => {
        if (e === "sep") return <li key={`s${i}`} role="separator" className="mx-3 my-1 border-t border-ink-700" />;
        const it = e as MenuItem;
        const n = ++idx;
        return (
          <li key={`${it.label}${i}`} role="none">
            <button
              type="button"
              role={it.checked !== undefined ? "menuitemradio" : "menuitem"}
              aria-checked={it.checked}
              aria-disabled={it.disabled}
              aria-haspopup={it.children ? "menu" : undefined}
              tabIndex={-1}
              onMouseEnter={() => setActive(n)}
              onClick={() => choose(it)}
              className={`flex w-full items-center gap-3 px-3 text-left text-sm ${m.touch ? "min-h-12" : "min-h-9"} ${
                it.disabled ? "cursor-default text-ivory-600" : it.danger ? "text-crimson-300" : "text-ivory-100"
              } ${n === active && !it.disabled ? (it.danger ? "bg-crimson-950" : "bg-ink-700") : ""}`}
            >
              <span className="grid w-4 shrink-0 place-items-center text-ivory-400">
                {it.checked ? <span className="size-1.5 rounded-full bg-crimson-400" /> : it.icon ? <Icon name={it.icon} className="size-4" /> : null}
              </span>
              <span className="min-w-0 flex-1 truncate">{it.label}</span>
              {it.hint && <kbd className="num shrink-0 text-[11px] text-ivory-500">{it.hint}</kbd>}
              {it.children && <span className="shrink-0 text-ivory-500" aria-hidden="true">›</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );

  const header =
    stack.length > 1 ? (
      <button type="button" onClick={() => setStack((s) => s.slice(0, -1))} className="flex w-full items-center gap-2 border-b border-ink-700 px-3 py-2 text-left text-xs text-ivory-400 hover:text-ivory-100">
        <Icon name="back" className="size-3.5" />
        <span className="truncate">{level.title}</span>
      </button>
    ) : level.title ? (
      <p className="truncate border-b border-ink-700 px-3 py-2 text-xs text-ivory-400">{level.title}</p>
    ) : null;

  if (m.touch)
    return (
      <div className="fixed inset-0 z-[70] flex items-end bg-ink-950/60" onClick={closeMenu}>
        <div
          ref={box}
          tabIndex={-1}
          onKeyDown={onKey}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[75vh] w-full overflow-y-auto rounded-t-2xl border-t border-ink-700 bg-ink-900 pb-[max(env(safe-area-inset-bottom),0.75rem)] shadow-2xl outline-none"
        >
          <div className="mx-auto mb-1 mt-2 h-1 w-10 rounded-full bg-ink-600" aria-hidden="true" />
          {header}
          {list}
          <button type="button" className="mx-3 mt-1 w-[calc(100%-1.5rem)] rounded-lg bg-ink-800 py-3 text-sm text-ivory-200" onClick={closeMenu}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    );

  return (
    <div
      ref={box}
      tabIndex={-1}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
      style={pos ?? { left: m.x, top: m.y, visibility: "hidden" }}
      className="fixed z-[70] max-h-[70vh] w-60 overflow-y-auto rounded-xl border border-ink-700 bg-ink-900/95 shadow-2xl shadow-black/50 outline-none backdrop-blur"
    >
      {header}
      {list}
    </div>
  );
}

/** Mounted once (App): small notices, some with "Annuler". */
export function Toaster() {
  const list = useToasts();
  const t = useT();
  if (!list.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[65] flex flex-col items-center gap-2 px-4 md:bottom-6" aria-live="polite">
      {list.map((n) => (
        <div
          key={n.id}
          role={n.tone === "err" ? "alert" : "status"}
          className={`pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border px-4 py-2.5 text-sm shadow-xl shadow-black/40 ${
            n.tone === "err" ? "border-crimson-800 bg-crimson-950 text-crimson-100" : "border-ink-700 bg-ink-900 text-ivory-100"
          }`}
        >
          <span className="min-w-0 flex-1 select-text break-words">{n.text}</span>
          {n.action && (
            <button
              type="button"
              className="shrink-0 font-medium text-crimson-300 hover:text-crimson-200"
              onClick={() => {
                dismissToast(n.id);
                n.action!.run();
              }}
            >
              {n.action.label}
            </button>
          )}
          <button type="button" className="shrink-0 text-ivory-500 hover:text-ivory-200" aria-label={t("common.close")} onClick={() => dismissToast(n.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

/** Mounted once (App): the small "rename / new name" dialog. */
export function AskHost() {
  const a = useAsk();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [v, setV] = useState("");
  useEffect(() => {
    if (!a) return;
    setV(a.value);
    setTimeout(() => {
      const el = input.current;
      if (!el) return;
      el.focus();
      const dot = a.selectStem ? a.value.lastIndexOf(".") : -1;
      el.setSelectionRange(0, dot > 0 ? dot : a.value.length);
    }, 0);
  }, [a]);
  if (!a) return null;
  return (
    <Sheet title={a.title} onClose={() => closeAsk(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          closeAsk(v.trim() || null);
        }}
        className="space-y-4"
      >
        <input ref={input} className="field" value={v} onChange={(e) => setV(e.target.value)} aria-label={a.label ?? a.title} maxLength={180} />
        <div className="flex justify-end gap-2">
          <button type="button" className="pill-ghost" onClick={() => closeAsk(null)}>
            {t("common.cancel")}
          </button>
          <button className="pill-red" disabled={!v.trim()}>
            {t("common.save")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
