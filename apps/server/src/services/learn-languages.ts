import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type {
  LearnAnswerResult,
  LearnDirection,
  LearnExercise,
  LearnGrade,
  LearnLanguage,
  LearnLevel,
  LearnProgress,
  LearnSession,
  LearnWord,
  NewWord,
  TypingPhrases,
  WordSource,
} from "@nocturne/shared";
import { countStreak, daysBetween, localDate, localDateMinus } from "../lib/time.js";
import { compareAnswer, compareOrder, normalise } from "./learn-answer.js";
import { DE_DECK } from "./learn-deck-de.js";
import { EN_DECK } from "./learn-deck-en.js";
import { ES_DECK } from "./learn-deck-es.js";
import { addDays, KNOWN_DAYS, LEECH_LAPSES, previewIntervals, retrievability, review, type CardState } from "./learn-fsrs.js";
import { findGap } from "./learn-import.js";
import { planSession, requeue, shuffled, type Candidate, type PlannedStep } from "./learn-session.js";
import { awardXp } from "./rpg.service.js";

/** Languages: words, their two cards (to recognise, to produce), and the daily session. */

export const LEVELS: LearnLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const SESSION_XP = 30;
/** Once a day and a language, whatever was practised first: the reference is the same for all. */
export const payPractice = (db: Database.Database, l: { id: string; name: string }, today: string) =>
  awardXp(db, { stat: "arcana", deltaXp: SESSION_XP, source: "learn", label: `Séance de langue : ${l.name}`, ref: `learn-session:${l.id}:${today}` });
const DECKS: Record<string, Partial<Record<LearnLevel, string>>> = { en: EN_DECK, es: ES_DECK, de: DE_DECK };

interface LanguageRow {
  id: string;
  code: string;
  name: string;
  level: LearnLevel;
  why: string;
  minutes: number;
  new_per_day: number;
}
interface WordRow {
  id: string;
  language_id: string;
  term: string;
  translation: string;
  example: string;
  example_translation: string;
  gap: string;
  source: WordSource;
  level: LearnLevel | null;
  leech: number;
  introduced_on: string | null;
}
interface CardRow {
  word_id: string;
  direction: LearnDirection;
  stability: number;
  difficulty: number;
  due_on: string;
  last_on: string | null;
  reps: number;
  lapses: number;
}
interface SessionRow {
  id: string;
  language_id: string;
  local_date: string;
  steps_json: string;
  position: number;
  answered: number;
  correct: number;
  missed_json: string;
  finished_at: string | null;
}

/** The starter deck as words. The gap is marked with braces in the source. */
export function starterDeck(code: string): (NewWord & { gap: string; level: LearnLevel })[] {
  return Object.entries(DECKS[code] ?? {}).flatMap(([level, text]) =>
    text
      .trim()
      .split("\n")
      .map((line) => {
        const [term, translation, example, exampleTranslation] = line.split("|") as [string, string, string, string];
        return { term, translation, example: example.replace(/[{}]/g, ""), exampleTranslation, gap: /\{(.+?)\}/.exec(example)?.[1] ?? "", level: level as LearnLevel };
      }),
  );
}

