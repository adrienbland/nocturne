import type { TypingOverview, TypingPhrases } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { Drawing } from "../components/hall/Drawing";
import { Choice } from "../components/learn/Choice";
import { KIND_BOX } from "../components/learn/languages/travel/kinds";
import { byFinger } from "../components/learn/typing/advice";
import { BOOK_IDS, BOOKS, type BookId } from "../components/learn/typing/books";
import { Drill } from "../components/learn/typing/Drill";
import { COLOURS, FINGERS, type Finger } from "../components/learn/typing/keyboard";
import { currentLesson, LESSONS } from "../components/learn/typing/lessons";
import { Machine } from "../components/learn/typing/Machine";
import { KeyTips, lessonName, Path } from "../components/learn/typing/Path";
import { GAMES, ghostPace, makePlan, ownCode, ownText, slowPairs, type Sources, type Spec } from "../components/learn/typing/plans";
import { GOALS, setTyping, touchOnly, useTypingPrefs, type Goal } from "../components/learn/typing/prefs";
import { drawGame } from "../components/learn/typing/plates";
import { Session } from "../components/learn/typing/Session";
import { CODE_LANGS, type CodeLang } from "../components/learn/typing/snippets";
import { Stats } from "../components/learn/typing/Stats";
import { LoadError, PageHeader, Skeleton, SwitchRow, Tabs } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";

type Tab = "session" | "course" | "text" | "code" | "weak" | "games" | "stats";

