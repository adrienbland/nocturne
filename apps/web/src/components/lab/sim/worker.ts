/// <reference lib="webworker" />
import { createEngine } from "./index";
import type { Engine, EngineOptions, Part, PlaceId, Share } from "./core";
import type { FromHelper, FromWorker, ToHelper, ToWorker } from "./protocol";

/**
 * Runs one world away from the page. Two engines may live here: the one that learns, as fast as
 * asked, and beyond a speed the eye can follow, a second one that plays at a human pace what the
 * first knows. The pictures leave a little ahead of time, with their clock, so the page always has
 * the next one at hand.
 */

const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: FromWorker) => scope.postMessage(m);
const FAST = -1;
/** From this speed on, the picture is played apart. */
const TOO_FAST = 20;
/** Seconds of pictures prepared ahead: a heavy moment of the learning is not seen. */
const LEAD = 0.3;
/** Pictures sent and not taken yet: a hidden page takes none, and nothing more is drawn for it. */
const FLYING = 40;

let engine: Engine | null = null;
let world: PlaceId = "circuit";
let options: EngineOptions = { seed: 1 };
let show: Engine | null = null;
/** Past generation being watched. */
let recalled: number | null = null;
let direct = false;
let speed = 0;
let owed = 0;
let last = performance.now();
let flying = 0;
let sceneRev = -1;
/** Clock of the pictures, and of the last one sent. */
let clock = 0;
let sent = -1;
let shown: Engine | null = null;
let playFrom = 0;
let playAt = 0;
let lead: Record<string, number> = {};
let leadAt = 0;
let curveRev = -1;
let curveAt = 0;
let journalRev = -1;
let journalCut = -1;
let journalAt = 0;
let heatAt = 0;
let ticks = 0;
let rateAt = performance.now();
let timer = false;
/** Generation at which a challenge ends; 0 for no end. */
let until = 0;
let over = false;
const ended = () => until > 0 && (engine?.series.x.at(-1) ?? 0) >= until;

const channel = new MessageChannel();
channel.port1.onmessage = () => ((timer = false), loop());
const soon = (now = false) => {
  if (timer) return;
  timer = true;
  if (now) channel.port2.postMessage(0);
  else setTimeout(() => ((timer = false), loop()), 5);
};

/* ------------------------------------------------ the helpers */

