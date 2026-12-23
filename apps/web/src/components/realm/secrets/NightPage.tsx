import type { NightStats } from "@nocturne/shared";
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth, fmtWeekday } from "../../../lib/date";
import { moonIllumination, moonLitPath, moonPhase, moonPhaseName, type MoonPhaseName } from "../../../lib/moon";
import { usePrefs } from "../../../lib/prefs";
import { moonEngraving } from "../../Etching";
import { useOverlay } from "../../Overlay";
import { useNight } from "./queries";
import "./secrets.css";

const SYNODIC = 29.530588853;
const DAY = 86_400_000;
const PHASES: MoonPhaseName[] = ["new", "waxingCrescent", "firstQuarter", "waxingGibbous", "full", "waningGibbous", "lastQuarter", "waningCrescent"];
const polar = (a: number, r: number, c = 0) => `${(c + Math.sin(a) * r).toFixed(2)} ${(c - Math.cos(a) * r).toFixed(2)}`;

/** Opened by any moon of the app: tonight's, the thirty that follow, and what the night has counted. */
export function NightPage({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { bloodmoon, lang } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  const stats = useNight().data;
  const [now] = useState(() => new Date());
  // Tonight first: each night is looked at in its evening, tonight as it is now.
  const nights = useMemo(
    () =>
      Array.from({ length: 30 }, (_, i) => {
        const d = i ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 21) : now;
        return { d, phase: moonPhase(d) };
      }),
    [now],
  );
  const [at, setAt] = useState(0);
  const { d, phase } = nights[at]!;
  const name = moonPhaseName(phase);
  const num = (n: number, digits = 0) => n.toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const rise = Math.round(6 + phase * 24) % 24;
  const next = (target: number) => {
    const wait = ((((target - phase) % 1) + 1) % 1) * SYNODIC;
    const when = new Date(d.getTime() + wait * DAY);
    // Just passed: it is still tonight's.
    const days = wait > SYNODIC - 0.5 ? 0 : Math.round((new Date(when).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / DAY);
    return { when: days ? when : d, days };
  };
  const full = next(0.5);
  const dark = next(0);
  const wait = (x: { when: Date; days: number }) => (x.days === 0 ? t(at ? "night.thatNight" : "night.tonight") : x.days === 1 ? t("night.in1") : t("night.in", { n: x.days }));

  return (
    <div className="night-page night" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t("night.title")}>
      <Stars />
      <div className="night-in">
        <header className="flex items-center justify-between gap-4">
          <p className="title text-[17px] text-ivory-200">{t("night.title")}</p>
          <button type="button" className="pill-line h-10" onClick={onClose}>
            {t("common.close")}
          </button>
        </header>

        <section className="night-head">
          <Moon phase={phase} red={bloodmoon} />
          <div className="night-words">
            <p className="first-letter:uppercase text-[15px] text-ivory-300">
              {fmtWeekday(d)} {fmtDayMonth(d)}
            </p>
            <h2 className="display night-name" aria-live="polite">
              {t(`moon.${name}`)}
            </h2>
            <p className="voice night-mood">{t(`night.mood.${name}`)}</p>
            <dl className="night-facts">
              <Fact label={t("night.age")} value={t("night.days", { n: num(phase * SYNODIC, 1) })} />
              <Fact label={t("night.lit")} value={`${num(moonIllumination(phase) * 100)}${lang === "fr" ? "\u00a0" : ""}%`} />
              <Fact label={t("night.nextFull")} value={fmtDayMonth(full.when)} more={wait(full)} />
              <Fact label={t("night.nextNew")} value={fmtDayMonth(dark.when)} more={wait(dark)} />
            </dl>
            <p className="mt-5 text-[15px] text-ivory-300">{t("night.rise", { rise: hour(rise, lang), set: hour((rise + 12) % 24, lang) })}</p>
          </div>
        </section>

        <Ahead nights={nights} at={at} onPick={setAt} />

        {stats && <Counted s={stats} num={num} now={now} />}
      </div>
    </div>
  );
}
const hour = (h: number, lang: "fr" | "en") => (lang === "fr" ? h : String(h).padStart(2, "0"));

function Fact({ label, value, more }: { label: string; value: ReactNode; more?: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ivory-400">{label}</dt>
      <dd className="title text-[1.22rem] text-ivory-50">{value}</dd>
      {more && <dd className="text-sm text-ivory-400">{more}</dd>}
    </div>
  );
}

