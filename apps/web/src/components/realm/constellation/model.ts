import type { ConstellationGraph, ConstellationLayers, LayerItem, StarRow, StarState } from "@nocturne/shared";
import type { LayoutInput } from "./layout";

/** The graph, made ready to draw, to filter and to walk through. Pure: no page, no canvas. */

export type Kind = "note" | LayerItem["kind"];
export interface Star {
  id: string;
  title: string;
  kind: Kind;
  folder: string;
  group: number;
  state: StarState;
  hub: boolean;
  orphan: boolean;
  degree: number;
  /** Seconds. */
  born: number;
  modified: number;
  status: string | null;
  type: string | null;
  tags: string[];
  words: number;
  /** 0 to 1, always the same for the same note. */
  seed: number;
  item?: LayerItem;
}
export interface Region {
  /** Folder it stands for ("" : the notes at the root). */
  path: string;
  name: string;
  members: number[];
  /** Share of its notes that are mastered, hubs left aside; `whole` when all are. */
  mastered: number;
  whole: boolean;
}
export interface Model {
  /** Notes; the things of the layers come after them in `stars`. */
  n: number;
  stars: Star[];
  ids: string[];
  regions: Region[];
  /** Pairs between notes, each once. */
  links: Int32Array;
  /** Neighbours of each star, layers included. */
  near: number[][];
  graph: ConstellationGraph;
  /** Notes by date of birth. */
  births: number[];
  find(path: string): number | undefined;
  layoutInput(kept: Map<string, [number, number]>): LayoutInput;
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}
export const seedOf = (s: string) => hash(s) / 4294967296;

/** Folder of each constellation: the first level, cut again where it holds too much to be one figure. */
function cut(rows: StarRow[], folders: string[]): string[] {
  const of = rows.map((r) => folders[r[1]] ?? "");
  const big = Math.max(26, rows.length * 0.16);
  let key = of.map((f) => f.split("/")[0]!);
  for (let depth = 2; depth <= 3; depth++) {
    const count = new Map<string, number>();
    key.forEach((k) => count.set(k, (count.get(k) ?? 0) + 1));
    const deeper = of.map((f, i) => (count.get(key[i]!)! > big ? f.split("/").slice(0, depth).join("/") : key[i]!));
    const parts = new Map<string, number>();
    deeper.forEach((k) => parts.set(k, (parts.get(k) ?? 0) + 1));
    // A handful of notes is no constellation: it stays with its parent.
    key = deeper.map((k, i) => (k !== key[i] && parts.get(k)! < 6 ? key[i]! : k));
  }
  return key;
}

const pretty = (path: string) => path.slice(path.lastIndexOf("/") + 1).replace(/^\d+[\s._-]+/, "").replace(/_/g, " ");

export function build(graph: ConstellationGraph, layers?: LayerItem[]): Model {
  const rows = graph.stars;
  const n = rows.length;
  const keys = cut(rows, graph.folders);
  const names = [...new Set(keys)].sort();
  const groupOf = new Map(names.map((k, i) => [k, i]));
  const near: Set<number>[] = Array.from({ length: n }, () => new Set());
  const pairs: number[] = [];
  for (let l = 0; l < graph.links.length; l += 2) {
    const a = graph.links[l]!;
    const b = graph.links[l + 1]!;
    if (near[a]!.has(b)) continue;
    near[a]!.add(b);
    near[b]!.add(a);
    pairs.push(a, b);
  }
  const stars = rows.map((r, i): Star => {
    const folder = graph.folders[r[1]] ?? "";
    const id = `${folder ? `${folder}/` : ""}${r[0]}.md`;
    return {
      id,
      title: r[2] === 0 ? r[0] : r[2],
      kind: "note",
      folder,
      group: groupOf.get(keys[i]!)!,
      state: r[3],
      hub: r[4] === 1,
      orphan: near[i]!.size === 0,
      degree: near[i]!.size,
      born: r[7],
      modified: r[8],
      status: graph.statuses[r[5]] ?? null,
      type: graph.types[r[6]] ?? null,
      tags: r[10].map((t) => graph.tags[t]!),
      words: r[9],
      seed: seedOf(id),
    };
  });
  const at = new Map(stars.map((s, i) => [s.id, i]));
  const all = near.map((s) => [...s]);
  for (const item of layers ?? []) {
    const id = `${item.kind}:${item.id}`;
    const tied = item.notes.flatMap((p) => at.get(p) ?? []);
    const me = stars.length;
    stars.push({ id, title: item.name, kind: item.kind, folder: "", group: -1, state: 0, hub: false, orphan: false, degree: tied.length, born: 0, modified: 0, status: null, type: null, tags: [], words: 0, seed: seedOf(id), item });
    all.push(tied);
    for (const t of tied) all[t]!.push(me);
  }
  const regions = names.map((path, g): Region => {
    const members = stars.flatMap((s, i) => (s.group === g ? [i] : []));
    const own = members.filter((i) => !stars[i]!.hub);
    const done = own.filter((i) => stars[i]!.state === 3).length;
    return { path, name: pretty(path), members, mastered: own.length ? done / own.length : 0, whole: own.length >= 3 && done === own.length };
  });
  const links = Int32Array.from(pairs);
  return {
    n,
    stars,
    ids: stars.slice(0, n).map((s) => s.id),
    regions,
    links,
    near: all,
    graph,
    births: stars.slice(0, n).map((_, i) => i).sort((a, b) => stars[a]!.born - stars[b]!.born || stars[a]!.modified - stars[b]!.modified || a - b),
    find: (path) => at.get(path),
    layoutInput: (kept) => ({
      n,
      group: Int32Array.from(stars.slice(0, n), (s) => s.group),
      degree: Int32Array.from(stars.slice(0, n), (s) => s.degree),
      seed: Float64Array.from(stars.slice(0, n), (s) => s.seed),
      links,
      groups: names.length,
      x: Float64Array.from(stars.slice(0, n), (s) => kept.get(s.id)?.[0] ?? NaN),
      y: Float64Array.from(stars.slice(0, n), (s) => kept.get(s.id)?.[1] ?? NaN),
    }),
  };
}

