/** Typing and languages. */

/* ── Typing ── */

export type TypingMode = "course" | "text" | "code" | "weak" | "finger" | "perfect" | "survival" | "ghost" | "blind" | "dictation" | "rhythm" | "climb" | "memory" | "pair" | "numbers" | "book";
/** Per character typed: how often right, how often missed, and the time of the right ones. */
export interface KeyStat {
  /** The expected character ("e", "{") or, for a pair, the two of them ("es"). */
  key: string;
  hits: number;
  misses: number;
  /** Total latency of the `timed` right strokes, in ms. */
  ms: number;
  timed: number;
}
export interface TypingRunInput {
  mode: TypingMode;
  /** Course lesson. */
  lesson?: string;
  /** "fr", "en", or the programming language of a snippet. */
  lang?: string;
  /** What the run was: "60s", "50w", "snippet". */
  goal: string;
  /** Every character struck, right or wrong. */
  typed: number;
  /** Those that were right at once. */
  correct: number;
  /** Right characters in the final text. */
  chars: number;
  durationMs: number;
  /** Raw words per minute, second by second. */
  curve: number[];
  keys: KeyStat[];
  pairs: KeyStat[];
}
export interface TypingRun {
  id: string;
  at: string;
  date: string;
  mode: TypingMode;
  lesson: string | null;
  lang: string | null;
  goal: string;
  wpm: number;
  raw: number;
  accuracy: number;
  consistency: number;
  durationMs: number;
  curve: number[];
  /** The student's own answer to "did you keep the right fingers?": 0 no, 1 almost, 2 yes. */
  fingers: 0 | 1 | 2 | null;
}
export interface TypingLessonState {
  id: string;
  passed: boolean;
  runs: number;
  bestAccuracy: number;
  bestWpm: number;
}
export interface TypingDay {
  date: string;
  runs: number;
  minutes: number;
  wpm: number;
  accuracy: number;
}
export interface TypingBest {
  mode: TypingMode;
  lang: string | null;
  goal: string;
  wpm: number;
  /** What the record is about: right characters for "perfect", "survival" and "climb", words per minute otherwise. */
  score: number;
  accuracy: number;
  date: string;
}
export interface TypingOverview {
  lessons: TypingLessonState[];
  today: { runs: number; minutes: number };
  streak: number;
  /** The longest row of days so far. */
  bestStreak: number;
  goals: TypingGoals;
  /** Days with at least one run, oldest first, 90 days. */
  days: TypingDay[];
  bests: TypingBest[];
  /** The last 30 days. */
  keys: KeyStat[];
  pairs: KeyStat[];
  /** Newest first. */
  recent: TypingRun[];
  /** Self-checks of the last 14 days: runs answered, and the share (0 to 1) with the right fingers. */
  fingers: { answered: number; kept: number };
}
/** Zero: no goal of that kind. */
export interface TypingGoals {
  /** Minutes of typing a day. */
  minutes: number;
  /** Words per minute to reach. */
  wpm: number;
}
export interface TypingWeek {
  /** Its Monday. */
  week: string;
  runs: number;
  minutes: number;
  /** Speed and accuracy on real texts only (drills are slow on purpose); null in a week without any. */
  wpm: number | null;
  accuracy: number | null;
}
/** The long run, read when the progress page opens. */
export interface TypingProgress {
  /** 26 weeks at most, oldest first, those without a run left out. */
  weeks: TypingWeek[];
  /** The same weeks key by key: [Monday, key, hits, misses, ms, timed]. */
  keys: [string, string, number, number, number, number][];
  /** 26 weeks of days with at least one run. */
  days: { date: string; minutes: number }[];
  total: { runs: number; minutes: number; chars: number; since: string | null };
}
export interface TypingRunResult {
  run: TypingRun;
  /** The best score of this mode and length before this run (see TypingBest). */
  previousBest: number | null;
  record: boolean;
  /** The lesson was passed for the first time. */
  passed: boolean;
  rpg: import("./index.js").XpChange | null;
}

/* ── Languages ── */

