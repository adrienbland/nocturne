import type { TypingOverview } from "@nocturne/shared";
import { useCallback, useMemo, useState } from "react";
import { useT } from "../../../i18n";
import { Stat } from "../../ui";
import { Choice } from "../Choice";
import { Comfort } from "./Comfort";
import { useVoice } from "../languages/speech";
import { Drill } from "./Drill";
import { currentLesson } from "./lessons";
import { Machine } from "./Machine";
import { lessonName } from "./Path";
import { LESSONS } from "./lessons";
import { makePlan, sessionSteps, stepSpec, type Sources, type Step } from "./plans";
import { setTyping, useTypingPrefs } from "./prefs";

/** The guided session: a few minutes made of short exercises, chosen from where one stands. */

interface Progress {
  date: string;
  steps: Step[];
  at: number;
  seed: number;
  done: { step: Step; wpm: number; accuracy: number; ms: number }[];
}
const KEY = "nocturne.typing.session";
const today = () => new Date().toLocaleDateString("sv");
const newSeed = () => Math.floor(Math.random() * 2 ** 31);
function read(): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as Progress | null;
    return p && p.date === today() ? p : null;
  } catch {
    return null;
  }
}
/** The same step several times in a row is one line. */
const grouped = (steps: Step[]) => {
  const out: { s: Step; n: number }[] = [];
  for (const s of steps) {
    if (out.at(-1)?.s === s) out.at(-1)!.n++;
    else out.push({ s, n: 1 });
  }
  return out;
};
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

