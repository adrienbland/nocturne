import type { LabForecastReport, LabSmallRival } from "@nocturne/shared";

/**
 * Small models that learn in seconds on the processor. Nothing here knows the hub: numbers and
 * words in, numbers out. The long loops give the hand back now and then, because the same process
 * answers the pages.
 */

let since = 0;
/** Lets the server answer someone else when we have worked for a while. */
export async function breathe(): Promise<void> {
  if (Date.now() - since < 12) return;
  await new Promise<void>((r) => setImmediate(r));
  since = Date.now();
}
/** The same numbers for the same seed, everywhere. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const mean = (v: readonly number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0);
export function quantile(v: readonly number[], q: number): number {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo]! + ((s[lo + 1] ?? s[lo]!) - s[lo]!) * (i - lo);
}
export const median = (v: readonly number[]) => quantile(v, 0.5);
export const round = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

/* ── Words ── */

const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const EMPTY = new Set("le la les un une des de du d l et ou a au aux en dans sur pour par avec est sont ce cette ces il elle on nous vous je tu qui que quoi dont ne pas plus se sa son ses the of to and in is for on with that this it as at be are".split(" "));
/** What a text is made of, for a model: words, their beginnings, pairs of words, and the size of an amount rather than the amount. */
export function features(text: string): string[] {
  const out: string[] = [];
  const t = flat(text).replace(/(-?)(\d+)[.,](\d\d)\s*€/g, (_m, sign: string, e: string) => ` €${sign ? "moins" : "plus"}${Math.min(6, Math.floor(Math.log2(Number(e) / 3 + 1)))} `);
  let before = "";
  for (const w of t.match(/€\w+|[\p{L}\p{N}_]+/gu) ?? []) {
    const k = /^\d+$/.test(w) ? "#" : w;
    if (k.length < 2 && k !== "#") continue;
    if (EMPTY.has(k)) continue;
    out.push(k);
    if (k.length > 5 && !k.startsWith("€")) out.push(`${k.slice(0, 5)}~`);
    if (before && k !== "#") out.push(`${before} ${k}`);
    before = k === "#" ? "" : k;
  }
  return out;
}
export type Sparse = [Int32Array, Float32Array];
export interface Vocab {
  words: string[];
  idf: number[];
}
export function vocabulary(bags: string[][], most = 6000, least = bags.length > 60 ? 2 : 1): Vocab {
  const df = new Map<string, number>();
  for (const b of bags) for (const w of new Set(b)) df.set(w, (df.get(w) ?? 0) + 1);
  const kept = [...df].filter(([, n]) => n >= least && n < Math.max(3, bags.length * 0.95)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, most);
  return { words: kept.map(([w]) => w), idf: kept.map(([, n]) => round(Math.log((1 + bags.length) / (1 + n)) + 1)) };
}
export const indexOf = (v: Vocab) => new Map(v.words.map((w, i) => [w, i]));
/** The words that count, weighed, on a sphere: long and short texts are compared fairly. */
export function weigh(bag: string[], v: Vocab, at: Map<string, number>): Sparse {
  const n = new Map<number, number>();
  for (const w of bag) {
    const i = at.get(w);
    if (i !== undefined) n.set(i, (n.get(i) ?? 0) + 1);
  }
  const ids = Int32Array.from(n.keys());
  const val = Float32Array.from(n.entries(), ([i, c]) => (1 + Math.log(c)) * v.idf[i]!);
  let size = 0;
  for (const x of val) size += x * x;
  size = Math.sqrt(size) || 1;
  for (let i = 0; i < val.length; i++) val[i]! /= size;
  return [ids, val];
}

/* ── Labels: a line between each answer and the others ── */

