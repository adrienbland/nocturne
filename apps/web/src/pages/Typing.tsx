import type { TypingOverview, TypingPhrases } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { Choice } from "../components/learn/Choice";
import { byFinger } from "../components/learn/typing/advice";
import { Drill } from "../components/learn/typing/Drill";
import { COLOURS, FINGERS, type Finger } from "../components/learn/typing/keyboard";
import { currentLesson, LESSONS } from "../components/learn/typing/lessons";
import { KeyTips, lessonName, Path } from "../components/learn/typing/Path";
import { GAMES, ghostPace, makePlan, ownText, type Sources, type Spec } from "../components/learn/typing/plans";
import { GOALS, setTyping, touchOnly, useTypingPrefs, type Goal } from "../components/learn/typing/prefs";
import { Session } from "../components/learn/typing/Session";
import { CODE_LANGS, type CodeLang } from "../components/learn/typing/snippets";
import { Stats } from "../components/learn/typing/Stats";
import { LoadError, Skeleton, SwitchRow, Tabs } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";

type Tab = "session" | "course" | "text" | "code" | "weak" | "games" | "stats";

export function TypingPage() {
  const t = useT();
  const q = useQuery({ queryKey: ["learn", "typing"], queryFn: () => api<TypingOverview>("/api/learn/typing"), staleTime: 60_000 });
  const phrases = useQuery({ queryKey: ["learn", "phrases"], queryFn: () => api<TypingPhrases>("/api/learn/typing/phrases"), staleTime: Infinity }).data;
  const [bare, setBare] = useState(touchOnly);
  const [tab, setTab] = useState<Tab>(bare ? "stats" : "session");
  return (
    <>
      <header className="mb-1 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
        <h1 className="display text-[clamp(2rem,3.6vw,2.9rem)]">{t("nav.typing")}</h1>
        {q.data && (
          <p className="num text-sm text-ivory-400">{q.data.today.runs ? t("typing.todayN", { n: q.data.today.runs, m: Math.max(1, Math.round(q.data.today.minutes)) }) : t("typing.todayNone")}</p>
        )}
      </header>
      {bare && (
        <section className="my-6 border-l-[3px] border-crimson-500 pl-4">
          <p className="voice text-[19px] text-ivory-50">{t("typing.phoneTitle")}</p>
          <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-ivory-300">{t("typing.phoneLead")}</p>
          <button className="pill-line mt-3" onClick={() => (setBare(false), setTab("session"))}>
            {t("typing.phoneAnyway")}
          </button>
        </section>
      )}
      {!bare && (
        <Tabs
          label={t("nav.typing")}
          value={tab}
          options={(["session", "course", "text", "code", "weak", "games", "stats"] as const).map((x) => [x, t(`typing.tab.${x}`)] as const)}
          onChange={setTab}
        />
      )}
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96" />
      ) : tab === "stats" ? (
        <Stats data={q.data} onWeak={bare ? undefined : () => setTab("weak")} />
      ) : tab === "session" ? (
        <Session data={q.data} sources={{ phrases, keys: q.data.keys, pairs: q.data.pairs, bests: q.data.bests }} onGames={() => setTab("games")} />
      ) : (
        <Practice key={tab} tab={tab} data={q.data} phrases={phrases} />
      )}
    </>
  );
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function Practice({ tab, data, phrases }: { tab: Exclude<Tab, "stats" | "session">; data: TypingOverview; phrases?: TypingPhrases }) {
  const t = useT();
  const p = useTypingPrefs();
  const passed = useMemo(() => new Set(data.lessons.filter((l) => l.passed).map((l) => l.id)), [data.lessons]);
  const current = currentLesson(passed);
  const [open, setOpen] = useState(current);
  const [seed, setSeed] = useState(newSeed);
  const renew = useCallback(() => setSeed(newSeed()), []);
  const noText = tab === "text" && p.textKind === "own" && ownText(p.own).length < 20;

  // Drawn again with a new seed or another choice only: the figures move after each run, the text must not.
  const plan = useMemo(() => {
    const src: Sources = { phrases, keys: data.keys, pairs: data.pairs, bests: data.bests };
    const spec: Spec =
      tab === "course"
        ? { kind: "lesson", index: open }
        : tab === "code"
          ? { kind: "code", lang: p.code }
          : tab === "games"
            ? { kind: "game", game: p.game, lang: p.textLang, tempo: p.tempo }
            : tab === "weak"
              ? p.finger === "all"
                ? { kind: "weak", lang: p.textLang, goal: p.goal }
                : { kind: "finger", finger: p.finger, lang: p.textLang, goal: p.goal }
              : p.textKind === "own" && !noText
                ? { kind: "own", text: p.own }
                : { kind: "text", lang: p.textLang, from: p.textKind === "own" ? "sentences" : p.textKind, goal: p.goal };
    return makePlan(spec, seed + (tab === "games" ? GAMES.indexOf(p.game) : 0), src);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, open, seed, p.goal, p.code, p.textLang, p.textKind, p.own, p.finger, p.game, p.tempo, phrases, noText]);

  const goTo = (i: number) => {
    setOpen(i);
    renew();
  };
  const lesson = LESSONS[open]!;
  const lessonState = data.lessons.find((l) => l.id === lesson.id);
  return (
    <>
      {tab === "course" && <Path passed={passed} current={current} open={open} onOpen={goTo} />}
      {tab === "games" && <Games data={data} />}
      {tab !== "course" && tab !== "games" && <Choices tab={tab} data={data} />}
      {noText ? null : (
        <Drill
          key={tab === "course" ? open : tab === "games" ? p.game : tab}
          plan={plan}
          current={current}
          onNew={renew}
          next={(r) => (tab === "course" && open < LESSONS.length - 1 && (r.accuracy >= 95 || passed.has(lesson.id)) ? { label: t("typing.nextLesson"), run: () => goTo(open + 1) } : null)}
          side={
            tab === "course" && (
              <section>
                <h2 className="title text-[17px] text-ivory-50">{t("typing.lessonN", { n: open + 1, l: lessonName(lesson.id, t) })}</h2>
                <p className="mb-3 mt-1.5 text-[13px] leading-relaxed text-ivory-300">
                  {t(
                    open === 0
                      ? "typing.tip.start"
                      : lesson.kind === "capitals"
                        ? lesson.id === "capitals-left"
                          ? "typing.tip.capitalsLeft"
                          : "typing.tip.capitalsRight"
                        : lesson.id === "altgr" || lesson.id === "braces"
                          ? "typing.tip.altgr"
                          : lesson.part === "home"
                            ? "typing.tip.home"
                            : lesson.kind === "numbers"
                              ? "typing.tip.numbers"
                              : "typing.tip.reach",
                  )}
                </p>
                <KeyTips lesson={lesson} />
                <p className="num mt-3 text-[13px] text-ivory-400">
                  {lessonState ? t("typing.lessonBest", { a: Math.floor(lessonState.bestAccuracy), n: lessonState.runs }) : t("typing.lessonGoal")}
                </p>
              </section>
            )
          }
        />
      )}
    </>
  );
}

