import { type BrainData, clamp, type Engine, type EngineOptions, type Frame, pack, type ParamDef, readParams, Rng, Series, type SimInput, Tally } from "./core";
import { Journal, Tape } from "./journal";

/**
 * A cart keeps a pole (or two, one on top of the other) upright. It learns by policy gradient
 * (PPO): sixteen carts try at once, and the network is nudged towards what went better than
 * expected. Networks, gradients and Adam are written by hand below.
 */

export const POLE_PARAMS: ParamDef[] = [
  { id: "poles", min: 1, max: 2, step: 1, value: 1, reset: true, rule: true, choice: 2 },
  { id: "lr", min: 0.1, max: 4, step: 0.1, value: 1 },
  { id: "shoves", min: 0, max: 1, step: 0.1, value: 0.2, rule: true },
  { id: "length", min: 0.6, max: 1.6, step: 0.1, value: 1, rule: true },
];
export const RAIL = 2.4;
const ENVS = 16;
const HORIZON = 128;
const DT = 0.02;
const FORCE = 14;
const HID = 24;
const FALL = 1.15;
export const EPISODE = 10; // seconds
const GAMMA = 0.99;
const LAMBDA = 0.95;
const ACTS = ["still", "centre", "lean", "edge"] as const;

/** Two hidden layers of tanh, linear output, with its gradient and its own Adam. */
export class Mlp {
  readonly n: number;
  w: Float64Array;
  g: Float64Array;
  private m: Float64Array;
  private s: Float64Array;
  private step = 0;
  readonly a0: Float64Array;
  readonly a1 = new Float64Array(HID);
  readonly a2 = new Float64Array(HID);
  private d1 = new Float64Array(HID);
  private d2 = new Float64Array(HID);
  constructor(
    readonly nIn: number,
    /** One extra free weight (the spread of the policy). */
    readonly extra: number,
    rng: Rng,
    outScale: number,
  ) {
    this.n = HID * (nIn + 1) + HID * (HID + 1) + HID + 1 + extra;
    this.w = new Float64Array(this.n);
    this.g = new Float64Array(this.n);
    this.m = new Float64Array(this.n);
    this.s = new Float64Array(this.n);
    this.a0 = new Float64Array(nIn);
    let k = 0;
    for (let j = 0; j < HID; j++) {
      k++;
      for (let i = 0; i < nIn; i++) this.w[k++] = rng.gauss() / Math.sqrt(nIn);
    }
    for (let j = 0; j < HID; j++) {
      k++;
      for (let i = 0; i < HID; i++) this.w[k++] = rng.gauss() / Math.sqrt(HID);
    }
    k++;
    for (let i = 0; i < HID; i++) this.w[k++] = (rng.gauss() * outScale) / Math.sqrt(HID);
  }
  forward(x: Float64Array, o: number): number {
    const { w, a0, a1, a2, nIn } = this;
    for (let i = 0; i < nIn; i++) a0[i] = x[o + i]!;
    let k = 0;
    for (let j = 0; j < HID; j++) {
      let s = w[k++]!;
      for (let i = 0; i < nIn; i++) s += w[k++]! * a0[i]!;
      a1[j] = Math.tanh(s);
    }
    for (let j = 0; j < HID; j++) {
      let s = w[k++]!;
      for (let i = 0; i < HID; i++) s += w[k++]! * a1[i]!;
      a2[j] = Math.tanh(s);
    }
    let y = w[k++]!;
    for (let i = 0; i < HID; i++) y += w[k++]! * a2[i]!;
    return y;
  }
  /** Adds the gradient of the last forward, for an error `d` on the output. */
  backward(d: number) {
    const { w, g, a0, a1, a2, d1, d2, nIn } = this;
    const k1 = 0;
    const k2 = HID * (nIn + 1);
    const k3 = k2 + HID * (HID + 1);
    g[k3]! += d;
    for (let i = 0; i < HID; i++) {
      g[k3 + 1 + i]! += d * a2[i]!;
      d2[i] = d * w[k3 + 1 + i]! * (1 - a2[i]! * a2[i]!);
    }
    d1.fill(0);
    let k = k2;
    for (let j = 0; j < HID; j++) {
      const e = d2[j]!;
      g[k++]! += e;
      for (let i = 0; i < HID; i++, k++) {
        g[k]! += e * a1[i]!;
        d1[i]! += e * w[k]!;
      }
    }
    k = k1;
    for (let j = 0; j < HID; j++) {
      const e = d1[j]! * (1 - a1[j]! * a1[j]!);
      g[k++]! += e;
      for (let i = 0; i < nIn; i++) g[k++]! += e * a0[i]!;
    }
  }
  adam(lr: number, clip: number) {
    const { w, g, m, s, n } = this;
    let norm = 0;
    for (let i = 0; i < n; i++) norm += g[i]! * g[i]!;
    norm = Math.sqrt(norm);
    if (!Number.isFinite(norm)) return void g.fill(0);
    const f = norm > clip ? clip / norm : 1;
    this.step++;
    const c1 = 1 - 0.9 ** this.step;
    const c2 = 1 - 0.999 ** this.step;
    for (let i = 0; i < n; i++) {
      const q = g[i]! * f;
      m[i] = 0.9 * m[i]! + 0.1 * q;
      s[i] = 0.999 * s[i]! + 0.001 * q * q;
      w[i]! -= (lr * (m[i]! / c1)) / (Math.sqrt(s[i]! / c2) + 1e-6);
    }
    g.fill(0);
  }
}

