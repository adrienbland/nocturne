import type { DayBlock, DayBlockKind, TodaySummary } from "@nocturne/shared";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { moonLitPath, moonPhase } from "../../lib/moon";
import { actions, useAction } from "../../lib/queries";
import { splitTitle } from "../../lib/titles";
import { setUi } from "../../lib/ui";
import { daySky } from "../realm/moon/heavens";
import { useTown } from "../realm/moon/place";
import { hm, inDays, when, type Coming } from "./next";
import "./today.css";

/**
 * The day as an astrolabe: midnight at the foot, noon at the head, the hand on now. On its rings:
 * what is written in the day, the sun and the moon of the town, what is due, the seals already set.
 * One draws on the ring to write something; the middle says what is under the hand, or what comes next.
 */
const TAU = Math.PI * 2;
const turn = (h: number) => (h / 24) * TAU + Math.PI;
const at = (h: number, r: number) => `${(Math.sin(turn(h)) * r).toFixed(2)} ${(-Math.cos(turn(h)) * r).toFixed(2)}`;
const hours = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
};
const clockOf = (h: number) => {
  const m = Math.min(1439, Math.round(h * 60));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const ofDate = (d: Date) => d.getHours() + d.getMinutes() / 60;
const band = (a: number, b: number, r0: number, r1: number) => {
  const big = b - a > 12 ? 1 : 0;
  return `M${at(a, r0)}A${r0} ${r0} 0 ${big} 1 ${at(b, r0)}L${at(b, r1)}A${r1} ${r1} 0 ${big} 0 ${at(a, r1)}Z`;
};
const arc = (a: number, b: number, r: number) => `M${at(a, r)}A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${at(b, r)}`;
const spokes = (a: number, b: number, r0: number, r1: number, every: number) => {
  let d = "";
  for (let h = a + every / 2; h < b; h += every) d += `M${at(h, r0)}L${at(h, r1)}`;
  return d;
};

/** Blocks that overlap share the band. */
function lanes(blocks: DayBlock[]) {
  const ends = [0, 0];
  let group: { b: DayBlock; from: number; to: number; lane: number; split: boolean }[] = [];
  return [...blocks]
    .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end))
    .map((b) => {
      const [from, to] = [hours(b.start), Math.max(hours(b.start) + 0.25, hours(b.end))];
      if (from >= ends[0]! && from >= ends[1]!) ((group = []), (ends[0] = ends[1] = 0));
      const lane = from >= ends[0]! ? 0 : 1;
      ends[lane] = Math.max(ends[lane]!, to);
      const it = { b, from, to, lane, split: false };
      group.push(it);
      if (lane) group.forEach((g) => (g.split = true));
      else it.split = group.some((g) => g.split);
      return it;
    });
}

const KINDS: DayBlockKind[] = ["school", "work", "focus", "personal"];
const [IN, OUT] = [178, 224];

