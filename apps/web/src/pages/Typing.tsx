import type { TypingOverview, TypingPhrases, TypingRunInput, TypingRunResult } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Choice } from "../components/learn/Choice";
import { byFinger } from "../components/learn/typing/advice";
import { accuracy, curve, rightChars, wpm, type Run } from "../components/learn/typing/engine";
import { Hands } from "../components/learn/typing/Hands";
import { canType, KEY, strokesFor, type Stroke } from "../components/learn/typing/keyboard";
import { activeFingers, Keyboard } from "../components/learn/typing/Keyboard";
import { currentLesson, freeText, learnedAt, LESSONS, lessonText, random, weakText } from "../components/learn/typing/lessons";
import { KeyboardSetup } from "../components/server/KeyboardSetup";
import type { LightMode } from "../components/learn/typing/lights";
import { KeyTips, lessonName, Path } from "../components/learn/typing/Path";
import { GOALS, setTyping, touchOnly, useTypingPrefs, type Goal } from "../components/learn/typing/prefs";
import { Signal, useSignal } from "../components/learn/typing/signal";
import { Results, type Finished } from "../components/learn/typing/Results";
import { CODE_LANGS, SNIPPETS, type CodeLang } from "../components/learn/typing/snippets";
import { Stats } from "../components/learn/typing/Stats";
import { Surface, type SurfaceHandle } from "../components/learn/typing/Surface";
import { useKeyboardInfo, useLights } from "../components/learn/typing/useLights";
import { EN_SENTENCES, EN_WORDS, FR_SENTENCES, FR_WORDS } from "../components/learn/typing/words";
import { LoadError, Skeleton, SwitchRow, Tabs } from "../components/ui";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { emitXp } from "../lib/xp";

type Tab = "course" | "text" | "code" | "weak" | "stats";

export function TypingPage() {
  const t = useT();
  const q = useQuery({ queryKey: ["learn", "typing"], queryFn: () => api<TypingOverview>("/api/learn/typing"), staleTime: 60_000 });
  const [bare, setBare] = useState(touchOnly);
  const [tab, setTab] = useState<Tab>(bare ? "stats" : "course");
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
          <button className="pill-line mt-3" onClick={() => (setBare(false), setTab("course"))}>
            {t("typing.phoneAnyway")}
          </button>
        </section>
      )}
      {!bare && (
        <Tabs
          label={t("nav.typing")}
          value={tab}
          options={(["course", "text", "code", "weak", "stats"] as const).map((x) => [x, t(`typing.tab.${x}`)] as const)}
          onChange={setTab}
        />
      )}
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <Skeleton className="h-96" />
      ) : tab === "stats" ? (
        <Stats data={q.data} onWeak={bare ? undefined : () => setTab("weak")} />
      ) : (
        <Practice key={tab} tab={tab} data={q.data} />
      )}
    </>
  );
}

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