/** State of a cart: x, speed, angle, spin, second angle, second spin (angles from the vertical). */
export function accelerate(s: Float64Array, o: number, force: number, tipX: number, two: boolean, len: number, out: Float64Array) {
  const M = 1;
  const m1 = 0.12;
  const m2 = two ? 0.12 : 0;
  const l1 = two ? len * 0.55 : len;
  const l2 = len * 0.55;
  const g = 9.81;
  const v = s[o + 1]!;
  const t1 = s[o + 2]!;
  const w1 = s[o + 3]!;
  const t2 = s[o + 4]!;
  const w2 = s[o + 5]!;
  const s1 = Math.sin(t1);
  const c1 = Math.cos(t1);
  const m = m1 + m2;
  const a11 = M + m;
  const a12 = m * l1 * c1;
  const a22 = m * l1 * l1;
  let b1 = force + tipX - 0.4 * v + m * l1 * w1 * w1 * s1;
  let b2 = m * g * l1 * s1 + tipX * l1 * c1 - 0.004 * w1;
  if (!two) {
    const det = a11 * a22 - a12 * a12;
    out[0] = (b1 * a22 - a12 * b2) / det;
    out[1] = (a11 * b2 - a12 * b1) / det;
    out[2] = 0;
    return;
  }
  const s2 = Math.sin(t2);
  const c2 = Math.cos(t2);
  const sd = Math.sin(t1 - t2);
  const cd = Math.cos(t1 - t2);
  const a13 = m2 * l2 * c2;
  const a23 = m2 * l1 * l2 * cd;
  const a33 = m2 * l2 * l2;
  b1 += m2 * l2 * w2 * w2 * s2;
  b2 += -m2 * l1 * l2 * sd * w2 * w2 - 0.003 * (w1 - w2);
  const b3 = m2 * g * l2 * s2 + m2 * l1 * l2 * sd * w1 * w1 + tipX * l2 * c2 - 0.003 * (w2 - w1);
  // 3 × 3 symmetric system, by cofactors.
  const k11 = a22 * a33 - a23 * a23;
  const k12 = a13 * a23 - a12 * a33;
  const k13 = a12 * a23 - a13 * a22;
  const det = a11 * k11 + a12 * k12 + a13 * k13;
  const k22 = a11 * a33 - a13 * a13;
  const k23 = a12 * a13 - a11 * a23;
  const k33 = a11 * a22 - a12 * a12;
  out[0] = (k11 * b1 + k12 * b2 + k13 * b3) / det;
  out[1] = (k12 * b1 + k22 * b2 + k23 * b3) / det;
  out[2] = (k13 * b1 + k23 * b2 + k33 * b3) / det;
}

