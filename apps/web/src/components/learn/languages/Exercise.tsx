import type { LangAnswerResult, LangCheck, LangItem, LangRun, LangRunKind, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useT } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { emitXp } from "../../../lib/xp";
import { Icon } from "../../Icon";
import { Meter, Skeleton, Stat } from "../../ui";
import { refresh, said } from "./api";
import { SoundIcon, SpeakButton } from "./Session";
import { say, SLOW, useVoice } from "./speech";

export interface Wanted {
  kind: Exclude<LangRunKind, "talk">;
  ref?: string;
  count?: number;
  tenses?: string[];
  spent?: number;
}

/**
 * Every exercise that is not a card: grammar, verbs, dictation, questions on a text, dialogue, placement.
 * `want` starts one; `given` goes on with one. With `onDone` the end is left to the parent.
 */
export function Exercise({ language, want, given, onLeave, onDone, end }: { language: LearnLanguage; want?: Wanted; given?: LangRun; onLeave: () => void; onDone?: () => void; end?: (run: LangRun, again: () => void) => ReactNode }) {
  const t = useT();
  const qc = useQueryClient();
  const voice = useVoice(language.code);
  const [run, setRun] = useState<LangRun | null>(given ?? null);
  /** The answer just checked, on screen until "Continue". */
  const [seen, setSeen] = useState<{ item: LangItem; check: LangCheck; next: LangRun } | null>(null);
  const [error, setError] = useState("");
  const begin = useMutation({
    mutationFn: () => api<LangRun>(`/api/lang/${language.id}/runs`, { body: want }),
    onSuccess: (r) => (setError(""), setSeen(null), setRun(r)),
    onError: (e) => setError(said(e, t("common.error"))),
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || given) return;
    started.current = true;
    begin.mutate();
  }, []);
  const move = (r: LangRun) => {
    setSeen(null);
    setRun(r);
    if (r.finished) onDone?.();
  };
  const answer = useMutation({
    mutationFn: (b: { answer: string; self?: boolean }) => api<LangAnswerResult>(`/api/lang/runs/${run!.id}/answer`, { body: { position: run!.position, ...b } }),
    onSuccess: (r, b) => {
      setError("");
      emitXp(r.rpg);
      if (r.run.finished) refresh(qc);
      // Nothing to read: a placement test says nothing, a dialogue has already shown its answers.
      if (!r.check || b.self !== undefined) move(r.run);
      else setSeen({ item: run!.item!, check: r.check, next: r.run });
    },
    onError: async (e) => {
      setError(said(e, t("common.error")));
      if (e instanceof ApiError && e.status === 409 && run) move(await api<LangRun>(`/api/lang/runs/${run.id}`));
    },
  });
  const right = useMutation({
    mutationFn: () => api<LangRun>(`/api/lang/runs/${run!.id}/right`, { body: {} }),
    onSuccess: (r) => {
      if (r.finished) refresh(qc);
      move(r);
    },
    onError: (e) => setError(said(e, t("common.error"))),
  });

  if (!run)
    return error ? (
      <div className="py-10 text-center">
        <p className="voice text-[19px] text-ivory-100">{error}</p>
        <button className="pill-line mt-5" onClick={onLeave}>
          {t("lang.back")}
        </button>
      </div>
    ) : (
      <Skeleton className="mx-auto h-96 max-w-2xl" />
    );
  if (run.finished) {
    const again = () => (setRun(null), begin.mutate());
    return onDone ? <Skeleton className="mx-auto h-96 max-w-2xl" /> : (end?.(run, again) ?? <Result run={run} language={language} onLeave={onLeave} onAgain={again} />);
  }
  const item = seen?.item ?? run.item!;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 flex items-center gap-4">
        <Meter value={run.position / run.total} label={t("lang.sessionProgress")} className="h-1.5" />
        <span className="num shrink-0 text-sm text-ivory-400">{run.kind === "placement" ? run.position + 1 : `${run.position + 1}/${run.total}`}</span>
        <button className="pill-ghost shrink-0" onClick={onLeave}>
          {t("lg.stop")}
        </button>
      </div>
      <div className="dealt" data-left={run.total - run.position - 1}>
      <Question
        key={`${run.id}:${run.position}`}
        item={item}
        kind={run.kind}
        check={seen?.check ?? null}
        code={language.code}
        voice={voice}
        busy={answer.isPending || right.isPending}
        onAnswer={(a, self) => !answer.isPending && !seen && answer.mutate({ answer: a, self })}
        onNext={() => seen && move(seen.next)}
        onRight={() => right.mutate()}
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

