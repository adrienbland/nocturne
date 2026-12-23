import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type {
  LangAnswerResult,
  LangCheck,
  LangDay,
  LangDayBlock,
  LangDaySummary,
  LangGloss,
  LangItem,
  LangLesson,
  LangLessonInfo,
  LangMistakes,
  LangOverview,
  LangPack,
  LangPlanBlock,
  LangProgress,
  LangRun,
  LangRunKind,
  LangStart,
  LangText,
  LangTextInfo,
  LearnLanguage,
  LearnLevel,
} from "@nocturne/shared";
import { countStreak, localDate, localDateMinus } from "../lib/time.js";
import { checkItem, type Item } from "./lang-check.js";
import { annotate, dialogues, dictable, lessons, ownWords, packs, packWords, placement, texts, verbItem } from "./lang-content.js";
import { DAY_LENGTHS, nextUp, placementStep, PLACEMENT_MAX, planDay } from "./lang-plan.js";
import { VERBS } from "./lang-verbs.js";
import { addDays } from "./learn-fsrs.js";
import { LearnError, LEVELS, payPractice, starterDeck, type Languages } from "./learn-languages.js";
import { shuffled } from "./learn-session.js";

/** Everything beside the cards: exercises, the guided session, mistakes that come back, goals. */

type Kept = Item & { again?: boolean };
interface Answered {
  given: string;
  right: boolean;
}
interface RunRow {
  id: string;
  language_id: string;
  kind: LangRunKind;
  ref: string;
  title: string;
  items_json: string;
  answers_json: string;
  position: number;
  correct: number;
  level: LearnLevel | null;
  seconds: number;
  touched_at: string;
  local_date: string;
  finished_at: string | null;
}
interface DayRow {
  id: string;
  language_id: string;
  local_date: string;
  minutes: number;
  blocks_json: string;
  finished_at: string | null;
}
type KeptBlock = LangPlanBlock & { target?: string; skipped?: boolean };
interface MistakeRow {
  id: string;
  language_id: string;
  item_key: string;
  item_json: string;
  kind: LangRunKind;
  given: string;
  times: number;
  step: number;
  due_on: string;
  missed_on: string;
}
export interface RunOptions {
  kind: Exclude<LangRunKind, "talk">;
  ref?: string;
  count?: number;
  tenses?: string[];
  /** Seconds spent reading the lesson or the text before the questions. */
  spent?: number;
  today?: string;
}

/** Days before a mistake is asked again, after each right answer; then it leaves the book. */
export const MISTAKE_DAYS = [1, 3, 7, 16];
const DONE = 0.8;
/** A long silence between two answers is a pause, not work. */
const MAX_GAP = 90;
/** Missed once, asked again at the end. */
const ASK_AGAIN: LangRunKind[] = ["grammar", "verbs", "mistakes"];
const KEEPS_MISTAKES: LangRunKind[] = ["grammar", "verbs", "mistakes", "dictation", "dialogue"];
const mix = <T>(l: T[]): T[] => {
  const out = [...l];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};
const near = (level: LearnLevel, to: LearnLevel) => Math.abs(LEVELS.indexOf(level) - LEVELS.indexOf(to));

export class Practice {
  constructor(
    private db: Database.Database,
    private langs: Languages,
  ) {}

  private all<T>(sql: string, ...args: unknown[]) {
    return this.db.prepare(sql).all(...args) as T[];
  }
  private one<T>(sql: string, ...args: unknown[]) {
    return this.db.prepare(sql).get(...args) as T | undefined;
  }

  /* ── Reading ── */

  /** Best score and last day of each lesson, text or dialogue. */
  private scores(languageId: string, kind: LangRunKind) {
    const out = new Map<string, { best: number; at: string }>();
    for (const r of this.all<{ ref: string; correct: number; answers_json: string; items_json: string; finished_at: string }>(
      "SELECT ref, correct, answers_json, items_json, finished_at FROM lang_runs WHERE language_id = ? AND kind = ? AND finished_at IS NOT NULL ORDER BY finished_at",
      languageId,
      kind,
    )) {
      const scored = (JSON.parse(r.items_json) as Kept[]).filter((i) => !i.again).length;
      const share = scored ? r.correct / scored : 1;
      out.set(r.ref, { best: Math.max(share, out.get(r.ref)?.best ?? 0), at: r.finished_at });
    }
    return out;
  }
  private ownTexts(languageId: string) {
    return this.all<{ id: string; title: string; body: string }>("SELECT id, title, body FROM lang_texts WHERE language_id = ? ORDER BY created_at DESC", languageId);
  }