function Practice({ tab, data }: { tab: Exclude<Tab, "stats">; data: TypingOverview }) {
  const t = useT();
  const qc = useQueryClient();
  const p = useTypingPrefs();
  const phrases = useQuery({ queryKey: ["learn", "phrases"], queryFn: () => api<TypingPhrases>("/api/learn/typing/phrases"), staleTime: Infinity, enabled: tab === "text" }).data;
  const passed = useMemo(() => new Set(data.lessons.filter((l) => l.passed).map((l) => l.id)), [data.lessons]);
  const current = currentLesson(passed);
  const [open, setOpen] = useState(current);
  const [seed, setSeed] = useState(newSeed);
  const [next] = useState(() => new Signal<Stroke | null>(null));
  const [down] = useState(() => new Signal<ReadonlySet<string>>(new Set()));
  const [lightsFailed, setLightsFailed] = useState(false);
  const [result, setResult] = useState<Finished | null>(null);
  const [otherLayout, setOtherLayout] = useState(false);
  const surface = useRef<SurfaceHandle>(null);
  // The weak keys of when the text was drawn: the figures move after each run, the text must not.
  const weakKeys = useRef(data);
  weakKeys.current = data;

  const text = useMemo(() => {
    const rnd = random(seed);
    const count = p.goal.endsWith("w") ? parseInt(p.goal) : Math.ceil(parseInt(p.goal) * 3.2);
    if (tab === "course") return lessonText(open, seed);
    if (tab === "code") return SNIPPETS[p.code][seed % SNIPPETS[p.code].length]!;
    const bank = p.textLang === "en" ? EN_WORDS : FR_WORDS;
    if (tab === "weak") return weakText(weakKeys.current.keys, weakKeys.current.pairs, bank, count, rnd);
    if (p.textKind === "words") return freeText(bank, null, count, rnd);
    const mine = p.textKind === "cards" ? (phrases?.cards ?? []) : [...(p.textLang === "en" ? EN_SENTENCES : FR_SENTENCES), ...(phrases?.[p.textLang] ?? [])];
    const usable = mine.filter(canType);
    return freeText(bank, usable.length ? usable : FR_SENTENCES, count, rnd);
  }, [tab, open, seed, p.goal, p.code, p.textLang, p.textKind, phrases]);
  const seconds = (tab === "text" || tab === "weak") && p.goal.endsWith("s") ? parseInt(p.goal) : null;

  const learned = useMemo(() => {
    // Shown as learnt: the keys of the course so far, and those that hold or carry them.
    const chars = learnedAt(tab === "course" ? open : Math.max(open, current));
    const codes = new Set(["Space", "Backspace", "ShiftLeft", "ShiftRight", "AltRight"]);
    for (const c of chars) for (const s of strokesFor(c)) codes.add(s.code);
    return codes;
  }, [open, current, tab]);

  const save = useMutation({
    mutationFn: (b: TypingRunInput) => api<TypingRunResult>("/api/learn/typing/runs", { body: b }),
    onSuccess: (r) => {
      emitXp(r.rpg);
      for (const key of [["learn"], ["rpg"], ["today"]]) void qc.invalidateQueries({ queryKey: key });
    },
  });
  const finish = (run: Run, ms: number) => {
    const c = curve(run.times, ms);
    const mean = c.reduce((a, b) => a + b, 0) / c.length;
    const sd = Math.sqrt(c.reduce((a, b) => a + (b - mean) ** 2, 0) / c.length);
    const chars = rightChars(run);
    setResult({ run, wpm: wpm(chars, ms), raw: wpm(run.strokes, ms), accuracy: accuracy(run), consistency: mean ? Math.round(100 * Math.max(0, 1 - sd / mean)) : 0, curve: c });
    if (run.strokes < 10) return;
    save.mutate({
      mode: tab,
      goal: tab === "course" ? "lesson" : tab === "code" ? "snippet" : p.goal,
      ...(tab === "course" ? { lesson: LESSONS[open]!.id } : { lang: tab === "code" ? p.code : tab === "text" && p.textKind === "cards" ? "fr" : p.textLang }),
      typed: run.strokes,
      correct: run.right,
      chars,
      durationMs: Math.round(ms),
      curve: c,
      keys: [...run.keys.values()].slice(0, 200),
      pairs: [...run.pairs.values()].slice(0, 1500),
    });
  };

  // The text takes the keyboard when the page opens and after a restart, not while choices are browsed.
  const wantsFocus = useRef(!touchOnly());
  const restart = useCallback(() => {
    wantsFocus.current = true;
    setResult(null);
    save.reset();
    setSeed(newSeed());
  }, [save]);
  useEffect(() => {
    if (result || !wantsFocus.current) return;
    wantsFocus.current = false;
    surface.current?.focus();
  }, [result, text]);
  const goTo = (i: number) => {
    setOpen(i);
    restart();
  };

  const lesson = LESSONS[open]!;
  const lessonState = data.lessons.find((l) => l.id === lesson.id);
  const nextOk = tab === "course" && open < LESSONS.length - 1 && !!result && (result.accuracy >= 95 || passed.has(lesson.id));
  return (
    <>
      <Lights next={next} learned={learned} onFailed={setLightsFailed} />
      {tab === "course" && <Path passed={passed} current={current} open={open} onOpen={goTo} />}
      {tab !== "course" && <Choices tab={tab} weakReady={byFinger(data.keys).reduce((n, f) => n + f.strokes, 0) > 100} />}
      {result ? (
        <Results
          result={result}
          saved={save.data ?? null}
          saveFailed={save.isError}
          onRetrySave={() => save.variables && save.mutate(save.variables)}
          course={tab === "course"}
          onNextLesson={nextOk ? () => goTo(open + 1) : null}
          onAgain={restart}
        />
      ) : (
        <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_15.5rem]">
          <div className="min-w-0">
            <Surface
              key={`${seed}${text.length}`}
              ref={surface}
              text={text}
              code={tab === "code"}
              seconds={seconds}
              stopOnError={p.stopOnError}
              onFinish={finish}
              onRestart={restart}
              onNext={next.set}
              onKeys={down.set}
              onOtherLayout={() => setOtherLayout(true)}
            />
            {otherLayout && <p className="mt-2 text-sm text-ember-400">{t("typing.otherLayout")}</p>}
            <Instrument next={next} down={down} learned={tab === "course" ? learned : undefined} />
          </div>
          <aside className="space-y-7 xl:pt-8">
            {tab === "course" && (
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
            )}
            <Options failed={lightsFailed} />
          </aside>
        </div>
      )}
    </>
  );
}

