import type { LabJobId, LabSourceId } from "./lab.js";

// The models page: ready-made ideas, small models trained on the processor, care of the examples,
// the queue, and what the models at work really brought.

export type LabFamily = "money" | "school" | "code" | "server" | "notes" | "words";
/** Where the result works once trained. "watch": it looks by itself and tells; "here": on the "Au travail" page and through the API. */
export type LabPlace = "budget" | "git" | "captures" | "alerts" | "here" | "watch" | "search";
export type LabSmallKind = "class" | "forecast" | "odd" | "search" | "guess";
export interface LabRecipe {
  id: string;
  /** A fine-tuned text model on the card, or a small one on the processor. */
  kind: "lora" | LabSmallKind;
  family: LabFamily;
  place: LabPlace;
  job: LabJobId | null;
  source: LabSourceId | null;
  /** 1 easy, 3 hard: how likely a good result is at the first try. */
  level: 1 | 2 | 3;
  /** Starting model advised, for the card. */
  base: string | null;
  /** Its examples are written by a program, not taken from the person's own work. */
  made: boolean;
  /** Reads code, notes or logs: the admin mode must be open. */
  admin: boolean;
  /** What is really there now; null when nobody counted yet. */
  ready: number | null;
  need: number;
  estimate: { seconds: number; heat: number | null; steps: number; measured: boolean } | null;
  dataset: { id: string; rows: number } | null;
  line: { id: string; name: string; score: number | null; working: boolean } | null;
  small: { id: string; score: number | null; working: boolean } | null;
  /** What can be chosen first: a container, a disk. */
  options: { id: string; label: string }[];
}
/** POST /api/lab/recipes/:id/prepare */
export interface LabPrepared {
  dataset?: string;
  added?: number;
  small?: string;
  settings?: { base: string; steps: number; lr: number; rank: number };
}

/* ── Small models ── */

/** Who else takes the exam of a small model. */
export type LabSmallRival = "model" | "frequent" | "nearest" | "rule" | "last" | "yesterday" | "line" | "median" | "words" | "bm25" | "mix";
export interface LabSmallScore {
  who: LabSmallRival;
  /** Right answers (0 to 1), or an error in the unit of the report. */
  value: number;
}
export interface LabForecastReport {
  kind: "forecast";
  unit: string;
  /** Seconds between two points. */
  step: number;
  points: [number, number][];
  /** What it had said beforehand, on the days kept apart. */
  said: [number, number][];
  /** When, value, low, high: eight times out of ten between the two. */
  ahead: [number, number, number, number][];
  scores: LabSmallScore[];
  chosen: LabSmallRival;
  /** The ceiling, when there is one. */
  limit: number | null;
  reach: number | null;
  /** Change a day, over the recent past. */
  slope: number;
  /** Usual value by hour of the day, or null when less than a day is known. */
  hours: number[] | null;
  /** Share of the held-out points that fell inside the band. */
  inside: number;
}
export interface LabClassReport {
  kind: "class";
  labels: string[];
  /** Rows: the right answer; columns: what it said. */
  matrix: number[][];
  total: number;
  scores: LabSmallScore[];
  /** When it says it is this sure, how often it is right. */
  bins: { sure: number; right: number; n: number }[];
  /** Score by number of examples: is it worth adding more? */
  curve: { rows: number; score: number }[];
  words: { label: string; words: [string, number][] }[];
  wrong: { prompt: string; expected: string; said: string; sure: number }[];
}
export interface LabOddReport {
  kind: "odd";
  unit: string;
  /** When, how strange (0 to 1), and whether it passes the line. */
  points: [number, number, 0 | 1][];
  line: number;
  /** The same points laid flat, near when alike. */
  map: [number, number, 0 | 1][];
  /** Invented breakdowns found, and quiet moments taken for one. */
  exam: { who: LabSmallRival; found: number; alarms: number }[];
  odd: { at: number; title: string; why: string; score: number }[];
  total: number;
  groups: number;
}
export interface LabSearchReport {
  kind: "search";
  notes: number;
  words: number;
  dims: number;
  /** The note found first, and among the first five, from its title alone. */
  exam: { who: LabSmallRival; first: number; five: number }[];
  total: number;
  map: { x: number; y: number; title: string; group: number }[];
  groups: string[];
}
export interface LabGuessReport {
  kind: "guess";
  unit: string;
  scores: LabSmallScore[];
  points: [number, number][];
  words: [string, number][];
  total: number;
}
export type LabReport = LabForecastReport | LabClassReport | LabOddReport | LabSearchReport | LabGuessReport;
export interface LabSmall {
  id: string;
  recipe: string;
  kind: LabSmallKind;
  name: string;
  datasetId: string | null;
  option: string | null;
  at: string;
  rows: number;
  /** 0 to 1, the higher the better, and the best simple method on the same exam. */
  score: number;
  rival: { who: LabSmallRival; score: number } | null;
  /** Looks by itself and tells. */
  watch: boolean;
  /** Milliseconds the training took. */
  ms: number;
  job: LabJobId | null;
  /** Examples changed since it learned. */
  fresh: number;
  history: { at: string; rows: number; score: number; rival: number | null }[];
}
export interface LabSmallFull extends LabSmall {
  report: LabReport;
}
/** POST /api/lab/small/:id/try */
export interface LabTried {
  /** For labels: the most likely ones. */
  labels?: { label: string; p: number }[];
  /** The words that weighed, and how much. */
  because?: [string, number][];
  /** For a guess. */
  value?: number;
  low?: number;
  high?: number;
  /** For a search. */
  found?: { title: string; folder: string; text: string; score: number }[];
}

/* ── Care of the examples ── */

export type LabFlaw = "twin" | "clash" | "leak" | "long" | "empty" | "private" | "doubt";
export interface LabFlawed {
  id: number;
  flaw: LabFlaw;
  prompt: string;
  answer: string;
  /** The other row, what was found, or what the others would have said. */
  other: string | null;
  otherId: number | null;
}
export interface LabQuality {
  /** 0 to 100, with what weighs on it. */
  mark: number;
  rows: number;
  counts: Record<LabFlaw, number>;
  flawed: LabFlawed[];
  /** Answers and how often, when they are labels. */
  answers: { answer: string; n: number }[] | null;
  /** Length of the examples, in tokens: how many in each range of 64. */
  lengths: number[];
  checked: number;
  tooFew: string[];
}

/* ── The queue and the nights ── */

export interface LabNight {
  from: number;
  to: number;
  /** Trains even while the server saves energy. */
  eco: boolean;
  /** °C: it does not start above. */
  cool: number;
}
export interface LabWaiting {
  id: string;
  name: string;
  rows: number;
  steps: number;
  base: string;
  /** As soon as the card is free, or at night only. */
  when: "next" | "night";
  at: string;
  error: string | null;
}
export interface LabQueue {
  waiting: LabWaiting[];
  night: LabNight;
  /** Why nothing starts right now; null when something could. */
  why: "day" | "busy" | "hot" | "eco" | "tools" | null;
}

/* ── What it brought ── */

export interface LabUse {
  job: LabJobId;
  /** Oldest first, one a week. */
  weeks: { from: string; kept: number; corrected: number; dismissed: number; silent: number }[];
  /** Estimated from what was kept, minus the time spent correcting. */
  minutes: number;
  /** Seconds counted for one kept proposal, and lost on one to correct. */
  each: { won: number; lost: number };
}
