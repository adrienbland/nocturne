import { createEngine } from "./sim";
import type { BrainData, Engine, EngineOptions, Frame, SimInput, WorldId } from "./sim/core";
import type { FromWorker, ToWorker } from "./sim/protocol";

export interface Curves {
  x: number[];
  y: Record<string, number[]>;
  lineages: number[][];
  /** Who descends from whom, for the worlds that evolve one population. */
  tree: number[][];
}

/** Two pictures and the moment the second one came: enough to draw a smooth movement between them. */
export abstract class Source {
  prev: Frame | null = null;
  cur: Frame | null = null;
  scene: unknown = null;
  sceneRev = 0;
  arrived = 0;
  interval = 33;
  protected push(frame: Frame, scene: unknown, now: number) {
    if (scene !== undefined) ((this.scene = scene), this.sceneRev++, (this.prev = null));
    const gap = now - this.arrived;
    if (gap < 400) this.interval += (Math.max(8, gap) - this.interval) * 0.25;
    this.prev = this.prev ? this.cur : frame;
    this.cur = frame;
    this.arrived = now;
  }
  /** Called once per screen refresh, before drawing. */
  abstract beat(now: number): void;
  /** The last picture is on screen. */
  drawn() {}
  blend(now: number) {
    return Math.min(1, (now - this.arrived) / this.interval);
  }
  abstract input(m: SimInput): void;
  stop() {}
}

/** A small world run by the page itself, in real time: the previews of the gallery. */
export class LocalSource extends Source {
  private engine: Engine;
  private last = 0;
  private owed = 0;
  constructor(world: WorldId, o: EngineOptions) {
    super();
    this.engine = createEngine(world, o);
    this.push(this.engine.frame(), this.engine.scene(), 0);
  }
  /** Moves ahead without drawing, for a still picture that shows something. */
  skip(seconds: number) {
    for (let i = 0; i < seconds / this.engine.dt; i++) this.engine.tick();
    this.push(this.engine.frame(), undefined, performance.now());
  }
  beat(now: number) {
    this.owed += this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const { dt } = this.engine;
    if (this.owed < dt) return;
    while (this.owed >= dt) ((this.owed -= dt), this.engine.tick());
    this.push(this.engine.frame(), undefined, now);
    this.interval = dt * 1000;
  }
  /** After a pause, time starts again from now. */
  rest() {
    this.last = 0;
  }
  input(m: SimInput) {
    this.engine.input(m);
  }
}

/** A world that trains in a worker. */
export class WorkerSource extends Source {
  private worker: Worker;
  private fresh = false;
  private saves = new Map<number, (b: BrainData) => void>();
  private key = 0;
  curves: Curves = { x: [], y: {}, lineages: [], tree: [] };
  rate = 0;
  private readers = new Set<() => void>();
  onError: (m: string) => void = () => {};
  /** The number of generations asked for at the start is reached. */
  onEnd: (b: BrainData) => void = () => {};
  constructor() {
    super();
    this.worker = new Worker(new URL("./sim/worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.t === "frame") ((this.fresh = true), this.push(m.frame, m.scene, performance.now()));
      else if (m.t === "curve") ((this.curves = { x: m.x, y: m.y, lineages: m.lineages, tree: m.tree ?? [] }), this.readers.forEach((r) => r()));
      else if (m.t === "rate") this.rate = m.value;
      else if (m.t === "saved") (this.saves.get(m.key)?.(m.brain), this.saves.delete(m.key));
      else if (m.t === "end") this.onEnd(m.brain);
      else this.onError(m.message);
    };
    document.addEventListener("visibilitychange", this.look);
    this.worker.onerror = (e) => this.onError(e.message || "worker");
  }
  /** Called when the curves change. */
  watchCurves(read: () => void) {
    this.readers.add(read);
    return () => void this.readers.delete(read);
  }
  private send(m: ToWorker) {
    this.worker.postMessage(m);
  }
  start(world: WorldId, options: EngineOptions, until?: number) {
    this.prev = null;
    this.curves = { x: [], y: {}, lineages: [], tree: [] };
    this.readers.forEach((r) => r());
    this.send({ t: "init", world, options, until });
  }
  private wanted = 1;
  private left: ReturnType<typeof setTimeout> | undefined;
  /** It may go on learning behind another tab, but not all day in one that was forgotten. */
  private look = () => {
    clearTimeout(this.left);
    if (document.hidden) this.left = setTimeout(() => this.send({ t: "speed", value: 0 }), 10 * 60_000);
    else this.send({ t: "speed", value: this.wanted });
  };
  speed(value: number) {
    this.wanted = value;
    if (!value) this.rate = 0;
    this.send({ t: "speed", value });
  }
  step(ticks: number) {
    this.send({ t: "step", ticks });
  }
  set(id: string, value: number) {
    this.send({ t: "set", id, value });
  }
  input(input: SimInput) {
    this.send({ t: "input", input });
  }
  save(): Promise<BrainData> {
    return new Promise((resolve) => {
      this.saves.set(++this.key, resolve);
      this.send({ t: "save", key: this.key });
    });
  }
  beat() {}
  override drawn() {
    if (!this.fresh) return;
    this.fresh = false;
    this.send({ t: "ready" });
  }
  override stop() {
    clearTimeout(this.left);
    document.removeEventListener("visibilitychange", this.look);
    this.worker.terminate();
  }
}
