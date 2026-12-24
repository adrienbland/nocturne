import type { ReadingStatus, ReadingTaste } from "@nocturne/shared";

/**
 * Suggestions, worked out here from what was read, how it was noted and what was left. No outside
 * model: each series is a handful of words (genres, and the tags its readers voted for), the taste is
 * the sum of those of the series liked less those of the series dropped, and a suggestion always knows
 * which of them it comes from.
 */
export interface Known {
  id: number;
  title: string;
  type: string | null;
  genres: string[];
  tags: [string, number][];
  rating: number | null;
  votes: number;
  completed: boolean | null;
  latest: number | null;
  /** Series the catalogue puts next to it, 0 to 1. */
  recs: [number, number][];
}
export interface Read extends Known {
  status: ReadingStatus;
  score: number | null;
  chapter: number;
  /** Days since it was last opened; null: never. */
  since: number | null;
}
type Bag = Map<string, number>;

/** Words that say how a work was made or sold, not what it is like. */
const DULL = /award|adapted|adaptation|based on|full color|full colour|webtoon|web ?comic|digital|collection|volume|popular|published|serializ|ranked|licensed|censor|anthology|protagonist\/s|^long|^short/i;

export function bagOf(k: Pick<Known, "genres" | "tags" | "type">): Bag {
  const b: Bag = new Map();
  for (const g of k.genres) b.set(`g:${g}`, 1);
  const top = Math.max(1, k.tags[0]?.[1] ?? 1);
  for (const [t, v] of k.tags) if (!DULL.test(t)) b.set(`t:${t}`, 0.35 + 0.65 * (v / top));
  if (k.type) b.set(`y:${k.type}`, 0.4);
  return b;
}

/** -1.5 to 1.6: how much one series says about the taste. */
export function weightOf(r: Read): number {
  const fresh = r.since === null ? 0.6 : 0.5 + 0.5 * Math.exp(-r.since / 90);
  if (r.status === "dropped") return r.score && r.score >= 7 ? -0.1 : -0.8;
  const base = { reading: 0.55, done: 0.75, paused: 0.1, planned: 0.15 }[r.status];
  // Going far is a note too.
  const far = r.status === "planned" ? 0 : 0.35 * Math.min(1, r.chapter / 60);
  const noted = r.score ? (r.score - 6) / 3 : 0;
  return Math.max(-1.5, Math.min(1.6, (base + far) * fresh + noted));
}

export class Taste {
  private rare = new Map<string, number>();
  readonly sum: Bag = new Map();
  private liked: { r: Read; w: number; bag: Bag }[] = [];
  private refs = new Map<number, { w: number; from: Read }[]>();

  constructor(
    reads: Read[],
    /** Everything known, to tell rare words from common ones. */
    all: Pick<Known, "genres" | "tags" | "type">[],
    private hand: Record<string, number> = {},
  ) {
    const n = new Map<string, number>();
    for (const k of all) for (const w of bagOf(k).keys()) n.set(w, (n.get(w) ?? 0) + 1);
    for (const [w, c] of n) this.rare.set(w, Math.log(1 + all.length / (1 + c)) + 0.25);
    for (const r of reads) {
      const w = weightOf(r);
      const bag = bagOf(r);
      this.liked.push({ r, w, bag });
      const long = Math.sqrt([...bag].reduce((s, [k, v]) => s + (v * this.idf(k)) ** 2, 0)) || 1;
      for (const [k, v] of bag) this.sum.set(k, (this.sum.get(k) ?? 0) + (w * v * this.idf(k)) / long);
      for (const [id, x] of r.recs) this.refs.set(id, [...(this.refs.get(id) ?? []), { w: w * x, from: r }]);
    }
  }
  private idf = (k: string) => this.rare.get(k) ?? 1;

  /** null: a word he never wants to see again is in it. */
  judge(k: Known, o: { bold?: boolean } = {}): { score: number; because: Read[]; shared: string[] } | null {
    const bag = bagOf(k);
    let push = 0;
    for (const w of bag.keys()) {
      const h = this.hand[w.slice(2)] ?? 0;
      if (h <= -2) return null;
      push += h * 0.45;
    }
    const norm = Math.sqrt([...bag].reduce((s, [w, v]) => s + (v * this.idf(w)) ** 2, 0)) || 1;
    const all = Math.sqrt([...this.sum.values()].reduce((s, v) => s + v * v, 0)) || 1;
    const parts = [...bag].map(([w, v]) => [w, (v * this.idf(w) * (this.sum.get(w) ?? 0)) / norm / all] as const);
    const near = parts.reduce((s, [, v]) => s + v, 0);
    const links = this.refs.get(k.id) ?? [];
    const pulled = Math.min(0.5, links.reduce((s, l) => s + l.w * 0.22, 0));
    // A note given by few people says little.
    const good = k.rating ? ((k.rating - 6.8) / 2) * Math.min(1, k.votes / 60) : -0.05;
    const score = near * 1.4 + pulled + good * (o.bold ? 0.15 : 0.4) + push;

    const like = this.liked
      .filter((l) => l.w > 0.25 && l.r.id !== k.id)
      .map((l) => {
        let dot = 0;
        for (const [w, v] of l.bag) if (!w.startsWith("y:")) dot += v * (bag.get(w) ?? 0) * this.idf(w) ** 2;
        const ln = Math.sqrt([...l.bag].reduce((s, [w, v]) => s + (v * this.idf(w)) ** 2, 0)) || 1;
        return { l, n: (dot / ln / norm) * (0.5 + l.w) + (links.find((x) => x.from.id === l.r.id) ? 0.4 : 0) };
      })
      .filter((x) => x.n > 0.12)
      .sort((a, b) => b.n - a.n)
      .slice(0, 2)
      .map((x) => x.l.r);
    const shared = parts
      .filter(([w, v]) => v > 0 && !w.startsWith("y:"))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([w]) => w.slice(2));
    return { score, because: like, shared };
  }

  /** The words that count most, both ways, for the sliders. */
  tastes(n = 14): ReadingTaste[] {
    const top = Math.max(0.001, ...[...this.sum.values()].map(Math.abs));
    const list = [...this.sum].filter(([k]) => !k.startsWith("y:")).map(([k, v]) => ({ name: k.slice(2), kind: (k.startsWith("g:") ? "genre" : "tag") as "genre" | "tag", weight: Math.round((v / top) * 100) / 100, hand: this.hand[k.slice(2)] ?? 0 }));
    const kept = list.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, n);
    // Those already moved by hand stay in sight.
    for (const [name, hand] of Object.entries(this.hand)) if (hand && !kept.some((k) => k.name === name)) kept.push(list.find((l) => l.name === name) ?? { name, kind: "tag", weight: 0, hand });
    return kept;
  }
}

/** The best first, without the same reason coming back all the time. */
export function spread<T extends { score: number; because: { id: number }[] }>(list: T[], n: number): T[] {
  const left = [...list].sort((a, b) => b.score - a.score);
  const used = new Map<number, number>();
  const out: T[] = [];
  while (left.length && out.length < n) {
    let best = 0;
    let top = -Infinity;
    for (let i = 0; i < Math.min(left.length, 60); i++) {
      const s = left[i]!.score - left[i]!.because.reduce((x, b) => x + 0.07 * (used.get(b.id) ?? 0), 0);
      if (s > top) [top, best] = [s, i];
    }
    const [x] = left.splice(best, 1);
    for (const b of x!.because) used.set(b.id, (used.get(b.id) ?? 0) + 1);
    out.push(x!);
  }
  return out;
}