export interface Classifier {
  vocab: Vocab;
  labels: string[];
  /** One row of weights per label, then one bias each. */
  weights: Float32Array;
  bias: Float32Array;
  /** Divides the scores so that "80 % sure" is right eight times out of ten. */
  heat: number;
}
const softmax = (z: number[]): number[] => {
  const top = Math.max(...z);
  const e = z.map((x) => Math.exp(x - top));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
};
export async function learnLabels(rows: { prompt: string; answer: string }[], o: { rounds?: number; seed?: number } = {}): Promise<Classifier> {
  const bags = rows.map((r) => features(r.prompt));
  const vocab = vocabulary(bags);
  const at = indexOf(vocab);
  const labels = [...new Set(rows.map((r) => r.answer))].sort();
  const y = rows.map((r) => labels.indexOf(r.answer));
  const x = bags.map((b) => weigh(b, vocab, at));
  const [n, k, d] = [rows.length, labels.length, vocab.words.length];
  const weights = new Float32Array(k * d);
  const bias = new Float32Array(k);
  const seenW = new Float32Array(k * d).fill(1e-2);
  const seenB = new Float32Array(k).fill(1e-2);
  // A rare answer weighs a little more, without shouting over the others.
  const count = labels.map((_, i) => y.filter((v) => v === i).length);
  const heavy = count.map((c) => Math.sqrt(n / (k * c)));
  const roll = dice(o.seed ?? 7);
  const order = rows.map((_, i) => i);
  const rounds = o.rounds ?? 30;
  for (let e = 0; e < rounds; e++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    for (const i of order) {
      const [ids, val] = x[i]!;
      const z = labels.map((_, c) => {
        let s = bias[c]!;
        for (let q = 0; q < ids.length; q++) s += weights[c * d + ids[q]!]! * val[q]!;
        return s;
      });
      const p = softmax(z);
      const w = heavy[y[i]!]!;
      for (let c = 0; c < k; c++) {
        const g = (p[c]! - (y[i] === c ? 1 : 0)) * w;
        if (Math.abs(g) < 1e-4) continue;
        seenB[c]! += g * g;
        bias[c]! -= (0.3 * g) / Math.sqrt(seenB[c]!);
        for (let q = 0; q < ids.length; q++) {
          const a = c * d + ids[q]!;
          const gg = g * val[q]! + 2e-4 * weights[a]!;
          seenW[a]! += gg * gg;
          weights[a]! -= (0.5 * gg) / Math.sqrt(seenW[a]!);
        }
      }
      await breathe();
    }
  }
  return { vocab, labels, weights, bias, heat: 1 };
}
export interface Reader {
  (text: string): { label: string; p: number }[];
  /** What pushed towards one label in this text. */
  why(text: string, label: string): [string, number][];
}
export function reader(m: Classifier): Reader {
  const at = indexOf(m.vocab);
  const d = m.vocab.words.length;
  const read = ((text: string) => {
    const [ids, val] = weigh(features(text), m.vocab, at);
    const z = m.labels.map((_, c) => {
      let s = m.bias[c]!;
      for (let q = 0; q < ids.length; q++) s += m.weights[c * d + ids[q]!]! * val[q]!;
      return s / m.heat;
    });
    return softmax(z).map((p, i) => ({ label: m.labels[i]!, p })).sort((a, b) => b.p - a.p);
  }) as Reader;
  read.why = (text, label) => {
    const c = m.labels.indexOf(label);
    const [ids, val] = weigh(features(text), m.vocab, at);
    return [...ids].map((i, q) => [m.vocab.words[i]!, round(m.weights[c * d + i]! * val[q]!)] as [string, number]).filter(([w, v]) => !w.endsWith("~") && Math.abs(v) > 0.02).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 6);
  };
  return read;
}
/** The words that speak the most for each label. */
export function telling(m: Classifier, n = 6): { label: string; words: [string, number][] }[] {
  const d = m.vocab.words.length;
  return m.labels.map((label, c) => {
    const best = m.vocab.words.map((w, i) => [w, m.weights[c * d + i]!] as [string, number]).filter(([w]) => !w.endsWith("~") && w !== "#");
    return { label, words: best.sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, v]) => v > 0.05).map(([w, v]) => [w, round(v, 2)] as [string, number]) };
  });
}
const pack = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
const unpack = (s: string) => {
  const b = Buffer.from(s, "base64");
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
export const saveClassifier = (m: Classifier) => ({ ...m, weights: pack(m.weights), bias: pack(m.bias) });
export const loadClassifier = (o: ReturnType<typeof saveClassifier>): Classifier => ({ ...o, weights: unpack(o.weights), bias: unpack(o.bias) });

/** Which part of the exam each row belongs to: two copies of a question are always together. */
export function folds(keys: string[], k = 5): number[] {
  const seen = new Map<string, number>();
  const sorted = [...new Set(keys)].sort();
  sorted.forEach((s, i) => seen.set(s, i % k));
  return keys.map((s) => seen.get(s)!);
}
/** One number that makes the certainty honest, found on answers given to questions never read. */
export function cool(said: { z: number[]; right: number }[]): number {
  let best = 1;
  let low = Infinity;
  for (let t = 0.15; t <= 6; t *= 1.12) {
    const loss = mean(said.map((s) => (s.right < 0 ? 6 : -Math.log(Math.max(1e-6, softmax(s.z.map((v) => v / t))[s.right]!)))));
    if (loss < low) ((low = loss), (best = t));
  }
  return round(best);
}

/* ── A number from a text: how long it will take ── */

export interface Guesser {
  vocab: Vocab;
  weights: number[];
  bias: number;
  /** Usual error, on the log scale. */
  spread: number;
}
export async function learnNumber(rows: { prompt: string; value: number }[]): Promise<Guesser> {
  const bags = rows.map((r) => features(r.prompt));
  const vocab = vocabulary(bags, 2000);
  const at = indexOf(vocab);
  const x = bags.map((b) => weigh(b, vocab, at));
  const y = rows.map((r) => Math.log(Math.max(0.5, r.value)));
  const bias = median(y);
  const w = new Array<number>(vocab.words.length).fill(0);
  for (let e = 0; e < 60; e++)
    for (let i = 0; i < rows.length; i++) {
      const [ids, val] = x[i]!;
      let s = bias;
      for (let q = 0; q < ids.length; q++) s += w[ids[q]!]! * val[q]!;
      // One very long evening must not pull everything: the error counted is capped.
      const err = Math.max(-1.5, Math.min(1.5, s - y[i]!));
      const pace = 0.35 / (1 + e * 0.15);
      for (let q = 0; q < ids.length; q++) w[ids[q]!]! -= pace * (err * val[q]! + 0.01 * w[ids[q]!]!);
      await breathe();
    }
  return { vocab, weights: w.map((v) => round(v, 4)), bias: round(bias, 4), spread: 0.5 };
}
export function guess(m: Guesser, text: string): { value: number; low: number; high: number; because: [string, number][] } {
  const [ids, val] = weigh(features(text), m.vocab, indexOf(m.vocab));
  let s = m.bias;
  for (let q = 0; q < ids.length; q++) s += m.weights[ids[q]!]! * val[q]!;
  const because = [...ids].map((i, q) => [m.vocab.words[i]!, round(m.weights[i]! * val[q]!)] as [string, number]).filter(([w, v]) => !w.endsWith("~") && Math.abs(v) > 0.02).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5);
  return { value: Math.exp(s), low: Math.exp(s - m.spread), high: Math.exp(s + m.spread), because };
}

