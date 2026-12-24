import type { HabitItem } from "@nocturne/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { usePrefs } from "../../lib/prefs";
import { actions, useAction } from "../../lib/queries";
import { sfx, sound } from "../../lib/sound";
import { useMenu } from "../ContextMenu";
import { lastSevenDays } from "../Habits";
import { useItemMenus } from "../ItemMenus";
import { sparks } from "../realm/air/touch";
import { life } from "../realm/alive";
import { center, tell } from "../realm/moments";
import { StatGlyph } from "../StatGlyph";
import { useAwake } from "./awake";
import "./today.css";

/**
 * The habits on the mantelpiece: a candle each, taller every day it is held, lit once today is
 * done. The flames lean away from the hand that passes. Under each, its last seven days.
 */
const tall = (streak: number, big: boolean) => Math.round((big ? 42 : 34) + (big ? 158 : 108) * Math.min(1, (streak / 40) ** 0.62));

export function Mantel({ list, big = false, picked, onPick }: { list: HabitItem[]; big?: boolean; picked?: string; onPick: (h: HabitItem) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useAwake(box);
  const day = todayLocal();
  const lit = list.filter((h) => h.completedDates.includes(day)).length;

  // The air the hand moves.
  useEffect(() => {
    const el = box.current!;
    let raf = 0;
    let at: PointerEvent | null = null;
    const blow = () => {
      raf = 0;
      if (!at || life() === 0) return;
      for (const f of el.querySelectorAll<HTMLElement>(".taper-flame")) {
        const b = f.getBoundingClientRect();
        const [dx, dy] = [b.left + b.width / 2 - at.clientX, b.top + b.height / 2 - at.clientY];
        const near = Math.max(0, 1 - Math.hypot(dx, dy * 0.7) / 130);
        f.style.setProperty("--blow", `${(Math.sign(dx || 1) * near * 42).toFixed(1)}deg`);
      }
    };
    const move = (e: PointerEvent) => {
      at = e;
      raf ||= requestAnimationFrame(blow);
    };
    const out = () => el.querySelectorAll<HTMLElement>(".taper-flame").forEach((f) => f.style.setProperty("--blow", "0deg"));
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", out);
    return () => (cancelAnimationFrame(raf), el.removeEventListener("pointermove", move), el.removeEventListener("pointerleave", out));
  }, []);

  return (
    <div ref={box} className={`mantel night ${big ? "is-big" : ""}`} style={{ "--warm": list.length ? lit / list.length : 0 } as CSSProperties}>
      <ul>
        {list.map((h, i) => (
          <Candle key={h.id} h={h} big={big} i={i} on={picked === h.id} onPick={() => onPick(h)} />
        ))}
      </ul>
    </div>
  );
}

function Candle({ h, big, i, on, onPick }: { h: HabitItem; big: boolean; i: number; on: boolean; onPick: () => void }) {
  const t = useT();
  const loc = usePrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const log = useAction((date: string) => actions.logHabit(h.id, date));
  const menus = useItemMenus();
  const menu = useMenu(() => menus.habit(h), h.name);
  const day = todayLocal();
  const held = new Set(h.completedDates);
  // Answered at once; the server says the same a moment later.
  const [ahead, setAhead] = useState<boolean | null>(null);
  const lit = ahead ?? held.has(day);
  useEffect(() => setAhead(null), [h]);
  const [smoke, setSmoke] = useState(0);
  const H = tall(h.streak, big);
  const toggle = (date: string, el: Element, was: boolean) => {
    if (!was) (navigator.vibrate?.(8), sfx.seal());
    else sound.play("snuff");
    tell({ kind: "stamp", stat: h.stat, at: center(el), undone: was });
    log.mutate(date, { onError: () => setAhead(null) });
  };
  const w = big ? 40 : 32;
  const drips = Math.min(5, Math.floor(h.streak / 7));
  return (
    <li className={`taper ${on ? "is-picked" : ""}`} {...menu}>
      <button
        type="button"
        role="checkbox"
        aria-checked={lit}
        aria-label={t(lit ? "sky.candleOut" : "sky.candle", { name: h.name })}
        title={t(lit ? "sky.candleOut" : "sky.candle", { name: h.name })}
        disabled={log.isPending}
        className="taper-wax"
        style={{ height: H + 74 }}
        onClick={(e) => {
          const wick = e.currentTarget.querySelector(".taper-wick")!;
          const b = wick.getBoundingClientRect();
          if (!lit) sparks(b.left + b.width / 2, b.top, ["#FFD9A3", "#F7B27C", "#F2EDE3"], 12);
          else setSmoke((n) => n + 1);
          setAhead(!lit);
          toggle(day, wick, lit);
        }}
      >
        {lit && (
          <span className="taper-halo" aria-hidden="true" />
        )}
        {lit ? (
          <span className="taper-flame" style={{ animationDelay: `${-i * 0.37}s` }} aria-hidden="true">
            <svg viewBox="-12 -40 24 42">
              <path d="M0 1C-10 -2 -10 -13 -5 -20 -1.500 -26 -2 -32 0 -39 3 -31 9 -23 9.500 -13 10 -4 6 1 0 1Z" fill="#EE8A3A" />
              <path d="M0 0C-6 -2 -6.500 -9 -3 -15 -.8 -19 -.6 -23 .4 -28 2.500 -22 6 -17 6 -9 6 -3 4 0 0 0Z" fill="#FFC877" />
              <path d="M0 -1C-3 -2 -3.400 -6 -1.600 -10 -.4 -12.500 0 -15 .4 -17 1.800 -13 3.300 -10 3.200 -6 3 -3 2 -1 0 -1Z" fill="#FFF6E2" />
              <ellipse cy="-2" rx="2.600" ry="2.200" fill="#7C8BC9" opacity=".7" />
            </svg>
          </span>
        ) : (
          smoke > 0 && <span key={smoke} className="taper-puff" aria-hidden="true" />
        )}
        <svg width={w + 24} height={H + 16} viewBox={`${-w / 2 - 12} ${-H - 10} ${w + 24} ${H + 16}`} aria-hidden="true">
          <path className="taper-wick" d={`M0 ${-H + 3}C1 ${-H - 2} -1 ${-H - 4} ${lit ? 0 : 2} ${-H - 9}`} fill="none" stroke={lit ? "#3b2417" : "#8a8178"} strokeWidth="2.200" strokeLinecap="round" />
          {/* wax: lit from the left, a ring for each week held */}
          <path d={`M${-w / 2} 0V${-H + 5}C${-w / 2} ${-H - 3} ${-w / 4} ${-H + 3} 0 ${-H + 3}S${w / 2} ${-H - 4} ${w / 2} ${-H + 6}V0Z`} fill="#d8cfbc" stroke="#0e0e10" strokeWidth="1.400" />
          <path d={Array.from({ length: Math.ceil(H / 3.4) }, (_, k) => `M${w / 2 - 1} ${-k * 3.4 - 1.500}h${-(w * (0.3 + 0.12 * Math.sin(k * 1.7)))}`).join("")} stroke="#6f6656" strokeWidth="1" />
          <path d={`M${-w / 2 + 3.500} ${-H + 7}V-3`} stroke="#fffaf0" strokeWidth="2.200" />
          {Array.from({ length: Math.min(12, Math.floor(h.streak / 7)) }, (_, k) => (
            <path key={k} d={`M${-w / 2} ${-((k + 1) * (H - 14)) / (Math.floor(h.streak / 7) + 1)}h${w}`} stroke="#b01e32" strokeWidth="1.600" opacity=".75" />
          ))}
          {Array.from({ length: drips }, (_, k) => {
            const x = [-w / 2 + 2, w / 2 - 5, -w / 5, w / 6, w / 2 - 1][k]!;
            const l = 12 + ((k * 37 + h.streak * 13) % 26);
            return <path key={k} d={`M${x - 3.500} ${-H + 4}c0 5 -.500 ${l * 0.6} .500 ${l}a3.200 3.200 0 0 0 6 0c1 ${-l * 0.4} .500 ${-l + 3} .500 ${-l}z`} fill="#ece4d3" stroke="#0e0e10" strokeWidth=".9" />;
          })}
          {/* its dish */}
          <path d={`M${-w / 2 - 10} -3h${w + 20}l-7 8h${-w - 6}z`} fill="#3b3a41" stroke="#0e0e10" strokeWidth="1.300" />
          <path d={`M${-w / 2 - 9} -2.500h${w + 18}`} stroke="#d9d2c3" strokeWidth="1.300" />
        </svg>
      </button>
      <span className="taper-ledge" aria-hidden="true" />
      <button type="button" className="taper-name" onClick={onPick} aria-pressed={on || undefined}>
        <span className="flex items-baseline justify-center gap-1">
          <span className={`figure text-[1.9rem] ${h.streak ? (h.streak >= 3 ? "text-crimson-400" : "text-ivory-100") : "etched"}`}>{h.streak}</span>
          <span className="text-[13px] text-ivory-300">{t("deadlines.daysShort")}</span>
        </span>
        <span className="mt-1 block text-[15px] font-semibold leading-tight text-ivory-50 [overflow-wrap:anywhere]">{h.name}</span>
        <StatGlyph stat={h.stat} className="mx-auto mt-1.5 size-3.5 text-ivory-400" />
      </button>
      <div className="taper-days">
        {lastSevenDays().map((d, k) => {
          const key = todayLocal(d);
          const was = key === day ? lit : held.has(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={was}
              disabled={log.isPending}
              aria-label={t("habits.toggle", { name: h.name, day: d.toLocaleDateString(loc, { weekday: "long", day: "numeric" }) })}
              title={d.toLocaleDateString(loc, { weekday: "long", day: "numeric" })}
              onClick={(e) => {
                if (key === day) setAhead(!was);
                toggle(key, e.currentTarget, was);
              }}
            >
              <i className={was ? "is-on" : k === 6 ? "is-today" : ""} />
            </button>
          );
        })}
      </div>
    </li>
  );
}
