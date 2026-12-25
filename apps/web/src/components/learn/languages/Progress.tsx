import type { LangProgress, LearnLanguage } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { LoadError, Meter, SectionTitle, Skeleton, Stat } from "../../ui";
import { Bars, Heat } from "../../charts";
import { Drawing } from "../../hall/Drawing";
import { toneOf, useLang, useLearnProgress } from "./api";
import { Goal, Week } from "./Today";
import { Globe } from "./travel/Globe";
import { drawKind, KIND_BOX } from "./travel/kinds";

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
      <div className="grid items-center gap-x-14 gap-y-8 md:grid-cols-[17rem_minmax(0,1fr)]">
        <Globe code={language.code} tone={toneOf(language.code)} share={p.words.known / all} className="mx-auto max-w-[17rem]" />
        <div className="min-w-0 space-y-9">
          <div className="flex flex-wrap gap-x-12 gap-y-6 [&_.etched]:-my-[.06em]">
            <Stat value={g.streak} label={t(g.streak === 1 ? "typing.streak1" : "typing.streakN")} />
            <Stat value={p.retention === null ? "–" : `${Math.round(p.retention * 100)} %`} etched={p.retention === null} label={p.retention === null ? t("lang.retentionNone") : t("lang.retention", { n: p.reviews30 })} />
            <Stat value={p.words.known} label={t("lang.known")} />
            <Stat value={p.words.learning} label={t("lang.learning")} />
          </div>
          <section>
            <SectionTitle>{t("trip.map")}</SectionTitle>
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
        </div>
      </div>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0">
          <SectionTitle>{t("lang.daysTitle", { n: g.practised })}</SectionTitle>
          <Heat days={g.days.map((d) => ({ day: d.date, v: d.minutes }))} say={(v) => t("trip.min", { n: v })} label={t("lang.daysTitle", { n: g.practised })} />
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
          <ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">
            {[...g.skills]
              .sort((a, b) => a.right / a.answered - b.right / b.answered)
              .map((s) => (
                <li key={s.kind} className="flex items-center gap-4" title={t("lg.skillTitle", { r: s.right, n: s.answered })}>
                  <span className="block w-28 shrink-0 overflow-hidden rounded-lg">
                    <Drawing id={`kind-${s.kind}`} box={KIND_BOX} draw={drawKind(s.kind)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="mb-2 flex items-baseline justify-between gap-3">
                      <span className="text-[16px] text-ivory-100">{t(`lg.kind.${s.kind}`)}</span>
                      <span className="num text-[15px] text-ivory-200">{Math.round((100 * s.right) / s.answered)} %</span>
                    </span>
                    <Meter value={s.right / s.answered} tone="ivory" label={t(`lg.kind.${s.kind}`)} />
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
      <section>
        <SectionTitle>{t("lang.forecast")}</SectionTitle>
        {p.forecast.some((f) => f.count) ? (
          <div className="max-w-2xl">
            <Bars points={p.forecast.map((f, i) => ({ at: i ? short(f.date) : t("lang.today"), v: f.count, expected: i > 0 }))} say={(v) => String(v)} label={t("lang.forecast")} />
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
