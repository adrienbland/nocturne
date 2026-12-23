import { Rng, type EngineOptions, type WorldId } from "./core";
import type { Bump } from "./walkers";

/** The place of the day: the same date gives the same place, whatever the settings of the person. */
export function challengeSetup(world: WorldId, seed: number): { params: Record<string, number>; scene?: EngineOptions["scene"] } {
  const rng = new Rng(seed);
  const tenth = (a: number, b: number) => Math.round(rng.range(a, b) * 10) / 10;
  switch (world) {
    case "marcheurs": {
      const bumps: Bump[] = [];
      for (let x = rng.range(4, 6); x < 40; x += rng.range(2.5, 5)) bumps.push(rng.next() < 0.6 ? { x: Math.round(x * 10) / 10, w: 0.5, h: 0.2 } : { x: Math.round(x * 10) / 10, w: 0.5, h: -0.25 });
      return { params: { relief: tenth(0.1, 0.5) }, scene: { bumps } };
    }
    case "football":
      return { params: { posts: 1 + rng.int(4) } };
    case "equilibre":
      return { params: { shoves: tenth(0.2, 0.7), length: tenth(0.7, 1.4) } };
    case "chasse":
      return { params: { rocks: 4 + rng.int(7) } };
    case "circuit":
      return { params: { grip: tenth(0.7, 1.2) } };
    case "labyrinthe":
      return { params: { slip: rng.int(3) * 0.05 } };
    default:
      return { params: {} };
  }
}
