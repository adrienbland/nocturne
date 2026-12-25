import type { LearnLanguage } from "@nocturne/shared";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Drawing } from "../components/hall/Drawing";
import { toneOf, useLanguages, WITH_DECK } from "../components/learn/languages/api";
import { Day } from "../components/learn/languages/Day";
import { Exercise, type Wanted } from "../components/learn/languages/Exercise";
import { Lesson, Lessons } from "../components/learn/languages/Grammar";
import { Mistakes } from "../components/learn/languages/Mistakes";
import { PlacementIntro, PlacementResult, Practice } from "../components/learn/languages/Practice";
import { Progress } from "../components/learn/languages/Progress";
import { Reader, Texts } from "../components/learn/languages/Reader";
import { Session } from "../components/learn/languages/Session";
import { Setup } from "../components/learn/languages/Setup";
import { Talk } from "../components/learn/languages/Talk";
import { Globe } from "../components/learn/languages/travel/Globe";
import { drawKind, KIND_BOX } from "../components/learn/languages/travel/kinds";
import { HOME } from "../components/learn/languages/travel/land";
import "../components/learn/languages/travel/travel.css";
import { Today } from "../components/learn/languages/Today";
import { Verbs } from "../components/learn/languages/Verbs";
import { Words } from "../components/learn/languages/Words";
import { LoadError, PageHeader, Skeleton, Tabs } from "../components/ui";
import { useT } from "../i18n";

const TABS = ["today", "practice", "words", "progress"] as const;
type Tab = (typeof TABS)[number];
/** Under "practice", each at its own address. */
const PRACTICE = ["read", "grammar", "verbs", "talk", "mistakes", "placement"] as const;

