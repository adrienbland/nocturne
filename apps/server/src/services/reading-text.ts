import type { ReadingStatus } from "@nocturne/shared";

/**
 * Titles, chapters, addresses and lists, read as text. Nothing here opens an address: a page is
 * known by the two words the browser gives, its title and where it is.
 */

/* ── Titles ── */

/** "The Beginning After the End (Webtoon)" and "beginning after the end" are the same. */
export const fold = (s: string) =>
  s
    .replace(/[\u2018\u2019\u02bc\u00b4`']/g, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\((?:webtoon|manhwa|manhua|manga|comic|official|novel|season \d+)\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\bthe |^(a|an) /g, "")
    .trim();

const pairs = (s: string) => {
  const t = s.replace(/ /g, "");
  const out = new Map<string, number>();
  for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
  return out;
};
const dice = (a: string, b: string) => {
  const [x, y] = [pairs(a), pairs(b)];
  let same = 0;
  let all = 0;
  for (const [k, n] of x) ((all += n), (same += Math.min(n, y.get(k) ?? 0)));
  for (const n of y.values()) all += n;
  return all ? (2 * same) / all : 0;
};
/** How much two titles are the same, 0 to 1. */
export function likeness(a: string, b: string): number {
  const [x, y] = [fold(a), fold(b)];
  if (!x || !y) return 0;
  if (x === y || x.replace(/ /g, "") === y.replace(/ /g, "")) return 1;
  const [wx, wy] = [new Set(x.split(" ")), new Set(y.split(" "))];
  const both = [...wx].filter((w) => wy.has(w)).length;
  const words = (2 * both) / (wx.size + wy.size);
  const letters = dice(x, y);
  let n = Math.max(letters, 0.55 * words + 0.45 * letters);
  // A sequel is not the first one: "Tower" and "Tower 2" stay apart.
  const [nx, ny] = [x.match(/\d+/g)?.join() ?? "", y.match(/\d+/g)?.join() ?? ""];
  if (nx !== ny) n = Math.min(n, 0.84);
  return Math.min(n, 0.99);
}
export const bestOf = (title: string, names: string[]) => Math.max(0, ...names.map((n) => likeness(title, n)));

/* ── Chapters ── */

/** "316-317", "12.5", "311 + Afterword", "Ch. 7": the first and the last number. null when there is none. */
export function readChapter(s: string | null | undefined): { from: number; to: number } | null {
  const m = /(\d{1,5}(?:\.\d{1,2})?)(?:\s*[-–~]\s*(\d{1,5}(?:\.\d{1,2})?))?/.exec(s ?? "");
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? from : Number(m[2]);
  return to >= from ? { from, to } : { from, to: from };
}

const WORD = "(?:chapters?|chap|ch|episodes?|epis|eps?|kapitel|capitulo|capítulo|chapitre)";
/** The word stands alone, or right after a separator: "epilogue" is not an episode. */
const IN_TITLE = new RegExp(`(?:^|[^\\p{L}])${WORD}[.:]?\\s*#?\\s*(\\d{1,4}(?:\\.\\d{1,2})?)(?![\\d])`, "iu");
const IN_PATH = new RegExp(`(^|[/_.-])(${WORD}[-_./]?)(\\d{1,4})(?:([-_.])(\\d)(?=$|[/?#]))?(?=$|[/?#_.-])`, "i");
const SEASON = /\b(?:s|season|part)\s?\.?\s?(\d{1,2})\b/i;
const NOISE = new Set("read reading manga manhwa manhua webtoon webtoons webcomic comic comics online free english eng en raw raws scan scans scanlation latest official team hd page all chapters updated".split(" "));

export interface Page {
  /** What stays the same from one chapter to the next. */
  key: string | null;
  names: string[];
  chapter: number | null;
  /** The chapter counts from the start of a season: not to be trusted alone. */
  season: boolean;
  /** The address with `{n}` in place of the chapter, when it is that simple. */
  template: string | null;
}

/** Words of an address that name a kind of page, not a story. */
const PLACES = /^(viewer?|reader|read|series?|titles?|comics?|manga|manhwa|manhua|webtoons?|chapters?|episodes?|content|detail|story|book|index|home|library)$/i;
const sayable = (s: string) => {
  const words = s.split(/\s+/).filter(Boolean);
  while (words.length && NOISE.has(fold(words[0]!))) words.shift();
  while (words.length && NOISE.has(fold(words.at(-1)!))) words.pop();
  return words.join(" ").replace(/^[\s\-–—:|,.]+|[\s\-–—:|,]+$/g, "").trim();
};

/** The title of a tab and its address: which series, which chapter. */
export function readPage(address: string, title: string): Page {
  let url: URL | null = null;
  try {
    const u = new URL(address);
    if (u.protocol === "https:" || u.protocol === "http:") url = u;
  } catch {
    /* shared as text only */
  }
  const names: string[] = [];
  const add = (s: string) => {
    const n = sayable(s);
    if (fold(n).length > 1 && !names.some((x) => fold(x) === fold(n))) names.push(n);
  };
  const host = url?.hostname.replace(/^(www|m|mobile)\./, "").toLowerCase() ?? "";
  const site = fold(host.split(".").slice(0, -1).join("")).replace(/ /g, "");

  // The address: where the chapter is written, and what comes before it.
  let chapter: number | null = null;
  let key: string | null = null;
  let template: string | null = null;
  let slug = "";
  if (url) {
    const path = decodeURIComponent(safe(url.pathname));
    const m = IN_PATH.exec(path);
    const asked = ["chapter", "chapter_no", "ep", "episode", "episode_no", "no"].map((k) => [k, url!.searchParams.get(k)] as const).find(([, v]) => v && /^\d{1,4}(\.\d)?$/.test(v));
    if (m) {
      chapter = Number(`${m[3]}${m[5] ? `.${m[5]}` : ""}`);
      const before = path.slice(0, m.index);
      slug = before;
      const after = path.slice(m.index + m[0].length);
      // Something else changes with each chapter (a long number, a hash): the address cannot be guessed.
      const own = /\d{4,}|[0-9a-f]{8,}/i.test(after) || (asked && Number(asked[1]) !== chapter);
      const raw = IN_PATH.exec(url.pathname);
      if (!own && raw && !m[5]) template = `${url.origin}${url.pathname.slice(0, raw.index)}${raw[1]}${raw[2]}{n}${url.pathname.slice(raw.index + raw[0].length)}${asked ? url.search.replace(`${asked[0]}=${asked[1]}`, `${asked[0]}={n}`) : url.search}`;
      if (template && raw && raw[3] !== String(Number(raw[3]))) template = null;
    } else {
      const last = /^(.*\/[^/]*\p{L}[^/]*)\/(\d{1,4})(?:\/)?$/u.exec(path);
      if (asked) ((chapter = Number(asked[1])), (slug = path), (template = `${url.origin}${url.pathname}${url.search.replace(`${asked[0]}=${asked[1]}`, `${asked[0]}={n}`)}`));
      else if (last) ((chapter = Number(last[2])), (slug = last[1]!), (template = `${url.origin}${url.pathname.replace(/\d{1,4}\/?$/, "")}{n}`));
      else slug = path;
    }
    const parts = slug.split("/").filter((p) => /\p{L}{2}/u.test(p));
    const own = parts.at(-1)?.replace(/[-_.]+$/, "") ?? "";
    if (own && !NOISE.has(own.toLowerCase()) && !PLACES.test(own)) {
      key = `${host}/${parts.slice(0, -1).concat(own).join("/")}`.toLowerCase().slice(0, 300);
      const words = own
        .replace(/[-_.+]+/g, " ")
        .split(" ")
        // An identifier stuck to the name: "solo-leveling-3f9a2c11".
        .filter((w) => !(/\d/.test(w) && (/[a-z]/i.test(w) ? w.length >= 5 : w.length >= 5)))
        .join(" ");
      if (words.split(" ").length > 1 || words.length > 3) add(words.replace(/\b\p{L}/gu, (c) => c.toUpperCase()));
    }
  }

  // The title of the tab, cut at its separators, without the name of the site.
  const clean = title.replace(/\s+/g, " ").trim();
  const t = IN_TITLE.exec(clean) ?? /(?:^|\s)#\s?(\d{1,4}(?:\.\d)?)(?!\d)/.exec(clean);
  const fromTitle: string[] = [];
  for (const part of clean.split(/\s+[|–—·•»:-]\s+|\s*[|»]\s*/)) {
    const cut = part.search(IN_TITLE);
    const words = (cut >= 0 ? part.slice(0, cut + 1).replace(/[^\p{L}\p{N})!?.]+$/u, "") : part).replace(SEASON, cut >= 0 ? "" : "$&").replace(/\[[^\]]*\]/g, " ");
    const n = sayable(words);
    const f = fold(n).replace(/ /g, "");
    if (f.length < 2 || (site && (f === site || site.includes(f) || (f.includes(site) && f.length < site.length + 8)))) continue;
    if (/^\d+$/.test(f)) continue;
    fromTitle.push(n);
  }
  if (t) chapter = Number(t[1]);
  // The name in the title keeps its capitals and its apostrophes: it goes first when both say the same.
  const slugName = names.shift();
  for (const n of fromTitle) add(n);
  if (slugName) {
    const twin = names.findIndex((n) => likeness(n, slugName) > 0.8);
    if (twin > 0) names.unshift(...names.splice(twin, 1));
    else if (twin < 0) names.push(slugName);
  }
  if (!key && host && names[0]) key = `${host}|${fold(names[0])}`;
  return { key, names: names.slice(0, 5), chapter, season: SEASON.test(clean) || /season-?\d|[/-]s\d{1,2}[-/]/i.test(url?.pathname ?? ""), template };
}
const safe = (s: string) => {
  try {
    decodeURIComponent(s);
    return s;
  } catch {
    return s.replace(/%/g, "");
  }
};

