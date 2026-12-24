import type { GitTreeCommit, GitTreePage, GitTreeRef } from "@nocturne/shared";
import { ancestors, compare, lay, rowsOf, sift, type Layout, type Node, type Tip } from "./layout";

/** From what Git says to what is drawn: filters, order of the branches, names on each commit. */

/** The work not committed yet, as a first commit without a name. */
export const WORK = "*";
export interface TreeFilter {
  /** Name of a branch, or of a tag. */
  branch: string | null;
  author: number | null;
  remotes: boolean;
  line: boolean;
}
export interface Label {
  name: string;
  kind: GitTreeRef["kind"] | "head";
  current: boolean;
  /** Also there on the remote, at the same commit. */
  both: boolean;
}
export interface Model {
  list: GitTreeCommit[];
  at: Map<string, number>;
  g: Layout;
  labels: Map<string, Label[]>;
  /** Row of the main branch's last commit, -1 when it is not shown. */
  main: number;
  /** A merge in the whole history, even when what it took in is hidden. */
  merge: Uint8Array;
}

const LONG = /^(dev|develop|development|staging|preprod|next|release\b.*|production)$/;
const bare = (n: string) => n.replace(/^[^/]+\//, "");

/** The branches in the order they choose their line. */
function tipsOf(d: GitTreePage, at: Map<string, number>, list: readonly Node[], refs: GitTreeRef[], work: boolean): Tip[] {
  const here = refs.find((r) => r.kind === "branch" && r.name === d.main);
  const far = refs.find((r) => r.kind === "remote" && r.name === `origin/${d.main}`);
  let main = here ?? far;
  // The remote may be further: then it is the one that draws the line.
  if (here && far && here.h !== far.h && at.has(far.h) && at.has(here.h) && ancestors(list, at, [at.get(far.h)!], true)[at.get(here.h)!]) main = far;
  const head = d.head && { h: work && at.has(WORK) ? WORK : d.head.h, name: d.head.branch ?? "HEAD" };
  const order = { branch: 0, remote: 1, tag: 2 };
  const rest = refs
    .filter((r) => r !== main)
    .sort((a, b) => Number(LONG.test(bare(`/${b.name}`))) - Number(LONG.test(bare(`/${a.name}`))) || order[a.kind] - order[b.kind] || b.t - a.t);
  return [
    ...(main ? [{ h: head && main.h === d.head!.h ? head.h : main.h, name: d.main! }] : []),
    ...(head ? [head] : []),
    ...rest.map((r) => ({ h: r.h, name: r.kind === "remote" ? bare(r.name) : r.name })),
    ...d.stashes.map((s) => ({ h: s.h, name: s.ref })),
  ];
}

export function build(page: GitTreePage, f: TreeFilter, dirty: number): Model {
  // Following a file, a line starts at the first commit that touches it; the names stay where they are.
  const near = <T extends { h: string; near?: string }>(x: T): T => (x.near ? { ...x, h: x.near } : x);
  const d: GitTreePage = { ...page, refs: page.refs.map(near), head: page.head && near(page.head) };
  let list = d.commits;
  const work = dirty > 0 && Boolean(d.head) && (!f.branch || f.branch === d.head!.branch) && f.author === null;
  if (work) list = [{ h: WORK, p: [d.head!.h], a: -1, t: Math.floor(Date.now() / 1000), s: "" }, ...list];
  let at = rowsOf(list);
  const merges = new Set<string>();
  for (const c of d.commits) if (c.p.length > 1) merges.add(c.h);

  const refs = d.refs.filter((r) => f.remotes || r.kind !== "remote");
  const tips = tipsOf(d, at, list, f.remotes ? refs : [...refs, ...d.refs.filter((r) => r.name === `origin/${d.main}`)], work);
  const chosen = f.branch ? d.refs.filter((r) => r.name === f.branch) : null;
  if (chosen || !f.remotes || f.line) {
    const from = chosen ? [...chosen.map((r) => r.h), ...(work ? [WORK] : [])] : [...refs.map((r) => r.h), ...(d.head ? [d.head.h] : []), ...(work ? [WORK] : []), ...d.stashes.map((s) => s.h)];
    const seen = ancestors(list, at, from.map((h) => at.get(h) ?? -1), f.line);
    list = list.filter((_, r) => seen[r]);
    if (f.line) list = list.map((c) => (c.p.length > 1 ? { ...c, p: c.p.slice(0, 1) } : c));
    at = rowsOf(list);
  }
  let starts = tips;
  if (f.author !== null) {
    const whole = list;
    const was = at;
    list = sift(whole, was, (c) => c.a === f.author);
    at = rowsOf(list);
    // A branch whose last commit is hidden starts at the first one below that stays.
    starts = tips.map((x) => {
      let r = was.get(x.h);
      while (r !== undefined && !at.has(whole[r]!.h)) r = was.get(whole[r]!.p[0] ?? "");
      return r === undefined ? x : { ...x, h: whole[r]!.h };
    });
  }
  const g = lay(list, starts, at, d.head ? (work ? WORK : (starts.find((x) => x.name === (d.head!.branch ?? "HEAD"))?.h ?? d.head.h)) : undefined);
  const merge = new Uint8Array(list.length);
  list.forEach((c, r) => (merge[r] = Number(merges.has(c.h))));

  const labels = new Map<string, Label[]>();
  const add = (h: string, l: Label) => void (labels.get(h)?.push(l) ?? labels.set(h, [l]));
  if (page.head && !page.head.branch) add(page.head.h, { name: "HEAD", kind: "head", current: true, both: false });
  const rank = { branch: 0, remote: 1, tag: 2 };
  for (const r of page.refs.filter((r) => f.remotes || r.kind !== "remote").sort((a, b) => Number(b.name === page.head?.branch) - Number(a.name === page.head?.branch) || rank[a.kind] - rank[b.kind])) {
    // "dev" and "origin/dev" at the same place: one label.
    const same = r.kind === "remote" && labels.get(r.h)?.find((l) => l.kind === "branch" && l.name === bare(r.name));
    if (same) same.both = true;
    else add(r.h, { name: r.name, kind: r.kind, current: r.kind === "branch" && r.name === page.head?.branch, both: false });
  }
  const first = starts[0];
  return { list, at, g, labels, main: d.main && first?.name === d.main ? (at.get(first.h) ?? -1) : -1, merge };
}

/** The branch a commit was made on, where that branch leaves the main one, and the merge that brought it back. */
export function leaves(m: Model, row: number) {
  const s = m.g.strands[m.g.strand[row]!];
  if (!s || m.main < 0 || m.g.strand[row] === m.g.strand[m.main]) return null;
  const c = compare(m.list, m.at, s.first, m.main);
  // Once merged, the last commit in common is its own tip: where it left is told by its line.
  const done = c.ahead === 0;
  return { name: s.name, ahead: c.ahead, behind: c.behind, base: done ? (s.fork < m.list.length ? s.fork : -1) : c.base, merged: done ? s.merged : -1, done };
}
/** Rows of the commits made just after this one. */
export function childrenOf(m: Model, row: number): number[] {
  const h = m.list[row]!.h;
  const out: number[] = [];
  for (let r = row - 1; r >= 0 && out.length < 8; r--) if (m.list[r]!.p.includes(h)) out.push(r);
  return out;
}
/** The line a commit is on: back to the beginning by first parents, and up to the tip of its branch. */
export function lineage(m: Model, row: number): Uint8Array {
  const lit = ancestors(m.list, m.at, [row], true);
  const id = m.g.strand[row];
  for (let r = row - 1; r >= m.g.strands[id!]!.first; r--) if (m.g.strand[r] === id) lit[r] = 1;
  return lit;
}