/** /languages, /languages/<id>, /languages/<id>/<tab or exercise>[/<text or lesson>], /languages/<id>/day, /languages/<id>/session */
export function LanguagesPage() {
  const t = useT();
  const [loc, go] = useLocation();
  const [, , id = "", sub = "today", item = ""] = loc.split("/");
  const q = useLanguages();
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [leeches, setLeeches] = useState(false);
  /** The exercise under way takes the whole page. */
  const [run, setRun] = useState<Wanted | null>(null);
  useEffect(() => setRun(null), [loc]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { languages, chat } = q.data;
  const add = adding && <Setup taken={languages.map((l) => l.name)} onClose={() => setAdding(false)} onDone={(l) => (setAdding(false), go(`/languages/${l.id}`))} />;
  const language = languages.find((l) => l.id === id) ?? (languages.length === 1 ? languages[0] : undefined);

  if (!languages.length)
    return (
      <>
        <PageHeader title={t("nav.languages")} />
        <section className="grid items-center gap-x-14 gap-y-6 pt-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Globe code="" tone={0} className="mx-auto max-w-[24rem]" onOpen={() => setAdding(true)} />
          <div className="max-md:text-center">
            <h2 className="display text-[clamp(1.9rem,4vw,3rem)] !leading-[1.06] text-ivory-50">{t("lang.emptyTitle")}</h2>
            <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-ivory-300 max-md:mx-auto">{t("lg.emptyLead")}</p>
            <button className="pill-red mt-7 h-12 px-7 text-[16px]" onClick={() => setAdding(true)}>
              {t("lang.choose")}
            </button>
          </div>
        </section>
        {add}
      </>
    );

  if (!language)
    return (
      <>
        <PageHeader
          title={t("nav.languages")}
          action={
            <button className="pill-line" onClick={() => setAdding(true)}>
              {t("lang.add")}
            </button>
          }
        />
        <ul className="globes pt-6">
          {languages.map((l) => (
            <li key={l.id}>
              <span className="hello" lang={l.code}>
                {HOME[l.code]?.[2] ?? l.name}
              </span>
              <Globe code={l.code} tone={toneOf(l.code)} share={l.words ? l.known / l.words : 0} onOpen={() => go(`/languages/${l.id}`)} />
              <button className="link display mt-2 text-[clamp(1.8rem,3.2vw,2.5rem)] !leading-none text-ivory-50 no-underline" onClick={() => go(`/languages/${l.id}`)}>
                {l.name}
              </button>
              <span className="num mt-2.5 text-[15px] text-ivory-200">
                {l.level}, {state(l, t)}
              </span>
              <span className="num mt-0.5 text-[13.5px] text-ivory-400">{t("trip.known", { n: l.known, m: l.words })}</span>
              <button className={`${l.doneToday ? "pill-line" : "pill-red"} mt-4 h-11 px-6`} onClick={() => go(`/languages/${l.id}${l.doneToday ? "" : "/day"}`)}>
                {t(l.doneToday ? "lg.open" : "lang.startSession")}
              </button>
            </li>
          ))}
        </ul>
        {add}
      </>
    );

  const to = (x: string) => go(`/languages/${language.id}${x === "today" ? "" : `/${x}`}`);
  if (run)
    return (
      <Exercise
        key={`${run.kind}${run.ref ?? ""}`}
        language={language}
        want={run}
        onLeave={() => (setRun(null), run.kind === "placement" || run.kind === "dictation" ? to("practice") : undefined)}
        end={run.kind === "placement" ? (r) => <PlacementResult run={r} language={language} onLeave={() => (setRun(null), to("today"))} /> : undefined}
      />
    );
  if (sub === "session") return <Session key={language.id} language={language} onLeave={() => to("today")} />;
  if (sub === "day") return <Day key={language.id} language={language} chat={chat} onLeave={() => to("today")} />;
  const exercise = (PRACTICE as readonly string[]).includes(sub) ? (sub as (typeof PRACTICE)[number]) : null;
  const tab = exercise ? "practice" : (TABS as readonly string[]).includes(sub) ? (sub as Tab) : "today";
  const open = (x: Tab) => {
    if (x !== "words") setLeeches(false);
    to(x);
  };
  const stubborn = () => (setLeeches(true), to("words"));
  const back = (where: string, label: string) => (
    <button className="link mb-6 inline-block" onClick={() => to(where)}>
      {label}
    </button>
  );
  return (
    <>
      <PageHeader
        title={language.name}
        action={
          !exercise && <>
            {languages.length > 1 && (
              <button className="pill-ghost" onClick={() => go("/languages")}>
                {t("lang.all")}
              </button>
            )}
            <button className="pill-ghost max-sm:hidden" onClick={() => setAdding(true)}>
              {t("lang.add")}
            </button>
            <button className="pill-line" onClick={() => setSettings(true)}>
              {t("lang.settings")}
            </button>
          </>
        }
      />
      <Tabs label={language.name} value={tab} options={TABS.map((x) => [x, t(x === "practice" ? "lg.practice" : `lang.tab.${x}`)] as const)} onChange={open} />
      <div key={language.id}>
        {exercise && !item && (
          <div className="mb-8 flex items-center gap-5 sm:gap-7">
            <span className="block w-32 shrink-0 overflow-hidden rounded-[10px] shadow-[0_0_0_2px_#0a0a0c,0_18px_24px_-14px_#000] sm:w-52">
              <Drawing id={`kind-${exercise}`} box={KIND_BOX} draw={drawKind(exercise === "read" ? "reading" : exercise)} />
            </span>
            <span className="min-w-0">
              <h2 className="display text-[clamp(1.5rem,4.4vw,3rem)] !leading-[1.04] text-ivory-50">{t(`lg.kind.${exercise === "read" ? "reading" : exercise}`)}</h2>
              <button className="link mt-3 inline-block" onClick={() => to("practice")}>
                {t("lg.allPractice")}
              </button>
            </span>
          </div>
        )}
        {exercise && item && back(item && exercise !== "talk" ? exercise : "practice", t(item && exercise === "read" ? "lg.allTexts" : item && exercise === "grammar" ? "lg.allLessons" : "lg.allPractice"))}
        {exercise === "read" ? (
          item ? (
            <Reader key={item} language={language} id={item} chat={chat} onQuestions={(spent) => setRun({ kind: "reading", ref: item, spent })} onRemoved={() => to("read")} />
          ) : (
            <Texts language={language} onOpen={(x) => to(`read/${x}`)} />
          )
        ) : exercise === "grammar" ? (
          item ? (
            <Lesson key={item} language={language} id={item} onPractise={(spent) => setRun({ kind: "grammar", ref: item, spent })} />
          ) : (
            <Lessons language={language} onOpen={(x) => to(`grammar/${x}`)} />
          )
        ) : exercise === "verbs" ? (
          <Verbs language={language} onStart={setRun} />
        ) : exercise === "talk" ? (
          <Talk language={language} chat={chat} onStart={setRun} onDone={() => to("today")} />
        ) : exercise === "mistakes" ? (
          <Mistakes language={language} onStart={setRun} onWords={stubborn} />
        ) : exercise === "placement" ? (
          <PlacementIntro language={language} onStart={() => setRun({ kind: "placement" })} />
        ) : tab === "today" ? (
          <Today language={language} go={to} />
        ) : tab === "practice" ? (
          <Practice language={language} chat={chat} go={to} onStart={setRun} />
        ) : tab === "words" ? (
          <Words key={String(leeches)} language={language} chat={chat} first={leeches ? "leech" : undefined} />
        ) : (
          <Progress language={language} onLeeches={stubborn} />
        )}
      </div>
      {settings && (
        <Setup
          language={language}
          onClose={() => setSettings(false)}
          onDone={() => setSettings(false)}
          onRemoved={() => (setSettings(false), go("/languages"))}
          onPlacement={WITH_DECK.has(language.code) ? () => (setSettings(false), to("placement")) : undefined}
        />
      )}
      {add}
    </>
  );
}

function state(l: LearnLanguage, t: ReturnType<typeof useT>) {
  if (l.openSession) return t("lang.stateOpen");
  if (l.doneToday && !l.due) return t("lang.stateDone");
  return t("lang.stateDue", { n: l.due, f: l.fresh });
}