/* ── What comes next in a series ── */

export interface Series {
  /** Seconds between two points. */
  step: number;
  /** Unix seconds of the first one. */
  from: number;
  values: number[];
}
/** Points at any moment put on a regular line: averages, and holes filled between their two edges. */
export function regular(points: [number, number][], step: number): Series {
  if (!points.length) return { step, from: 0, values: [] };
  const from = Math.floor(points[0]![0] / step) * step;
  const n = Math.floor((points.at(-1)![0] - from) / step) + 1;
  const sum = new Array<number>(n).fill(0);
  const hit = new Array<number>(n).fill(0);
  for (const [t, v] of points) {
    const i = Math.floor((t - from) / step);
    ((sum[i]! += v), hit[i]!++);
  }
  const values = sum.map((s, i) => (hit[i] ? s / hit[i]! : NaN));
  for (let i = 1; i < n; i++)
    if (Number.isNaN(values[i]!)) {
      let j = i;
      while (Number.isNaN(values[j]!)) j++;
      for (let q = i; q < j; q++) values[q] = values[i - 1]! + ((values[j]! - values[i - 1]!) * (q - i + 1)) / (j - i + 1);
      i = j;
    }
  return { step, from, values };
}
/** Solves (AᵀA + λI) w = Aᵀy by elimination: a dozen unknowns. */
function ridge(a: number[][], y: number[], lambda: number): number[] {
  const d = a[0]!.length;
  const m = Array.from({ length: d }, (_, i) => Array.from({ length: d + 1 }, (_, j) => (j === d ? a.reduce((s, r, q) => s + r[i]! * y[q]!, 0) : a.reduce((s, r) => s + r[i]! * r[j]!, 0) + (i === j && i > 0 ? lambda * a.length : 0))));
  for (let i = 0; i < d; i++) {
    let p = i;
    for (let q = i + 1; q < d; q++) if (Math.abs(m[q]![i]!) > Math.abs(m[p]![i]!)) p = q;
    [m[i], m[p]] = [m[p]!, m[i]!];
    const v = m[i]![i]! || 1e-9;
    for (let j = i; j <= d; j++) m[i]![j]! /= v;
    for (let q = 0; q < d; q++) {
      if (q === i) continue;
      const f = m[q]![i]!;
      if (f) for (let j = i; j <= d; j++) m[q]![j]! -= f * m[i]![j]!;
    }
  }
  return m.map((r) => r[d]!);
}
const DAY = 86_400;
type Ahead = (s: Series, until: number, n: number) => number[];
/** A straight line through the recent past that one odd day does not bend; `turn` is the length of a day, whose shape must not be taken for a slope. */
function trend(v: number[], turn = 0): { slope: number; last: number } {
  if (turn > 1 && v.length >= turn * 1.5) {
    const slope = median(v.slice(turn).map((x, i) => (x - v[i]!) / turn));
    return { slope, last: median(v.slice(-turn)) + (slope * turn) / 2 };
  }
  const x = v.length > 60 ? v.filter((_, i) => i % Math.ceil(v.length / 60) === 0) : v;
  const gap = v.length > 60 ? Math.ceil(v.length / 60) : 1;
  const s: number[] = [];
  for (let i = 0; i < x.length; i++) for (let j = i + 1; j < x.length; j++) s.push((x[j]! - x[i]!) / (j - i));
  const slope = median(s) / gap;
  return { slope, last: median(v.map((y, i) => y + slope * (v.length - 1 - i))) };
}
/** The one that learns: a slope, the shape of a day and of a week, and how long a surprise lasts. */
export function learnSeries(s: Series, until: number): (n: number) => number[] {
  const v = s.values.slice(0, until);
  const n0 = v.length;
  if (n0 < 4) return (n) => Array.from({ length: n }, () => v.at(-1) ?? 0);
  const day = DAY / s.step;
  const base = mean(v);
  const scale = Math.sqrt(mean(v.map((x) => (x - base) ** 2))) || 1;
  const waves: number[] = []; // periods, in points
  if (day >= 6 && n0 >= day * 0.9) waves.push(day, day / 2, ...(n0 >= day * 2 ? [day / 3] : []));
  if (n0 >= day * 14) waves.push(day * 7, day * 3.5);
  // A slope is only told from a wave when more than one wave was seen.
  const slope = !waves.length || n0 >= day * 1.8;
  const from = s.from / s.step;
  const row = (i: number) => [1, ...(slope ? [(i - n0) / n0] : []), ...waves.flatMap((p) => [Math.sin((2 * Math.PI * ((from + i) % p)) / p), Math.cos((2 * Math.PI * ((from + i) % p)) / p)])];
  const a: number[][] = [];
  const y: number[] = [];
  const skip = Math.max(1, Math.floor(n0 / 3000));
  for (let i = 0; i < n0; i += skip) {
    const w = Math.sqrt(2 ** ((i - n0) / (n0 * 0.6))); // the recent past counts more
    (a.push(row(i).map((x) => x * w)), y.push(((v[i]! - base) / scale) * w));
  }
  const w = ridge(a, y, 0.004);
  const at = (i: number) => row(i).reduce((t, x, q) => t + x * w[q]!, 0);
  const rest = v.map((x, i) => (x - base) / scale - at(i));
  // How much of a gap is still there a few points later.
  const lag = Math.max(1, Math.round(n0 / 60));
  let [up, down] = [0, 0];
  for (let i = lag; i < n0; i++) ((up += rest[i]! * rest[i - lag]!), (down += rest[i - lag]! ** 2));
  const keep = Math.max(0, Math.min(0.995, up / (down || 1))) ** (1 / lag);
  const now = mean(rest.slice(-Math.max(1, Math.min(3, Math.round(lag / 2)))));
  return (n) => Array.from({ length: n }, (_, h) => (at(n0 + h) + now * keep ** (h + 1)) * scale + base);
}
const SIMPLE: Record<"last" | "yesterday" | "line", Ahead> = {
  last: (s, u, n) => Array.from({ length: n }, () => s.values[u - 1]!),
  yesterday: (s, u, n) => {
    const day = Math.max(1, Math.round(DAY / s.step));
    const p = day > 1 ? day : 7;
    return Array.from({ length: n }, (_, i) => s.values[u - p + (i % p)] ?? s.values[u - 1]!);
  },
  line: (s, u, n) => {
    const t = trend(s.values.slice(Math.max(0, u - Math.max(8, Math.round(u / 2), Math.round((DAY / s.step) * 2))), u), Math.round(DAY / s.step));
    return Array.from({ length: n }, (_, i) => t.last + t.slope * (i + 1));
  },
};
/** Learns, takes its exam on the end of the series against three methods that learn nothing, and says what comes next with the best. */
export async function forecast(s: Series, o: { unit: string; ahead: number; limit?: number | null; floor?: number }): Promise<{ report: LabForecastReport; score: number; rival: { who: LabSmallRival; score: number } }> {
  const n = s.values.length;
  const day = Math.round(DAY / s.step);
  const h = Math.max(1, Math.min(o.ahead, Math.floor(n / 4)));
  const from = Math.max(Math.floor(n * 0.6), Math.min(n - h, 4));
  const origins: number[] = [];
  const hop = Math.max(1, Math.floor((n - h - from) / 11));
  for (let u = from; u + h <= n; u += hop) origins.push(u);
  const who: LabSmallRival[] = ["model", "last", "line", ...((day > 1 ? n - h > day : n > 14) ? (["yesterday"] as const) : [])];
  const errors = new Map<LabSmallRival, number[][]>(who.map((w) => [w, []]));
  let said: [number, number][] = [];
  const kept = new Map<LabSmallRival, [number, number][]>();
  for (const u of origins) {
    const learned = learnSeries(s, u);
    for (const w of who) {
      const p = w === "model" ? learned(h) : SIMPLE[w as "last"](s, u, h);
      errors.get(w)!.push(p.map((x, i) => x - s.values[u + i]!));
      kept.set(w, [...(kept.get(w) ?? []).filter(([t]) => t < s.from + u * s.step), ...p.map((x, i) => [s.from + (u + i) * s.step, round(x)] as [number, number])]);
    }
    await breathe();
  }
  const size = (w: LabSmallRival) => mean(errors.get(w)!.flat().map(Math.abs));
  const scores = who.map((w) => ({ who: w, value: round(size(w), 4) }));
  const best = [...scores].sort((a, b) => a.value - b.value)[0]!.who;
  said = kept.get(best)!;
  const full = best === "model" ? learnSeries(s, n)(o.ahead) : SIMPLE[best as "last"](s, n, o.ahead);
  // The band is what it got wrong before, step by step; further than it was tested, it keeps opening.
  const byStep = Array.from({ length: h }, (_, i) => errors.get(best)!.map((e) => Math.abs(e[i]!)));
  const wide: number[] = [];
  for (let i = 0; i < o.ahead; i++) {
    const v = i < h ? quantile([...byStep[i]!, ...(byStep[i - 1] ?? []), ...(byStep[i + 1] ?? [])], 0.8) : wide[h - 1]! * Math.sqrt((i + 1) / h);
    wide.push(Math.max(v, wide[i - 1] ?? 0));
  }
  const all = errors.get(best)!.flatMap((e) => e.map((x, i) => Number(Math.abs(x) <= wide[i]!)));
  const last = s.from + n * s.step;
  const floor = o.floor ?? -Infinity;
  const slope = trend(s.values.slice(-Math.max(8, Math.round(n / 2), day * 2)), day).slope * (DAY / s.step);
  const limit = o.limit ?? null;
  let reach: number | null = null;
  if (limit !== null) {
    const i = full.findIndex((v) => v >= limit);
    const left = (limit - full.at(-1)!) / slope;
    if (i >= 0) reach = last + i * s.step;
    else if (slope > limit * 1e-5 && left < 730) reach = Math.round(last + o.ahead * s.step + left * DAY);
  }
  let hours: number[] | null = null;
  if (day >= 24 && n >= day) {
    const by = Array.from({ length: 24 }, () => [] as number[]);
    s.values.forEach((v, i) => by[new Date((s.from + i * s.step) * 1000).getHours()]!.push(v));
    hours = by.map((b) => round(median(b)));
  }
  // A long past is drawn with at most 400 points.
  const thin = Math.max(1, Math.ceil(n / 400));
  const points: [number, number][] = [];
  for (let i = 0; i < n; i += thin) points.push([s.from + i * s.step, round(mean(s.values.slice(i, i + thin)))]);
  const rival = scores.filter((x) => x.who !== "model").sort((a, b) => a.value - b.value)[0]!;
  // Out of one: how much of the plain spread of the values is explained. Comparable from one series to another.
  const spread = mean(s.values.map((v) => Math.abs(v - median(s.values)))) || 1e-9;
  const good = (e: number) => round(Math.max(0, 1 - e / (spread + e)));
  return {
    report: {
      kind: "forecast",
      unit: o.unit,
      step: s.step,
      points,
      said: said.filter((_, i) => i % Math.max(1, Math.ceil(said.length / 200)) === 0),
      ahead: full.map((v, i) => [last + i * s.step, round(Math.max(floor, v)), round(Math.max(floor, v - wide[i]!)), round(v + wide[i]!)]),
      scores,
      chosen: best,
      limit,
      reach,
      slope: round(slope, 4),
      hours,
      inside: round(mean(all), 2),
    },
    score: good(scores[0]!.value),
    rival: { who: rival.who, score: good(rival.value) },
  };
}

