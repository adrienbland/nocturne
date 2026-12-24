import type { TimelineItem, TimelineKind } from "@nocturne/shared";
import { memo, useId, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { fmtDayMonth, fmtWeekday, relativeDays, todayLocal } from "../../lib/date";
import { downloadIcs } from "../../lib/ics";
import { usePrefs } from "../../lib/prefs";
import { useTimeline } from "../../lib/queries";
import { splitTitle } from "../../lib/titles";
import { dayFrom, dayOfMs, eveningPhase, useDone, type Done } from "../realm/moon/days";
import { useGlide } from "../realm/moon/glide";
import { phaseTime } from "../realm/moon/heavens";
import { useTown } from "../realm/moon/place";
import { LoadError, Skeleton } from "../ui";
import "./today.css";

const STEP = 360 / 365.25;
const DAY = 86_400_000;
const at = (day: number, r: number): [number, number] => {
  const a = ((day * STEP - 90) * Math.PI) / 180;
  return [Math.cos(a) * r, Math.sin(a) * r];
};
const pt = (day: number, r: number) => at(day, r).map((v) => v.toFixed(1)).join(" ");
const spoke = (day: number, a: number, b: number) => `M${pt(day, a)}L${pt(day, b)}`;
const arc = (from: number, to: number, r: number) => `M${pt(from, r)}A${r} ${r} 0 ${(to - from) * STEP > 180 ? 1 : 0} 1 ${pt(to, r)}`;
const when = (s: string) => dayOfMs(s.length === 10 ? new Date(`${s}T12:00:00`).getTime() : Date.parse(s));
/** Hours of day at a latitude, close enough for a ring. */
const daylight = (i: number, lat: number) => {
  const d = dayFrom(i, 12);
  const n = (d.getTime() - new Date(d.getFullYear(), 0, 1).getTime()) / DAY;
  const dec = -23.44 * Math.cos((2 * Math.PI * (n + 10)) / 365.25) * (Math.PI / 180);
  return (24 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, -Math.tan((lat * Math.PI) / 180) * Math.tan(dec))));
};
const KINDS: TimelineKind[] = ["exam", "deadline", "boss", "unit"];
interface Mark {
  i: TimelineItem;
  d: number;
  end: number;
}

/**
 * The year as a wheel: the day looked at is always at the top, under the needle, and the wheel is
 * turned by hand. From the rim to the centre: the months, the days, the moons, what was done, the
 * lessons, what is due, the length of the days.
 */
