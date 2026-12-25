import type { AnswerCheck, LearnAnswerResult, LearnGrade, LearnLanguage, LearnSession, LearnStep } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { emitXp } from "../../../lib/xp";
import { Icon } from "../../Icon";
import { Meter, Skeleton, Stat } from "../../ui";
import { said } from "./api";
import { say, SLOW, speak, useVoice } from "./speech";

/** The cards: one question at a time, left and found again where it was. `given` and `onDone`: as a part of the guided session. */
export function Session({ language, given, onLeave, onDone }: { language: LearnLanguage; given?: LearnSession; onLeave: () => void; onDone?: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const voice = useVoice(language.code);
  const [session, setSession] = useState<LearnSession | null>(given ?? null);
  const [error, setError] = useState("");
  const begin = useMutation({
    mutationFn: (extra: number) =>
      api<LearnSession>(`/api/learn/languages/${language.id}/session`, {
        body: { extra, listening: typeof speechSynthesis !== "undefined" && speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(language.code)) },
      }),
    onSuccess: (s) => (setError(""), setSession(s)),
    onError: (e) => setError(said(e, t("common.error"))),
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || given) return;
    started.current = true;
    // Voices load a moment after the page: without this wait, the first session never has listening.
    if (typeof speechSynthesis === "undefined" || speechSynthesis.getVoices().length) return begin.mutate(0);
    speechSynthesis.getVoices();
    setTimeout(() => begin.mutate(0), 350);
  }, []);
  const answer = useMutation({
    mutationFn: (b: { position: number; grade: LearnGrade; as?: "flashcard" }) => api<LearnAnswerResult>(`/api/learn/sessions/${session!.id}/answer`, { body: b }),
    onSuccess: (r) => {
      setError("");
      setSession(r.session);
      emitXp(r.rpg);
      if (!r.session.finished) return;
      for (const key of [["learn"], ["rpg"], ["today"]]) void qc.invalidateQueries({ queryKey: key });
      onDone?.();
    },
    onError: async (e) => {
      setError(said(e, t("common.error")));
      // Answered elsewhere (another tab): take the session where it is.
      if (e instanceof ApiError && e.status === 409 && session) setSession(await api<LearnSession>(`/api/learn/sessions/${session.id}`));
    },
  });

  if (!session)
    return error ? (
      <div className="py-10 text-center">
        <p className="voice text-[19px] text-ivory-100">{error}</p>
        <div className="mt-5 flex justify-center gap-2">
          <button className="pill-red" onClick={() => begin.mutate(5)}>
            {t("lang.moreWords")}
          </button>
          <button className="pill-line" onClick={onLeave}>
            {t("lang.back")}
          </button>
        </div>
      </div>
    ) : (
      <Skeleton className="mx-auto h-96 max-w-2xl" />
    );
  if (!session.step) return onDone ? <Skeleton className="mx-auto h-96 max-w-2xl" /> : <Done session={session} language={language} onLeave={onLeave} onMore={() => (setSession(null), begin.mutate(5))} />;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 flex items-center gap-4">
        <Meter value={session.position / session.total} label={t("lang.sessionProgress")} className="h-1.5" />
        <span className="num shrink-0 text-sm text-ivory-400">
          {session.position + 1}/{session.total}
        </span>
        <button className="pill-ghost shrink-0" onClick={onLeave} title={t("lang.pauseHint")}>
          {t("lang.pause")}
        </button>
      </div>
      <div className="dealt" data-left={session.total - session.position - 1}>
        <Step
          key={`${session.id}:${session.position}`}
          sessionId={session.id}
          step={session.step}
          code={language.code}
          language={language.name.toLocaleLowerCase("fr")}
          voice={voice}
          busy={answer.isPending}
          onAnswer={(grade, as) => !answer.isPending && answer.mutate({ position: session.position, grade, as })}
        />
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-crimson-400">
          {error}
        </p>
      )}
    </div>
  );
}

interface StepProps {
  sessionId: string;
  step: LearnStep;
  code: string;
  /** Its name, inside a sentence. */
  language: string;
  voice: SpeechSynthesisVoice | null;
  busy: boolean;
  onAnswer: (g: LearnGrade, as?: "flashcard") => void;
}
function Step(p: StepProps) {
  const t = useT();
  const { step } = p;
  // A listening question on a device without a voice becomes a plain card.
  const mute = step.kind === "listening" && !p.voice;
  const kind = mute ? "flashcard" : step.kind;
  return (
    <section className="paper dealt-card">
      <p className="mb-5 flex items-center gap-3 text-[15px] text-ivory-300">
        {t(`lang.kind.${kind}`, { l: p.language })}
        {step.isNew && <span className="chip">{t("lang.newWord")}</span>}
        {step.again && <span className="chip">{t("lang.againChip")}</span>}
      </p>
      {kind === "flashcard" ? <Flashcard {...p} as={mute ? "flashcard" : undefined} /> : kind === "order" ? <Order {...p} /> : <Written {...p} />}
    </section>
  );
}