export const layersOf = (l: ConstellationLayers | undefined, on: ReadonlySet<string>) => (l?.items ?? []).filter((i) => on.has(i.kind));

/**
 * The way from one note to another. Through a big hub everything touches everything, which says
 * nothing: a step through a note costs more the more links it has.
 */
export function connect(m: Model, from: number, to: number): number[] | null {
  if (from === to) return [from];
  const cost = new Float64Array(m.n).fill(Infinity);
  const back = new Int32Array(m.n).fill(-1);
  const done = new Uint8Array(m.n);
  cost[from] = 0;
  // A small heap of [cost, star].
  const heap: [number, number][] = [[0, from]];
  const up = (i: number) => {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= heap[i]![0]) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const down = (i: number) => {
    for (;;) {
      let s = i;
      for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c]![0] < heap[s]![0]) s = c;
      if (s === i) return;
      [heap[s], heap[i]] = [heap[i]!, heap[s]!];
      i = s;
    }
  };
  while (heap.length) {
    const [, i] = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) (heap[0] = last), down(0);
    if (done[i]) continue;
    done[i] = 1;
    if (i === to) {
      const path = [to];
      for (let p = back[to]!; p >= 0; p = back[p]!) path.push(p);
      return path.reverse();
    }
    const through = i === from ? 0 : 0.45 * Math.log2(1 + m.stars[i]!.degree);
    for (const o of m.near[i]!) {
      if (o >= m.n || done[o]) continue;
      const c = cost[i]! + 1 + through;
      if (c < cost[o]!) {
        cost[o] = c;
        back[o] = i;
        heap.push([c, o]);
        up(heap.length - 1);
      }
    }
  }
  return null;
}

/** The brightest stars of a region, joined like a figure of an atlas (the shortest tree). */
export function figureLines(m: Model, g: number, x: ArrayLike<number>, y: ArrayLike<number>): [number, number][] {
  const members = m.regions[g]!.members;
  if (members.length < 3) return members.length === 2 ? [[members[0]!, members[1]!]] : [];
  const main = [...members].sort((a, b) => m.stars[b]!.degree - m.stars[a]!.degree || a - b).slice(0, Math.min(11, Math.max(4, Math.round(Math.sqrt(members.length) * 1.5))));
  const inTree = [main[0]!];
  const left = new Set(main.slice(1));
  const out: [number, number][] = [];
  while (left.size) {
    let best: [number, number] = [0, 0];
    let d = Infinity;
    for (const a of inTree)
      for (const b of left) {
        const q = (x[a]! - x[b]!) ** 2 + (y[a]! - y[b]!) ** 2;
        if (q < d) (d = q), (best = [a, b]);
      }
    out.push(best);
    left.delete(best[1]);
    inTree.push(best[1]);
  }
  return out;
}

