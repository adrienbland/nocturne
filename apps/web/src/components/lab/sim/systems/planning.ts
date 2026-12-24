import { type EngineOptions, type Frame, type SimInput } from "../core";
import { SYSTEM } from "./defs";
import { System } from "./kit";

/** Work to place in the free hours before each date. Hundreds of plans are born, mixed, and the best are kept. */
export interface Job {
  name: string;
  /** Sessions of one hour. */
  hours: number;
  /** Last hour it is useful, in hours from the start of the calendar. */
  due: number;
  weight: number;
}
export interface PlanScene {
  jobs: Job[];
  /** Free hours, from the start of the first day, in order. */
  slots: number[];
  days: number;
  /** Midnight of the first day (ISO), when it is a real calendar. */
  from: string | null;
}
export interface PlanFrame extends Frame {
  /** Job of each free hour in the best plan, -1 for rest. */
  best: Int16Array;
  /** One of the plans being tried. */
  tried: Int16Array;
  scores: Float32Array;
}
const DEMO: PlanScene = (() => {
  const slots: number[] = [];
  for (let d = 0; d < 10; d++) for (const h of d % 7 > 4 ? [10, 11, 14, 15, 16] : [18, 19, 20]) slots.push(d * 24 + h);
  return {
    jobs: [
      { name: "Réseaux", hours: 6, due: 4 * 24 + 8, weight: 3 },
      { name: "Algorithmique", hours: 7, due: 7 * 24 + 8, weight: 3 },
      { name: "Probabilités", hours: 5, due: 9 * 24 + 8, weight: 2 },
      { name: "Rapport", hours: 4, due: 6 * 24 + 18, weight: 2 },
      { name: "Anglais", hours: 3, due: 9 * 24 + 14, weight: 1 },
    ],
    slots,
    days: 10,
    from: null,
  };
})();

