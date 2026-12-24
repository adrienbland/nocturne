import type { ReadingCard, ReadingOfficial, ReadingRelease, ReadingStatus } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MIME, type PictureType, readPicture } from "./svg.js";
import { fold, readChapter } from "./reading-text.js";

/**
 * The catalogue: MangaUpdates (https://api.mangaupdates.com), a public index of what exists and what
 * came out. Its rules, kept here: one request at a time with a pause between two, answers kept, a wait
 * when it asks for one, a link back wherever its data is shown, no copy in bulk. It says that a chapter
 * exists, never where; what it writes of the groups behind a release is not kept.
 *
 * Nothing of the user goes with a request: not a name, not an address, not what is followed (the new
 * releases are asked for all at once, by day). READING_USER_AGENT replaces the name given.
 */
const API = "https://api.mangaupdates.com/v1";
const COVERS = "cdn.mangaupdates.com";
const AGENT = () => process.env.READING_USER_AGENT || "reading-tracker/1.0 (self-hosted, personal use)";
const DAY = 86_400_000;

/** Never asked for, never shown, whatever the settings. */
const NEVER = ["Lolicon", "Shotacon"];
/** Behind the "adult" setting. */
export const ADULT = ["Adult", "Hentai", "Smut"];
export const TYPES = ["Manhwa", "Manhua", "Manga", "OEL"];
export const GENRES = "Action,Adventure,Comedy,Drama,Ecchi,Fantasy,Gender Bender,Harem,Historical,Horror,Josei,Martial Arts,Mature,Mecha,Mystery,Psychological,Romance,School Life,Sci-fi,Seinen,Shoujo,Shoujo Ai,Shounen,Shounen Ai,Slice of Life,Sports,Supernatural,Tragedy,Yaoi,Yuri".split(",");
export const isAdult = (genres: string[]) => genres.some((g) => ADULT.includes(g));
const banned = (genres: string[]) => genres.some((g) => NEVER.includes(g));

/* ── Where it is published in English, officially ── */

interface House {
  name: string;
  /** Its name in the catalogue. */
  is: RegExp;
  host: RegExp;
  home: string;
  search?: string;
}
const HOUSES: House[] = [
  { name: "WEBTOON", is: /webtoon/i, host: /(^|\.)webtoons\.com$/, home: "https://www.webtoons.com/en/", search: "https://www.webtoons.com/en/search?keyword=" },
  { name: "Tapas", is: /^tapas/i, host: /(^|\.)tapas\.io$/, home: "https://tapas.io/", search: "https://tapas.io/search?q=" },
  { name: "Tappytoon", is: /tappytoon/i, host: /(^|\.)tappytoon\.com$/, home: "https://www.tappytoon.com/en/" },
  { name: "Lezhin", is: /lezhin/i, host: /(^|\.)lezhin(us)?\.com$/, home: "https://www.lezhinus.com/en/", search: "https://www.lezhinus.com/en/search?t=all&q=" },
  { name: "Manta", is: /^manta\b/i, host: /(^|\.)manta\.net$/, home: "https://manta.net/en/", search: "https://manta.net/en/search?q=" },
  { name: "Pocket Comics", is: /pocket ?comics/i, host: /(^|\.)pocketcomics\.com$/, home: "https://www.pocketcomics.com/" },
  { name: "Toomics", is: /toomics/i, host: /(^|\.)toomics\.com$/, home: "https://toomics.com/en/" },
  { name: "INKR", is: /^inkr/i, host: /(^|\.)inkr\.com$/, home: "https://comics.inkr.com/" },
  { name: "MANGA Plus", is: /manga ?plus/i, host: /^mangaplus\.shueisha\.co\.jp$/, home: "https://mangaplus.shueisha.co.jp/", search: "https://mangaplus.shueisha.co.jp/search_result?keyword=" },
  { name: "K MANGA", is: /^k[- ]?manga/i, host: /^kmanga\.kodansha\.com$/, home: "https://kmanga.kodansha.com/", search: "https://kmanga.kodansha.com/search?keyword=" },
  { name: "VIZ", is: /^viz\b/i, host: /(^|\.)viz\.com$/, home: "https://www.viz.com/", search: "https://www.viz.com/search?search=" },
  { name: "Yen Press", is: /yen press|ize press|^jy$/i, host: /(^|\.)yenpress\.com$/, home: "https://yenpress.com/", search: "https://yenpress.com/search?q=" },
  { name: "Kodansha", is: /kodansha (usa|comics)|^vertical/i, host: /(^|\.)kodansha\.us$/, home: "https://kodansha.us/", search: "https://kodansha.us/search/?q=" },
  { name: "Seven Seas", is: /seven seas/i, host: /(^|\.)sevenseasentertainment\.com$/, home: "https://sevenseasentertainment.com/", search: "https://sevenseasentertainment.com/?s=" },
  { name: "Dark Horse", is: /dark horse/i, host: /(^|\.)darkhorse\.com$/, home: "https://www.darkhorse.com/", search: "https://www.darkhorse.com/search/" },
  { name: "TOKYOPOP", is: /tokyopop/i, host: /(^|\.)tokyopop\.com$/, home: "https://www.tokyopop.com/", search: "https://www.tokyopop.com/search?q=" },
  { name: "Square Enix", is: /square enix/i, host: /(^|\.)square-enix-games\.com$/, home: "https://squareenixmangaandbooks.square-enix-games.com/" },
];
const houseOf = (name: string) => HOUSES.find((h) => h.is.test(name));

