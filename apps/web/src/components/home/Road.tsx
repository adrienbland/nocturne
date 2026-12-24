import type { DeadlineItem } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as Press, type ReactNode, type RefObject } from "react";
import { useT } from "../../i18n";
import { daysUntil, fmtDayMonth, fmtWeekday, relativeDays } from "../../lib/date";
import { usePrefs } from "../../lib/prefs";
import { actions } from "../../lib/queries";
import { sfx } from "../../lib/sound";
import { splitTitle } from "../../lib/titles";
import { MenuButton, useMenu } from "../ContextMenu";
import { urgencyText } from "../Deadlines";
import { Icon } from "../Icon";
import { useItemMenus } from "../ItemMenus";
import { sparks } from "../realm/air/touch";
import { life } from "../realm/alive";
import { useGlide } from "../realm/moon/glide";
import { useAwake } from "./awake";
import { drawRoad, place } from "./road";
import "./today.css";

const LIGHT: Record<string, string> = { overdue: "235,60,70", critical: "215,38,61", warning: "238,138,58", safe: "222,210,186" };
interface Stone {
  d: DeadlineItem;
  at: number;
  side: number;
  days: number;
}

/**
 * What is due stands along the road of the coming days: a milestone at its distance, what is late
 * fallen across the way. One walks by pushing the scene, with the ruler or by picking a stone.
 */
