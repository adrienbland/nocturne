import { clamp, readParams, Rng, round, Series, TAU, wrap, type BrainData, type Engine, type EngineOptions, type Frame, type ParamDef, type SimInput } from "./core";
import { Journal, Tape } from "./journal";

/**
 * A small world without a goal: plants grow, grazers eat them, hunters eat the grazers. Everyone
 * is born with the genes of its parent, slightly changed; what lives long enough has children.
 * Nobody chooses who is good: the curves of the genes show what the world favours.
 */

export const LIFE_W = 1400;
export const LIFE_H = 840;
export const GENES = ["speed", "size", "sight", "caution", "herd", "brood"] as const;
const G = GENES.length;
export const LIFE_PARAMS: ParamDef[] = [
  { id: "growth", min: 0.3, max: 2.5, step: 0.1, value: 1 },
  { id: "mutation", min: 0, max: 3, step: 0.1, value: 1 },
  { id: "seasons", min: 0, max: 1, step: 0.1, value: 0.5 },
  { id: "bite", min: 0.4, max: 1.8, step: 0.1, value: 1 },
];
const MAX_PLANTS = 900;
const MAX_ANIMALS = 700;
const CELL = 70;
const GW = Math.ceil(LIFE_W / CELL);
const GH = Math.ceil(LIFE_H / CELL);
export const YEAR = 90; // seconds
const ACTS = ["graze", "roam", "flee", "chase", "prowl"] as const;
/** Families are told apart by their colour, cut in so many shades. */
export const SHADES = 12;

/** Genes kept: hunter or not, colour of the family, genes, generation. */
interface Genes {
  m: number;
  h: number;
  g: number[];
  n: number;
}
interface Animal {
  id: number;
  meat: boolean;
  x: number;
  y: number;
  a: number;
  v: number;
  energy: number;
  age: number;
  gen: number;
  /** Colour of the family, 0 to 1: drifts from parent to child. */
  hue: number;
  g: Float32Array;
  fed: number;
  wander: number;
}
export interface LifeFrame extends Frame {
  id: Uint32Array;
  meat: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  a: Float32Array;
  size: Float32Array;
  hue: Float32Array;
  /** 0 starving, 1 full. */
  energy: Float32Array;
  age: Float32Array;
  /** Plants: x, y, size (0 to 1). */
  plants: Float32Array;
  /** What just happened: kind (0 birth, 1 death, 2 eaten), x, y, time. */
  marks: number[];
  season: number;
  genes: number[] | null;
  sight: number;
  populations: { grazers: number; hunters: number };
}

const sizeOf = (g: Float32Array, meat: boolean) => (meat ? 8 : 6) * (0.65 + g[1]! * 0.9);
const speedOf = (g: Float32Array, meat: boolean) => (meat ? 54 : 40) + g[0]! * (meat ? 88 : 74);
const sightOf = (g: Float32Array, meat: boolean) => (meat ? 85 : 60) + g[2]! * (meat ? 120 : 110);

export class Life implements Engine {
  readonly world = "ecosysteme" as const;
  readonly dt = 1 / 30;
  readonly series = new Series(1500);
  readonly lineages: number[][] = [];
  readonly accepted: boolean;
  readonly journal = new Journal(ACTS, 8);
  private tape = new Tape(ACTS.length, LIFE_W, LIFE_H);
  sceneRev = 1;
  p: Record<string, number>;
  private rng: Rng;
  animals: Animal[] = [];
  private px = new Float32Array(MAX_PLANTS);
  private py = new Float32Array(MAX_PLANTS);
  private ps = new Float32Array(MAX_PLANTS);
  private pn = 0;
  private fertile: { x: number; y: number; r: number }[] = [];
  t = 0;
  private beat = 0;
  private nextId = 1;
  private nextPoint = 0;
  private gridA: Animal[][] = Array.from({ length: GW * GH }, () => []);
  private gridP: number[][] = Array.from({ length: GW * GH }, () => []);
  private marks: number[] = [];
  private picked = 0;
  private empty = { grazers: 0, hunters: 0 };
  private oldest = 0;
  private lastHunters: Animal[] = [];