  texts(languageId: string): LangTextInfo[] {
    const l = this.langs.get(languageId);
    const scores = this.scores(languageId, "reading");
    const size = (s: string) => s.split(/\s+/).filter(Boolean).length;
    return [
      ...this.ownTexts(languageId).map((t) => ({ id: t.id, title: t.title, french: "", level: null, words: size(t.body), own: true, best: scores.get(t.id)?.best ?? null })),
      ...texts(l.code).map((t) => ({
        id: t.id,
        title: t.title,
        french: t.french,
        level: t.level,
        words: size(t.paragraphs.flat().map((s) => s.text).join(" ")),
        own: false,
        best: scores.get(t.id)?.best ?? null,
      })),
    ];
  }

  text(languageId: string, id: string): LangText {
    const l = this.langs.get(languageId);
    const info = this.texts(languageId).find((t) => t.id === id);
    if (!info) throw new LearnError(404, "Texte introuvable.");
    const built = texts(l.code).find((t) => t.id === id);
    const own = ownWords(l.code, this.all("SELECT term, translation, gap FROM learn_words WHERE language_id = ? AND source <> 'starter'", languageId));
    const glosses: LangGloss[] = [];
    const paragraphs = built?.paragraphs ?? ownParagraphs(this.ownTexts(languageId).find((t) => t.id === id)!.body);
    return {
      ...info,
      paragraphs: paragraphs.map((p) => p.map((s) => annotate(l.code, s, glosses, built?.glosses ?? [], built ? undefined : own))),
      glosses,
      questions: built ? built.items.length : clozes(l.code, id, info.title, paragraphs.flat()).length,
    };
  }

  addText(languageId: string, title: string, body: string): LangTextInfo {
    this.langs.get(languageId);
    const id = randomUUID();
    const clean = body.replace(/\r\n?/g, "\n").trim();
    const name = title.trim() || clean.split(/\s+/).slice(0, 6).join(" ").slice(0, 80);
    this.db.prepare("INSERT INTO lang_texts (id, language_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)").run(id, languageId, name, clean, new Date().toISOString());
    return this.texts(languageId).find((t) => t.id === id)!;
  }
  removeText(languageId: string, id: string) {
    if (!this.db.prepare("DELETE FROM lang_texts WHERE language_id = ? AND id = ?").run(languageId, id).changes) throw new LearnError(404, "Texte introuvable.");
  }

  /* ── Grammar, verbs, packs, role plays ── */

  lessons(languageId: string): LangLessonInfo[] {
    const scores = this.scores(languageId, "grammar");
    return lessons(this.langs.get(languageId).code).map((x) => ({ id: x.id, level: x.level, title: x.title, lead: x.lead, exercises: x.items.length, best: scores.get(x.id)?.best ?? null }));
  }
  lesson(languageId: string, id: string): LangLesson {
    const info = this.lessons(languageId).find((x) => x.id === id);
    if (!info) throw new LearnError(404, "Leçon introuvable.");
    return { ...info, body: lessons(this.langs.get(languageId).code).find((x) => x.id === id)!.body };
  }
  verbs(languageId: string) {
    return VERBS[this.langs.get(languageId).code] ?? [];
  }
  dialogues(languageId: string) {
    const scores = this.scores(languageId, "dialogue");
    return dialogues(this.langs.get(languageId).code).map(({ items: _, ...d }) => ({ ...d, best: scores.get(d.id)?.best ?? null }));
  }
  packs(languageId: string): LangPack[] {
    const has = this.db.prepare("SELECT 1 FROM learn_words WHERE language_id = ? AND term = ? COLLATE NOCASE");
    return packs(this.langs.get(languageId).code).map((p) => {
      const words = packWords(p.id)!;
      return { id: p.id, title: p.title, lead: p.lead, level: p.level, words: words.length, have: words.filter((w) => has.get(languageId, w.term)).length };
    });
  }
  addPack(languageId: string, id: string) {
    const l = this.langs.get(languageId);
    const words = packs(l.code).some((p) => p.id === id) ? packWords(id) : null;
    if (!words) throw new LearnError(404, "Paquet introuvable.");
    return this.langs.add(languageId, words, "import");
  }

  /* ── Exercises ── */

