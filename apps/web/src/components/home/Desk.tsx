import type { DailyContract } from "@nocturne/shared";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { actions, useAction } from "../../lib/queries";
import { sfx } from "../../lib/sound";
import { setUi } from "../../lib/ui";
import { MenuButton, useMenu } from "../ContextMenu";
import { AddContract, PriorityMark } from "../Contracts";
import { Hourglass } from "../Focus";
import { Icon } from "../Icon";
import { useItemMenus } from "../ItemMenus";
import { sparks } from "../realm/air/touch";
import { life } from "../realm/alive";
import { center, tell } from "../realm/moments";
import { StatGlyph } from "../StatGlyph";
import { SealMark, WaxSeal } from "../WaxSeal";
import "./today.css";

/**
 * The table of the day: each open contract is a sheet on it, larger the more it presses, more
 * yellow the longer it has waited. A sheet is sealed, or taken in the hand and put on a tray. Once
 * sealed it rolls up and joins the bundle of the day.
 */
const EASE = "cubic-bezier(.2,.8,.2,1)";
const calm = () => life() === 0;
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/** What was moved by the page slides to its new place; what is new is laid down. */
function useLaid(box: RefObject<HTMLElement | null>, from: string) {
  const seen = useRef<Map<Element, [number, number]> | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const was = seen.current;
    const now = new Map<Element, [number, number]>();
    for (const c of el.children as HTMLCollectionOf<HTMLElement>) {
      const p: [number, number] = [c.offsetLeft, c.offsetTop];
      now.set(c, p);
      if (!was || calm()) continue;
      const o = was.get(c);
      if (!o) c.animate([{ opacity: 0, transform: from }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: "none" }], { duration: 440, easing: "cubic-bezier(.2,1.1,.3,1)" });
      else if (Math.abs(o[0] - p[0]) + Math.abs(o[1] - p[1]) > 2) c.animate([{ transform: `translate(${o[0] - p[0]}px, ${o[1] - p[1]}px)` }, { transform: "none" }], { duration: 360, easing: EASE });
    }
    seen.current = now;
  });
}

/** The sheet rolls up from its foot, then the roll flies to the bundle. The page is not held meanwhile. */
function rollUp(el: HTMLElement) {
  if (calm() || document.hidden) return;
  const b = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.removeAttribute("tabindex");
  const box = document.createElement("div");
  box.className = "desk-ghost";
  box.style.cssText = `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;
  ghost.style.cssText = `position:absolute;inset:0;width:100%;max-width:none;margin:0;transform:none;--turn:0deg`;
  const bar = document.createElement("i");
  bar.className = "desk-bar";
  box.append(ghost, bar);
  document.body.append(box);
  el.style.visibility = "hidden";
  const R = 26;
  ghost.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: `inset(0 0 ${b.height - R / 2}px 0)` }], { duration: 300, delay: 260, easing: "cubic-bezier(.5,0,.6,1)", fill: "forwards" });
  bar.animate([{ transform: `translateY(${b.height - 4}px) scaleY(.2)`, opacity: 0 }, { opacity: 1, offset: 0.12 }, { transform: "none", opacity: 1 }], { duration: 300, delay: 260, easing: "cubic-bezier(.5,0,.6,1)", fill: "both" }).finished.then(
    () => {
      ghost.remove();
      const to = document.querySelector("[data-bundle]")?.getBoundingClientRect();
      const seen = to && to.bottom > 0 && to.top < innerHeight;
      const [dx, dy] = seen ? [to.left + Math.min(to.width / 2, 140) - (b.left + b.width / 2), to.top + 18 - b.top] : [0, -b.top - 80];
      const s = seen ? Math.min(1, 220 / b.width) : 0.6;
      return bar.animate([{ transform: "none" }, { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 70}px) rotate(${dx > 0 ? 200 : -200}deg) scale(${(1 + s) / 2})`, offset: 0.55 }, { transform: `translate(${dx}px, ${dy}px) rotate(${dx > 0 ? 360 : -360}deg) scale(${s})` }], { duration: 460, easing: "cubic-bezier(.4,0,.4,1)" }).finished;
    },
  ).catch(() => undefined).then(() => box.remove());
}

type Tray = "1" | "2" | "3" | "4" | "5" | "seal" | "focus" | "bin";
function Trays({ over, p }: { over: Tray | null; p: number }) {
  const t = useT();
  const tray = (id: Tray, body: ReactNode, on = false) => (
    <span key={id} data-tray={id} className={`tray ${over === id ? "is-over" : ""} ${on ? "is-mine" : ""} is-${id}`}>
      {body}
    </span>
  );
  return createPortal(
    <div className="trays" role="presentation">
      {tray("focus", <><Hourglass progress={0.2} className="h-6 w-5" />{t("sky.tray.focus")}</>)}
      <span className="trays-p">{(["1", "2", "3", "4", "5"] as const).map((n) => tray(n, <b className="figure text-2xl">P{n}</b>, Number(n) === p))}</span>
      {tray("seal", <><SealMark className="size-7" />{t("sky.tray.seal")}</>)}
      {tray("bin", <><Icon name="trash" className="size-5" />{t("sky.tray.bin")}</>)}
    </div>,
    document.body,
  );
}