const HANDS = Math.max(0, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2) - 1));
const pool: Worker[] = [];
let poolRev = "";
let token = 0;
let busy = false;
const waiting = new Map<number, (p: Part | null) => void>();
let key = 0;
function hands(): number {
  if (!engine?.share || HANDS < 2 || typeof Worker === "undefined") return 0;
  if (!pool.length)
    for (let i = 0; i < HANDS; i++) {
      const w = new Worker(new URL("./helper.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<FromHelper>) => {
        const m = e.data;
        if (m.t === "bench") return;
        waiting.get(m.key)?.(m.t === "part" ? m.part : null);
        waiting.delete(m.key);
      };
      pool.push(w);
    }
  // The place has changed since the last time: they are told once.
  const rev = `${token}/${engine.sceneRev}`;
  if (rev !== poolRev) {
    poolRev = rev;
    for (const w of pool) w.postMessage({ t: "open", world, options: { seed: options.seed, params: options.params, scene: engine.scene() } } satisfies ToHelper);
  }
  return pool.length;
}
async function spread(shares: Share[]) {
  busy = true;
  const mine = token;
  const e = engine!;
  while (true) {
    const parts = await Promise.all(
      shares.map(
        (share, i) =>
          new Promise<Part | null>((done) => {
            waiting.set(++key, done);
            pool[i % pool.length]!.postMessage({ t: "run", key, share } satisfies ToHelper);
          }),
      ),
    );
    if (mine !== token) return; // the world has changed meanwhile: these results are about another one
    const before = e.leapt ?? 0;
    const more = parts.includes(null) ? null : e.gather!(parts as Part[]);
    ticks += ((e.leapt ?? 0) - before) / e.dt;
    const next = more ?? (speed === FAST && !ended() ? e.share!(pool.length) : null);
    if (!next) break;
    shares = next;
  }
  busy = false;
  loop();
}
/** What is being computed no longer counts. */
const drop = () => (token++, (busy = false));

/* ------------------------------------------------ the picture */

const apart = () => recalled !== null || (!direct && !options.replay && !!engine?.mirror && (speed === FAST || speed >= TOO_FAST));
function stage(): Engine {
  if (!apart()) return engine!;
  if (!show) {
    show = createEngine(world, { seed: options.seed + 1, params: options.params, scene: engine!.scene(), show: true });
    if (recalled === null) show.mirror!(engine!);
  }
  return show;
}
const pace = () => (recalled !== null && speed > 0 && speed < TOO_FAST ? speed : (engine?.pace ?? 2));

function picture(e: Engine) {
  const cut = shown !== e;
  if (cut) ((shown = e), (sceneRev = -1));
  const scene = e.sceneRev !== sceneRev ? e.scene() : undefined;
  sceneRev = e.sceneRev;
  const frame = e.frame();
  if (e !== engine) {
    const now = performance.now();
    if (now - leadAt > 200) ((leadAt = now), (lead = engine!.frame().hud));
    const hud = { ...lead, shown: frame.hud.generation! };
    for (const k of e.scenic ?? []) if (frame.hud[k] !== undefined) hud[k as "shown"] = frame.hud[k]!;
    frame.hud = hud;
  }
  flying++;
  sent = clock;
  send({ t: "frame", frame, scene, c: clock, cut: cut || undefined, pace: e === engine ? speed : pace(), lead: e === engine ? 0 : LEAD * pace() });
}
/** Plays the second engine up to a little ahead of now. */
function perform(now: number) {
  const e = stage();
  const p = pace();
  let due = playFrom + ((now - playAt) / 1000) * p + LEAD * p;
  if (shown !== e || due - clock > (LEAD + 0.4) * p) {
    playFrom = clock;
    playAt = now;
    due = clock + LEAD * p;
  }
  const start = performance.now();
  while (clock < due && flying < FLYING && performance.now() - start < 7) {
    e.tick();
    clock += e.dt;
    if (clock - sent >= p / 62 || shown !== e) picture(e);
  }
}

/* ------------------------------------------------ the figures */

function curves(force = false) {
  const now = performance.now();
  if (!engine) return;
  if (force || (engine.series.rev !== curveRev && now - curveAt > 380)) {
    curveRev = engine.series.rev;
    curveAt = now;
    send({ t: "curve", x: engine.series.x, y: engine.series.y, lineages: engine.lineages, tree: engine.tree });
  }
  const j = engine.journal;
  if (j && (force || (j.rev !== journalRev && now - curveAt < 5))) {
    journalRev = j.rev;
    if (j.cut !== journalCut) ((journalCut = j.cut), (journalAt = 0));
    // The newest line may have replaced the one before it.
    const at = Math.max(0, journalAt - 1);
    journalAt = j.rows.length;
    const heat = force || now - heatAt > 1200 ? ((heatAt = now), { seen: j.seen, fall: j.fall, seenNow: j.seenNow, fallNow: j.fallNow }) : undefined;
    send({ t: "journal", at, acts: j.acts, rows: j.rows.slice(at).map(({ mind: _, ...r }) => r), minds: j.rows.flatMap((r) => (r.mind === undefined ? [] : [r.x])), events: j.events, heat });
  }
}

function loop() {
  if (!engine) return;
  const now = performance.now();
  const twice = apart();
  if (twice && (speed !== 0 || recalled !== null)) perform(now);
  if (ended() && !over) {
    over = true;
    if (!twice) picture(engine);
    curves(true);
    send({ t: "end", brain: engine.save() });
  }
  if (speed === 0 || over) {
    if (recalled !== null) soon();
    return;
  }
  let done = 0;
  const budget = twice ? 9 : 13;
  if (busy) {
    // Others are at work: only the picture and the figures here.
  } else if (speed === FAST) {
    const shares = hands() ? engine.share!(pool.length) : null;
    if (shares) void spread(shares);
    else while (!ended() && performance.now() - now < budget) (engine.tick(), done++);
  } else {
    owed = Math.min(owed + ((now - last) / 1000) * speed, engine.dt * 400);
    while (owed >= engine.dt && !ended() && performance.now() - now < budget) {
      owed -= engine.dt;
      engine.tick();
      done++;
      if (!twice) {
        clock += engine.dt;
        if (clock - sent >= speed / 62 && flying < 6) picture(engine);
      }
    }
    if (performance.now() - now >= budget) owed = Math.min(owed, engine.dt * 4); // the machine cannot follow: do not pile up
  }
  last = now;
  ticks += done;
  if (now - rateAt > 1000) {
    send({ t: "rate", value: (ticks * engine.dt * 1000) / (now - rateAt) });
    ticks = 0;
    rateAt = now;
  }
  if (!twice && speed === FAST && done) {
    clock += done * engine.dt;
    if (flying < 3) picture(engine);
  }
  curves();
  soon(speed === FAST && !busy);
}

const HAND = ["pick", "hold", "shove"];
scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.t) {
      case "init":
        drop();
        world = m.world;
        options = m.options;
        engine = createEngine(world, options);
        show = shown = recalled = null;
        until = m.until ?? 0;
        over = false;
        sceneRev = curveRev = journalRev = journalCut = -1;
        journalAt = 0;
        leadAt = -Infinity; // read at the first picture: the clock of a new worker starts at zero
        owed = 0;
        picture(engine);
        curves(true);
        last = performance.now();
        soon();
        break;
      case "speed":
        speed = m.value;
        direct = !!m.direct;
        last = performance.now();
        owed = 0;
        soon();
        break;
      case "step":
        if (!engine) break;
        for (let i = 0; i < m.ticks; i++) (engine.tick(), (clock += engine.dt), i % 2 && flying < FLYING && picture(engine));
        picture(engine);
        curves(true);
        break;
      case "set":
        engine?.set(m.id, m.value);
        break;
      case "input": {
        if (!engine) break;
        if (HAND.includes(m.input.type)) stage().input(m.input);
        else {
          drop();
          engine.input(m.input);
          recalled = null;
          if (show?.mirror) show.mirror(engine);
        }
        if (speed === 0 && recalled === null) picture(engine);
        else soon();
        break;
      }
      case "recall": {
        if (!engine) break;
        const found = m.x === null ? null : engine.journal?.mindAt(m.x);
        if (!found) {
          recalled = null;
          show?.mirror?.(engine);
          if (speed === 0) picture(engine);
        } else {
          recalled = found.x;
          stage().recall?.(found.mind, found.x);
        }
        soon();
        break;
      }
      case "ack":
        flying = Math.max(0, flying - m.n);
        break;
      case "save":
        if (engine) send({ t: "saved", key: m.key, brain: engine.save() });
        break;
    }
  } catch (err) {
    send({ t: "error", message: String((err as Error)?.message ?? err) });
  }
};