export function YearWheel() {
  const t = useT();
  const tl = useTimeline();
  const loc = usePrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const done = useDone();
  const [day, setDay] = useState(0);
  const [mid, setMid] = useState(0);
  const [hidden, setHidden] = useState<ReadonlySet<TimelineKind>>(new Set());
  const wheel = useRef<SVGGElement>(null);
  const marks = useMemo<Mark[]>(
    () => (tl.data ?? []).map((i) => ({ i, d: when(i.start), end: i.end ? when(i.end) : when(i.start) })).sort((a, b) => a.d - b.d),
    [tl.data],
  );
  const shown = useMemo(() => marks.filter((m) => !hidden.has(m.i.kind)), [marks, hidden]);
  const glide = useGlide({
    from: 0,
    axis: "both",
    min: -3650,
    max: 3650,
    step: (e, l, el) => {
      const b = el.querySelector(".year-svg")!.getBoundingClientRect();
      const [cx, cy] = [b.left + b.width / 2, b.top + b.height / 2];
      const turn = Math.atan2(e.clientY - cy, e.clientX - cx) - Math.atan2(l.clientY - cy, l.clientX - cx);
      return (-Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI / STEP;
    },
    paint: (pos) => {
      if (wheel.current) wheel.current.style.transform = `rotate(${(-pos * STEP).toFixed(3)}deg)`;
      const n = Math.round(pos);
      setDay((d) => (d === n ? d : n));
      // The seam, half a year away, moves in steps.
      setMid((m) => (Math.abs(n - m) > 24 ? n : m));
    },
    settle: () => {},
  });
  if (tl.isError) return <LoadError onRetry={() => void tl.refetch()} />;
  if (!tl.data) return <Skeleton className="h-[30rem]" />;
  const date = dayFrom(day, 12);
  const here = shown.filter((m) => m.i.kind !== "unit" && m.d === day);
  const course = shown.find((m) => m.i.kind === "unit" && m.d <= day && m.end >= day);
  const dues = shown.filter((m) => m.i.kind !== "unit" && !m.i.done);
  const next = dues.filter((m) => m.d > day).slice(0, here.length ? 5 : 6);
  const was = day <= 0 ? done?.get(todayLocal(date)) : undefined;
  return (
    <div className="year">
      <div
        className="year-box night"
        role="slider"
        tabIndex={0}
        aria-label={t("sky.year")}
        aria-valuenow={day}
        aria-valuemin={-3650}
        aria-valuemax={3650}
        aria-valuetext={`${fmtWeekday(date)} ${fmtDayMonth(date)} ${date.getFullYear()}${here.length ? `, ${here.map((m) => m.i.title).join(", ")}` : ""}`}
        {...glide.bind}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -30, PageUp: 30 }[e.key];
          if (e.target !== e.currentTarget || (by === undefined && e.key !== "Home")) return;
          e.preventDefault();
          glide.to(by === undefined ? 0 : Math.round(glide.at()) + by);
        }}
      >
        <svg viewBox="-500 -500 1000 1000" className="year-svg" aria-hidden="true">
          <circle r="484" fill="#17161a" stroke="#d9d2c3" strokeWidth="2" />
          <circle r="478" fill="none" stroke="#d9d2c3" strokeWidth=".8" opacity=".5" />
          <circle r="414" fill="#100f13" stroke="#d9d2c3" strokeWidth="1.400" opacity=".9" />
          <g ref={wheel} className="year-turn">
            <Rings mid={mid} marks={shown} done={done} loc={loc} onDay={(d) => !glide.pushed() && glide.to(d)} />
          </g>
          <circle r="200" fill="#0b0b0e" stroke="#d9d2c3" strokeWidth="1.600" />
          <circle r="193" fill="none" stroke="#d9d2c3" strokeWidth=".7" opacity=".4" />
          {/* the needle */}
          <path d="M0 -418V-201" stroke="#EE4A60" strokeWidth="2.400" />
          <path d="M0 -468L-12 -498H12Z" fill="#EE4A60" stroke="#0b0b0e" strokeWidth="2" />
          <path d="M0 -416l-5 10h10z" fill="#EE4A60" />
        </svg>
        <div className="year-heart">
          <PhaseMark day={day} />
          <p className="text-[14px] text-ivory-300">{fmtWeekday(date)}</p>
          <p className="year-date">{fmtDayMonth(date)}</p>
          <p className="text-[14.5px] text-ivory-200">{day === 0 ? t("home.today") : `${date.getFullYear() !== new Date().getFullYear() ? `${date.getFullYear()}, ` : ""}${relativeDays(day)}`}</p>
          {here.slice(0, 2).map((m) => (
            <Link key={m.i.id} href={m.i.href} className="year-here" onPointerDown={(e) => e.stopPropagation()}>
              {splitTitle(m.i.title)[0]}
            </Link>
          ))}
          {!here.length && course && <p className="mt-1.5 line-clamp-2 text-[14px] text-ivory-300">{course.i.title}</p>}
          {!here.length && was && <p className="mt-1.5 text-[14px] text-ivory-300">{t("sky.wasDone", { c: was.contracts, h: was.habits, m: was.focus })}</p>}
        </div>
      </div>

      <div className="year-side">
        <Span day={day} dues={dues} onBack={() => glide.to(0)} />
        {here.length > 0 && (
          <ul className="mb-7">
            {here.map((m) => (
              <li key={m.i.id} className="paper mt-3 p-4">
                <p className="title text-[1.2rem] leading-tight [overflow-wrap:anywhere]">{splitTitle(m.i.title)[0]}</p>
                <p className="mt-1 text-[14px] text-ivory-300">{[splitTitle(m.i.title)[1], m.i.subtitle].filter(Boolean).join(", ") || t(`timeline.lane.${m.i.kind}` as MessageKey)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={m.i.href} className="pill-red">
                    {t("ops.open")}
                  </Link>
                  <button className="pill-line" onClick={() => downloadIcs({ title: m.i.title, start: m.i.start, location: m.i.kind === "exam" ? m.i.subtitle : null })}>
                    {t("menu.addCalendar")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {next.length > 0 && (
          <>
            <h2 className="title text-[18px] text-ivory-50">{t(day === 0 ? "sky.upNext" : "sky.afterThat")}</h2>
            <ol className="year-next">
              {next.map((m) => (
                <li key={m.i.id}>
                  <button type="button" onClick={() => glide.to(m.d)}>
                    <Sign kind={m.i.kind} />
                    <span className="min-w-0 flex-1">
                      <b>{splitTitle(m.i.title)[0]}</b>
                      <span>{fmtDayMonth(dayFrom(m.d, 12))}</span>
                    </span>
                    <span className="figure text-[1.7rem] text-ivory-100">+{m.d - day}</span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
        {!marks.length && <p className="voice text-[1.1rem] text-ivory-200">{t("sky.yearEmpty")}</p>}
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t("sky.rings")}>
          {KINDS.filter((k) => marks.some((m) => m.i.kind === k)).map((k) => (
            <button key={k} type="button" aria-pressed={!hidden.has(k)} className={hidden.has(k) ? "pill-ghost text-ivory-500 line-through" : "pill-line"} onClick={() => setHidden((h) => new Set(h.has(k) ? [...h].filter((x) => x !== k) : [...h, k]))}>
              <Sign kind={k} />
              {t(`timeline.lane.${k}` as MessageKey)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Between today and the day under the needle: what there is to work with. */
function Span({ day, dues, onBack }: { day: number; dues: Mark[]; onBack: () => void }) {
  const t = useT();
  const { work, ends } = useMemo(() => {
    let work = 0;
    let ends = 0;
    for (let i = Math.min(0, day) + 1; i <= Math.max(0, day); i++) {
      const w = dayFrom(i, 12).getDay();
      if (w % 6) work++;
      if (w === 6) ends++;
    }
    return { work, ends };
  }, [day]);
  const between = dues.filter((m) => m.d >= 0 && m.d < day).length;
  if (!day) return <p className="voice mb-7 text-[1.15rem] text-ivory-200">{t("sky.yearHint")}</p>;
  return (
    <div className="mb-7">
      <p className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="figure text-[4rem] leading-none text-ivory-50">{Math.abs(day)}</span>
        <span className="title text-[1.2rem] text-ivory-100">{t(day === 1 ? "sky.dayTo" : day === -1 ? "sky.daySince" : day > 0 ? "sky.daysTo" : "sky.daysSince")}</span>
      </p>
      <p className="mt-2 text-[15.5px] text-ivory-200">
        {ends ? t("sky.span", { w: work, e: ends }) : t("sky.spanWork", { w: work })}
        {between > 0 && ` ${t(between === 1 ? "sky.between1" : "sky.between", { n: between })}`}
      </p>
      <button type="button" className="pill-line mt-3" onClick={onBack}>
        {t("sky.roadBack")}
      </button>
    </div>
  );
}

const Rings = memo(function Rings({ mid, marks, done, loc, onDay }: { mid: number; marks: Mark[]; done: ReadonlyMap<string, Done> | null; loc: string; onDay: (d: number) => void }) {
  const id = useId();
  const { lat } = useTown();
  const [from, to] = [mid - 182, mid + 182];
  const sky = useMemo(() => {
    let days = "";
    let weeks = "";
    let sun = "";
    const months: { d: number; size: number; name: string; now: boolean }[] = [];
    for (let i = from; i <= to; i++) {
      const d = dayFrom(i, 12);
      if (d.getDay() === 1) weeks += spoke(i, 414, 394);
      else days += spoke(i, 414, d.getDay() % 6 ? 406 : 401);
      if (d.getDate() === 1 || i === from) {
        const size = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1;
        months.push({ d: i, size: Math.min(size, to - i + 1), name: d.toLocaleDateString(loc, { month: "long" }), now: d.getMonth() === new Date().getMonth() && d.getFullYear() === new Date().getFullYear() });
      }
      sun += spoke(i, 203, 203 + Math.max(0, daylight(i, lat) - 6.5) * 2.9);
    }
    const moons: { d: number; q: number }[] = [];
    for (const q of [0, 1, 2, 3]) {
      let ms = phaseTime(q / 4, dayFrom(from).getTime());
      while (dayOfMs(ms) <= to) (moons.push({ d: dayOfMs(ms), q }), (ms = phaseTime(q / 4, ms + 5 * DAY)));
    }
    return { days, weeks, sun, months, moons };
  }, [from, to, loc, lat]);
  const rays = useMemo(() => {
    let kept = "";
    let best = "";
    if (done)
      for (let i = Math.max(from, -182); i <= Math.min(0, to); i++) {
        const d = done.get(todayLocal(dayFrom(i, 12)));
        const v = d ? d.contracts * 1.5 + d.habits + d.focus / 25 : 0;
        if (v) v > 9 ? (best += spoke(i, 326, 360)) : (kept += spoke(i, 326, 330 + v * 3.2));
      }
    return { kept, best };
  }, [done, from, to]);
  const near = marks.filter((m) => m.end >= from && m.d <= to);
  const units = near.filter((m) => m.i.kind === "unit");
  const level: number[] = [];
  const pins = near
    .filter((m) => m.i.kind !== "unit")
    .map((m) => {
      let l = level.findIndex((end) => end < m.d - 4);
      if (l < 0) l = level.length < 3 ? level.length : 2;
      level[l] = m.d;
      return { ...m, r: 288 - l * 25 };
    });
  return (
    <>
      {sky.months.map((m, k) => (
        <g key={m.d} className="year-month" onClick={() => onDay(m.d)}>
          <path d={arc(m.d - 0.5, m.d + m.size - 0.5, 446)} fill="none" stroke={m.now ? "#5c1522" : k % 2 ? "#232127" : "#1b1a1f"} strokeWidth="62" />
          <path d={spoke(m.d - 0.5, 415, 477)} stroke="#d9d2c3" strokeWidth="1.400" opacity=".7" />
          <path id={`${id}${k}`} d={arc(m.d - 0.5, m.d + m.size - 0.5, 438)} fill="none" />
          {m.size > 14 && (
            <text className="year-name">
              <textPath href={`#${id}${k}`} startOffset="50%" textAnchor="middle">
                {m.name}
              </textPath>
            </text>
          )}
        </g>
      ))}
      <path d={sky.days} stroke="#d9d2c3" strokeWidth="1" opacity=".45" />
      <path d={sky.weeks} stroke="#f2ede3" strokeWidth="1.700" opacity=".85" />
      <circle r="365" fill="none" stroke="#d9d2c3" strokeWidth=".8" opacity=".35" />
      <circle r="324" fill="none" stroke="#d9d2c3" strokeWidth=".8" opacity=".5" />
      {sky.moons.map((m) => {
        const [x, y] = at(m.d, 380);
        const r = m.q % 2 ? 5 : 9.5;
        return (
          <g key={`${m.d}-${m.q}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(m.d * STEP).toFixed(1)})`}>
            <circle r={r} fill={m.q === 2 ? "#ece4d3" : "#0b0b0e"} stroke="#d9d2c3" strokeWidth="1.300" />
            {m.q === 2 && <path d="M-4 -3h5M-2 0h6M-5 3h6" stroke="#8d8675" strokeWidth="1.200" />}
            {m.q % 2 === 1 && <path d={`M0 ${-r}A${r} ${r} 0 0 ${m.q === 1 ? 1 : 0} 0 ${r}Z`} fill="#ece4d3" />}
          </g>
        );
      })}
      <path d={rays.kept} stroke="#d9d2c3" strokeWidth="2.600" opacity=".8" />
      <path d={rays.best} stroke="#EE4A60" strokeWidth="3" />
      {units.map((m, k) => (
        <path key={m.i.id} className="year-unit" d={arc(m.d - 0.4, Math.max(m.end, m.d) + 0.4, k % 2 ? 306 : 316)} stroke={m.i.done ? "#8f897d" : "#EE8A3A"} strokeWidth="7" fill="none" onClick={() => onDay(m.d)}>
          <title>{m.i.title}</title>
        </path>
      ))}
      <path d={sky.sun} stroke="#EE9A4A" strokeWidth="1.500" opacity=".62" />
      {/* today keeps its mark when the wheel is turned away */}
      {from <= 0 && to >= 0 && <path d={spoke(0, 203, 414)} stroke="#EE4A60" strokeWidth="1.600" strokeDasharray="3 6" />}
      {pins.map((m) => {
        const [x, y] = at(m.d, m.r);
        return (
          <g key={m.i.id} className={`year-pin ${m.i.done ? "is-done" : ""}`} onClick={() => onDay(m.d)}>
            <title>{m.i.title}</title>
            <path d={spoke(m.d, m.r + 10, 394)} stroke={m.i.kind === "exam" ? "#EE4A60" : "#d9d2c3"} strokeWidth="1.200" opacity=".55" />
            <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(m.d * STEP).toFixed(1)})`}>
              <circle r="19" fill="transparent" />
              <g className="year-sign">
                <SignShape kind={m.i.kind} />
              </g>
            </g>
          </g>
        );
      })}
    </>
  );
});

function SignShape({ kind }: { kind: TimelineKind }) {
  if (kind === "exam") return <path d="M0 13C-9 8 -11 2 -11 -10L0 -13 11 -10C11 2 9 8 0 13Z" fill="#D7263D" stroke="#f7d9dc" strokeWidth="1.500" />;
  if (kind === "deadline") return <path d="M0 -11L10 0 0 11 -10 0Z" fill="#ece4d3" stroke="#0b0b0e" strokeWidth="1.300" />;
  if (kind === "boss") return <path d="M-11 9V-9L-5 -2 0 -12 5 -2 11 -9V9Z" fill="#EE8A3A" stroke="#0b0b0e" strokeWidth="1.300" />;
  return <path d="M-11 -4h22v8h-22z" fill="#a49d90" />;
}
const Sign = ({ kind }: { kind: TimelineKind }) => (
  <svg viewBox="-15 -15 30 30" className="size-5 shrink-0" aria-hidden="true">
    <SignShape kind={kind} />
  </svg>
);

/** Her shape that evening, over the date. */
function PhaseMark({ day }: { day: number }) {
  const p = eveningPhase(day);
  const r = 15;
  const w = r * Math.cos(2 * Math.PI * p);
  return (
    <svg viewBox="-18 -18 36 36" className="mx-auto mb-1 size-8" aria-hidden="true">
      <circle r={r} fill="#1b1a1f" stroke="#8d8675" />
      <path d={`M0 ${-r}A${r} ${r} 0 0 ${p < 0.5 ? 1 : 0} 0 ${r}A${Math.abs(w).toFixed(2)} ${r} 0 0 ${p < 0.5 === w > 0 ? 0 : 1} 0 ${-r}Z`} fill="#ece4d3" />
    </svg>
  );
}
