import { memo, useMemo, useState } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../../../lib/date";
import { moonLitPath, moonPhaseName, type MoonPhaseName } from "../../../lib/moon";
import { useWalk } from "../../charts";
import { dayFrom, dayOfMs, eveningPhase, useDone, type Done } from "./days";
import { phaseTime } from "./heavens";

/**
 * What the nights of one moon were: her month as a wheel, the full moon at the top. Around it her
 * faces; inside, night after night, the contracts, the hourglass and the habits.
 */
const NONE: Done = { contracts: 0, focus: 0, habits: 0 };
const PHASES: MoonPhaseName[] = ["new", "waxingCrescent", "firstQuarter", "waxingGibbous", "full", "waningGibbous", "lastQuarter", "waningCrescent"];
const p2 = (a: number, r: number) => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;

export const Nights = memo(function Nights({ onDay, lang }: { onDay: (i: number) => void; lang: "fr" | "en" }) {
  const t = useT();
  const num = (n: number, digits = 0) => n.toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", { maximumFractionDigits: digits });
  const done = useDone();
  const [back, setBack] = useState(0);
  const moon = useMemo(() => {
    let from = phaseTime(0, Date.now(), -1);
    for (let i = 0; i < back; i++) from = phaseTime(0, from - 5 * 86_400_000, -1);
    const to = phaseTime(0, from + 86_400_000);
    const first = dayOfMs(from);
    return Array.from({ length: dayOfMs(to) - first }, (_, i) => {
      const day = first + i;
      const date = dayFrom(day, 12);
      return { day, date, key: todayLocal(date), phase: eveningPhase(day) };
    });
  }, [back]);
  const n = moon.length;
  const nights = moon.map((m) => ({ ...m, did: done?.get(m.key) ?? NONE }));
  const top = { contracts: Math.max(4, ...nights.map((x) => x.did.contracts)), focus: Math.max(60, ...nights.map((x) => x.did.focus)), habits: Math.max(3, ...nights.map((x) => x.did.habits)) };
  const sum = nights.reduce((a, x) => ({ contracts: a.contracts + x.did.contracts, focus: a.focus + x.did.focus, habits: a.habits + x.did.habits }), NONE);
  const angle = (i: number) => ((i + 0.5) / n) * Math.PI * 2 + Math.PI;
  const minutes = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? String(m % 60).padStart(2, "0") : ""}`.trim());
  const say = (d: Done) => `${t(d.contracts === 1 ? "sky.contract1" : "sky.contracts", { n: d.contracts })}, ${minutes(d.focus)}, ${t(d.habits === 1 ? "sky.habit1" : "sky.habits", { n: d.habits })}`;
  const walk = useWalk({
    n,
    label: t("sky.wheel"),
    say: (i) => `${fmtWeekday(nights[i]!.date)} ${fmtDayMonth(nights[i]!.date)}, ${t(`moon.${moonPhaseName(nights[i]!.phase)}`)}: ${say(nights[i]!.did)}`,
    find: (x, y) => {
      const [dx, dy] = [x - 0.5, y - 0.5];
      if (Math.hypot(dx, dy) < 0.1) return null;
      const a = (Math.atan2(dx, -dy) - Math.PI + Math.PI * 4) % (Math.PI * 2);
      return Math.min(n - 1, Math.floor((a / (Math.PI * 2)) * n));
    },
    onPick: (i) => onDay(nights[i]!.day),
  });
  const here = walk.at !== null ? nights[walk.at]! : null;

  // Under which moon most is kept, over the six months known.
  const best = useMemo(() => {
    if (!done || done.size < 20) return null;
    const s = PHASES.map(() => ({ n: 0, c: 0 }));
    let all = 0;
    const days = 181;
    for (let i = -days; i < 0; i++) {
      const k = s[Math.round(eveningPhase(i) * 8) % 8]!;
      const c = done.get(todayLocal(dayFrom(i, 12)))?.contracts ?? 0;
      k.n++;
      k.c += c;
      all += c;
    }
    const mean = s.map((x) => x.c / Math.max(1, x.n));
    const i = mean.indexOf(Math.max(...mean));
    return all ? { phase: PHASES[i]!, mean: mean[i]!, usual: all / days } : null;
  }, [done]);

  const sheaf = (i: number, r0: number, len: number, k = 5) => {
    let d = "";
    for (let j = 0; j < k; j++) {
      const a = angle(i) + ((j / (k - 1) - 0.5) * 0.62 * Math.PI * 2) / n;
      d += `M${p2(a, r0)}L${p2(a, r0 + len)}`;
    }
    return d;
  };
  const wedge = (i: number) => {
    const [a, b] = [angle(i) - Math.PI / n, angle(i) + Math.PI / n];
    return `M${p2(a, 58)}L${p2(a, 218)}A218 218 0 0 1 ${p2(b, 218)}L${p2(b, 58)}A58 58 0 0 0 ${p2(a, 58)}Z`;
  };
  const ends = [nights[0]!, nights[n - 1]!];
  return (
    <section className="obs-nights" aria-labelledby="obs-nights">
      <div {...walk.props} className="chart obs-wheel">
        <svg viewBox="-226 -226 452 452" aria-hidden="true" key={back}>
          {here && <path d={wedge(walk.at!)} className="wedge" />}
          <circle r="58" className="ring" />
          <circle r="88" className="ring" />
          <circle r="126" className="ring" />
          <circle r="186" className="ring is-far" />
          {nights.map((x, i) => {
            const past = x.day <= 0;
            const [cx, cy] = p2(angle(i), 204).split(" ").map(Number) as [number, number];
            return (
              <g key={x.key} className={`night-${past ? "past" : "next"} ${x.day === 0 ? "is-today" : ""}`} style={{ animationDelay: `${i * 14}ms` }}>
                <g transform={`translate(${cx} ${cy})`}>
                  <circle r="10.5" className="disc" />
                  <path d={moonLitPath(x.phase, 9.6)} transform="translate(-9.6 -9.6)" className="lit" />
                </g>
                {x.did.contracts > 0 && <path d={sheaf(i, 128, (x.did.contracts / top.contracts) * 54)} className="contracts" />}
                {x.did.focus > 0 && <path d={sheaf(i, 90, Math.max(2, (x.did.focus / top.focus) * 33))} className="focus" />}
                {Array.from({ length: Math.min(4, Math.ceil((x.did.habits / top.habits) * 4)) }, (_, k) => {
                  const [hx, hy] = p2(angle(i), 63 + k * 6.6).split(" ");
                  return <circle key={k} cx={hx} cy={hy} r="1.9" className="habits" />;
                })}
                {past && !x.did.contracts && <path d={`M${p2(angle(i), 128)}L${p2(angle(i), 131)}`} className="none" />}
              </g>
            );
          })}
          <text y="-6" textAnchor="middle" className="big">
            {num(here ? here.did.contracts : sum.contracts)}
          </text>
          <text y="15" textAnchor="middle" className="small">
            {t((here ? here.did.contracts : sum.contracts) === 1 ? "sky.contractWord" : "sky.contractsWord")}
          </text>
        </svg>
      </div>
      <div className="obs-nights-words">
        <h3 className="title text-[1.6rem]" id="obs-nights">
          {t("sky.nights")}
        </h3>
        <p className="mt-1 text-[15px] text-ivory-300">{back ? t("sky.lunation", { from: fmtDayMonth(ends[0]!.date), to: fmtDayMonth(ends[1]!.date) }) : t("sky.lunationNow", { from: fmtDayMonth(ends[0]!.date) })}</p>
        <dl className="obs-legend">
          {(["contracts", "focus", "habits"] as const).map((k) => (
            <div key={k} className={k}>
              <dt>{t(`sky.legend.${k}`)}</dt>
              <dd className="title">{k === "focus" ? minutes((here?.did ?? sum).focus) : num((here?.did ?? sum)[k])}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 min-h-[3rem] text-[15px] text-ivory-300" aria-hidden="true">
          {here ? (
            <>
              <span className="block text-ivory-50 first-letter:uppercase">
                {fmtWeekday(here.date)} {fmtDayMonth(here.date)}
              </span>
              {t(`moon.${moonPhaseName(here.phase)}`)}
            </>
          ) : (
            t("sky.wheelHelp")
          )}
        </p>
        {best && (
          <p className="voice mt-3 max-w-[34ch] text-xl leading-snug text-ivory-100">
            {t("sky.best", { phase: t(`moon.${best.phase}`).toLowerCase(), n: num(best.mean, 1), m: num(best.usual, 1) })}
          </p>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="pill-line h-10" disabled={back >= 5} onClick={() => setBack(back + 1)}>
            {t("sky.before")}
          </button>
          <button type="button" className="pill-line h-10" disabled={back === 0} onClick={() => setBack(back - 1)}>
            {t("sky.after")}
          </button>
        </div>
      </div>
    </section>
  );
});
