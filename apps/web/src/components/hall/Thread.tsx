import type { RpgStat } from "@nocturne/shared";
import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { getPrefs } from "../../lib/prefs";
import { Areas, Bars, Heat } from "../charts";
import { StatGlyph } from "../StatGlyph";
import { SectionTitle, Segmented, STATS } from "../ui";
import { dayTotal, eventLabel, everyDay, number, shift, shortDay, useChronicle } from "./data";

type Span = 30 | 90 | 365;
/** The essence over the days, what it came from, the records. `onDay` opens the book at that day. */
export function Thread({ stat, onStat, onDay }: { stat: RpgStat | null; onStat: (s: RpgStat | null) => void; onDay: (day: string) => void }) {
  const t = useT();
  const q = useChronicle();
  const [span, setSpan] = useState<Span>(30);
  const today = todayLocal();
  const c = q.data;
  const list = useMemo(() => (c ? everyDay(c.days, 365, today) : []), [c, today]);
  if (!c || !c.days.length) return null;
  const seen = list.slice(-Math.min(span, 90));
  const say = (n: number) => number(Math.round(n));
  const sum = (a: number, b: number) => list.slice(a, b).reduce((n, d) => n + dayTotal(d, stat), 0);
  const [week, before] = [sum(-7, undefined as never), sum(-14, -7)];
  const from = c.sources.filter((s) => !stat || s.stat === stat).slice(0, 7);
  const most = Math.max(1, ...from.map((s) => s.total));
  // A week is lighter to read than ninety needles.
  const weeks = Array.from({ length: 13 }, (_, i) => seen.slice(seen.length - (13 - i) * 7 < 0 ? 0 : seen.length - (13 - i) * 7, seen.length - (12 - i) * 7)).filter((w) => w.length);
  return (
    <section className="space-y-10">
      <div>
        <SectionTitle
          action={
            <Segmented<Span>
              label={t("hall.span")}
              value={span}
              onChange={setSpan}
              options={[
                [30, t("hall.span30")],
                [90, t("hall.span90")],
                [365, t("hall.span365")],
              ]}
            />
          }
        >
          {t("hall.thread")}
        </SectionTitle>
        <div className="hall-sieve" role="group" aria-label={t("hall.byStat")}>
          <button type="button" aria-pressed={!stat} onClick={() => onStat(null)}>
            {t("hall.allStats")}
          </button>
          {STATS.map((s) => (
            <button key={s} type="button" aria-pressed={stat === s} onClick={() => onStat(stat === s ? null : s)}>
              <StatGlyph stat={s} className="size-3.5" />
              {t(`stat.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          {span === 365 ? (
            <Heat label={t("hall.thread")} days={list.map((d) => ({ day: d.date, v: dayTotal(d, stat) || null }))} say={(v) => say(v)} onPick={onDay} locale={getPrefs().lang === "fr" ? "fr-FR" : "en-GB"} />
          ) : span === 90 ? (
            stat ? (
              <Bars label={t("hall.thread")} height={250} now say={say} points={weeks.map((w) => ({ at: t("hall.weekOf", { day: shortDay(w[0]!.date) }), v: w.reduce((n, d) => n + dayTotal(d, stat), 0) }))} onPick={(i) => onDay(weeks[i]!.at(-1)!.date)} />
            ) : (
              <Areas label={t("hall.thread")} height={250} say={say} keys={STATS.map((s) => t(`stat.${s}`))} points={weeks.map((w) => ({ at: t("hall.weekOf", { day: shortDay(w[0]!.date) }), v: STATS.map((s) => w.reduce((n, d) => n + (d.stats[s] ?? 0), 0)) }))} />
            )
          ) : (
            <Bars label={t("hall.thread")} height={250} now say={say} points={seen.map((d) => ({ at: shortDay(d.date), v: dayTotal(d, stat) }))} onPick={(i) => onDay(seen[i]!.date)} />
          )}
          <p className="mt-3 text-[13.5px] text-ivory-400">{t("hall.pickDay")}</p>
        </div>
        <div className="min-w-0">
          <h3 className="title text-[17px] text-ivory-50">{stat ? t("hall.feeds", { stat: t(`stat.${stat}`) }) : t("hall.feedsAll")}</h3>
          {from.length ? (
            <ol className="mt-4 space-y-3.5">
              {from.map((s) => (
                <li key={`${s.stat}${s.source}${s.label}`} className="hall-feed">
                  <StatGlyph stat={s.stat} className="mt-1 size-3.5 text-ivory-400" />
                  <span className="min-w-0">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[15px] text-ivory-100">{eventLabel({ source: s.source, label: s.label })}</span>
                      <span className="num shrink-0 text-[14px] text-ivory-200">{number(s.total)}</span>
                    </span>
                    <span className="hall-ingot" style={{ width: `${Math.max(3, (s.total / most) * 100)}%` }} aria-hidden="true" />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[15px] text-ivory-400">{t("hall.feedsNone")}</p>
          )}
        </div>
      </div>
      <dl className="hall-medals">
        {(
          [
            [number(c.best?.total ?? 0), t("hall.best"), c.best ? shortDay(c.best.date) : "", c.best && (() => onDay(c.best!.date))],
            [number(c.longest), t("hall.longest"), t("hall.longestNow", { n: c.streak }), null],
            [number(week), t("hall.week"), before ? t(week >= before ? "hall.weekUp" : "hall.weekDown", { n: number(Math.abs(week - before)) }) : "", null],
            [number(list.slice(-30).filter((d) => dayTotal(d, stat) > 0).length), t("hall.present"), t("hall.presentOf"), null],
          ] as const
        ).map(([v, name, note, go]) => (
          <div key={name} className="hall-medal">
            <Medal />
            <dt className="order-2 text-[15px] text-ivory-100">
              {name}
              {note && (go ? <button type="button" className="link mt-0.5 block text-[13.5px]" onClick={go}>{note}</button> : <span className="mt-0.5 block text-[13.5px] text-ivory-400">{note}</span>)}
            </dt>
            <dd className="figure">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
const Medal = () => (
  <svg viewBox="0 0 120 146" aria-hidden="true">
    <path d="M38 0H82L74 52H46Z" fill="#8c1a2c" stroke="#12060a" strokeWidth="2" />
    <path d="M52 0H68L65 52H55Z" fill="#d9c9a8" />
    <path d="M41 2 48 50" stroke="#e0647a" strokeWidth="1.500" />
    <circle cx="60" cy="94" r="50" fill="#a5813f" stroke="#12100c" strokeWidth="2.500" />
    <circle cx="60" cy="94" r="46" fill="none" stroke="#fbe7b4" strokeWidth="1.600" strokeDasharray="100 190" transform="rotate(-165 60 94)" />
    {Array.from({ length: 40 }, (_, i) => (
      <path key={i} d="M60 48V52.500" stroke="#4f3a17" strokeWidth="1.800" transform={`rotate(${i * 9} 60 94)`} />
    ))}
    <circle cx="60" cy="94" r="38" fill="#1b1613" stroke="#4f3a17" strokeWidth="2" />
  </svg>
);