export interface PoleFrame extends Frame {
  /** Six numbers per cart; the first one is the star, the others its ghosts. */
  s: Float32Array;
  force: number;
  /** What the critic expects, 0 (about to fall) to 1 (safe). */
  trust: number;
  shove: number;
  two: boolean;
  len: number;
  /** Changes each time a cart starts again (no movement drawn across). */
  life: Uint16Array;
}

export class Pole implements Engine {
  readonly world = "equilibre" as const;
  readonly dt = DT;
  readonly series = new Series();
  readonly lineages: number[][] = [];
  private readonly tally = new Tally();
  /** Its map of places is the one of positions: along the rail, and how far the pole leans. */
  readonly journal = new Journal(ACTS);
  readonly scenic = ["up"];
  readonly pace = 1;
  private tape = new Tape(ACTS.length, 2 * RAIL, 2 * FALL);
  private readonly show: boolean;
  private leader: Pole | null = null;
  readonly accepted: boolean = true;
  sceneRev = 1;
  p: Record<string, number>;
  private rng: Rng;
  readonly two: boolean;
  private nObs: number;
  policy: Mlp;
  critic: Mlp;
  private s = new Float64Array(ENVS * 6);
  private age = new Float64Array(ENVS);
  private life = new Uint16Array(ENVS);
  private shove = new Float64Array(ENVS);
  private obs: Float64Array;
  private bufO: Float64Array;
  private bufA = new Float64Array(ENVS * HORIZON);
  private bufP = new Float64Array(ENVS * HORIZON);
  private bufV = new Float64Array(ENVS * (HORIZON + 1));
  private bufR = new Float64Array(ENVS * HORIZON);
  /** 0 goes on, 1 fell, 2 stopped by the clock. */
  private bufD = new Uint8Array(ENVS * HORIZON);
  private endV = new Float64Array(ENVS * HORIZON);
  private k = 0;
  update = 0;
  private lasted: number[] = [];
  best = 0;
  private t = 0;
  private force = 0;
  private trust = 0;
  private hold = 0;
  private tmp = new Float64Array(3);
  private readonly replay: boolean;
  private readonly envs: number;

  constructor(o: EngineOptions) {
    this.p = readParams(POLE_PARAMS, { ...o.brain?.params, ...o.params });
    this.rng = new Rng(o.seed);
    this.replay = !!o.replay;
    this.show = !!o.show;
    this.envs = this.replay ? 1 : ENVS;
    this.two = this.p.poles === 2;
    this.nObs = this.two ? 9 : 6;
    this.obs = new Float64Array(ENVS * this.nObs);
    this.bufO = new Float64Array(ENVS * HORIZON * this.nObs);
    this.policy = new Mlp(this.nObs, 1, this.rng, 0.05);
    this.critic = new Mlp(this.nObs, 0, this.rng, 0.3);
    this.policy.w[this.policy.n - 1] = -0.5; // log of the spread
    const d = o.brain?.data as { policy?: number[]; critic?: number[]; two?: boolean } | undefined;
    if (d && d.two === this.two && d.policy?.length === this.policy.n && d.critic?.length === this.critic.n && [...d.policy, ...d.critic].every(Number.isFinite)) {
      this.policy.w = Float64Array.from(d.policy);
      this.critic.w = Float64Array.from(d.critic);
      this.update = o.brain!.generation;
      this.best = o.brain!.score;
    } else if (o.brain) this.accepted = false;
    for (let e = 0; e < ENVS; e++) this.reset(e);
    this.look();
  }