export function SpeakButton({ text, voice, whole }: { text: string; voice: SpeechSynthesisVoice | null; whole?: boolean }) {
  const t = useT();
  if (!voice) return null;
  return (
    <button type="button" className="pill-ghost size-10 shrink-0 px-0" onClick={() => (whole ? say : speak)(text, voice)} aria-label={t("lang.listen")} title={t("lang.listen")}>
      <SoundIcon />
    </button>
  );
}
export const SoundIcon = () => (
  <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.500 7.800v4.400h2.800l3.700 3V4.800l-3.700 3ZM13 7.500a3.500 3.500 0 0 1 0 5M15.300 5.300a6.600 6.600 0 0 1 0 9.400" />
  </svg>
);

/** The example with its word set apart. */
function Example({ step, code, voice }: { step: LearnStep; code: string; voice: SpeechSynthesisVoice | null }) {
  const { example, exampleTranslation, gap } = step.word;
  if (!example) return null;
  const at = gap ? example.indexOf(gap) : -1;
  return (
    <div className="mt-6 flex items-start gap-2 border-t border-ink-700 pt-5">
      <div className="min-w-0 flex-1">
        <p className="text-[17px] leading-relaxed text-ivory-100" lang={code}>
          {at < 0 ? (
            example
          ) : (
            <>
              {example.slice(0, at)}
              <strong className="font-semibold text-ivory-50 underline decoration-crimson-500 decoration-2 underline-offset-4">{gap}</strong>
              {example.slice(at + gap.length)}
            </>
          )}
        </p>
        {exampleTranslation && <p className="mt-1 text-sm text-ivory-400">{exampleTranslation}</p>}
      </div>
      <SpeakButton text={example} voice={voice} whole />
    </div>
  );
}

function Term({ text, code, voice }: { text: string; code: string; voice: SpeechSynthesisVoice | null }) {
  return (
    <div className="flex items-start gap-3">
      <p className="display min-w-0 flex-1 break-words text-[clamp(2rem,6vw,3.4rem)] leading-[1.04] text-ivory-50" lang={code}>
        {text}
      </p>
      <SpeakButton text={text} voice={voice} />
    </div>
  );
}