export function Session({ data, sources, onGames, onLesson }: { data: TypingOverview; sources: Sources; onGames: () => void; onLesson: (i: number) => void }) {
  const t = useT();
  const p = useTypingPrefs();
  const voice = useVoice("fr");
  const passed = useMemo(() => new Set(data.lessons.filter((l) => l.passed).map((l) => l.id)), [data.lessons]);
  const current = currentLesson(passed);
  const [run, setRun] = useState<Progress | null>(read);
  const keep = (r: Progress | null) => {
    setRun(r);
    try {
      if (r) localStorage.setItem(KEY, JSON.stringify(r));
      else localStorage.removeItem(KEY);
    } catch {
      /* private window: kept for this visit */
    }
  };
  const steps = sessionSteps(p.minutes, current, !!voice);
  const start = () => keep({ date: today(), steps, at: 0, seed: newSeed(), done: [] });

  if (!run)
    return (
      <>
        <section className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,35rem)]">
          <div className="lg:pt-6">
            <p className="voice max-w-[34ch] text-[clamp(1.4rem,2.6vw,2.1rem)] leading-snug text-ivory-50">{t(passed.size ? "typing.session.lead" : "typing.session.leadFirst")}</p>
            <p className="mt-3 max-w-[58ch] text-[15px] leading-relaxed text-ivory-300">
              {passed.size === LESSONS.length ? t("typing.session.allLessons") : t("typing.session.where", { n: passed.size, m: LESSONS.length, l: lessonName(LESSONS[current]!.id, t) })}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Choice label={t("typing.length")} value={p.minutes} options={([5, 10, 15] as const).map((n) => [n, t("typing.minutesN", { n })] as const)} onChange={(minutes) => setTyping({ minutes })} />
              <button className="pill-red" onClick={start}>
                {t("typing.session.start")}
              </button>
            </div>
            <ul className="mt-8 max-w-[52ch] space-y-2 text-[14.5px] leading-snug text-ivory-300">
              {[...new Set(steps)].map((s) => (
                <li key={s}>
                  <b className="font-semibold text-ivory-100">{t(`typing.step.${s}`)}</b> : {t(`typing.step.${s}.why`)}
                </li>
              ))}
            </ul>
          </div>
          <Machine passed={passed} current={current} onLesson={onLesson}>
            <p className="title text-[17px] text-ivory-50">{t("mach.sheet", { n: p.minutes })}</p>
            <ol className="mc-steps mt-1.5">
              {grouped(steps).map(({ s, n }, i) => (
                <li key={i}>
                  <span className="num font-bold text-[#a51b32]">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-semibold text-ivory-50">
                      {t(`typing.step.${s}`)}
                      {n > 1 && <span className="num font-normal text-ivory-300"> × {n}</span>}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </Machine>
        </section>
        <Comfort />
      </>
    );

  if (run.at >= run.steps.length) {
    const minutes = Math.max(1, Math.round(run.done.reduce((n, d) => n + d.ms, 0) / 60_000));
    const worst = [...run.done].sort((a, b) => a.accuracy - b.accuracy)[0];
    const acc = mean(run.done.map((d) => d.accuracy));
    return (
      <section className="paper mx-auto max-w-3xl px-6 py-7 sm:px-10 sm:py-9">
        <h2 className="mb-3 text-[15px] text-ivory-300">{t("mach.result")}</h2>
        <p className="voice max-w-[40ch] text-[clamp(1.4rem,2.6vw,2.1rem)] leading-snug text-ivory-50">{t(acc >= 95 ? "typing.session.doneWell" : "typing.session.doneSlow")}</p>
        <div className="mt-8 grid max-w-2xl grid-cols-2 gap-x-10 gap-y-7 sm:grid-cols-4">
          <Stat size="sm" value={minutes} label={t("typing.session.minutes")} />
          <Stat size="sm" value={`${Math.floor(acc)} %`} label={t("typing.accuracy")} />
          <Stat size="sm" value={Math.round(mean(run.done.map((d) => d.wpm)))} label={t("typing.wpm")} />
          <Stat size="sm" value={data.streak} label={t(data.streak > 1 ? "typing.streakN" : "typing.streak1")} />
        </div>
        <ol className="mt-8 max-w-2xl">
          {run.done.map((d, i) => (
            <li key={i} className="row num flex h-11 items-center gap-4 text-sm">
              <span className="min-w-0 flex-1 truncate text-ivory-200">{t(`typing.step.${d.step}`)}</span>
              <span className="text-ivory-50">{t("typing.wpmN", { n: Math.round(d.wpm) })}</span>
              <span className={`w-12 text-right ${d.accuracy < 92 ? "text-ember-400" : "text-ivory-400"}`}>{Math.floor(d.accuracy)} %</span>
            </li>
          ))}
        </ol>
        {worst && worst.accuracy < 95 && <p className="mt-5 max-w-[60ch] text-sm text-ivory-300">{t("typing.session.worst", { s: t(`typing.step.${worst.step}`) })}</p>}
        <div className="mt-7 flex flex-wrap gap-2">
          <button className="pill-red" onClick={onGames}>
            {t("typing.session.play")}
          </button>
          <button className="pill-line" onClick={() => keep(null)}>
            {t("typing.session.another")}
          </button>
        </div>
      </section>
    );
  }
  return <Running key={run.at} run={run} keep={keep} current={current} passed={passed.size} sources={sources} />;
}

function Running({ run, keep, current, passed, sources }: { run: Progress; keep: (r: Progress | null) => void; current: number; passed: number; sources: Sources }) {
  const t = useT();
  const p = useTypingPrefs();
  const step = run.steps[run.at]!;
  const [seed, setSeed] = useState(run.seed + run.at);
  // Settled when the step begins: a result changes the figures, not the exercise it came from.
  const [spec] = useState(() => stepSpec(step, { current, passed, keys: sources.keys, code: p.code === "own" ? "js" : p.code, tempo: p.tempo, seed: run.seed + run.at }));
  const [frozen] = useState(sources);
  const plan = useMemo(() => makePlan(spec, seed, { ...frozen, phrases: frozen.phrases ?? sources.phrases }), [spec, seed, frozen, sources.phrases]);
  const again = useCallback(() => setSeed(newSeed()), []);
  const last = run.at === run.steps.length - 1;
  const name = spec.kind === "lesson" ? t("typing.lessonN", { n: spec.index + 1, l: lessonName(LESSONS[spec.index]!.id, t) }) : spec.kind === "finger" ? t("typing.runFinger", { f: t(`typing.finger.${spec.finger}`) }) : t(`typing.step.${step}`);
  return (
    <>
      <div className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="title text-[19px] text-ivory-50">{name}</h2>
          <p className="num flex items-baseline gap-4 text-sm text-ivory-400">
            {t("typing.session.stepOf", { n: run.at + 1, m: run.steps.length })}
            <button className="link" onClick={() => keep(null)}>
              {t("typing.session.stop")}
            </button>
          </p>
        </div>
        <p className="mt-1 text-sm text-ivory-300">{t(`typing.step.${step}.why`)}</p>
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {run.steps.map((_, i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${i < run.at ? "bg-ivory-100" : i === run.at ? "bg-crimson-500" : "bg-ivory-100/15"}`} />
          ))}
        </div>
      </div>
      <Drill
        plan={plan}
        current={current}
        onNew={again}
        ask={last}
        next={(r) => ({
          label: t(last ? "typing.session.finish" : "typing.session.next"),
          run: () => keep({ ...run, at: run.at + 1, done: [...run.done, { step, wpm: r.wpm, accuracy: r.accuracy, ms: r.ms }] }),
        })}
      />
    </>
  );
}
