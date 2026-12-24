/**
 * Where everything goes in a commit tree. Pure: no page, no colour, no size.
 *
 * Commits come children first. Each belongs to one strand: the line drawn by following first parents
 * from a tip. Tips are followed in the order given (the main branch, the one worked on, the others),
 * then whatever only a merge still holds. A strand keeps one lane from its tip to the commit it left
 * from, so a branch never moves; the first strand has lane 0 to itself. A merge joins the lane of what
 * it merges when the next commit there is the right one, and gets a lane of its own when it is not.
 * `own` is the commit worked on: its strand wears the colour of "you are here", wherever it is.
 * Lanes are given in the order they are needed: loading older commits does not move the newer ones.
 */

export interface Node {
  h: string;
  p: string[];
  s?: string;
}
export interface Tip {
  h: string;
  name: string;
}
export interface Strand {
  name: string;
  /** Known by a branch, or only by the merge that took it in. */
  live: boolean;
  lane: number;
  /** 0 to 5, or MAIN, or OWN. */
  tone: number;
  /** Rows of its first and last commits. */
  first: number;
  last: number;
  /** Row of the commit it left from. -1: it starts there itself. The number of rows: further down. */
  fork: number;
  /** Row of the first merge that took its tip in, or -1. */
  merged: number;
}
export interface Edge {
  /** Rows of the child and of the parent; the number of rows when the parent is further down. */
  from: number;
  to: number;
  /** Lanes of the child, of the way down, of the parent. */
  a: number;
  via: number;
  b: number;
  tone: number;
  merge: boolean;
}
export interface Layout {
  lane: Int16Array;
  strand: Int32Array;
  strands: Strand[];
  edges: Edge[];
  /** How many lanes are used. */
  width: number;
}

/** The tones the branches share; the first strand and the one worked on have theirs. */
export const TONES = 6;
export const MAIN = -1;
export const OWN = -2;

const hashOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** The branch a merge took in, when its message tells. `k`: which one, for a merge of several. */
export function mergedName(subject: string | undefined, k = 0): string | null {
  if (!subject) return null;
  const pull = /^Merge pull request #\d+ from [^/\s]+\/(\S+)/.exec(subject);
  if (pull) return pull[1]!;
  if (!/^Merge (remote-tracking )?(branch|branches|commit)/.test(subject)) return null;
  const names = [...subject.replace(/ into .*$/, "").matchAll(/'([^']+)'/g)].map((m) => m[1]!.replace(/^origin\//, ""));
  return names[k] ?? null;
}

export function rowsOf(list: readonly Node[]): Map<string, number> {
  const at = new Map<string, number>();
  for (let i = 0; i < list.length; i++) at.set(list[i]!.h, i);
  return at;
}