/** The games: what each asks for, and how far one has gone. */
function Games({ data }: { data: TypingOverview }) {
  const t = useT();
  const p = useTypingPrefs();
  return (
    <section className="mb-7">
      <div role="radiogroup" aria-label={t("typing.tab.games")} className="grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
        {GAMES.map((g) => {
          const best = data.bests.find((b) => b.mode === g && b.lang === p.textLang && (g !== "rhythm" || b.goal === `rhythm-${p.tempo}`));
          const on = p.game === g;
          return (
            <button
              key={g}
              role="radio"
              aria-checked={on}
              onClick={() => setTyping({ game: g })}
              className={`flex flex-col justify-start border-l-[3px] py-2.5 pl-4 pr-2 text-left transition-colors ${on ? "border-crimson-500" : "border-ink-700 hover:border-ivory-500"}`}
            >
              <span className="flex w-full items-baseline justify-between gap-3">
                <span className={`title text-[17px] ${on ? "text-ivory-50" : "text-ivory-200"}`}>{t(`typing.game.${g}`)}</span>
                {best && <span className="num shrink-0 text-[13px] text-ivory-400">{best.score === best.wpm ? t("typing.wpmN", { n: Math.round(best.wpm) }) : t("typing.charsN", { n: best.score })}</span>}
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-ivory-400">{t(`typing.game.${g}.how`)}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
        <LangChoice />
        {p.game === "ghost" && <p className="num text-sm text-ivory-300">{t("typing.ghostAt", { n: Math.round(ghostPace(data.bests, p.textLang)) })}</p>}
        {p.game === "rhythm" && (
          <>
            <label className="num flex items-center gap-3 text-sm text-ivory-300">
              <input type="range" min={60} max={360} step={20} value={p.tempo} onChange={(e) => setTyping({ tempo: Number(e.target.value) })} className="w-40 accent-crimson-500" />
              {t("typing.tempoN", { n: p.tempo, w: Math.round(p.tempo / 5) })}
            </label>
            <div className="w-40">
              <SwitchRow label={t("typing.sound")} checked={p.sound} onChange={(sound) => setTyping({ sound })} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function LangChoice() {
  const t = useT();
  const p = useTypingPrefs();
  return (
    <Choice
      label={t("typing.language")}
      value={p.textLang}
      options={[
        ["fr", t("typing.french")],
        ["en", t("typing.english")],
      ]}
      onChange={(textLang) => setTyping({ textLang })}
    />
  );
}

function Choices({ tab, data }: { tab: "text" | "code" | "weak"; data: TypingOverview }) {
  const t = useT();
  const p = useTypingPrefs();
  const [draft, setDraft] = useState(p.own);
  if (tab === "code")
    return (
      <div className="scrollbar-none mb-5 overflow-x-auto">
        <Choice label={t("typing.codeLang")} value={p.code} options={Object.entries(CODE_LANGS) as [CodeLang, string][]} onChange={(code) => setTyping({ code })} />
      </div>
    );
  const weakReady = byFinger(data.keys).reduce((n, f) => n + f.strokes, 0) > 100;
  const own = tab === "text" && p.textKind === "own";
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {!(tab === "text" && (p.textKind === "cards" || own)) && <LangChoice />}
      {tab === "text" && (
        <div className="scrollbar-none max-w-full overflow-x-auto">
          <Choice
            label={t("typing.kind")}
            value={p.textKind}
            options={[
              ["words", t("typing.words")],
              ["sentences", t("typing.sentences")],
              ["cards", t("typing.cards")],
              ["own", t("typing.own")],
            ]}
            onChange={(textKind) => setTyping({ textKind })}
          />
        </div>
      )}
      {tab === "weak" && (
        <select className="field w-auto rounded-full pl-4" aria-label={t("typing.target")} value={p.finger} onChange={(e) => setTyping({ finger: e.target.value as Finger | "all" })}>
          <option value="all">{t("typing.tab.weak")}</option>
          {FINGERS.filter((f) => f[1] !== "t").map((f) => (
            <option key={f} value={f}>
              {t(`typing.finger.${f}`)}
            </option>
          ))}
        </select>
      )}
      {!own && (
        <select className="field w-auto rounded-full pl-4" aria-label={t("typing.length")} value={p.goal} onChange={(e) => setTyping({ goal: e.target.value as Goal })}>
          {GOALS.map((g) => (
            <option key={g} value={g}>
              {g.endsWith("s") ? t("typing.secondsN", { n: parseInt(g) }) : t("typing.wordsN", { n: parseInt(g) })}
            </option>
          ))}
        </select>
      )}
      {tab === "weak" && (
        <p className="flex basis-full items-center gap-2 text-sm text-ivory-400">
          {p.finger !== "all" && <span className="size-3 rounded-full" style={{ background: COLOURS[p.finger].screen }} aria-hidden="true" />}
          {t(p.finger !== "all" ? "typing.fingerLead" : weakReady ? "typing.weakLead" : "typing.weakSoon")}
        </p>
      )}
      {own && (
        <form
          className="basis-full"
          onSubmit={(e) => {
            e.preventDefault();
            setTyping({ own: draft.slice(0, 10_000) });
          }}
        >
          <textarea className="field min-h-28 w-full max-w-3xl" value={draft} maxLength={10_000} onChange={(e) => setDraft(e.target.value)} aria-label={t("typing.own")} placeholder={t("typing.ownHint")} />
          <button className="pill-line mt-2" disabled={ownText(draft).length < 20 || draft === p.own}>
            {t("typing.ownUse")}
          </button>
        </form>
      )}
    </div>
  );
}