  private build(l: LearnLanguage, o: RunOptions, today: string): { items: Kept[]; title: string } {
    const ref = o.ref ?? "";
    const vary = (i: Item): Item => (i.options ? { ...i, options: mix(i.options) } : i);
    if (o.kind === "grammar") {
      const x = lessons(l.code).find((y) => y.id === ref);
      if (!x) throw new LearnError(404, "Leçon introuvable.");
      return { title: x.title, items: mix(x.items).map(vary) };
    }
    if (o.kind === "reading") {
      const built = texts(l.code).find((t) => t.id === ref);
      if (built) return { title: built.title, items: built.items.map(vary) };
      const own = this.ownTexts(l.id).find((t) => t.id === ref);
      if (!own) throw new LearnError(404, "Texte introuvable.");
      const items = clozes(l.code, own.id, own.title, ownParagraphs(own.body).flat());
      if (!items.length) throw new LearnError(409, "Ce texte est trop court pour en tirer des questions.");
      return { title: own.title, items: items.map(vary) };
    }
    if (o.kind === "dialogue") {
      const d = dialogues(l.code).find((x) => x.id === ref);
      if (!d) throw new LearnError(404, "Dialogue introuvable.");
      return { title: d.title, items: d.items };
    }
    if (o.kind === "verbs") {
      const all = VERBS[l.code] ?? [];
      const level = LEVELS.indexOf(l.level);
      const wanted = (id: string, at: LearnLevel) => (o.tenses?.length ? o.tenses.includes(id) : LEVELS.indexOf(at) <= Math.max(level, l.code === "en" ? 1 : 0));
      const pool = all.flatMap((v, i) => v.tenses.filter((t) => wanted(t.id, t.level)).flatMap((t) => t.forms.map((_, p) => [i, t.id, p] as const)));
      // One form a verb: twelve questions, twelve verbs.
      const seen = new Set<number>();
      const items: Item[] = [];
      for (const [v, t, p] of mix(pool)) {
        if (seen.has(v) || items.length >= (o.count ?? 12)) continue;
        seen.add(v);
        items.push(verbItem(l.code, v, t, p)!);
      }
      if (!items.length) throw new LearnError(409, "Pas de conjugaison pour cette langue.");
      return { title: "", items };
    }
    if (o.kind === "dictation") {
      const items = this.dictations(l, ref).slice(0, o.count ?? 5);
      if (!items.length) throw new LearnError(409, "Pas encore de phrase à dicter : ajoute des mots avec un exemple.");
      return { title: ref ? items[0]!.from : "", items };
    }
    if (o.kind === "mistakes") {
      const rows = this.all<MistakeRow>("SELECT * FROM lang_mistakes WHERE language_id = ? ORDER BY due_on > ?, step, due_on, missed_on DESC LIMIT ?", l.id, today, o.count ?? 12);
      const due = rows.filter((r) => r.due_on <= today);
      const items = (due.length ? due : rows).map((r) => vary(JSON.parse(r.item_json) as Item));
      if (!items.length) throw new LearnError(409, "Aucune erreur à reprendre.");
      return { title: "", items: mix(items) };
    }
    const first = this.nextPlacement(l.code, [], []);
    if (!("item" in first)) throw new LearnError(409, "Pas de test de niveau pour cette langue.");
    return { title: "", items: [first.item] };
  }

  /** Sentences of the student's level, those not heard lately first. */
  private dictations(l: LearnLanguage, textId = ""): Item[] {
    const make = (s: { text: string; translation: string }, from: string): Item => ({
      key: `${l.code}.dictation.${s.text}`,
      kind: "dictation",
      prompt: "",
      heard: s.text,
      accept: [s.text],
      translation: s.translation,
      from,
    });
    const read = texts(l.code)
      .filter((t) => (textId ? t.id === textId : near(t.level, l.level) <= 1 || (LEVELS.indexOf(l.level) > 3 && t.level === "B2")))
      .flatMap((t) => t.paragraphs.flat().map((s) => ({ s, from: t.title, far: near(t.level, l.level) })));
    const deck = textId ? [] : starterDeck(l.code).map((w) => ({ s: { text: w.example ?? "", translation: w.exampleTranslation ?? "" }, from: "", far: near(w.level, l.level) + 0.5 }));
    const own = textId
      ? []
      : this.all<{ text: string; translation: string }>("SELECT example AS text, example_translation AS translation FROM learn_words WHERE language_id = ? AND source <> 'starter' AND example <> ''", l.id).map((s) => ({ s, from: "", far: 0.5 }));
    const heard = new Set(
      this.all<{ items_json: string }>("SELECT items_json FROM lang_runs WHERE language_id = ? AND kind = 'dictation' ORDER BY touched_at DESC LIMIT 10", l.id).flatMap((r) => (JSON.parse(r.items_json) as Item[]).map((i) => i.key)),
    );
    const pool = [...read, ...deck, ...own].filter((x) => dictable(x.s.text) && x.far < 2).map((x) => ({ ...x, i: make(x.s, x.from) }));
    return mix(pool)
      .sort((a, b) => Number(heard.has(a.i.key)) - Number(heard.has(b.i.key)) || a.far - b.far)
      .slice(0, 30)
      .map((x) => x.i);
  }

