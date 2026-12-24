import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, readParams, Rng, Series, type SimInput, Tally } from "./core";
import { Journal, Tape } from "./journal";

/**
 * A village whose people have needs and no instructions. Each trade shares one table: for a
 * situation (hunger, tiredness, bag, purse, time of day) and each of six things to do, what they
 * expect from it. They choose, live the consequences, and correct the table (Q-learning, over
 * actions that last more or less long).
 */

export const TILE = 40;
export const V_W = 30;
export const V_H = 18;
export const VILLAGE_W = V_W * TILE;
export const VILLAGE_H = V_H * TILE;
export const VILLAGE_PARAMS: ParamDef[] = [
  { id: "epsilon", min: 0, max: 0.4, step: 0.02, value: 0.06 },
  { id: "alpha", min: 0.05, max: 0.6, step: 0.05, value: 0.1 },
  { id: "gamma", min: 0.8, max: 0.995, step: 0.005, value: 0.94 },
  { id: "dreams", min: 0, max: 40, step: 5, value: 20 },
  { id: "bounty", min: 0.4, max: 2, step: 0.1, value: 1, rule: true },
  { id: "people", min: 4, max: 16, step: 1, value: 12, reset: true, rule: true },
];
/** What a square holds. */
export const LAND = { grass: 0, rock: 1, bush: 2, water: 3 } as const;
export const DEEDS = ["berries", "fish", "eat", "sell", "meal", "sleep"] as const;
const A = DEEDS.length;
const S = 4 * 4 * 3 * 3 * 4;
const HOUR = 1 / 40; // hours per tick
const BAG = 4;
const PACE = 13 * TILE; // distance per hour
const BUSH = 4;
const LAKE = 14;
export const OPEN = [7, 20] as const;

export interface VillageScene {
  cells: string;
  market: number;
  houses: number[];
}
/** One of the people, as shown in the panel. */
export interface Mind {
  who: number;
  trade: number;
  hunger: number;
  tired: number;
  coins: number;
  berries: number;
  fish: number;
  deed: number;
  /** The last choice was a random try. */
  tried: boolean;
  /** What each thing to do is worth in this situation, in its opinion. */
  q: number[];
  /** Times its trade has been in this situation. */
  seen: number;
}
export interface VillageFrame extends Frame {
  x: Float32Array;
  y: Float32Array;
  dir: Float32Array;
  /** See POSE. */
  pose: Uint8Array;
  /** What the hands hold: 0 nothing, 1 berries, 2 fish, 3 both. */
  hold: Uint8Array;
  trade: Uint8Array;
  need: Float32Array;
  hour: number;
  day: number;
  cells: Uint8Array;
  /** Berries left on each bush, square by square. */
  stock: Float32Array;
  lake: number;
  store: [number, number];
  /** Little things that have just happened: x, y, kind, age in hours. */
  notes: number[];
  mind: Mind;
}
export const POSE = { idle: 0, walk: 1, pick: 2, fish: 3, eat: 4, trade: 5, home: 6, faint: 7 } as const;
/** Kinds of notes above the heads. */
export const NOTE = { meal: 0, coin: 1, closed: 2, faint: 3, berry: 4, fish: 5, raw: 6 } as const;

