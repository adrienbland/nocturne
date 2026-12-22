import type { KeyStat } from "@nocturne/shared";

/** A typing run, without the page: the text, what was typed, and the figures. Time is given by the caller. */

/** A longer pause says nothing about the key. */
const MAX_LATENCY = 2000;

export interface Run {
  target: string[];
  /** What was typed at each place; the length is the caret. */
  typed: string[];
  /** Strokes, right or wrong, corrected or not. */
  strokes: number;
  right: number;
  startedAt: number | null;
  lastAt: number | null;
  /** The last stroke was right: the next latency means something. */
  chained: boolean;
  /** Time of every stroke since the start, in ms. */
  times: number[];
  keys: Map<string, KeyStat>;
  pairs: Map<string, KeyStat>;
  /** With stop on error: the place is held until the right key comes; shown red meanwhile. */
  blocked: boolean;
}

export const newRun = (text: string): Run => ({
  target: [...text],
  typed: [],
  strokes: 0,
  right: 0,
  startedAt: null,
  lastAt: null,
  chained: false,
  times: [],
  keys: new Map(),
  pairs: new Map(),
  blocked: false,
});

const count = (m: Map<string, KeyStat>, key: string, ok: boolean, latency: number | null) => {
  const s = m.get(key) ?? { key, hits: 0, misses: 0, ms: 0, timed: 0 };
  if (ok) s.hits++;
  else s.misses++;
  if (ok && latency !== null) {
    s.ms += latency;
    s.timed++;
  }
  m.set(key, s);
};

/** One character typed. Changes the run in place and says whether it was right. */
export function type(run: Run, char: string, now: number, o: { stopOnError?: boolean; autoIndent?: boolean } = {}): boolean {
  const at = run.typed.length;
  const want = run.target[at];
  if (want === undefined) return false;
  run.startedAt ??= now;
  const ok = char === want;
  const latency = run.chained && run.lastAt !== null && now - run.lastAt <= MAX_LATENCY ? now - run.lastAt : null;
  run.strokes++;
  run.times.push(now - run.startedAt);
  count(run.keys, want, ok, latency);
  const before = run.target[at - 1];
  if (before !== undefined && want.trim() && before.trim()) count(run.pairs, before + want, ok, latency);
  run.lastAt = now;
  run.chained = ok;
  if (ok) run.right++;
  if (!ok && o.stopOnError) {
    run.blocked = true;
    return false;
  }
  run.blocked = false;
  run.typed.push(char);
  // As an editor does: the indentation of the next line comes by itself.
  if (ok && want === "\n" && o.autoIndent) while (run.target[run.typed.length] === " ") run.typed.push(" ");
  return ok;
}

export function backspace(run: Run, o: { autoIndent?: boolean } = {}) {
  run.chained = false;
  if (run.blocked) {
    run.blocked = false;
    return;
  }
  run.typed.pop();
  if (o.autoIndent) {
    // Back over an indentation that was not typed: up to the end of the line above.
    let i = run.typed.length;
    while (i > 0 && run.target[i - 1] === " ") i--;
    if (i > 0 && i < run.typed.length + 1 && run.target[i - 1] === "\n" && run.target[run.typed.length] === " ") run.typed.length = i - 1;
  }
}

/** Ctrl+Backspace: the spaces before the caret, then the word. */
export function backspaceWord(run: Run) {
  run.chained = false;
  run.blocked = false;
  const blank = (i: number) => /\s/.test(run.target[i] ?? "x");
  while (run.typed.length && blank(run.typed.length - 1)) run.typed.pop();
  while (run.typed.length && !blank(run.typed.length - 1)) run.typed.pop();
}

export const finished = (run: Run) => run.typed.length >= run.target.length;
/** Right characters of the text as it stands. Indentation put in by the editor does not count. */
export function rightChars(run: Run): number {
  let n = 0;
  run.typed.forEach((c, i) => c === run.target[i] && n++);
  return Math.min(n, run.right);
}

/** Words per minute (a word is five characters). */
export const wpm = (chars: number, ms: number) => (ms > 0 ? chars / 5 / (ms / 60_000) : 0);
export const accuracy = (run: Run) => (run.strokes ? (100 * run.right) / run.strokes : 100);

/** Raw speed second by second, each point over the three seconds around it: a line that can be read. */
export function curve(times: number[], durationMs: number): number[] {
  const seconds = Math.max(1, Math.floor(durationMs / 1000));
  const per = Array<number>(seconds).fill(0);
  for (const t of times) {
    const s = Math.floor(t / 1000);
    if (s < seconds) per[s]!++;
  }
  return per.map((_, i) => {
    const around = per.slice(Math.max(0, i - 1), i + 2);
    return Math.round((around.reduce((a, b) => a + b, 0) / around.length) * 12);
  });
}
