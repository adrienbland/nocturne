import type { Rng } from "./core";

/** Dense network, tanh everywhere. Weights live in one flat array: bias first, then inputs, per neuron. */
export const weightCount = (sizes: number[]) => sizes.slice(1).reduce((n, s, i) => n + s * (sizes[i]! + 1), 0);

export class Net {
  readonly acts: Float32Array;
  private readonly offs: number[] = [];
  constructor(
    readonly sizes: number[],
    public w: Float32Array,
  ) {
    let o = 0;
    for (const s of sizes) (this.offs.push(o), (o += s));
    this.acts = new Float32Array(o);
  }
  /** Fill `acts` from index 0 with the inputs, then call; returns the offset of the outputs. */
  forward(): number {
    const { acts, w, sizes, offs } = this;
    let k = 0;
    for (let l = 1; l < sizes.length; l++) {
      const from = offs[l - 1]!;
      const to = offs[l]!;
      const nIn = sizes[l - 1]!;
      const n = sizes[l]!;
      for (let j = 0; j < n; j++) {
        let s = w[k++]!;
        for (let i = 0; i < nIn; i++) s += w[k++]! * acts[from + i]!;
        acts[to + j] = Math.tanh(s);
      }
    }
    return offs[sizes.length - 1]!;
  }
}

export function randomWeights(sizes: number[], rng: Rng, scale = 1): Float32Array {
  const w = new Float32Array(weightCount(sizes));
  let k = 0;
  for (let l = 1; l < sizes.length; l++) {
    const sd = scale / Math.sqrt(sizes[l - 1]!);
    for (let j = 0; j < sizes[l]!; j++) {
      w[k++] = rng.gauss() * 0.3 * scale;
      for (let i = 0; i < sizes[l - 1]!; i++) w[k++] = rng.gauss() * sd * 1.4;
    }
  }
  return w;
}
