import type { LearnLanguage } from "@nocturne/shared";
import { useState } from "react";
import { useLocation } from "wouter";
import { useLanguages } from "../components/learn/languages/api";
import { Progress } from "../components/learn/languages/Progress";
import { Session } from "../components/learn/languages/Session";
import { Setup } from "../components/learn/languages/Setup";
import { Talk } from "../components/learn/languages/Talk";
import { Words } from "../components/learn/languages/Words";
import { Empty, LoadError, PageHeader, Skeleton, Stat, Tabs } from "../components/ui";
import { useT } from "../i18n";

const TABS = ["today", "words", "talk", "progress"] as const;
type Tab = (typeof TABS)[number];

/** /languages, /languages/<id>, /languages/<id>/<tab>, /languages/<id>/session */
export function LanguagesPage() {
  const t = useT();
  const [loc, go] = useLocation();
  const [, , id = "", sub = "today"] = loc.split("/");
  const q = useLanguages();
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [leeches, setLeeches] = useState(false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { languages, chat } = q.data;
  const add = adding && <Setup taken={languages.map((l) => l.name)} onClose={() => setAdding(false)} onDone={(l) => (setAdding(false), go(`/languages/${l.id}`))} />;
  const language = languages.find((l) => l.id === id) ?? (languages.length === 1 ? languages[0] : undefined);

  if (!languages.length)
    return (
      <>
        <PageHeader title={t("nav.languages")} />
        <Empty
          title={t("lang.emptyTitle")}
          action={
            <button className="pill-red" onClick={() => setAdding(true)}>
              {t("lang.choose")}
            </button>
          }
        >
          {t("lang.emptyLead")}
        </Empty>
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
        <ul>
          {languages.map((l) => (
            <li key={l.id} className="row flex flex-wrap items-center gap-x-6 gap-y-3 py-5">
              <button className="min-w-0 flex-1 text-left" onClick={() => go(`/languages/${l.id}`)}>
                <span className="display block text-[clamp(1.7rem,4vw,2.6rem)] text-ivory-50">{l.name}</span>
                <span className="num mt-1.5 block text-sm text-ivory-400">
                  {l.level}, {state(l, t)}
                </span>
              </button>
              <button className={l.doneToday ? "pill-line" : "pill-red"} onClick={() => go(`/languages/${l.id}/session`)}>
                {t(l.openSession ? "lang.resumeSession" : l.doneToday ? "lang.moreShort" : "lang.startSession")}
              </button>
            </li>
          ))}
        </ul>
        {add}
      </>
    );

  if (sub === "session") return <Session key={language.id} language={language} onLeave={() => go(`/languages/${language.id}`)} />;
  const tab = (TABS as readonly string[]).includes(sub) ? (sub as Tab) : "today";
  const open = (x: Tab) => {
    if (x !== "words") setLeeches(false);
    go(`/languages/${language.id}${x === "today" ? "" : `/${x}`}`);
  };
  return (
    <>
      <PageHeader
        title={language.name}
        action={
          <>
            {languages.length > 1 && (
              <button className="pill-ghost" onClick={() => go("/languages")}>
                {t("lang.all")}
              </button>
            )}
            <button className="pill-ghost" onClick={() => setAdding(true)}>
              {t("lang.add")}
            </button>
            <button className="pill-line" onClick={() => setSettings(true)}>
              {t("lang.settings")}
            </button>
          </>
        }
      />
      <Tabs label={language.name} value={tab} options={TABS.map((x) => [x, t(`lang.tab.${x}`)] as const)} onChange={open} />
      {tab === "today" ? (
        <Today language={language} onStart={() => go(`/languages/${language.id}/session`)} onTalk={() => open("talk")} />
      ) : tab === "words" ? (
        <Words key={`${language.id}${leeches}`} language={language} chat={chat} first={leeches ? "leech" : undefined} />
      ) : tab === "talk" ? (
        <Talk key={language.id} language={language} chat={chat} />
      ) : (
        <Progress language={language} onLeeches={() => (setLeeches(true), go(`/languages/${language.id}/words`))} />
      )}
      {settings && <Setup language={language} onClose={() => setSettings(false)} onDone={() => setSettings(false)} onRemoved={() => (setSettings(false), go("/languages"))} />}
      {add}
    </>
  );
}

function state(l: LearnLanguage, t: ReturnType<typeof useT>) {
  if (l.openSession) return t("lang.stateOpen");
  if (l.doneToday && !l.due) return t("lang.stateDone");
  return t("lang.stateDue", { n: l.due, f: l.fresh });
}

function Today({ language: l, onStart, onTalk }: { language: LearnLanguage; onStart: () => void; onTalk: () => void }) {
  const t = useT();
  const nothing = !l.due && !l.fresh && !l.openSession;
  return (
    <section>
      <p className="voice max-w-[30ch] text-[clamp(1.5rem,3.6vw,2.5rem)] leading-[1.18] text-ivory-50">
        {t(l.openSession ? "lang.todayOpen" : l.doneToday ? "lang.todayDone" : nothing ? (l.words ? "lang.todayNothing" : "lang.todayEmpty") : "lang.todayReady", { m: l.minutes })}
      </p>
      <div className="mt-8 flex flex-wrap gap-x-14 gap-y-6 [&_.etched]:-my-[.06em]">
        <Stat size="lg" value={l.due} label={t("lang.toReview")} etched={!l.due} />
        <Stat size="lg" value={l.fresh} label={t("lang.newToday")} etched={!l.fresh} />
        <Stat size="lg" value={l.known} unit={`/ ${l.words}`} label={t("lang.known")} etched={!l.known} />
      </div>
      <div className="mt-10 flex flex-wrap gap-2">
        {(l.words > 0 || l.openSession) && (
          <button className={`${l.doneToday ? "pill-line" : "pill-red"} h-11 px-6`} onClick={onStart}>
            {t(l.openSession ? "lang.resumeSession" : l.doneToday || nothing ? "lang.moreShort" : "lang.startSession")}
          </button>
        )}
        <button className="pill-ghost h-11" onClick={onTalk}>
          {t("lang.tab.talk")}
        </button>
      </div>
      {l.why && <p className="mt-12 max-w-[60ch] border-t border-ink-700 pt-5 text-sm text-ivory-400">{t("lang.whyLine", { w: l.why })}</p>}
    </section>
  );
}
