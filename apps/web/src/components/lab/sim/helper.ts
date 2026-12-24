/// <reference lib="webworker" />
import { createEngine } from "./index";
import type { Engine } from "./core";
import type { FromHelper, ToHelper } from "./protocol";

/** A pair of hands: plays pieces of a generation for the main worker, or a whole run for a comparison. */

const scope = self as unknown as DedicatedWorkerGlobalScope;
const send = (m: FromHelper) => scope.postMessage(m);
let engine: Engine | null = null;

scope.onmessage = (e: MessageEvent<ToHelper>) => {
  const m = e.data;
  try {
    if (m.t === "open") engine = createEngine(m.world, m.options);
    else if (m.t === "run") send({ t: "part", key: m.key, part: engine!.run!(m.share) });
    else {
      const b = createEngine(m.world, m.options);
      const limit = m.seconds / b.dt;
      for (let i = 0; i < limit && (b.series.x.at(-1) ?? 0) < m.until; i++) b.tick();
      send({ t: "bench", key: m.key, x: b.series.x, y: b.series.y, hud: b.frame().hud });
    }
  } catch (err) {
    send({ t: "error", key: m.t === "open" ? -1 : m.key, message: String((err as Error)?.message ?? err) });
  }
};