  private reset(e: number) {
    const lean = this.two ? 0.05 : 0.12;
    const o = e * 6;
    this.s[o] = this.rng.range(-0.6, 0.6);
    this.s[o + 1] = this.rng.range(-0.2, 0.2);
    for (let i = 2; i < 6; i++) this.s[o + i] = this.rng.range(-lean, lean);
    this.age[e] = 0;
    this.shove[e] = 0;
    this.life[e]!++;
  }
  private look() {
    const { s, obs, nObs } = this;
    for (let e = 0; e < this.envs; e++) {
      const i = e * 6;
      const o = e * nObs;
      obs[o] = s[i]! / RAIL;
      obs[o + 1] = s[i + 1]! / 3;
      obs[o + 2] = Math.sin(s[i + 2]!) * 2.5;
      obs[o + 3] = Math.cos(s[i + 2]!);
      obs[o + 4] = s[i + 3]! / 3;
      obs[o + 5] = this.p.length! - 1;
      if (this.two) {
        obs[o + 6] = Math.sin(s[i + 4]!) * 2.5;
        obs[o + 7] = s[i + 5]! / 5;
        obs[o + 8] = Math.sin(s[i + 4]! - s[i + 2]!) * 3;
      }
    }
  }

  tick() {
    const { s, nObs, policy, critic, tmp, two } = this;
    const std = Math.exp(policy.w[policy.n - 1]!);
    this.t += DT;
    const k = this.k;
    const steps = two ? 2 : 1;
    for (let e = 0; e < this.envs; e++) {
      const o = e * nObs;
      const mean = policy.forward(this.obs, o);
      const noise = this.replay ? 0 : this.rng.gauss();
      const act = mean + std * noise;
      const value = critic.forward(this.obs, o);
      const push = clamp(act, -1.6, 1.6) * FORCE;
      if (e === 0) {
        this.force = push / (FORCE * 1.6);
        this.trust = clamp(value / 9.5, 0, 1);
        this.starActs.set(policy.a0, 0);
        this.starActs.set(policy.a1, nObs);
        this.starActs.set(policy.a2, nObs + HID);
        this.starActs[nObs + 2 * HID] = Math.tanh(mean);
      }
      // Random shoves: rare, short, and felt at the top of the pole.
      if (this.rng.next() < DT * 0.35) this.shove[e] = this.rng.range(-1, 1) * 4.5 * this.p.shoves!;
      this.shove[e]! *= 0.86;
      const tip = this.shove[e]! + (e === 0 ? this.hold : 0);
      const i = e * 6;
      const h = DT / steps;
      for (let q = 0; q < steps; q++) {
        // Half-step first (midpoint rule): twice as precise as Euler for the price of one more call.
        accelerate(s, i, push, tip, two, this.p.length!, tmp);
        const mid = this.mid;
        for (let c = 0; c < 6; c += 2) {
          mid[c] = s[i + c]! + (s[i + c + 1]! * h) / 2;
          mid[c + 1] = s[i + c + 1]! + (tmp[c / 2]! * h) / 2;
        }
        accelerate(mid, 0, push, tip, two, this.p.length!, tmp);
        for (let c = 0; c < 6; c += 2) {
          s[i + c]! += mid[c + 1]! * h;
          s[i + c + 1] = clamp(s[i + c + 1]! + tmp[c / 2]! * h, -40, 40);
        }
      }
      this.age[e]! += DT;
      const t1 = s[i + 2]!;
      const t2 = two ? s[i + 4]! : 0;
      const fell = Math.abs(s[i]!) > RAIL || Math.abs(t1) > FALL || Math.abs(t2) > FALL || !Number.isFinite(t1 + t2);
      const late = this.age[e]! >= EPISODE && e > 0;
      if (!this.replay && !this.show && (k + e) % 4 === 0) {
        const x = Math.abs(s[i]!);
        const lean = Math.abs(t1);
        this.tape.acts[x > 1.6 ? 3 : lean > 0.2 ? 2 : lean < 0.05 && x < 0.6 ? 0 : 1]!++;
        this.tape.visit(s[i]! + RAIL, t1 + FALL);
      }
      if (fell && !this.show) this.tape.mark(s[i]! + RAIL, clamp(t1 + FALL, 0, 2 * FALL - 0.01));
      const reward = fell ? 0 : 0.1 * (1 - 0.25 * (s[i]! / RAIL) ** 2 - 0.4 * Math.min(1, t1 * t1 + t2 * t2) - 0.02 * act * act);
      if (!this.replay && !this.show && !this.lesson) {
        const b = k * ENVS + e;
        this.bufO.set(this.obs.subarray(o, o + nObs), b * nObs);
        this.bufA[b] = act;
        this.bufP[b] = -0.5 * noise * noise - Math.log(std);
        this.bufV[b] = value;
        this.bufR[b] = reward;
        this.bufD[b] = fell ? 1 : late ? 2 : 0;
      }
      if (fell || late) {
        if (late && !this.replay && !this.show && !this.lesson) {
          this.look();
          this.endV[k * ENVS + e] = critic.forward(this.obs, o);
        }
        this.lasted.push(Math.min(EPISODE, this.age[e]!));
        if (!e) this.tally.add(this.age[0]!);
        if (this.lasted.length > 32) this.lasted.shift();
        this.reset(e);
      }
    }
    this.look();
    if (this.show) return void (this.leader && (this.update = this.leader.update));
    if (this.replay) return;
    // The lesson is spread over the next moments (one small batch each) so that nothing freezes.
    if (this.lesson) {
      if (this.lesson.next().done) this.lesson = null;
    } else if (++this.k === HORIZON) this.lesson = this.train();
  }
  private lesson: Generator<void> | null = null;
  private mid = new Float64Array(6);
  private starActs = new Float32Array(9 + 2 * HID + 1);