  private nextPlacement(code: string, items: Kept[], answers: Answered[]): { item: Item } | { found: LearnLevel } {
    const asked = new Set(items.map((i) => i.key));
    const pool = placement(code).filter((i) => !asked.has(i.key));
    const left: Record<string, number> = {};
    for (const i of pool) left[i.level!] = (left[i.level!] ?? 0) + 1;
    const step = placementStep(
      answers.map((a, k) => ({ level: items[k]!.level!, right: a.right })),
      left,
    );
    if ("found" in step) return step;
    const item = mix(pool.filter((i) => i.level === step.ask))[0]!;
    return { item: { ...item, options: mix(item.options!) } };
  }

  start(languageId: string, o: RunOptions): LangRun {
    const today = o.today ?? localDate();
    const l = this.langs.get(languageId, today);
    const { items, title } = this.build(l, o, today);
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO lang_runs (id, language_id, kind, ref, title, items_json, seconds, touched_at, local_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, languageId, o.kind, o.ref ?? "", title, JSON.stringify(items), Math.min(1800, o.spent ?? 0), new Date().toISOString(), today);
    return this.run(id);
  }

  private row(id: string): RunRow {
    const r = this.one<RunRow>("SELECT * FROM lang_runs WHERE id = ?", id);
    if (!r) throw new LearnError(404, "Exercice introuvable.");
    return r;
  }
  run(id: string): LangRun {
    return this.toRun(this.row(id));
  }
  private toRun(r: RunRow): LangRun {
    const items = JSON.parse(r.items_json) as Kept[];
    const answers = JSON.parse(r.answers_json) as Answered[];
    const item = r.finished_at ? undefined : items[r.position];
    return {
      id: r.id,
      languageId: r.language_id,
      kind: r.kind,
      ref: r.ref,
      title: r.title,
      position: r.position,
      total: r.kind === "placement" && !r.finished_at ? PLACEMENT_MAX : items.length,
      scored: items.filter((i) => !i.again).length,
      right: r.correct,
      finished: !!r.finished_at,
      item: item ? toPage(item) : null,
      missed:
        r.finished_at && r.kind !== "placement"
          ? items.flatMap((i, k) => (i.again || answers[k]?.right !== false ? [] : [{ prompt: shown(i), expected: i.accept[0]!, given: answers[k]!.given, why: i.why ?? "" }]))
          : [],
      level: r.level,
    };
  }

  answer(id: string, o: { position: number; answer: string; self?: boolean }): LangAnswerResult & { language: string } {
    return this.db.transaction(() => {
      const r = this.row(id);
      if (r.finished_at || r.position !== o.position) throw new LearnError(409, "Cette question a déjà sa réponse.");
      const l = this.langs.get(r.language_id, r.local_date);
      const items = JSON.parse(r.items_json) as Kept[];
      const answers = JSON.parse(r.answers_json) as Answered[];
      const item = items[r.position]!;
      const check: LangCheck = checkItem(item, o.answer);
      if (item.kind === "say") check.right = o.self ?? true;
      answers.push({ given: check.given, right: check.right });
      if (!check.right && !item.again && ASK_AGAIN.includes(r.kind)) items.push({ ...item, ...(item.options ? { options: mix(item.options) } : {}), again: true });
      if (KEEPS_MISTAKES.includes(r.kind) && !item.again) this.remember(r, item, check, r.local_date);
      let level: LearnLevel | null = null;
      if (r.kind === "placement") {
        const next = this.nextPlacement(l.code, items, answers);
        if ("found" in next) level = next.found;
        else items.push(next.item);
      }
      const position = r.position + 1;
      const done = position >= items.length;
      this.save(r, { items, answers, position, correct: r.correct + (check.right && !item.again ? 1 : 0), level, done });
      const rpg = done ? payPractice(this.db, l, r.local_date) : null;
      return { check: r.kind === "placement" ? null : check, run: this.run(id), rpg, language: l.name };
    })();
  }

  private save(r: RunRow, n: { items: Kept[]; answers: Answered[]; position: number; correct: number; level: LearnLevel | null; done: boolean }) {
    const now = new Date();
    const spent = Math.min(MAX_GAP, Math.max(0, Math.round((now.getTime() - Date.parse(r.touched_at)) / 1000)));
    this.db
      .prepare("UPDATE lang_runs SET items_json = ?, answers_json = ?, position = ?, correct = ?, level = ?, seconds = seconds + ?, touched_at = ?, finished_at = ? WHERE id = ?")
      .run(JSON.stringify(n.items), JSON.stringify(n.answers), n.position, n.correct, n.level, spent, now.toISOString(), n.done ? now.toISOString() : null, r.id);
  }