export class Planning extends System {
  private s: PlanScene;
  /** The sessions to place: the job of each one; -1 leaves the hour free. */
  private cards: number[] = [];
  private pop: { g: Int16Array; f: number }[] = [];
  private gen = 0;
  private bestAt = 0;
  private edf: number;
  private luck: number;
  constructor(o: EngineOptions) {
    super("planning", SYSTEM.planning.params, o);
    const given = o.scene as PlanScene | undefined;
    this.s = given?.jobs?.length && given.slots?.length ? given : DEMO;
    const { jobs, slots } = this.s;
    this.cards = jobs.flatMap((j, i) => Array.from({ length: j.hours }, () => i));
    while (this.cards.length < slots.length) this.cards.push(-1);
    // The simple way, to compare: always the nearest date first.
    const order = this.cards.slice().sort((a, b) => (a < 0 ? 1 : b < 0 ? -1 : jobs[a]!.due - jobs[b]!.due));
    this.edf = this.score(Int16Array.from(order));
    const tries = Array.from({ length: 60 }, () => this.random());
    this.luck = tries.reduce((a, g) => a + this.score(g), 0) / tries.length;
    this.pop = Array.from({ length: this.p.people! }, () => {
      const g = this.random();
      return { g, f: this.score(g) };
    }).sort((a, b) => b.f - a.f);
  }
  private random() {
    return Int16Array.from(this.rng.shuffle(this.cards.slice()));
  }
  /** Out of 100: everything before its date, the same subject over several days, no day too heavy. */
  score(g: Int16Array): number {
    const { jobs, slots, days } = this.s;
    let bad = 0;
    let all = 0;
    const seen = jobs.map(() => new Set<number>());
    const load = new Uint8Array(days + 1);
    let run = 0;
    for (let i = 0; i < g.length; i++) {
      const j = g[i]!;
      if (j < 0) {
        run = 0;
        continue;
      }
      const at = slots[i];
      const job = jobs[j]!;
      if (at === undefined || at + 1 > job.due) bad += 5 * job.weight;
      if (at === undefined) continue;
      const day = Math.floor(at / 24);
      load[day]!++;
      seen[j]!.add(day);
      run = i && g[i - 1] === j && slots[i - 1] === at - 1 ? run + 1 : 1;
      if (run > 2) bad += 1.5;
    }
    jobs.forEach((j, i) => {
      all += j.hours * 5 * j.weight;
      // Seen on many days, it stays: spaced sessions beat one long evening.
      const possible = Math.min(j.hours, new Set(slots.filter((s) => s + 1 <= j.due).map((s) => Math.floor(s / 24))).size);
      bad += (possible - Math.min(possible, seen[i]!.size)) * 1.4 * j.weight;
    });
    for (const n of load) if (n > 4) bad += (n - 4) * 1.2;
    return Math.max(0, 100 * (1 - bad / Math.max(1, all * 0.45)));
  }
  private pick() {
    let b = this.pop[this.rng.int(this.pop.length)]!;
    for (let i = 0; i < 2; i++) {
      const c = this.pop[this.rng.int(this.pop.length)]!;
      if (c.f > b.f) b = c;
    }
    return b.g;
  }
  /** A piece of one parent, the rest in the order of the other: nothing is lost, nothing is done twice. */
  private mix(a: Int16Array, b: Int16Array) {
    const n = a.length;
    let i = this.rng.int(n);
    let j = this.rng.int(n);
    if (i > j) [i, j] = [j, i];
    const left = new Map<number, number>();
    for (const c of this.cards) left.set(c, (left.get(c) ?? 0) + 1);
    const g = new Int16Array(n);
    for (let k = i; k <= j; k++) ((g[k] = a[k]!), left.set(a[k]!, left.get(a[k]!)! - 1));
    let k = 0;
    const put = (c: number) => {
      if (k === i) k = j + 1;
      if (k < n && left.get(c)! > 0) ((g[k++] = c), left.set(c, left.get(c)! - 1));
    };
    // Same place first when it can be kept.
    for (const c of b) put(c);
    for (const [c, m] of left) for (let q = 0; q < m; q++) (k === i && (k = j + 1), k < n && (g[k++] = c));
    return g;
  }
  tick() {
    const { rng, p } = this;
    this.t += this.dt;
    if (Math.round(this.t / this.dt) % 3) return;
    const n = p.people!;
    const next = this.pop.slice(0, Math.max(1, Math.round(n * 0.05)));
    while (next.length < n) {
      const g = rng.next() < p.mix! ? this.mix(this.pick(), this.pick()) : this.pick().slice();
      for (let k = 0; k < g.length; k++)
        if (rng.next() < p.mutation! / g.length) {
          const q = rng.int(g.length);
          [g[k], g[q]] = [g[q]!, g[k]!];
        }
      next.push({ g, f: this.score(g) });
    }
    const was = this.pop[0]!.f;
    this.pop = next.sort((a, b) => b.f - a.f);
    this.gen++;
    if (this.pop[0]!.f > was + 1e-9) this.bestAt = this.gen;
    this.series.push(this.gen, { best: this.pop[0]!.f, median: this.pop[n >> 1]!.f, simple: this.edf });
  }
  override input(_: SimInput) {}
  scene(): PlanScene {
    return this.s;
  }
  frame(): PlanFrame {
    const top = this.pop[0]!;
    const { jobs, slots } = this.s;
    let late = 0;
    top.g.forEach((j, i) => j >= 0 && (slots[i] === undefined || slots[i]! + 1 > jobs[j]!.due) && late++);
    return { ...this.base({ generation: this.gen, best: top.f, median: this.pop[this.pop.length >> 1]!.f, simple: this.edf, luck: this.luck, late, since: this.gen - this.bestAt }), best: top.g.slice(), tried: this.pop[(this.gen * 7) % this.pop.length]!.g.slice(), scores: Float32Array.from(this.pop, (q) => q.f) };
  }
}
