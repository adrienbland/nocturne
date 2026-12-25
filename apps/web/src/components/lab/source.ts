import { createEngine } from "./sim";
import type { BrainData, Engine, EngineOptions, Frame, PlaceId, SimInput } from "./sim/core";
import { noDiary, type Diary } from "./sim/journal";
import type { FromWorker, ToWorker } from "./sim/protocol";

export interface Curves {
  x: number[];
  y: Record<string, number[]>;
  lineages: number[][];
  /** Who descends from whom, for the worlds that evolve one population. */
  tree: number[][];
}

/** Two pictures and where we are between them: enough to draw a smooth movement at the pace of any screen. */
export abstract class Source {
  prev: Frame | null = null;
  cur: Frame | null = null;
  scene: unknown = null;
  sceneRev = 0;
  /** Between the last two pictures, 0 to 1. */
  blend = 1;
  /** Nothing waits to be shown. */
  get settled() {
    return true;
  }
  private seers = new Set<() => void>();
  /** Called when a picture arrives: who sleeps wakes up. */
  onPicture(f: () => void) {
    this.seers.add(f);
    return () => void this.seers.delete(f);
  }
  protected tell() {
    for (const f of this.seers) f();
  }
  /** Called once per screen refresh, before drawing. */
  abstract beat(now: number): void;
  abstract input(m: SimInput): void;
  /** After a pause, time starts again from now. */
  rest() {}
  stop() {}
  protected place(scene: unknown) {
    if (scene !== undefined) ((this.scene = scene), this.sceneRev++, (this.prev = null));
  }
  protected push(frame: Frame) {
    this.prev = this.prev ? this.cur : frame;
    this.cur = frame;
  }
}

const pause = () => new Promise((r) => setTimeout(r, 4));
let line: Promise<unknown> = Promise.resolve();

/** A small world run by the page itself, in real time: the previews of the gallery. */
export class LocalSource extends Source {
  private engine: Engine;
  private last = 0;
  private owed = 0;
  constructor(world: PlaceId, o: EngineOptions) {
    super();
    this.engine = createEngine(world, o);
    this.place(this.engine.scene());
    this.push(this.engine.frame());
  }
  /** Moves ahead without drawing, for a still picture that shows something. The page is not held: a few milliseconds at a time, one world after the other. False when nobody waits for it any more. */
  ahead(seconds: number, wanted: () => boolean): Promise<boolean> {
    const run = async () => {
      let left = Math.ceil(seconds / this.engine.dt);
      while (left > 0 && wanted()) {
        const until = performance.now() + 7;
        while (left > 0 && performance.now() < until) (this.engine.tick(), left--);
        if (left > 0) await pause();
      }
      this.push(this.engine.frame());
      return wanted();
    };
    const done = line.then(run, run);
    line = done;
    return done;
  }
  beat(now: number) {
    this.owed += this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const { dt } = this.engine;
    if (this.owed >= dt) {
      while (this.owed >= dt) ((this.owed -= dt), this.engine.tick());
      this.push(this.engine.frame());
    }
    this.blend = this.owed / dt;
  }
  override rest() {
    this.last = 0;
  }
  input(m: SimInput) {
    this.engine.input(m);
  }
}

interface Shot {
  c: number;
  frame: Frame;
  scene: unknown;
  cut: boolean;
}

/**
 * A world that trains in a worker. Pictures arrive with the clock of the simulation and wait in a
 * short queue; a playhead goes through them at a steady pace, a little behind the newest one, so
 * that a late picture is not seen.
 */
export class WorkerSource extends Source {
  private worker: Worker;
  private saves = new Map<number, (b: BrainData) => void>();
  private key = 0;
  curves: Curves = { x: [], y: {}, lineages: [], tree: [] };
  diary: Diary = noDiary();
  rate = 0;
  private readers = new Set<() => void>();
  onError: (m: string) => void = () => {};
  /** The number of generations asked for at the start is reached. */
  onEnd: (b: BrainData) => void = () => {};

  private queue: Shot[] = [];
  private taken = 0;
  private head = 0;
  private from = 0;
  private to = 0;
  private last = 0;
  /** Clocks and hours of the last arrivals: how fast the pictures really come. */
  private trace: [number, number][] = [];
  private lead = 0;
  private pace = 1;