interface QuestionProps {
  item: LangItem;
  kind: LangRunKind;
  check: LangCheck | null;
  code: string;
  voice: SpeechSynthesisVoice | null;
  busy: boolean;
  onAnswer: (answer: string, self?: boolean) => void;
  onNext: () => void;
  onRight: () => void;
}
function Question(p: QuestionProps) {
  const t = useT();
  const { item } = p;
  const how = item.kind === "choice" && !item.prompt.includes("___") ? "question" : item.kind === "dictation" && !p.voice ? "memory" : p.kind === "verbs" ? "verb" : item.kind;
  return (
    <section className="paper dealt-card">
      <p className="mb-5 flex items-center gap-3 text-[15px] text-ivory-300">
        {t(`lg.how.${how}`)}
        {item.again && <span className="chip">{t("lang.againChip")}</span>}
      </p>
      {item.kind === "choice" ? <Options {...p} /> : item.kind === "gap" ? <Gap {...p} /> : item.kind === "order" ? <Order {...p} /> : item.kind === "dictation" ? <Dictation {...p} /> : <Say {...p} />}
    </section>
  );
}

const BIG = "text-[clamp(1.25rem,3.4vw,1.7rem)] leading-[1.6] text-ivory-100";

/** The blank of a sentence, empty or filled. */
function Blanked({ text, children }: { text: string; children: ReactNode }) {
  const [before, after] = text.split("___");
  return (
    <>
      {before}
      {after !== undefined && children}
      {after}
    </>
  );
}

