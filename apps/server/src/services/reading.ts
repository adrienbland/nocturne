import type {
  ReadingCard,
  ReadingFound,
  ReadingImportRow,
  ReadingImportState,
  ReadingLog,
  ReadingMood,
  ReadingRelease,
  ReadingSeen,
  ReadingSeries,
  ReadingSettings,
  ReadingShelf,
  ReadingState,
  ReadingStats,
  ReadingStatus,
  ReadingStep,
  ReadingSuggestions,
  RpgStat,
} from "@nocturne/shared";
import type Database from "better-sqlite3";
import { getState, setState } from "../lib/state.js";
import { countStreak, localDate, localDateMinus } from "../lib/time.js";
import { ECO_DEFAULT, type EcoSettings, inWindow } from "./eco.js";
import type { EventBus } from "./events.js";
import { type CatalogRow, type Catalogue, isAdult, officialOf, type Question, readAbout } from "./reading-catalogue.js";
import { rhythm } from "./reading-rhythm.js";
import { type Known, type Read, spread, Taste } from "./reading-taste.js";
import { addressOf, bestOf, fold, likeness, readList, readPage } from "./reading-text.js";
import { type AwardXpResult, awardXp, revokeXp } from "./rpg.service.js";

/**
 * What is read: series followed, how far, what came out since. The chapters themselves are never
 * fetched nor shown: `link` is only a bookmark, opened in the browser by the user.
 */

const DEFAULTS: ReadingSettings = { adult: false, habit: null, minutes: 4, notify: true };
/** A jump longer than this is a correction, not an evening. */
const EVENING = 20;
const DAILY_XP = 10;
const HABIT_XP = 15;
const SURE = 0.9;

interface Row {
  id: number;
  catalog_id: number | null;
  title: string;
  status: ReadingStatus;
  chapter: number;
  score: number | null;
  mood: ReadingMood | null;
  notes: string;
  link: string | null;
  mute: number;
  official_only: number;
  added_at: string;
  last_read_at: string | null;
  finished_on: string | null;
}
interface LogRow {
  id: number;
  series_id: number;
  at: string;
  day: string;
  from_ch: number;
  to_ch: number;
  read: number;
  before_json: string;
}
interface Before {
  chapter: number;
  status: ReadingStatus;
  lastReadAt: string | null;
  finishedOn: string | null;
  /** The habit this chapter ticked. */
  habit?: string;
}
export interface Change {
  title?: string;
  status?: ReadingStatus;
  score?: number | null;
  mood?: ReadingMood | null;
  notes?: string;
  link?: string | null;
  mute?: boolean;
  officialOnly?: boolean;
  shelves?: number[];
}

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const round = (n: number) => Math.round(n * 100) / 100;