  /** "I was right": the last answer counts as good after all, and leaves the mistakes. */
  override(id: string): LangRun {
    return this.db.transaction(() => {
      const r = this.row(id);
      const items = JSON.parse(r.items_json) as Kept[];
      const answers = JSON.parse(r.answers_json) as Answered[];
      const at = r.position - 1;
      const item = items[at];
      if (!item || answers[at]!.right || !["gap", "order", "dictation"].includes(item.kind)) throw new LearnError(409, "Rien à corriger ici.");
      answers[at]!.right = true;
      // Its second chance, if any, is the last question of the run.
      const last = items[items.length - 1]!;
      if (!item.again && last.again && last.key === item.key && items.length > r.position) items.pop();
      const m = this.one<MistakeRow>("SELECT * FROM lang_mistakes WHERE language_id = ? AND item_key = ?", r.language_id, item.key);
      if (m && m.times <= 1) this.db.prepare("DELETE FROM lang_mistakes WHERE id = ?").run(m.id);
      else if (m) this.db.prepare("UPDATE lang_mistakes SET times = times - 1, step = 1, due_on = ? WHERE id = ?").run(addDays(r.local_date, MISTAKE_DAYS[1]!), m.id);
      const done = r.position >= items.length;
      this.db
        .prepare("UPDATE lang_runs SET items_json = ?, answers_json = ?, correct = correct + ?, finished_at = COALESCE(finished_at, ?) WHERE id = ?")
        .run(JSON.stringify(items), JSON.stringify(answers), item.again ? 0 : 1, done ? new Date().toISOString() : null, id);
      if (done && !r.finished_at) payPractice(this.db, this.langs.get(r.language_id), r.local_date);
      return this.run(id);
    })();
  }

  /** A real conversation (four answers or more) counts as an exercise. */
  talkDone(languageId: string, o: { title: string; turns: number; clean: number; seconds: number }, today = localDate()) {
    const l = this.langs.get(languageId, today);
    if (o.turns < 4) throw new LearnError(409, "Quatre réponses au moins pour que la conversation compte.");
    const now = new Date().toISOString();
    const items = Array.from({ length: o.turns }, (_, i): Item => ({ key: `talk.${i}`, kind: "say", prompt: "", accept: [""], from: "" }));
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO lang_runs (id, language_id, kind, title, items_json, position, correct, seconds, touched_at, local_date, finished_at) VALUES (?, ?, 'talk', ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, languageId, o.title, JSON.stringify(items), o.turns, Math.min(o.turns, o.clean), Math.min(3600, o.seconds), now, today, now);
    return { rpg: payPractice(this.db, l, today), language: l.name };
  }

  /* ── Mistakes ── */

  private remember(r: RunRow, item: Kept, check: LangCheck, today: string) {
    const m = this.one<MistakeRow>("SELECT * FROM lang_mistakes WHERE language_id = ? AND item_key = ?", r.language_id, item.key);
    if (!check.right) {
      const { again: _, ...kept } = item;
      this.db
        .prepare(
          `INSERT INTO lang_mistakes (id, language_id, item_key, item_json, kind, given, due_on, missed_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (language_id, item_key) DO UPDATE SET item_json = excluded.item_json, given = excluded.given, times = times + 1, step = 0, due_on = excluded.due_on, missed_on = excluded.missed_on`,
        )
        .run(randomUUID(), r.language_id, item.key, JSON.stringify(kept), r.kind === "mistakes" ? (m?.kind ?? "grammar") : r.kind, check.given, addDays(today, MISTAKE_DAYS[0]!), today);
    } else if (m && m.due_on <= today) {
      const step = m.step + 1;
      if (step >= MISTAKE_DAYS.length) this.db.prepare("DELETE FROM lang_mistakes WHERE id = ?").run(m.id);
      else this.db.prepare("UPDATE lang_mistakes SET step = ?, due_on = ? WHERE id = ?").run(step, addDays(today, MISTAKE_DAYS[step]!), m.id);
    }
  }
  private mistakesDue(languageId: string, today: string) {
    return this.one<{ n: number }>("SELECT COUNT(*) n FROM lang_mistakes WHERE language_id = ? AND due_on <= ?", languageId, today)!.n;
  }
  mistakes(languageId: string, today = localDate()): LangMistakes {
    this.langs.get(languageId, today);
    const rows = this.all<MistakeRow>("SELECT * FROM lang_mistakes WHERE language_id = ? ORDER BY due_on, missed_on DESC LIMIT 300", languageId);
    return {
      due: this.mistakesDue(languageId, today),
      mistakes: rows.map((r) => {
        const i = JSON.parse(r.item_json) as Item;
        return { id: r.id, prompt: shown(i), hint: i.hint ?? i.translation ?? "", expected: i.accept[0]!, given: r.given, why: i.why ?? "", from: i.from, kind: r.kind, times: r.times, due: r.due_on, step: r.step };
      }),
      words: this.langs.hardWords(languageId),
    };
  }
  removeMistake(id: string) {
    if (!this.db.prepare("DELETE FROM lang_mistakes WHERE id = ?").run(id).changes) throw new LearnError(404, "Erreur introuvable.");
  }