function Flashcard({ step, code, voice, busy, onAnswer, as }: StepProps & { as?: "flashcard" }) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const show = useRef<HTMLButtonElement>(null);
  const good = useRef<HTMLButtonElement>(null);
  useEffect(() => (shown ? good : show).current?.focus({ preventScroll: true }), [shown]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!shown || e.ctrlKey || e.metaKey || e.altKey) return;
      // The digits of the top row, with or without Shift (AZERTY), and of the number pad.
      const g = /^(?:Digit|Numpad)([1-4])$/.exec(e.code)?.[1];
      if (g) (e.preventDefault(), onAnswer(Number(g) as LearnGrade, as));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [shown, onAnswer, as]);
  return (
    <>
      <Term text={step.word.term} code={code} voice={voice} />
      {shown ? (
        <>
          <div className="turned border-t border-dashed border-ink-600/60 pt-4 mt-5">
            <p className="voice text-[clamp(1.2rem,3vw,1.6rem)] text-ivory-100">{step.word.translation}</p>
            <Example step={step} code={code} voice={voice} />
          </div>
          <div className="mt-8 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t("lang.gradeAsk")}>
            {([1, 2, 3, 4] as const).map((g) => (
              <button
                key={g}
                ref={g === 3 ? good : undefined}
                disabled={busy}
                onClick={() => onAnswer(g, as)}
                className={`flex h-16 flex-col items-center justify-center rounded-lg text-sm font-semibold transition-colors ${g === 3 ? "bg-ivory-100 text-ink-950 hover:bg-white" : "bg-ivory-100/[.07] text-ivory-100 hover:bg-ivory-100/[.13]"}`}
              >
                {t(`lang.grade.${g}`)}
                {!step.practice && <span className={`num text-xs font-normal ${g === 3 ? "text-ink-700" : "text-ivory-400"}`}>{t(step.intervals[g - 1] === 1 ? "lang.inDay" : "lang.inDays", { n: step.intervals[g - 1]! })}</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <button ref={show} className="pill-red mt-10 h-11 px-6" onClick={() => setShown(true)}>
          {t("lang.show")}
        </button>
      )}
    </>
  );
}

const useCheck = (sessionId: string, position: number) =>
  useMutation({ mutationFn: (answer: string) => api<AnswerCheck>(`/api/learn/sessions/${sessionId}/check`, { body: { position, answer } }) });

/** Right or wrong, the difference letter by letter, and the way on. */
function Verdict({ check, step, code, voice, busy, onAnswer, children }: Pick<StepProps, "step" | "code" | "voice" | "busy" | "onAnswer"> & { check: AnswerCheck; children?: ReactNode }) {
  const t = useT();
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const bad = check.verdict === "wrong";
  return (
    <div className="mt-6" role="status">
      <p className={`flex items-center gap-2 text-[15px] font-semibold ${bad ? "text-crimson-400" : "text-sage-400"}`}>
        {!bad && <Icon name="check" className="size-4" />}
        {t(bad ? "lang.wrong" : check.note ? `lang.note.${check.note}` : "lang.right")}
      </p>
      {check.diff.length > 0 && (bad || check.note) && (
        <p className="mt-2 break-words font-mono text-[22px] leading-relaxed" lang={code} aria-label={t("lang.expected", { w: check.expected })}>
          {check.diff.map((d, i) => (
            <span
              key={i}
              className={
                d.op === "same"
                  ? "text-ivory-100"
                  : d.op === "extra"
                    ? "text-crimson-400 line-through decoration-2"
                    : d.op === "accent"
                      ? "text-ember-400 underline underline-offset-4"
                      : "text-sage-400 underline underline-offset-4"
              }
            >
              {d.text}
            </span>
          ))}
        </p>
      )}
      {children}
      <Example step={step} code={code} voice={voice} />
      <div className="mt-7 flex flex-wrap gap-2">
        <button ref={go} className="pill-red h-11 px-6" disabled={busy} onClick={() => onAnswer(check.grade)}>
          {t("lang.continue")}
        </button>
        {bad && (
          <button className="pill-line h-11" disabled={busy} onClick={() => onAnswer(3)} title={t("lang.wasRightHint")}>
            {t("lang.wasRight")}
          </button>
        )}
      </div>
    </div>
  );
}

/** Type the word: from the French, in the gap of its example, or as heard. */
function Written(p: StepProps) {
  const t = useT();
  const { step, code, voice } = p;
  const { word } = step;
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const check = useCheck(p.sessionId, step.position);
  const cloze = step.kind === "cloze" && !!word.gap;
  const heard = step.kind === "listening";
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    if (heard) speak(word.term, voice);
  }, []);
  const done = !!check.data;
  const at = cloze ? word.example.indexOf(word.gap) : 0;
  const field = (
    <input
      ref={input}
      lang={code}
      value={value}
      readOnly={done}
      onChange={(e) => setValue(e.target.value)}
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      maxLength={300}
      aria-label={t(cloze ? "lang.gapLabel" : "lang.answerLabel")}
      className={
        cloze
          ? "mx-1 inline-block max-w-full border-0 border-b-2 border-crimson-500 bg-transparent px-1 text-center text-ivory-50 focus:outline-none"
          : "field h-14 text-[20px]"
      }
      style={cloze ? { width: `${Math.max(5, word.gap.length + 2)}ch` } : undefined}
    />
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!done && !check.isPending) check.mutate(value);
      }}
    >
      {cloze ? (
        <>
          <p className="text-[clamp(1.25rem,3.4vw,1.7rem)] leading-[1.7] text-ivory-100" lang={code}>
            {word.example.slice(0, at)}
            {field}
            {word.example.slice(at + word.gap.length)}
          </p>
          <p className="mt-3 text-[15px] text-ivory-400">{word.exampleTranslation || word.translation}</p>
          <p className="mt-1 text-[13px] text-ivory-500">{t("lang.gapHint", { w: word.translation })}</p>
        </>
      ) : (
        <>
          {heard ? (
            <div className="mb-6 flex flex-wrap gap-2">
              <button type="button" className="pill-ivory h-12 px-6" onClick={() => speak(word.term, voice)}>
                <SoundIcon />
                {t("lang.listenAgain")}
              </button>
              <button type="button" className="pill-line h-12" onClick={() => speak(word.term, voice, SLOW)}>
                {t("lang.slower")}
              </button>
            </div>
          ) : (
            <p className="display mb-6 break-words text-[clamp(1.7rem,5vw,2.8rem)] leading-[1.08] text-ivory-50">{word.translation}</p>
          )}
          {field}
        </>
      )}
      {check.isError && (
        <p role="alert" className="mt-3 text-sm text-crimson-400">
          {said(check.error, t("common.error"))}
        </p>
      )}
      {done ? (
        <Verdict {...p} check={check.data!}>
          {(heard || cloze) && (
            <p className="mt-3 text-[17px] text-ivory-200">
              <span lang={code}>{word.term}</span> : {word.translation}
            </p>
          )}
        </Verdict>
      ) : (
        <div className="mt-6 flex gap-2">
          <button className="pill-red h-11 px-6" disabled={check.isPending}>
            {t(value.trim() ? "lang.check" : "lang.dontKnow")}
          </button>
        </div>
      )}
    </form>
  );
}