/** The summary without its lists of links, and the English publishers it links to. */
export function readAbout(text: string): { about: string; links: { name: string; url: string }[] } {
  const links: { name: string; url: string }[] = [];
  const cut = text.search(/\*\*\s*(original|official|physical|digital|english)\b/i);
  const tail = cut >= 0 ? text.slice(cut) : "";
  for (const [, label, url] of tail.matchAll(/\[([^\]]{1,80})\]\((https?:\/\/[^)\s]+)\)/g)) {
    let u: URL;
    try {
      u = new URL(url!);
    } catch {
      continue;
    }
    const house = HOUSES.find((h) => h.host.test(u.hostname));
    // The same publisher has a page a language: the English one only.
    const foreign = /^\/(?!en\b)([a-z]{2})(-[a-z]+)?\//.test(u.pathname) || !/^(en|english|official|digital|viz|webtoon|tapas|tappytoon|lezhin|manta|k manga|manga plus|yen press|pocket comics|vol)/i.test(label!.trim());
    if (house && !foreign && !links.some((l) => l.name === house.name)) links.push({ name: house.name, url: u.href });
  }
  const about = (cut >= 0 ? text.slice(0, cut) : text)
    .replace(/^\s*from [^:\n]{2,40}:\s*/i, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[*_]{1,3}([^*_\n]+)[*_]{1,3}/g, "$1")
    .replace(/\\([~*_])/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { about, links };
}
export function officialOf(title: string, publishers: string[], links: { name: string; url: string }[]): ReadingOfficial[] {
  const out: ReadingOfficial[] = links.map((l) => ({ ...l, exact: true }));
  for (const p of publishers) {
    const h = houseOf(p);
    if (h && !out.some((o) => o.name === h.name)) out.push({ name: h.name, url: h.search ? h.search + encodeURIComponent(title) : h.home, exact: false });
  }
  return out;
}

/* ── What the catalogue answers ── */

interface ApiImage {
  url?: { original?: string | null; thumb?: string | null } | null;
}
export interface ApiSeries {
  series_id: number;
  title: string;
  url?: string;
  description?: string | null;
  image?: ApiImage | null;
  type?: string | null;
  year?: string | null;
  bayesian_rating?: number | null;
  rating_votes?: number | null;
  genres?: { genre: string }[];
  associated?: { title: string }[];
  categories?: { category: string; votes: number }[];
  latest_chapter?: number | null;
  status?: string | null;
  completed?: boolean | null;
  related_series?: { related_series_id: number; related_series_name: string; relation_type: string }[];
  authors?: { name: string; type: string }[];
  publishers?: { publisher_name: string; type: string }[];
  recommendations?: { series_id: number; series_name: string; weight: number; series_image?: ApiImage }[];
  category_recommendations?: { series_id: number; series_name: string; weight: number; series_image?: ApiImage }[];
}
interface ApiRelease {
  record: { chapter: string | null; volume: string | null; release_date: string; groups?: { name: string }[] };
  metadata?: { series?: { series_id: number } | null };
}