  /* ── The guided session ── */

  private plans(l: LearnLanguage, today: string) {
    const doneOf = (kind: LangRunKind) => {
      const s = this.scores(l.id, kind);
      return (id: string) => {
        const x = s.get(id);
        return x ? { ok: kind === "reading" || x.best >= DONE, at: x.at } : null;
      };
    };
    const facts = {
      cardSteps: l.due + 2 * l.fresh,
      mistakes: this.mistakesDue(l.id, today),
      lesson: nextUp(lessons(l.code), l.level, doneOf("grammar")),
      text: nextUp(texts(l.code), l.level, doneOf("reading")),
      dictation: this.dictations(l).length > 0,
      verbs: !!VERBS[l.code]?.length,
      turn: this.one<{ n: number }>("SELECT COUNT(*) n FROM lang_days WHERE language_id = ? AND finished_at IS NOT NULL", l.id)!.n,
    };
    return DAY_LENGTHS.map((minutes) => ({ minutes, blocks: planDay(minutes, facts) }));
  }

  private dayRow(id: string): DayRow {
    const d = this.one<DayRow>("SELECT * FROM lang_days WHERE id = ?", id);
    if (!d) throw new LearnError(404, "Séance introuvable.");
    return d;
  }
  private today(languageId: string, today: string) {
    return this.one<DayRow>("SELECT * FROM lang_days WHERE language_id = ? AND local_date = ? ORDER BY created_at DESC, rowid DESC LIMIT 1", languageId, today);
  }

  /** The session with the state of each part; closes it when nothing is left. */
  private toDay(d: DayRow): LangDay {
    const kept = JSON.parse(d.blocks_json) as KeptBlock[];
    const blocks = kept.map(({ target, skipped, ...b }): LangDayBlock => {
      const t = target
        ? b.kind === "cards"
          ? this.one<{ right: number; total: number; done: string | null }>("SELECT correct AS right, answered AS total, finished_at AS done FROM learn_sessions WHERE id = ?", target)
          : ((r) => r && { right: r.correct, total: (JSON.parse(r.items_json) as Kept[]).filter((i) => !i.again).length, done: r.finished_at })(this.one<RunRow>("SELECT * FROM lang_runs WHERE id = ?", target))
        : undefined;
      return { ...b, state: t?.done ? "done" : skipped ? "skipped" : t ? "open" : "todo", target: target ?? null, right: t?.right ?? 0, total: t?.total ?? 0 };
    });
    const over = blocks.every((b) => b.state === "done" || b.state === "skipped");
    if (over && !d.finished_at) this.db.prepare("UPDATE lang_days SET finished_at = ? WHERE id = ?").run(new Date().toISOString(), d.id);
    return { id: d.id, languageId: d.language_id, date: d.local_date, minutes: d.minutes, finished: over, blocks };
  }
  day(id: string): LangDay {
    return this.toDay(this.dayRow(id));
  }

  startDay(languageId: string, minutes: number, today = localDate()): LangDay {
    const l = this.langs.get(languageId, today);
    const open = this.today(languageId, today);
    if (open) {
      const d = this.toDay(open);
      if (!d.finished) {
        // Not begun yet: another length may still be chosen.
        if (d.minutes === minutes || d.blocks.some((b) => b.state !== "todo")) return d;
        this.db.prepare("DELETE FROM lang_days WHERE id = ?").run(d.id);
      }
    }
    const blocks = this.plans(l, today).find((p) => p.minutes === minutes)?.blocks ?? [];
    if (!blocks.length) throw new LearnError(409, "Rien à travailler pour l'instant : ajoute des mots.");
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO lang_days (id, language_id, local_date, minutes, blocks_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, languageId, today, minutes, JSON.stringify(blocks), new Date().toISOString());
    return this.day(id);
  }

  /** Opens a part (or finds it where it was left), or passes over it. */
  block(dayId: string, index: number, o: { skip?: boolean; listening?: boolean; spent?: number }): LangStart {
    const d = this.dayRow(dayId);
    const kept = JSON.parse(d.blocks_json) as KeptBlock[];
    const b = kept[index];
    if (!b) throw new LearnError(404, "Partie introuvable.");
    const state = this.toDay(d).blocks[index]!.state;
    const put = () => this.db.prepare("UPDATE lang_days SET blocks_json = ? WHERE id = ?").run(JSON.stringify(kept), dayId);
    if (o.skip) {
      if (state !== "done") (b.skipped = true), put();
      return { day: this.day(dayId), run: null, session: null };
    }
    if (state === "done") throw new LearnError(409, "Cette partie est déjà faite.");
    if (b.kind === "cards") {
      const session = b.target ? this.langs.getSession(b.target) : this.langs.start(d.language_id, { minutes: b.minutes, listening: o.listening, today: d.local_date });
      if (b.target !== session.id) (b.target = session.id), put();
      return { day: this.day(dayId), run: null, session };
    }
    if (!b.target) {
      const count = b.kind === "dictation" ? 4 : b.kind === "verbs" ? 10 : undefined;
      b.target = this.start(d.language_id, { kind: b.kind, ref: b.ref, count, spent: o.spent, today: d.local_date }).id;
      put();
    }
    return { day: this.day(dayId), run: this.run(b.target), session: null };
  }

