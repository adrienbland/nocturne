import type { NightStats } from "@nocturne/shared";
import type { ReactNode } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth } from "../../../lib/date";
import { moonLitPath, moonPhase, type MoonPhaseName } from "../../../lib/moon";
import { usePrefs } from "../../../lib/prefs";

const DAY = 86_400_000;
const PHASES: MoonPhaseName[] = ["new", "waxingCrescent", "firstQuarter", "waxingGibbous", "full", "waningGibbous", "lastQuarter", "waningCrescent"];
const polar = (a: number, r: number, c = 0) => `${(c + Math.sin(a) * r).toFixed(2)} ${(c - Math.cos(a) * r).toFixed(2)}`;
const hour = (h: number, lang: "fr" | "en") => (lang === "fr" ? h : String(h).padStart(2, "0"));

/** What the essence log says about the player. */
export function Counted({ s, num, now }: { s: NightStats; num: (n: number) => string; now: Date }) {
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
