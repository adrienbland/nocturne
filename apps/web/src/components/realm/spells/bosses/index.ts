import type { RpgStat } from "@nocturne/shared";
import { colossus } from "./colossus";
import { hydra } from "./hydra";
import { knight } from "./knight";
import { lich } from "./lich";
import { strigoi } from "./strigoi";
import { GROUND, type Draw } from "./types";
import { wyrm } from "./wyrm";
import { wyvern } from "./wyvern";

export * from "./types";

export type BeastId = "wyvern" | "hydra" | "wyrm" | "lich" | "knight" | "colossus" | "strigoi";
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
  lich: { draw: stand(lich, 0.9, 10, 0), breath: "soul", trophy: "crown" },
  knight: { draw: stand(knight, 0.9, 20, 4), breath: "tide", trophy: "helm" },
  colossus: { draw: colossus, breath: "slag", trophy: "cog" },
  strigoi: { draw: strigoi, breath: "bats", trophy: "ring" },
};

/** The horrors a stat calls: study has its undead reader, the forge its machine. */
const CALLS: Record<RpgStat, BeastId[]> = {
  arcana: ["lich", "wyrm", "hydra"],
  forge: ["colossus", "wyvern"],
  dominion: ["knight", "hydra", "wyvern"],
  vitality: ["strigoi", "wyrm"],
};
/** Always the same one for the same boss. */
export function beastOf(id: string, stat: RpgStat): BeastId {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const list = CALLS[stat] ?? CALLS.forge;
  return list[(h >>> 7) % list.length]!;
}
