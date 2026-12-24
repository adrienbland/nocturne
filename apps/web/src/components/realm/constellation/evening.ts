import { fold, hash, type Model } from "./model";

/** The star of the evening: one note to read again, the same all day. To revise first, then what has slept longest. */
export function eveningOf(m: Model, day: string): number | null {
  const own = m.stars.slice(0, m.n).map((s, i) => ({ s, i })).filter(({ s }) => !s.hub && s.words > 20);
  if (!own.length) return null;
  const wait = own.filter(({ s }) => s.state === 1);
  const old = [...(wait.length >= 3 ? wait : own)].sort((a, b) => a.s.modified - b.s.modified);
  return old[hash(day) % Math.max(1, Math.ceil(old.length / 3))]!.i;
}

const words = (s: string) => new Set(fold(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3));

/** Notes a lonely one could be linked to: words of the title and tags they share, then the same folder. */
export function kin(m: Model, at: number): number[] {
  const me = m.stars[at]!;
  const mine = words(me.title);
  const near = new Set(m.near[at]);
  return m.stars
    .slice(0, m.n)
    .map((s, i) => {
      if (i === at || near.has(i)) return { i, n: 0 };
      let n = s.tags.filter((x) => me.tags.includes(x)).length * 2;
      for (const w of words(s.title)) if (mine.has(w)) n += 3;
      if (n && s.folder === me.folder) n += 1.5;
      if (s.hub && s.folder === me.folder) n += 2.5;
      return { i, n };
    })
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n || m.stars[b.i]!.degree - m.stars[a.i]!.degree)
    .slice(0, 5)
    .map((x) => x.i);
}