  /** One update: how much better than expected was each action, then a few careful passes. */
  private *train(): Generator<void> {
    const { policy, critic, nObs } = this;
    const N = ENVS * HORIZON;
    for (let e = 0; e < ENVS; e++) this.bufV[N + e] = critic.forward(this.obs, e * nObs);
    const adv = new Float64Array(N);
    const ret = new Float64Array(N);
    for (let e = 0; e < ENVS; e++) {
      let gae = 0;
      for (let k = HORIZON - 1; k >= 0; k--) {
        const b = k * ENVS + e;
        const d = this.bufD[b]!;
        const after = d === 1 ? 0 : d === 2 ? this.endV[b]! : this.bufV[b + ENVS]!;
        const delta = this.bufR[b]! + GAMMA * after - this.bufV[b]!;
        gae = delta + (d ? 0 : GAMMA * LAMBDA * gae);
        adv[b] = gae;
        ret[b] = gae + this.bufV[b]!;
      }
    }
    let mean = 0;
    let sd = 0;
    for (const v of adv) mean += v / N;
    for (const v of adv) sd += (v - mean) ** 2 / N;
    sd = Math.sqrt(sd) + 1e-6;
    const order = Array.from({ length: N }, (_, i) => i);
    const lr = 0.0012 * this.p.lr!;
    const B = 256;
    const ls = policy.n - 1;
    for (let pass = 0; pass < 6; pass++) {
      this.rng.shuffle(order);
      let kl = 0;
      for (let from = 0; from < N; from += B) {
        for (let q = from; q < from + B; q++) {
          const b = order[q]!;
          const a = clamp((adv[b]! - mean) / sd, -4, 4);
          const mu = policy.forward(this.bufO, b * nObs);
          const std = Math.exp(policy.w[ls]!);
          const z = (this.bufA[b]! - mu) / std;
          const logp = -0.5 * z * z - policy.w[ls]!;
          const ratio = Math.exp(clamp(logp - this.bufP[b]!, -8, 8));
          kl += (this.bufP[b]! - logp) / N;
          // Outside the trusted zone, a step that already helped goes no further.
          const free = a >= 0 ? ratio < 1.2 : ratio > 0.8;
          if (free) {
            const c = (-a * ratio) / B;
            policy.backward((c * z) / std);
            policy.g[ls]! += c * (z * z - 1);
          }
          const v = critic.forward(this.bufO, b * nObs);
          critic.backward((v - ret[b]!) / B);
        }
        policy.adam(lr, 0.5);
        critic.adam(lr * 2, 1);
        policy.w[ls] = clamp(policy.w[ls]!, -2.6, 0.2);
        yield;
      }
      if (kl > 0.03) break;
    }
    this.k = 0;
    this.update++;
    const score = this.score();
    this.best = Math.max(this.best, score);
    const longest = this.lasted.length ? Math.max(...this.lasted) : 0;
    this.series.push(this.update, { score, longest });
    this.note(score, longest);
  }
  private note(score: number, longest: number) {
    const { update: x, journal } = this;
    if (longest >= EPISODE) journal.say(x, "equilibre.full", {});
    if (score > EPISODE * 0.7) journal.say(x, "equilibre.most", { s: score });
    const { acts } = this.tape;
    const still = (acts[0]! / (acts.reduce((a, b) => a + b, 0) || 1)) * 100;
    if (still > 60) journal.say(x, "equilibre.still", { p: still });
    const noise = Math.exp(this.policy.w[this.policy.n - 1]!) * 100;
    if (noise < 40) journal.say(x, "equilibre.sure", { p: noise });
    journal.close(x, { scores: this.lasted, tape: this.tape, extra: { still, noise }, mind: [this.policy.w.slice(), this.critic.w.slice()] });
  }

