import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { accuracy, backspace, backspaceWord, finished, newRun, rightChars, type, wpm, type Run } from "./engine";
import { COLOURS, strokesFor, type Stroke } from "./keyboard";
import type { Hit } from "./lights";

/**
 * Where one types. A hidden field takes the text through `beforeinput` and composition events, so
 * that dead keys, AltGr and any layout come out right; `keydown` only says which key went down.
 */

export interface SurfaceHandle {
  focus: () => void;
}
interface Props {
  text: string;
  code: boolean;
  /** Seconds; null: until the end of the text. */
  seconds: number | null;
  /** Milliseconds allowed once so many characters are right: the clock is refilled as one types. */
  limit?: (right: number) => number;
  /** A second caret that moves on at this speed, in words per minute. */
  pace?: number;
  /** A caret that speeds up: where it is after so many ms. */
  chase?: (ms: number) => number;
  /** Memory: where each sentence starts. Only the one about to be typed can be read; it hides with its first letter. */
  recall?: number[];
  /** A tick every so many milliseconds, from the first key on. */
  beat?: number;
  sound?: boolean;
  /** The letters to come are dots: the text is heard, not read. */
  masked?: boolean;
  /** Mistakes are only told at the end, and nothing says which finger comes next. */
  blind?: boolean;
  /** The first mistake ends the run. */
  perfect?: boolean;
  /** Where the caret is, after every key. */
  onAt?: (at: number) => void;
  /** Every stroke, as it is judged. */
  onHit?: (h: Hit) => void;
  onReplay?: () => void;
  stopOnError: boolean;
  onFinish: (run: Run, durationMs: number) => void;
  onRestart: () => void;
  onNext: (s: Stroke | null) => void;
  onKeys: (codes: ReadonlySet<string>) => void;
  /** The key pressed for a right character is not where this keyboard has it. */
  onOtherLayout: () => void;
}

/** One word (or one space, or one line end): drawn again only when its own letters change. */
const Word = memo(function Word({ chars, start, typed, blocked, code, masked, blind }: { chars: string; start: number; typed: string; blocked: boolean; code: boolean; masked: boolean; blind: boolean }) {
  const marks = [...typed];
  const spans = [...chars].map((c, i) => {
    const t = marks[i];
    const wrong = !blind && t !== undefined && t !== c;
    const held = blocked && i === marks.length;
    return (
      <span
        key={i}
        data-i={start + i}
        className={
          held || wrong
            ? `rounded-[2px] text-crimson-400 ${c === " " || c === "\n" || held ? "bg-crimson-500/35" : ""} underline decoration-crimson-500 decoration-2 underline-offset-[6px]`
            : t !== undefined
              ? "text-ivory-50"
              : ""
        }
      >
        {c === "\n" ? <span className="text-[.7em] opacity-50">↵{"\n"}</span> : masked && t === undefined && !held && c !== " " ? "·" : c}
      </span>
    );
  });
  return <span className={chars.trim() && !code ? "inline-block" : undefined}>{spans}</span>;
});

/** Always something to delete, or some browsers send no event for Backspace. */
const FILL = "xx xx";