export function Astrolabe({ d, blocks, next }: { d: TodaySummary; blocks: DayBlock[]; next: Coming[] }) {
  const t = useT();
  const id = useId();
  const town = useTown();
  const svg = useRef<SVGSVGElement>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // On the minute: the hand moves by a quarter of a degree and nothing runs in between.
    let timer = 0;
    const tick = () => {
      if (!document.hidden) setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 30);
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 30);
    const back = () => !document.hidden && setNow(new Date());
    document.addEventListener("visibilitychange", back);
    return () => (clearTimeout(timer), document.removeEventListener("visibilitychange", back));
  }, []);
  const today = todayLocal(now);
  const h = ofDate(now);
  const sky = useMemo(() => {
    const from = new Date(`${today}T00:00`).getTime();
    return daySky(from, from + 86_400_000, town);
  }, [today, town]);
  const hourOf = (ms: number) => ofDate(new Date(ms));
  const list = useMemo(() => lanes(blocks), [blocks]);
  /** The arcs of the sky where a light is up. */
  const up = (rise: number | null, set: number | null, isUp: boolean): [number, number][] => {
    const [a, b] = [rise === null ? null : hourOf(rise), set === null ? null : hourOf(set)];
    if (a === null && b === null) return isUp ? [[0, 23.99]] : [];
    if (a === null) return [[0, b!]];
    if (b === null) return [[a, 23.99]];
    return a < b ? [[a, b]] : [[0, b], [a, 23.99]];
  };
  const sun = up(sky.sunrise, sky.sunset, sky.curve[72]!.sun > 0);
  const moon = up(sky.moonrise, sky.moonset, sky.curve[72]!.moon > 0);
  const due = d.deadlines.filter((x) => !x.completed && todayLocal(new Date(x.dueAt)) === today).map((x) => ({ x, h: ofDate(new Date(x.dueAt)) }));
  const kept = d.contracts.filter((c) => c.completed && c.completedAt && todayLocal(new Date(c.completedAt)) === today).map((c) => ({ c, h: ofDate(new Date(c.completedAt!)) }));

  /* Drawing on the ring. */
  const [over, setOver] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ a: number; b: number; done: boolean } | null>(null);
  const spot = (e: { clientX: number; clientY: number }) => {
    const b = svg.current!.getBoundingClientRect();
    const [x, y] = [((e.clientX - b.left) / b.width) * 540 - 270, ((e.clientY - b.top) / b.height) * 540 - 270];
    return { r: Math.hypot(x, y), h: ((((Math.atan2(x, -y) - Math.PI) / TAU) * 24) % 24 + 24) % 24 };
  };
  const start = useRef<{ h: number; last: number; far: boolean } | null>(null);
  const snap = (v: number) => Math.max(0, Math.min(24, Math.round(v * 4) / 4));
  const down = (e: PointerEvent) => {
    if (e.button) return;
    const s = spot(e);
    if (s.r < IN - 14 || s.r > OUT + 22 || (e.target as Element).closest("[data-block]")) return;
    start.current = { h: s.h, last: s.h, far: false };
    svg.current!.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const n = spot(e);
    // Followed step by step, midnight is a wall.
    const by = ((n.h - s.last + 36) % 24) - 12;
    s.last = Math.max(0, Math.min(24, s.last + by));
    if (!s.far && Math.abs(s.last - s.h) < 0.15) return;
    s.far = true;
    const [a, b] = [snap(Math.min(s.h, s.last)), snap(Math.max(s.h, s.last))];
    setDraft({ a: Math.min(a, 23.75), b: Math.max(b, a + 0.25), done: false });
  };
  const upHand = () => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (s.far) setDraft((v) => v && { ...v, done: true });
    else {
      const a = Math.min(23, Math.floor(s.h * 2) / 2);
      setDraft({ a, b: a + 1, done: true });
    }
  };
  const hovered = list.find((x) => x.b.id === over);
  const pin = over?.startsWith("due:") ? due.find((x) => `due:${x.x.id}` === over) : null;

  return (
    <section className="astro" aria-labelledby="h-day">
      <div className="astro-head">
        <h2 className="title text-[1.35rem]" id="h-day">
          {t("day.title")}
        </h2>
        <button className="link" onClick={() => setUi({ day: true })}>
          {t("common.edit")}
        </button>
      </div>
      <div className="astro-plate night">
        <svg
          ref={svg}
          viewBox="-270 -270 540 540"
          role="img"
          aria-label={`${t("sky.astro")}. ${blocks.map((b) => `${b.start} ${b.title}`).join(", ")}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={upHand}
          onPointerCancel={() => ((start.current = null), setDraft(null))}
          className={draft && !draft.done ? "is-drawing" : ""}
        >
          <circle r="243" className="plate" />
          <circle r="141" className="well" />
          {/* night and day, in strokes */}
          <path d={spokes(0, 24, 149, 171, 0.2)} className="dark" />
          {sun.map(([a, b]) => (
            <path key={a} d={band(a, b, 148, 172)} className="under" />
          ))}
          {sun.map(([a, b]) => (
            <path key={a} d={spokes(a, b, 149, 171, 0.2)} className="light" />
          ))}
          {moon.map(([a, b]) => (
            <path key={a} d={arc(a, b, 160)} className="moonway" />
          ))}
          <g transform={`translate(${at(hourOf(sky.top), 160).replace(" ", ",")})`}>
            <circle r="9.500" className="moondisc" />
            <path d={moonLitPath(moonPhase(now), 8.500)} transform="translate(-8.500 -8.500)" className="moonlit" />
          </g>
          {/* the hours */}
          <path d={Array.from({ length: 96 }, (_, i) => `M${at(i / 4, 228)}L${at(i / 4, i % 12 === 0 ? 243 : i % 4 === 0 ? 236 : 231)}`).join("")} className="ticks" />
          {Array.from({ length: 8 }, (_, i) => (
            <text key={i} transform={`translate(${at(i * 3, 257).replace(" ", ",")})`} dy="5.500" textAnchor="middle" className="hour">
              {i * 3}
            </text>
          ))}
          <path d={arc(0, 23.99, IN)} className="ring" />
          <path d={arc(0, 23.99, OUT)} className="ring" />
          {/* gone, up to now */}
          <path d={arc(0, Math.max(0.05, h), 145)} className="gone" />

          {list.map(({ b, from, to, lane, split }, i) => {
            const [r0, r1] = split ? (lane ? [IN + 2, (IN + OUT) / 2 - 1] : [(IN + OUT) / 2 + 1, OUT - 2]) : [IN + 2, OUT - 2];
            const on = from <= h && h < to;
            const past = to <= h;
            const mid = ((from + to) / 2) % 24;
            // Read from the left whichever side it is on: over the top going right, under the foot going left.
            const low = mid < 6 || mid > 18;
            const r = (r0 + r1) / 2 + (low ? 4.500 : -4.500);
            const room = (((to - from) / 24) * TAU * r - 12) / 7.4;
            const path = low ? `M${at(to, r)}A${r} ${r} 0 ${to - from > 12 ? 1 : 0} 0 ${at(from, r)}` : arc(from, to, r);
            return (
              <g key={b.id} data-block className={`block k-${b.kind} ${on ? "is-on" : past ? "is-past" : ""} ${over === b.id ? "is-over" : ""}`} style={{ animationDelay: `${120 + i * 50}ms` }} onPointerEnter={() => setOver(b.id)} onPointerLeave={() => setOver(null)} onClick={() => setUi({ day: true })}>
                <path d={band(from, to, r0, r1)} className="body" />
                {!on && !past && <path d={spokes(from, to, r0 + 2, r1 - 2, 0.075)} className="cut" />}
                {room >= 5 && (
                  <>
                    <path id={`${id}${i}`} d={path} fill="none" />
                    <text className="name">
                      <textPath href={`#${id}${i}`} startOffset="50%" textAnchor="middle">
                        {b.title.length > room ? `${b.title.slice(0, Math.max(3, Math.floor(room) - 1)).trimEnd()}…` : b.title}
                      </textPath>
                    </text>
                  </>
                )}
              </g>
            );
          })}
          {draft && (
            <g className="draft">
              <path d={band(draft.a, draft.b, IN - 3, OUT + 3)} />
            </g>
          )}
          {kept.map(({ c, h: k }) => (
            <g key={c.id} transform={`translate(${at(k, 145).replace(" ", ",")})`} className="kept">
              <title>{`${clockOf(k)}, ${c.title}`}</title>
              <circle r="5.500" />
              <path d="M-2.300 .2l1.700 1.700 3-3.400" />
            </g>
          ))}
          {due.map(({ x, h: k }) => (
            <g key={x.id} data-block transform={`translate(${at(k, 232).replace(" ", ",")})`} className="due" onPointerEnter={() => setOver(`due:${x.id}`)} onPointerLeave={() => setOver(null)}>
              <path d="M0 -10 8 0 0 10 -8 0Z" />
            </g>
          ))}
          <g className="needle" style={{ transform: `rotate(${((h / 24) * 360 + 180).toFixed(2)}deg)` }}>
            <path d="M-3 -141 0 -246 3 -141Z" />
            <circle cy="-141" r="5" />
          </g>
        </svg>
        <div className={`astro-heart ${draft?.done ? "is-form" : ""}`}>
          {draft?.done ? (
            <Write a={draft.a} b={draft.b} onClose={() => setDraft(null)} />
          ) : draft ? (
            <p className="figure text-[2.1rem]">
              {clockOf(draft.a)} <span className="block text-[1.5rem] text-ivory-300">{clockOf(draft.b)}</span>
            </p>
          ) : hovered ? (
            <div key={hovered.b.id} className="astro-word">
              <p className="num text-[15px] text-ivory-300">
                {hovered.b.start} – {hovered.b.end}
              </p>
              <p className="title mt-1.5 line-clamp-4 text-[1.2rem] leading-tight text-ivory-50 [overflow-wrap:anywhere]">{hovered.b.title}</p>
              <p className="mt-1.5 text-sm text-ivory-300">{hovered.b.place ?? t(`day.kind.${hovered.b.kind}`)}</p>
            </div>
          ) : pin ? (
            <div key={pin.x.id} className="astro-word">
              <p className="num text-[15px] text-crimson-400">{clockOf(pin.h)}</p>
              <p className="title mt-1.5 line-clamp-4 text-[1.2rem] leading-tight text-ivory-50 [overflow-wrap:anywhere]">{splitTitle(pin.x.title)[0]}</p>
            </div>
          ) : (
            <Next list={next} />
          )}
        </div>
      </div>
      <p className="astro-help">{t("sky.astroHelp")}</p>
      {/* the arcs are too narrow for every name on a phone */}
      <ul className="mt-3 md:hidden">
        {blocks
          .filter((b) => hours(b.end) > h)
          .slice(0, 4)
          .map((b) => (
            <li key={b.id} className="row flex items-baseline gap-3 py-2 text-[15px]">
              <span className="num w-[6.4rem] shrink-0 text-ivory-300">
                {b.start} – {b.end}
              </span>
              <span className={`min-w-0 flex-1 ${hours(b.start) <= h ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{b.title}</span>
            </li>
          ))}
      </ul>
    </section>
  );
}

/** What comes next, big enough to read from across the room; the one after, small. */
function Next({ list }: { list: Coming[] }) {
  const t = useT();
  const [c, then] = list;
  if (!c) return <p className="voice text-[17px] leading-snug text-ivory-200">{t("home.nothingNext")}</p>;
  const on = c.at <= new Date();
  const days = inDays(c);
  const body = (
    <>
      <span className="block text-[15px] text-ivory-300">{on ? t(c.end ? "sky.nowUntil" : "home.nowOn") : t("home.next")}</span>
      <span className="figure mt-1.5 block text-[3.5rem] leading-[0.85] text-ivory-50">{days > 1 ? days : hm(on && c.end ? c.end : c.at)}</span>
      <span className="mt-1.5 block text-sm text-ivory-300">{days > 1 ? `${t("home.days")}, ${when(c)}` : on && c.end ? "" : days === 1 ? t("home.tomorrow") : c.end ? t("home.until", { t: hm(c.end) }) : ""}</span>
      <span className="title mt-2.5 line-clamp-3 text-[1.05rem] leading-tight text-ivory-50 [overflow-wrap:anywhere]">{c.title}</span>
      {c.where && <span className="mt-1 line-clamp-1 text-[13px] text-ivory-300">{c.where}</span>}
    </>
  );
  return (
    <div className="astro-word">
      {c.href ? (
        <Link href={c.href} className="block">
          {body}
        </Link>
      ) : (
        <button type="button" className="block w-full" onClick={() => setUi({ day: true })}>
          {body}
        </button>
      )}
      {then && (
        <p className="mx-auto mt-2 max-w-[11rem] truncate text-[13px] text-ivory-300" title={then.title}>
          {t("home.after")} <span className="text-ivory-100">{then.title}</span>
        </p>
      )}
    </div>
  );
}

/** What is written where one has just drawn. */
function Write({ a, b, onClose }: { a: number; b: number; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DayBlockKind>("personal");
  const create = useAction(actions.createBlock);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) create.mutate({ title: title.trim(), start: clockOf(a), end: clockOf(b), kind, date: todayLocal() }, { onSuccess: onClose });
      }}
      onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), onClose())}
    >
      <p className="num text-[15px] text-ivory-200">
        {clockOf(a)} – {clockOf(b)}
      </p>
      <input className="field mt-2 h-10 text-center" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("sky.write")} aria-label={t("common.title")} maxLength={200} />
      <div className="mt-1.5 flex flex-wrap justify-center" role="group">
        {KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} className="astro-kind" onClick={() => setKind(k)}>
            {t(`day.kind.${k}`)}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-center gap-1.5">
        <button className="pill-red h-10 px-3.5" disabled={!title.trim() || create.isPending}>
          {t("common.add")}
        </button>
        <button type="button" className="pill-ghost h-10 px-2.5" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
