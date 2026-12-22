import type { LearnLanguage } from "@nocturne/shared";
import { useT } from "../../../i18n";
import { LoadError, SectionTitle, Skeleton, Stat } from "../../ui";
import { Columns } from "../charts";
import { useLearnProgress } from "./api";

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function Progress({ language, onLeeches }: { language: LearnLanguage; onLeeches: () => void }) {
  const t = useT();
  const q = useLearnProgress(language.id);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const p = q.data;
  const all = Math.max(1, p.words.known + p.words.learning + p.words.fresh);
  return (
    <div className="space-y-14">
      <div className="flex flex-wrap gap-x-12 gap-y-6 [&_.etched]:-my-[.06em]">
        <Stat value={p.streak} label={t(p.streak === 1 ? "typing.streak1" : "typing.streakN")} />
        <Stat value={p.retention === null ? "–" : `${Math.round(p.retention * 100)} %`} etched={p.retention === null} label={p.retention === null ? t("lang.retentionNone") : t("lang.retention", { n: p.reviews30 })} />
        <Stat value={p.words.known} label={t("lang.known")} />
        <Stat value={p.words.learning} label={t("lang.learning")} />
      </div>
      <section>
        <SectionTitle>{t("lang.deck")}</SectionTitle>
        <div className="relative flex h-3 gap-[2px] overflow-hidden rounded-[2px]" role="img" aria-label={t("lang.deckLine", { k: p.words.known, l: p.words.learning, f: p.words.fresh })}>
          <span className="hatch absolute inset-0 text-ink-600" />
          <span className="relative bg-ivory-100" style={{ width: `${(100 * p.words.known) / all}%` }} />
          <span className="relative bg-crimson-500" style={{ width: `${(100 * p.words.learning) / all}%` }} />
        </div>
        <p className="num mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ivory-300">
          {(
            [
              ["bg-ivory-100", "lang.legend.known", p.words.known],
              ["bg-crimson-500", "lang.legend.learning", p.words.learning],
              ["hatch text-ivory-600", "lang.legend.fresh", p.words.fresh],
            ] as const
          ).map(([c, k, n]) => (
            <span key={k} className="flex items-center gap-2">
              <span className={`size-2.5 rounded-[2px] ${c}`} />
              {t(k, { n })}
            </span>
          ))}
        </p>
      </section>
      <section>
        <SectionTitle>{t("lang.forecast")}</SectionTitle>
        {p.forecast.some((f) => f.count) ? (
          <div className="max-w-2xl">
            <Columns points={p.forecast.map((f, i) => ({ label: i ? short(f.date) : t("lang.today"), value: f.count }))} unit={t("lang.reviews")} label={t("lang.forecast")} />
          </div>
        ) : (
          <p className="text-sm text-ivory-400">{t("lang.forecastNone")}</p>
        )}
      </section>
      <section>
        <SectionTitle>{t("lang.daysTitle", { n: p.practised })}</SectionTitle>
        <Days days={p.days} />
      </section>
      {p.leeches.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 border-t border-ink-700 pt-6">
          <p className="max-w-[56ch] text-sm leading-relaxed text-ivory-300">{t(p.leeches.length === 1 ? "lang.leech1" : "lang.leechN", { n: p.leeches.length })}</p>
          <button className="pill-line" onClick={onLeeches}>
            {t("lang.seeLeeches")}
          </button>
        </section>
      )}
    </div>
  );
}

/** 26 weeks, a column a week, Monday on top. */
function Days({ days }: { days: { date: string; reviews: number }[] }) {
  const t = useT();
  const pad = (new Date(`${days[0]!.date}T12:00:00`).getDay() + 6) % 7;
  const most = Math.max(10, ...days.map((d) => d.reviews));
  return (
    <div className="scrollbar-thin w-fit max-w-full overflow-x-auto" dir="rtl">
      <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]" dir="ltr">
        {Array.from({ length: pad }, (_, i) => (
          <span key={`p${i}`} />
        ))}
        {days.map((d) => (
          <span
            key={d.date}
            className={`size-[13px] rounded-[2px] ${d.reviews ? "" : "bg-ink-800"}`}
            style={d.reviews ? { background: `color-mix(in srgb, #D7263D ${35 + (65 * d.reviews) / most}%, #17171A)` } : undefined}
            title={t("lang.dayTitle", { d: short(d.date), n: d.reviews })}
          />
        ))}
      </div>
    </div>
  );
}