function Options(p: QuestionProps) {
  const t = useT();
  const { item, check, busy, onAnswer } = p;
  const [picked, setPicked] = useState<string | null>(null);
  const options = item.options ?? [];
  const pick = (o: string) => {
    if (check || busy || picked !== null) return;
    setPicked(o);
    onAnswer(o);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)?.[1];
      if (n && options[Number(n) - 1]) (e.preventDefault(), pick(options[Number(n) - 1]!));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => {
    if (!busy && !check) setPicked(null);
  }, [busy, check]);
  return (
    <>
      <p className={BIG} lang={p.code}>
        <Blanked text={item.prompt}>
          <span className={`mx-1 inline-block min-w-[3ch] border-b-2 px-1 text-center ${check ? "border-sage-400 text-ivory-50" : "border-crimson-500"}`}>{check ? check.expected : "\u00a0"}</span>
        </Blanked>
      </p>
      {item.hint && <p className="mt-2 text-[15px] text-ivory-400">{item.hint}</p>}
      <ul className="mt-7 grid gap-2">
        {options.map((o, i) => {
          const good = check?.expected === o;
          const bad = !!check && !good && picked === o;
          return (
            <li key={o}>
              <button
                autoFocus={i === 0}
                disabled={!!check || busy}
                onClick={() => pick(o)}
                className={`flex min-h-[3.25rem] w-full items-center gap-4 rounded-lg px-4 py-2.5 text-left text-[17px] transition-colors ${
                  good ? "bg-ivory-100 text-ink-950" : bad ? "bg-ivory-100/[.04] text-crimson-400 line-through decoration-2" : check ? "bg-ivory-100/[.04] text-ivory-500" : picked === o ? "bg-ivory-100/[.18] text-ivory-50" : "bg-ivory-100/[.07] text-ivory-100 hover:bg-ivory-100/[.13]"
                }`}
              >
                <span className={`num w-3 text-sm ${good ? "text-ink-700" : "text-ivory-500"}`}>{i + 1}</span>
                <span lang={p.code}>{o}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {check ? (
        <Verdict {...p} check={check} />
      ) : (
        <button className="pill-ghost -ml-3 mt-5 h-11" disabled={busy} onClick={() => pick("")}>
          {t("lang.dontKnow")}
        </button>
      )}
    </>
  );
}

/** Letters a French keyboard makes hard to reach. */
const LETTERS: Record<string, string> = { es: "áéíóúñü¿¡", de: "äöüß", it: "àèéìòù", pt: "ãõáâçéêíóú", sv: "åäö", no: "åæø", da: "åæø", pl: "ąćęłńóśźż", tr: "çğıöşü", ro: "ăâîșț", cs: "áčďéěíňóřšťúůýž" };
export function Letters({ code, into, onInsert }: { code: string; into: RefObject<HTMLInputElement | HTMLTextAreaElement | null>; onInsert: (value: string) => void }) {
  const t = useT();
  if (!LETTERS[code]) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={t("lg.letters")}>
      {[...LETTERS[code]].map((c) => (
        <button
          key={c}
          type="button"
          tabIndex={-1}
          className="grid size-10 place-items-center rounded-lg text-[17px] text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] transition-colors hover:text-ivory-50"
          // The field keeps the keyboard of the phone open.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = into.current;
            if (!el) return;
            const [a, b] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
            onInsert(el.value.slice(0, a) + c + el.value.slice(b));
            el.focus({ preventScroll: true });
            requestAnimationFrame(() => el.setSelectionRange(a + 1, a + 1));
          }}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

function Gap(p: QuestionProps) {
  const t = useT();
  const { item, check, code } = p;
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), []);
  return (
    <form onSubmit={(e) => (e.preventDefault(), !check && p.onAnswer(value))}>
      <p className={p.kind === "verbs" ? "display break-words text-[clamp(1.7rem,5vw,2.8rem)] leading-[1.3] text-ivory-50" : BIG} lang={code}>
        <Blanked text={item.prompt}>
          <input
            ref={input}
            lang={code}
            value={value}
            readOnly={!!check}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={120}
            aria-label={t("lang.gapLabel")}
            className="mx-1 inline-block max-w-full border-0 border-b-2 border-crimson-500 bg-transparent px-1 text-center !text-[1em] text-ivory-50 focus:outline-none"
            style={{ width: `${Math.max(p.kind === "verbs" ? 9 : 7, value.length + 2)}ch` }}
          />
        </Blanked>
      </p>
      {item.hint && <p className="mt-3 text-[15px] text-ivory-400">{item.hint}</p>}
      {check ? (
        <Verdict {...p} check={check} />
      ) : (
        <>
          <Letters code={code} into={input} onInsert={setValue} />
          <button className="pill-red mt-6 h-11 px-6" disabled={p.busy}>
            {t(value.trim() ? "lang.check" : "lang.dontKnow")}
          </button>
        </>
      )}
    </form>
  );
}

function Order(p: QuestionProps) {
  const t = useT();
  const { item, check, code, busy } = p;
  const tokens = item.tokens ?? [];
  const [picked, setPicked] = useState<number[]>([]);
  const chip = "inline-flex h-11 items-center rounded-lg px-3.5 text-[17px] transition-colors";
  return (
    <>
      <p className="voice text-[clamp(1.2rem,3vw,1.55rem)] text-ivory-50">{item.prompt}</p>
      <div className="mt-6 flex min-h-[3.75rem] flex-wrap content-start gap-1.5 border-b border-ink-600 pb-3" lang={code} aria-label={t("lang.yourSentence")} role="group">
        {picked.map((i) => (
          <button key={i} disabled={!!check} className={`${chip} bg-ivory-100 text-ink-950`} onClick={() => setPicked(picked.filter((x) => x !== i))}>
            {tokens[i]}
          </button>
        ))}
      </div>
      {check ? (
        <Verdict {...p} check={check} />
      ) : (
        <>
          <div className="mt-3 flex min-h-[3.75rem] flex-wrap gap-1.5" lang={code} aria-label={t("lang.wordsLeft")} role="group">
            {tokens.map((w, i) => (
              <button
                key={i}
                disabled={picked.includes(i)}
                className={`${chip} ${picked.includes(i) ? "hatch text-ink-700 [&>span]:invisible" : "bg-ivory-100/[.08] text-ivory-100 hover:bg-ivory-100/[.15]"}`}
                onClick={() => setPicked([...picked, i])}
              >
                <span>{w}</span>
              </button>
            ))}
          </div>
          <div className="mt-6 flex gap-2">
            <button className="pill-red h-11 px-6" disabled={picked.length < tokens.length || busy} onClick={() => p.onAnswer(picked.map((i) => tokens[i]).join(" "))}>
              {t("lang.check")}
            </button>
            <button className="pill-ghost h-11" disabled={busy} onClick={() => p.onAnswer("")}>
              {t("lang.dontKnow")}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** Heard, or, without a voice, read for a few seconds and written from memory. */
function Dictation(p: QuestionProps) {
  const t = useT();
  const { item, check, code, voice } = p;
  const heard = item.heard ?? "";
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const said = useRef(false);
  useEffect(() => {
    if (!voice || said.current) return;
    said.current = true;
    say(heard, voice);
    input.current?.focus({ preventScroll: true });
  }, [voice]);
  useEffect(() => {
    if (!shown) return;
    const w = setTimeout(() => (setShown(false), input.current?.focus({ preventScroll: true })), 1200 + heard.split(" ").length * 450);
    return () => clearTimeout(w);
  }, [shown, heard]);
  return (
    <form onSubmit={(e) => (e.preventDefault(), !check && p.onAnswer(value))}>
      <div className="mb-6 flex min-h-12 flex-wrap items-center gap-2">
        {voice ? (
          <>
            <button type="button" className="pill-ivory h-12 px-6" onClick={() => say(heard, voice)}>
              <SoundIcon />
              {t("lang.listenAgain")}
            </button>
            <button type="button" className="pill-line h-12" onClick={() => say(heard, voice, { rate: SLOW })}>
              {t("lang.slower")}
            </button>
          </>
        ) : shown ? (
          <p className="voice text-[clamp(1.2rem,3vw,1.55rem)] text-ivory-50" lang={code}>
            {heard}
          </p>
        ) : (
          !check && (
            <button type="button" className="pill-ivory h-12 px-6" onClick={() => setShown(true)}>
              {t(value ? "lg.showAgain" : "lg.showSentence")}
            </button>
          )
        )}
      </div>
      <textarea
        ref={input}
        rows={2}
        lang={code}
        value={value}
        readOnly={!!check}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.preventDefault(), !check && p.onAnswer(value))}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={300}
        aria-label={t("lang.answerLabel")}
        className="field h-auto resize-none py-3 text-[19px] leading-relaxed"
      />
      {check ? (
        <Verdict {...p} check={check} />
      ) : (
        <>
          <Letters code={code} into={input} onInsert={setValue} />
          <button className="pill-red mt-6 h-11 px-6" disabled={p.busy}>
            {t(value.trim() ? "lang.check" : "lang.dontKnow")}
          </button>
        </>
      )}
    </form>
  );
}

/** A line of a dialogue: answer aloud or in writing, compare, be one's own judge. */
function Say(p: QuestionProps) {
  const t = useT();
  const { item, code, voice, busy } = p;
  const [french, setFrench] = useState(false);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const known = useRef<HTMLButtonElement>(null);
  useEffect(() => say(item.heard ?? "", voice), []);
  useEffect(() => {
    if (open) known.current?.focus({ preventScroll: true });
  }, [open]);
  return (
    <>
      <div className="flex items-start gap-2">
        <p className="voice min-w-0 flex-1 text-[clamp(1.25rem,3.2vw,1.65rem)] text-ivory-50" lang={code}>
          {item.heard}
        </p>
        <SpeakButton text={item.heard ?? ""} voice={voice} whole />
      </div>
      {french || open ? (
        <p className="mt-2 text-[15px] text-ivory-400">{item.heardFrench}</p>
      ) : (
        <button className="link mt-2" onClick={() => setFrench(true)}>
          {t("lg.inFrench")}
        </button>
      )}
      <p className="mt-8 text-[17px] text-ivory-100">
        <span className="font-semibold">{t("lang.yourTurn")}</span> : {item.prompt}
      </p>
      <textarea
        ref={input}
        rows={2}
        lang={code}
        value={value}
        readOnly={open}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), setOpen(true))}
        maxLength={500}
        placeholder={t("lg.aloudOrWritten")}
        aria-label={t("lang.yourTurn")}
        className="field mt-3 h-auto resize-none py-3 text-[17px] leading-relaxed"
      />
      {open ? (
        <div className="mt-6">
          <p className="mb-2 text-sm text-ivory-400">{t("lg.models")}</p>
          {(item.models ?? []).map((m) => (
            <div key={m} className="row flex min-h-14 items-center gap-2 py-2">
              <p className="min-w-0 flex-1 text-[17px] text-ivory-50" lang={code}>
                {m}
              </p>
              <SpeakButton text={m} voice={voice} whole />
            </div>
          ))}
          <div className="mt-6 flex flex-wrap gap-2">
            <button ref={known} className="pill-red h-11 px-6" disabled={busy} onClick={() => p.onAnswer(value, true)}>
              {t("lg.couldSay")}
            </button>
            <button className="pill-line h-11" disabled={busy} onClick={() => p.onAnswer(value, false)}>
              {t("lg.couldNotSay")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <Letters code={code} into={input} onInsert={setValue} />
          <button className="pill-red mt-6 h-11 px-6" onClick={() => setOpen(true)}>
            {t("lg.compare")}
          </button>
        </>
      )}
    </>
  );
}

/** Right or wrong, the difference, the rule, and the way on. */
function Verdict({ item, kind, check, code, voice, busy, onNext, onRight }: QuestionProps & { check: LangCheck }) {
  const t = useT();
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  const bad = !check.right;
  const written = item.kind !== "choice";
  const kept = check.diff.reduce((n, d) => n + (d.op === "same" || d.op === "accent" ? d.text.trim().length : 0), 0);
  const close = check.diff.length > 0 && (item.kind === "dictation" || kept * 2 > check.expected.length);
  const aloud = item.kind === "gap" ? (kind === "verbs" ? check.expected : item.prompt.replace("___", check.expected)) : item.kind === "choice" ? (item.prompt.includes("___") ? item.prompt.replace("___", /^\(/.test(check.expected) ? "" : check.expected) : "") : check.expected;
  return (
    <div className="mt-6" role="status">
      <div className="flex min-h-10 items-center gap-2">
        <p className={`flex items-center gap-2 text-[15px] font-semibold ${bad ? "text-crimson-400" : "text-sage-400"}`}>
          {!bad && <Icon name="check" className="size-4" />}
          {t(bad ? "lang.wrong" : check.note === "typo" && item.kind === "dictation" ? "lg.nearlyAll" : check.note ? `lang.note.${check.note}` : "lang.right")}
        </p>
        {aloud && <SpeakButton text={aloud} voice={voice} whole />}
      </div>
      {/* Letter by letter only when it was close: otherwise the two words are clearer. */}
      {(bad || check.note) && close && (
        <p className="mt-1 break-words font-mono text-[19px] leading-relaxed" lang={code} aria-hidden="true">
          {check.diff.map((d, i) => (
            <span
              key={i}
              className={d.op === "same" ? "text-ivory-100" : d.op === "extra" ? "text-crimson-400 line-through decoration-2" : d.op === "accent" ? "text-ember-400 underline underline-offset-4" : "text-sage-400 underline underline-offset-4"}
            >
              {d.text}
            </span>
          ))}
        </p>
      )}
      {written && (bad || check.note) && (
        <p className="mt-1.5 text-[19px] text-ivory-50" lang={code}>
          <span className="sr-only">{t("lang.expected", { w: "" })}</span>
          {check.expected}
        </p>
      )}
      {kind !== "verbs" && item.kind !== "choice" && check.others.length > 0 && (
        <p className="mt-1.5 text-[15px] text-ivory-400">
          {t("lg.also")} <span lang={code}>{check.others.join(" ; ")}</span>
        </p>
      )}
      {check.translation && <p className="mt-1.5 text-[15px] text-ivory-400">{check.translation}</p>}
      {check.why && <p className="mt-3 max-w-[60ch] border-l-2 border-ink-600 pl-4 text-[15px] leading-relaxed text-ivory-200">{check.why}</p>}
      <div className="mt-7 flex flex-wrap gap-2">
        <button type="button" ref={go} className="pill-red h-11 px-6" disabled={busy} onClick={onNext}>
          {t("lang.continue")}
        </button>
        {bad && written && check.given && (
          <button type="button" className="pill-line h-11" disabled={busy} onClick={onRight} title={t("lg.wasRightHint")}>
            {t("lang.wasRight")}
          </button>
        )}
      </div>
    </div>
  );
}

/** The main button takes the focus, the page stays at its top. */
export const quietFocus = (el: HTMLElement | null) => {
  if (!el || el.dataset.met) return;
  el.dataset.met = "1";
  window.scrollTo(0, 0);
  el.focus({ preventScroll: true });
};

/** What was missed, with the answer. */
export function Missed({ missed, code }: { missed: LangRun["missed"]; code: string }) {
  return (
    <ul>
      {missed.map((m, i) => (
        <li key={i} className="row py-3">
          <p className="text-[16px] leading-relaxed text-ivory-100" lang={code}>
            {m.prompt.includes("___") ? (
              <Blanked text={m.prompt}>
                <strong className="font-semibold text-ivory-50 underline decoration-crimson-500 decoration-2 underline-offset-4">{m.expected}</strong>
              </Blanked>
            ) : (
              m.prompt
            )}
          </p>
          {!m.prompt.includes("___") && m.prompt !== m.expected && (
            <p className="text-[15px] font-semibold text-ivory-50" lang={code}>
              {m.expected}
            </p>
          )}
          {m.given && (
            <p className="mt-0.5 text-[13px] text-ivory-500 line-through" lang={code}>
              {m.given}
            </p>
          )}
          {m.why && <p className="mt-1 max-w-[64ch] text-[13.5px] leading-relaxed text-ivory-400">{m.why}</p>}
        </li>
      ))}
    </ul>
  );
}

function Result({ run, language, onLeave, onAgain }: { run: LangRun; language: LearnLanguage; onLeave: () => void; onAgain: () => void }) {
  const t = useT();
  const share = run.scored ? run.right / run.scored : 1;
  const kept = run.kind === "grammar" || run.kind === "verbs" || run.kind === "dictation" || run.kind === "dialogue" || run.kind === "mistakes";
  return (
    <section className="paper dealt-card mx-auto max-w-2xl">
      <h2 className="display text-[clamp(2rem,5vw,3rem)] text-ivory-50">{run.title || t(`lg.kind.${run.kind}`)}</h2>
      <p className="voice mt-3 text-[18px] text-ivory-300">{t(share === 1 ? "lg.endAll" : share >= 0.8 ? "lg.endGood" : "lg.endLow")}</p>
      <div className="mt-8">
        <Stat size="lg" value={run.right} unit={`/ ${run.scored}`} label={t("lang.rightAnswers")} />
      </div>
      {run.missed.length > 0 && (
        <div className="mt-8">
          {kept && <p className="mb-2 text-sm text-ivory-400">{t("lg.missedLead")}</p>}
          <Missed missed={run.missed} code={language.code} />
        </div>
      )}
      <div className="mt-8 flex flex-wrap gap-2">
        <button ref={quietFocus} className="pill-red" onClick={onLeave}>
          {t("lang.backTo")}
        </button>
        <button className="pill-line" onClick={onAgain}>
          {t(run.kind === "verbs" || run.kind === "dictation" || run.kind === "mistakes" ? "lg.another" : "lg.again")}
        </button>
      </div>
    </section>
  );
}
