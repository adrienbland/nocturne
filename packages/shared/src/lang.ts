import type { DiffPart, LearnLevel, LearnSession, LearnWord } from "./learn.js";

/** Languages, beyond the cards: reading, grammar, verbs, dictation, the guided session, goals and mistakes. */

/* ── Exercises ── */

export type LangRunKind = "placement" | "grammar" | "reading" | "verbs" | "dictation" | "dialogue" | "mistakes" | "talk";
export type LangItemKind = "choice" | "gap" | "order" | "dictation" | "say";
/** A question as the page receives it: without its answer. */
export interface LangItem {
  kind: LangItemKind;
  /** The sentence ("___" where something is missing), the question, or the cue. */
  prompt: string;
  /** What helps: the verb to use, the French of the sentence. */
  hint: string;
  options?: string[];
  tokens?: string[];
  /** dictation: the sentence to say aloud (or to show for a moment, without a voice). say: what the other person has just said. */
  heard?: string;
  /** say: the French of what was heard, and good answers to compare with. */
  heardFrench?: string;
  models?: string[];
  /** Asked again after a miss: it no longer counts. */
  again?: boolean;
}
export interface LangCheck {
  right: boolean;
  /** Right, but... */
  note: "accent" | "typo" | null;
  given: string;
  expected: string;
  /** Other answers that would have been right. */
  others: string[];
  diff: DiffPart[];
  why: string;
  translation: string;
}
export interface LangRun {
  id: string;
  languageId: string;
  kind: LangRunKind;
  /** The lesson, text or dialogue. */
  ref: string;
  title: string;
  position: number;
  /** Questions, with those asked a second time; `scored` counts the first times only. */
  total: number;
  scored: number;
  right: number;
  finished: boolean;
  item: LangItem | null;
  /** What was missed, with its answer; given once the run is over. */
  missed: { prompt: string; expected: string; given: string; why: string }[];
  /** placement: the level found. */
  level: LearnLevel | null;
}
export interface LangAnswerResult {
  /** null during a placement test: nothing is told before the end. */
  check: LangCheck | null;
  run: LangRun;
  rpg: import("./index.js").XpChange | null;
}

/* ── Content ── */

export interface LangTextInfo {
  id: string;
  title: string;
  /** Its French title; "" for the user's own texts. */
  french: string;
  level: LearnLevel | null;
  words: number;
  own: boolean;
  /** Best share of right answers (0 to 1); null when never finished. */
  best: number | null;
}
export interface LangGloss {
  term: string;
  translation: string;
}
export interface LangSentence {
  /** The sentence cut in pieces; `g` points into the text's glosses, null when nothing is known of a word, absent when it is no word. */
  pieces: { t: string; g?: number | null }[];
  text: string;
  translation: string;
}
export interface LangText extends LangTextInfo {
  paragraphs: LangSentence[][];
  glosses: LangGloss[];
  questions: number;
}
export interface LangLessonInfo {
  id: string;
  level: LearnLevel;
  title: string;
  lead: string;
  exercises: number;
  best: number | null;
}
export type LangBlockText = { p: string } | { table: string[][] } | { example: string; french: string };
export interface LangLesson extends LangLessonInfo {
  /** Words in the language stand between stars. */
  body: LangBlockText[];
}
export interface LangTense {
  id: string;
  name: string;
  level: LearnLevel;
  forms: { person: string; form: string }[];
}
export interface LangVerb {
  infinitive: string;
  french: string;
  tenses: LangTense[];
}
export interface LangPack {
  id: string;
  title: string;
  lead: string;
  level: LearnLevel;
  words: number;
  /** How many are already in the user's deck. */
  have: number;
}
export interface LangDialogueInfo {
  id: string;
  level: LearnLevel;
  title: string;
  scene: string;
  best: number | null;
}

/* ── The guided session ── */

export type LangBlockKind = "cards" | "mistakes" | "grammar" | "reading" | "dictation" | "verbs";
export interface LangPlanBlock {
  kind: LangBlockKind;
  minutes: number;
  ref: string;
  title: string;
}
export interface LangDayBlock extends LangPlanBlock {
  state: "todo" | "open" | "done" | "skipped";
  /** The exercise or the card session behind it, once started. */
  target: string | null;
  right: number;
  total: number;
}
export interface LangDay {
  id: string;
  languageId: string;
  date: string;
  minutes: number;
  finished: boolean;
  blocks: LangDayBlock[];
}
/** At the end of a guided session. */
export interface LangDaySummary {
  day: LangDay;
  minutesSpent: number;
  right: number;
  total: number;
  missed: LangRun["missed"];
  words: LearnWord[];
}
export type LangStart = { day: LangDay; run: LangRun | null; session: LearnSession | null };

/* ── Overview, goals, mistakes ── */

export interface LangOverview {
  /** What the app holds for this language; zero where there is nothing. */
  content: { texts: number; lessons: number; verbs: number; packs: number; dialogues: number; placement: boolean };
  /** The level found by the last placement test. */
  placed: { level: LearnLevel; date: string } | null;
  /** Monday to Sunday. */
  week: { days: { date: string; minutes: number; activities: number }[]; practised: number; minutes: number };
  goal: { days: number; minutes: number };
  streak: number;
  mistakesDue: number;
  /** Today's guided session, open or finished. */
  day: LangDay | null;
  /** What each length would hold today. */
  plans: { minutes: number; blocks: LangPlanBlock[] }[];
}
export interface LangMistake {
  id: string;
  prompt: string;
  hint: string;
  expected: string;
  given: string;
  why: string;
  from: string;
  kind: LangRunKind;
  times: number;
  due: string;
  /** Right answers since the last miss, out of four before it leaves. */
  step: number;
}
export interface LangMistakes {
  due: number;
  mistakes: LangMistake[];
  /** Words forgotten at least twice, the most forgotten first. */
  words: (LearnWord & { lapses: number })[];
}
export interface LangProgress {
  /** 26 weeks, oldest first. */
  days: { date: string; minutes: number; activities: number }[];
  practised: number;
  streak: number;
  week: LangOverview["week"];
  goal: LangOverview["goal"];
  /** 30 days, by exercise. */
  skills: { kind: LangRunKind | "cards"; answered: number; right: number }[];
  lessons: { done: number; total: number };
  texts: { done: number; total: number };
}
export interface LangTranslation {
  term: string;
  translation: string;
  sentence: string;
}