/** The address of a chapter: `{n}` replaced, or the plain bookmark. Only ever a web address. */
export function addressOf(link: string | null, chapter: number): string | null {
  if (!link) return null;
  const s = link.replace(/\{n\}/g, String(chapter));
  return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : null;
}

/* ── Names of files ── */

/** "Some Story - c012 (v2) [group].cbz" → Some Story, 12. */
export function readFileName(name: string): { title: string; chapter: number | null } {
  const base = name
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .split("/")
    .pop()!
    .replace(/\.(cbz|zip|cbr|jpe?g|png|webp|gif|avif)$/i, "")
    .replace(/[_+]+/g, " ")
    .replace(/\[[^\]]*\]|\{[^}]*\}|\((?:digital|v\d|f\d?|\d{4}|[^)]*(?:scan|team)[^)]*)\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const m = /(?:^|[\s\-–#.])(?:chapters?|chap|ch|episodes?|ep|c|#)[\s.\-#]?(\d{1,4}(?:\.\d{1,2})?)(?!\d)/i.exec(base) ?? /(?:^|[\s\-–])(\d{1,4}(?:\.\d{1,2})?)\s*$/.exec(base);
  const title = (m ? base.slice(0, m.index) : base).replace(/\b(?:v|vol\.?|volume)\s?\d+\s*$/i, "").replace(/[\s\-–:,.]+$/, "").trim();
  return { title, chapter: m ? Number(m[1]) : null };
}

/* ── Lists ── */

export interface Listed {
  title: string;
  chapter: number;
  status: ReadingStatus;
  score: number | null;
}

const statusOf = (s: string | undefined, fallback: ReadingStatus = "reading"): ReadingStatus => {
  const f = fold(s ?? "").replace(/ /g, "");
  if (!f) return fallback;
  if (/^(\d)$/.test(f)) return ({ 1: "reading", 2: "done", 3: "paused", 4: "dropped", 6: "planned" } as Record<string, ReadingStatus>)[f] ?? fallback;
  if (/^(completed?|finished|done|fini|termine|complete)/.test(f)) return "done";
  if (/^(onhold|hold|paused?|unfinished|enpause|hiatus)/.test(f)) return "paused";
  if (/^(dropped|drop|abandon)/.test(f)) return "dropped";
  if (/^(plan|wish|toread|alire|later|planning|planned)/.test(f)) return "planned";
  return fallback;
};
/** Out of 10, whatever it was out of. */
const scoreOf = (v: unknown, outOf = 10): number | null => {
  const n = Number(String(v ?? "").replace(",", "."));
  if (!(n > 0)) return null;
  const ten = n > 10 ? n / 10 : outOf === 5 ? n * 2 : n;
  return Math.min(10, Math.max(1, Math.round(ten)));
};
const chapterOf = (v: unknown) => Math.min(9999, Math.max(0, readChapter(String(v ?? ""))?.to ?? 0));
const entity = (s: string) =>
  s
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (_m, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[e] ?? "'")
    .trim();

/** The export of MyAnimeList, that several other sites write too. */
function fromXml(text: string): Listed[] {
  const out: Listed[] = [];
  for (const [, body] of text.matchAll(/<manga>([\s\S]*?)<\/manga>/gi)) {
    const get = (k: string) => entity(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`, "i").exec(body!)?.[1] ?? "");
    const title = get("manga_title") || get("series_title") || get("title");
    if (title) out.push({ title, chapter: chapterOf(get("my_read_chapters")), status: statusOf(get("my_status")), score: scoreOf(get("my_score")) });
  }
  return out;
}

/** Any JSON made of entries that have a title: the exports made from AniList, among others. */
function fromJson(data: unknown): Listed[] {
  const out: Listed[] = [];
  const walk = (v: unknown, status: string | undefined, depth: number) => {
    if (depth > 8 || out.length > 5000) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, status, depth + 1));
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const media = (o.media ?? o.series ?? o.manga ?? o) as Record<string, unknown>;
    const t = media && typeof media === "object" ? ((media.title ?? media.name ?? media.series_title ?? o.title) as unknown) : null;
    const title = typeof t === "string" ? t : t && typeof t === "object" ? ((t as Record<string, unknown>).english ?? (t as Record<string, unknown>).romaji ?? (t as Record<string, unknown>).userPreferred) : null;
    const known = ["progress", "chapter", "chapters_read", "chaptersRead", "read", "status", "score"].some((k) => k in o);
    if (typeof title === "string" && title.trim() && (known || !Object.values(o).some((x) => Array.isArray(x)))) {
      const s = typeof o.status === "string" ? o.status : status;
      out.push({ title: title.trim(), chapter: chapterOf(o.progress ?? o.chapter ?? o.chapters_read ?? o.chaptersRead ?? o.read), status: s === "CURRENT" || s === "REPEATING" ? "reading" : statusOf(s), score: scoreOf(o.score ?? o.rating) });
      return;
    }
    const mine = typeof o.name === "string" ? o.name : typeof o.status === "string" ? o.status : status;
    for (const x of Object.values(o)) if (x && typeof x === "object") walk(x, mine, depth + 1);
  };
  walk(data, undefined, 0);
  return out;
}

/** One line of a CSV or TSV, quotes included. */
export function cells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') ((cur += '"'), i++);
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"' && !cur.trim()) ((quoted = true), (cur = ""));
    else if (c === sep) (out.push(cur.trim()), (cur = ""));
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}
const COLUMN: [keyof Listed, RegExp][] = [
  ["title", /^(title|titre|name|nom|series|serie|manga|webtoon)( ?(title|name))?$/],
  ["chapter", /^(chapters?|chapitres?|ch|progress|progression|read|lu|last read|chapters? read|read chapters?|current chapter|my read chapters)$/],
  ["status", /^(status|statut|state|etat|list|liste|my status)$/],
  ["score", /^(score|rating|note|my score|my rating|user rating)$/],
];
function fromTable(lines: string[]): Listed[] | null {
  const sep = ["\t", ";", ","].find((s) => cells(lines[0]!, s).length > 1);
  if (!sep) return null;
  const head = cells(lines[0]!, sep).map((h) => fold(h.replace(/_/g, " ")));
  const at = new Map<keyof Listed, number>();
  for (const [k, re] of COLUMN) {
    const i = head.findIndex((h) => re.test(h));
    if (i >= 0) at.set(k, i);
  }
  if (!at.has("title")) return null;
  const rows = lines.slice(1).map((l) => cells(l, sep));
  const get = (r: string[], k: keyof Listed) => (at.has(k) ? r[at.get(k)!] : undefined);
  // Notes out of five are told by none being above.
  const five = rows.some((r) => Number(get(r, "score")) > 0) && rows.every((r) => !(Number(get(r, "score")) > 5));
  return rows.filter((r) => get(r, "title")).map((r) => ({ title: get(r, "title")!, chapter: chapterOf(get(r, "chapter")), status: statusOf(get(r, "status")), score: scoreOf(get(r, "score"), five ? 5 : 10) }));
}

/** "Title", "Title 45", "Title - ch 45", "Title: 45/120", "- [x] Title (45)". A heading alone gives the status of what follows. */
function fromLines(lines: string[]): Listed[] {
  const out: Listed[] = [];
  let status: ReadingStatus = "reading";
  for (const raw of lines) {
    const line = raw.replace(/^\s*(?:[-*•–]|\d{1,3}[.)])\s+/, "").replace(/^\[[ x]\]\s*/i, "").trim();
    if (!line) continue;
    const heading = /^#+\s*(.+)$|^([^:\d]{3,30}):$/.exec(line);
    const said = heading ? (heading[1] ?? heading[2])! : line;
    if ((heading || /^\p{L}+( \p{L}+)?$/u.test(line)) && statusOf(said, "none" as ReadingStatus) !== ("none" as ReadingStatus) && fold(said).split(" ").length < 4) {
      status = statusOf(said);
      continue;
    }
    if (/^#+\s*(reading|en cours|current(ly reading)?)$/i.test(line) || /^(en cours|currently reading|reading)\s*:?$/i.test(line)) {
      status = "reading";
      continue;
    }
    const m =
      /^(.*?\S)\s*[-–—:|,;(\t]*\s*(?:chapters?|chapitres?|chap|ch|episodes?|ep|c)[.\s]*#?(\d{1,4}(?:\.\d{1,2})?)(?:\s*\/\s*\d+|\s*(?:of|sur)\s+\d+)?\s*\)?\s*$/i.exec(line) ??
      /^(.*?\S)\s*(?:[-–—:|;]|\(|\t)\s*(\d{1,4}(?:\.\d{1,2})?)(?:\s*\/\s*\d+)?\s*\)?\s*$/.exec(line) ??
      /^(.*?\S)\s+(\d{1,4}(?:\.\d{1,2})?)(?:\s*\/\s*\d+)$/.exec(line) ??
      /^(.*?\p{L}.*?)\s+(\d{2,4})$/u.exec(line);
    out.push({ title: (m ? m[1]! : line).replace(/[\s\-–—:|,;(]+$/, ""), chapter: m ? Number(m[2]) : 0, status, score: null });
  }
  return out;
}

/** A list pasted or exported from somewhere; the same title twice is kept once, at its furthest. */
export function readList(text: string): Listed[] {
  const body = text.replace(/^\uFEFF/, "").trim();
  let list: Listed[] = [];
  if (/^</.test(body)) list = fromXml(body);
  else if (/^[[{]/.test(body)) {
    try {
      list = fromJson(JSON.parse(body));
    } catch {
      list = [];
    }
  }
  if (!list.length && !/^</.test(body)) {
    const lines = body.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length) list = fromTable(lines) ?? fromLines(lines);
  }
  const by = new Map<string, Listed>();
  for (const l of list) {
    const title = l.title.replace(/\s+/g, " ").trim().slice(0, 200);
    const k = fold(title);
    if (!k) continue;
    const had = by.get(k);
    if (!had) by.set(k, { ...l, title });
    else if (l.chapter > had.chapter) had.chapter = l.chapter;
  }
  return [...by.values()].slice(0, 2000);
}
