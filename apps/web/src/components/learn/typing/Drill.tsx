import type { TypingOverview, TypingRunInput, TypingRunResult } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { emitXp } from "../../../lib/xp";
import { SwitchRow } from "../../ui";
import { KeyboardSetup } from "../../server/KeyboardSetup";
import { speak, useVoice } from "../languages/speech";
import { ran } from "./rest";
import { accuracy, curve, rightChars, wpm, type Run } from "./engine";
import { Hands } from "./Hands";
import { KEY, strokesFor, type Stroke } from "./keyboard";
import { activeFingers, Keyboard } from "./Keyboard";
import { learnedAt, LESSONS } from "./lessons";
import type { Hit, LightMode } from "./lights";
import { onBeat, type Plan } from "./plans";
import { setTyping, touchOnly, useTypingPrefs } from "./prefs";
import { Results, type Finished } from "./Results";
import { Signal, useSignal } from "./signal";
import { Surface, type SurfaceHandle } from "./Surface";
import { useKeyboardInfo, useLights, useLitKeyboards } from "./useLights";

/** One exercise from the first key to its result: the text, the keyboard, the hands, the lights, the score. */
export function Drill({
  plan,
  current,
  onNew,
  side,
  next: after,
  ask = true,
  onDone,
}: {
  plan: Plan;
  /** The course lesson reached: its keys count as learnt. */
  current: number;
  /** Another text of the same kind. */
  onNew: () => void;
  side?: ReactNode;
  /** The button after the result, when there is something else than starting again. */
  next?: (r: Finished) => { label: string; run: () => void } | null;
  /** Whether to ask about the fingers. */
  ask?: boolean;
  onDone?: (r: Finished) => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const p = useTypingPrefs();
  const [next] = useState(() => new Signal<Stroke | null>(null));
  const [down] = useState(() => new Signal<ReadonlySet<string>>(new Set()));
  const hit = useRef<(h: Hit) => void>(() => undefined);
  const [result, setResult] = useState<Finished | null>(null);
  const [otherLayout, setOtherLayout] = useState(false);
  const [round, setRound] = useState(0);
  const surface = useRef<SurfaceHandle>(null);
  const course = plan.lesson !== undefined;

  const learned = useMemo(() => {
    // Shown as learnt: the keys of the course so far, and those that hold or carry them.
    const chars = learnedAt(plan.lesson ?? current);
    const codes = new Set(["Space", "Backspace", "ShiftLeft", "ShiftRight", "AltRight"]);
    for (const c of chars) for (const s of strokesFor(c)) codes.add(s.code);
    return codes;
  }, [plan.lesson, current]);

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
    const done: Finished = {
      run,
      wpm: wpm(chars, ms),
      raw: wpm(run.strokes, ms),
      accuracy: accuracy(run),
      consistency: mean ? Math.round(100 * Math.max(0, 1 - sd / mean)) : 0,
      curve: c,
      chars,
      ms,
    };
    ran(ms, done.accuracy);
    setResult(done);
    if (done.accuracy >= 95 && run.strokes >= 30) hit.current({ ok: true, code: "", want: null, word: false, combo: 0, end: true });
    onDone?.(done);
    if (run.strokes < 10) return;
    save.mutate({
      mode: plan.mode,
      goal: plan.goal,
      ...(plan.lesson !== undefined ? { lesson: LESSONS[plan.lesson]!.id } : {}),
      ...(plan.lang ? { lang: plan.lang } : {}),
      typed: run.strokes,
      correct: run.right,
      chars,
      durationMs: Math.max(1000, Math.round(ms)),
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
    setRound((n) => n + 1);
    save.reset();
    onNew();
  }, [save, onNew]);
  useEffect(() => {
    if (result || !wantsFocus.current) return;
    wantsFocus.current = false;
    surface.current?.focus();
  }, [result, plan]);

  // Dictation: the sentence the caret is in, said once when it gets there and again on demand.
  const voice = useVoice(plan.says ? plan.lang : undefined);
  const said = useRef<number>(-1);
  const place = useRef(0);
  const say = useCallback(
    (again: boolean) => {
      if (!plan.says || !voice) return;
      const i = plan.says.filter((s) => s.at <= place.current).length - 1;
      if (i < 0 || (!again && i === said.current)) return;
      said.current = i;
      speak(plan.says[i]!.text, voice, again ? 0.7 : 0.85);
    },
    [plan.says, voice],
  );
  useEffect(() => {
    said.current = -1;
    place.current = 0;
    if (!result) say(false);
  }, [say, result, round]);

  const headline = result ? verdict(plan, result, save.data ?? null, t) : undefined;
  return (
    <>
      <Lights next={next} learned={learned} off={!!plan.blind} hit={hit} />
      {result ? (
        <Results
          result={result}
          saved={save.data ?? null}
          saveFailed={save.isError}
          onRetrySave={() => save.variables && save.mutate(save.variables)}
          course={course}
          headline={headline}
          ask={ask}
          next={after?.(result) ?? null}
          onAgain={restart}
        />
      ) : (
        <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_15.5rem]">
          <div className="min-w-0">
            {plan.says && (
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <button className="pill-line" disabled={!voice} onClick={() => (say(true), surface.current?.focus())}>
                  {t("typing.listenAgain")}
                </button>
                {!voice && <p className="text-sm text-ember-400">{t("typing.noVoice")}</p>}
              </div>
            )}
            <Surface
              key={`${round}${plan.text}`}
              ref={surface}
              text={plan.text}
              code={plan.code}
              seconds={plan.seconds}
              limit={plan.limit}
              pace={plan.pace}
              chase={plan.chase}
              recall={plan.recall}
              beat={plan.beat}
              sound={p.sound}
              masked={plan.masked}
              blind={plan.blind}
              perfect={plan.perfect}
              // A letter that is not seen has to be found before the next one makes sense.
              stopOnError={plan.masked || !!plan.recall || (p.stopOnError && !plan.blind && !plan.perfect)}
              onAt={(at) => {
                place.current = at;
                say(false);
              }}
              onHit={(h) => hit.current(h)}
              onReplay={plan.says ? () => say(true) : undefined}
              onFinish={finish}
              onRestart={restart}
              onNext={next.set}
              onKeys={down.set}
              onOtherLayout={() => setOtherLayout(true)}
            />
            {otherLayout && <p className="mt-2 text-sm text-ember-400">{t("typing.otherLayout")}</p>}
            {!plan.blind && <Instrument next={next} down={down} learned={course ? learned : undefined} />}
          </div>
          <aside className="space-y-7 xl:pt-8">
            {side}
            {!plan.blind && <Options />}
          </aside>
        </div>
      )}
    </>
  );
}

