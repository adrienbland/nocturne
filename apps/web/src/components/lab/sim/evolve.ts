import type { Rng } from "./core";
import { randomWeights, weightCount } from "./nn";

/** A genome: the weights of a network, a few extra genes, and the family it comes from. */
export interface Genome {
  w: Float32Array;
  /** Extra genes (body, rhythm), free meaning. */
  g: Float32Array;
  lineage: number;
  /** Rank of the parent in the list of the generation before, -1 for a newcomer. */
  from: number;
}

export interface EvolveOptions {
  /** Strength of the mutations (1 = usual). */
  mutation: number;
  /** Kept as they are. */
  elite: number;
  sizes: number[];
  geneCount?: number;
  geneSigma?: number;
  /** Size of the first, random weights. */
  scale?: number;
}

export class Evolution {
  private nextLineage: number;
  constructor(
    readonly rng: Rng,
    readonly o: EvolveOptions,
    from = 0,
  ) {
    this.nextLineage = from;
  }
  fresh(): Genome {
    return { w: randomWeights(this.o.sizes, this.rng, this.o.scale), g: new Float32Array(this.o.geneCount ?? 0), lineage: this.nextLineage++, from: -1 };
  }
  /** First population: new genomes, or children of the ones given. */
  start(n: number, seeds: Genome[] = []): Genome[] {
    if (!seeds.length) return Array.from({ length: n }, () => this.fresh());
    this.nextLineage = Math.max(this.nextLineage, ...seeds.map((s) => s.lineage + 1));
    return Array.from({ length: n }, (_, i) => (i < seeds.length ? copy(seeds[i]!) : this.mutate(copy(seeds[i % seeds.length]!))));
  }
  mutate(c: Genome): Genome {
    const { rng, o } = this;
    // Most children change a little, a few change a lot: careful steps and bold jumps.
    const r = rng.next();
    const size = o.mutation * (r < 0.45 ? 0.1 : r < 0.85 ? 0.28 : 0.8);
    const rate = rng.next() < 0.5 ? 0.12 : 0.5;
    for (let i = 0; i < c.w.length; i++) if (rng.next() < rate) c.w[i] = Math.max(-6, Math.min(6, c.w[i]! + rng.gauss() * size));
    const gs = o.geneSigma ?? 0;
    if (gs) for (let i = 0; i < c.g.length; i++) if (rng.next() < 0.3) c.g[i] = Math.max(-1, Math.min(1, c.g[i]! + rng.gauss() * gs));
    return c;
  }
  /** The next generation: the best stay, the others are children of small tournaments. */
  next(pop: Genome[], fitness: ArrayLike<number>, n = pop.length): Genome[] {
    const { rng, o } = this;
    const order = pop.map((_, i) => i).sort((a, b) => fitness[b]! - fitness[a]! || a - b);
    const out = order.slice(0, Math.min(o.elite, n)).map((i) => ({ ...copy(pop[i]!), from: i }));
    const pick = () => {
      let best = order.length;
      for (let k = 0; k < 4; k++) best = Math.min(best, rng.int(order.length)); // a rank
      return order[best]!;
    };
    while (out.length < n) {
      if (rng.next() < 0.03) {
        out.push(this.fresh());
        continue;
      }
      const from = pick();
      const c = { ...copy(pop[from]!), from };
      if (rng.next() < 0.25) cross(c, pop[pick()]!, o.sizes, rng);
      this.mutate(c);
      if (rng.next() < 0.015) c.lineage = this.nextLineage++; // a new family branches off
      out.push(c);
    }
    return out;
  }
}

export const copy = (g: Genome): Genome => ({ w: g.w.slice(), g: g.g.slice(), lineage: g.lineage, from: g.from });

/** Whole neurons come from the second parent, so what a neuron learned stays together. */
function cross(c: Genome, b: Genome, sizes: number[], rng: Rng) {
  let k = 0;
  for (let l = 1; l < sizes.length; l++) {
    const n = sizes[l - 1]! + 1;
    for (let j = 0; j < sizes[l]!; j++, k += n) if (rng.next() < 0.5) c.w.set(b.w.subarray(k, k + n), k);
  }
  for (let i = 0; i < c.g.length; i++) if (rng.next() < 0.5) c.g[i] = b.g[i]!;
}

/** One generation of the family tree: parent, family and result (in thousandths) of each one, flat. */
export const treeRow = (pop: Genome[], score: ArrayLike<number>) => pop.flatMap((g, i) => [g.from, g.lineage, Math.round(score[i]! * 1000)]);

export function shares(pop: Genome[]): number[] {
  const m = new Map<number, number>();
  for (const g of pop) m.set(g.lineage, (m.get(g.lineage) ?? 0) + 1);
  return [...m].sort((a, b) => a[0] - b[0]).flat();
}

/** Reads saved weights, refusing what does not fit. */
export function readGenomes(raw: unknown, sizes: number[], geneCount = 0): Genome[] {
  if (!Array.isArray(raw)) return [];
  const n = weightCount(sizes);
  return raw.flatMap((r: { w?: unknown; g?: unknown; l?: unknown }) => {
    if (!r || !Array.isArray(r.w) || r.w.length !== n || !r.w.every((v) => typeof v === "number" && Number.isFinite(v))) return [];
    const g = new Float32Array(geneCount);
    if (Array.isArray(r.g)) r.g.slice(0, geneCount).forEach((v, i) => (g[i] = Number(v) || 0));
    return [{ w: Float32Array.from(r.w), g, lineage: Number(r.l) || 0, from: -1 }];
  });
}