/** A handful of engraved stars, always the same ones. */
function Stars() {
  const d = useMemo(() => {
    let p = "";
    for (let i = 0; i < 70; i++) {
      const x = (i * 379.7) % 1400;
      const y = (i * i * 53.3 + i * 91) % 900;
      const r = i % 9 === 0 ? 5 : i % 4 === 0 ? 3 : 1.4;
      p += `M${(x - r).toFixed(1)} ${y.toFixed(1)}h${2 * r}M${x.toFixed(1)} ${(y - r).toFixed(1)}v${2 * r}`;
    }
    return p;
  }, []);
  return (
    <svg className="night-stars" viewBox="0 0 1400 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** The moon in the ring of her month: a mark a day, the new moon at the top. */
function Moon({ phase, red }: { phase: number; red: boolean }) {
  const a = phase * Math.PI * 2;
  return (
    <svg viewBox="-150 -150 300 300" className="night-moon" aria-hidden="true">
      <circle r="136" className="ring" />
      <circle r="124" className="ring" />
      {Array.from({ length: 118 }, (_, i) => {
        const b = (i / 118) * Math.PI * 2;
        const day = i % 4 === 0;
        return <path key={i} d={`M${polar(b, 124)}L${polar(b, day ? 134 : 128)}`} className={i / 118 <= phase ? "mark is-past" : "mark"} strokeWidth={day ? 1.1 : 0.6} />;
      })}
      {PHASES.map((_, i) => (
        <g key={i} transform={`translate(${polar((i / 8) * Math.PI * 2, 143).replace(" ", ",")}) scale(.62)`}>
          <circle r="8" className="small" />
          <path d={moonLitPath(i / 8, 7)} transform="translate(-7 -7)" className="small-lit" />
        </g>
      ))}
      <path d={`M${polar(a, 112)}L${polar(a, 137)}`} className="hand" />
      <g transform="translate(-106 -106) scale(1.06)">
        <circle cx="100" cy="100" r="99.4" fill="#0b0b0d" />
        <path d={moonEngraving(phase, 104)} fill={red ? "#f0707e" : "#f2ede4"} />
      </g>
    </svg>
  );
}

/** Thirty nights: one is taken in the hand to see her moon large. */
function Ahead({ nights, at, onPick }: { nights: { d: Date; phase: number }[]; at: number; onPick: (i: number) => void }) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const to = e.key === "Home" ? 0 : e.key === "End" ? nights.length - 1 : d ? at + d : -1;
    if (to < 0 || to >= nights.length) return;
    e.preventDefault();
    onPick(to);
    const el = row.current!.children[to] as HTMLElement;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  return (
    <section className="mt-12">
      <h3 className="title text-xl" id="night-ahead">
        {t("night.ahead")}
      </h3>
      <div ref={row} className="night-ahead scrollbar-none" role="radiogroup" aria-labelledby="night-ahead" onKeyDown={keys}>
        {nights.map(({ d, phase }, i) => (
          <button key={i} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} onClick={() => onPick(i)} aria-label={`${fmtWeekday(d)} ${fmtDayMonth(d)}, ${t(`moon.${moonPhaseName(phase)}`)}`}>
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <circle cx="20" cy="20" r="18" className="disc" />
              <path d={moonLitPath(phase, 17)} transform="translate(3 3)" className="lit" />
            </svg>
            <span className="num" aria-hidden="true">
              {d.getDate()}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** What the essence log says about the player. */
function Counted({ s, num, now }: { s: NightStats; num: (n: number) => string; now: Date }) {
  const t = useT();
  const { lang } = usePrefs();
  const day = (iso: string) => new Date(`${iso}T12:00`);
  const date = (iso: string) => `${fmtDayMonth(day(iso))}${day(iso).getFullYear() === now.getFullYear() ? "" : ` ${day(iso).getFullYear()}`}`;
  if (!s.total || !s.firstDay)
    return (
      <section className="mt-14">
        <h3 className="title text-xl">{t("night.yours")}</h3>
        <p className="voice mt-3 text-lg text-ivory-300">{t("night.nothing")}</p>
      </section>
    );
  const best = s.hours.indexOf(Math.max(...s.hours));
  const phase = s.phases.indexOf(Math.max(...s.phases));
  const since = Math.round((new Date(now).setHours(12, 0, 0, 0) - day(s.firstDay).getTime()) / DAY);
  const lines: [string, ReactNode, ReactNode?][] = [
    [t("night.first"), date(s.firstDay), since > 1 && t("night.since", { n: num(since) })],
    [t("night.streak"), t("night.days", { n: num(s.bestStreak?.days ?? 1) }), s.bestStreak && s.bestStreak.days > 1 && t("night.fromTo", { from: date(s.bestStreak.from), to: date(s.bestStreak.to) })],
    [t("night.nights"), num(s.nights), t("night.nightsText")],
    [t("night.after"), num(s.afterMidnight), t("night.afterText")],
    ...(s.bestDay ? [[t("night.best"), date(s.bestDay.date), t("night.bestText", { n: num(s.bestDay.essence) })] as [string, ReactNode, ReactNode]] : []),
    [t("night.total"), num(s.total), t("night.totalText", { n: num(s.days) })],
  ];
  return (
    <section className="mt-14">
      <h3 className="title text-xl">{t("night.yours")}</h3>
      <div className="night-counted">
        <figure>
          <figcaption>
            <span className="text-sm text-ivory-400">{t("night.hour")}</span>
            <span className="display block text-[2.6rem] leading-none text-ivory-50">{t("night.hourText", { h: hour(best, lang) })}</span>
          </figcaption>
          <Dial hours={s.hours} best={best} label={t("night.clockLabel", { h: best })} />
        </figure>
        <figure>
          <figcaption>
            <span className="text-sm text-ivory-400">{t("night.phases")}</span>
            <span className="display block text-[1.7rem] leading-tight text-ivory-50">{t(`moon.${PHASES[phase]!}`)}</span>
          </figcaption>
          <Tides values={s.phases} best={phase} num={num} label={t("night.phasesLabel", { phase: t(`moon.${PHASES[phase]!}`) })} />
        </figure>
      </div>
      <dl className="night-lines">
        {lines.map(([k, v, more]) => (
          <div key={k}>
            <dt className="text-sm text-ivory-400">{k}</dt>
            <dd className="title mt-0.5 text-[1.35rem] text-ivory-50">{v}</dd>
            {more && <dd className="text-sm text-ivory-400">{more}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Twenty-four hours, midnight at the top: each hour a sheaf of strokes, as long as what it gave. */
function Dial({ hours, best, label }: { hours: number[]; best: number; label: string }) {
  const max = Math.max(...hours, 1);
  const T = Math.PI * 2;
  // The night, hatched: from 22:00 to 05:00.
  let night = "";
  for (let i = 0; i <= 84; i++) {
    const a = ((-2 + (i / 84) * 7) / 24) * T;
    night += `M${polar(a, 44)}L${polar(a, 56)}`;
  }
  return (
    <svg viewBox="-150 -150 300 300" className="night-dial" role="img" aria-label={label}>
      <path d={night} className="hatch" />
      <circle r="44" className="ring" />
      <circle r="57" className="ring" />
      <circle r="122" className="ring is-far" />
      {hours.map((v, h) => {
        const l = v ? 5 + (v / max) * 60 : 0;
        let d = "";
        for (let k = 0; k < 7; k++) {
          const a = ((h + 0.14 + (k / 6) * 0.72) / 24) * T;
          d += `M${polar(a, 60)}L${polar(a, 60 + l * (k % 2 ? 0.94 : 1))}`;
        }
        return v ? <path key={h} d={d} className={h === best ? "sheaf is-best" : "sheaf"} /> : <circle key={h} r="1" transform={`translate(${polar(((h + 0.5) / 24) * T, 62).replace(" ", ",")})`} className="none" />;
      })}
      {[0, 6, 12, 18].map((h) => (
        <text key={h} transform={`translate(${polar((h / 24) * T, 137).replace(" ", ",")})`} dy="4.5" textAnchor="middle">
          {h}
        </text>
      ))}
      <g transform="translate(-13 -13)">
        <circle cx="13" cy="13" r="13" className="hub" />
        <path d={moonLitPath(moonPhase(), 12)} transform="translate(1 1)" className="hub-lit" />
      </g>
    </svg>
  );
}

/** Eight tides, from the new moon to the last crescent. */
function Tides({ values, best, num, label }: { values: number[]; best: number; num: (n: number) => string; label: string }) {
  const max = Math.max(...values, 1);
  return (
    <svg viewBox="0 0 400 246" className="night-tides" role="img" aria-label={label}>
      {values.map((v, i) => {
        const x = i * 50 + 25;
        const h = v ? Math.max(5, (v / max) * 158) : 0;
        let d = "";
        for (let y = 0; y < h; y += 4) d += `M${x - 16} ${(194 - y).toFixed(1)}h32`;
        return (
          <g key={i} className={i === best ? "is-best" : undefined}>
            <path d={d} className="water" />
            <text x={x} y={184 - h} textAnchor="middle">
              {num(v)}
            </text>
            <circle cx={x} cy="222" r="12.5" className="disc" />
            <path d={moonLitPath(i / 8, 11.5)} transform={`translate(${x - 11.5} 210.5)`} className="lit" />
          </g>
        );
      })}
      <path d="M4 200H396" className="ground" />
    </svg>
  );
}