export interface Local {
  /** Star, step, place around the centre. */
  at: Map<number, { depth: number; x: number; y: number }>;
  /** Radius of each circle, the first one included. */
  rings: number[];
  more: number;
}
/** The neighbourhood of a star, step by step, on circles around it. */
export function local(m: Model, centre: number, depth: number, angle: (i: number) => number, limit = 260): Local {
  const at = new Map<number, { depth: number; x: number; y: number }>([[centre, { depth: 0, x: 0, y: 0 }]]);
  const rings = [0];
  const turn = new Map<number, number>();
  let edge = [centre];
  let more = 0;
  let r = 0;
  for (let d = 1; d <= depth; d++) {
    const next: { i: number; a: number }[] = [];
    const seen = new Set<number>();
    for (const p of edge)
      for (const i of m.near[p]!) {
        if (at.has(i) || seen.has(i)) continue;
        seen.add(i);
        // Near its parent, so that threads do not cross the whole sky.
        next.push({ i, a: d === 1 ? angle(i) : turn.get(p)! + (m.stars[i]!.seed - 0.5) * 0.5 });
      }
    next.sort((a, b) => m.stars[b.i]!.degree - m.stars[a.i]!.degree || a.i - b.i);
    const keep = next.splice(0, Math.max(0, limit - at.size));
    more += next.length;
    if (!keep.length) break;
    // Two rows when one circle would be too tight.
    const rows = keep.length > 34 ? 3 : keep.length > 16 ? 2 : 1;
    r += Math.max(d === 1 ? 150 : 130, (keep.length / rows) * 34 / (2 * Math.PI) - r);
    keep.sort((a, b) => a.a - b.a || a.i - b.i);
    // Evenly spread, turned as close as possible to where they were.
    const step = (2 * Math.PI) / keep.length;
    const off = keep.reduce((s, k, j) => s + Math.atan2(Math.sin(k.a - j * step), Math.cos(k.a - j * step)), 0) / keep.length;
    keep.forEach(({ i }, j) => {
      const a = off + j * step;
      const rr = r + (j % rows) * 46;
      turn.set(i, a);
      at.set(i, { depth: d, x: rr * Math.cos(a), y: rr * Math.sin(a) });
    });
    rings.push(r);
    r += (rows - 1) * 46;
    edge = keep.map((k) => k.i);
  }
  return { at, rings, more };
}

/* ── Finding ── */

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Stars whose name, folder or tag holds every word; the best first. */
export function search(m: Model, q: string, limit = 8): number[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: [number, number][] = [];
  m.stars.forEach((s, i) => {
    const title = fold(s.title);
    const all = `${title} ${fold(s.id)} ${s.tags.map(fold).join(" ")}`;
    if (!words.every((w) => all.includes(w))) return;
    const score = (title.startsWith(words[0]!) ? 0 : words.every((w) => title.includes(w)) ? 10 : 30) - Math.min(8, Math.log2(1 + s.degree));
    hits.push([i, score]);
  });
  return hits.sort((a, b) => a[1] - b[1] || m.stars[a[0]]!.title.localeCompare(m.stars[b[0]]!.title)).slice(0, limit).map((h) => h[0]);
}

export interface Filters {
  folders: string[];
  tags: string[];
  states: ("hub" | "revise" | "progress" | "mastered" | "orphan" | "plain")[];
  /** Changed in the last … days; 0: any time. */
  days: number;
}
export const NO_FILTER: Filters = { folders: [], tags: [], states: [], days: 0 };
export const filtered = (f: Filters) => f.folders.length + f.tags.length + f.states.length + (f.days ? 1 : 0);

export type Mark = Filters["states"][number];
/** What a star is first of all: its colour. */
export const markOf = (s: Star): Mark => (s.hub ? "hub" : s.state === 1 ? "revise" : s.state === 3 ? "mastered" : s.orphan ? "orphan" : s.state === 2 ? "progress" : "plain");

export function passes(s: Star, f: Filters, now = Date.now() / 1000): boolean {
  if (s.kind !== "note") return true;
  if (f.folders.length && !f.folders.some((d) => s.folder === d || s.folder.startsWith(`${d}/`))) return false;
  if (f.tags.length && !f.tags.some((t) => s.tags.some((x) => x === t || x.startsWith(`${t}/`)))) return false;
  if (f.states.length && !f.states.some((k) => markOf(s) === k || (k === "orphan" && s.orphan) || (k === "revise" && s.state === 1) || (k === "mastered" && s.state === 3) || (k === "progress" && s.state === 2))) return false;
  return !f.days || s.modified >= now - f.days * 86_400;
}