export class Reading {
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    readonly catalogue: Catalogue,
    private log: (msg: string, e?: unknown) => void = () => undefined,
  ) {}

  settings = (): ReadingSettings => ({ ...DEFAULTS, ...getState<Partial<ReadingSettings>>(this.db, "reading.settings", {}) });
  saveSettings(s: Partial<ReadingSettings>) {
    setState(this.db, "reading.settings", { ...this.settings(), ...s });
  }

  /* ── Series ── */

  row(id: number): Row {
    const r = this.db.prepare("SELECT * FROM reading_series WHERE id = ?").get(id) as Row | undefined;
    if (!r) throw fail(404, "Cette lecture n'existe plus.");
    return r;
  }
  private releases(catalogId: number): ReadingRelease[] {
    return (this.db.prepare("SELECT day, from_ch, to_ch, official FROM reading_releases WHERE catalog_id = ? ORDER BY day DESC, to_ch DESC").all(catalogId) as { day: string; from_ch: number; to_ch: number; official: number }[]).map((r) => ({ day: r.day, from: r.from_ch, to: r.to_ch, official: !!r.official }));
  }
  /** The furthest chapter out. A number far beyond the others is somebody's slip of the finger. */
  private latest(r: Row, c: CatalogRow | undefined, all: ReadingRelease[]): number | null {
    const list = r.official_only ? all.filter((x) => x.official) : all;
    if (r.official_only && list.length) return Math.max(...list.map((x) => x.to));
    const said = c?.latest ?? null;
    const cap = said ? said + 60 : Infinity;
    const top = Math.max(0, said ?? 0, ...list.map((x) => x.to).filter((n) => n <= cap));
    return top || null;
  }
  private shape(r: Row, c: CatalogRow | undefined, all: ReadingRelease[], shelves: number[], today: string): ReadingSeries {
    const latest = this.latest(r, c, all);
    const genres = c ? (JSON.parse(c.genres_json) as string[]) : [];
    const list = r.official_only ? all.filter((x) => x.official) : all;
    const newest = list.find((x) => x.to === latest) ?? list[0];
    const over = !!c?.completed;
    return {
      id: r.id,
      catalogId: r.catalog_id,
      title: r.title,
      type: c?.type ?? null,
      year: c?.year ?? null,
      genres,
      cover: !!c?.cover_url,
      adult: isAdult(genres),
      status: r.status,
      chapter: r.chapter,
      latest,
      behind: latest === null ? 0 : Math.max(0, Math.ceil(latest - r.chapter)),
      completed: over,
      score: r.score,
      mood: r.mood,
      link: r.link,
      next: addressOf(r.link, latest !== null && r.chapter >= latest ? r.chapter : Math.floor(r.chapter) + 1),
      mute: !!r.mute,
      officialOnly: !!r.official_only,
      shelves,
      addedAt: r.added_at,
      lastReadAt: r.last_read_at,
      finishedOn: r.finished_on,
      lastRelease: newest ? { chapter: newest.to, day: newest.day } : null,
      rhythm: over ? null : rhythm(list, today),
      waiting: r.catalog_id !== null && !c?.detail,
    };
  }
  private shelvesOf(id: number) {
    return (this.db.prepare("SELECT shelf_id FROM reading_shelved WHERE series_id = ?").all(id) as { shelf_id: number }[]).map((s) => s.shelf_id);
  }
  one(id: number): ReadingSeries {
    const r = this.row(id);
    return this.shape(r, r.catalog_id === null ? undefined : this.catalogue.row(r.catalog_id), r.catalog_id === null ? [] : this.releases(r.catalog_id), this.shelvesOf(id), localDate());
  }
  list(): ReadingSeries[] {
    const rows = this.db.prepare("SELECT * FROM reading_series ORDER BY COALESCE(last_read_at, added_at) DESC, id DESC").all() as Row[];
    const cat = this.catalogue.rows(rows.flatMap((r) => r.catalog_id ?? []));
    const rel = new Map<number, ReadingRelease[]>();
    for (const x of this.db.prepare("SELECT r.* FROM reading_releases r JOIN reading_series s ON s.catalog_id = r.catalog_id ORDER BY r.day DESC, r.to_ch DESC").iterate() as Iterable<{ catalog_id: number; day: string; from_ch: number; to_ch: number; official: number }>) {
      const l = rel.get(x.catalog_id) ?? [];
      l.push({ day: x.day, from: x.from_ch, to: x.to_ch, official: !!x.official });
      rel.set(x.catalog_id, l);
    }
    const on = new Map<number, number[]>();
    for (const s of this.db.prepare("SELECT shelf_id, series_id FROM reading_shelved").all() as { shelf_id: number; series_id: number }[]) on.set(s.series_id, [...(on.get(s.series_id) ?? []), s.shelf_id]);
    const today = localDate();
    return rows.map((r) => this.shape(r, cat.get(r.catalog_id ?? -1), rel.get(r.catalog_id ?? -1) ?? [], on.get(r.id) ?? [], today));
  }
  shelves = () => this.db.prepare("SELECT id, name FROM reading_shelves ORDER BY position, id").all() as ReadingShelf[];
  addShelf(name: string): ReadingShelf {
    const n = name.trim();
    const had = this.shelves().find((s) => fold(s.name) === fold(n));
    if (had) return had;
    return { id: Number(this.db.prepare("INSERT INTO reading_shelves (name, position) VALUES (?, (SELECT COUNT(*) FROM reading_shelves))").run(n).lastInsertRowid), name: n };
  }
  renameShelf(id: number, name: string) {
    if (this.shelves().some((s) => s.id !== id && fold(s.name) === fold(name))) throw fail(409, "Une étagère porte déjà ce nom.");
    this.db.prepare("UPDATE reading_shelves SET name = ? WHERE id = ?").run(name.trim(), id);
  }
  removeShelf = (id: number) => void this.db.prepare("DELETE FROM reading_shelves WHERE id = ?").run(id);

  state(): ReadingState {
    const today = localDate();
    const week = Array.from({ length: 7 }, (_, i) => ({ day: localDateMinus(6 - i), n: 0 }));
    for (const l of this.db.prepare("SELECT day, from_ch, to_ch FROM reading_log WHERE read = 1 AND day >= ? AND day <= ?").all(week[0]!.day, today) as LogRow[]) {
      const d = week.find((w) => w.day === l.day);
      if (d) d.n += count(l);
    }
    return { series: this.list(), shelves: this.shelves(), settings: this.settings(), checkedAt: getState<{ at: string } | null>(this.db, "reading.check", null)?.at ?? null, week, pending: this.catalogue.waiting() };
  }

  followed(): Map<number, { id: number; status: ReadingStatus }> {
    return new Map((this.db.prepare("SELECT id, catalog_id, status FROM reading_series WHERE catalog_id IS NOT NULL").all() as Row[]).map((r) => [r.catalog_id!, { id: r.id, status: r.status }]));
  }
  cards(ids: number[], aka: Record<number, string> = {}): ReadingCard[] {
    const mine = this.followed();
    const rows = this.catalogue.rows(ids);
    return ids.flatMap((id) => {
      const r = rows.get(id);
      return r ? [this.catalogue.card(r, mine.get(id), aka[id] ?? null)] : [];
    });
  }

  /** Puts a series on the shelves; already there, it only moves forward. */
  add(o: { catalogId?: number | null; title?: string; status?: ReadingStatus; chapter?: number; score?: number | null }): ReadingSeries {
    const c = o.catalogId ? this.catalogue.row(o.catalogId) : undefined;
    if (o.catalogId && !c) throw fail(404, "Cette série n'est pas dans le catalogue gardé ici. Cherche-la d'abord.");
    const title = (c?.title ?? o.title ?? "").trim();
    if (!title) throw fail(400, "Il manque un titre.");
    const had = c
      ? (this.db.prepare("SELECT id, chapter FROM reading_series WHERE catalog_id = ?").get(c.id) as { id: number; chapter: number } | undefined)
      : (this.db.prepare("SELECT id, chapter, title FROM reading_series WHERE catalog_id IS NULL").all() as { id: number; chapter: number; title: string }[]).find((s) => fold(s.title) === fold(title));
    const now = new Date().toISOString();
    if (had) {
      if ((o.chapter ?? 0) > had.chapter) this.db.prepare("UPDATE reading_series SET chapter = ? WHERE id = ?").run(o.chapter, had.id);
      return this.one(had.id);
    }
    const status = o.status ?? (o.chapter ? "reading" : "planned");
    const id = Number(
      this.db.prepare("INSERT INTO reading_series (catalog_id, title, status, chapter, score, added_at, finished_on) VALUES (?, ?, ?, ?, ?, ?, NULL)").run(c?.id ?? null, title, status, o.chapter ?? 0, o.score ?? null, now).lastInsertRowid,
    );
    if (c) this.learn(c.id);
    return this.one(id);
  }
  /** The record and the past releases of a series, when its turn comes. */
  private learning = new Set<number>();
  private learn(id: number, now = false): Promise<void> {
    if (this.learning.has(id)) return Promise.resolve();
    this.learning.add(id);
    const jobs: Promise<unknown>[] = [];
    if (!this.catalogue.row(id)?.detail) jobs.push(this.catalogue.detail(id, now));
    if (!this.db.prepare("SELECT 1 FROM reading_releases WHERE catalog_id = ?").get(id)) jobs.push(this.catalogue.history(id, now).then((l) => this.keepReleases(id, l)));
    return Promise.all(jobs)
      .catch((e) => this.log("reading.learn", e))
      .then(() => void this.learning.delete(id));
  }
  private keepReleases(id: number, list: ReadingRelease[]) {
    const put = this.db.prepare("INSERT INTO reading_releases (catalog_id, to_ch, official, from_ch, day) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET day = MIN(day, excluded.day), from_ch = MIN(from_ch, excluded.from_ch)");
    this.db.transaction(() => list.forEach((r) => put.run(id, r.to, r.official ? 1 : 0, r.from, r.day)))();
  }

  change(id: number, c: Change): ReadingSeries {
    const r = this.row(id);
    if (c.link && !addressOf(c.link, 1)) throw fail(400, "L'adresse doit commencer par http:// ou https://.");
    const set: Record<string, unknown> = { title: c.title?.trim() || undefined, status: c.status, score: c.score, mood: c.mood, notes: c.notes, link: c.link === "" ? null : c.link, mute: c.mute === undefined ? undefined : c.mute ? 1 : 0, official_only: c.officialOnly === undefined ? undefined : c.officialOnly ? 1 : 0 };
    if (c.status && c.status !== r.status) set.finished_on = c.status === "done" ? localDate() : null;
    const keys = Object.keys(set).filter((k) => set[k] !== undefined);
    this.db.transaction(() => {
      if (keys.length) this.db.prepare(`UPDATE reading_series SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`).run(...keys.map((k) => set[k]), id);
      if (c.shelves) {
        this.db.prepare("DELETE FROM reading_shelved WHERE series_id = ?").run(id);
        const put = this.db.prepare("INSERT OR IGNORE INTO reading_shelved (shelf_id, series_id) SELECT id, ? FROM reading_shelves WHERE id = ?");
        for (const s of c.shelves) put.run(id, s);
      }
    })();
    return this.one(id);
  }
  remove(id: number) {
    this.row(id);
    this.db.prepare("DELETE FROM reading_series WHERE id = ?").run(id);
  }
  /** Ties a series written by hand, or badly matched, to a record of the catalogue. */
  tie(id: number, catalogId: number): ReadingSeries {
    const c = this.catalogue.row(catalogId);
    if (!c) throw fail(404, "Cette série n'est pas dans le catalogue gardé ici.");
    const other = this.followed().get(catalogId);
    if (other && other.id !== id) throw fail(409, "Cette série est déjà dans ta bibliothèque.");
    this.db.prepare("UPDATE reading_series SET catalog_id = ?, title = ? WHERE id = ?").run(catalogId, c.title, id);
    this.learn(catalogId);
    return this.one(id);
  }

  /* ── Moving forward ── */

  /** Read up to `to`. `read` false: only put in its place, it does not count as read today. */
  go(id: number, to: number, read?: boolean, now = new Date()): ReadingStep {
    const r = this.row(id);
    const target = round(Math.max(0, Math.min(99_999, to)));
    if (target === r.chapter) return { series: this.one(id), undo: null, finished: false, rpg: null };
    const further = target > r.chapter;
    const counts = further && (read ?? target - r.chapter <= EVENING);
    const day = localDate(now);
    const before: Before = { chapter: r.chapter, status: r.status, lastReadAt: r.last_read_at, finishedOn: r.finished_on };
    const c = r.catalog_id === null ? undefined : this.catalogue.row(r.catalog_id);
    const last = r.catalog_id === null ? null : this.latest(r, c, this.releases(r.catalog_id));
    const finished = further && !!c?.completed && last !== null && target >= Math.floor(last) && r.status !== "done";
    const status: ReadingStatus = finished ? "done" : further && r.status !== "done" ? "reading" : r.status;
    let rpg: AwardXpResult | null = null;
    let undo = 0;
    this.db.transaction(() => {
      if (counts) {
        const paid = this.reward(day);
        rpg = paid.rpg;
        if (paid.habit) before.habit = paid.habit;
      }
      undo = Number(this.db.prepare("INSERT INTO reading_log (series_id, at, day, from_ch, to_ch, read, before_json) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, now.toISOString(), day, r.chapter, target, counts ? 1 : 0, JSON.stringify(before)).lastInsertRowid);
      this.db.prepare("UPDATE reading_series SET chapter = ?, status = ?, last_read_at = ?, finished_on = ? WHERE id = ?").run(target, status, counts ? now.toISOString() : r.last_read_at, finished ? day : r.finished_on, id);
    })();
    if (finished) this.bus.publish({ type: "reading.finished", title: `Lecture terminée : ${r.title}, ${Math.round(target)} chapitres.`, level: "success", data: { series: r.title, chapters: target } });
    return { series: this.one(id), undo, finished, rpg };
  }
  /** Reading pays once a day, however much is read: there is nothing to gain by pressing more. */
  private reward(day: string): { rpg: AwardXpResult | null; habit?: string } {
    const id = this.settings().habit;
    const h = id ? (this.db.prepare("SELECT id, name, stat FROM habits WHERE id = ? AND active = 1").get(id) as { id: string; name: string; stat: RpgStat } | undefined) : undefined;
    if (!h) return { rpg: awardXp(this.db, { stat: "vitality", deltaXp: DAILY_XP, source: "reading", label: "Lecture du soir", ref: `reading:${day}` }) };
    if (!this.db.prepare("INSERT OR IGNORE INTO habit_logs (habit_id, log_date) VALUES (?, ?)").run(h.id, day).changes) return { rpg: null };
    return { rpg: awardXp(this.db, { stat: h.stat, deltaXp: HABIT_XP, source: "habit", label: h.name, ref: `habit:${h.id}:${day}` }), habit: h.id };
  }
  /** Gives back what the last step changed, and only the last one of a series. */
  undo(logId: number): ReadingStep {
    const l = this.db.prepare("SELECT * FROM reading_log WHERE id = ?").get(logId) as LogRow | undefined;
    if (!l) throw fail(404, "C'est déjà annulé.");
    if ((this.db.prepare("SELECT MAX(id) AS id FROM reading_log WHERE series_id = ?").get(l.series_id) as { id: number }).id !== logId) throw fail(409, "Tu as avancé depuis : annule d'abord le dernier pas.");
    const b = JSON.parse(l.before_json) as Before;
    let rpg: AwardXpResult | null = null;
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM reading_log WHERE id = ?").run(logId);
      this.db.prepare("UPDATE reading_series SET chapter = ?, status = ?, last_read_at = ?, finished_on = ? WHERE id = ?").run(b.chapter, b.status, b.lastReadAt, b.finishedOn, l.series_id);
      if (l.read && !this.db.prepare("SELECT 1 FROM reading_log WHERE day = ? AND read = 1").get(l.day)) rpg = revokeXp(this.db, `reading:${l.day}`);
      if (b.habit) {
        // Another reading of the day keeps the habit ticked, and takes over the right to untick it.
        const other = this.db.prepare("SELECT id, before_json FROM reading_log WHERE day = ? AND read = 1 ORDER BY id LIMIT 1").get(l.day) as { id: number; before_json: string } | undefined;
        if (other) this.db.prepare("UPDATE reading_log SET before_json = ? WHERE id = ?").run(JSON.stringify({ ...(JSON.parse(other.before_json) as Before), habit: b.habit }), other.id);
        else if (this.db.prepare("DELETE FROM habit_logs WHERE habit_id = ? AND log_date = ?").run(b.habit, l.day).changes) rpg = revokeXp(this.db, `habit:${b.habit}:${l.day}`);
      }
    })();
    return { series: this.one(l.series_id), undo: null, finished: false, rpg };
  }
  history(id: number | null, limit = 60): ReadingLog[] {
    return (this.db.prepare(`SELECT l.*, s.title FROM reading_log l JOIN reading_series s ON s.id = l.series_id ${id === null ? "" : "WHERE l.series_id = ?"} ORDER BY l.id DESC LIMIT ?`).all(...(id === null ? [] : [id]), limit) as (LogRow & { title: string })[]).map((l) => ({
      id: l.id,
      seriesId: l.series_id,
      title: l.title,
      at: l.at,
      day: l.day,
      from: l.from_ch,
      to: l.to_ch,
      read: !!l.read,
    }));
  }

  /* ── The sheet of a series ── */

  async sheet(catalogId: number | null, id: number | null) {
    const r = id === null ? null : this.row(id);
    const cid = catalogId ?? r?.catalog_id ?? null;
    let c = cid === null ? undefined : this.catalogue.row(cid);
    // Somebody is looking: its record goes before the others.
    if (cid !== null && !c?.detail) c = (await this.catalogue.detail(cid).catch((e) => (this.log("reading.sheet", e), undefined))) ?? c;
    if (cid !== null && !c) throw fail(404, "Cette série n'est pas dans le catalogue.");
    if (cid !== null && !this.db.prepare("SELECT 1 FROM reading_releases WHERE catalog_id = ?").get(cid)) {
      const l = await this.catalogue.history(cid, true).catch(() => []);
      this.keepReleases(cid, l);
    }
    if (c) this.db.prepare("UPDATE reading_catalog SET used_at = ? WHERE id = ?").run(new Date().toISOString(), c.id);
    const mine = r ? this.one(r.id) : cid !== null && this.followed().has(cid) ? this.one(this.followed().get(cid)!.id) : null;
    const { about, links } = readAbout(c?.description ?? "");
    const followed = this.followed();
    const settings = this.settings();
    const recs = c ? (JSON.parse(c.recs_json) as [number, number][]).map(([i]) => i) : [];
    const card = c ? this.catalogue.card(c, cid !== null ? followed.get(cid) : undefined) : { id: 0, title: r!.title, aka: null, type: null, year: null, genres: [], rating: null, votes: 0, cover: false, adult: false, completed: null, latest: null, about: "", mine: r!.id, status: r!.status };
    return {
      card,
      mine,
      notes: mine ? this.row(mine.id).notes : "",
      description: about,
      alt: c ? (JSON.parse(c.alt_json) as string[]) : [],
      tags: c ? (JSON.parse(c.tags_json) as [string, number][]).slice(0, 14).map(([t]) => t) : [],
      state: c?.state ?? "",
      authors: c ? (JSON.parse(c.authors_json) as string[]) : [],
      official: c ? officialOf(c.title, JSON.parse(c.publishers_json) as string[], links) : [],
      related: c ? (JSON.parse(c.related_json) as { id: number; title: string; relation: string }[]).map((x) => ({ ...x, mine: followed.get(x.id)?.id ?? null })) : [],
      similar: this.cards(recs).filter((k) => settings.adult || !k.adult).slice(0, 8),
      releases: cid === null ? [] : this.releases(cid).slice(0, 80),
      log: mine ? this.history(mine.id, 40) : [],
      source: c?.url ?? null,
    };
  }

  /* ── Searching ── */

  async search(q: Question): Promise<ReadingFound> {
    const { adult } = this.settings();
    const r = await this.catalogue.search({ ...q, adult });
    const list = this.cards(r.ids, r.aka).filter((c) => (adult || !c.adult) && (!q.rating || (c.rating ?? 0) >= q.rating));
    const page = q.page ?? 1;
    return { results: list, total: Math.min(r.total, 10_000), page, more: page * r.per < r.total && page < 25 };
  }

  /* ── "Je lis ça" ── */

  private names = (s: { title: string; catalog_id: number | null }) => {
    const c = s.catalog_id === null ? undefined : this.catalogue.row(s.catalog_id);
    return [s.title, ...(c ? (JSON.parse(c.alt_json) as string[]) : [])];
  };
  /** A page he has open: which series, which chapter. Written down alone once the page is known. */
  async seen(url: string, title: string): Promise<ReadingSeen> {
    const p = readPage(url, title);
    const known = p.key ? (this.db.prepare("SELECT series_id FROM reading_pages WHERE key = ?").get(p.key) as { series_id: number } | undefined) : undefined;
    if (known) {
      const mine = this.one(known.series_id);
      if (p.chapter !== null && p.chapter <= mine.chapter && !p.season) return { chapter: p.chapter, name: mine.title, done: null, behind: true, mine: [mine], found: [] };
      // A season that starts again at one, or a leap: asked again.
      if (p.chapter !== null && !p.season && p.chapter - mine.chapter <= 60) {
        const done = this.go(mine.id, p.chapter);
        this.remember(p.key!, mine.id, p.template, url);
        return { chapter: p.chapter, name: mine.title, done, behind: false, mine: [done.series], found: [] };
      }
      return { chapter: p.chapter, name: mine.title, done: null, behind: false, mine: [mine], found: [] };
    }
    const rows = this.db.prepare("SELECT * FROM reading_series").all() as Row[];
    const near = rows
      .map((s) => ({ s, n: Math.max(0, ...p.names.map((n) => bestOf(n, this.names(s)))) }))
      .filter((x) => x.n >= 0.72)
      .sort((a, b) => b.n - a.n)
      .slice(0, 4);
    const mine = near.map((x) => this.one(x.s.id));
    let found: ReadingCard[] = [];
    if (p.names[0] && (near[0]?.n ?? 0) < SURE) {
      const followed = this.followed();
      found = (await this.search({ text: p.names[0] }).catch(() => ({ results: [] as ReadingCard[] }))).results
        .filter((c) => !followed.has(c.id))
        .map((c) => ({ c, n: Math.max(...p.names.map((n) => Math.max(likeness(n, c.title), c.aka ? likeness(n, c.aka) : 0))) }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 6)
        .map((x) => x.c);
    }
    return { chapter: p.chapter, name: p.names[0] ?? null, done: null, behind: false, mine, found };
  }
  /** The user has said which series the page is: remembered, and the address kept as its bookmark. */
  confirm(o: { url: string; title: string; seriesId?: number; catalogId?: number; chapter: number | null }): ReadingStep {
    const s = o.seriesId ? this.one(o.seriesId) : this.add({ catalogId: o.catalogId ?? null, title: readPage(o.url, o.title).names[0] ?? o.title, status: "reading" });
    const p = readPage(o.url, o.title);
    if (p.key) this.remember(p.key, s.id, p.template, o.url);
    if (o.chapter === null) return { series: this.one(s.id), undo: null, finished: false, rpg: null };
    // First time here: what comes before was read long ago.
    return this.go(s.id, Math.max(o.chapter, s.chapter), s.chapter === 0 && o.chapter > 1 ? false : undefined);
  }
  private remember(key: string, id: number, template: string | null, url: string) {
    this.db.prepare("INSERT INTO reading_pages (key, series_id, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET series_id = excluded.series_id, at = excluded.at").run(key, id, new Date().toISOString());
    const had = this.row(id).link;
    const link = template ?? (/^https?:\/\//i.test(url) ? url.slice(0, 1000) : null);
    // An address that counts chapters by itself is better than a page, and never replaced by one.
    if (link && addressOf(link, 1) && (!had?.includes("{n}") || template)) this.db.prepare("UPDATE reading_series SET link = ? WHERE id = ?").run(link, id);
  }

  /* ── A list brought from elsewhere ── */

  importRows(): ReadingImportRow[] {
    const adult = this.settings().adult;
    return (this.db.prepare("SELECT * FROM reading_import ORDER BY id").all() as { id: number; title: string; chapter: number; status: ReadingStatus; score: number | null; state: ReadingImportState; choices_json: string }[]).map((r) => ({
      id: r.id,
      title: r.title,
      chapter: r.chapter,
      status: r.status,
      score: r.score,
      state: r.state,
      choices: this.cards(JSON.parse(r.choices_json) as number[]).filter((c) => adult || !c.adult),
    }));
  }
  startImport(text: string): number {
    const list = readList(text);
    if (!list.length) throw fail(400, "Aucun titre reconnu dans cette liste.");
    const put = this.db.prepare("INSERT INTO reading_import (title, chapter, status, score) VALUES (?, ?, ?, ?)");
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM reading_import").run();
      for (const l of list) put.run(l.title, l.chapter, l.status, l.score);
    })();
    void this.match();
    return list.length;
  }
  private matching: Promise<void> | null = null;
  /** Looks each title up, one after the other; a restart goes on where it stopped. */
  match(): Promise<void> {
    return (this.matching ??= this.matchAll()
      .catch((e) => this.log("reading.import", e))
      .then(() => void (this.matching = null)));
  }
  private async matchAll() {
    const next = this.db.prepare("SELECT id, title FROM reading_import WHERE state = 'waiting' ORDER BY id LIMIT 1");
    const own = (this.db.prepare("SELECT * FROM reading_series WHERE catalog_id IS NOT NULL").all() as Row[]).map((s) => ({ id: s.catalog_id!, names: this.names(s) }));
    for (let row; (row = next.get() as { id: number; title: string } | undefined); ) {
      let choices: { id: number; n: number }[] = own.map((s) => ({ id: s.id, n: bestOf(row!.title, s.names) })).filter((x) => x.n >= 0.97);
      if (!choices.length) {
        const r = await this.catalogue.search({ text: row.title, adult: true }, false);
        const names = this.catalogue.rows(r.ids);
        choices = r.ids
          .map((id, i) => ({ id, n: Math.max(likeness(row!.title, names.get(id)?.title ?? ""), r.aka[id] ? likeness(row!.title, r.aka[id]!) : 0) - i * 0.001 }))
          .sort((a, b) => b.n - a.n)
          .slice(0, 6);
      }
      const [a, b] = choices;
      const state: ReadingImportState = !a || a.n < 0.3 ? "none" : a.n >= SURE && (!b || a.n - b.n > 0.04) ? "sure" : "doubt";
      this.db.prepare("UPDATE reading_import SET state = ?, choices_json = ? WHERE id = ?").run(state, JSON.stringify(state === "none" ? [] : choices.map((c) => c.id)), row.id);
    }
  }
  /** Rows accepted: `catalogId` null keeps the title alone, "skip" drops it. */
  accept(picks: { id: number; catalogId: number | null; skip?: boolean }[]): number {
    let n = 0;
    this.db.transaction(() => {
      for (const p of picks) {
        const r = this.db.prepare("SELECT * FROM reading_import WHERE id = ?").get(p.id) as { title: string; chapter: number; status: ReadingStatus; score: number | null } | undefined;
        if (!r) continue;
        if (!p.skip) {
          this.add({ catalogId: p.catalogId, title: r.title, status: r.status, chapter: r.chapter, score: r.score });
          n++;
        }
        this.db.prepare("DELETE FROM reading_import WHERE id = ?").run(p.id);
      }
    })();
    return n;
  }
  dropImport = () => void this.db.prepare("DELETE FROM reading_import").run();

  /* ── Suggestions ── */

  private known(r: CatalogRow): Known {
    return { id: r.id, title: r.title, type: r.type, genres: JSON.parse(r.genres_json) as string[], tags: JSON.parse(r.tags_json) as [string, number][], rating: r.rating, votes: r.votes, completed: r.completed === null ? null : !!r.completed, latest: r.latest, recs: JSON.parse(r.recs_json) as [number, number][] };
  }
  private reads(): Read[] {
    const rows = this.db.prepare("SELECT * FROM reading_series WHERE catalog_id IS NOT NULL").all() as Row[];
    const cat = this.catalogue.rows(rows.map((r) => r.catalog_id!));
    return rows.flatMap((r) => {
      const c = cat.get(r.catalog_id!);
      return c ? [{ ...this.known(c), title: r.title, status: r.status, score: r.score, chapter: r.chapter, since: r.last_read_at ? (Date.now() - Date.parse(r.last_read_at)) / 86_400_000 : null }] : [];
    });
  }
  hands = () => getState<Record<string, number>>(this.db, "reading.hands", {});
  setHand(name: string, v: number) {
    const h = this.hands();
    if (v) h[name] = v;
    else delete h[name];
    setState(this.db, "reading.hands", h);
  }
  refuse(id: number, no: boolean) {
    if (no) this.db.prepare("INSERT OR REPLACE INTO reading_refused (catalog_id, at) VALUES (?, ?)").run(id, new Date().toISOString());
    else this.db.prepare("DELETE FROM reading_refused WHERE catalog_id = ?").run(id);
  }
  suggest(o: { over?: boolean; bold?: boolean; type?: string; n?: number } = {}): ReadingSuggestions {
    const { adult } = this.settings();
    const reads = this.reads();
    const all = (this.db.prepare("SELECT * FROM reading_catalog WHERE genres_json <> '[]'").all() as CatalogRow[]).map((r) => this.known(r));
    const taste = new Taste(reads, all, this.hands());
    const out = new Set([...(this.db.prepare("SELECT catalog_id FROM reading_refused").all() as { catalog_id: number }[]).map((r) => r.catalog_id), ...this.followed().keys()]);
    // The sequel of something not read yet, or the novel, is no discovery.
    const list = all
      .filter((k) => !out.has(k.id) && ["Manhwa", "Manhua", "Manga", "OEL"].includes(k.type ?? "") && (!o.type || k.type === o.type) && (adult || !isAdult(k.genres)) && (!o.over || (k.completed === true && (k.latest ?? 0) >= 20)))
      .flatMap((k) => {
        const j = taste.judge(k, { bold: o.bold });
        return j ? [{ k, ...j }] : [];
      });
    const best = spread(list, o.n ?? 24);
    const cards = new Map(this.cards(best.map((b) => b.k.id)).map((c) => [c.id, c]));
    return { list: best.map((b) => ({ card: cards.get(b.k.id)!, because: b.because.map((r) => r.title), shared: b.shared })), tastes: taste.tastes(), busy: !!this.feeding };
  }
  private feeding: Promise<void> | null = null;
  /** Looks for more to suggest: what the catalogue puts next to the series liked, and the best of the genres that come back. */
  feed(max = 8): Promise<void> {
    return (this.feeding ??= this.doFeed(max)
      .catch((e) => this.log("reading.feed", e))
      .then(() => void (this.feeding = null)));
  }
  private async doFeed(max: number) {
    const reads = this.reads();
    const all = (this.db.prepare("SELECT * FROM reading_catalog WHERE genres_json <> '[]'").all() as CatalogRow[]).map((r) => this.known(r));
    const taste = new Taste(reads, all, this.hands());
    const words = taste.tastes(30).filter((t) => t.weight > 0 && t.hand > -1);
    const genres = words.filter((w) => w.kind === "genre").slice(0, 3).map((w) => w.name);
    const tags = words.filter((w) => w.kind === "tag").slice(0, 3).map((w) => w.name);
    const { adult } = this.settings();
    const asks: Question[] = [...(genres.length > 1 ? [{ genres: genres.slice(0, 2) }, { genres: genres.slice(0, 2), state: "over" as const }] : []), ...tags.map((tag) => ({ tag }))].map((q) => ({ ...q, order: "rating" as const }));
    if (!asks.length) asks.push({ order: "month3_pos" }, { order: "rating", types: ["Manhwa"] });
    for (const q of asks) await this.catalogue.search({ ...q, adult }, false);
    // Then the records of the most promising ones: their tags make the choice finer.
    const out = this.followed();
    const pulled = new Map<number, number>();
    for (const r of reads) if (r.status !== "dropped") for (const [id, w] of r.recs) pulled.set(id, (pulled.get(id) ?? 0) + w);
    const thin = (this.db.prepare("SELECT * FROM reading_catalog WHERE detail = 0").all() as CatalogRow[]).filter((r) => !out.has(r.id));
    const ranked = thin
      .map((r) => ({ id: r.id, n: (taste.judge(this.known(r))?.score ?? -9) + (pulled.get(r.id) ?? 0) * 0.5 }))
      .sort((a, b) => b.n - a.n)
      .slice(0, max);
    for (const r of ranked) await this.catalogue.detail(r.id, false);
  }

  /* ── New chapters ── */

  /** Not at night: the hours of the quiet mode, whether it is on or not. */
  private asleep(now: Date) {
    const { night } = { ...ECO_DEFAULT, ...getState<Partial<EcoSettings>>(this.db, "eco.settings", {}) };
    return inWindow(now, night.from, night.to);
  }
  /** Every hour: the releases a few times a day, and a little of what is getting old. */
  async tick(now = new Date()) {
    if (this.asleep(now)) return;
    if (!this.db.prepare("SELECT 1 FROM reading_series").get()) return;
    void this.match();
    const last = getState<{ at: string } | null>(this.db, "reading.check", null);
    if (!last || now.getTime() - Date.parse(last.at) > 5.5 * 3_600_000) await this.check(now);
    const missing = this.db.prepare("SELECT s.catalog_id AS id FROM reading_series s LEFT JOIN reading_catalog c ON c.id = s.catalog_id WHERE s.catalog_id IS NOT NULL AND (c.detail IS NULL OR c.detail = 0) LIMIT 40").all() as { id: number }[];
    for (const m of missing) await this.learn(m.id);
    // Finished, renamed, licensed: a record is looked at again every two weeks.
    const old = this.db
      .prepare("SELECT c.id FROM reading_series s JOIN reading_catalog c ON c.id = s.catalog_id WHERE s.status IN ('reading', 'paused', 'planned') AND c.detail = 1 AND c.fetched_at < ? ORDER BY c.fetched_at LIMIT 4")
      .all(new Date(now.getTime() - 14 * 86_400_000).toISOString()) as { id: number }[];
    for (const o of old) await this.catalogue.detail(o.id, false);
    await this.feed(4);
    if (now.getHours() === 12) this.catalogue.sweep(now.getTime());
  }
  private checking: Promise<number> | null = null;
  check = (now = new Date()): Promise<number> => (this.checking ??= this.doCheck(now).finally(() => (this.checking = null)));
  private async doCheck(now: Date): Promise<number> {
    const followed = this.followed();
    const last = getState<{ at: string } | null>(this.db, "reading.check", null);
    if (!followed.size) return 0;
    const before = new Map(this.list().map((s) => [s.catalogId, s]));
    // Their days are those of another continent: one more is read again.
    const since = localDateMinus(1, last ? new Date(last.at) : now);
    for (let page = 1; page <= 6; page++) {
      const all = await this.catalogue.days(page);
      const by = new Map<number, ReadingRelease[]>();
      for (const x of all) if (followed.has(x.id)) by.set(x.id, [...(by.get(x.id) ?? []), x.release]);
      for (const [id, l] of by) this.keepReleases(id, l);
      if (!all.length || all.some((x) => x.release.day < since)) break;
    }
    setState(this.db, "reading.check", { at: now.toISOString() });
    const news = this.list().flatMap((s) => {
      const was = before.get(s.catalogId);
      // The first look at a series tells nothing new.
      if (!was || was.latest === null || s.latest === null || s.latest <= was.latest || s.mute || s.status !== "reading" || s.behind === 0) return [];
      return [{ s, from: Math.max(was.latest, s.chapter) }];
    });
    if (news.length) this.tell(news, now);
    return news.length;
  }
  private tell(news: { s: ReadingSeries; from: number }[], now: Date) {
    const { adult, notify } = this.settings();
    const name = (s: ReadingSeries) => (s.adult && !adult ? "une série masquée" : s.title);
    const line = ({ s, from }: { s: ReadingSeries; from: number }) => `${name(s)} ${Math.floor(from) + 1 < s.latest! ? `${Math.floor(from) + 1} à ${s.latest}` : s.latest}`;
    const lines = news.sort((a, b) => (b.s.lastReadAt ?? "").localeCompare(a.s.lastReadAt ?? "")).map(line);
    const title = news.length === 1 ? `Nouveau chapitre : ${lines[0]}` : `Nouveaux chapitres dans ${news.length} séries : ${lines.slice(0, 5).join(", ")}${lines.length > 5 ? ` et ${lines.length - 5} autres` : ""}`;
    this.bus.publish({ type: "reading.release", title, level: "info", data: { count: news.length, series: lines.join(", ") } });
    if (!notify) return;
    this.db
      .prepare("INSERT INTO activity (id, at, kind, title, detail, unit_id, link) VALUES (?, ?, 'reading', ?, ?, NULL, ?)")
      .run(`reading-${now.getTime()}`, now.toISOString(), news.length === 1 ? title : `Nouveaux chapitres dans ${news.length} séries`, news.length === 1 ? null : lines.join(", ").slice(0, 500), news.length === 1 ? `/reading/s/${news[0]!.s.id}` : "/reading");
  }

  /* ── The balance ── */

  stats(now = new Date()): ReadingStats {
    const { minutes } = this.settings();
    const from = localDateMinus(364, now);
    const logs = this.db.prepare("SELECT l.*, s.title, s.catalog_id FROM reading_log l JOIN reading_series s ON s.id = l.series_id WHERE l.read = 1 ORDER BY l.id").all() as (LogRow & { title: string; catalog_id: number | null })[];
    const cat = this.catalogue.rows([...new Set(logs.flatMap((l) => l.catalog_id ?? []))]);
    const day = new Map<string, number>();
    const genres = new Map<string, number>();
    const types = new Map<string, number>();
    const top = new Map<number, { id: number; title: string; catalogId: number | null; n: number }>();
    const hours = Array.from({ length: 24 }, () => 0);
    const month = localDateMinus(29, now);
    let chapters = 0;
    for (const l of logs) {
      const n = count(l);
      day.set(l.day, (day.get(l.day) ?? 0) + n);
      if (l.day < from) continue;
      chapters += n;
      hours[new Date(l.at).getHours()]! += n;
      const c = cat.get(l.catalog_id ?? -1);
      for (const g of c ? (JSON.parse(c.genres_json) as string[]) : []) genres.set(g, (genres.get(g) ?? 0) + n);
      if (c?.type) types.set(c.type, (types.get(c.type) ?? 0) + n);
      if (l.day >= month) {
        const t = top.get(l.series_id) ?? { id: l.series_id, title: l.title, catalogId: l.catalog_id, n: 0 };
        t.n += n;
        top.set(l.series_id, t);
      }
    }
    const heat = Array.from({ length: 365 }, (_, i) => localDateMinus(364 - i, now)).map((d) => ({ day: d, v: day.get(d) ?? 0 }));
    // Weeks start on Monday; the current one is the last.
    const monday = (now.getDay() + 6) % 7;
    const weeks = Array.from({ length: 26 }, (_, i) => {
      const start = monday + (25 - i) * 7;
      const week = localDateMinus(start, now);
      let n = 0;
      for (let k = 0; k < 7 && start - k >= 0; k++) n += day.get(localDateMinus(start - k, now)) ?? 0;
      return { week, n };
    });
    const days = [...day.keys()].sort();
    let best = 0;
    let run = 0;
    let prev = "";
    for (const d of days) {
      run = prev && localDateMinus(1, new Date(`${d}T12:00:00`)) === prev ? run + 1 : 1;
      best = Math.max(best, run);
      prev = d;
    }
    const sorted = (m: Map<string, number>) => [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
    return {
      chapters,
      minutes: Math.round(chapters * minutes),
      days: days.filter((d) => d >= from).length,
      streak: countStreak(new Set(days), now),
      best,
      finished: (this.db.prepare("SELECT id, title, finished_on, chapter, catalog_id FROM reading_series WHERE status = 'done' AND finished_on IS NOT NULL ORDER BY finished_on DESC LIMIT 60").all() as Row[]).map((r) => ({ id: r.id, title: r.title, day: r.finished_on!, chapters: Math.round(r.chapter), catalogId: r.catalog_id })),
      weeks,
      heat,
      genres: sorted(genres).slice(0, 12),
      types: sorted(types),
      hours,
      top: [...top.values()].sort((a, b) => b.n - a.n).slice(0, 8),
    };
  }
}
/** Chapters of one step: 12 to 12.5 is one. */
const count = (l: Pick<LogRow, "from_ch" | "to_ch">) => Math.max(1, Math.round(l.to_ch - l.from_ch));