export function Road({ items, compact = false, empty }: { items: DeadlineItem[]; compact?: boolean; empty: ReactNode }) {
  const t = useT();
  const loc = usePrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const size = useRef({ w: 0, h: 0 });
  useAwake(box);
  const open = useMemo(() => items.filter((d) => !d.completed).sort((a, b) => a.dueAt.localeCompare(b.dueAt)), [items]);
  // A stone keeps its side of the road when another one goes.
  const sides = useRef(new Map<string, number>());
  const stones = useMemo<Stone[]>(() => {
    const seen = new Map<number, number>();
    let late = 0;
    return open.map((d) => {
      const days = daysUntil(d.dueAt);
      if (days < 0) {
        const i = late++;
        return { d, days, at: 0.1 + i * 0.62, side: [-0.72, 0.62, -0.1, 0.85, -0.6][i % 5]! };
      }
      const n = seen.get(days) ?? 0;
      seen.set(days, n + 1);
      const side = sides.current.get(d.id) ?? (sides.current.size % 2 ? -1 : 1);
      sides.current.set(d.id, side);
      return { d, days, at: days + 0.05 * n, side: side * (1.4 + n * 0.8) };
    });
  }, [open]);
  const reach = Math.max(45, Math.min(370, (stones.at(-1)?.days ?? 0) + 8));
  const [pick, setPick] = useState<string | null>(null);
  const [day, setDay] = useState(0);
  const at = Math.max(0, stones.findIndex((s) => s.d.id === pick));
  const now = stones[at];
  const [fallen, setFallen] = useState<string | null>(null);

  const paint = (pos: number) => {
    const el = scene.current;
    const cv = canvas.current;
    const { w, h } = size.current;
    if (!el || !cv || !w) return;
    const c = cv.getContext("2d")!;
    const today = new Date();
    drawRoad(c, w, h, pos, today, loc, stones.filter((s) => s.at - pos < 26 && s.at - pos > -2.5).map((s) => ({ d: s.at, side: s.side, rgb: LIGHT[s.d.urgency ?? "safe"]! })));
    const u = Math.min(h / 420, w / 560) * 0.82;
    for (const b of el.querySelectorAll<HTMLElement>("[data-stone]")) {
      const s = stones[Number(b.dataset.stone)];
      if (!s) continue;
      const p = place(s.at, s.side, pos, w, h);
      const ahead = s.at - pos;
      const show = Math.max(0, Math.min(1, (ahead + 2.4) / 1.1)) * Math.max(0, Math.min(1, (90 - ahead) / 20));
      const k = Math.max(0.09, p.s * u);
      b.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) scale(${k.toFixed(4)})`;
      b.style.opacity = show.toFixed(2);
      b.style.visibility = show > 0.04 && p.x > -150 && p.x < w + 150 ? "" : "hidden";
      b.style.zIndex = String(Math.round(p.s * 1000));
      b.style.setProperty("--k", Math.min(1, 0.3 + p.s * 0.85).toFixed(3));
      b.style.setProperty("--un", (1 / k).toFixed(3));
    }
    if (range.current) {
      range.current.value = String(Math.round(pos * 10) / 10);
      range.current.style.setProperty("--at", String(Math.sqrt(Math.max(0, pos) / reach)));
    }
    const whole = Math.round(pos);
    setDay((d) => (d === whole ? d : whole));
  };
  const last = useRef(paint);
  last.current = paint;
  const glide = useGlide({
    from: 0,
    min: 0,
    max: reach,
    axis: "x",
    step: (e, l) => (-(e.clientX - l.clientX) * 1.1 + (e.pointerType === "mouse" ? (e.clientY - l.clientY) * 1.4 : 0)) / 46,
    paint: (p) => last.current(p),
    // Walked by hand: the plaque speaks of the stone one has come to.
    settle: (pos) => {
      if (now && (now.days < 0 ? pos === 0 : now.at - pos > -0.6 && now.at - pos < 3)) return;
      const next = pos ? stones.find((s) => s.days >= pos - 0.6) : stones[0];
      if (next) setPick(next.d.id);
    },
  });
  useEffect(() => {
    const el = scene.current!;
    const cv = canvas.current!;
    const fit = () => {
      const [w, h] = [el.clientWidth, el.clientHeight];
      const dpr = Math.min(2, devicePixelRatio || 1);
      size.current = { w, h };
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.getContext("2d")!.setTransform(dpr, 0, 0, dpr, 0, 0);
      last.current(glide.at());
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // The names on the arches are carved in the face of the app: drawn again once it is there.
    void document.fonts?.ready.then(() => last.current(glide.at()));
    return () => ro.disconnect();
  }, []);
  useEffect(() => last.current(glide.at()), [stones, loc]);

  const go = (i: number) => {
    const s = stones[(i + stones.length) % stones.length];
    if (!s) return;
    setPick(s.d.id);
    glide.to(s.days < 0 ? 0 : Math.max(0, s.at - 0.75));
  };
  const menus = useItemMenus();
  const settle = (s: Stone) => {
    if (fallen) return;
    const el = scene.current?.querySelector(`[data-stone="${stones.indexOf(s)}"]`)?.getBoundingClientRect();
    if (el && el.width > 4) sparks(el.left + el.width / 2, el.top + el.height / 2, ["#FFD9A3", "#F2EDE3", "#D7263D"], 22);
    sfx.seal();
    setFallen(s.d.id);
    setTimeout(
      () => {
        void menus.run(() => actions.toggleDeadline(s.d.id), t("sky.doneNamed", { title: splitTitle(s.d.title)[0] }), () => actions.toggleDeadline(s.d.id));
        setPick(stones[at + 1]?.d.id ?? null);
        setFallen(null);
      },
      life() === 0 ? 0 : 620,
    );
  };
  const date = new Date();
  date.setDate(date.getDate() + day);
  const soon = stones.filter((s) => s.days >= 0 && s.days <= 7).length;

  return (
    <div ref={box} className={`road night ${compact ? "is-compact" : ""}`}>
      <div ref={scene} className="road-scene" {...glide.bind}>
        <canvas ref={canvas} aria-hidden="true" />
        <p className="road-day">
          <b>{day === 0 ? t("home.today") : fmtDayMonth(date)}</b>
          <span>{day === 0 ? t(!soon ? "sky.roadSoon0" : soon === 1 ? "sky.roadSoon1" : "sky.roadSoon", { n: soon }) : `${fmtWeekday(date)}, ${relativeDays(day)}`}</span>
        </p>
        {stones.map((s, i) => (
          <Milestone key={s.d.id} s={s} i={i} on={now === s} gone={fallen === s.d.id} onPick={() => !glide.pushed() && go(i)} />
        ))}
        {day > 0 && (
          <button type="button" className="road-back" onClick={() => glide.to(0)} onPointerDown={(e) => e.stopPropagation()}>
            {t("sky.roadBack")}
          </button>
        )}
      </div>
      <div className="road-ruler">
        <div aria-hidden="true">
          {stones.map((s) => (
            <i key={s.d.id} className={now === s ? "is-on" : ""} style={{ left: `${Math.sqrt(Math.max(0, s.days) / reach) * 100}%`, color: `rgb(${LIGHT[s.d.urgency ?? "safe"]})` }} />
          ))}
          {[7, 14, 30, 60, 90, 180, 270]
            .filter((n) => n < reach * 0.9)
            .map((n) => {
              const d = new Date();
              d.setDate(d.getDate() + n);
              return (
                <span key={n} className={n === 14 || n === 60 || n === 270 ? "max-sm:hidden" : ""} style={{ left: `${Math.sqrt(n / reach) * 100}%` }}>
                  {d.toLocaleDateString(loc, { day: "numeric", month: "short" })}
                </span>
              );
            })}
        </div>
        {/* The square root gives the first week as much room as the three after it. */}
        <Walk reach={reach} range={range} label={t("sky.roadWalk")} say={day === 0 ? t("home.today") : fmtDayMonth(date)} onWalk={(d) => glide.to(d)} at={glide.at} />
      </div>
      {!now && <div className="road-plaque">{empty}</div>}
      {now && <Plaque key={now.d.id} s={now} n={at + 1} total={stones.length} gone={fallen === now.d.id} onStep={(k) => go(at + k)} onDone={() => settle(now)} />}
    </div>
  );
}

/** The ruler one walks along: a native slider laid over the marks, so that the keys work as well. */
function Walk({ reach, range, label, say, onWalk, at }: { reach: number; range: RefObject<HTMLInputElement | null>; label: string; say: string; onWalk: (d: number) => void; at: () => number }) {
  const slide = (e: Press<HTMLElement>) => {
    if (e.button) return;
    const el = e.currentTarget;
    const b = el.getBoundingClientRect();
    const to = (x: number) => onWalk(Math.round(Math.max(0, Math.min(1, (x - b.left) / b.width)) ** 2 * reach));
    e.preventDefault();
    range.current?.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    to(e.clientX);
    const move = (m: PointerEvent) => to(m.clientX);
    const up = () => (el.removeEventListener("pointermove", move), el.removeEventListener("pointerup", up), el.removeEventListener("pointercancel", up));
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <span className="road-walk" onPointerDown={slide}>
      <input
        ref={range}
        type="range"
        min={0}
        max={reach}
        step={0.1}
        defaultValue={0}
        aria-label={label}
        aria-valuetext={say}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 }[e.key];
          if (by === undefined && e.key !== "Home" && e.key !== "End") return;
          e.preventDefault();
          onWalk(e.key === "Home" ? 0 : e.key === "End" ? reach : Math.max(0, Math.min(reach, Math.round(at()) + by!)));
        }}
      />
    </span>
  );
}

const SHAPES = {
  academic: "M-78 0V-168C-78 -214 -40 -238 0 -250 40 -238 78 -214 78 -168V0Z",
  project: "M-80 0V-206L-64 -230H64L80 -206V0Z",
  renewal: "M-76 0V-170A76 76 0 0 1 76 -170V0Z",
  personal: "M-80 0L-72 -196C-60 -226 -24 -236 4 -232 40 -234 66 -220 74 -190L80 0Z",
};
function Milestone({ s, i, on, gone, onPick }: { s: Stone; i: number; on: boolean; gone: boolean; onPick: () => void }) {
  const t = useT();
  const menus = useItemMenus();
  const menu = useMenu(() => menus.deadline(s.d), s.d.title);
  const [title] = splitTitle(s.d.title);
  const late = s.days < 0;
  const u = s.d.urgency ?? "safe";
  const shape = SHAPES[s.d.category];
  return (
    <button
      type="button"
      data-stone={i}
      tabIndex={-1}
      className={`stone ${late ? "is-late" : ""} ${on ? "is-on" : ""} ${gone ? "is-gone" : ""}`}
      style={{ "--lit": `rgb(${LIGHT[u]})`, "--tilt": `${late ? (s.side > 0 ? 17 : -19) + (i % 3) * 3 : ((i * 37) % 5) - 2}deg` } as CSSProperties}
      onClick={onPick}
      aria-label={`${title}, ${relativeDays(s.days)}`}
      {...menu}
    >
      <span className="stone-body">
        <svg viewBox="-96 -262 192 270" aria-hidden="true">
          <path d={shape} transform="translate(11 2)" fill="#08080a" />
          <path className="stone-face" d={shape} />
          <path d={shape} transform="translate(0 -9) scale(.89 .93)" fill="none" stroke="#5d5548" strokeWidth="1.800" />
          <path d="M60 -8V-182M66 -8V-176M72 -8V-166M54 -8V-60M48 -8V-34M-70 -14h20M-70 -22h12M-68 -120h9l4 14" fill="none" stroke="#5d5548" strokeWidth="2" opacity=".75" />
          {late && <path d="M-22 -244L-6 -196 -30 -164 -2 -128 -18 -96M-6 -196L22 -180" fill="none" stroke="#1a171a" strokeWidth="3.500" />}
          <path className="stone-lit" d={shape} fill="none" />
          <path d="M-90 4c10-18 16-6 22-12M-60 5c4-14 9-8 12-16M70 5c4-16 10-10 18-15M38 5c2-8 6-8 9-13" fill="none" stroke="#d9d2c3" strokeWidth="2" opacity=".6" />
        </svg>
        <span className="stone-text">
          <b>{Math.abs(s.days)}</b>
          <small>{late ? t("deadlines.overdue") : t(s.days === 1 ? "sky.stoneDay" : "sky.stoneDays")}</small>
          <span>{title}</span>
        </span>
      </span>
      {(u === "critical" || u === "warning" || u === "overdue") && (
        <span className="stone-candle" aria-hidden="true">
          <span className="taper-flame">
            <svg viewBox="-12 -40 24 42">
              <path d="M0 1C-10 -2 -10 -13 -5 -20 -1.500 -26 -2 -32 0 -39 3 -31 9 -23 9.500 -13 10 -4 6 1 0 1Z" fill="#EE8A3A" />
              <path d="M0 0C-6 -2 -6.500 -9 -3 -15 -.8 -19 -.6 -23 .4 -28 2.500 -22 6 -17 6 -9 6 -3 4 0 0 0Z" fill="#FFE0A6" />
            </svg>
          </span>
          <i />
        </span>
      )}
      <span className="stone-tag">{title}</span>
    </button>
  );
}

/** What the stone says, close enough to be read, and what one can do about it. */
function Plaque({ s, n, total, gone, onStep, onDone }: { s: Stone; n: number; total: number; gone: boolean; onStep: (by: number) => void; onDone: () => void }) {
  const t = useT();
  const menus = useItemMenus();
  const menu = useMenu(() => menus.deadline(s.d), s.d.title);
  const [title, where] = splitTitle(s.d.title);
  const due = new Date(s.d.dueAt);
  // The same entries as the menu: one place decides how a date moves and how it is undone.
  const later = menus.deadline(s.d).flatMap((e) => (e && e !== "sep" && e.icon === "calendar" && e.children ? e.children : []));
  const quick = [later[0], later[2]].flatMap((e, i) => (e && e !== "sep" && e.run ? [{ run: e.run, label: t(i ? "sky.plusWeek" : "sky.plusDay") }] : []));
  return (
    <div className={`road-plaque ${gone ? "is-gone" : ""}`} {...menu}>
      <div className="min-w-0 flex-1">
        <p className={`text-[15px] font-semibold ${urgencyText[s.d.urgency ?? "safe"]}`}>
          {s.days < 0 ? t("sky.lateBy", { n: -s.days }) : <span className="capitalize-first inline-block">{relativeDays(s.days)}</span>}
          <span className="font-normal text-ivory-300">
            , {fmtWeekday(due)} {fmtDayMonth(due)}
          </span>
        </p>
        <h3 className="title mt-1 text-[clamp(1.35rem,2.4vw,1.9rem)] leading-tight text-ivory-50 [overflow-wrap:anywhere]">{title}</h3>
        <p className="mt-1 text-[14.5px] text-ivory-300">{where ?? t(`deadlines.cat.${s.d.category}`)}</p>
      </div>
      <div className="road-do">
        <button type="button" className="pill-red" onClick={onDone} disabled={gone}>
          {t("deadlines.markDone")}
        </button>
        {s.d.url && (
          <a href={s.d.url} target="_blank" rel="noreferrer noopener" className="pill-line">
            {t("menu.openLink")}
          </a>
        )}
        {quick.map((e, i) => (
          <button key={i} type="button" className="pill-ghost" onClick={e.run} title={t("menu.postpone")}>
            {e.label}
          </button>
        ))}
        <MenuButton build={() => menus.deadline(s.d)} label={t("menu.more")} />
      </div>
      {total > 1 && (
        <div className="road-step">
          <button type="button" className="pill-ghost size-10 px-0" onClick={() => onStep(-1)} aria-label={t("sky.stonePrev")}>
            <Icon name="next" className="size-4 rotate-180" />
          </button>
          <span className="num text-sm text-ivory-300">
            {n}/{total}
          </span>
          <button type="button" className="pill-ghost size-10 px-0" onClick={() => onStep(1)} aria-label={t("sky.stoneNext")}>
            <Icon name="next" className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