/** The sentence above the figures, for the exercises which are not only about speed. */
function verdict(plan: Plan, r: Finished, saved: TypingRunResult | null, t: ReturnType<typeof useT>): string | undefined {
  const before = saved?.previousBest;
  if (plan.chase) return t(saved?.record ? "typing.end.climbRecord" : "typing.end.climb", { v: Math.round((plan.chase(r.ms) - plan.chase(r.ms - 1000)) * 12), n: r.chars });
  if (plan.recall) return t("typing.end.memory", { n: r.run.strokes - r.run.right });
  if (plan.perfect || plan.limit) {
    const n = r.chars;
    if (plan.perfect && r.run.strokes === r.run.right) return t("typing.end.flawless", { n });
    if (saved?.record) return t(plan.perfect ? "typing.end.perfectRecord" : "typing.end.survivalRecord", { n, b: before! });
    return before ? t("typing.end.farBest", { n, b: before }) : t("typing.end.far", { n });
  }
  if (plan.pace) return t(r.wpm > plan.pace ? "typing.end.ghostWon" : "typing.end.ghostLost", { n: Math.max(1, Math.round(Math.abs(r.wpm - plan.pace))) });
  if (plan.beat) return t("typing.end.rhythm", { n: onBeat(r.run.times, plan.beat) });
  if (plan.blind) return t("typing.end.blind", { n: r.run.strokes - r.run.right });
  if (plan.masked) return t("typing.end.dictation", { n: r.run.strokes - r.run.right });
  return undefined;
}

/** Lights the real keyboard; draws nothing. */
function Lights({ next, learned, off, hit }: { next: Signal<Stroke | null>; learned: ReadonlySet<string>; off: boolean; hit: MutableRefObject<(h: Hit) => void> }) {
  const mode = useTypingPrefs().lights;
  const effects = useTypingPrefs().effects;
  const play = useLights(off ? "off" : mode, next, learned);
  useEffect(() => {
    // Without effects a stroke still keeps the picture alive.
    hit.current = effects ? play : (h) => play({ ...h, ok: true, word: false, combo: 0, end: false });
    return () => void (hit.current = () => undefined);
  }, [play, effects, hit]);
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

function Options() {
  const t = useT();
  const p = useTypingPrefs();
  const info = useKeyboardInfo();
  const { outs, perKey, off } = useLitKeyboards();
  const on = outs.length > 0;
  const [setup, setSetup] = useState(false);
  const modes: LightMode[] = ["fingers", "guide", "progress", "off"];
  return (
    <section aria-label={t("typing.options")}>
      <h2 className="title text-[17px] text-ivory-50">{t("typing.lights")}</h2>
      <p className="mb-3 mt-1.5 text-[13px] leading-relaxed text-ivory-300">
        {on ? t(perKey ? "typing.lit.on" : "typing.lit.zones", { l: outs.map((o) => o.name).join(", ") }) : info.isLoading ? "" : t(off ? "typing.lit.sceneOff" : "typing.lit.none")}{" "}
        <Link href="/lights" className="link">
          {t("typing.lit.settings")}
        </Link>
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
      {(info.data?.available || info.data?.reason === "no-access") && !(info.data.available && info.data.chosen) && (
        <button className="pill-line mb-3" onClick={() => setSetup(true)}>
          {t("server.kb.open")}
        </button>
      )}
      {setup && <KeyboardSetup onClose={() => setSetup(false)} />}
      {on && <p className="mb-3 min-h-9 text-[13px] text-ivory-400">{t(`typing.light.${p.lights}.hint`)}</p>}
      <div className="max-xl:grid max-xl:gap-x-10 max-xl:sm:grid-cols-2">
        {on && p.lights !== "off" && <SwitchRow label={t("typing.effects")} hint={t("typing.effectsHint")} checked={p.effects} onChange={(effects) => setTyping({ effects })} />}
        <SwitchRow label={t("typing.showLetters")} checked={p.letters} onChange={(letters) => setTyping({ letters })} />
        <SwitchRow label={t("typing.showHands")} checked={p.hands} onChange={(hands) => setTyping({ hands })} />
        <SwitchRow label={t("typing.stopOnError")} checked={p.stopOnError} onChange={(stopOnError) => setTyping({ stopOnError })} />
      </div>
    </section>
  );
}