export const Surface = forwardRef<SurfaceHandle, Props>(function Surface({ text, code, seconds, limit, pace, chase, recall, beat, sound, masked = false, blind = false, perfect = false, onAt, onHit, onReplay, stopOnError, onFinish, onRestart, onNext, onKeys, onOtherLayout }, ref) {
  const t = useT();
  const run = useRef<Run>(newRun(text));
  const [, draw] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const caret = useRef<HTMLSpanElement>(null);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState("");
  const [refused, setRefused] = useState(false);
  const [clock, setClock] = useState({ left: limit ? Math.ceil(limit(0) / 1000) : seconds, wpm: 0, accuracy: 100 });
  const [top, setTop] = useState(0);
  const pausedAt = useRef<number | null>(null);
  const done = useRef(false);
  const lastCode = useRef("");
  const odd = useRef(0);
  const down = useRef(new Set<string>());
  const row = useRef({ combo: 0, clean: true });
  const ghost = useRef<HTMLSpanElement>(null);
  const props = useRef({ onFinish, onRestart, onNext, onKeys, onOtherLayout, onAt, onHit, onReplay, stopOnError, limit });
  props.current = { onFinish, onRestart, onNext, onKeys, onOtherLayout, onAt, onHit, onReplay, stopOnError, limit };

  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus({ preventScroll: true }) }));

  const words = useMemo(() => {
    const out: { chars: string; start: number }[] = [];
    let at = 0;
    for (const chars of text.match(/\n|[^\S\n]+|\S+/g) ?? []) {
      out.push({ chars, start: at });
      at += [...chars].length;
    }
    return out;
  }, [text]);

  const hidden = masked || blind || !!recall;
  const announce = useCallback(() => {
    const r = run.current;
    const want = r.target[r.typed.length];
    props.current.onNext(want === undefined || hidden ? null : (strokesFor(want)[0] ?? null));
    props.current.onAt?.(r.typed.length);
  }, [hidden]);

  const finish = useCallback((ms: number) => {
    if (done.current) return;
    done.current = true;
    props.current.onNext(null);
    props.current.onFinish(run.current, ms);
  }, []);

  /** Runs `change`, redraws, and ends the run when the text is over. */
  const step = useCallback(
    (now: number, change: (r: Run) => void) => {
      const r = run.current;
      if (done.current) return;
      if (pausedAt.current !== null && r.startedAt !== null) {
        const gap = now - pausedAt.current;
        r.startedAt += gap;
        r.chained = false;
      }
      pausedAt.current = null;
      change(r);
      setRefused(false);
      draw((n) => n + 1);
      announce();
      if ((finished(r) || (perfect && r.strokes > r.right)) && r.startedAt !== null) finish(Math.max(1000, now - r.startedAt));
    },
    [announce, finish, perfect],
  );

  const write = useCallback(
    (data: string, now: number) =>
      step(now, (r) => {
        for (const c of data.replace(/\r\n?/g, "\n").replace(/[’]/g, "'").replace(/\u00a0/g, " ")) {
          const want = r.target[r.typed.length];
          if (want === undefined) break;
          const ok = type(r, c, now, { stopOnError: props.current.stopOnError, autoIndent: code });
          const seam = !want.trim();
          row.current.combo = ok ? row.current.combo + 1 : 0;
          if (!ok) row.current.clean = false;
          props.current.onHit?.({ ok, code: lastCode.current, want: strokesFor(want)[0]?.code ?? null, word: ok && seam && row.current.clean, combo: row.current.combo });
          if (ok && seam) row.current.clean = true;
          if (ok && /[a-z]/.test(c) && /^Key|^Semicolon$/.test(lastCode.current) && strokesFor(c)[0]?.code !== lastCode.current && ++odd.current === 6) props.current.onOtherLayout();
        }
      }),
    [step, code],
  );

  // Native listeners: React's own onBeforeInput is another, older event.
  useEffect(() => {
    const el = field.current!;
    let composing = false;
    const clear = () => {
      el.value = FILL;
      el.setSelectionRange(FILL.length, FILL.length);
    };
    clear();
    const before = (e: InputEvent) => {
      if (e.inputType === "insertCompositionText" || composing) return;
      e.preventDefault();
      if (e.inputType === "insertText" && e.data) write(e.data, e.timeStamp);
      else if (e.inputType === "insertLineBreak" || e.inputType === "insertParagraph") write("\n", e.timeStamp);
      else if (e.inputType === "deleteContentBackward") step(e.timeStamp, (r) => backspace(r, { autoIndent: code }));
      else if (/^delete(Word|SoftLine|HardLine)Backward$/.test(e.inputType)) step(e.timeStamp, backspaceWord);
      else if (/^insertFrom|^insertReplacement/.test(e.inputType)) setRefused(true);
    };
    const start = () => (composing = true);
    const update = (e: CompositionEvent) => setPending(e.data);
    const end = (e: CompositionEvent) => {
      composing = false;
      setPending("");
      if (e.data) write(e.data, e.timeStamp);
      clear();
    };
    const input = () => !composing && el.value !== FILL && clear();
    el.addEventListener("beforeinput", before);
    el.addEventListener("compositionstart", start);
    el.addEventListener("compositionupdate", update);
    el.addEventListener("compositionend", end);
    el.addEventListener("input", input);
    return () => {
      el.removeEventListener("beforeinput", before);
      el.removeEventListener("compositionstart", start);
      el.removeEventListener("compositionupdate", update);
      el.removeEventListener("compositionend", end);
      el.removeEventListener("input", input);
    };
  }, [write, step, code]);

  useEffect(announce, [announce, text]);

  // The clock: four times a second is enough to read, and it never waits for a key.
  useEffect(() => {
    const id = setInterval(() => {
      const r = run.current;
      if (r.startedAt === null || done.current || pausedAt.current !== null) return;
      const ms = performance.now() - r.startedAt;
      const allowed = props.current.limit?.(rightChars(r)) ?? (seconds === null ? null : seconds * 1000);
      if (allowed !== null && ms >= allowed) return finish(seconds === null ? ms : allowed);
      setClock({ left: allowed === null ? null : Math.ceil((allowed - ms) / 1000), wpm: ms > 1500 ? wpm(rightChars(r), ms) : 0, accuracy: accuracy(r) });
    }, 250);
    return () => clearInterval(id);
  }, [seconds, finish]);

  const at = run.current.typed.length;
  /** Puts a mark before the character `i`; gives the top of its line. */
  const place = useCallback((mark: HTMLElement | null, i: number): number | null => {
    const box = inner.current;
    if (!box || !mark) return null;
    const here = box.querySelector<HTMLElement>(`[data-i="${i}"]`);
    const el = here ?? box.querySelector<HTMLElement>(`[data-i="${i - 1}"]`);
    if (!el) return null;
    const b = box.getBoundingClientRect();
    const r = el.getClientRects()[0] ?? el.getBoundingClientRect();
    const line = parseFloat(getComputedStyle(box).lineHeight);
    const y = Math.round((r.top + r.height / 2 - b.top) / line - 0.5) * line;
    mark.style.transform = `translate(${(here ? r.left : r.right) - b.left}px, ${y}px)`;
    return y;
  }, []);
  const placeCaret = useCallback(() => {
    const y = place(caret.current, run.current.typed.length);
    if (y === null) return;
    const line = parseFloat(getComputedStyle(inner.current!).lineHeight);
    // Prose shows three lines, the current one in the middle once the first is done.
    if (!code) setTop(Math.max(0, y - line));
  }, [code, place]);
  useLayoutEffect(placeCaret, [placeCaret, at, text]);
  useEffect(() => {
    const o = new ResizeObserver(placeCaret);
    if (inner.current) o.observe(inner.current);
    void document.fonts?.ready.then(placeCaret);
    return () => o.disconnect();
  }, [placeCaret]);

  // The ghost and the beat follow the clock, not the keys, and draw without React.
  useEffect(() => {
    if (!pace && !chase) return;
    place(ghost.current, 0);
    const id = setInterval(() => {
      const r = run.current;
      if (r.startedAt === null || done.current || pausedAt.current !== null) return;
      place(ghost.current, Math.min(r.target.length - 1, Math.max(0, Math.floor(chase ? chase(performance.now() - r.startedAt) : ((performance.now() - r.startedAt) / 60_000) * pace! * 5))));
    }, 100);
    return () => clearInterval(id);
  }, [pace, chase, place]);
  const pulse = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!beat) return;
    let audio: AudioContext | null = null;
    let last = -1;
    const id = setInterval(() => {
      const r = run.current;
      if (r.startedAt === null || done.current || pausedAt.current !== null) return;
      const n = Math.floor((performance.now() - r.startedAt) / beat);
      if (n <= last) return;
      last = n;
      pulse.current?.animate([{ opacity: 1, transform: "scale(1.35)" }, { opacity: 0.3, transform: "scale(1)" }], { duration: Math.min(260, beat * 0.8), easing: "ease-out" });
      if (!sound) return;
      audio ??= new AudioContext();
      const [o, g] = [audio.createOscillator(), audio.createGain()];
      o.frequency.value = n % 4 ? 660 : 990;
      g.gain.setValueAtTime(0.08, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.05);
      o.connect(g).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.06);
    }, 15);
    return () => {
      clearInterval(id);
      void audio?.close();
    };
  }, [beat, sound]);

  const want = hidden ? undefined : run.current.target[at];
  const finger = want === undefined ? undefined : strokesFor(want)[0]?.finger;
  const started = run.current.startedAt !== null;
  const typed = run.current.typed;
  const starts = recall?.filter((s) => s <= at).at(-1) ?? 0;
  const ends = recall?.find((s) => s > at) ?? Infinity;
  const veiled = (from: number) => masked || (!!recall && !(at === starts && from >= starts && from < ends));
  return (
    <div>
      <div className="num mb-2 flex h-6 items-baseline gap-5 text-sm text-ivory-400" aria-live="off">
        <span className="min-w-14 text-ivory-100">{clock.left !== null ? `${clock.left} s` : `${Math.round((100 * at) / Math.max(1, run.current.target.length))} %`}</span>
        <span className={`transition-opacity ${started ? "" : "opacity-0"}`}>{t("typing.wpmN", { n: Math.round(clock.wpm) })}</span>
        <span className={`transition-opacity ${started && !blind ? "" : "opacity-0"}`}>{t("typing.accN", { n: Math.floor(clock.accuracy) })}</span>
        {beat && <span ref={pulse} aria-hidden="true" className="size-3 self-center rounded-full bg-crimson-500 opacity-30" />}
        <span className="ml-auto truncate text-ivory-500" role="status">
          {refused ? t("typing.pasteRefused") : ""}
        </span>
      </div>
      <div className={code ? "panel-quiet relative overflow-hidden px-4 py-3 sm:px-5" : "paper typed-sheet relative"}>
        <div className={`overflow-hidden ${code ? "max-h-[24rem] overflow-y-auto scrollbar-thin" : "h-[calc(3*var(--line))]"}`} style={{ "--line": code ? "1.85rem" : "2.7rem" } as never}>
          <div
            ref={inner}
            className={`relative whitespace-pre-wrap font-mono ${code ? "text-[17px] text-ivory-500" : "text-[21px] text-ivory-500 sm:text-[25px]"}`}
            style={{ lineHeight: "var(--line)", transform: `translateY(${-top}px)`, transition: "transform 160ms cubic-bezier(.2,.8,.2,1)", fontVariantLigatures: "none" }}
            lang={code ? "zxx" : undefined}
          >
            {words.map((w) => {
              const n = [...w.chars].length;
              return (
                <Word
                  key={w.start}
                  chars={w.chars}
                  start={w.start}
                  typed={at <= w.start ? "" : typed.slice(w.start, w.start + n).join("")}
                  blocked={run.current.blocked && at >= w.start && at < w.start + n}
                  code={code}
                  masked={veiled(w.start)}
                  blind={blind}
                />
              );
            })}
            {(pace || chase) && <span ref={ghost} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 flex w-0 items-center" style={{ height: "var(--line)", transition: "transform 100ms linear" }}>
              <span className={`absolute h-[1.35em] w-[3px] -translate-x-[2px] rounded-full ${chase ? "bg-crimson-500" : "bg-ivory-100/40"}`} />
            </span>}
            <span
              ref={caret}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 flex w-0 items-center"
              style={{ height: "var(--line)", transition: "transform 70ms linear", opacity: focused ? 1 : 0.35 }}
            >
              <span className="absolute h-[1.35em] w-[3px] -translate-x-[2px] rounded-full" style={{ background: finger ? COLOURS[finger].screen : "rgb(var(--ivory-100))", boxShadow: code ? undefined : "0 0 0 1.5px #0a0a0c" }} />
              {pending && <span className="absolute -top-[.55em] left-1 text-[.8em] text-ivory-50">{pending}</span>}
            </span>
          </div>
        </div>
        <textarea
          ref={field}
          className="absolute inset-0 size-full cursor-text resize-none opacity-0"
          style={{ fontSize: 16 }}
          aria-label={t("typing.fieldLabel")}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          data-gramm="false"
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            down.current.clear();
            props.current.onKeys(new Set());
            if (run.current.startedAt !== null && !done.current) pausedAt.current ??= performance.now();
          }}
          onDrop={(e) => (e.preventDefault(), setRefused(true))}
          onContextMenu={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey) return e.preventDefault(), props.current.onRestart();
            if (e.key === "Enter" && e.ctrlKey && props.current.onReplay) return e.preventDefault(), props.current.onReplay();
            if (e.key === "Escape") return e.currentTarget.blur();
            // A key held down is one stroke.
            if (e.repeat && e.key.length === 1) return e.preventDefault();
            lastCode.current = e.code;
            down.current.add(e.code);
            props.current.onKeys(new Set(down.current));
          }}
          onKeyUp={(e) => {
            down.current.delete(e.code);
            props.current.onKeys(new Set(down.current));
          }}
        />
        {!focused && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-ink-950/85">
            <p className="voice text-[17px] text-ivory-100">{t(started ? "typing.paused" : "typing.clickToType")}</p>
          </div>
        )}
      </div>
      {!code && <div className="typed-roller" aria-hidden="true" />}
      <p className="mt-3 h-5 truncate text-[13px] text-ivory-400">{t(onReplay ? "typing.keysHelpDictation" : "typing.keysHelp")}</p>
    </div>
  );
});