function SheetOf({ c }: { c: DailyContract }) {
  const t = useT();
  const el = useRef<HTMLLIElement>(null);
  const toggle = useAction(actions.toggleContract);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.contract(c), c.title);
  const [held, setHeld] = useState<{ over: Tray | null } | null>(null);
  const [slide, setSlide] = useState(0);
  const pick = (hint: string) => (menus.contract(c).find((m) => m && m !== "sep" && m.hint === hint) as { run: () => void } | undefined)?.run();
  const send = () => {
    const e = el.current!;
    rollUp(e);
    toggle.mutate(c.id, { onError: () => (e.style.visibility = "") });
  };
  const seal = () => {
    const box = el.current!.querySelector("[role=checkbox]");
    navigator.vibrate?.(8);
    sfx.seal();
    if (box) tell({ kind: "stamp", stat: c.stat, at: center(box) });
    send();
  };
  const focus = () => setUi({ focus: true, focusContractId: c.id });
  const drop = (tray: Tray) => {
    if (tray === "seal") return seal();
    if (tray === "focus") return focus();
    if (tray === "bin") return pick("Suppr");
    if (Number(tray) !== c.priority) void menus.run(() => actions.updateContract(c.id, { priority: Number(tray) as 1 }));
  };

  /* In the hand: with the mouse, anywhere; with a finger, along a line. */
  const live = useRef({ drop, seal, focus });
  live.current = { drop, seal, focus };
  useEffect(() => {
    const e = el.current!;
    let stop: (() => void) | null = null;
    const down = (d: PointerEvent) => {
      if (d.button || (d.target as Element).closest("button, a, input, select")) return;
      const touch = d.pointerType !== "mouse";
      const from = { x: d.clientX, y: d.clientY };
      let far = false;
      let tilt = 0;
      let last = d.clientX;
      let over: Tray | null = null;
      let dx = 0;
      const move = (m: PointerEvent) => {
        if (m.pointerId !== d.pointerId) return;
        dx = m.clientX - from.x;
        const dy = m.clientY - from.y;
        if (!far) {
          if (touch ? Math.abs(dx) < 12 || Math.abs(dy) > Math.abs(dx) : Math.hypot(dx, dy) < 7) return;
          far = true;
          e.setPointerCapture(d.pointerId);
          e.classList.add("is-held");
          if (!touch) setHeld({ over: null });
        }
        if (touch) {
          e.style.transform = `translateX(${dx}px) rotate(${(dx * 0.02).toFixed(2)}deg)`;
          setSlide(Math.abs(dx) > 96 ? Math.sign(dx) : 0);
          return;
        }
        // It hangs from the hand and swings with it.
        tilt = tilt * 0.8 + Math.max(-14, Math.min(14, (m.clientX - last) * 1.1)) * 0.2;
        last = m.clientX;
        e.style.transform = `translate(${dx}px, ${dy}px) rotate(${tilt.toFixed(2)}deg) scale(${over ? 0.62 : 0.94})`;
        const hit = document.elementsFromPoint(m.clientX, m.clientY).find((n) => n instanceof HTMLElement && n.dataset.tray) as HTMLElement | undefined;
        const now = (hit?.dataset.tray as Tray | undefined) ?? null;
        if (now !== over) setHeld({ over: (over = now) });
      };
      const end = (u: PointerEvent) => {
        if (u.pointerId !== d.pointerId) return;
        off();
        if (!far) return;
        const was = getComputedStyle(e).transform;
        const go = touch ? (u.type === "pointerup" && Math.abs(dx) > 96 ? (dx > 0 ? "seal" : "focus") : null) : u.type === "pointerup" ? over : null;
        if (go === "seal" && !touch) sparks(u.clientX, u.clientY, ["#F7B27C", "#F0707F", "#F2EDE3"], 22);
        if (go !== "seal") {
          e.style.transform = "";
          if (!calm()) e.animate([{ transform: was }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,1.25,.4,1)" });
        }
        if (go) live.current.drop(go as Tray);
        if (go === "seal") e.style.transform = "";
        setHeld(null);
        setSlide(0);
      };
      const off = () => {
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", end);
        removeEventListener("pointercancel", end);
        e.classList.remove("is-held");
        stop = null;
      };
      stop = off;
      addEventListener("pointermove", move);
      addEventListener("pointerup", end);
      addEventListener("pointercancel", end);
    };
    e.addEventListener("pointerdown", down);
    return () => (e.removeEventListener("pointerdown", down), stop?.());
  }, []);

  const keys = (e: KeyboardEvent<HTMLLIElement>) => {
    menu.onKeyDown(e);
    if (e.defaultPrevented || e.target !== e.currentTarget) return;
    const n = e.key;
    if (n === " " || n === "Enter") seal();
    else if (/^[1-5]$/.test(n)) void menus.run(() => actions.updateContract(c.id, { priority: Number(n) as 1 }));
    else if (n.toLowerCase() === "f") focus();
    else if (n === "F2") pick("F2");
    else if (n === "Delete") pick("Suppr");
    else return;
    e.preventDefault();
  };
  const turn = ((hash(c.id) % 100) / 100 - 0.5) * 3;
  return (
    <li ref={el} tabIndex={0} {...menu} onKeyDown={keys} className={`sheet p${c.priority}`} style={{ "--turn": `${turn.toFixed(2)}deg`, "--age": Math.min(1, c.ageDays / 7) } as CSSProperties} data-slide={slide || undefined}>
      <div className="paper sheet-face">
        <div className="flex items-start justify-between gap-3">
          <PriorityMark p={c.priority} done={false} />
          {c.ageDays > 0 && (
            <span title={t("contracts.lateHint", { n: c.ageDays })} className={`num text-[14px] font-semibold ${c.ageDays >= 3 ? "text-crimson-500" : "text-ivory-400"}`}>
              {t("contracts.late", { n: c.ageDays })}
            </span>
          )}
        </div>
        <p className="sheet-title title">{c.title}</p>
        <div className="mt-auto flex items-center gap-1 pt-2">
          <WaxSeal stat={c.stat} checked={false} onToggle={send} disabled={toggle.isPending} label={t("contracts.complete", { title: c.title })} />
          <span className="ml-auto mr-1 text-ivory-500" title={t(`stat.${c.stat}`)}>
            <StatGlyph stat={c.stat} className="size-4" />
          </span>
          <button className="pill-ghost size-10 px-0 text-ivory-300 md:size-9" onClick={focus} aria-label={t("contracts.focus")} title={t("contracts.focus")}>
            <Hourglass progress={0} className="h-[18px] w-4" />
          </button>
          <MenuButton build={() => menus.contract(c)} label={t("menu.more")} className="text-ivory-300" />
        </div>
      </div>
      {held && <Trays over={held.over} p={c.priority} />}
    </li>
  );
}