export function lay(list: readonly Node[], tips: readonly Tip[], at = rowsOf(list), own?: string): Layout {
  const n = list.length;
  const strand = new Int32Array(n).fill(-1);
  const strands: Strand[] = [];
  const rows: number[][] = [];
  /** Commits further down than what is loaded, and the strand that will go through them. */
  const awaited = new Map<string, number>();
  const claim = (start: number, name: string, live: boolean) => {
    const id = strands.length;
    const mine: number[] = [];
    let fork = -1;
    for (let r = start; ; ) {
      strand[r] = id;
      mine.push(r);
      const up = list[r]!.p[0];
      if (up === undefined) break;
      const next = at.get(up);
      if (next === undefined || strand[next]! >= 0) {
        fork = next ?? n;
        if (next === undefined && !awaited.has(up)) awaited.set(up, id);
        break;
      }
      r = next;
    }
    strands.push({ name, live, lane: -1, tone: -1, first: start, last: mine[mine.length - 1]!, fork, merged: -1 });
    rows.push(mine);
  };
  for (const tip of tips) {
    const r = at.get(tip.h);
    if (r !== undefined && strand[r]! < 0) claim(r, tip.name, true);
  }
  // Who takes each commit in, first come: names what no branch holds any more.
  const taken = new Map<number, [number, number]>();
  for (let r = 0; r < n; r++) {
    if (strand[r]! < 0) {
      const [by, k] = taken.get(r) ?? [-1, 0];
      claim(r, mergedName(list[by]?.s, k) ?? "", false);
    }
    const p = list[r]!.p;
    for (let k = 1; k < p.length; k++) {
      const q = at.get(p[k]!);
      if (q !== undefined && !taken.has(q)) taken.set(q, [r, k - 1]);
    }
  }

  /* What each lane is needed for, and from when to when. */
  interface Need {
    from: number;
    /** Which parent of that row, when several lines start there. */
    k: number;
    to: number;
    strand: number;
    lane: number;
    tone: number;
    name: string;
  }
  const needs: Need[] = strands.map((s, i) => ({ from: s.first, k: 0, to: s.fork < 0 ? s.last : s.fork, strand: i, lane: -1, tone: -1, name: s.name || list[s.first]!.h }));
  const joins: { from: number; to: number; need: Need }[] = [];
  const links = new Map<string, Need>();
  for (let r = 0; r < n; r++) {
    const c = list[r]!;
    for (let k = 1; k < c.p.length; k++) {
      const q = at.get(c.p[k]!) ?? n;
      if (q <= r) continue;
      let need: Need | undefined;
      if (q < n) {
        const id = strand[q]!;
        const own = rows[id]!;
        // The first commit of that strand below this row.
        let lo = 0;
        for (let hi = own.length; lo < hi; ) {
          const mid = (lo + hi) >> 1;
          if (own[mid]! > r) hi = mid;
          else lo = mid + 1;
        }
        if (own[lo] === q) {
          need = needs[id]!;
          if (!lo) {
            if (strands[id]!.merged < 0) strands[id]!.merged = r;
            if (r < need.from) ((need.from = r), (need.k = k));
          }
        }
      } else {
        const id = awaited.get(c.p[k]!);
        if (id !== undefined && strands[id]!.last < r) need = needs[id]!;
      }
      if (!need) {
        need = links.get(c.p[k]!);
        if (!need) {
          const id = q < n ? strand[q]! : -1;
          need = { from: r, k, to: q, strand: -1, lane: -1, tone: -1, name: id >= 0 ? needs[id]!.name : (mergedName(c.s, k - 1) ?? c.p[k]!) };
          links.set(c.p[k]!, need);
        }
      }
      joins.push({ from: r, to: q, need });
    }
  }

  /* Lanes, in the order they are needed: the lowest one that is free. */
  const all = [...needs, ...links.values()].sort((a, b) => a.from - b.from || a.k - b.k);
  const mine = own !== undefined && at.has(own) ? strand[at.get(own)!]! : -1;
  const until: number[] = [];
  const worn: number[] = [];
  const main = tips.length && at.has(tips[0]!.h) ? 0 : -1;
  for (const need of all) {
    let lane = main === 0 ? 1 : 0;
    if (main === 0 && need.strand === 0) lane = 0;
    else while (lane < until.length && until[lane]! >= need.from) lane++;
    while (until.length < lane) until.push(-1);
    until[lane] = need.to;
    need.lane = lane;
    if (need.strand >= 0 && need.strand === mine) need.tone = OWN;
    else if (lane === 0 && main === 0) need.tone = MAIN;
    else {
      // The same name keeps its colour, unless a neighbour already wears it.
      let tone = hashOf(need.name) % TONES;
      for (let i = 0; i < TONES && (worn[lane - 1] === tone || worn[lane + 1] === tone || worn[lane] === tone); i++) tone = (tone + 1) % TONES;
      need.tone = tone;
      worn[lane] = tone;
    }
  }
  const lane = new Int16Array(n);
  strands.forEach((s, i) => ((s.lane = needs[i]!.lane), (s.tone = needs[i]!.tone)));
  for (let r = 0; r < n; r++) lane[r] = strands[strand[r]!]!.lane;

  const edges: Edge[] = [];
  let j = 0;
  for (let r = 0; r < n; r++) {
    const s = strands[strand[r]!]!;
    const up = list[r]!.p[0];
    if (up !== undefined) {
      const q = at.get(up) ?? n;
      edges.push({ from: r, to: q, a: s.lane, via: s.lane, b: q < n ? lane[q]! : s.lane, tone: s.tone, merge: false });
    }
    for (; j < joins.length && joins[j]!.from === r; j++) {
      const { to, need } = joins[j]!;
      edges.push({ from: r, to, a: s.lane, via: need.lane, b: to < n ? lane[to]! : need.lane, tone: need.tone, merge: true });
    }
  }
  return { lane, strand, strands, edges, width: until.length };
}