/* ── What is not like the rest ── */

type Leaf = { n: number };
type Branch = { f: number; cut: number; a: Tree; b: Tree };
type Tree = Leaf | Branch;
export interface Forest {
  trees: Tree[];
  size: number;
}
const depthOf = (n: number) => (n > 2 ? 2 * (Math.log(n - 1) + 0.5772) - (2 * (n - 1)) / n : n === 2 ? 1 : 0);
/** An isolation forest: what is odd is alone after a few random cuts. */
export async function learnForest(rows: number[][], o: { trees?: number; seed?: number } = {}): Promise<Forest> {
  const roll = dice(o.seed ?? 11);
  const size = Math.min(256, rows.length);
  const deep = Math.ceil(Math.log2(size)) + 1;
  const grow = (part: number[][], depth: number): Tree => {
    if (depth >= deep || part.length <= 1) return { n: part.length };
    for (let tries = 0; tries < 6; tries++) {
      const f = Math.floor(roll() * part[0]!.length);
      let [lo, hi] = [Infinity, -Infinity];
      for (const r of part) ((lo = Math.min(lo, r[f]!)), (hi = Math.max(hi, r[f]!)));
      if (hi <= lo) continue;
      const cut = lo + roll() * (hi - lo);
      return { f, cut: round(cut, 4), a: grow(part.filter((r) => r[f]! < cut), depth + 1), b: grow(part.filter((r) => r[f]! >= cut), depth + 1) };
    }
    return { n: part.length };
  };
  const trees: Tree[] = [];
  for (let t = 0; t < (o.trees ?? 100); t++) {
    const pick = Array.from({ length: size }, () => rows[Math.floor(roll() * rows.length)]!);
    trees.push(grow(pick, 0));
    await breathe();
  }
  return { trees, size };
}
/** 0.5 is ordinary, close to 1 is alone. */
export function strange(f: Forest, row: number[]): number {
  let sum = 0;
  for (const t of f.trees) {
    let at = t;
    let d = 0;
    while ("f" in at) ((at = row[at.f]! < at.cut ? at.a : at.b), d++);
    sum += d + depthOf(at.n);
  }
  return 2 ** (-sum / f.trees.length / depthOf(f.size));
}
/** Middle and usual distance to it, which a few odd values do not move. */
export function usual(v: number[]): { mid: number; wide: number } {
  const mid = median(v);
  return { mid, wide: 1.4826 * median(v.map((x) => Math.abs(x - mid))) };
}

