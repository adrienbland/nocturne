// Readings: webtoons, manhwas, manhuas, mangas. What is followed, never the works themselves.

export type ReadingStatus = "reading" | "planned" | "paused" | "dropped" | "done";
export type ReadingMood = "cosy" | "thrill" | "laugh" | "tears" | "dark" | "epic";

/** How often a series comes out, from its past releases. */
export interface ReadingRhythm {
  /** Days between two chapters, usually. */
  every: number;
  /** 0 is Sunday, when most of them come the same day. */
  weekday: number | null;
  /** Local day the next one is expected; null when nothing can be said. */
  next: string | null;
  /** 0 to 1: how regular it has been. */
  sure: number;
  /** Much longer without anything than usual. */
  asleep: boolean;
}

/** What the catalogue says of a series, in short: a search result, a suggestion. */
export interface ReadingCard {
  /** The catalogue's number. */
  id: number;
  title: string;
  /** The other name the search matched. */
  aka: string | null;
  type: string | null;
  year: string | null;
  genres: string[];
  rating: number | null;
  votes: number;
  cover: boolean;
  adult: boolean;
  completed: boolean | null;
  latest: number | null;
  /** First lines of the summary. */
  about: string;
  /** Already followed: its number here. */
  mine: number | null;
  status: ReadingStatus | null;
}

export interface ReadingSeries {
  id: number;
  catalogId: number | null;
  title: string;
  type: string | null;
  year: string | null;
  genres: string[];
  cover: boolean;
  adult: boolean;
  status: ReadingStatus;
  /** Last chapter read. */
  chapter: number;
  latest: number | null;
  /** Chapters out and not read. */
  behind: number;
  /** The story is over. */
  completed: boolean;
  score: number | null;
  mood: ReadingMood | null;
  /** Where it is read: an address, `{n}` standing for the chapter. */
  link: string | null;
  /** That address for the next chapter. */
  next: string | null;
  mute: boolean;
  officialOnly: boolean;
  shelves: number[];
  addedAt: string;
  lastReadAt: string | null;
  finishedOn: string | null;
  lastRelease: { chapter: number; day: string } | null;
  rhythm: ReadingRhythm | null;
  /** The catalogue has not been read in full yet. */
  waiting: boolean;
}

export interface ReadingRelease {
  day: string;
  from: number;
  to: number;
  official: boolean;
}
export interface ReadingLog {
  id: number;
  seriesId: number;
  title: string;
  at: string;
  day: string;
  from: number;
  to: number;
  /** false: only put in its place, not read that day. */
  read: boolean;
}
export interface ReadingOfficial {
  name: string;
  url: string;
  /** The page of the series itself; otherwise a search on the publisher's site. */
  exact: boolean;
}
export interface ReadingSheet {
  card: ReadingCard;
  /** null: not followed. */
  mine: ReadingSeries | null;
  notes: string;
  description: string;
  alt: string[];
  tags: string[];
  /** "120 Chapters (Ongoing)", as the catalogue writes it. */
  state: string;
  authors: string[];
  official: ReadingOfficial[];
  related: { id: number; title: string; relation: string; mine: number | null }[];
  similar: ReadingCard[];
  releases: ReadingRelease[];
  log: ReadingLog[];
  files: ReadingFile[];
  /** Page of the catalogue, to be credited. */
  source: string | null;
}
export interface ReadingShelf {
  id: number;
  name: string;
}
export interface ReadingSettings {
  adult: boolean;
  /** Habit ticked by the first chapter of the day. */
  habit: string | null;
  /** Minutes a chapter takes. */
  minutes: number;
  /** New chapters go to the notifications. */
  notify: boolean;
}
export interface ReadingState {
  series: ReadingSeries[];
  shelves: ReadingShelf[];
  settings: ReadingSettings;
  /** Last look at the new releases. */
  checkedAt: string | null;
  /** Chapters read, day by day, the last seven. */
  week: { day: string; n: number }[];
  /** Records of the catalogue still to be fetched. */
  pending: number;
}
export interface ReadingFound {
  results: ReadingCard[];
  total: number;
  page: number;
  more: boolean;
}
export interface ReadingSuggestion {
  card: ReadingCard;
  /** Because you liked these. */
  because: string[];
  /** What it shares with them. */
  shared: string[];
}
export interface ReadingTaste {
  name: string;
  kind: "genre" | "tag";
  /** What your readings say, -1 to 1. */
  weight: number;
  /** Your hand on it: -2 never, -1 less, 0, 1 more. */
  hand: number;
}
export interface ReadingSuggestions {
  list: ReadingSuggestion[];
  tastes: ReadingTaste[];
  /** Still looking for more. */
  busy: boolean;
}
export interface ReadingStep {
  series: ReadingSeries;
  /** What to give back to undo. */
  undo: number | null;
  /** The last chapter of a finished story has just been read. */
  finished: boolean;
  rpg: import("./index.js").XpChange | null;
}
/** What was understood of an open page. */
export interface ReadingSeen {
  chapter: number | null;
  name: string | null;
  /** Known page: the progress has been written down. */
  done: ReadingStep | null;
  /** The chapter was not further than the last one read. */
  behind: boolean;
  mine: ReadingSeries[];
  found: ReadingCard[];
}
export type ReadingImportState = "waiting" | "sure" | "doubt" | "none";
export interface ReadingImportRow {
  id: number;
  title: string;
  chapter: number;
  status: ReadingStatus;
  score: number | null;
  state: ReadingImportState;
  choices: ReadingCard[];
}
export interface ReadingStats {
  chapters: number;
  minutes: number;
  days: number;
  streak: number;
  best: number;
  finished: { id: number; title: string; day: string; chapters: number; catalogId: number | null }[];
  weeks: { week: string; n: number }[];
  heat: { day: string; v: number }[];
  genres: { name: string; n: number }[];
  types: { name: string; n: number }[];
  hours: number[];
  top: { id: number; title: string; catalogId: number | null; n: number }[];
}
export interface ReadingFile {
  id: string;
  title: string;
  chapter: number | null;
  seriesId: number | null;
  pages: number;
  size: number;
  addedAt: string;
  /** Where the reading stopped: the picture, and how far down it. */
  page: number;
  offset: number;
  readAt: string | null;
}
export interface ReadingBook extends ReadingFile {
  /** Width and height of each picture. */
  sizes: [number, number][];
  /** The file of the next chapter. */
  next: string | null;
  manga: boolean;
}
