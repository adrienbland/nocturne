/// <reference lib="webworker" />
import { createEngine } from "./index";
import type { ToWorker, FromWorker } from "./protocol";
import type { Engine } from "./core";

/** Runs one world away from the page, at the wanted speed, and sends a picture when the page is ready for one. */

const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: FromWorker) => scope.postMessage(m);
const BUDGET = 13; // ms of work before listening to the page again
const FAST = -1;

let engine: Engine | null = null;
let speed = 0;
let owed = 0;
let last = performance.now();
let ready = true;
let sceneRev = -1;
let curveRev = -1;
let curveAt = 0;
let ticks = 0;
let rateAt = performance.now();
let timer = false;
/** Generation at which a challenge ends; 0 for no end. */
let until = 0;
const ended = () => until > 0 && (engine?.series.x.at(-1) ?? 0) >= until;

const channel = new MessageChannel();
channel.port1.onmessage = () => ((timer = false), loop());
const soon = () => {
  if (timer) return;
  timer = true;
  if (speed === FAST) channel.port2.postMessage(0);
  else setTimeout(() => ((timer = false), loop()), 6);
};

function show(force = false) {
  if (!engine || (!ready && !force)) return;
  ready = false;
  const scene = engine.sceneRev !== sceneRev ? engine.scene() : undefined;
  sceneRev = engine.sceneRev;
  send({ t: "frame", frame: engine.frame(), scene });
}
function curves(force = false) {
  const now = performance.now();
  if (!engine || (!force && (engine.series.rev === curveRev || now - curveAt < 220))) return;
  curveRev = engine.series.rev;
  curveAt = now;
  send({ t: "curve", x: engine.series.x, y: engine.series.y, lineages: engine.lineages, tree: engine.tree });
}

function loop() {
  if (!engine || speed === 0 || ended()) return;
  const now = performance.now();
  let done = 0;
  if (speed === FAST) {
    while (!ended() && performance.now() - now < BUDGET) (engine.tick(), done++);
  } else {
    owed = Math.min(owed + ((now - last) / 1000) * speed, engine.dt * 400);
    while (owed >= engine.dt && !ended() && performance.now() - now < BUDGET) ((owed -= engine.dt), engine.tick(), done++);
    if (performance.now() - now >= BUDGET) owed = Math.min(owed, engine.dt * 4); // the machine cannot follow: do not pile up
  }
  last = now;
  ticks += done;
  if (now - rateAt > 1000) {
    send({ t: "rate", value: (ticks * engine.dt * 1000) / (now - rateAt) });
    ticks = 0;
    rateAt = now;
  }
  if (done) show();
  if (ended()) {
    curves(true);
    return send({ t: "end", brain: engine.save() });
  }
  curves();
  soon();
}

scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.t) {
      case "init":
        engine = createEngine(m.world, m.options);
        until = m.until ?? 0;
        sceneRev = curveRev = -1;
        owed = 0;
        show(true);
        curves(true);
        last = performance.now();
        soon();
        break;
      case "speed":
        speed = m.value;
        last = performance.now();
        owed = 0;
        soon();
        break;
      case "step":
        for (let i = 0; i < m.ticks; i++) engine?.tick();
        show(true);
        curves(true);
        break;
      case "set":
        engine?.set(m.id, m.value);
        break;
      case "input":
        engine?.input(m.input);
        if (speed === 0) show(true);
        break;
      case "ready":
        ready = true;
        break;
      case "save":
        if (engine) send({ t: "saved", key: m.key, brain: engine.save() });
        break;
    }
  } catch (err) {
    send({ t: "error", message: String((err as Error)?.message ?? err) });
  }
};