export function makeVillage(seed: number): VillageScene {
  const rng = new Rng(seed * 104729 + 7);
  const cells = new Uint8Array(V_W * V_H);
  const market = 9 * V_W + 15;
  const put = (x: number, y: number, v: number) => {
    if (x >= 0 && y >= 0 && x < V_W && y < V_H) cells[y * V_W + x] = v;
  };
  // A lake on one side, a wood on the other.
  const right = rng.next() < 0.5;
  const lx = right ? 25 : 4;
  const ly = rng.range(6, 12);
  for (let y = 0; y < V_H; y++) for (let x = 0; x < V_W; x++) if (((x - lx) / 4.2) ** 2 + ((y - ly) / 3.3) ** 2 + Math.sin(x * 1.3 + y) * 0.12 < 1) put(x, y, LAND.water);
  const wx = right ? 5 : 24;
  for (let k = 0, n = 0; k < 400 && n < 9; k++) {
    const x = Math.round(wx + rng.gauss() * 3);
    const y = rng.int(V_H);
    if (x > 0 && x < V_W - 1 && y > 0 && y < V_H - 1 && !cells[y * V_W + x] && !cells[y * V_W + x - 1]) (put(x, y, LAND.bush), n++);
  }
  const houses: number[] = [];
  for (const [x, y] of [[9, 3], [14, 2], [20, 3], [10, 15], [16, 15], [21, 14]] as const) {
    const hx = x + rng.int(2);
    const hy = y + rng.int(2) - (y > 9 ? 1 : 0);
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) put(hx + p, hy + q, LAND.grass);
    houses.push(hy * V_W + hx);
  }
  for (let k = 0, n = 0; k < 300 && n < 34; k++) {
    const x = rng.int(V_W);
    const y = rng.int(V_H);
    const i = y * V_W + x;
    const wood = Math.abs(x - wx) < 6 || y < 1 || y > V_H - 2;
    if (cells[i] || !(wood || rng.next() < 0.12) || Math.hypot(x - 15, y - 9) < 4 || houses.some((h) => Math.abs((h % V_W) - x) < 2 && Math.abs(((h / V_W) | 0) - y) < 2)) continue;
    cells[i] = LAND.rock;
    n++;
  }
  for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) put(15 + p, 9 + q, LAND.grass);
  // Whoever is locked in by trees gets a way out.
  for (let tries = 0; tries < 40; tries++) {
    const d = reach(cells, [market]);
    const lost = [...houses, ...cells.keys()].find((i) => d[i]! < 0 && (cells[i] === LAND.bush || houses.includes(i)));
    if (lost === undefined) break;
    for (const j of around(lost)) if (cells[j] === LAND.rock) cells[j] = LAND.grass;
    if (tries > 20) cells[lost] = LAND.grass;
  }
  return { cells: [...cells].join(""), market, houses };
}

const around = (i: number): number[] => {
  const x = i % V_W;
  return [...(x > 0 ? [i - 1] : []), ...(x < V_W - 1 ? [i + 1] : []), ...(i >= V_W ? [i - V_W] : []), ...(i < V_W * (V_H - 1) ? [i + V_W] : [])];
};
const solid = (c: number) => c === LAND.rock || c === LAND.water;
/** Steps to the nearest of the goals, -1 where there is no way. */
function reach(cells: ArrayLike<number>, goals: number[]): Int16Array {
  const d = new Int16Array(V_W * V_H).fill(-1);
  const q = goals.filter((g) => !solid(cells[g]!));
  for (const g of q) d[g] = 0;
  for (let k = 0; k < q.length; k++) for (const j of around(q[k]!)) if (!solid(cells[j]!) && d[j]! < 0) ((d[j] = d[q[k]!]! + 1), q.push(j));
  return d;
}

interface Person {
  x: number;
  y: number;
  dir: number;
  trade: number;
  home: number;
  hunger: number;
  tired: number;
  berries: number;
  fish: number;
  coins: number;
  /** What it is doing: a deed, first on the way, then at it. */
  deed: number;
  there: boolean;
  tried: boolean;
  /** Hours spent on the deed, and what it has cost so far. */
  spent: number;
  gain: number;
  state: number;
  work: number;
  faint: number;
  pose: number;
  /** Its day so far, to compare the lives of everybody. */
  well: number;
  moments: number;
  /** Little offset, so that two people on a square stay two. */
  ox: number;
  oy: number;
}