/* ── Directions: many columns seen in a few ── */

/** The main directions of sparse rows (truncated SVD by repeated multiplication). Returns one unit vector per direction, over the words. */
export async function directions(x: Sparse[], d: number, k: number, seed = 5): Promise<Float32Array[]> {
  const roll = dice(seed);
  let q: Float32Array[] = Array.from({ length: k }, () => Float32Array.from({ length: d }, () => roll() - 0.5));
  const straighten = (m: Float32Array[]) => {
    for (let i = 0; i < m.length; i++) {
      const v = m[i]!;
      for (let j = 0; j < i; j++) {
        let s = 0;
        for (let c = 0; c < d; c++) s += v[c]! * m[j]![c]!;
        for (let c = 0; c < d; c++) v[c]! -= s * m[j]![c]!;
      }
      let n = 0;
      for (let c = 0; c < d; c++) n += v[c]! ** 2;
      n = Math.sqrt(n) || 1;
      for (let c = 0; c < d; c++) v[c]! /= n;
    }
    return m;
  };
  straighten(q);
  for (let it = 0; it < 8; it++) {
    const next = q.map(() => new Float32Array(d));
    for (const [ids, val] of x) {
      for (let i = 0; i < k; i++) {
        let s = 0;
        for (let j = 0; j < ids.length; j++) s += q[i]![ids[j]!]! * val[j]!;
        const t = next[i]!;
        for (let j = 0; j < ids.length; j++) t[ids[j]!]! += s * val[j]!;
      }
      await breathe();
    }
    q = straighten(next);
    await breathe();
  }
  return q;
}
export function along(dirs: Float32Array[], [ids, val]: Sparse): number[] {
  const out = dirs.map((v) => {
    let s = 0;
    for (let j = 0; j < ids.length; j++) s += v[ids[j]!]! * val[j]!;
    return s;
  });
  const n = Math.sqrt(out.reduce((s, x) => s + x * x, 0)) || 1;
  return out.map((x) => x / n);
}
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};
/** Rows of numbers laid on a page: each is pulled by its nearest neighbours and pushed by the others. */
export async function layout(v: ArrayLike<number>[], near: (a: ArrayLike<number>, b: ArrayLike<number>) => number, seed = 3): Promise<[number, number][]> {
  const n = v.length;
  const roll = dice(seed);
  const p = v.map((r, i) => [(r[1] ?? r[0] ?? 0) * 3 + roll() * 0.2, (r[2] ?? r[0] ?? 0) * 3 + roll() * 0.2 + (i % 7) * 1e-3] as [number, number]);
  const pals: number[][] = [];
  for (let i = 0; i < n; i++) {
    const best: [number, number][] = [];
    for (let j = 0; j < n; j++) if (j !== i) best.push([near(v[i]!, v[j]!), j]);
    pals.push(best.sort((a, b) => b[0] - a[0]).slice(0, 6).map((b) => b[1]));
    await breathe();
  }
  for (let it = 0; it < 140; it++) {
    const heat = 0.35 * (1 - it / 140) + 0.02;
    const move = p.map(() => [0, 0] as [number, number]);
    for (let i = 0; i < n; i++) {
      const [x, y] = p[i]!;
      for (let j = i + 1; j < n; j++) {
        const [dx, dy] = [x - p[j]![0], y - p[j]![1]];
        const f = 0.02 / (dx * dx + dy * dy + 0.01);
        ((move[i]![0] += dx * f), (move[i]![1] += dy * f), (move[j]![0] -= dx * f), (move[j]![1] -= dy * f));
      }
      for (const j of pals[i]!) {
        const [dx, dy] = [p[j]![0] - x, p[j]![1] - y];
        ((move[i]![0] += dx * 0.12), (move[i]![1] += dy * 0.12), (move[j]![0] -= dx * 0.06), (move[j]![1] -= dy * 0.06));
      }
      ((move[i]![0] -= x * 0.012), (move[i]![1] -= y * 0.012));
      if (i % 40 === 0) await breathe();
    }
    for (let i = 0; i < n; i++) {
      const s = Math.hypot(...move[i]!) || 1;
      const f = Math.min(1, heat / s);
      ((p[i]![0] += move[i]![0] * f), (p[i]![1] += move[i]![1] * f));
    }
  }
  const [x0, x1] = [quantile(p.map((q) => q[0]), 0.005), quantile(p.map((q) => q[0]), 0.995)];
  const [y0, y1] = [quantile(p.map((q) => q[1]), 0.005), quantile(p.map((q) => q[1]), 0.995)];
  const c = (t: number) => round(Math.max(0, Math.min(1, t)));
  return p.map(([x, y]) => [c((x - x0) / (x1 - x0 || 1)), c((y - y0) / (y1 - y0 || 1))]);
}