/* ── What to draw for a part of the rows ── */

const BUCKET = 64;
/** Finds the lines that cross a window without going through them all. */
export function edgeIndex(edges: readonly Edge[], rows: number) {
  const buckets: number[][] = Array.from({ length: Math.ceil((rows + 1) / BUCKET) }, () => []);
  edges.forEach((e, i) => {
    for (let b = Math.floor(e.from / BUCKET); b <= Math.floor(Math.min(e.to, rows) / BUCKET); b++) buckets[b]!.push(i);
  });
  return (from: number, to: number): Edge[] => {
    const seen = new Set<number>();
    for (let b = Math.max(0, Math.floor(from / BUCKET)); b <= Math.floor(to / BUCKET) && b < buckets.length; b++) for (const i of buckets[b]!) if (edges[i]!.from <= to && edges[i]!.to >= from) seen.add(i);
    return [...seen].map((i) => edges[i]!);
  };
}

/* ── Questions about the history ── */

/** Every commit that leads to these ones, themselves included. `line`: by first parents only. */
export function ancestors(list: readonly Node[], at: Map<string, number>, from: readonly number[], line = false): Uint8Array {
  const seen = new Uint8Array(list.length);
  let first = list.length;
  for (const r of from) if (r >= 0 && r < list.length) ((seen[r] = 1), (first = Math.min(first, r)));
  // Parents are always further down: one pass is enough.
  for (let r = first; r < list.length; r++) {
    if (!seen[r]) continue;
    const p = list[r]!.p;
    for (let k = 0; k < (line ? Math.min(1, p.length) : p.length); k++) {
      const q = at.get(p[k]!);
      if (q !== undefined) seen[q] = 1;
    }
  }
  return seen;
}
/** Where a branch leaves another: the last commit they share, and how many each has since. */
export function compare(list: readonly Node[], at: Map<string, number>, branch: number, main: number) {
  const a = ancestors(list, at, [branch]);
  const b = ancestors(list, at, [main]);
  let base = -1;
  let ahead = 0;
  let behind = 0;
  for (let r = 0; r < list.length; r++) {
    if (a[r] && b[r]) base = base < 0 ? r : base;
    else if (a[r]) ahead++;
    else if (b[r]) behind++;
  }
  return { base, ahead, behind };
}
/** Only some commits, each linked to the nearest ones that stay. */
export function sift<T extends Node>(list: readonly T[], at: Map<string, number>, stays: (c: T, row: number) => boolean): T[] {
  const near: string[][] = new Array<string[]>(list.length);
  const out: T[] = [];
  for (let r = list.length - 1; r >= 0; r--) {
    const c = list[r]!;
    const up: string[] = [];
    for (const p of c.p) {
      const q = at.get(p);
      for (const h of q === undefined ? [p] : near[q]!) if (!up.includes(h) && up.length < 6) up.push(h);
    }
    if (stays(c, r)) {
      near[r] = [c.h];
      out.push(up.length === c.p.length && up.every((h, i) => h === c.p[i]) ? c : { ...c, p: up });
    } else near[r] = up;
  }
  return out.reverse();
}
