import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../../../lib/date";
import { moonLitPath, moonPhaseName } from "../../../lib/moon";
import { usePrefs } from "../../../lib/prefs";
import { useOverlay } from "../../Overlay";
import { useLife } from "../alive";
import { lastPress, sparks } from "../air/touch";
import { useNight } from "../secrets/queries";
import { whisper } from "../secrets/whisper";
import { Counted } from "./Counted";
import { dayFrom, dayOfMs, useDone } from "./days";
import { seen, type Mat } from "./engine";
import { Firmament } from "./Firmament";
import { NAMES } from "./ground";
import { ageAt, daySky, eclipses, lights, moonNow, phaseTime, type Day } from "./heavens";
import { Hours } from "./Hours";
import { Moon } from "./Moon";
import { Nights } from "./Nights";
import { setTown, TOWNS, useTown } from "./place";
import { Ribbon } from "./Ribbon";
import "./moon.css";

const DAY = 86_400_000;
const MOONS = [0, 0.25, 0.5, 0.75] as const;
const PAD = 1.2;
const LABELS = NAMES.filter((n) => n.k !== "a");
const FEW = LABELS.filter((n) => /^(Mer (des Pluies|des Crises|du Nectar|des Nuées|de Moscou|de la Tranq)|Océan|Tycho|Platon|Korolev|Tsiol|Mer Or)/.test(n.n));

/** When she is best seen on a day: as high as she goes in the dark, or by daylight if she is never up at night. */
function best(sky: Day) {
  let at = sky.top;
  let height = 4;
  for (const c of sky.curve) if (c.sun < -5 && c.moon > height) ((height = c.moon), (at = c.t));
  return at;
}

