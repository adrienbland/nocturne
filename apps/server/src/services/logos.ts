import type { LogoAnswers, LogoAsk, LogoFound, LogoKind, LogoOptions } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getState, setState } from "../lib/state.js";
import type { Agent } from "./agent.js";
import { BadPicture, MIME, readPicture, type PictureType } from "./svg.js";

/**
 * The logos, in this order: the one chosen by hand, the icon found in the project's own repository,
 * then two public collections, from which only the needed files are downloaded, once, by the server:
 *   - Dashboard Icons (homarr-labs/dashboard-icons), Apache License 2.0;
 *   - Simple Icons, CC0 1.0.
 * The marks themselves belong to their owners. Everything is kept in DATA_DIR/logos under the hash of
 * its content; the browser never asks anybody else.
 */

/* ── Which picture of a repository is its logo ── */

export interface RepoPicture {
  path: string;
  /** Git's own name of the content. */
  hash: string;
  size: number | null;
}

/** File name → worth, the best rule first. */
const NAMES: [RegExp, number][] = [
  [/^logo\.svg$/, 100],
  [/^(app-?|brand-?)?icon\.svg$/, 98],
  [/^(logo-?mark|mark|symbol|emblem)\.svg$/, 97],
  [/^favicon\.svg$/, 92],
  [/^logo\.(png|webp)$/, 90],
  [/^(icon|pwa|android-chrome|app-?icon|logo)[-_@]?(512|1024|256)(x\d+)?\.(png|webp)$/, 88],
  [/^(app-?|brand-?)?icon\.(png|webp)$/, 86],
  [/^apple-touch-icon.*\.png$/, 82],
  [/^(icon|pwa|android-chrome|logo)[-_@]?(180|192|128)(x\d+)?\.(png|webp)$/, 80],
  [/^128x128@2x\.png$/, 79],
  [/^logo[-_](light|dark|color|colour|white|black)\.(svg|png|webp)$/, 72],
  [/^128x128\.png$/, 70],
  [/^ic_launcher\.(png|webp)$/, 66],
  [/^ic_launcher_round\.(png|webp)$/, 60],
  [/^favicon\.ico$/, 50],
  [/^(favicon|icon)[-_]?(96|64|48|32)(x\d+)?\.png$/, 45],
  [/^icon\.ico$/, 44],
  [/^(icon|logo)[-_]?maskable.*\.(svg|png|webp)$/, 40],
];
const NOT_OURS = /(^|\/)(node_modules|vendor|third[-_]?party|tests?|__tests__|fixtures|examples?|samples?|dist|build|coverage|screenshots?)\//i;