  summary(dayId: string): LangDaySummary {
    const day = this.day(dayId);
    const runs = day.blocks.flatMap((b) => (b.target && b.kind !== "cards" ? [this.row(b.target)] : []));
    const sessions = day.blocks.flatMap((b) => (b.target && b.kind === "cards" ? [this.langs.getSession(b.target)] : []));
    const cards = sessions.reduce((n, s) => n + s.answered, 0);
    return {
      day,
      minutesSpent: Math.max(1, Math.round((runs.reduce((n, r) => n + r.seconds, 0) + cards * CARD_SECONDS) / 60)),
      right: day.blocks.reduce((n, b) => n + b.right, 0),
      total: day.blocks.reduce((n, b) => n + b.total, 0),
      missed: runs.flatMap((r) => this.toRun(r).missed),
      words: sessions.flatMap((s) => s.missed),
    };
  }

  /* ── Goals, calendar ── */

  /** Seconds and finished exercises, day by day. The cards do not time themselves: a quarter of a minute each. */
  private activity(languageId: string, from: string) {
    const out = new Map<string, { seconds: number; n: number }>();
    for (const r of this.all<{ d: string; seconds: number; n: number }>(
      `SELECT d, SUM(seconds) seconds, SUM(n) n FROM (
         SELECT local_date d, seconds, finished_at IS NOT NULL n FROM lang_runs WHERE language_id = ? AND local_date >= ? AND position > 0
         UNION ALL SELECT local_date, answered * ${CARD_SECONDS}, finished_at IS NOT NULL FROM learn_sessions WHERE language_id = ? AND local_date >= ? AND answered > 0
       ) GROUP BY d`,
      languageId,
      from,
      languageId,
      from,
    ))
      out.set(r.d, { seconds: r.seconds, n: r.n });
    return out;
  }
  private days(languageId: string, dates: string[]) {
    const a = this.activity(languageId, dates[0]!);
    return dates.map((date) => ({ date, minutes: a.has(date) ? Math.max(1, Math.round(a.get(date)!.seconds / 60)) : 0, activities: a.get(date)?.n ?? 0 }));
  }
  private week(languageId: string, today: string): LangOverview["week"] {
    const back = (new Date(`${today}T12:00:00`).getDay() + 6) % 7;
    const days = this.days(
      languageId,
      Array.from({ length: 7 }, (_, i) => addDays(today, i - back)),
    );
    return { days, practised: days.filter((d) => d.minutes).length, minutes: days.reduce((n, d) => n + d.minutes, 0) };
  }
  private streak(languageId: string, now: Date) {
    return countStreak(new Set(this.activity(languageId, "2000-01-01").keys()), now);
  }
  private goal(l: LearnLanguage) {
    return this.one<{ days: number; minutes: number }>("SELECT days, minutes FROM lang_goals WHERE language_id = ?", l.id) ?? { days: 5, minutes: l.minutes * 5 };
  }
  setGoal(languageId: string, g: { days: number; minutes: number }) {
    this.langs.get(languageId);
    this.db.prepare("INSERT INTO lang_goals (language_id, days, minutes) VALUES (?, ?, ?) ON CONFLICT (language_id) DO UPDATE SET days = excluded.days, minutes = excluded.minutes").run(languageId, g.days, g.minutes);
    return g;
  }

  overview(languageId: string, now = new Date()): LangOverview {
    const today = localDate(now);
    const l = this.langs.get(languageId, today);
    const placed = this.one<{ level: LearnLevel; local_date: string }>("SELECT level, local_date FROM lang_runs WHERE language_id = ? AND kind = 'placement' AND level IS NOT NULL ORDER BY finished_at DESC LIMIT 1", languageId);
    const day = this.today(languageId, today);
    return {
      content: {
        texts: texts(l.code).length,
        lessons: lessons(l.code).length,
        verbs: VERBS[l.code]?.length ?? 0,
        packs: packs(l.code).length,
        dialogues: dialogues(l.code).length,
        placement: placement(l.code).length > 0,
      },
      placed: placed ? { level: placed.level, date: placed.local_date } : null,
      week: this.week(languageId, today),
      goal: this.goal(l),
      streak: this.streak(languageId, now),
      mistakesDue: this.mistakesDue(languageId, today),
      day: day ? this.toDay(day) : null,
      plans: this.plans(l, today),
    };
  }