export type LearnLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
export interface LearnLanguage {
  id: string;
  /** ISO code ("en"), used for the voice and the answer rules. */
  code: string;
  name: string;
  level: LearnLevel;
  why: string;
  minutes: number;
  newPerDay: number;
  /** Cards to review today. */
  due: number;
  /** New words still allowed today (and available). */
  fresh: number;
  words: number;
  /** Words whose memory holds three weeks or more. */
  known: number;
  leeches: number;
  doneToday: boolean;
  /** A session started today and not finished. */
  openSession: string | null;
}
export type LearnDirection = "recognise" | "produce";
/** Sentences to type: those of the language decks, and the revision cards. */
export interface TypingPhrases {
  fr: string[];
  en: string[];
  cards: string[];
}
export type LearnExercise = "flashcard" | "type" | "cloze" | "listening" | "order";
export type LearnGrade = 1 | 2 | 3 | 4;
export type WordSource = "starter" | "manual" | "import" | "text" | "mistake";
export interface NewWord {
  term: string;
  translation: string;
  example?: string;
  exampleTranslation?: string;
}
export interface LearnWord {
  id: string;
  term: string;
  translation: string;
  example: string;
  exampleTranslation: string;
  /** The word as written in the example ("looked into"), "" when it is not there. */
  gap: string;
  source: WordSource;
  level: LearnLevel | null;
  /** Never seen yet. */
  fresh: boolean;
  known: boolean;
  leech: boolean;
  /** Next review ("YYYY-MM-DD"). */
  due: string | null;
}
export interface LearnStep {
  position: number;
  kind: LearnExercise;
  direction: LearnDirection;
  /** First time this word is shown. */
  isNew: boolean;
  /** Extra practice of a word met today: does not change its schedule. */
  practice: boolean;
  /** Back after a miss in this session. */
  again: boolean;
  word: LearnWord;
  /** order: the words of the example, shuffled. */
  tokens?: string[];
  /** Days before the next review, for each of the four grades. */
  intervals: [number, number, number, number];
}
export interface LearnSession {
  id: string;
  languageId: string;
  date: string;
  position: number;
  total: number;
  answered: number;
  right: number;
  finished: boolean;
  step: LearnStep | null;
  /** Words missed at least once, listed at the end. */
  missed: LearnWord[];
}
export interface DiffPart {
  text: string;
  /** missing: expected and not written; extra: written and not expected. */
  op: "same" | "accent" | "missing" | "extra";
}
export interface AnswerCheck {
  verdict: "exact" | "close" | "wrong";
  note: "accent" | "typo" | "article" | null;
  expected: string;
  diff: DiffPart[];
  /** The grade it suggests. */
  grade: LearnGrade;
}
export interface LearnAnswerResult {
  session: LearnSession;
  rpg: import("./index.js").XpChange | null;
}
export interface LearnProgress {
  /** 26 weeks, oldest first. */
  days: { date: string; reviews: number }[];
  practised: number;
  streak: number;
  /** Share of reviews remembered (a day or more after the last one), 30 days; null without any. */
  retention: number | null;
  reviews30: number;
  words: { fresh: number; learning: number; known: number };
  /** Reviews to come, today first, 14 days. */
  forecast: { date: string; count: number }[];
  leeches: LearnWord[];
}
export interface ImportPreview {
  words: NewWord[];
  /** Lines without a word and its translation. */
  skipped: number;
  duplicates: number;
}
export interface TalkMessage {
  role: "user" | "assistant";
  content: string;
}
export interface TalkCorrection {
  wrong: string;
  right: string;
  why: string;
  /** French meaning of the corrected words, for a card. */
  meaning: string;
}
export interface TalkReply {
  reply: string;
  corrections: TalkCorrection[];
}

/** For the home page. */
export interface LearnSummary {
  /** due: cards to review today, plus today's new words. */
  languages: { id: string; name: string; due: number; doneToday: boolean }[];
  typing: { bestWpm: number | null; avgWpm7d: number | null; runsToday: number };
}