export class Village implements Engine {
  readonly world = "village" as const;
  readonly dt = 1 / 20;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  private readonly tally = new Tally();
  readonly journal = new Journal([...DEEDS, "way", "faint"], 2);
  readonly scenic = ["hour", "now", "faints", "meal", "berries", "fish", "coins"];
  readonly pace = 2;
  private tape = new Tape(A + 2, VILLAGE_W, VILLAGE_H);
  private readonly show: boolean;
  private leader: Village | null = null;
  private night = { bed: 0, all: 0 };
  private craft = { own: 0, all: 0 };
  readonly accepted: boolean;
  sceneRev = 1;
  p: Record<string, number>;
  private rng: Rng;
  cells: Uint8Array;
  private market: number;
  private houses: number[];
  private people: Person[] = [];
  /** One table per trade: pickers, fishers. */
  q: [Float32Array, Float32Array];
  /** Times each deed was tried in each situation. */
  private seen: [Float32Array, Float32Array];
  /** What the trades remember: situation and deed, hours, cost, next situation. */
  private memory: [number[][], number[][]] = [[], []];
  private write = [0, 0];
  private stock: Float32Array;
  private lake = LAKE;
  private store: [number, number] = [5, 5];
  private hour = 7;
  day = 0;
  private ways!: { market: Int16Array; shore: Int16Array; homes: Int16Array[]; bush: Int16Array };
  private ripe = "";
  private sum = 0;
  private count = 0;
  private faints = 0;
  private lastDays: number[] = [];
  private notes: { x: number; y: number; kind: number; age: number }[] = [];
  private picked = -1;
  private readonly replay: boolean;