  constructor() {
    super();
    this.worker = new Worker(new URL("./sim/worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.t === "frame") {
        const now = performance.now();
        if (m.cut || m.lead !== this.lead) this.trace = [];
        this.trace.push([now, m.c]);
        if (this.trace.length > 24) this.trace.shift();
        this.lead = m.lead;
        this.pace = m.pace;
        this.queue.push({ c: m.c, frame: m.frame, scene: m.scene, cut: !!m.cut });
        this.tell();
      } else if (m.t === "curve") ((this.curves = { x: m.x, y: m.y, lineages: m.lineages, tree: m.tree ?? [] }), this.readers.forEach((r) => r()));
      else if (m.t === "journal") {
        const rows = this.diary.rows.slice(0, m.at);
        for (const r of m.rows) rows.push(r);
        this.diary = { acts: m.acts, rows, events: m.events, minds: m.minds, heat: m.heat ?? this.diary.heat };
        this.readers.forEach((r) => r());
      } else if (m.t === "rate") this.rate = m.value;
      else if (m.t === "saved") (this.saves.get(m.key)?.(m.brain), this.saves.delete(m.key));
      else if (m.t === "end") this.onEnd(m.brain);
      else this.onError(m.message);
    };
    document.addEventListener("visibilitychange", this.look);
    this.worker.onerror = (e) => this.onError(e.message || "worker");
  }
  /** Called when the curves or the journal change. */
  watchCurves(read: () => void) {
    this.readers.add(read);
    return () => void this.readers.delete(read);
  }
  private send(m: ToWorker) {
    this.worker.postMessage(m);
  }
  start(world: PlaceId, options: EngineOptions, until?: number) {
    this.prev = null;
    this.curves = { x: [], y: {}, lineages: [], tree: [] };
    this.diary = noDiary();
    this.readers.forEach((r) => r());
    this.send({ t: "init", world, options, until });
  }
  private wanted = 1;
  private direct = false;
  private left: ReturnType<typeof setTimeout> | undefined;
  /** It may go on learning behind another tab, but not all day in one that was forgotten. */
  private look = () => {
    clearTimeout(this.left);
    if (document.hidden) this.left = setTimeout(() => this.send({ t: "speed", value: 0 }), 10 * 60_000);
    else this.send({ t: "speed", value: this.wanted, direct: this.direct });
  };
  speed(value: number, direct = false) {
    this.wanted = value;
    this.direct = direct;
    if (!value) this.rate = 0;
    this.send({ t: "speed", value, direct });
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
  /** Plays what was known at a past generation; null comes back to today. */
  recall(x: number | null) {
    this.send({ t: "recall", x });
  }
  save(): Promise<BrainData> {
    return new Promise((resolve) => {
      this.saves.set(++this.key, resolve);
      this.send({ t: "save", key: this.key });
    });
  }

  override get settled() {
    return !this.queue.length;
  }
  private take(s: Shot) {
    this.place(s.scene);
    if (s.cut) this.prev = null;
    this.from = this.prev ? this.to : s.c;
    this.push(s.frame);
    this.to = s.c;
    if (s.cut) this.head = s.c;
    this.taken++;
  }
  beat(now: number) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    const q = this.queue;
    if (!this.cur && q.length) this.take(q.shift()!);
    const newest = q.length ? q[q.length - 1]!.c : this.to;
    const t = this.trace;
    const idle = t.length ? now - t[t.length - 1]![0] : 1e3;
    let pace = this.pace;
    let delay = this.lead;
    if (!this.lead) {
      // Directly from the learning: the pace is the one measured, the delay two pictures.
      const span = t.length > 5 ? t[t.length - 1]![0] - t[0]![0] : 0;
      if (span > 60) pace = ((t[t.length - 1]![1] - t[0]![1]) / span) * 1000;
      delay = idle > 250 ? 0 : pace * Math.max(0.045, (span / Math.max(1, t.length - 1) / 1000) * 1.4);
    } else if (idle > 400) delay = 0;
    const want = newest - delay;
    const off = want - this.head;
    if (Math.abs(off) > Math.max(1, Math.abs(pace)) * 0.8) this.head = want;
    else this.head = Math.max(this.head, Math.min(newest, this.head + (pace > 0 && idle < 400 ? dt * pace : 0) + off * Math.min(1, dt * 3)));
    while (q.length && (q[0]!.cut || this.to < this.head)) this.take(q.shift()!);
    this.blend = this.to > this.from ? Math.max(0, Math.min(1, (this.head - this.from) / (this.to - this.from))) : 1;
    if (this.taken) (this.send({ t: "ack", n: this.taken }), (this.taken = 0));
  }
  override rest() {
    this.last = 0;
  }
  override stop() {
    clearTimeout(this.left);
    document.removeEventListener("visibilitychange", this.look);
    this.worker.terminate();
  }
}