/** Opened by any moon of the app: she comes from there and fills the sky. Days on a ribbon, hours on a curve. */
export function Observatory({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { bloodmoon, lang } = usePrefs();
  const fr = lang === "fr";
  const life = useLife();
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const stand = useRef<HTMLDivElement>(null);
  const names = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  const stats = useNight().data;
  const done = useDone();
  const town = useTown();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const [day, setDay] = useState(0);
  const [hand, setHand] = useState<number | null>(null);
  const [named, setNamed] = useState(false);
  const [figures, setFigures] = useState(true);
  const [home, setHome] = useState(0);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  useLayoutEffect(() => {
    const el = stage.current!;
    const fit = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  /* When: the day of the ribbon, at the hour of the hand, or else at her best. */
  const [from, to] = [dayFrom(day).getTime(), dayFrom(day + 1).getTime()];
  const sky = useMemo(() => daySky(from, to, town), [from, to, town]);
  const nowUp = useMemo(() => lights(now, town).moon.alt > 3, [now, town]);
  const ms = hand ?? (day === 0 && nowUp ? now : best(sky));
  const moon = moonNow(ms);
  const above = useMemo(() => lights(ms, town).moon, [ms, town]);
  const shadow = useMemo(() => eclipses(Date.now() - 200 * DAY, 9, 6), []);
  const red = useMemo(() => new Map(shadow.map((e) => [dayOfMs(e.at), e.kind] as const)), [shadow]);
  const eclipse = shadow.find((e) => Math.abs(e.at - ms) < 2.4 * 3_600_000);

  /* Where she is on the page. */
  const wide = size.w >= 1000;
  const base = wide ? Math.min(size.w * 0.18, (size.h - 430) * 0.46) : Math.min(size.w * 0.34, 190);
  const r = Math.round(base * (384_400 / moon.km) ** 1.4);
  const spot = wide ? { x: Math.round(size.w * 0.27), y: Math.round(72 + (size.h - 412) / 2) } : { x: Math.round(size.w / 2), y: Math.round(base + 92) };
  // An eclipse is looked at even when it happens under the ground from here.
  const sunk = above.alt < 0;
  const view = { ...spot, r, k: wide ? 8.5 : 7, quiet: wide ? { x: size.w * 0.54, y: 70, w: size.w * 0.42, h: size.h - 70 } : { x: 0, y: base * 2 + 90, w: size.w, h: size.h } };

  /* The way in: from the moon that was pressed. */
  useLayoutEffect(() => {
    const press = lastPress();
    if (!life) return;
    const at = press ?? { x: innerWidth / 2, y: 0 };
    const far = Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y));
    box.current!.animate([{ clipPath: `circle(0px at ${at.x}px ${at.y}px)` }, { clipPath: `circle(${far}px at ${at.x}px ${at.y}px)` }], { duration: 420, easing: "cubic-bezier(.5,0,.2,1)" });
    stand.current!.animate([{ transform: `translate(${at.x - spot.x}px, ${at.y - spot.y}px) scale(.3)` }, { transform: "none" }], { duration: 640, easing: "cubic-bezier(.2,.85,.2,1)" });
  }, []);

  /* Moves. */
  const timer = useRef(0);
  useEffect(() => () => clearInterval(timer.current), []);
  const goDay = useCallback((i: number) => (clearInterval(timer.current), setDay(i), setHand(null), setHome((v) => v + 1)), []);
  const upTop = useCallback(() => box.current!.scrollTo({ top: 0, behavior: life ? "smooth" : "auto" }), [life]);
  const back = useCallback((i: number) => (goDay(i), upTop()), [goDay, upTop]);
  const goHour = (at: number) => (clearInterval(timer.current), setHand(at));
  /** Played from her first bite to the deepest of it, in about three seconds. */
  const goEclipse = (at: number) => {
    clearInterval(timer.current);
    upTop();
    setDay(dayOfMs(at));
    setHome((v) => v + 1);
    if (!life) return setHand(at);
    let left = 34;
    const long = 112 * 60_000;
    setHand(at - long);
    timer.current = window.setTimeout(() => {
      timer.current = window.setInterval(() => {
        left--;
        setHand(at - (long * left) / 34);
        if (left <= 0) clearInterval(timer.current);
      }, 85);
    }, 700);
  };

  /* The names of her seas follow her as she turns. */
  const rot = useRef<Mat | null>(null);
  const place = useCallback(() => {
    const el = names.current;
    const m = rot.current;
    if (!el || !m) return;
    const R = Number(el.dataset.r);
    const list = R < 170 ? FEW : LABELS;
    for (const [i, n] of list.entries()) {
      const s = el.children[i] as HTMLElement | undefined;
      if (!s) return;
      const [x, y, z] = seen(m, ...n.at);
      s.style.opacity = String(Math.max(0, Math.min(1, (z - 0.22) * 4)));
      s.style.transform = `translate(${(x * R).toFixed(1)}px, ${(-y * R).toFixed(1)}px) translate(${n.k === "s" ? "-50%" : "7px"}, -50%)`;
    }
  }, []);
  const onView = useCallback((m: Mat) => ((rot.current = m), place()), [place]);
  useLayoutEffect(place);
  const poke = (e: { clientX: number; clientY: number }) => {
    const b = stand.current!.getBoundingClientRect();
    const m = rot.current;
    if (!m) return;
    const [x, y] = [(e.clientX - b.left) / r, -(e.clientY - b.top) / r];
    for (const n of NAMES) {
      if (n.k !== "a") continue;
      const [a, c, z] = seen(m, ...n.at);
      if (z < 0.1 || Math.hypot(a - x, c - y) * r > 13) continue;
      sparks(e.clientX, e.clientY, ["#F2EDE3", "#C9C3B6"], 9);
      return whisper(t(`sky.${n.n.split("|")[1]!.toLowerCase().replace(" ", "")}` as "sky.apollo11"));
    }
  };

  /* Words. */
  const locale = fr ? "fr-FR" : "en-GB";
  const num = (n: number, digits = 0) => n.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const hm = (at: number) => new Date(at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const name = moonPhaseName(moon.phase);
  const d = dayFrom(day, 12);
  const thisYear = d.getFullYear() === new Date(now).getFullYear();
  const age = ageAt(ms);
  const near = Math.abs(moon.phase - 0.5) < 0.03 && moon.km < 361_500 ? "sky.super" : moon.km < 366_000 ? "sky.near" : moon.km > 404_000 ? "sky.far" : null;
  const seek = from + 12 * 3_600_000;
  const next = useMemo(
    () =>
      MOONS.map((p) => ({ p, at: phaseTime(p, seek) }))
        .sort((a, b) => a.at - b.at)
        .slice(0, 4),
    [seek],
  );
  // The next one, and the next that covers her whole.
  const reds = useMemo(() => {
    const a = shadow.find((e) => e.at > Math.max(seek, Date.now() - DAY)) ?? shadow.at(-1)!;
    const b = shadow.find((e) => e.at > a.at && e.kind === "total");
    return b && a.kind !== "total" ? [a, b] : [a];
  }, [shadow, seek]);
  const sameClock = Math.abs(town.lon / 15 + new Date(ms).getTimezoneOffset() / 60) < 3;
  const atNow = day === 0 && hand === null;

  return (
    <div className="obs night" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t("sky.title")}>
      <div className="obs-stage" ref={stage}>
        <Firmament ms={ms} place={town} view={sunk && eclipse ? { ...view, k: 0 } : view} figures={figures} fr={fr}>
          <div className="obs-moon" ref={stand} style={{ left: spot.x, top: spot.y }} onClick={poke}>
            <Moon r={r} at={ms} lean={-above.lean} pad={[r * PAD, r * PAD, r * PAD, r * PAD]} blood={bloodmoon} grab hold={home} onView={onView} halo={1.1} />
            {named && (
              <div className="obs-names" ref={names} data-r={r} aria-hidden="true">
                {(r < 170 ? FEW : LABELS).map((n) => (
                  <span key={n.n} className={n.k === "s" ? "is-sea" : "is-crater"}>
                    {n.n.split("|")[fr ? 0 : 1]}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Firmament>

        <header className="obs-bar">
          <p className="title text-[17px] text-ivory-100">{t("sky.title")}</p>
          <Where />
          <button type="button" className="pill-line h-10" onClick={onClose}>
            {t("common.close")}
          </button>
        </header>
        <div className="obs-gap" style={{ height: wide ? 0 : base * 2 + 52 }} />

        <div className="obs-words">
          <p className="obs-when">
            {fmtWeekday(d)} {fmtDayMonth(d)}
            {thisYear ? "" : ` ${d.getFullYear()}`}, {hm(ms)}
          </p>
          <h2 className="display obs-name" aria-live="polite" key={eclipse && moon.lit > 0.97 ? "red" : name}>
            {eclipse && moon.lit > 0.97 ? t(`sky.eclipse.${eclipse.kind}`) : t(`moon.${name}`)}
          </h2>
          <p className="voice obs-mood">{eclipse && moon.lit > 0.97 ? t(sunk ? "sky.eclipse.sunk" : "sky.eclipse.up") : t(`night.mood.${name}`)}</p>
          <dl className="obs-facts">
            <Fact label={t("night.lit")} value={`${num(moon.lit * 100)}${fr ? "\u00a0" : ""}%`} />
            <Fact label={t("night.age")} value={t(age < 2 ? "sky.day1" : "night.days", { n: num(age, 1) })} />
            <Fact label={t("sky.distance")} value={`${num(Math.round(moon.km / 100) * 100)} km`} more={near && t(near)} />
            <Fact label={t("sky.moonrise")} value={sky.moonrise === null ? t("sky.notToday") : hm(sky.moonrise)} />
            <Fact label={t("sky.moonset")} value={sky.moonset === null ? t("sky.notToday") : hm(sky.moonset)} />
            <Fact label={t("sky.top")} value={hm(sky.top)} more={t("sky.degrees", { n: Math.round(sky.height) })} />
          </dl>
          <div className="obs-tools">
            <Toggle on={figures} onClick={() => setFigures(!figures)}>
              {t("sky.figures")}
            </Toggle>
            <Toggle on={named} onClick={() => setNamed(!named)}>
              {t("sky.names")}
            </Toggle>
            {!atNow && (
              <button type="button" className="pill-red h-10" onClick={() => back(0)}>
                {t("sky.now")}
              </button>
            )}
          </div>
        </div>

        <div className="obs-foot">
          <div className="obs-next">
            {next.map((e) => (
              <button key={e.p} type="button" className="obs-event" onClick={() => back(dayOfMs(e.at))}>
                <Disc phase={e.p} />
                <span>
                  <b>{t(`moon.${moonPhaseName(e.p)}`)}</b>
                  {new Date(e.at).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })}, {hm(e.at)}
                </span>
              </button>
            ))}
            {reds.map((e) => (
              <button key={e.at} type="button" className="obs-event is-red" onClick={() => goEclipse(e.at)}>
                <Disc phase={0.5} red />
                <span>
                  <b>{t(`sky.eclipse.${e.kind}`)}</b>
                  {new Date(e.at).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}, {hm(e.at)}
                </span>
              </button>
            ))}
            <label className="obs-event is-date">
              <span>
                <b>{t("sky.date")}</b>
                <input type="date" className="obs-date" value={todayLocal(d)} min="1900-01-01" max="2099-12-31" onChange={(e) => e.target.value.length === 10 && e.target.valueAsNumber > -2.3e12 && goDay(dayOfMs(new Date(`${e.target.value}T12:00`).getTime()))} />
              </span>
            </label>
          </div>
          <Hours sky={sky} from={from} to={to} at={ms} now={day === 0 ? now : null} onAt={goHour} hm={hm} />
          <Ribbon day={day} onDay={goDay} done={done} red={red} min={-46_000} max={27_000} />
          {!sameClock && <p className="obs-clock">{t("sky.clock", { town: town.name })}</p>}
        </div>
      </div>

      <div className="obs-in">
        <Nights lang={lang} onDay={back} />
        {stats && <Counted s={stats} num={num} now={new Date(now)} />}
      </div>
    </div>
  );
}

function Fact({ label, value, more }: { label: string; value: ReactNode; more?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="title">{value}</dd>
      {more && <dd className="obs-more">{more}</dd>}
    </div>
  );
}
function Disc({ phase, red }: { phase: number; red?: boolean }) {
  return (
    <svg viewBox="0 0 34 34" className="obs-disc" aria-hidden="true" style={red ? ({ "--lit": "#d9503f" } as CSSProperties) : undefined}>
      <circle cx="17" cy="17" r="16" />
      <path d={moonLitPath(phase, 15)} transform="translate(2 2)" />
    </svg>
  );
}
function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="obs-toggle" onClick={onClick}>
      <i aria-hidden="true" />
      {children}
    </button>
  );
}

/** From where one looks: a town of the list, or two numbers. Kept on this device, never asked to it. */
function Where() {
  const t = useT();
  const town = useTown();
  const known = TOWNS.some((x) => x.name === town.name);
  const [own, setOwn] = useState(!known);
  const [lat, setLat] = useState(String(town.lat));
  const [lon, setLon] = useState(String(town.lon));
  const [bad, setBad] = useState(false);
  const save = () => {
    const [a, b] = [Number(lat.replace(",", ".")), Number(lon.replace(",", "."))];
    const ok = lat.trim() !== "" && lon.trim() !== "" && Math.abs(a) <= 90 && Math.abs(b) <= 180;
    setBad(!ok);
    if (ok) setTown({ name: t("sky.elsewhere"), lat: a, lon: b });
  };
  return (
    <div className="obs-where">
      <label>
        <span className="obs-where-word">{t("sky.from")}</span>
        <select
          className="field"
          aria-label={t("sky.town")}
          value={own ? "" : town.name}
          onChange={(e) => {
            const v = TOWNS.find((x) => x.name === e.target.value);
            setOwn(!v);
            if (v) (setTown(v), setLat(String(v.lat)), setLon(String(v.lon)));
          }}
        >
          {TOWNS.map((x) => (
            <option key={x.name}>{x.name}</option>
          ))}
          <option value="">{t("sky.elsewhere")}</option>
        </select>
      </label>
      {own && (
        <form
          className="obs-own"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input className="field" inputMode="decimal" aria-label={t("sky.lat")} placeholder={t("sky.lat")} aria-invalid={bad} value={lat} onChange={(e) => setLat(e.target.value)} />
          <input className="field" inputMode="decimal" aria-label={t("sky.lon")} placeholder={t("sky.lon")} aria-invalid={bad} value={lon} onChange={(e) => setLon(e.target.value)} />
          <button className="pill-line h-10">{t("sky.look")}</button>
        </form>
      )}
    </div>
  );
}