function Order(p: StepProps) {
  const t = useT();
  const { step, code } = p;
  const tokens = step.tokens ?? [];
  const [picked, setPicked] = useState<number[]>([]);
  const check = useCheck(p.sessionId, step.position);
  const done = !!check.data;
  const chip = "inline-flex h-11 items-center rounded-lg px-3.5 text-[17px] transition-colors";
  return (
    <>
      <p className="voice text-[clamp(1.2rem,3vw,1.55rem)] text-ivory-50">{step.word.exampleTranslation || step.word.translation}</p>
      <div className="mt-6 flex min-h-[3.75rem] flex-wrap content-start gap-1.5 border-b border-ink-600 pb-3" lang={code} aria-label={t("lang.yourSentence")} role="group">
        {picked.map((i) => (
          <button key={i} disabled={done} className={`${chip} bg-ivory-100 text-ink-950`} onClick={() => setPicked(picked.filter((x) => x !== i))}>
            {tokens[i]}
          </button>
        ))}
      </div>
      <div className="mt-3 flex min-h-[3.75rem] flex-wrap gap-1.5" lang={code} aria-label={t("lang.wordsLeft")} role="group">
        {tokens.map((w, i) => (
          <button
            key={i}
            disabled={done || picked.includes(i)}
            className={`${chip} ${picked.includes(i) ? "hatch text-ink-700 [&>span]:invisible" : "bg-ivory-100/[.08] text-ivory-100 hover:bg-ivory-100/[.15]"}`}
            onClick={() => setPicked([...picked, i])}
          >
            <span>{w}</span>
          </button>
        ))}
      </div>
      {check.isError && (
        <p role="alert" className="mt-3 text-sm text-crimson-400">
          {said(check.error, t("common.error"))}
        </p>
      )}
      {done ? (
        <Verdict {...p} check={check.data!} />
      ) : (
        <div className="mt-6 flex gap-2">
          <button className="pill-red h-11 px-6" disabled={picked.length < tokens.length || check.isPending} onClick={() => check.mutate(picked.map((i) => tokens[i]).join(" "))}>
            {t("lang.check")}
          </button>
          <button className="pill-ghost h-11" disabled={check.isPending} onClick={() => check.mutate("")}>
            {t("lang.dontKnow")}
          </button>
        </div>
      )}
    </>
  );
}

function Done({ session, language, onLeave, onMore }: { session: LearnSession; language: LearnLanguage; onLeave: () => void; onMore: () => void }) {
  const t = useT();
  return (
    <section className="paper dealt-card mx-auto max-w-2xl">
      <h2 className="display text-[clamp(2rem,5vw,3rem)] text-ivory-50">{t("lang.doneTitle")}</h2>
      <p className="voice mt-3 text-[18px] text-ivory-300">{t(session.missed.length ? "lang.doneMissed" : "lang.doneClean")}</p>
      <div className="mt-8 flex gap-12">
        <Stat value={session.right} unit={`/ ${session.answered}`} label={t("lang.rightAnswers")} />
        {language.known > 0 && <Stat value={language.known} label={t("lang.known")} />}
      </div>
      {session.missed.length > 0 && (
        <ul className="mt-8">
          {session.missed.map((w) => (
            <li key={w.id} className="row flex min-h-12 flex-wrap items-baseline gap-x-6 gap-y-1 py-2.5">
              <span className="w-48 font-semibold text-ivory-50" lang={language.code}>
                {w.term}
              </span>
              <span className="flex-1 text-sm text-ivory-300">{w.translation}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-8 flex flex-wrap gap-2">
        <button className="pill-red" onClick={onLeave} autoFocus>
          {t("lang.backTo", { l: language.name })}
        </button>
        <button className="pill-line" onClick={onMore}>
          {t("lang.moreWords")}
        </button>
      </div>
    </section>
  );
}