export function TypingPage() {
  const t = useT();
  const q = useQuery({ queryKey: ["learn", "typing"], queryFn: () => api<TypingOverview>("/api/learn/typing"), staleTime: 60_000 });
  const phrases = useQuery({ queryKey: ["learn", "phrases"], queryFn: () => api<TypingPhrases>("/api/learn/typing/phrases"), staleTime: Infinity }).data;
  const [bare, setBare] = useState(touchOnly);
  const [tab, setTab] = useState<Tab>(bare ? "stats" : "session");
  /** A lesson picked on the machine. */
  const [first, setFirst] = useState<number | null>(null);
  return (
    <>
      <PageHeader
        title={t("nav.typing")}
        action={
          q.data && (
            <div className="text-sm text-ivory-200">
              <p className="num">{q.data.today.runs ? t("typing.todayN", { n: q.data.today.runs, m: Math.max(1, Math.round(q.data.today.minutes)) }) : t("typing.todayNone")}</p>
              {q.data.goals.minutes > 0 && (
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-ivory-100/20" role="img" aria-label={t("typing.goalToday", { n: Math.round(q.data.today.minutes), m: q.data.goals.minutes })} title={t("typing.goalToday", { n: Math.round(q.data.today.minutes), m: q.data.goals.minutes })}>
                  <span className="block h-full rounded-full bg-ivory-100" style={{ width: `${Math.min(100, (100 * q.data.today.minutes) / q.data.goals.minutes)}%` }} />
                </span>
              )}
            </div>
          )
        }
      />
      {bare && (
        <section className="mx-auto mb-10 mt-6 max-w-xl">
          <Machine passed={new Set(q.data?.lessons.filter((l) => l.passed).map((l) => l.id))} current={currentLesson(new Set(q.data?.lessons.filter((l) => l.passed).map((l) => l.id)))} onLesson={(i) => (setBare(false), setFirst(i), setTab("course"))}>
            <h2 className="title text-[18px] leading-snug text-ivory-50">{t("typing.phoneTitle")}</h2>
            <p className="mt-1.5 text-[14.5px] leading-relaxed text-ivory-300">{t("typing.phoneLead")}</p>
            <button className="pill-line mt-3" onClick={() => (setBare(false), setTab("session"))}>
              {t("typing.phoneAnyway")}
            </button>
          </Machine>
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
        <Stats data={q.data} onWeak={bare ? undefined : () => (setTyping({ finger: "all" }), setTab("weak"))} onPairs={bare ? undefined : (pairs) => (setTyping({ finger: "pairs", pairs }), setTab("weak"))} />
      ) : tab === "session" ? (
        <Session data={q.data} sources={{ phrases, keys: q.data.keys, pairs: q.data.pairs, bests: q.data.bests }} onGames={() => setTab("games")} onLesson={(i) => (setFirst(i), setTab("course"))} />
      ) : (
        <Practice key={tab} tab={tab} data={q.data} phrases={phrases} first={first} />
      )}
    </>
  );
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function Practice({ tab, data, phrases, first }: { first: number | null; tab: Exclude<Tab, "stats" | "session">; data: TypingOverview; phrases?: TypingPhrases }) {
  const t = useT();
  const p = useTypingPrefs();
  const passed = useMemo(() => new Set(data.lessons.filter((l) => l.passed).map((l) => l.id)), [data.lessons]);
  const current = currentLesson(passed);
  const [open, setOpen] = useState(first ?? current);
  const [seed, setSeed] = useState(newSeed);
  const renew = useCallback(() => setSeed(newSeed()), []);
  const noText = (tab === "text" && p.textKind === "own" && ownText(p.own).length < 20) || (tab === "code" && p.code === "own" && ownCode(p.ownCode).length < 20);
  const part = (p.bookAt[p.book] ?? 0) % BOOKS[p.book].parts.length;
  const reading = tab === "text" && p.textKind === "books";
  const turn = (to: number) => setTyping({ bookAt: { ...p.bookAt, [p.book]: to } });

  // Drawn again with a new seed or another choice only: the figures move after each run, the text must not.
  const plan = useMemo(() => {
    const src: Sources = { phrases, keys: data.keys, pairs: data.pairs, bests: data.bests };
    const spec: Spec =
      tab === "course"
        ? { kind: "lesson", index: open }
        : tab === "code"
          ? p.code === "own"
            ? { kind: "ownCode", text: p.ownCode }
            : { kind: "code", lang: p.code }
          : tab === "games"
            ? { kind: "game", game: p.game, lang: p.textLang, tempo: p.tempo }
            : tab === "weak"
              ? p.finger === "all"
                ? { kind: "weak", lang: p.textLang, goal: p.goal }
                : p.finger === "pairs"
                  ? { kind: "pairs", pairs: p.pairs, lang: p.textLang, goal: p.goal }
                  : { kind: "finger", finger: p.finger, lang: p.textLang, goal: p.goal }
              : p.textKind === "own" && !noText
                ? { kind: "own", text: p.own }
                : p.textKind === "books"
                  ? { kind: "book", book: p.book, part }
                  : p.textKind === "numbers"
                    ? { kind: "numbers", lang: p.textLang, goal: p.goal }
                    : { kind: "text", lang: p.textLang, from: p.textKind === "own" ? "sentences" : p.textKind, goal: p.goal };
    return makePlan(spec, seed + (tab === "games" ? GAMES.indexOf(p.game) : 0), src);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, open, seed, p.goal, p.code, p.textLang, p.textKind, p.own, p.ownCode, p.book, part, p.pairs, p.finger, p.game, p.tempo, phrases, noText]);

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
      {tab !== "course" && tab !== "games" && <Choices tab={tab} data={data} part={part} onPart={turn} />}
      {noText ? null : (
        <Drill
          key={tab === "course" ? open : tab === "games" ? p.game : reading ? `${p.book}${part}` : tab}
          plan={plan}
          current={current}
          onNew={renew}
          next={(r) => (tab === "course" && open < LESSONS.length - 1 && (r.accuracy >= 95 || passed.has(lesson.id)) ? { label: t("typing.nextLesson"), run: () => goTo(open + 1) } : reading && part < BOOKS[p.book].parts.length - 1 ? { label: t("typing.bookNext"), run: () => turn(part + 1) } : null)}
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
      <div role="radiogroup" aria-label={t("typing.tab.games")} className="dare">
        {GAMES.map((g) => {
          const best = data.bests.find((b) => b.mode === g && b.lang === p.textLang && (g !== "rhythm" || b.goal === `rhythm-${p.tempo}`));
          return (
            <button key={g} role="radio" aria-checked={p.game === g} onClick={() => setTyping({ game: g })}>
              <span className="block w-full overflow-hidden">
                <Drawing id={`dare-${g}`} box={KIND_BOX} draw={drawGame(g)} />
              </span>
              <span className="block w-full px-3.5 pb-3.5 pt-2.5">
                <span className="flex w-full flex-wrap items-baseline justify-between gap-x-3">
                  <span className="display text-[clamp(1.05rem,1.7vw,1.35rem)] !leading-tight text-ivory-50">{t(`typing.game.${g}`)}</span>
                  {best && <span className="num shrink-0 text-[14px] text-[#f0cf8c]">{best.score === best.wpm ? t("typing.wpmN", { n: Math.round(best.wpm) }) : t("typing.charsN", { n: best.score })}</span>}
                </span>
                <span className="mt-1 block text-[13.5px] leading-snug text-ivory-300">{t(`typing.game.${g}.how`)}</span>
              </span>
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

function Choices({ tab, data, part, onPart }: { tab: "text" | "code" | "weak"; data: TypingOverview; part: number; onPart: (n: number) => void }) {
  const t = useT();
  const p = useTypingPrefs();
  if (tab === "code")
    return (
      <div className="mb-5">
        <div className="scrollbar-none overflow-x-auto max-md:fade-x">
          <Choice className="!max-w-none" label={t("typing.codeLang")} value={p.code} options={[...(Object.entries(CODE_LANGS) as [CodeLang, string][]), ["own" as const, t("typing.ownCode")] as const]} onChange={(code) => setTyping({ code })} />
        </div>
        {p.code === "own" && <Own key="code" value={p.ownCode} label={t("typing.ownCode")} hint={t("typing.ownCodeHint")} ready={(s) => ownCode(s).length >= 20} onUse={(own) => setTyping({ ownCode: own })} mono />}
      </div>
    );
  const weakReady = byFinger(data.keys).reduce((n, f) => n + f.strokes, 0) > 100;
  const own = tab === "text" && p.textKind === "own";
  const reading = tab === "text" && p.textKind === "books";
  const aimed = p.finger === "pairs" ? (p.pairs.length ? p.pairs : slowPairs(data.pairs, p.textLang)) : [];
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {!(tab === "text" && (p.textKind === "cards" || own || reading)) && <LangChoice />}
      {tab === "text" && (
        <div className="scrollbar-none max-w-full overflow-x-auto">
          <Choice className="!max-w-none"
            label={t("typing.kind")}
            value={p.textKind}
            options={[
              ["words", t("typing.words")],
              ["sentences", t("typing.sentences")],
              ["books", t("typing.books")],
              ["numbers", t("typing.numbers")],
              ["cards", t("typing.cards")],
              ["own", t("typing.own")],
            ]}
            onChange={(textKind) => setTyping({ textKind })}
          />
        </div>
      )}
      {tab === "weak" && (
        <select className="field w-auto rounded-full pl-4" aria-label={t("typing.target")} value={p.finger} onChange={(e) => setTyping({ finger: e.target.value as Finger | "all" | "pairs", pairs: [] })}>
          <option value="all">{t("typing.tab.weak")}</option>
          <option value="pairs">{t("typing.pairs")}</option>
          {FINGERS.filter((f) => f[1] !== "t").map((f) => (
            <option key={f} value={f}>
              {t(`typing.finger.${f}`)}
            </option>
          ))}
        </select>
      )}
      {reading && (
        <>
          <select className="field w-auto min-w-0 max-w-full rounded-full pl-4 pr-9" aria-label={t("typing.books")} value={p.book} onChange={(e) => setTyping({ book: e.target.value as BookId })}>
            {(["fr", "en"] as const).map((l) => (
              <optgroup key={l} label={t(l === "fr" ? "typing.french" : "typing.english")}>
                {BOOK_IDS.filter((b) => BOOKS[b].lang === l).map((b) => (
                  <option key={b} value={b}>
                    {BOOKS[b].title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <p className="num flex basis-full flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ivory-300">
            {BOOKS[p.book].author}, {BOOKS[p.book].year}
            <span className="text-ivory-400">{t("typing.bookPart", { n: part + 1, m: BOOKS[p.book].parts.length })}</span>
            {part > 0 && (
              <button className="link" onClick={() => onPart(part - 1)}>
                {t("typing.bookBack")}
              </button>
            )}
            {part < BOOKS[p.book].parts.length - 1 && (
              <button className="link" onClick={() => onPart(part + 1)}>
                {t("typing.bookNext")}
              </button>
            )}
          </p>
        </>
      )}
      {!own && !reading && (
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
          {p.finger !== "all" && p.finger !== "pairs" && <span className="size-3 rounded-full" style={{ background: COLOURS[p.finger].screen }} aria-hidden="true" />}
          {p.finger === "pairs" ? t(p.pairs.length ? "typing.pairsAimed" : "typing.pairsAuto", { p: aimed.join(", ") }) : t(p.finger !== "all" ? "typing.fingerLead" : weakReady ? "typing.weakLead" : "typing.weakSoon")}
        </p>
      )}
      {own && <Own key="text" value={p.own} label={t("typing.own")} hint={t("typing.ownHint")} ready={(x) => ownText(x).length >= 20} onUse={(x) => setTyping({ own: x })} />}
    </div>
  );
}

/** A text of one's own, kept on this device. */
function Own({ value, label, hint, ready, onUse, mono }: { value: string; label: string; hint: string; ready: (s: string) => boolean; onUse: (s: string) => void; mono?: boolean }) {
  const t = useT();
  const [draft, setDraft] = useState(value);
  return (
    <form
      className="mt-3 basis-full"
      onSubmit={(e) => {
        e.preventDefault();
        onUse(draft.slice(0, 10_000));
      }}
    >
      <textarea className={`field min-h-28 w-full max-w-3xl ${mono ? "font-mono text-sm" : ""}`} value={draft} maxLength={10_000} spellCheck={!mono} onChange={(e) => setDraft(e.target.value)} aria-label={label} placeholder={hint} />
      <button className="pill-line mt-2 block" disabled={!ready(draft) || draft === value}>
        {t("typing.ownUse")}
      </button>
    </form>
  );
}
