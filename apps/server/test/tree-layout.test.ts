import assert from "node:assert/strict";
import { test } from "node:test";

/** The lanes of the commit tree (apps/web/src/components/forge/tree/layout.ts), on the histories that break them. */
interface Node {
  h: string;
  p: string[];
  s?: string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { lay, rowsOf, ancestors, compare, sift, edgeIndex, mergedName }: any = await import(new URL("../../web/src/components/forge/tree/layout.ts", import.meta.url).href);

/** "m3 m2 f1": a commit then its parents. */
const read = (text: string): Node[] =>
  text
    .trim()
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .map(([h, ...p]) => ({ h: h!, p }));
const tips = (...names: string[]) => names.map((h) => ({ h, name: h }));

/** What must hold whatever the history: children above, no line through a commit, no two lines in one lane. */
function sound(list: Node[], t: { h: string; name: string }[]) {
  const at = rowsOf(list);
  const g = lay(list, t);
  const n = list.length;
  for (const e of g.edges) {
    assert.ok(e.from < e.to, "a parent is under its child");
    assert.equal(e.a, g.lane[e.from]);
    if (e.to < n) assert.equal(e.b, g.lane[e.to]);
    for (let r = e.from + 1; r < Math.min(e.to, n); r++) assert.notEqual(g.lane[r], e.via, `the line ${list[e.from]!.h} to row ${e.to} goes through ${list[r]?.h}`);
  }
  // In one lane, two lines side by side lead to the same commit.
  for (let r = 0; r < n; r++) {
    const down = new Map<number, number>();
    for (const e of g.edges) {
      if (e.from > r || e.to <= r) continue;
      const other = down.get(e.via);
      assert.ok(other === undefined || other === e.to, `lane ${e.via} is shared after row ${r}`);
      down.set(e.via, e.to);
    }
  }
  assert.equal(g.edges.length, list.reduce((k, c) => k + new Set(c.p).size, 0));
  if (t.length && at.has(t[0]!.h)) {
    const line = ancestors(list, at, [at.get(t[0]!.h)], true);
    for (let r = 0; r < n; r++) if (line[r]) assert.equal(g.lane[r], 0, "the main branch is on the first lane");
  }
  return g;
}
const lanes = (list: Node[], g: { lane: Int16Array }) => Object.fromEntries(list.map((c, i) => [c.h, g.lane[i]]));

test("a branch keeps its lane from its tip to where it left, main stays first even when it is behind", () => {
  const list = read(`
    f3 f2
    m3 m2
    f2 f1
    m2 m1
    f1 m1
    m1`);
  const g = sound(list, tips("m3", "f3"));
  assert.deepEqual(lanes(list, g), { f3: 1, m3: 0, f2: 1, m2: 0, f1: 1, m1: 0 });
  assert.equal(g.width, 2);
  const f = g.strands[1];
  assert.deepEqual([f.first, f.last, f.fork, f.merged], [0, 4, 5, -1]);
});

test("a merge of several branches at once", () => {
  const list = read(`
    o m a b c
    c m
    b m
    a m
    m`);
  const g = sound(list, tips("o"));
  assert.equal(g.width, 4);
  assert.deepEqual([...g.lane].sort(), [0, 0, 1, 2, 3]);
  assert.equal(g.strands.filter((s: { merged: number }) => s.merged === 0).length, 3);
});

test("two branches merged into each other", () => {
  const list = read(`
    a3 a2
    b3 b2
    a2 a1 b1
    b2 b1 a1
    a1 r
    b1 r
    r`);
  const g = sound(list, tips("a3", "b3"));
  // a2 takes b1 in, but b2 comes first on that lane: the line to b1 needs its own.
  const e = g.edges.find((x: { from: number; merge: boolean }) => x.from === 2 && x.merge);
  assert.notEqual(e.via, 1);
  assert.equal(e.b, 1);
});

test("several beginnings, one of them never joined", () => {
  const list = read(`
    m2 m1 x2
    p2 p1
    x2 x1
    m1
    p1
    x1`);
  const g = sound(list, tips("m2", "p2"));
  assert.deepEqual(g.strands.map((s: { fork: number }) => s.fork), [-1, -1, -1]);
});

test("a head on no branch, above and beside the main one", () => {
  const list = read(`
    wip d1
    m2 m1
    d1 m1
    m1`);
  assert.deepEqual(lanes(list, sound(list, tips("m2", "wip"))), { wip: 1, m2: 0, d1: 1, m1: 0 });
  // Work on top of main belongs to main.
  const on = read(`
    wip m2
    m2 m1
    m1`);
  assert.deepEqual([...sound(on, tips("wip")).lane], [0, 0, 0]);
});

test("what is not loaded yet goes on to the bottom", () => {
  const list = read(`
    m3 m2 z9
    f1 y1
    m2 m1`);
  const g = sound(list, tips("m3", "f1"));
  assert.deepEqual(g.edges.map((e: { to: number }) => e.to), [2, 3, 3, 3]);
  assert.deepEqual(sound([], []).edges, []);
  sound(read("a b\nb"), []);
});

/** A history made at random: branches opened, merged, crossed, started from nothing. */
function made(seed: number, n: number): { list: Node[]; tips: { h: string; name: string }[] } {
  let x = seed;
  const rnd = (k: number) => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0), (x >>> 8) % k);
  const heads = ["c0"];
  const list: Node[] = [{ h: "c0", p: [] }];
  for (let i = 1; i < n; i++) {
    const b = rnd(heads.length);
    const p = new Set([heads[b]!]);
    const what = rnd(10);
    if (what < 2) p.add(heads[rnd(heads.length)]!);
    if (what === 2) p.add(list[rnd(list.length)]!.h);
    if (what === 3) for (let k = 0; k < 3; k++) p.add(heads[rnd(heads.length)]!);
    const h = `c${i}`;
    list.push({ h, p: what === 9 && rnd(8) === 0 ? [] : [...p] });
    if (what === 4 && heads.length < 12) heads.push(h);
    else heads[b] = h;
  }
  return { list: list.reverse(), tips: [...new Set(heads)].map((h) => ({ h, name: h })) };
}
test("three hundred histories made at random", () => {
  for (let s = 1; s <= 300; s++) {
    const { list, tips: t } = made(s, 20 + (s % 60));
    sound(list, t);
  }
});

