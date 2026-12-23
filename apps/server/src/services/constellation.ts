import type { ConstellationGraph, LayerItem, StarDetail, StarLink, StarRow, StarState } from "@nocturne/shared";
import { constants, existsSync, realpathSync } from "node:fs";
import { open, readdir, stat } from "node:fs/promises";
import { basename, join, posix, resolve } from "node:path";
import { frontmatter, safeResolve } from "./library.js";

/**
 * The vault as a graph: notes, wikilinks, tags, dates. Kept in memory and refreshed by the times of
 * the files: only what changed is read again. Read-only, and never out of the vault: links are
 * resolved against the notes found by the walk (no path of a note ever reaches the disk), and the
 * walk follows no symbolic link.
 */

const MAX_NOTES = 5_000;
const MAX_BYTES = 512_000;
/** Text kept per note, to find who names a repository, a boss or a service. */
const MAX_TEXT = 60_000;
const MAX_LINKS = 1_000;
/** Between two looks at the folder. */
const LOOK_MS = 15_000;
const SKIP = new Set(["node_modules", "__pycache__", "venv"]);

/** One note, read. */
export interface Note {
  path: string;
  name: string;
  folder: string;
  title: string;
  aliases: string[];
  tags: string[];
  status: string | null;
  type: string | null;
  state: StarState;
  born: number;
  modified: number;
  words: number;
  excerpt: string;
  headings: string[];
  /** As written: wikilinks, then Markdown links to other notes. */
  targets: string[];
  /** " words without accents ", for whole-word searches. */
  text: string;
}
interface Entry {
  mtimeMs: number;
  size: number;
  note: Note;
}

export const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const low = (s: string) => s.normalize("NFC").toLowerCase();