export interface CatalogRow {
  id: number;
  title: string;
  url: string | null;
  type: string | null;
  year: string | null;
  description: string;
  rating: number | null;
  votes: number;
  genres_json: string;
  tags_json: string;
  alt_json: string;
  authors_json: string;
  publishers_json: string;
  related_json: string;
  recs_json: string;
  state: string;
  latest: number | null;
  completed: number | null;
  cover_url: string | null;
  detail: number;
  fetched_at: string;
}
export interface Question {
  text?: string;
  types?: string[];
  genres?: string[];
  /** Its words are in the tags voted by the readers: "Regression", "Weak to Strong"… */
  tag?: string;
  state?: "any" | "over" | "going";
  year?: string;
  rating?: number;
  order?: "score" | "rating" | "year" | "week_pos" | "month3_pos" | "date_added" | "title";
  page?: number;
  adult?: boolean;
}

export class CatalogueAway extends Error {
  status = 503;
}

type Fetch = typeof fetch;
export class Catalogue {
  private urgent: (() => Promise<void>)[] = [];
  private quiet: (() => Promise<void>)[] = [];
  private running = false;
  private last = 0;
  private until = 0;
  constructor(
    private db: Database.Database,
    dataDir: string,
    private get: Fetch = (...a) => fetch(...a),
    /** Milliseconds between two requests: the catalogue allows two a second. */
    private pause = 1200,
  ) {
    this.dir = join(dataDir, "reading", "covers");
  }
  private dir: string;

  /** Requests waiting for their turn. */
  waiting = () => this.quiet.length + this.urgent.length;