function Roll({ c }: { c: DailyContract }) {
  const t = useT();
  const toggle = useAction(actions.toggleContract);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.contract(c), c.title);
  return (
    <li className="roll" tabIndex={0} {...menu}>
      <span className="roll-name" title={c.title}>
        {c.title}
      </span>
      <WaxSeal checked onToggle={() => toggle.mutate(c.id)} disabled={toggle.isPending} label={t("contracts.reopen", { title: c.title })} />
      <span className="num roll-hour">{c.completedAt ? new Date(c.completedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
    </li>
  );
}

export function Desk({ list, max = Infinity, autoFocus, children }: { list: DailyContract[]; max?: number; autoFocus?: boolean; children?: ReactNode }) {
  const t = useT();
  const laid = useRef<HTMLUListElement>(null);
  const pile = useRef<HTMLUListElement>(null);
  useLaid(laid, "translate(-60px, -40px) rotate(-9deg) scale(1.08)");
  useLaid(pile, "translateY(-16px)");
  const open = list.filter((c) => !c.completed).sort((a, b) => a.priority - b.priority || b.ageDays - a.ageDays);
  const done = list.filter((c) => c.completed).sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
  const shown = open.slice(0, max);
  return (
    <div className="desk night">
      <div className="desk-sheets">
        <AddContract autoFocus={autoFocus} />
        {children}
        {!open.length && !children && <p className="voice desk-empty">{t(done.length ? "sky.deskAll" : "sky.deskEmpty")}</p>}
        <ul ref={laid} className="desk-laid">
          {shown.map((c) => (
            <SheetOf key={c.id} c={c} />
          ))}
        </ul>
        {open.length > shown.length && (
          <Link href="/contracts" className="link mt-4 inline-block">
            {t("sky.more", { n: open.length - shown.length })}
          </Link>
        )}
        {open.length > 0 && (
          <p className="desk-help">
            <span className="max-md:hidden">{t("sky.deskHelp")}</span>
            <span className="md:hidden">{t("sky.deskSwipe")}</span>
          </p>
        )}
      </div>
      <div className="desk-bundle" data-bundle>
        <h3 className="title flex items-baseline gap-2.5 text-[1.1rem]">
          {t("sky.bundle")}
          {done.length > 0 && <span className="figure text-xl text-crimson-400">{done.length}</span>}
        </h3>
        {done.length ? (
          <ul ref={pile} className="mt-3">
            {done.map((c) => (
              <Roll key={c.id} c={c} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 max-w-[24ch] text-[15px] text-ivory-300">{t("sky.bundleNone")}</p>
        )}
      </div>
    </div>
  );
}