  constructor(o: EngineOptions) {
    this.p = readParams(LIFE_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    for (let i = 0; i < 6; i++) this.fertile.push({ x: this.rng.range(0, LIFE_W), y: this.rng.range(0, LIFE_H), r: this.rng.range(130, 270) });
    for (let i = 0; i < 420; i++) this.sprout(this.rng.range(0.4, 1));
    const saved = (o.brain?.data as { pool?: Genes[] } | undefined)?.pool;
    const pool = Array.isArray(saved) ? saved.filter((q) => q?.g?.length === G && q.g.every((v) => v >= 0 && v <= 1)) : [];
    this.accepted = !o.brain || pool.length > 0;
    if (pool.length) {
      this.t = o.brain!.generation * YEAR;
      this.nextPoint = this.t;
    }
    this.settle(pool);
    this.index();
  }
  private settle(pool: Genes[]) {
    for (const [meat, n] of [[false, 130], [true, 14]] as const) {
      const from = pool.filter((q) => !!q.m === meat);
      for (let i = 0; i < n; i++) {
        const q = from.length ? from[i % from.length] : undefined;
        this.born(meat, this.rng.range(0, LIFE_W), this.rng.range(0, LIFE_H), q ? Float32Array.from(q.g) : null, q?.h ?? this.rng.next(), q?.n ?? 1);
      }
    }
  }
  /** Some of the living, with their genes: enough to start the same world again. */
  private pool(rng?: Rng): Genes[] {
    const pick = (meat: boolean, n: number) => {
      const all = this.animals.filter((a) => a.meat === meat);
      return rng ? rng.shuffle(all).slice(0, n) : all.filter((_, i) => i % Math.max(1, Math.ceil(all.length / n)) === 0);
    };
    return [...pick(false, 60), ...pick(true, 16)].map((a) => ({ m: a.meat ? 1 : 0, h: round(a.hue, 3), g: Array.from(a.g, (v) => round(v, 3)), n: a.gen }));
  }

  private born(meat: boolean, x: number, y: number, g: Float32Array | null, hue: number, gen: number, energy?: number) {
    const genes = g ?? Float32Array.from({ length: G }, () => clamp(0.4 + this.rng.gauss() * 0.13, 0.02, 0.98));
    const a: Animal = { id: this.nextId++, meat, x, y, a: this.rng.range(-Math.PI, Math.PI), v: 0, energy: 0, age: 0, gen, hue, g: genes, fed: 9, wander: 0 };
    a.energy = energy ?? this.capacity(a) * 0.55;
    this.animals.push(a);
    return a;
  }
  private capacity(a: Animal) {
    const s = sizeOf(a.g, a.meat);
    return a.meat ? 34 + s * 7 : 14 + s * 4.5;
  }
  private sprout(size: number, x?: number, y?: number) {
    if (this.pn >= MAX_PLANTS) return;
    if (x === undefined || y === undefined) {
      // Three plants out of four grow in the fertile patches, the others anywhere.
      if (this.rng.next() < 0.78) {
        const f = this.fertile[this.rng.int(this.fertile.length)]!;
        x = f.x + this.rng.gauss() * f.r * 0.5;
        y = f.y + this.rng.gauss() * f.r * 0.5;
      } else {
        x = this.rng.range(0, LIFE_W);
        y = this.rng.range(0, LIFE_H);
      }
    }
    this.px[this.pn] = (x + LIFE_W) % LIFE_W;
    this.py[this.pn] = (y + LIFE_H) % LIFE_H;
    this.ps[this.pn++] = size;
  }
  private index() {
    for (const c of this.gridA) c.length = 0;
    for (const c of this.gridP) c.length = 0;
    for (const a of this.animals) this.gridA[((a.y / CELL) | 0) * GW + ((a.x / CELL) | 0)]!.push(a);
    for (let i = 0; i < this.pn; i++) this.gridP[((this.py[i]! / CELL) | 0) * GW + ((this.px[i]! / CELL) | 0)]!.push(i);
  }
  /** 1 in full summer, -1 in full winter. */
  get season() {
    return Math.sin((this.t / YEAR) * TAU);
  }

  tick() {
    const { dt, rng } = this;
    this.t += dt;
    this.beat++;
    this.index();
    const grow = 44 * this.p.growth! * (1 + this.season * this.p.seasons! * 0.85) * (1 - this.pn / MAX_PLANTS);
    for (let k = grow * dt; k > 0; k--) if (rng.next() < k) this.sprout(0.25);
    for (let i = 0; i < this.pn; i++) if (this.ps[i]! < 1) this.ps[i] = Math.min(1, this.ps[i]! + dt * 0.07);

    const eaten = new Set<number>();
    const dead = new Set<Animal>();
    const babies: [Animal, Float32Array][] = [];
    for (const a of this.animals) if (!dead.has(a)) this.breathe(a, eaten, dead, babies);

    if (eaten.size) {
      let n = 0;
      for (let i = 0; i < this.pn; i++)
        if (!eaten.has(i)) {
          this.px[n] = this.px[i]!;
          this.py[n] = this.py[i]!;
          this.ps[n++] = this.ps[i]!;
        }
      this.pn = n;
    }
    if (dead.size) this.animals = this.animals.filter((a) => !dead.has(a));
    for (const [m, g] of babies) {
      if (this.animals.length >= MAX_ANIMALS) break;
      m.energy *= 0.5;
      const hue = (m.hue + rng.gauss() * 0.012 * this.p.mutation! + 1) % 1;
      const b = this.born(m.meat, m.x, m.y, g, hue, m.gen + 1, m.energy * 0.9);
      b.a = m.a + Math.PI + rng.range(-0.6, 0.6);
      this.marks.push(0, m.x, m.y, this.t);
      this.oldest = Math.max(this.oldest, b.gen);
    }
    while (this.marks.length && this.marks[3]! < this.t - 1.2) this.marks.splice(0, 4);
    this.immigrate();
    if (this.t >= this.nextPoint) {
      this.nextPoint = this.t + 3;
      this.note();
    }
  }

  private breathe(a: Animal, eaten: Set<number>, dead: Set<Animal>, babies: [Animal, Float32Array][]) {
    const { dt, rng } = this;
    const { g, meat } = a;
    const size = sizeOf(g, meat);
    const sight = sightOf(g, meat);
    const top = speedOf(g, meat);
    const cap = this.capacity(a);
    let fx = 0;
    let fy = 0;
    let bestFood = Infinity;
    let food: Animal | number | null = null;
    let danger = 0;
    let hx = 0;
    let hy = 0;
    let herd = 0;
    let rivals = 0;
    const reach = Math.ceil(sight / CELL);
    const cx = (a.x / CELL) | 0;
    const cy = (a.y / CELL) | 0;
    const hungry = a.energy < cap * (meat ? 0.72 : 0.92);
    for (let oy = -reach; oy <= reach; oy++)
      for (let ox = -reach; ox <= reach; ox++) {
        const c = ((cy + oy + GH) % GH) * GW + ((cx + ox + GW) % GW);
        if (!meat && hungry)
          for (const i of this.gridP[c]!) {
            if (this.ps[i]! < 0.45 || eaten.has(i)) continue;
            const dx = near(this.px[i]! - a.x, LIFE_W);
            const dy = near(this.py[i]! - a.y, LIFE_H);
            const d = (dx * dx + dy * dy) / (0.4 + this.ps[i]!);
            if (d < bestFood && dx * dx + dy * dy < sight * sight) ((bestFood = d), (food = i), (fx = dx), (fy = dy));
          }
        for (const b of this.gridA[c]!) {
          if (b === a || dead.has(b)) continue;
          const dx = near(b.x - a.x, LIFE_W);
          const dy = near(b.y - a.y, LIFE_H);
          const d2 = dx * dx + dy * dy;
          if (d2 > sight * sight) continue;
          if (meat && !b.meat) {
            // Tall grass hides the grazers: where plants are thick, a hunter must come close.
            const seen = sight * (1 - Math.min(0.85, this.gridP[c]!.length * 0.12));
            if (hungry && a.fed > 2.5 && d2 < bestFood && d2 < seen * seen && sizeOf(b.g, false) < size * 1.35) ((bestFood = d2), (food = b), (fx = dx), (fy = dy));
          } else if (!meat && b.meat) {
            const d = Math.sqrt(d2) + 1;
            const k = (1 - d / sight) / d;
            danger += 1 - d / sight;
            hx -= dx * k * 6 * (0.3 + g[3]! * 2);
            hy -= dy * k * 6 * (0.3 + g[3]! * 2);
          } else if (b.meat === meat) {
            const d = Math.sqrt(d2) + 1;
            // Too close: step aside. Further: gather, as much as the herd gene says.
            if (meat && d < 110) rivals++;
            const k = d < size * 2.6 ? -1.6 / d : meat ? -0.5 / d : ((g[4]! - 0.25) * 0.5) / d;
            hx += dx * k;
            hy += dy * k;
            herd++;
          }
        }
      }
    // A herd warns its members: danger felt earlier, but the grass is shared.
    if (herd > 6) ((hx *= 6 / herd), (hy *= 6 / herd));
    a.wander = clamp(a.wander + rng.gauss() * 0.35, -1, 1);
    let tx = Math.cos(a.a + a.wander * 0.7) * 0.5 + hx;
    let ty = Math.sin(a.a + a.wander * 0.7) * 0.5 + hy;
    if (food !== null) {
      const d = Math.hypot(fx, fy) + 1e-3;
      const want = meat ? 2 : 1.4 / (1 + danger * g[3]! * 5);
      tx += (fx / d) * want;
      ty += (fy / d) * want;
    }
    const goal = Math.atan2(ty, tx);
    a.a = wrap(a.a + clamp(wrap(goal - a.a), -1, 1) * 6.5 * dt);
    const effort = clamp(meat ? (food !== null ? 1 : 0.42) : danger > 0 ? 0.55 + 0.45 * Math.min(1, danger * 2) : food !== null ? 0.62 : 0.4, 0, 1);
    if ((a.id + this.beat) % 10 === 0) ((this.tape.acts[meat ? (food !== null ? 3 : 4) : danger > 0.05 ? 2 : food !== null ? 0 : 1]!++), this.tape.visit(a.x, a.y));
    a.v += (top * effort * (a.fed < 0.5 ? 0.3 : 1) - a.v) * Math.min(1, 5 * dt);
    a.x = (a.x + Math.cos(a.a) * a.v * dt + LIFE_W) % LIFE_W;
    a.y = (a.y + Math.sin(a.a) * a.v * dt + LIFE_H) % LIFE_H;
    a.age += dt;
    a.fed += dt;
    // Being big, fast and sharp-eyed all cost energy.
    const cost = (0.1 + size * 0.03 + sight * 0.0021 + size * a.v * a.v * 0.0000155) * (meat ? 1.45 : 0.95);
    a.energy -= cost * dt * (1 + Math.max(0, a.age - 70) * 0.03);

    const touch = Math.hypot(fx, fy);
    if (typeof food === "number" && touch < size + 5) {
      a.energy = Math.min(cap, a.energy + 5.2 * this.ps[food]!);
      eaten.add(food);
      a.fed = 0.35;
    } else if (food !== null && typeof food === "object" && touch < size + 5) {
      const b = food as Animal;
      // A chase is not always won: the quick ones get away more often.
      if (rng.next() > 0.62 + (a.v - b.v) * 0.006) {
        a.fed = 1.2;
        b.a = wrap(a.a + rng.range(-0.8, 0.8));
        b.v = speedOf(b.g, false) * 1.25;
        return;
      }
      dead.add(b);
      a.energy = Math.min(cap, a.energy + (9 + b.energy * 0.55 + sizeOf(b.g, false) * 1.3) * this.p.bite!);
      a.fed = 0;
      this.marks.push(2, b.x, b.y, this.t);
      this.tape.mark(b.x, b.y);
    }
    if (a.energy <= 0) {
      dead.add(a);
      this.marks.push(1, a.x, a.y, this.t);
      return;
    }
    // The brood gene: have children early and often, or wait to be strong.
    if (a.age > (meat ? 14 : 6) && rivals < 3 && a.energy > cap * (0.95 - g[5]! * 0.4) && rng.next() < dt * ((meat ? 0.04 : 0.12) + g[5]! * (meat ? 0.1 : 0.4))) {
      const c = g.slice();
      for (let i = 0; i < G; i++) if (rng.next() < 0.6) c[i] = clamp(c[i]! + rng.gauss() * 0.035 * this.p.mutation!, 0, 1);
      babies.push([a, c]);
    }
  }

  /** When a kind has died out, a few travellers arrive after a while. */
  private immigrate() {
    let hunters = 0;
    for (const a of this.animals) if (a.meat) hunters++;
    const grazers = this.animals.length - hunters;
    if (hunters > 3 && this.t >= this.nextPoint) this.lastHunters = this.animals.filter((a) => a.meat);
    this.empty.hunters = hunters ? 0 : this.empty.hunters + this.dt;
    this.empty.grazers = grazers > 3 ? 0 : this.empty.grazers + this.dt;
    if (this.empty.grazers > 25) {
      for (let i = 0; i < 24; i++) this.born(false, this.rng.range(0, LIFE_W), this.rng.range(0, LIFE_H), null, this.rng.next(), 1);
      this.empty.grazers = 0;
    }
    if (this.empty.hunters > 25 && grazers > 60) {
      const x = this.rng.range(0, LIFE_W);
      // Cousins of the last ones that lived here, if there were any.
      const kin = this.lastHunters;
      for (let i = 0; i < 8; i++) {
        const k = kin.length ? kin[this.rng.int(kin.length)]! : null;
        this.born(true, (x + i * 14) % LIFE_W, this.rng.range(0, LIFE_H), k ? k.g.slice() : null, k?.hue ?? this.rng.next(), k?.gen ?? 1);
      }
      this.empty.hunters = 0;
    }
  }

  private note() {
    const out: Record<string, number> = { grazers: 0, hunters: 0, plants: this.pn };
    const sums = [new Float64Array(G), new Float64Array(G)];
    for (const a of this.animals) {
      out[a.meat ? "hunters" : "grazers"]!++;
      for (let i = 0; i < G; i++) sums[a.meat ? 1 : 0]![i]! += a.g[i]!;
    }
    for (let i = 0; i < G; i++) {
      out[`g_${GENES[i]}`] = out.grazers ? sums[0]![i]! / out.grazers : (this.series.last(`g_${GENES[i]}`) ?? 0.4);
      out[`h_${GENES[i]}`] = out.hunters ? sums[1]![i]! / out.hunters : (this.series.last(`h_${GENES[i]}`) ?? 0.4);
    }
    this.series.push(round(this.t / YEAR, 3), out);
    this.chronicle(out);
  }
  /** What the curves say, in the journal: disappearances, crashes, genes that drift. */
  private chronicle(out: Record<string, number>) {
    const { journal } = this;
    const x = round(this.t / YEAR, 2);
    const shades = new Map<number, number>();
    for (const a of this.animals) if (!a.meat) shades.set(Math.floor(a.hue * SHADES) % SHADES, (shades.get(Math.floor(a.hue * SHADES) % SHADES) ?? 0) + 1);
    const year = journal.rows.filter((r) => r.x > x - 1);
    const top = Math.max(0, ...year.map((r) => r.v.grazers ?? 0));
    const low = Math.min(1e9, ...year.map((r) => r.v.grazers ?? 1e9));
    if (out.grazers! < top * 0.45 && top > 80 && x - this.crashAt > 1) (journal.say(x, "ecosysteme.crash", { a: top, b: out.grazers! }, false), (this.crashAt = x));
    if (out.grazers! > low * 2.5 && low > 10 && x - this.boomAt > 1.5) (journal.say(x, "ecosysteme.boom", { a: low, b: out.grazers! }, false), (this.boomAt = x));
    const had = journal.rows.at(-1)?.v.hunters ?? 0;
    if (had && !out.hunters) journal.say(x, "ecosysteme.gone", {}, false);
    for (const side of ["g", "h"] as const)
      for (const k of GENES) {
        const id = `${side}_${k}`;
        const first = journal.rows[0]?.v[id];
        if (first === undefined || x < 1) continue;
        const now = journal.mean(id, -6);
        if (Math.abs(now - first) > 0.12) journal.say(x, `ecosysteme.gene:${id}:${now > first ? "up" : "down"}`, { a: first * 100, b: now * 100 });
      }
    journal.close(x, { tape: this.tape, families: [...shades].sort((a, b) => a[0] - b[0]).flat(), extra: { ...out }, mind: this.pool() });
  }
  private crashAt = -9;
  private boomAt = -9;

  /** The world starts again with the genes of a past year. */
  recall(mind: unknown, x: number) {
    this.animals = [];
    this.t = x * YEAR;
    this.nextPoint = Infinity;
    this.settle(mind as Genes[]);
    this.index();
  }

  frame(): LifeFrame {
    const n = this.animals.length;
    const f = (get: (a: Animal) => number) => Float32Array.from(this.animals, get);
    let hunters = 0;
    for (const a of this.animals) if (a.meat) hunters++;
    const plants = new Float32Array(this.pn * 3);
    for (let i = 0; i < this.pn; i++) ((plants[i * 3] = this.px[i]!), (plants[i * 3 + 1] = this.py[i]!), (plants[i * 3 + 2] = this.ps[i]!));
    const s = this.animals.findIndex((a) => a.id === this.picked);
    const w = s >= 0 ? this.animals[s]! : null;
    return {
      epoch: 1,
      t: this.t,
      sel: s,
      hud: { year: this.t / YEAR, grazers: n - hunters, hunters, plants: this.pn, oldest: this.oldest, ...(w ? { age: w.age, family: w.gen, energy: w.energy / this.capacity(w), meat: w.meat ? 1 : 0 } : {}) },
      net: null,
      id: Uint32Array.from(this.animals, (a) => a.id),
      meat: Uint8Array.from(this.animals, (a) => (a.meat ? 1 : 0)),
      x: f((a) => a.x),
      y: f((a) => a.y),
      a: f((a) => a.a),
      size: f((a) => sizeOf(a.g, a.meat) * Math.min(1, 0.45 + a.age / 14)),
      hue: f((a) => a.hue),
      energy: f((a) => a.energy / this.capacity(a)),
      age: f((a) => a.age),
      plants,
      marks: this.marks.slice(),
      season: this.season * this.p.seasons!,
      genes: w ? Array.from(w.g) : null,
      sight: w ? sightOf(w.g, w.meat) : 0,
      populations: { grazers: n - hunters, hunters },
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }
  input(m: SimInput) {
    const x = ((m.x ?? 0) + LIFE_W) % LIFE_W;
    const y = ((m.y ?? 0) + LIFE_H) % LIFE_H;
    if (m.type === "pick") {
      let d = 70 ** 2;
      this.picked = 0;
      for (const a of this.animals) {
        const q = near(a.x - x, LIFE_W) ** 2 + near(a.y - y, LIFE_H) ** 2;
        if (q < d) ((d = q), (this.picked = a.id));
      }
    } else if (m.type === "sow") for (let i = 0; i < 5; i++) this.sprout(this.rng.range(0.3, 0.9), x + this.rng.gauss() * 26, y + this.rng.gauss() * 26);
    else if (m.type === "add") {
      const meat = m.value === "hunters";
      const kin = this.animals.filter((a) => a.meat === meat);
      for (let i = 0; i < (meat ? 5 : 15); i++) {
        const k = kin.length ? kin[this.rng.int(kin.length)]! : null;
        this.born(meat, this.rng.range(0, LIFE_W), this.rng.range(0, LIFE_H), k ? k.g.slice() : null, k?.hue ?? this.rng.next(), k?.gen ?? 1);
      }
    }
  }
  scene() {
    return { fertile: this.fertile };
  }
  save(): BrainData {
    return {
      v: 1,
      world: "ecosysteme",
      score: this.animals.length,
      generation: Math.floor(this.t / YEAR),
      params: { ...this.p },
      scene: null,
      data: { pool: this.pool(this.rng) },
    };
  }
}

/** Shortest way around: the world has no edge. */
function near(d: number, size: number) {
  return d > size / 2 ? d - size : d < -size / 2 ? d + size : d;
}
