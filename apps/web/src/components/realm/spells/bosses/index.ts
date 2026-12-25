import { colossus } from "./colossus";
import { hydra } from "./hydra";
import { knight } from "./knight";
import type { BeastId } from "./kinds";
import { lich } from "./lich";
import { strigoi } from "./strigoi";
import { GROUND, type Draw } from "./types";
import { wyrm } from "./wyrm";
import { wyvern } from "./wyvern";

export * from "./types";
export * from "./kinds";

/** What it blows on the bar when it is hurt. */
export type Breath = "fire" | "soul" | "slag" | "tide" | "bats";
/** What is left of it, on the wall. */
export type Trophy = "horn" | "fang" | "claw" | "crown" | "helm" | "cog" | "ring";
export interface Beast {
  draw: Draw;
  breath: Breath;
  trophy: Trophy;
}

/** Smaller, standing on the same ground: what reaches above the plate is brought back into it. */
const stand =
  (draw: Draw, k: number, dx = 0, dy = 0): Draw =>
  (g, m) => {
    g.save();
    g.translate(450 * (1 - k) + dx, GROUND * (1 - k) + dy);
    g.scale(k, k);
    const r = draw(g, m);
    g.restore();
    const p = ([x, y]: [number, number]): [number, number] => [x * k + 450 * (1 - k) + dx, y * k + GROUND * (1 - k) + dy];
    return { mouth: p(r.mouth), aim: r.aim, hurt: p(r.hurt) };
  };

export const BEASTS: Record<BeastId, Beast> = {
  wyvern: { draw: wyvern, breath: "fire", trophy: "horn" },
  hydra: { draw: stand(hydra, 0.98, 0, 6), breath: "fire", trophy: "fang" },
  wyrm: { draw: stand(wyrm, 1, 10, 0), breath: "fire", trophy: "claw" },
  lich: { draw: stand(lich, 0.82, 10, 0), breath: "soul", trophy: "crown" },
  knight: { draw: stand(knight, 0.9, 20, 4), breath: "tide", trophy: "helm" },
  colossus: { draw: colossus, breath: "slag", trophy: "cog" },
  strigoi: { draw: strigoi, breath: "bats", trophy: "ring" },
};