/** On one line, with the signs a keyboard has. */
const typed = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]|«\s*|\s*»/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[*_`#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
const phrases = (l: string[], max: number) => [...new Set(l.map(typed))].filter((s) => s.length >= 15 && s.length <= max);

/** What there is to type beyond the built-in sentences: the decks in both languages, the user's own words, the revision cards. */
export function typingPhrases(db: Database.Database): TypingPhrases {
  const own = db.prepare("SELECT l.code, w.example, w.example_translation AS translation FROM learn_words w JOIN learn_languages l ON l.id = w.language_id").all() as { code: string; example: string; translation: string }[];
  const decks = Object.keys(DECKS).flatMap((c) => starterDeck(c));
  const cards = db.prepare("SELECT front, back FROM flashcards").all() as { front: string; back: string }[];
  return {
    fr: phrases([...decks.map((w) => w.exampleTranslation ?? ""), ...own.map((w) => w.translation)], 200),
    en: phrases([...starterDeck("en").map((w) => w.example ?? ""), ...own.filter((w) => w.code === "en").map((w) => w.example)], 200),
    cards: phrases(cards.map((c) => (/[?:]\s*$/.test(c.front) ? `${c.front} ${c.back}` : `${c.front} : ${c.back}`)), 260),
  };
}

export class LearnError extends Error {
  constructor(
    readonly status: 400 | 404 | 409 | 504,
    message: string,
  ) {
    super(message);
  }
}

const toCard = (r: CardRow): CardState => ({ stability: r.stability, difficulty: r.difficulty, dueOn: r.due_on, lastOn: r.last_on, reps: r.reps, lapses: r.lapses });

export class Languages {
  constructor(private db: Database.Database) {}

  private row(id: string): LanguageRow {
    const l = this.db.prepare("SELECT * FROM learn_languages WHERE id = ?").get(id) as LanguageRow | undefined;
    if (!l) throw new LearnError(404, "Langue introuvable.");
    return l;
  }
  private count(sql: string, ...args: unknown[]) {
    return (this.db.prepare(sql).get(...args) as { n: number }).n;
  }

  /** New words still allowed today, whatever is left in the deck. */
  private freshLeft(l: LanguageRow, today: string) {
    return Math.max(0, l.new_per_day - this.count("SELECT COUNT(*) n FROM learn_words WHERE language_id = ? AND introduced_on = ?", l.id, today));
  }

  get(id: string, today = localDate()): LearnLanguage {
    const l = this.row(id);
    const waiting = this.count("SELECT COUNT(*) n FROM learn_words WHERE language_id = ? AND introduced_on IS NULL", id);
    return {
      id: l.id,
      code: l.code,
      name: l.name,
      level: l.level,
      why: l.why,
      minutes: l.minutes,
      newPerDay: l.new_per_day,
      due: this.count(
        "SELECT COUNT(DISTINCT c.word_id) n FROM learn_cards c JOIN learn_words w ON w.id = c.word_id WHERE w.language_id = ? AND w.leech = 0 AND c.due_on <= ?",
        id,
        today,
      ),
      fresh: Math.min(waiting, this.freshLeft(l, today)),
      words: this.count("SELECT COUNT(*) n FROM learn_words WHERE language_id = ?", id),
      known: this.count(
        "SELECT COUNT(*) n FROM learn_cards c JOIN learn_words w ON w.id = c.word_id WHERE w.language_id = ? AND c.direction = 'recognise' AND c.stability >= ?",
        id,
        KNOWN_DAYS,
      ),
      leeches: this.count("SELECT COUNT(*) n FROM learn_words WHERE language_id = ? AND leech = 1", id),
      doneToday: this.count("SELECT COUNT(*) n FROM learn_sessions WHERE language_id = ? AND local_date = ? AND finished_at IS NOT NULL", id, today) > 0 || this.count("SELECT COUNT(*) n FROM lang_runs WHERE language_id = ? AND local_date = ? AND finished_at IS NOT NULL", id, today) > 0,
      openSession: this.openSession(id, today)?.id ?? null,
    };
  }

  list(today = localDate()): LearnLanguage[] {
    return (this.db.prepare("SELECT id FROM learn_languages ORDER BY created_at, rowid").all() as { id: string }[]).map((r) => this.get(r.id, today));
  }

  create(o: { code: string; name: string; level: LearnLevel; why?: string; minutes: number; newPerDay: number; starter?: boolean }): LearnLanguage {
    if (this.db.prepare("SELECT 1 FROM learn_languages WHERE name = ? COLLATE NOCASE").get(o.name)) throw new LearnError(409, "Cette langue est déjà dans ta liste.");
    const id = randomUUID();
    this.db.transaction(() => {
      this.db
        .prepare("INSERT INTO learn_languages (id, code, name, level, why, minutes, new_per_day, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, o.code, o.name, o.level, o.why ?? "", o.minutes, o.newPerDay, new Date().toISOString());
      if (o.starter ?? true) this.add(id, starterDeck(o.code), "starter");
    })();
    return this.get(id);
  }

  update(id: string, p: Partial<{ level: LearnLevel; why: string; minutes: number; newPerDay: number }>): LearnLanguage {
    const l = this.row(id);
    this.db
      .prepare("UPDATE learn_languages SET level = ?, why = ?, minutes = ?, new_per_day = ? WHERE id = ?")
      .run(p.level ?? l.level, p.why ?? l.why, p.minutes ?? l.minutes, p.newPerDay ?? l.new_per_day, id);
    return this.get(id);
  }

  remove(id: string) {
    this.row(id);
    this.db.prepare("DELETE FROM learn_languages WHERE id = ?").run(id);
  }

  /* ── Words ── */

  add(languageId: string, words: (NewWord & { gap?: string; level?: LearnLevel })[], source: WordSource): { added: number; duplicates: number } {
    this.row(languageId);
    const put = this.db.prepare(
      `INSERT INTO learn_words (id, language_id, term, translation, example, example_translation, gap, source, level, rank, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    );
    const from = this.count("SELECT COALESCE(MAX(rank), 0) n FROM learn_words WHERE language_id = ?", languageId);
    const now = new Date().toISOString();
    let added = 0;
    this.db.transaction(() => {
      words.forEach((w, i) => {
        const example = w.example?.trim() ?? "";
        const gap = w.gap ?? findGap(w.term, example);
        added += put.run(randomUUID(), languageId, w.term.trim(), w.translation.trim(), example, w.exampleTranslation?.trim() ?? "", gap, source, w.level ?? null, from + i + 1, now).changes;
      });
    })();
    return { added, duplicates: words.length - added };
  }

  /** Those of the list already in the deck. */
  duplicates(languageId: string, words: NewWord[]): number {
    const has = this.db.prepare("SELECT 1 FROM learn_words WHERE language_id = ? AND term = ? COLLATE NOCASE");
    return words.filter((w) => has.get(languageId, w.term.trim())).length;
  }

  private word(r: WordRow): LearnWord {
    const cards = this.db.prepare("SELECT * FROM learn_cards WHERE word_id = ?").all(r.id) as CardRow[];
    const recognise = cards.find((c) => c.direction === "recognise");
    return {
      id: r.id,
      term: r.term,
      translation: r.translation,
      example: r.example,
      exampleTranslation: r.example_translation,
      gap: r.gap,
      source: r.source,
      level: r.level,
      fresh: !cards.length,
      known: (recognise?.stability ?? 0) >= KNOWN_DAYS,
      leech: !!r.leech,
      due: cards.map((c) => c.due_on).sort()[0] ?? null,
    };
  }
  private wordRow(id: string): WordRow {
    const w = this.db.prepare("SELECT * FROM learn_words WHERE id = ?").get(id) as WordRow | undefined;
    if (!w) throw new LearnError(404, "Mot introuvable.");
    return w;
  }

  words(languageId: string, o: { q?: string; filter?: "all" | "fresh" | "learning" | "leech"; offset?: number; limit?: number } = {}): { total: number; words: LearnWord[] } {
    this.row(languageId);
    const where =
      "language_id = @id AND (@q = '' OR instr(lower(term), @q) OR instr(lower(translation), @q)) AND " +
      ({ all: "1", fresh: "introduced_on IS NULL", learning: "introduced_on IS NOT NULL", leech: "leech = 1" } as const)[o.filter ?? "all"];
    const args = { id: languageId, q: (o.q ?? "").trim().toLowerCase() };
    const rows = this.db
      .prepare(`SELECT * FROM learn_words WHERE ${where} ORDER BY introduced_on IS NULL, introduced_on DESC, rank LIMIT @limit OFFSET @offset`)
      .all({ ...args, limit: Math.min(200, o.limit ?? 60), offset: o.offset ?? 0 }) as WordRow[];
    const total = (this.db.prepare(`SELECT COUNT(*) n FROM learn_words WHERE ${where}`).get(args) as { n: number }).n;
    return { total, words: rows.map((r) => this.word(r)) };
  }

  /** Forgotten twice or more, the most forgotten first. */
  hardWords(languageId: string): (LearnWord & { lapses: number })[] {
    return (
      this.db
        .prepare(
          `SELECT w.*, SUM(c.lapses) lapses FROM learn_words w JOIN learn_cards c ON c.word_id = w.id
           WHERE w.language_id = ? GROUP BY w.id HAVING SUM(c.lapses) >= 2 OR w.leech = 1 ORDER BY w.leech DESC, lapses DESC, w.term LIMIT 60`,
        )
        .all(languageId) as (WordRow & { lapses: number })[]
    ).map((r) => ({ ...this.word(r), lapses: r.lapses }));
  }

  updateWord(id: string, p: Partial<NewWord> & { resume?: boolean }): LearnWord {
    const w = this.wordRow(id);
    const term = p.term?.trim() ?? w.term;
    if (this.db.prepare("SELECT 1 FROM learn_words WHERE language_id = ? AND term = ? COLLATE NOCASE AND id <> ?").get(w.language_id, term, id))
      throw new LearnError(409, "Ce mot est déjà dans le paquet.");
    const example = p.example?.trim() ?? w.example;
    const gap = term !== w.term || example !== w.example ? findGap(term, example) : w.gap;
    this.db.transaction(() => {
      this.db
        .prepare("UPDATE learn_words SET term = ?, translation = ?, example = ?, example_translation = ?, gap = ?, leech = ? WHERE id = ?")
        .run(term, p.translation?.trim() ?? w.translation, example, p.exampleTranslation?.trim() ?? w.example_translation, gap, p.resume ? 0 : w.leech, id);
      if (p.resume) this.db.prepare("UPDATE learn_cards SET lapses = 0, due_on = MIN(due_on, ?) WHERE word_id = ?").run(localDate(), id);
    })();
    return this.word(this.wordRow(id));
  }

  removeWord(id: string) {
    this.wordRow(id);
    this.db.prepare("DELETE FROM learn_words WHERE id = ?").run(id);
  }

  /* ── The daily session ── */

  private openSession(languageId: string, today: string) {
    return this.db
      .prepare("SELECT * FROM learn_sessions WHERE language_id = ? AND local_date = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1")
      .get(languageId, today) as SessionRow | undefined;
  }

  private candidate(w: WordRow, direction: LearnDirection, recall: number): Candidate {
    return { wordId: w.id, direction, recall, hasGap: !!w.gap, exampleWords: !w.example_translation ? 0 : w.example.split(/\s+/).filter(Boolean).length };
  }

  /** Starts today's session, or gives back the one that was left. `extra`: more new words than the daily limit; `minutes`: another length than the usual one. */
  start(languageId: string, o: { listening?: boolean; extra?: number; minutes?: number; today?: string } = {}): LearnSession {
    const today = o.today ?? localDate();
    const l = this.row(languageId);
    const open = this.openSession(languageId, today);
    if (open) return this.session(open);
    const due = (
      this.db
        .prepare(
          `SELECT c.*, w.* FROM learn_cards c JOIN learn_words w ON w.id = c.word_id
           WHERE w.language_id = ? AND w.leech = 0 AND c.due_on <= ? ORDER BY c.due_on LIMIT 400`,
        )
        .all(languageId, today) as (CardRow & WordRow)[]
    ).map((r) => this.candidate(r, r.direction, r.last_on ? retrievability(daysBetween(r.last_on, today), r.stability) : 0));
    // The student's own words first, then the starter deck from the level nearest to theirs.
    const at = LEVELS.indexOf(l.level);
    const fresh = (this.db.prepare("SELECT * FROM learn_words WHERE language_id = ? AND introduced_on IS NULL ORDER BY rank").all(languageId) as WordRow[])
      .map((w) => ({ w, far: w.source === "starter" ? 1 + Math.abs(LEVELS.indexOf(w.level ?? l.level) - at) : 0 }))
      .sort((a, b) => a.far - b.far)
      .slice(0, this.freshLeft(l, today) + (o.extra ?? 0))
      .map(({ w }) => this.candidate(w, "recognise", 0));
    const steps = planSession(due, fresh, o.minutes ?? l.minutes, { listening: o.listening });
    if (!steps.length) throw new LearnError(409, "Rien à revoir aujourd'hui.");
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO learn_sessions (id, language_id, local_date, steps_json, started_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, languageId, today, JSON.stringify(steps), new Date().toISOString());
    return this.session(this.sessionRow(id));
  }

  private sessionRow(id: string): SessionRow {
    const s = this.db.prepare("SELECT * FROM learn_sessions WHERE id = ?").get(id) as SessionRow | undefined;
    if (!s) throw new LearnError(404, "Séance introuvable.");
    return s;
  }
  private card(wordId: string, direction: LearnDirection, today: string): CardState {
    const c = this.db.prepare("SELECT * FROM learn_cards WHERE word_id = ? AND direction = ?").get(wordId, direction) as CardRow | undefined;
    return c ? toCard(c) : { stability: 0, difficulty: 0, dueOn: today, lastOn: null, reps: 0, lapses: 0 };
  }

  /** The step to answer; words deleted meanwhile are passed over. */
  private session(s: SessionRow): LearnSession {
    const steps = JSON.parse(s.steps_json) as PlannedStep[];
    let position = s.position;
    const find = this.db.prepare("SELECT * FROM learn_words WHERE id = ?");
    while (position < steps.length && !find.get(steps[position]!.wordId)) position++;
    const p = steps[position];
    const word = p && this.word(find.get(p.wordId) as WordRow);
    return {
      id: s.id,
      languageId: s.language_id,
      date: s.local_date,
      position,
      total: steps.length,
      answered: s.answered,
      right: s.correct,
      finished: !!s.finished_at,
      step:
        p && word && !s.finished_at
          ? {
              position,
              kind: p.kind,
              direction: p.direction,
              isNew: !!p.isNew,
              practice: !!p.practice,
              again: !!p.again,
              word,
              ...(p.kind === "order" ? { tokens: shuffled(word.example) } : {}),
              intervals: previewIntervals(this.card(p.wordId, p.direction, s.local_date), s.local_date),
            }
          : null,
      missed: (JSON.parse(s.missed_json) as string[]).flatMap((id) => {
        const w = find.get(id) as WordRow | undefined;
        return w ? [this.word(w)] : [];
      }),
    };
  }
  getSession(id: string): LearnSession {
    return this.session(this.sessionRow(id));
  }

  /** The current step, or 409 when the page is behind (two tabs, a double click). */
  private current(id: string, position: number) {
    const row = this.sessionRow(id);
    const session = this.session(row);
    if (!session.step || session.position !== position) throw new LearnError(409, "Cette question a déjà sa réponse.");
    return { row, session, step: session.step };
  }

  check(id: string, position: number, answer: string) {
    const { row, step } = this.current(id, position);
    const w = step.word;
    if (step.kind === "order") return compareOrder(answer, w.example);
    const code = this.row(row.language_id).code;
    const expected = step.kind === "cloze" && w.gap ? w.gap : w.term;
    const others = new Set(
      (this.db.prepare("SELECT term FROM learn_words WHERE language_id = ? AND id <> ?").all(row.language_id, w.id) as { term: string }[]).map((x) => normalise(x.term)),
    );
    return compareAnswer(answer, expected, code, (n) => others.has(n));
  }

  /** Records a grade, moves the card's next review, and goes to the next step. */
  answer(id: string, o: { position: number; grade: LearnGrade; as?: LearnExercise }): LearnAnswerResult & { language: string } {
    return this.db.transaction(() => {
      const { row, step } = this.current(id, o.position);
      const today = row.local_date;
      let steps = JSON.parse(row.steps_json) as PlannedStep[];
      const missed = new Set(JSON.parse(row.missed_json) as string[]);
      const l = this.row(row.language_id);
      if (!step.practice) this.grade(l.id, step.word.id, step.direction, o.as ?? step.kind, o.grade, today);
      if (o.grade === 1) {
        missed.add(step.word.id);
        steps = requeue(steps, o.position);
      }
      const position = o.position + 1;
      const done = position >= steps.length;
      this.db
        .prepare("UPDATE learn_sessions SET steps_json = ?, position = ?, answered = answered + 1, correct = correct + ?, missed_json = ?, finished_at = ? WHERE id = ?")
        .run(JSON.stringify(steps), position, o.grade > 1 ? 1 : 0, JSON.stringify([...missed]), done ? new Date().toISOString() : null, id);
      const rpg = done ? payPractice(this.db, l, today) : null;
      return { session: this.session(this.sessionRow(id)), rpg, language: l.name };
    })();
  }

  private grade(languageId: string, wordId: string, direction: LearnDirection, exercise: LearnExercise, grade: LearnGrade, today: string) {
    const before = this.card(wordId, direction, today);
    const after = review(before, grade, today);
    const put = this.db.prepare(
      `INSERT INTO learn_cards (word_id, direction, stability, difficulty, due_on, last_on, reps, lapses) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (word_id, direction) DO UPDATE SET stability = excluded.stability, difficulty = excluded.difficulty, due_on = excluded.due_on,
         last_on = excluded.last_on, reps = excluded.reps, lapses = excluded.lapses`,
    );
    put.run(wordId, direction, after.stability, after.difficulty, after.dueOn, today, after.reps, after.lapses);
    this.db.prepare("UPDATE learn_words SET introduced_on = COALESCE(introduced_on, ?), leech = CASE WHEN ? THEN 1 ELSE leech END WHERE id = ?").run(
      today,
      after.lapses > before.lapses && after.lapses >= LEECH_LAPSES ? 1 : 0,
      wordId,
    );
    const tomorrow = addDays(today, 1);
    // Recognised a day or more later: time to learn it the other way.
    if (direction === "recognise" && grade > 1 && after.elapsed >= 1)
      this.db.prepare("INSERT INTO learn_cards (word_id, direction, due_on) VALUES (?, 'produce', ?) ON CONFLICT DO NOTHING").run(wordId, tomorrow);
    // The other card of the word waits for another day: the answer has just been seen.
    this.db.prepare("UPDATE learn_cards SET due_on = ? WHERE word_id = ? AND direction <> ? AND due_on <= ?").run(tomorrow, wordId, direction, today);
    this.db
      .prepare("INSERT INTO learn_reviews (language_id, word_id, direction, exercise, grade, elapsed_days, at, local_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(languageId, wordId, direction, exercise, grade, before.lastOn ? after.elapsed : 0, new Date().toISOString(), today);
  }

  /* ── Progress ── */

  progress(id: string, now = new Date()): LearnProgress {
    this.row(id);
    const today = localDate(now);
    const from = localDateMinus(181, now);
    const per = new Map(
      (
        this.db.prepare("SELECT local_date d, COUNT(*) n FROM learn_reviews WHERE language_id = ? AND local_date >= ? GROUP BY local_date").all(id, from) as {
          d: string;
          n: number;
        }[]
      ).map((r) => [r.d, r.n]),
    );
    const kept = this.db
      .prepare("SELECT COUNT(*) n, COALESCE(SUM(grade > 1), 0) ok FROM learn_reviews WHERE language_id = ? AND elapsed_days >= 1 AND local_date >= ?")
      .get(id, localDateMinus(29, now)) as { n: number; ok: number };
    const due = this.db
      .prepare("SELECT MAX(c.due_on, ?) d, COUNT(*) n FROM learn_cards c JOIN learn_words w ON w.id = c.word_id WHERE w.language_id = ? AND w.leech = 0 AND c.due_on <= ? GROUP BY d")
      .all(today, id, addDays(today, 13)) as { d: string; n: number }[];
    const l = this.get(id, today);
    const fresh = this.count("SELECT COUNT(*) n FROM learn_words WHERE language_id = ? AND introduced_on IS NULL", id);
    return {
      days: Array.from({ length: 182 }, (_, i) => localDateMinus(181 - i, now)).map((date) => ({ date, reviews: per.get(date) ?? 0 })),
      practised: per.size,
      streak: countStreak(new Set(per.keys()), now),
      retention: kept.n ? kept.ok / kept.n : null,
      reviews30: kept.n,
      words: { fresh, known: l.known, learning: l.words - fresh - l.known },
      forecast: Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((date) => ({ date, count: due.find((x) => x.d === date)?.n ?? 0 })),
      leeches: this.words(id, { filter: "leech" }).words,
    };
  }
}