/** How likely a picture is to be the logo of the repository; 0: not at all. */
export function scorePicture(p: { path: string; size: number | null }, repo: string): number {
  if (NOT_OURS.test(p.path) || p.size === 0 || (p.size ?? 0) > 1_400_000) return 0;
  const parts = p.path.toLowerCase().split("/");
  const file = parts.pop()!;
  const dir = parts.join("/");
  let n = NAMES.find(([re]) => re.test(file))?.[1] ?? 0;
  const stem = file.replace(/\.\w+$/, "");
  if (!n && fold(stem) === fold(repo) && /\.(svg|png|webp)$/.test(file)) n = 91;
  // The biggest of an iOS set, whatever it is called.
  if (!n && /appicon\.appiconset$/.test(dir) && /\.png$/.test(file)) n = /1024|512/.test(file) ? 84 : 55;
  if (!n) return 0;
  if (/mipmap-(\w+)/.test(dir)) n -= { xxxhdpi: 0, xxhdpi: 2, xhdpi: 4, hdpi: 6, mdpi: 8 }[/mipmap-(\w+)/.exec(dir)![1]!] ?? 9;
  // Where such a file is on purpose; anywhere else, it may be the logo of somebody else.
  if (/(^|\/)(public|static|assets|images?|img|icons?|branding|brand|app|res|\.github|docs|media)(\/|$)/.test(dir) || !dir) n += 3;
  if (/(^|\/)(partners?|clients?|providers?|vendors?|payments?|social|integrations?)(\/|$)/.test(dir)) n -= 60;
  n -= Math.min(12, parts.length * 1.5);
  // A picture of several hundred kilobytes is rarely drawn for 32 pixels.
  if ((p.size ?? 0) > 300_000) n -= 12;
  return Math.max(0, n);
}
export const rankPictures = (list: RepoPicture[], repo: string) =>
  list
    .map((p) => ({ p, n: scorePicture(p, repo) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.p.path.length - b.p.path.length || a.p.path.localeCompare(b.p.path))
    .map((x) => x.p);

/* ── Which icon of the collections is meant by a name ── */

/** "AdGuard Home", "adguardhome" and "adguard-home" are the same. */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/#/g, "sharp")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]/g, "");

/** Words that name a part or a kind, never a product. */
const PLAIN_WORDS = new Set(
  "app apps api web www server serveur service services client front frontend back backend worker workers runner main master latest stable library linuxserver db database cache proxy admin panel dashboard ui core base engine test tests env dev prod data git home hub host node lab site mail file files note notes video videos music photo photos game games jeu jeux bank banque shop store monitor network cloud ai chat code default debian alpine ubuntu images image yolks http https localhost local docker-internal internal lan com fr net org io".split(
    " ",
  ),
);
export interface LibraryIcon {
  lib: "di" | "si";
  slug: string;
  title: string;
  /** Versions for a dark and for a light page. */
  onDark?: string;
  onLight?: string;
  /** Its own colour, for a drawing without any. */
  hex?: string;
  ext: "svg" | "png";
}
export type Index = Map<string, LibraryIcon>;

/** The forms of a name to look up, the surest first. */
export function forms(ask: LogoAsk): string[] {
  const out: string[] = [];
  const add = (s: string | undefined) => {
    const f = fold(s ?? "");
    if (f.length > 1 && !PLAIN_WORDS.has(f) && !/^\d+$/.test(f) && !out.includes(f)) out.push(f);
  };
  const name = ask.name.trim();
  if (ask.kind === "brand") {
    add(name);
    // "NETFLIX.COM", "Abonnement Spotify Premium", "PAYPAL *STEAM"
    const noise = /^(www|com|fr|net|eu|sas|sarl|sa|ltd|inc|gmbh|abonnement|abo|subscription|premium|plus|family|famille|mensuel|annuel|paiement|achat|carte|cb|prlv|sepa|france|europe|online|store|shop|magasin|bill|help|\d+)$/;
    const words = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9+&]+/).filter(Boolean);
    // Paid through somebody: the shop is what follows.
    add(/^(?:paypal|sumup|zettle|sq|stripe)\s*\*\s*(\S.*)$/i.exec(name)?.[1]);
    add(words.filter((w) => !noise.test(w)).join(""));
    return out;
  }
  if (ask.kind === "project") return (add(name), out);
  const [first = "", ...rest] = (ask.hint ?? "").split(/\s+/).filter(Boolean);
  // An image says what really runs, a container only how it was called.
  if (first && !/^\w+:\/\//.test(first)) {
    const path = first.replace(/@sha256:.*$/, "").replace(/:[\w.-]+$/, "").split("/");
    const image = path.pop()!;
    if (!/^[0-9a-f]{12,64}$/.test(image)) {
      add(image);
      add(image.replace(/^(arch|docker|alpine|linux)-/, "").replace(/-?(ce|ee|vpn|server|oss|alpine|community|docker)$/, ""));
      if (path.length) add(path.at(-1));
    }
  }
  add(name);
  const words = name.split(/[\s._/-]+/).filter(Boolean);
  for (let n = words.length - 1; n > 0; n--) add(words.slice(0, n).join(""));
  for (const h of /^\w+:\/\//.test(first) ? [first, ...rest] : rest) {
    // The address of a portal: "sonarr.example.org".
    if (/^\w+:\/\//.test(h)) add(/^\w+:\/\/([^/:.]+)/.exec(h)?.[1]);
    else (add(h), add(h.split(/[-_]/)[0]));
  }
  return out;
}
export const findIcon = (index: Index, ask: LogoAsk) => {
  for (const f of forms(ask)) {
    const hit = index.get(f);
    if (hit) return hit;
  }
  return null;
};

type DashboardMeta = Record<string, { base?: string; aliases?: string[]; colors?: { light?: string; dark?: string } }>;
type SimpleMeta = { title: string; slug?: string; hex: string; aliases?: { aka?: string[]; old?: string[]; dup?: { title: string }[] } }[];
/** Both collections under every name they are known by. A real name always wins over a nickname. */
export function buildIndex(di: DashboardMeta, si: SimpleMeta): Index {
  const index: Index = new Map();
  const put = (k: string, v: LibraryIcon) => {
    const f = fold(k);
    if (f.length > 1 && !index.has(f)) index.set(f, v);
  };
  const dash = Object.entries(di).map(([slug, m]): [LibraryIcon, string[]] => [
    { lib: "di", slug, title: m.aliases?.find((a) => fold(a) === fold(slug)) ?? slug.replace(/-/g, " "), ext: m.base === "svg" ? "svg" : "png", ...(m.colors?.light ? { onDark: m.colors.light } : {}), ...(m.colors?.dark ? { onLight: m.colors.dark } : {}) },
    m.aliases ?? [],
  ]);
  for (const [v] of dash) put(v.slug, v);
  const simple = si.map((m): [LibraryIcon, string[]] => [{ lib: "si", slug: m.slug ?? fold(m.title), title: m.title, hex: m.hex, ext: "svg" }, [...(m.aliases?.aka ?? []), ...(m.aliases?.old ?? []), ...(m.aliases?.dup ?? []).map((d) => d.title)]]);
  for (const [v] of simple) (put(v.title, v), put(v.slug, v));
  for (const [v, more] of [...dash, ...simple]) for (const a of more) if (!PLAIN_WORDS.has(fold(a)) && fold(a).length > 2) put(a, v);
  return index;
}

/* ── The store ── */

interface Pick {
  id: string;
  light?: string;
  from: LogoFound["from"];
}
const CDN = "https://cdn.jsdelivr.net";
const DI = `${CDN}/gh/homarr-labs/dashboard-icons`;
const SI = `${CDN}/npm/simple-icons@16`;
const WEEK = 7 * 86_400_000;
const REPO_MS = 10 * 60_000;
/** A download that failed is not tried again before that. */
const SULK_MS = 10 * 60_000;
/** Longer than this, the page draws a monogram and asks again. */
const PATIENCE_MS = 6000;
const FILE_ID = /^[0-9a-f]{20}\.(svg|png|jpg|webp|gif|ico)$/;
const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

export const logoKey = (a: LogoAsk) => `${a.kind}|${a.name}|${a.hint ?? ""}`;

export class Logos {
  private dir: string;
  private index: Promise<Index> | null = null;
  private indexAt = 0;
  private repos: { at: number; list: Promise<Record<string, RepoPicture[]>> } | null = null;
  private loading = new Map<string, Promise<string | null>>();
  private sulk = new Map<string, number>();
  private busy = 0;
  private waiting: (() => void)[] = [];

  constructor(
    private db: Database.Database,
    dataDir: string,
    private agent: Agent | null,
    /** Null: nothing is ever downloaded, only what is already here is shown. */
    private fetcher: typeof fetch | null,
  ) {
    this.dir = join(dataDir, "logos");
  }

  /* Files */

  private keep(b: Buffer): { id: string; ratio: number } {
    const { type, data, ratio } = readPicture(b);
    const id = `${createHash("sha256").update(data).digest("hex").slice(0, 20)}.${type}`;
    const path = join(this.dir, id);
    if (!existsSync(path)) {
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(`${path}.tmp`, data);
      renameSync(`${path}.tmp`, path);
    }
    return { id, ratio };
  }
  has = (id: string) => FILE_ID.test(id) && existsSync(join(this.dir, id));
  file(id: string): { data: Buffer; type: string } | null {
    return this.has(id) ? { data: readFileSync(join(this.dir, id)), type: MIME[id.split(".")[1] as PictureType] } : null;
  }

  /* The collections */

  private async download(url: string, max = 1_500_000): Promise<Buffer> {
    // Six at a time: a page full of containers must not open forty connections.
    if (this.busy >= 6) await new Promise<void>((go) => this.waiting.push(go));
    this.busy++;
    try {
      const r = await this.fetcher!(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "nocturne" } });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > max) throw new Error(`too big: ${url}`);
      return b;
    } finally {
      this.busy--;
      this.waiting.shift()?.();
    }
  }
  /** The lists of names: kept a week, and longer when the network is away. */
  private async list<T>(name: string, url: string): Promise<T | null> {
    const path = join(this.dir, name);
    const old = existsSync(path) ? statSync(path).mtimeMs : 0;
    const read = () => {
      try {
        return JSON.parse(readFileSync(path, "utf8")) as T;
      } catch {
        return null;
      }
    };
    if (old && (!this.fetcher || Date.now() - old < WEEK)) return read();
    if (!this.fetcher || (this.sulk.get(url) ?? 0) > Date.now()) return old ? read() : null;
    try {
      const b = await this.download(url, 8_000_000);
      const v = JSON.parse(b.toString("utf8")) as T;
      mkdirSync(this.dir, { recursive: true });
      writeFileSync(`${path}.tmp`, b);
      renameSync(`${path}.tmp`, path);
      return v;
    } catch {
      this.sulk.set(url, Date.now() + SULK_MS);
      return old ? read() : null;
    }
  }
  private names(): Promise<Index> {
    if (this.index && Date.now() - this.indexAt < SULK_MS * 6) return this.index;
    this.indexAt = Date.now();
    this.index = Promise.all([this.list<DashboardMeta>("dashboard-icons.json", `${DI}/metadata.json`), this.list<SimpleMeta>("simple-icons.json", `${SI}/data/simple-icons.json`)]).then(([di, si]) => {
      // Not all there: tried again sooner.
      if (!di || !si) this.indexAt = Date.now() - SULK_MS * 5;
      return buildIndex(di ?? {}, si ?? []);
    });
    return this.index;
  }
  private fetchIcon(v: LibraryIcon, slug: string): Promise<string | null> {
    const key = `${v.lib}:${slug}`;
    const had = getState<Record<string, string>>(this.db, "logos.library", {})[key];
    if (had && this.has(had)) return Promise.resolve(had);
    if (!this.fetcher || !SLUG.test(slug) || (this.sulk.get(key) ?? 0) > Date.now()) return Promise.resolve(null);
    const now = this.loading.get(key);
    if (now) return now;
    const url = v.lib === "di" ? `${DI}/${v.ext}/${slug}.${v.ext}` : `${SI}/icons/${slug}.svg`;
    const p = this.download(url)
      .then((b) => {
        // Drawn in black: in its own colour instead.
        if (v.hex && /^[0-9a-f]{6}$/i.test(v.hex)) b = Buffer.from(b.toString("utf8").replace(/<svg\b/, `<svg fill="#${v.hex}"`));
        const { id } = this.keep(b);
        setState(this.db, "logos.library", { ...getState<Record<string, string>>(this.db, "logos.library", {}), [key]: id });
        return id;
      })
      .catch(() => (this.sulk.set(key, Date.now() + SULK_MS), null))
      .finally(() => this.loading.delete(key));
    this.loading.set(key, p);
    return p;
  }
  private async libraryLogo(v: LibraryIcon): Promise<LogoFound | null> {
    const [main, light] = await Promise.all([this.fetchIcon(v, v.onDark ?? v.slug), v.onLight && v.onLight !== (v.onDark ?? v.slug) ? this.fetchIcon(v, v.onLight) : null]);
    if (main) return { id: main, from: "library", ...(light ? { light } : {}) };
    // The version announced for a dark page is not there: the plain one will do.
    const plain = v.onDark ? await this.fetchIcon(v, v.slug) : null;
    return plain ? { id: plain, from: "library" } : null;
  }

  /* The repositories */

  /** The pictures of every repository, best first; empty when the agent is away or does not know this yet. */
  private pictures(): Promise<Record<string, RepoPicture[]>> {
    if (!this.agent) return Promise.resolve({});
    if (this.repos && Date.now() - this.repos.at < REPO_MS) return this.repos.list;
    const list = this.agent.get<{ repo: string; pictures: RepoPicture[] }[]>("/forge/pictures").then(
      (all) => Object.fromEntries(all.map((r) => [r.repo, rankPictures(r.pictures, r.repo)])),
      () => ((this.repos = { at: Date.now() - REPO_MS + 60_000, list: Promise.resolve({}) }), {}),
    );
    this.repos = { at: Date.now(), list };
    return list;
  }
  /** One picture of a repository, by the name Git gives its content. */
  async repoFile(repo: string, hash: string): Promise<{ id: string; ratio: number }> {
    const { data } = await this.agent!.get<{ data: string }>("/forge/picture", { repo, hash });
    return this.keep(Buffer.from(data, "base64"));
  }
  private async repoLogo(repo: string): Promise<LogoFound | null> {
    const list = (await this.pictures())[repo];
    const kept = getState<Record<string, { hash: string; id: string }>>(this.db, "logos.repos", {});
    const had = kept[repo];
    if (had && this.has(had.id) && (!list || list[0]?.hash === had.hash)) return { id: had.id, from: "repo" };
    if (!list?.length) return null;
    let wide: string | null = null;
    // A name written in full is unreadable at 20 pixels: the first that is about as high as wide.
    for (const p of list.slice(0, 5)) {
      try {
        const { id, ratio } = await this.repoFile(repo, p.hash);
        if (ratio > 0.6 && ratio < 1.7) {
          setState(this.db, "logos.repos", { ...getState(this.db, "logos.repos", {}), [repo]: { hash: list[0]!.hash, id } });
          return { id, from: "repo" };
        }
        wide ??= id;
      } catch {
        /* the next one, then */
      }
    }
    return wide ? { id: wide, from: "repo" } : null;
  }

  /* The answer */

  private pickKey = (a: Named) => `${a.kind}:${fold(a.name) || a.name}`;
  private picks = () => getState<Record<string, Pick>>(this.db, "logos.picks", {});
  private picked(a: Named): LogoFound | null {
    const p = this.picks()[this.pickKey(a)];
    return p && this.has(p.id) ? { ...p, picked: true } : null;
  }

  async one(a: LogoAsk): Promise<LogoFound | null> {
    const chosen = this.picked(a);
    if (chosen) return chosen;
    if (a.kind !== "brand") {
      const repos = [...new Set([...Object.keys(await this.pictures()), ...Object.keys(getState<object>(this.db, "logos.repos", {}))])];
      const find = (s: string) => repos.find((r) => fold(r) === fold(s));
      const project = async (r: string | undefined) => (r ? (this.picked({ kind: "project", name: r }) ?? (await this.repoLogo(r))) : null);
      const own = await project(find(a.name.split("/").at(-1)!));
      if (own) return own;
      if (a.kind === "app") {
        const index = await this.names();
        const image = a.hint && !/^\w+:\/\//.test(a.hint) ? a.hint.split(/\s+/)[0]! : "";
        const byImage = image && findIcon(index, { kind: "app", name: "", hint: image });
        const known = byImage && (await this.libraryLogo(byImage));
        if (known) return known;
        // "gambitlab_server" belongs to gambitlab.
        const words = [a.name, ...(a.hint ?? "").split(/\s+/).slice(image ? 1 : 0)];
        for (const w of words) {
          const mine = await project(repos.filter((r) => fold(w).startsWith(fold(r)) && fold(r).length > 3).sort((x, y) => y.length - x.length)[0]);
          if (mine) return mine;
        }
      }
    }
    const hit = findIcon(await this.names(), a);
    return hit && this.libraryLogo(hit);
  }

  async answer(asks: LogoAsk[]): Promise<LogoAnswers> {
    const out: LogoAnswers = { found: {}, later: [] };
    const until = new Promise<"later">((r) => setTimeout(() => r("later"), PATIENCE_MS).unref());
    await Promise.all(
      asks.map(async (a) => {
        const r = await Promise.race([this.one(a).catch(() => null), until]);
        if (r === "later") out.later.push(logoKey(a));
        else out.found[logoKey(a)] = r;
      }),
    );
    return out;
  }

  /* Choosing */

  /** The repository a name stands for, when it is one. */
  private async repoOf(a: Named): Promise<string | null> {
    return a.kind === "brand" ? null : (Object.keys(await this.pictures()).find((r) => fold(r) === fold(a.name)) ?? null);
  }
  async options(a: LogoAsk, words: string): Promise<LogoOptions> {
    const repo = await this.repoOf(a);
    const index = await this.names();
    const want = fold(words || a.name);
    const seen = new Set<LibraryIcon>();
    const first = words ? null : findIcon(index, a);
    if (first) seen.add(first);
    if (want.length > 1) {
      const hits = [...index].filter(([k]) => k.includes(want)).sort(([x], [y]) => Number(y.startsWith(want)) - Number(x.startsWith(want)) || x.length - y.length);
      for (const [, v] of hits) if (seen.size < 18) seen.add(v);
    }
    return {
      current: await this.one(a),
      repo: repo ? (await this.pictures())[repo]!.slice(0, 18).map(({ path, hash }) => ({ path, hash })) : [],
      library: [...seen].map(({ lib, slug, title }) => ({ lib, slug, title })),
    };
  }
  async repoChoice(name: string, hash: string): Promise<string> {
    const repo = await this.repoOf({ kind: "project", name });
    if (!repo || !(await this.pictures())[repo]!.some((p) => p.hash === hash)) throw new BadPicture("Cette image n'est pas dans ce dépôt.");
    return (await this.repoFile(repo, hash)).id;
  }
  async libraryChoice(lib: string, slug: string): Promise<LogoFound> {
    const v = [...(await this.names()).values()].find((x) => x.lib === lib && x.slug === slug);
    const found = v && (await this.libraryLogo(v));
    if (!found) throw new BadPicture("Cette icône n'a pas pu être téléchargée.");
    return found;
  }
  async choose(a: Named, by: { hash: string } | { lib: string; slug: string } | { data: string }): Promise<LogoFound> {
    const p: Pick = "hash" in by ? { id: await this.repoChoice(a.name, by.hash), from: "repo" } : "lib" in by ? await this.libraryChoice(by.lib, by.slug) : { id: this.keep(Buffer.from(by.data, "base64")).id, from: "upload" };
    setState(this.db, "logos.picks", { ...this.picks(), [this.pickKey(a)]: { id: p.id, from: p.from, ...(p.light ? { light: p.light } : {}) } });
    return { ...p, picked: true };
  }
  /** Back to the one found by itself. */
  forget(a: Named) {
    const { [this.pickKey(a)]: _, ...rest } = this.picks();
    setState(this.db, "logos.picks", rest);
  }
}
type Named = { kind: LogoKind; name: string };