/** Reads a list of the frontmatter, written `[a, b]`, `a, b` or one `- a` per line. */
export function yamlList(head: string, key: string): string[] {
  const lines = head.split("\n");
  const i = lines.findIndex((l) => new RegExp(`^${key}:`, "i").test(l));
  if (i < 0) return [];
  const clean = (s: string) => s.trim().replace(/^["']|["']$/g, "").trim();
  const inline = lines[i]!.slice(key.length + 1).trim();
  if (inline) return inline.replace(/^\[|\]$/g, "").split(",").map(clean).filter(Boolean);
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    const m = /^\s*-\s+(.*)$/.exec(l);
    if (!m) break;
    if (clean(m[1]!)) out.push(clean(m[1]!));
  }
  return out;
}

/** What the word of a status means. */
export function stateOf(status: string | null | undefined): StarState {
  const s = plain(status ?? "");
  if (!s) return 0;
  if (/\b(non|pas|not) (encore )?(maitrise|acquis|fini|termine|done|mastered)/.test(s)) return 1;
  if (/revis|revoir|review|a faire|a apprendre|a lire|todo|to do|to learn|fragile/.test(s)) return 1;
  if (/maitris|master|acquis|termin|fini|done|valide|complet|finished|learned/.test(s)) return 3;
  if (/cours|progress|wip|brouillon|draft|actif|active|commence|started|doing/.test(s)) return 2;
  return 0;
}

const HUB_TYPE = /^(hub|index|moc|bloc|block|dashboard|map|carte|sommaire)$/i;
const HUB_NAME = /^(index|moc|hub|sommaire|tableau de bord|dashboard|home|accueil)\b/i;

const ATTACHMENT = /\.(png|jpe?g|gif|webp|svg|bmp|pdf|mp[34]|wav|webm|m4a|ogg|mov|canvas|base|excalidraw|csv|xlsx?|docx?|pptx?|zip|ipynb|py|txt|json|html?)$/i;

const dateOf = (s: string | undefined): number => {
  if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return 0;
  const t = Date.parse(s.slice(0, 10));
  return Number.isFinite(t) ? Math.round(t / 1000) : 0;
};

/** The first sentences, without the marks of Markdown. */
function excerptOf(body: string): string {
  const out: string[] = [];
  let n = 0;
  for (const raw of body.split("\n")) {
    // Bounded: the marks below are searched from every character of the line.
    const l = raw
      .slice(0, 1_000)
      .replace(/^\s*(>\s*)+(\[![^\]]*\][+-]?)?/, "")
      .replace(/^\s*([-*+]|\d+\.)\s+(\[.\]\s+)?/, "")
      .replace(/!\[\[[^\]\n]*\]\]/g, "")
      .replace(/\[\[([^\]|\n]*)(?:\|([^\]\n]*))?\]\]/g, (_m, t: string, a?: string) => a ?? t.split("#")[0]!)
      .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
      .replace(/[*_~`]{1,3}/g, "")
      .replace(/<[^>\n]*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!l || /^#{1,6}(\s|$)/.test(raw) || /^[|=\-\s:]+$/.test(l) || l.startsWith("|") || l.startsWith("$$")) continue;
    out.push(l);
    n += l.length;
    if (n > 420) break;
  }
  const s = out.join(" ");
  return s.length > 420 ? `${s.slice(0, 417).replace(/\s\S*$/, "")}…` : s;
}

/** Line by line: a pattern over the whole text would take minutes on fences that never close. */
function withoutCode(body: string): string {
  const out: string[] = [];
  let fence = "";
  for (const l of body.split("\n")) {
    const mark = /^\s{0,3}(```|~~~)/.exec(l)?.[1];
    if (fence) mark === fence && (fence = "");
    else if (mark) fence = mark;
    else out.push(l.replace(/`[^`]{1,500}`/g, " "));
  }
  return out.join("\n");
}

/** Reads a note's text. `born` and `modified` are in seconds. */
export function parseNote(path: string, src: string, born: number, modified: number): Note {
  const text = src.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");
  const end = text.startsWith("---\n") ? text.indexOf("\n---", 3) : -1;
  const head = end > 0 ? text.slice(4, end) : "";
  const body = end > 0 ? text.slice(text.indexOf("\n", end + 1) + 1 || text.length) : text;
  const fm = frontmatter(text.slice(0, end > 0 ? end + 5 : 0));
  // Code is not text: `[[ -f x ]]` in a shell script is no link, `#define` no tag.
  const prose = withoutCode(body);
  const name = basename(path).replace(/\.md$/i, "");
  const targets: string[] = [];
  const add = (t: string) => targets.length < MAX_LINKS && targets.push(t);
  for (const m of `${head}\n${prose}`.matchAll(/\[\[([^[\]\n]{1,400})\]\]/g)) add(m[1]!.split(/\\?\|/)[0]!.trim());
  for (const m of prose.matchAll(/\]\(<?([^()<>\n]{1,400})>?\)/g)) {
    const to = m[1]!.split("#")[0]!;
    if (!/\.md$/i.test(to) || /^[a-z][a-z\d+.-]*:/i.test(to)) continue;
    try {
      add(decodeURIComponent(to));
    } catch {
      add(to);
    }
  }
  const tags = new Set([...yamlList(head, "tags"), ...yamlList(head, "tag")].map((t) => t.replace(/^#/, "")).filter(Boolean));
  for (const m of prose.matchAll(/(?:^|[\s(])#([\p{L}\d_/-]{1,80})/gmu)) if (/[^\d/_-]/.test(m[1]!)) tags.add(m[1]!);
  const headings = [...prose.matchAll(/^#{1,3}\s+(.{1,160})$/gm)].map((m) => m[1]!.replace(/[*_`]|\[\[|\]\]/g, "").trim());
  const status = fm.statut || fm.status || fm.etat || null;
  const type = fm.type || null;
  return {
    path,
    name,
    folder: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
    title: (fm.titre || fm.title || name).slice(0, 200),
    aliases: [...yamlList(head, "aliases"), ...yamlList(head, "alias")].slice(0, 20),
    tags: [...tags].slice(0, 40),
    status: status?.slice(0, 60) ?? null,
    type: type?.slice(0, 60) ?? null,
    state: stateOf(status),
    born: dateOf(fm.date_creation) || dateOf(fm.created) || dateOf(fm.date) || Math.min(born || modified, modified),
    modified,
    words: prose.match(/[\p{L}\p{N}]+/gu)?.length ?? 0,
    excerpt: excerptOf(prose),
    headings: headings.slice(0, 12),
    targets,
    text: ` ${plain(prose.slice(0, MAX_TEXT))} `,
  };
}

/** Finds the note a link means, like Obsidian: the path, the end of a path, the name, then the aliases. */
export function linker(notes: Note[], attachments: Set<string>) {
  const byPath = new Map<string, number>();
  const byName = new Map<string, number[]>();
  const byAlias = new Map<string, number>();
  notes.forEach((n, i) => {
    byPath.set(low(n.path.replace(/\.md$/i, "")), i);
    const k = low(n.name);
    if (byName.has(k)) byName.get(k)!.push(i);
    else byName.set(k, [i]);
  });
  notes.forEach((n, i) => [...n.aliases, n.title].forEach((a) => !byAlias.has(low(a)) && byAlias.set(low(a), i)));
  /** An index, null when it is nothing to follow (a heading of the same note, a picture), or -1: nowhere. */
  return (target: string, from: Note): number | null => {
    let t = target.split("#")[0]!.trim().replace(/\\/g, "/");
    if (!t) return null;
    if (/(^|\/)\.\.?(\/|$)/.test(t)) {
      t = posix.normalize(posix.join(from.folder || ".", t));
      // Out of the vault: nothing there exists for us.
      if (t === ".." || t.startsWith("../")) return -1;
    }
    t = t.replace(/^\/+/, "");
    const k = low(t.replace(/\.md$/i, ""));
    const exact = byPath.get(k) ?? (from.folder ? byPath.get(`${low(from.folder)}/${k}`) : undefined);
    if (exact !== undefined) return exact;
    const last = k.slice(k.lastIndexOf("/") + 1);
    const named = (byName.get(last) ?? []).filter((i) => last === k || low(notes[i]!.path).endsWith(`/${k}.md`));
    if (named.length) return named.sort((a, b) => Number(notes[b]!.folder === from.folder) - Number(notes[a]!.folder === from.folder) || notes[a]!.path.length - notes[b]!.path.length)[0]!;
    if (attachments.has(last)) return null;
    return byAlias.get(k) ?? -1;
  };
}

export interface Sky {
  graph: ConstellationGraph;
  notes: Note[];
  index: Map<string, number>;
  out: number[][];
  in: number[][];
  broken: string[][];
}

/** Everything that follows from the notes: links, hubs, what is broken or left behind. */
export function weave(notes: Note[], attachments: Set<string>, vaultName: string | null): Sky {
  const find = linker(notes, attachments);
  const out: number[][] = [];
  const into: number[][] = notes.map(() => []);
  const broken: string[][] = [];
  const nowhere = new Map<string, { target: string; from: number[] }>();
  const links: number[] = [];
  notes.forEach((n, i) => {
    const mine = new Set<number>();
    const lost = new Set<string>();
    for (const t of n.targets) {
      const to = find(t, n);
      if (to === null || to === i) continue;
      if (to >= 0) mine.add(to);
      else lost.add(t.split("#")[0]!.trim().replace(/\.md$/i, ""));
    }
    out.push([...mine]);
    broken.push([...lost]);
    for (const to of mine) (links.push(i, to), into[to]!.push(i));
    for (const t of lost) {
      const k = low(t);
      const known = nowhere.get(k);
      if (known) known.from.push(i);
      else nowhere.set(k, { target: t, from: [i] });
    }
  });
  const table = () => {
    const list: string[] = [];
    const at = new Map<string, number>();
    return { list, of: (v: string | null) => (v === null ? -1 : (at.get(v) ?? (at.set(v, list.length), list.push(v) - 1))) };
  };
  const folders = table();
  const tags = table();
  const statuses = table();
  const types = table();
  const degree = notes.map((_, i) => new Set([...out[i]!, ...into[i]!]).size);
  // Named so, or among the few that hold the vault together.
  const top = Math.max(12, [...degree].sort((a, b) => b - a)[Math.floor(notes.length * 0.02)] ?? 12);
  const hub = notes.map((n, i) => HUB_TYPE.test(n.type ?? "") || HUB_NAME.test(n.name) || degree[i]! >= top);
  const DAY = 86_400;
  const stale: [number, number][] = [];
  notes.forEach((n, i) => {
    if (!hub[i]) return;
    // A month behind the notes it leads to, three of them at least.
    const changed = out[i]!.filter((o) => notes[o]!.modified > n.modified + 30 * DAY).length;
    if (changed >= 3) stale.push([i, changed]);
  });
  const stars = notes.map(
    (n, i): StarRow => [n.name, folders.of(n.folder), n.title === n.name ? 0 : n.title, n.state, hub[i] ? 1 : 0, statuses.of(n.status), types.of(n.type), n.born, n.modified, n.words, n.tags.map((t) => tags.of(t))],
  );
  return {
    graph: {
      configured: true,
      vaultName,
      version: "",
      folders: folders.list,
      tags: tags.list,
      statuses: statuses.list,
      types: types.list,
      stars,
      links,
      broken: [...nowhere.values()].sort((a, b) => b.from.length - a.from.length || a.target.localeCompare(b.target)).slice(0, 500).map((b) => [b.target.slice(0, 200), b.from]),
      stale: stale.sort((a, b) => b[1] - a[1]),
      skipped: 0,
      took: 0,
      read: 0,
    },
    notes,
    index: new Map(notes.map((n, i) => [n.path, i])),
    out,
    in: into,
    broken,
  };
}

const EMPTY: ConstellationGraph = { configured: false, vaultName: null, version: "0", folders: [], tags: [], statuses: [], types: [], stars: [], links: [], broken: [], stale: [], skipped: 0, took: 0, read: 0 };

export class Constellation {
  private readonly root: string;
  private files = new Map<string, Entry>();
  private attachments = "";
  private sky: Sky | null = null;
  private looked = 0;
  private looking: Promise<Sky | null> | null = null;
  private edition = 0;
  private readonly boot = Date.now().toString(36);

  constructor(
    vault: string,
    private readonly vaultName: string = "",
    private readonly every = LOOK_MS,
  ) {
    this.root = vault ? resolve(vault) : "";
  }

  /** The sky as it is now; the folder is looked at again when the last look is old. */
  async now(fresh = false): Promise<Sky | null> {
    if (!this.root || !existsSync(this.root)) return null;
    if (this.looking) return this.looking;
    if (!fresh && this.sky && Date.now() - this.looked < this.every) return this.sky;
    this.looking = this.look().finally(() => (this.looking = null));
    return this.looking;
  }
  async graph(): Promise<ConstellationGraph> {
    return (await this.now())?.graph ?? EMPTY;
  }

  private async look(): Promise<Sky> {
    const began = performance.now();
    const root = realpathSync(this.root);
    const seen = new Map<string, Entry>();
    const attachments: string[] = [];
    let read = 0;
    let gone = false;
    let skipped = 0;
    const stack = [""];
    while (stack.length) {
      const dir = stack.pop()!;
      const entries = await readdir(join(root, dir), { withFileTypes: true }).catch(() => []);
      for (const e of entries) {
        if (e.name.startsWith(".")) continue;
        const rel = dir ? `${dir}/${e.name}` : e.name;
        // A symbolic link is neither: it is not followed.
        if (e.isDirectory()) {
          if (!SKIP.has(e.name.toLowerCase())) stack.push(rel);
          continue;
        }
        if (!e.isFile()) continue;
        if (!/\.md$/i.test(e.name)) {
          if (ATTACHMENT.test(e.name)) attachments.push(low(e.name));
          continue;
        }
        if (seen.size >= MAX_NOTES) {
          skipped++;
          continue;
        }
        const st = await stat(join(root, rel)).catch(() => null);
        if (!st) continue;
        const had = this.files.get(rel);
        if (had && had.mtimeMs === st.mtimeMs && had.size === st.size) {
          seen.set(rel, had);
          continue;
        }
        const src = await this.read(rel);
        if (src === null) continue;
        read++;
        seen.set(rel, { mtimeMs: st.mtimeMs, size: st.size, note: parseNote(rel, src, Math.round(st.birthtimeMs / 1000), Math.round(st.mtimeMs / 1000)) });
      }
    }
    for (const k of this.files.keys()) if (!seen.has(k)) gone = true;
    const names = attachments.sort().join("\n");
    if (!this.sky || read || gone || names !== this.attachments) {
      const notes = [...seen.values()].map((f) => f.note).sort((a, b) => (a.path < b.path ? -1 : 1));
      this.sky = weave(notes, new Set(attachments), this.vaultName || basename(this.root));
      this.sky.graph.version = `${this.boot}-${++this.edition}`;
      this.sky.graph.skipped = skipped;
      this.sky.graph.read = read;
      this.sky.graph.took = Math.round(performance.now() - began);
    }
    this.files = seen;
    this.attachments = names;
    this.looked = Date.now();
    return this.sky;
  }

  /** The beginning of a note, through the same guard as the file viewer. */
  private async read(rel: string): Promise<string | null> {
    try {
      const abs = safeResolve(this.root, rel);
      if (!abs) return null;
      const f = await open(abs, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const buf = Buffer.alloc(Math.min(MAX_BYTES, (await f.stat()).size));
        const { bytesRead } = await f.read(buf, 0, buf.length, 0);
        return buf.toString("utf8", 0, bytesRead);
      } finally {
        await f.close();
      }
    } catch {
      return null; // unreadable, or gone meanwhile
    }
  }
}

const link = (sky: Sky, i: number): StarLink => ({ path: sky.notes[i]!.path, title: sky.notes[i]!.title, state: sky.notes[i]!.state, hub: Boolean(sky.graph.stars[i]![4]) });

/** One note, what surrounds it up to `depth` steps (at most `limit` notes), and how it begins. */
export function detail(sky: Sky, path: string, depth: number, limit = 80): Omit<StarDetail, "unit"> | null {
  const at = sky.index.get(path);
  if (at === undefined) return null;
  const n = sky.notes[at]!;
  const around = (i: number) => [...new Set([...sky.out[i]!, ...sky.in[i]!])];
  const steps = new Map([[at, 0]]);
  let edge = [at];
  let more = 0;
  for (let d = 1; d <= depth; d++) {
    const next: number[] = [];
    // The best linked first, so that what is left out matters least.
    for (const i of [...new Set(edge.flatMap(around))].filter((x) => !steps.has(x)).sort((a, b) => around(b).length - around(a).length || a - b)) {
      if (steps.size >= limit) more++;
      else (steps.set(i, d), next.push(i));
    }
    edge = next;
  }
  const ids = [...steps.keys()];
  const place = new Map(ids.map((i, k) => [i, k]));
  return {
    ...link(sky, at),
    name: n.name,
    excerpt: n.excerpt,
    tags: n.tags,
    aliases: n.aliases,
    headings: n.headings,
    status: n.status,
    type: n.type,
    born: new Date(n.born * 1000).toISOString(),
    modified: new Date(n.modified * 1000).toISOString(),
    words: n.words,
    out: sky.out[at]!.map((i) => link(sky, i)),
    in: sky.in[at]!.map((i) => link(sky, i)),
    broken: sky.broken[at]!,
    vaultName: sky.graph.vaultName,
    near: {
      notes: ids.map((i) => ({ ...link(sky, i), depth: steps.get(i)!, degree: around(i).length, modified: sky.notes[i]!.modified })),
      links: ids.flatMap((i) => sky.out[i]!.flatMap((o) => (place.has(o) ? [place.get(i)!, place.get(o)!] : []))),
      more,
    },
  };
}

/** Too short or too common alone to say that a note speaks of a service or a repository. */
const COMMON = new Set("app apps web api data server serveur client home test tests docs notes base demo core main".split(" "));

/** The notes that name a thing, the closest first: its name in the title, then in the text; or a title held in its name. */
export function naming(notes: Note[], name: string, limit = 8): string[] {
  const words = plain(name);
  if (words.length < 3 || COMMON.has(words)) return [];
  const needle = ` ${words} `;
  const hits: { path: string; score: number }[] = [];
  for (const n of notes) {
    const titles = [n.name, n.title, ...n.aliases].map((x) => ` ${plain(x)} `);
    let score = titles.some((x) => x.includes(needle)) ? 1000 : 0;
    // "Examen de cryptographie" is about the note "Cryptographie".
    if (!score && titles.some((x) => x.trim().length >= 6 && needle.includes(x))) score = 500;
    for (let i = n.text.indexOf(needle), k = 0; i >= 0 && k < 50; i = n.text.indexOf(needle, i + needle.length - 1), k++) score++;
    if (score) hits.push({ path: n.path, score });
  }
  return hits
    .sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1))
    .slice(0, limit)
    .map((h) => h.path);
}

/** Puts in front the note a thing already points to by itself (a deadline has one). */
export const withLinked = (sky: Sky, item: LayerItem, linked?: string): LayerItem => {
  if (!linked) return item;
  const to = linker(sky.notes, new Set())(linked.replace(/^\[\[|\]\]$/g, "").split("|")[0]!, { folder: "" } as Note);
  if (to === null || to < 0) return item;
  const path = sky.notes[to]!.path;
  return { ...item, notes: [path, ...item.notes.filter((p) => p !== path)] };
};