  constructor(o: EngineOptions) {
    this.p = readParams(VILLAGE_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    const n = V_W * V_H;
    const given = (o.scene ?? o.brain?.scene) as VillageScene | undefined;
    const ok = (i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;
    const s = given && typeof given.cells === "string" && given.cells.length === n && ok(given.market) && Array.isArray(given.houses) && given.houses.length > 0 && given.houses.length <= 12 && given.houses.every(ok) ? given : makeVillage(o.seed);
    this.cells = Uint8Array.from(s.cells, (c) => (c >= "0" && c <= "3" ? Number(c) : 0));
    this.market = s.market;
    this.houses = [...s.houses];
    for (const i of [this.market, ...this.houses]) this.cells[i] = LAND.grass;
    this.stock = Float32Array.from(this.cells, (c) => (c === LAND.bush ? BUSH : 0));
    this.q = [new Float32Array(S * A), new Float32Array(S * A)];
    this.seen = [new Float32Array(S * A), new Float32Array(S * A)];
    const d = o.brain?.data as { q?: number[][]; seen?: number[][] } | undefined;
    const fits = (a: unknown, len: number): a is number[] => Array.isArray(a) && a.length === len && a.every((v) => Number.isFinite(v));
    const good = fits(d?.q?.[0], S * A) && fits(d?.q?.[1], S * A);
    this.accepted = !o.brain || good;
    if (good) {
      this.q = [Float32Array.from(d!.q![0]!), Float32Array.from(d!.q![1]!)];
      if (fits(d?.seen?.[0], S * A) && fits(d?.seen?.[1], S * A)) this.seen = [Float32Array.from(d!.seen![0]!), Float32Array.from(d!.seen![1]!)];
      this.day = o.brain!.generation;
    }
    this.paths();
    for (let i = 0; i < this.p.people!; i++) {
      const home = i % this.houses.length;
      const [x, y] = spot(this.houses[home]!);
      const w: Person = { x: x + this.rng.range(-30, 30), y: y + 30, dir: 1, trade: i % 2, home, hunger: this.rng.range(0.1, 0.4), tired: this.rng.range(0, 0.25), berries: 0, fish: 0, coins: 2, deed: 0, there: false, tried: false, spent: 0, gain: 0, state: 0, work: 0, faint: 0, pose: 0, well: 0, moments: 0, ox: this.rng.range(-11, 11), oy: this.rng.range(-9, 9) };
      this.people.push(w);
      this.choose(w);
    }
  }

  private paths() {
    const all = [...this.cells.keys()];
    this.ways = {
      market: reach(this.cells, [this.market]),
      shore: reach(this.cells, all.filter((i) => !solid(this.cells[i]!) && around(i).some((j) => this.cells[j] === LAND.water))),
      homes: this.houses.map((h) => reach(this.cells, [h])),
      bush: new Int16Array(0),
    };
    this.ripe = "";
    this.bushes();
  }
  /** The way to the nearest bush with something on it, found again when one empties or fills. */
  private bushes() {
    let key = "";
    const goals: number[] = [];
    for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === LAND.bush && this.stock[i]! >= 1) (goals.push(i), (key += i + ","));
    if (key === this.ripe && this.ways.bush.length) return;
    this.ripe = key;
    this.ways.bush = reach(this.cells, goals);
  }

  /** Prices follow what the shop has left; a meal takes one of each. */
  price(k: 0 | 1) {
    return 0.35 + 1.5 * Math.exp(-this.store[k] / 9);
  }
  meal() {
    return this.price(0) + this.price(1) + 0.4;
  }

  private situation(w: Person): number {
    const level = (v: number) => (v < 0.25 ? 0 : v < 0.5 ? 1 : v < 0.75 ? 2 : 3);
    const bag = w.berries + w.fish;
    const meals = w.coins / this.meal();
    const time = this.hour < 6 ? 3 : this.hour < 12 ? 0 : this.hour < 20 ? 1 : 2;
    return (((level(w.hunger) * 4 + level(w.tired)) * 3 + (bag === 0 ? 0 : bag < 3 ? 1 : 2)) * 3 + (meals < 1 ? 0 : meals < 2 ? 1 : 2)) * 4 + time;
  }
  private choose(w: Person) {
    const s = this.situation(w);
    const q = this.q[w.trade as 0 | 1];
    w.tried = !this.replay && this.rng.next() < this.p.epsilon!;
    let a = 0;
    if (w.tried) a = this.rng.int(A);
    else {
      let ties = 1;
      for (let k = 1; k < A; k++) {
        const d = q[s * A + k]! - q[s * A + a]!;
        if (d > 1e-6) ((a = k), (ties = 1));
        else if (d > -1e-6 && this.rng.int(++ties) === 0) a = k;
      }
    }
    Object.assign(w, { state: s, deed: a, there: a === 2, spent: 0, gain: 0, work: 0 });
  }
  /** The deed is over: what it brought corrects what was expected of it. */
  private finish(w: Person) {
    if (w.deed < 2 && w.there) ((this.craft.all++), (this.craft.own += w.deed === w.trade ? 1 : 0));
    if (!this.replay && !this.show) {
      const k = w.trade as 0 | 1;
      const i = w.state * A + w.deed;
      this.seen[k][i]!++;
      const lived = [i, w.spent, w.gain, this.situation(w)];
      this.learn(k, lived);
      // The trade talks about it in the evening: old days are gone through again.
      const m = this.memory[k];
      if (m.length < 3000) m.push(lived);
      else m[this.write[k]!++ % 3000] = lived;
      for (let d = 0; d < this.p.dreams!; d++) this.learn(k, m[this.rng.int(m.length)]!);
    }
    this.choose(w);
  }
  private learn(k: 0 | 1, [i, hours, gain, next]: number[]) {
    const q = this.q[k];
    let best = -Infinity;
    for (let a = 0; a < A; a++) best = Math.max(best, q[next! * A + a]!);
    // The first times weigh a lot, then each day changes a little.
    const alpha = Math.max(this.p.alpha!, 1 / (1 + this.seen[k][i!]!));
    q[i!] = q[i!]! + alpha * (gain! + this.p.gamma! ** hours! * best - q[i!]!);
  }
  private say(w: Person, kind: number) {
    // A crowd in front of a closed door says it once.
    if (this.notes.some((n) => n.kind === kind && n.age < 0.35 && Math.hypot(n.x - w.x, n.y - w.y) < 24)) return;
    this.notes.push({ x: w.x, y: w.y, kind, age: 0 });
    if (this.notes.length > 24) this.notes.shift();
  }

  tick() {
    this.hour += HOUR;
    const grow = this.p.bounty! * HOUR;
    for (let i = 0; i < this.stock.length; i++) if (this.cells[i] === LAND.bush) this.stock[i] = Math.min(BUSH, this.stock[i]! + 0.17 * grow);
    this.lake = Math.min(LAKE, this.lake + 1.5 * grow);
    this.bushes();
    for (const n of this.notes) n.age += HOUR;
    if (this.notes.length && this.notes[0]!.age > 1.2) this.notes.shift();
    const night = this.hour < 6 || this.hour >= 21;
    for (const w of this.people) {
      this.breathe(w, night);
      const ill = (w.hunger ** 2 + w.tired ** 2) / 2;
      this.sum += 1 - ill;
      this.count++;
      w.well += 1 - ill;
      w.moments++;
      if (!this.show) {
        this.tape.acts[w.faint ? A + 1 : w.there ? w.deed : A]!++;
        this.tape.visit(w.x, w.y);
        if (night) ((this.night.all++), (this.night.bed += w.deed === 5 && w.there ? 1 : 0));
      }
      w.gain -= ill * 2 * HOUR * this.p.gamma! ** w.spent;
      w.spent += HOUR;
    }
    if (this.hour >= 24) this.midnight();
  }

  private midnight() {
    this.hour -= 24;
    this.day++;
    const well = (this.sum / this.count) * 100;
    this.lastDays.push(well);
    this.tally.add(well);
    if (this.lastDays.length > 10) this.lastDays.shift();
    if (this.show) {
      this.day = this.leader?.day ?? this.day;
      this.sum = this.count = this.faints = 0;
      return;
    }
    this.note(well);
    this.series.push(this.day, { wellbeing: well, faints: this.faints, berryPrice: this.price(0), fishPrice: this.price(1) });
    this.sum = this.count = this.faints = 0;
  }

  private note(well: number) {
    const { day: x, journal, people } = this;
    const bed = (this.night.bed / (this.night.all || 1)) * 100;
    const own = (this.craft.own / (this.craft.all || 1)) * 100;
    const purse = people.map((w) => w.coins).sort((a, b) => a - b);
    const total = purse.reduce((a, b) => a + b, 0);
    // Gini: 0 when everybody owns the same, 100 when one owns everything.
    const gini = total ? (purse.reduce((s, v, i) => s + (2 * (i + 1) - purse.length - 1) * v, 0) / (purse.length * total)) * 100 : 0;
    this.fainted ||= this.faints > 2;
    if (!this.faints && this.fainted) journal.say(x, "village.nofaint", {});
    if (well > 85) journal.say(x, "village.well", { p: well });
    if (bed > 80 && x > 1) journal.say(x, "village.night", { p: bed });
    if (own > 85 && this.craft.all > 10 && x > 2) journal.say(x, "village.trade", { p: own });
    if (gini > 50 && x > 3) journal.say(x, "village.rich", { p: gini });
    journal.close(x, {
      scores: people.map((w) => (w.well / (w.moments || 1)) * 100),
      tape: this.tape,
      extra: { bed, own, gini, coins: total / people.length, faints: this.faints, berryPrice: this.price(0), fishPrice: this.price(1) },
      mind: [this.q[0].slice(), this.q[1].slice()],
    });
    for (const w of people) w.well = w.moments = 0;
    this.night = { bed: 0, all: 0 };
    this.craft = { own: 0, all: 0 };
  }
  private fainted = false;

  mirror(leader: Engine) {
    const l = (this.leader = leader as Village);
    this.p = l.p;
    this.q = l.q;
    this.seen = l.seen;
    this.day = l.day;
    this.cells = l.cells;
    this.stock = l.stock.slice();
    this.paths();
  }
  recall(mind: unknown, x: number) {
    this.leader = null;
    this.day = x;
    this.q = mind as [Float32Array, Float32Array];
  }

  /** One moment of one life. */
  private breathe(w: Person, night: boolean) {
    const asleep = w.deed === 5 && w.there && !w.faint;
    w.hunger = Math.min(1, w.hunger + (asleep ? 0.018 : 0.04) * HOUR);
    w.tired = clamp(w.tired + (asleep ? -0.14 : w.faint ? -0.06 : night ? 0.065 : 0.036) * HOUR, 0, 1);
    if (w.faint > 0) {
      // Someone brings a bowl of soup, and life goes on.
      w.faint -= HOUR;
      w.pose = POSE.faint;
      if (w.faint <= 0) ((w.faint = 0), (w.hunger = Math.min(w.hunger, 0.7)), (w.tired = Math.min(w.tired, 0.75)), this.finish(w));
      return;
    }
    if (w.hunger >= 1 || w.tired >= 1) {
      w.faint = 3;
      w.gain -= 4;
      this.faints++;
      this.say(w, NOTE.faint);
      this.tape.mark(w.x, w.y);
      return;
    }
    if (!w.there) {
      const map = [this.ways.bush, this.ways.shore, null, this.ways.market, this.ways.market, this.ways.homes[w.home]!][w.deed];
      w.pose = POSE.walk;
      if (!map || !this.go(w, map)) return;
      w.there = true;
    }
    w.work += HOUR;
    const good = w.deed === w.trade; // in its own trade, twice as quick
    switch (w.deed) {
      case 0:
      case 1: {
        w.pose = w.deed ? POSE.fish : POSE.pick;
        if (w.berries + w.fish >= BAG || w.spent > 7) return this.finish(w);
        if (w.work < (good ? 0.3 : 0.8) * (night ? 2 : 1)) return;
        w.work = 0;
        if (w.deed === 1) {
          if (this.lake < 1) return this.finish(w);
          this.lake--;
          w.fish++;
          this.say(w, NOTE.fish);
        } else {
          const i = cellOf(w);
          const b = [i, ...around(i)].find((j) => this.cells[j] === LAND.bush && this.stock[j]! >= 1);
          if (b === undefined) return void (w.there = false);
          this.stock[b]!--;
          w.berries++;
          this.say(w, NOTE.berry);
          if (this.stock[b]! < 1) this.bushes();
        }
        return;
      }
      case 2:
        w.pose = POSE.eat;
        if (w.work < 0.3) return;
        w.work = 0;
        if (w.hunger > 0.08 && w.berries + w.fish > 0) {
          // Raw, it fills only a little.
          if (w.berries) (w.berries--, (w.hunger = Math.max(0, w.hunger - 0.16)));
          else (w.fish--, (w.hunger = Math.max(0, w.hunger - 0.18)));
          this.say(w, NOTE.raw);
          if (w.berries + w.fish) return;
        }
        return this.finish(w);
      case 3:
      case 4: {
        w.pose = POSE.trade;
        if (w.work < 0.35) return;
        w.work = 0;
        if (this.hour < OPEN[0] || this.hour >= OPEN[1]) {
          this.say(w, NOTE.closed);
          return this.finish(w);
        }
        if (w.deed === 3) {
          const got = w.berries * this.price(0) + w.fish * this.price(1);
          this.store[0] += w.berries;
          this.store[1] += w.fish;
          w.berries = w.fish = 0;
          w.coins = Math.min(20, w.coins + got);
          if (got) this.say(w, NOTE.coin);
        } else if (w.coins >= this.meal() && this.store[0] >= 1 && this.store[1] >= 1) {
          w.coins -= this.meal();
          this.store[0]--;
          this.store[1]--;
          w.hunger = Math.max(0, w.hunger - 0.8);
          this.say(w, NOTE.meal);
        } else this.say(w, NOTE.closed);
        return this.finish(w);
      }
      default:
        w.pose = POSE.home;
        if (w.tired < 0.04 || w.hunger > 0.92 || (w.work > 1 && !night && w.tired < 0.2)) this.finish(w);
    }
  }

  /** Follows the way downhill; true once arrived. A place without a way costs an hour and a lesson. */
  private go(w: Person, map: Int16Array): boolean {
    const i = cellOf(w);
    if (map[i]! < 0 || solid(this.cells[i]!)) {
      // Standing where the ground has just changed: step onto the nearest free square.
      const out = around(i).find((j) => !solid(this.cells[j]!) && map[j]! >= 0);
      if (out !== undefined) return (this.step(w, out), false);
      w.pose = POSE.idle;
      if (w.spent > 1) this.finish(w);
      return false;
    }
    if (map[i] === 0) return !this.step(w, i);
    let to = i;
    for (const j of around(i)) if (map[j]! >= 0 && map[j]! < map[to]!) to = j;
    this.step(w, to);
    return false;
  }
  /** One step towards a square; false when already there. */
  private step(w: Person, to: number): boolean {
    const [cx, cy] = spot(to);
    const dx = cx + w.ox - w.x;
    const dy = cy + w.oy - w.y;
    const d = Math.hypot(dx, dy);
    if (d < 4) return false;
    const l = Math.min(d, PACE * HOUR * (w.tired > 0.75 ? 0.7 : 1));
    w.x += (dx / d) * l;
    w.y += (dy / d) * l;
    if (Math.abs(dx) > 3) w.dir = Math.sign(dx);
    return l < d;
  }

  score() {
    return this.lastDays.length ? this.lastDays.reduce((a, b) => a + b, 0) / this.lastDays.length : this.count ? (this.sum / this.count) * 100 : 0;
  }

  frame(): VillageFrame {
    const { people } = this;
    const n = people.length;
    const sel = this.picked >= 0 && this.picked < n ? this.picked : 0;
    const w = people[sel]!;
    const s = this.situation(w);
    const f = (g: (p: Person) => number) => Float32Array.from(people, g);
    return {
      epoch: 1,
      t: (this.day * 24 + this.hour) * 2,
      sel,
      hud: { ...this.tally.hud, generation: this.day, hour: this.hour, score: this.score(), now: this.count ? (this.sum / this.count) * 100 : 100, faints: this.faints, meal: this.meal(), berries: this.store[0], fish: this.store[1], coins: people.reduce((a, p) => a + p.coins, 0) / n },
      net: null,
      x: f((p) => p.x),
      y: f((p) => p.y),
      dir: f((p) => p.dir),
      pose: Uint8Array.from(people, (p) => p.pose),
      hold: Uint8Array.from(people, (p) => (p.berries ? 1 : 0) + (p.fish ? 2 : 0)),
      trade: Uint8Array.from(people, (p) => p.trade),
      need: f((p) => Math.max(p.hunger, p.tired)),
      hour: this.hour,
      day: this.day,
      cells: this.cells.slice(),
      stock: this.stock.slice(),
      lake: this.lake / LAKE,
      store: [this.store[0], this.store[1]],
      notes: this.notes.flatMap((q) => [q.x, q.y, q.kind, q.age]),
      mind: {
        who: sel,
        trade: w.trade,
        hunger: w.hunger,
        tired: w.tired,
        coins: w.coins,
        berries: w.berries,
        fish: w.fish,
        deed: w.faint ? -1 : w.deed,
        tried: w.tried,
        q: [...this.q[w.trade as 0 | 1].subarray(s * A, s * A + A)],
        seen: this.seen[w.trade as 0 | 1].subarray(s * A, s * A + A).reduce((a, b) => a + b, 0),
      },
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }

  input(m: SimInput) {
    if (m.type === "pick") {
      let d = 40 ** 2;
      this.people.forEach((w, i) => {
        const q = (w.x - m.x!) ** 2 + (w.y - m.y! - 16) ** 2;
        if (q < d) ((d = q), (this.picked = i));
      });
    } else if (m.type === "paint") {
      const x = Math.floor(m.x! / TILE);
      const y = Math.floor(m.y! / TILE);
      if (x < 0 || y < 0 || x >= V_W || y >= V_H) return;
      const i = y * V_W + x;
      const v = clamp(Math.round(Number(m.value)) || 0, 0, 3);
      if (this.cells[i] === v || i === this.market || this.houses.includes(i)) return;
      this.cells[i] = v;
      this.stock[i] = v === LAND.bush ? BUSH : 0;
      this.paths();
    } else if (m.type === "forget") {
      this.q[0].fill(0);
      this.q[1].fill(0);
      this.seen[0].fill(0);
      this.seen[1].fill(0);
      this.memory = [[], []];
    }
  }

  scene(): VillageScene {
    return { cells: [...this.cells].join(""), market: this.market, houses: [...this.houses] };
  }

  save(): BrainData {
    return {
      v: 1,
      world: "village",
      score: Math.round(this.score() * 10) / 10,
      generation: this.day,
      params: { ...this.p },
      scene: this.scene(),
      data: { q: this.q.map((t) => pack(t, 2)), seen: this.seen.map((t) => pack(t, 0)) },
    };
  }
}

const spot = (i: number): [number, number] => [((i % V_W) + 0.5) * TILE, (((i / V_W) | 0) + 0.5) * TILE];
const cellOf = (w: { x: number; y: number }) => clamp(Math.floor(w.y / TILE), 0, V_H - 1) * V_W + clamp(Math.floor(w.x / TILE), 0, V_W - 1);