  /** One request at a time; what somebody waits for goes first. */
  private ask<T>(path: string, body?: object, now = true): Promise<T> {
    if (Date.now() < this.until && now) return Promise.reject(new CatalogueAway("Le catalogue demande d'attendre un peu. Réessaie dans une minute."));
    return new Promise<T>((done, fail) => {
      (now ? this.urgent : this.quiet).push(async () => {
        try {
          done(await this.send<T>(path, body));
        } catch (e) {
          fail(e);
        }
      });
      void this.turn();
    });
  }
  private async turn() {
    if (this.running) return;
    this.running = true;
    try {
      for (let job; (job = this.urgent.shift() ?? this.quiet.shift()); ) {
        const wait = Math.max(this.last + this.pause, Math.min(this.until, Date.now() + 120_000)) - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait).unref());
        this.last = Date.now();
        await job();
      }
    } finally {
      this.running = false;
    }
  }
  private async send<T>(path: string, body?: object): Promise<T> {
    let r: Response;
    try {
      r = await this.get(`${API}${path}`, {
        method: body ? "POST" : "GET",
        headers: { "user-agent": AGENT(), accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new CatalogueAway("Le catalogue ne répond pas. Tes lectures, elles, sont toujours là.");
    }
    if (r.status === 429 || r.status === 503) {
      const s = Number(r.headers.get("retry-after"));
      this.until = Date.now() + Math.min(3_600_000, (s > 0 ? s : 30) * 1000);
      throw new CatalogueAway("Le catalogue demande d'attendre un peu. Réessaie dans une minute.");
    }
    if (!r.ok) throw Object.assign(new CatalogueAway(`Le catalogue a refusé la demande (${r.status}).`), { status: r.status === 404 ? 404 : 502 });
    return (await r.json()) as T;
  }

  /* ── Kept answers ── */

  row = (id: number) => this.db.prepare("SELECT * FROM reading_catalog WHERE id = ?").get(id) as CatalogRow | undefined;
  rows(ids: number[]): Map<number, CatalogRow> {
    const out = new Map<number, CatalogRow>();
    const one = this.db.prepare("SELECT * FROM reading_catalog WHERE id = ?");
    for (const id of ids) {
      const r = one.get(id) as CatalogRow | undefined;
      if (r) out.set(id, r);
    }
    return out;
  }

  private keep(s: ApiSeries, detail: boolean) {
    const now = new Date().toISOString();
    const genres = (s.genres ?? []).map((g) => g.genre);
    const cover = s.image?.url?.original ?? s.image?.url?.thumb ?? null;
    if (detail) {
      const tags = (s.categories ?? []).filter((c) => c.votes > 0).sort((a, b) => b.votes - a.votes).slice(0, 30).map((c) => [c.category, c.votes]);
      const recs = [...(s.recommendations ?? []), ...(s.category_recommendations ?? [])];
      const top = Math.max(1, ...recs.map((r) => r.weight || 0));
      const seen = new Set<number>();
      const list = recs.filter((r) => r.series_id && !seen.has(r.series_id) && seen.add(r.series_id)).slice(0, 16);
      for (const r of list) this.glimpse(r.series_id, r.series_name, r.series_image?.url?.original ?? null, now);
      this.db
        .prepare(
          `INSERT INTO reading_catalog (id, title, url, type, year, description, rating, votes, genres_json, tags_json, alt_json, authors_json, publishers_json, related_json, recs_json, state, latest, completed, cover_url, detail, fetched_at, used_at)
           VALUES (@id, @title, @url, @type, @year, @description, @rating, @votes, @genres, @tags, @alt, @authors, @publishers, @related, @recs, @state, @latest, @completed, @cover, 1, @now, @now)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, url = excluded.url, type = excluded.type, year = excluded.year, description = excluded.description, rating = excluded.rating, votes = excluded.votes,
             genres_json = excluded.genres_json, tags_json = excluded.tags_json, alt_json = excluded.alt_json, authors_json = excluded.authors_json, publishers_json = excluded.publishers_json, related_json = excluded.related_json,
             recs_json = excluded.recs_json, state = excluded.state, latest = excluded.latest, completed = excluded.completed, cover_url = excluded.cover_url, detail = 1, fetched_at = excluded.fetched_at, used_at = excluded.used_at`,
        )
        .run({
          id: s.series_id,
          title: tidy(s.title),
          url: s.url ?? null,
          type: s.type ?? null,
          year: s.year ?? null,
          description: (s.description ?? "").slice(0, 8000),
          rating: s.bayesian_rating ?? null,
          votes: s.rating_votes ?? 0,
          genres: JSON.stringify(genres),
          tags: JSON.stringify(tags),
          alt: JSON.stringify((s.associated ?? []).map((a) => tidy(a.title)).slice(0, 40)),
          authors: JSON.stringify([...new Set((s.authors ?? []).map((a) => a.name))].slice(0, 6)),
          publishers: JSON.stringify((s.publishers ?? []).filter((p) => p.type === "English").map((p) => p.publisher_name)),
          related: JSON.stringify((s.related_series ?? []).map((r) => ({ id: r.related_series_id, title: tidy(r.related_series_name), relation: r.relation_type })).slice(0, 20)),
          recs: JSON.stringify(list.map((r) => [r.series_id, Math.round(((r.weight || 0) / top) * 100) / 100])),
          state: (s.status ?? "").replace(/\\([~*_])/g, "$1").slice(0, 1000),
          latest: s.latest_chapter ?? null,
          completed: s.completed === undefined || s.completed === null ? null : s.completed ? 1 : 0,
          cover,
          now,
        });
    } else
      this.db
        .prepare(
          `INSERT INTO reading_catalog (id, title, url, type, year, description, rating, votes, genres_json, cover_url, fetched_at, used_at) VALUES (@id, @title, @url, @type, @year, @description, @rating, @votes, @genres, @cover, @now, @now)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, url = excluded.url, type = excluded.type, year = excluded.year, rating = excluded.rating, votes = excluded.votes, genres_json = excluded.genres_json,
             description = CASE WHEN detail = 1 THEN description ELSE excluded.description END, cover_url = COALESCE(excluded.cover_url, cover_url), used_at = excluded.used_at`,
        )
        .run({ id: s.series_id, title: tidy(s.title), url: s.url ?? null, type: s.type ?? null, year: s.year ?? null, description: (s.description ?? "").slice(0, 8000), rating: s.bayesian_rating ?? null, votes: s.rating_votes ?? 0, genres: JSON.stringify(genres), cover, now });
  }
  /** Only its name and its cover are known. */
  private glimpse(id: number, title: string, cover: string | null, now: string) {
    this.db.prepare("INSERT OR IGNORE INTO reading_catalog (id, title, cover_url, fetched_at, used_at) VALUES (?, ?, ?, ?, ?)").run(id, tidy(title), cover, now, now);
  }

  /** A search, kept a day (a week when nothing was typed: the shelves of the catalogue move slowly). */
  async search(q: Question, now = true): Promise<{ ids: number[]; aka: Record<number, string>; total: number; per: number }> {
    const per = 40;
    const types = q.types?.length ? q.types.filter((t) => TYPES.includes(t)) : TYPES;
    const text = q.text?.trim().slice(0, 120) ?? "";
    const body = {
      ...(text ? { search: text, stype: "title" } : {}),
      type: types,
      ...(q.genres?.length ? { genre: q.genres } : {}),
      ...(q.tag ? { category: [q.tag] } : {}),
      exclude_genre: [...NEVER, ...(q.adult ? [] : ADULT)],
      ...(q.year ? { year: q.year } : {}),
      ...(q.state === "over" ? { filters: ["completed"] } : {}),
      orderby: q.order ?? (text ? "score" : "month3_pos"),
      page: q.page ?? 1,
      perpage: per,
    };
    const res = await this.asked(body, text ? DAY : 7 * DAY, now);
    if (q.state !== "going") return { ...res, per };
    // The catalogue only knows how to ask for finished ones: they are taken away.
    const over = new Set((await this.asked({ ...body, filters: ["completed"], page: 1, perpage: 100 }, 7 * DAY, now)).ids);
    return { ...res, ids: res.ids.filter((id) => !over.has(id)), per };
  }
  private async asked(body: object, keep: number, now: boolean) {
    const key = createHash("sha1").update(JSON.stringify(body)).digest("hex");
    const had = this.db.prepare("SELECT at, total, ids_json FROM reading_asked WHERE key = ?").get(key) as { at: string; total: number; ids_json: string } | undefined;
    if (had && Date.now() - Date.parse(had.at) < keep) {
      const { ids, aka } = JSON.parse(had.ids_json) as { ids: number[]; aka: Record<number, string> };
      return { ids, aka, total: had.total };
    }
    const r = await this.ask<{ total_hits: number; results: { record: ApiSeries; hit_title: string | null }[] }>("/series/search", body, now);
    const good = r.results.filter((x) => !banned((x.record.genres ?? []).map((g) => g.genre)));
    const aka: Record<number, string> = {};
    this.db.transaction(() => {
      for (const x of good) {
        this.keep(x.record, false);
        if (x.hit_title && fold(x.hit_title) !== fold(x.record.title)) aka[x.record.series_id] = tidy(x.hit_title);
      }
      this.db.prepare("INSERT OR REPLACE INTO reading_asked (key, at, total, ids_json) VALUES (?, ?, ?, ?)").run(key, new Date().toISOString(), r.total_hits, JSON.stringify({ ids: good.map((x) => x.record.series_id), aka }));
    })();
    return { ids: good.map((x) => x.record.series_id), aka, total: r.total_hits };
  }

  /** The whole record. */
  async detail(id: number, now = true): Promise<CatalogRow | null> {
    const s = await this.ask<ApiSeries>(`/series/${id}`, undefined, now);
    if (banned((s.genres ?? []).map((g) => g.genre))) return null;
    this.db.transaction(() => this.keep(s, true))();
    return this.row(id) ?? null;
  }

  /** What came out in the past, for the pace of a series. */
  async history(id: number, now = false): Promise<ReadingRelease[]> {
    const r = await this.ask<{ results: ApiRelease[] }>("/releases/search", { search: String(id), search_type: "series", orderby: "date", asc: "desc", perpage: 60 }, now);
    return r.results.flatMap((x) => release(x) ?? []);
  }
  /** Everything that came out, two days a page, the newest first. */
  async days(page: number): Promise<{ id: number; release: ReadingRelease }[]> {
    const r = await this.ask<{ results: ApiRelease[] }>(`/releases/days?page=${page}&include_metadata=true`, undefined, false);
    return r.results.flatMap((x) => {
      const id = x.metadata?.series?.series_id;
      const rel = release(x);
      return id && rel ? [{ id, release: rel }] : [];
    });
  }

  /* ── Covers, fetched once, given by this server ── */

  private bad = new Map<number, number>();
  private fetching = new Map<number, Promise<{ data: Buffer; mime: string } | null>>();
  private file(id: number): { data: Buffer; mime: string } | null {
    for (const ext of ["jpg", "png", "webp", "gif"] as PictureType[]) {
      const p = join(this.dir, `${id}.${ext}`);
      if (existsSync(p)) return { data: readFileSync(p), mime: MIME[ext] };
    }
    return null;
  }
  async cover(id: number): Promise<{ data: Buffer; mime: string } | null> {
    const had = this.file(id);
    if (had) return had;
    if (Date.now() - (this.bad.get(id) ?? 0) < 3_600_000) return null;
    const url = this.row(id)?.cover_url;
    if (!url) return null;
    const p = this.fetching.get(id) ?? this.lane(() => this.take(id, url)).finally(() => this.fetching.delete(id));
    this.fetching.set(id, p);
    return p;
  }
  /** Two covers at a time. */
  private lanes: Promise<unknown>[] = [Promise.resolve(), Promise.resolve()];
  private at = 0;
  private lane<T>(f: () => Promise<T>): Promise<T> {
    const i = this.at++ % this.lanes.length;
    const p = this.lanes[i]!.then(f);
    this.lanes[i] = p.catch(() => undefined);
    return p;
  }
  private async take(id: number, url: string) {
    try {
      const u = new URL(url);
      if (u.protocol !== "https:" || u.hostname !== COVERS) throw new Error("not a cover");
      const r = await this.get(u.href, { headers: { "user-agent": AGENT(), accept: "image/*" }, redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(String(r.status));
      const pic = readPicture(Buffer.from(await r.arrayBuffer()));
      if (pic.type === "svg" || pic.type === "ico") throw new Error("not a photo");
      mkdirSync(this.dir, { recursive: true });
      const p = join(this.dir, `${id}.${pic.type}`);
      writeFileSync(`${p}.part`, pic.data);
      renameSync(`${p}.part`, p);
      return { data: pic.data, mime: MIME[pic.type] };
    } catch {
      this.bad.set(id, Date.now());
      return null;
    }
  }

  /** What was only passed by two months ago is let go, covers included. */
  sweep(now = Date.now()) {
    const old = new Date(now - 60 * DAY).toISOString();
    this.db.prepare("DELETE FROM reading_asked WHERE at < ?").run(new Date(now - 8 * DAY).toISOString());
    this.db.prepare("DELETE FROM reading_catalog WHERE used_at < ? AND id NOT IN (SELECT catalog_id FROM reading_series WHERE catalog_id IS NOT NULL)").run(old);
    if (!existsSync(this.dir)) return;
    const known = new Set((this.db.prepare("SELECT id FROM reading_catalog").all() as { id: number }[]).map((r) => r.id));
    for (const f of readdirSync(this.dir)) if (!known.has(Number.parseInt(f, 10))) rmSync(join(this.dir, f), { force: true });
  }

  card(r: CatalogRow, mine: { id: number; status: ReadingStatus } | undefined, aka: string | null = null): ReadingCard {
    const genres = JSON.parse(r.genres_json) as string[];
    return {
      id: r.id,
      title: r.title,
      aka,
      type: r.type,
      year: r.year,
      genres,
      rating: r.rating,
      votes: r.votes,
      cover: !!r.cover_url,
      adult: isAdult(genres),
      completed: r.completed === null ? null : !!r.completed,
      latest: r.latest,
      about: readAbout(r.description).about.slice(0, 260),
      mine: mine?.id ?? null,
      status: mine?.status ?? null,
    };
  }
}

const tidy = (s: string) =>
  s
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/[\s\u00a0]+/g, " ")
    .trim()
    .slice(0, 300);

function release(x: ApiRelease): ReadingRelease | null {
  const ch = readChapter(x.record.chapter);
  if (!ch || !/^\d{4}-\d{2}-\d{2}$/.test(x.record.release_date)) return null;
  return { day: x.record.release_date, ...ch, official: (x.record.groups ?? []).some((g) => !!houseOf(g.name)) };
}
