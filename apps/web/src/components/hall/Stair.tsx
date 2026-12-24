import type { RpgProfile } from "@nocturne/shared";
import { useMemo, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { SectionTitle, STATS } from "../ui";
import { dayTotal, essenceAt, monthYear, pace, RANKS, shift, shortDay, useChronicle } from "./data";
import { Drawing } from "./Drawing";
import { drawHero, HERO_BOX } from "./hero";

/** The five ranks on the steps of the throne: who one was, who one is, who one will be, and when. */
export function Stair({ p }: { p: RpgProfile }) {
  const t = useT();
  const c = useChronicle().data;
  const today = todayLocal();
  const when = useMemo(() => {
    if (!c) return {} as Record<string, string>;
    const total = STATS.reduce((n, s) => n + p.stats[s], 0);
    const daily = pace(c.days, today);
    let sum = total - c.days.reduce((n, d) => n + dayTotal(d), 0);
    const out: Record<string, string> = {};
    for (const d of c.days) {
      sum += dayTotal(d);
      for (const r of RANKS) if (r.at > 1 && !out[r.rank] && sum >= essenceAt(r.at)) out[r.rank] = t("hall.rankSince", { day: shortDay(d.date) });
    }
    for (const r of RANKS)
      if (p.level < r.at) {
        const days = daily > 0 ? Math.ceil((essenceAt(r.at) - total) / daily) : Infinity;
        out[r.rank] = days > 3650 ? t("grimoire.rankAt", { n: r.at }) : days < 45 ? t("hall.rankInDays", { n: days }) : t("hall.rankAround", { month: monthYear(shift(today, days)) });
      }
    return out;
  }, [c, p, today, t]);
  return (
    <section>
      <SectionTitle>{t("grimoire.ranks")}</SectionTitle>
      <ol className="stair" aria-label={t("grimoire.ranks")}>
        {RANKS.map((r, i) => {
          const reached = p.level >= r.at;
          const now = p.rank === r.rank;
          return (
            <li key={r.rank} aria-current={now ? "step" : undefined} data-reached={reached || undefined} style={{ "--i": i } as CSSProperties}>
              <Drawing id={`rank${i}`} box={HERO_BOX} draw={(g) => drawHero(g, { arcana: i, forge: i, dominion: i, vitality: i })} className="stair-one" />
              <div className="stair-step">
                <span className="title block text-[17px]">{t(`rank.${r.rank}`)}</span>
                <span className="mt-0.5 block text-[13px] text-ivory-300">{t("grimoire.rankAt", { n: r.at })}</span>
                {when[r.rank] && when[r.rank] !== t("grimoire.rankAt", { n: r.at }) && <span className="mt-0.5 block text-[13px] text-ivory-400">{when[r.rank]}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