/** Lights the real keyboard; draws nothing. */
function Lights({ next, learned, onFailed }: { next: Signal<Stroke | null>; learned: ReadonlySet<string>; onFailed: (v: boolean) => void }) {
  const failed = useLights(useTypingPrefs().lights, useSignal(next), learned);
  useEffect(() => onFailed(failed), [failed, onFailed]);
  return null;
}

/** The keyboard and the hands: the part of the page that follows every key. */
function Instrument({ next, down, learned }: { next: Signal<Stroke | null>; down: Signal<ReadonlySet<string>>; learned?: ReadonlySet<string> }) {
  const t = useT();
  const p = useTypingPrefs();
  const to = useSignal(next);
  const pressed = useSignal(down);
  const active = useMemo(() => activeFingers(to), [to]);
  return (
    <div className="relative mt-3">
      <Keyboard next={to} pressed={pressed} learned={learned} letters={p.letters} label={t("typing.keyboardLabel")} />
      {p.hands && (
        <div className="relative">
          <Hands active={active} label={t("typing.handsLabel")} />
          <NextKey next={to} />
        </div>
      )}
    </div>
  );
}

/** The next key and its finger in words, beside the right hand: colour is never the only sign. */
function NextKey({ next }: { next: Stroke | null }) {
  const t = useT();
  if (!next) return null;
  const k = KEY.get(next.code)!;
  const name = k.label ?? (next.code === "Space" ? t("typing.space") : /[a-z]/.test(k.base ?? "") ? k.shift! : (next.hold === "AltRight" ? k.altGr! : next.hold ? k.shift! : k.base!));
  return (
    <p className="pointer-events-none absolute bottom-3 right-0 hidden w-[19%] text-right sm:block">
      <span className={`figure block text-ivory-50 ${name.length > 2 ? "text-[1.5rem]" : "text-[2.6rem]"}`}>{name}</span>
      <span className="mt-1.5 block text-[13px] leading-snug text-ivory-300">
        {t(`typing.finger.${next.finger}`)}
        {next.hold && <span className="block text-ivory-400">{t(next.hold === "AltRight" ? "typing.withAltGr" : next.hold === "ShiftLeft" ? "typing.withShiftLeft" : "typing.withShiftRight")}</span>}
      </span>
    </p>
  );
}