test("older commits, once loaded, do not move the newer ones, but for tangles", () => {
  let moved = 0;
  for (let s = 1; s <= 60; s++) {
    const { list, tips: all } = made(s, 160);
    // A branch whose last commit is further down may claim part of the way: only then does a line change.
    const t = all.filter((x) => list.findIndex((c) => c.h === x.h) < 80);
    const part = lay(list.slice(0, 80), t);
    const whole = lay(list, t);
    moved += Number([...whole.lane.slice(0, 80)].join() !== [...part.lane].join());
  }
  assert.ok(moved <= 3, `${moved} of 60 moved`);
});

test("ten thousand commits are laid out in no time", () => {
  const { list, tips: t } = made(7, 10_000);
  const from = performance.now();
  const g = lay(list, t);
  const find = edgeIndex(g.edges, list.length);
  assert.ok(performance.now() - from < 700);
  const want = g.edges.filter((e: { from: number; to: number }) => e.from <= 5060 && e.to >= 5000).length;
  assert.equal(find(5000, 5060).length, want);
});

test("where a branch leaves main, and only some commits", () => {
  const list = read(`
    f3 f2 m2
    m3 m2
    f2 m1
    m2 m1
    m1 m0
    m0`);
  const at = rowsOf(list);
  assert.deepEqual(compare(list, at, 0, 1), { base: 3, ahead: 2, behind: 1 });
  const some = sift(list, at, (c: Node) => ["f3", "m0", "m3"].includes(c.h)) as Node[];
  assert.deepEqual(some, [
    { h: "f3", p: ["m0"] },
    { h: "m3", p: ["m0"] },
    { h: "m0", p: [] },
  ]);
  sound(some, tips("m3", "f3"));
});

test("a merged branch is named by its merge", () => {
  assert.equal(mergedName("Merge branch 'feat/x' into dev"), "feat/x");
  assert.equal(mergedName("Merge pull request #12 from someone/fix/y"), "fix/y");
  assert.equal(mergedName("Merge branches 'a' and 'b'", 1), "b");
  assert.equal(mergedName("feat: a page"), null);
});