  progress(languageId: string, now = new Date()): LangProgress {
    const today = localDate(now);
    const l = this.langs.get(languageId, today);
    const days = this.days(
      languageId,
      Array.from({ length: 182 }, (_, i) => localDateMinus(181 - i, now)),
    );
    const from = localDateMinus(29, now);
    const skills = new Map<LangProgress["skills"][number]["kind"], { answered: number; right: number }>();
    const cards = this.one<{ n: number; ok: number }>("SELECT COUNT(*) n, COALESCE(SUM(grade > 1), 0) ok FROM learn_reviews WHERE language_id = ? AND local_date >= ?", languageId, from)!;
    if (cards.n) skills.set("cards", { answered: cards.n, right: cards.ok });
    for (const r of this.all<RunRow>("SELECT * FROM lang_runs WHERE language_id = ? AND local_date >= ? AND finished_at IS NOT NULL AND kind <> 'placement'", languageId, from)) {
      const s = skills.get(r.kind) ?? { answered: 0, right: 0 };
      s.answered += (JSON.parse(r.items_json) as Kept[]).filter((i) => !i.again).length;
      s.right += r.correct;
      skills.set(r.kind, s);
    }
    const passed = (infos: { best: number | null }[], at: number) => ({ done: infos.filter((x) => x.best !== null && x.best >= at).length, total: infos.length });
    return {
      days,
      practised: days.filter((d) => d.minutes).length,
      streak: this.streak(languageId, now),
      week: this.week(languageId, today),
      goal: this.goal(l),
      skills: [...skills].map(([kind, s]) => ({ kind, ...s })),
      lessons: passed(this.lessons(languageId), DONE),
      texts: passed(
        this.texts(languageId).filter((t) => !t.own),
        0,
      ),
    };
  }
}
/** Seconds counted for a card. */
const CARD_SECONDS = 15;

/** A question as it is shown in a list: with its sentence, or what was said. */
const shown = (i: Item) => (i.kind === "dictation" ? i.accept[0]! : i.prompt);

function toPage(i: Kept): LangItem {
  return {
    kind: i.kind,
    prompt: i.prompt,
    hint: i.hint ?? "",
    ...(i.options ? { options: i.options } : {}),
    ...(i.kind === "order" ? { tokens: shuffled(i.accept[0]!.replace(/^[¿¡]+|[.!?]+$/g, "")) } : {}),
    ...(i.heard ? { heard: i.heard } : {}),
    ...(i.kind === "say" ? { heardFrench: i.heardFrench, models: i.accept } : {}),
    ...(i.again ? { again: true } : {}),
  };
}

/** The user's own text, cut in sentences. */
export function ownParagraphs(body: string): { text: string; translation: string }[][] {
  return body
    .split(/\n\s*\n|\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((p) => (p.match(/.+?[.!?…]+["”»“)]*(?=\s|$)|.+$/g) ?? [p]).map((s) => ({ text: s.trim(), translation: "" })));
}

/** A word of the text to find again, among others of the same text. The same text always gives the same words. */
export function clozes(code: string, id: string, title: string, sentences: { text: string }[]): Item[] {
  const wordsOf = (s: string) => s.match(/[\p{L}'’-]{4,}/gu) ?? [];
  // Common words only: a name is no question.
  const plain = (w: string) => w[0] === w[0]!.toLowerCase();
  const all = [...new Set(sentences.flatMap((s) => wordsOf(s.text).filter(plain)))];
  if (all.length < 6) return [];
  const fit = sentences.filter((s) => s.text.split(" ").length >= 5 && s.text.length <= 260 && wordsOf(s.text).some(plain));
  const every = Math.max(1, Math.floor(fit.length / 5));
  return fit
    .filter((_, i) => i % every === 0)
    .slice(0, 5)
    .map((s) => {
      const word = wordsOf(s.text)
        .filter(plain)
        .sort((a, b) => b.length - a.length)[0]!;
      const others = all
        .filter((w) => w !== word && !s.text.includes(w))
        .sort((a, b) => Math.abs(a.length - word.length) - Math.abs(b.length - word.length) || a.localeCompare(b))
        .slice(0, 2);
      return { key: `${code}.${id}.${s.text.slice(0, 80)}`, kind: "choice" as const, prompt: s.text.replace(word, "___"), options: [word, ...others], accept: [word], from: title };
    })
    .filter((i) => i.options.length === 3);
}