function Choices({ tab, weakReady }: { tab: "text" | "code" | "weak"; weakReady: boolean }) {
  const t = useT();
  const p = useTypingPrefs();
  if (tab === "code")
    return (
      <div className="scrollbar-none mb-5 overflow-x-auto">
        <Choice label={t("typing.codeLang")} value={p.code} options={Object.entries(CODE_LANGS) as [CodeLang, string][]} onChange={(code) => setTyping({ code })} />
      </div>
    );
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {!(tab === "text" && p.textKind === "cards") && <Choice
        label={t("typing.language")}
        value={p.textLang}
        options={[
          ["fr", t("typing.french")],
          ["en", t("typing.english")],
        ]}
        onChange={(textLang) => setTyping({ textLang })}
      />}
      {tab === "text" && (
        <Choice
          label={t("typing.kind")}
          value={p.textKind}
          options={[
            ["words", t("typing.words")],
            ["sentences", t("typing.sentences")],
            ["cards", t("typing.cards")],
          ]}
          onChange={(textKind) => setTyping({ textKind })}
        />
      )}
      <select className="field w-auto rounded-full pl-4" aria-label={t("typing.length")} value={p.goal} onChange={(e) => setTyping({ goal: e.target.value as Goal })}>
        {GOALS.map((g) => (
          <option key={g} value={g}>
            {g.endsWith("s") ? t("typing.secondsN", { n: parseInt(g) }) : t("typing.wordsN", { n: parseInt(g) })}
          </option>
        ))}
      </select>
      {tab === "weak" && <p className="basis-full text-sm text-ivory-400">{t(weakReady ? "typing.weakLead" : "typing.weakSoon")}</p>}
    </div>
  );
}

function Options({ failed }: { failed: boolean }) {
  const t = useT();
  const p = useTypingPrefs();
  const info = useKeyboardInfo();
  const on = info.data?.available;
  const [setup, setSetup] = useState(false);
  const modes: LightMode[] = ["fingers", "guide", "progress", "off"];
  return (
    <section aria-label={t("typing.options")}>
      <h2 className="title text-[17px] text-ivory-50">{t("typing.lights")}</h2>
      <p className="mb-3 mt-1.5 text-[13px] leading-relaxed text-ivory-300">
        {info.isLoading ? "" : failed ? t("typing.lightsFailed") : on ? t(info.data!.perKey ? "typing.lightsWhich" : "typing.lightsZones") : t("typing.lightsNone")}
      </p>
      {on && (
        <div role="radiogroup" aria-label={t("typing.lights")} className="mb-2 grid grid-cols-2 gap-1.5">
          {modes.map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={p.lights === m}
              title={t(`typing.light.${m}.hint`)}
              onClick={() => setTyping({ lights: m })}
              className={`h-10 rounded-md text-sm transition-colors ${p.lights === m ? "bg-ivory-100 font-semibold text-ink-950" : "bg-ivory-100/[.06] text-ivory-300 hover:bg-ivory-100/[.12]"}`}
            >
              {t(`typing.light.${m}`)}
            </button>
          ))}
        </div>
      )}
      {(on || info.data?.reason === "no-access") && (
        <button className={`mb-3 ${on && !info.data?.chosen ? "pill-red" : "pill-line"}`} onClick={() => setSetup(true)}>
          {t("server.kb.open")}
        </button>
      )}
      {setup && <KeyboardSetup onClose={() => setSetup(false)} />}
      {on && <p className="mb-3 min-h-9 text-[13px] text-ivory-400">{t(`typing.light.${p.lights}.hint`)}</p>}
      <div className="max-xl:grid max-xl:gap-x-10 max-xl:sm:grid-cols-3">
        <SwitchRow label={t("typing.showLetters")} checked={p.letters} onChange={(letters) => setTyping({ letters })} />
        <SwitchRow label={t("typing.showHands")} checked={p.hands} onChange={(hands) => setTyping({ hands })} />
        <SwitchRow label={t("typing.stopOnError")} checked={p.stopOnError} onChange={(stopOnError) => setTyping({ stopOnError })} />
      </div>
    </section>
  );
}