  mirror(leader: Engine) {
    const l = (this.leader = leader as Pole);
    this.p = l.p;
    // The same weights, not a copy: what is learned is played at once.
    this.policy.w = l.policy.w;
    this.critic.w = l.critic.w;
    this.best = l.best;
    for (let e = 0; e < ENVS; e++) this.reset(e);
    this.look();
  }
  recall(mind: unknown, x: number) {
    const [policy, critic] = mind as [Float64Array, Float64Array];
    this.leader = null;
    this.update = x;
    this.policy.w = policy;
    this.critic.w = critic;
    for (let e = 0; e < ENVS; e++) this.reset(e);
    this.look();
  }
  score() {
    return this.lasted.length ? this.lasted.reduce((a, b) => a + b, 0) / this.lasted.length : this.replay ? this.best : 0;
  }

  frame(): PoleFrame {
    const sizes = [this.nObs, HID, HID, 1];
    return {
      epoch: 1,
      t: this.t,
      sel: 0,
      hud: { ...this.tally.hud, generation: this.update, score: this.score(), best: this.best, up: this.age[0]!, noise: Math.exp(this.policy.w[this.policy.n - 1]!) },
      net: {
        sizes,
        acts: this.starActs.slice(0, this.nObs + 2 * HID + 1),
        weights: Float32Array.from(this.policy.w.subarray(0, this.policy.n - 1)),
        inputs: ["cart", "cartSpeed", "sway", "upright", "swaySpeed", "poleLength", ...(this.two ? ["sway2", "swaySpeed2", "bend"] : [])],
        outputs: ["push"],
      },
      s: Float32Array.from(this.s.subarray(0, this.envs * 6)),
      force: this.force,
      trust: this.trust,
      shove: this.shove[0]! + this.hold,
      two: this.two,
      len: this.p.length!,
      life: this.life.slice(0, this.envs),
    };
  }

  set(id: string, value: number) {
    this.p[id] = value;
  }
  input(m: SimInput) {
    // The hand of the visitor on the pole: a pull while held, a tap otherwise.
    if (m.type === "hold") this.hold = clamp(Number(m.value) || 0, -6, 6);
    else if (m.type === "shove") this.shove[0] = clamp(Number(m.value) || 0, -8, 8);
  }
  scene() {
    return { two: this.two };
  }
  save(): BrainData {
    return {
      v: 1,
      world: "equilibre",
      score: Math.round(this.score() * 10) / 10,
      generation: this.update,
      params: { ...this.p },
      scene: { two: this.two },
      data: { two: this.two, policy: pack(this.policy.w, 4), critic: pack(this.critic.w, 4) },
    };
  }
}
