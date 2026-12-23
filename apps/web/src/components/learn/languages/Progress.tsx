import type { LangProgress, LearnLanguage } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { LoadError, Meter, SectionTitle, Skeleton, Stat } from "../../ui";
import { Columns } from "../charts";
import { useLang, useLearnProgress } from "./api";
import { Goal, Week } from "./Today";

const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function Progress({ language, onLeeches }: { language: LearnLanguage; onLeeches: () => void }) {
  const t = useT();
  const q = useLearnProgress(language.id);
  const all30 = useLang<LangProgress>(language.id, "progress");
  const [goal, setGoal] = useState(false);
  if (q.isError || all30.isError) return <LoadError onRetry={() => (void q.refetch(), void all30.refetch())} />;
  if (!q.data || !all30.data) return <Skeleton className="h-96" />;
  const p = q.data;
  const g = all30.data;
  const all = Math.max(1, p.words.known + p.words.learning + p.words.fresh);
  return (
    <div className="space-y-14">
      <div className="flex flex-wrap gap-x-12 gap-y-6 [&_.etched]:-my-[.06em]">
        <Stat value={g.streak} label={t(g.streak === 1 ? "typing.streak1" : "typing.streakN")} />
        <Stat value={p.retention === null ? "–" : `${Math.round(p.retention * 100)} %`} etched={p.retention === null} label={p.retention === null ? t("lang.retentionNone") : t("lang.retention", { n: p.reviews30 })} />
        <Stat value={p.words.known} label={t("lang.known")} />
        <Stat value={p.words.learning} label={t("lang.learning")} />
      </div>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0">
          <SectionTitle>{t("lang.daysTitle", { n: g.practised })}</SectionTitle>
          <Days days={g.days} />
          {g.lessons.total + g.texts.total > 0 && (
            <div className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
              <Stat size="sm" value={g.lessons.done} unit={`/ ${g.lessons.total}`} label={t("lg.lessonsDone")} />
              <Stat size="sm" value={g.texts.done} unit={`/ ${g.texts.total}`} label={t("lg.textsDone")} />
            </div>
          )}
        </section>
        <Week overview={g} onGoal={() => setGoal(true)} />
      </div>
      {g.skills.length > 0 && (
        <section>
          <SectionTitle>{t("lg.skills")}</SectionTitle>
          <ul className="max-w-2xl">
            {[...g.skills]
              .sort((a, b) => a.right / a.answered - b.right / b.answered)
              .map((s) => (
                <li key={s.kind} className="row grid min-h-12 grid-cols-[8.5rem_minmax(0,1fr)_3.5rem] items-center gap-4 py-2.5">
                  <span className="text-[15px] text-ivory-100">{t(`lg.kind.${s.kind}`)}</span>
                  <Meter value={s.right / s.answered} tone="ivory" label={t(`lg.kind.${s.kind}`)} />
                  <span className="num text-right text-sm text-ivory-300" title={t("lg.skillTitle", { r: s.right, n: s.answered })}>
                    {Math.round((100 * s.right) / s.answered)} %
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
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
      {p.leeches.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 border-t border-ink-700 pt-6">
          <p className="max-w-[56ch] text-sm leading-relaxed text-ivory-300">{t(p.leeches.length === 1 ? "lang.leech1" : "lang.leechN", { n: p.leeches.length })}</p>
          <button className="pill-line" onClick={onLeeches}>
            {t("lang.seeLeeches")}
          </button>
        </section>
      )}
      {goal && <Goal language={language} goal={g.goal} onClose={() => setGoal(false)} />}
    </div>
  );
}

/** 26 weeks, a column a week, Monday on top. */
function Days({ days }: { days: LangProgress["days"] }) {
  const t = useT();
  const pad = (new Date(`${days[0]!.date}T12:00:00`).getDay() + 6) % 7;
  const most = Math.max(10, ...days.map((d) => d.minutes));
  return (
    <div className="scrollbar-thin w-fit max-w-full overflow-x-auto" dir="rtl">
      <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]" dir="ltr">
        {Array.from({ length: pad }, (_, i) => (
          <span key={`p${i}`} />
        ))}
        {days.map((d) => (
          <span
            key={d.date}
            className={`size-[13px] rounded-[2px] ${d.minutes ? "" : "bg-ink-800"}`}
            style={d.minutes ? { background: `color-mix(in srgb, #D7263D ${35 + (65 * d.minutes) / most}%, #17171A)` } : undefined}
            title={t("lg.dayMinutes", { d: short(d.date), n: d.minutes })}
          />
        ))}
      </div>
    </div>
  );
}
