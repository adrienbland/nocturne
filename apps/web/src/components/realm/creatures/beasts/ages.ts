import type { RpgStat } from "@nocturne/shared";
import type { Stage } from "./kit";

/** Essence of a stat at which its beast comes of each age. */
export const AGES = [0, 250, 1200, 4000, 12000] as const;

export interface Age {
  stage: Stage;
  /** Essence the next age asks for; null for the last one. */
  next: number | null;
  /** 0 to 1 on the way to it. */
  way: number;
}
export function ageOf(xp: number): Age {
  let stage = 0;
  while (stage < 4 && xp >= AGES[stage + 1]!) stage++;
  const next = stage < 4 ? AGES[stage + 1]! : null;
  return { stage: stage as Stage, next, way: next === null ? 1 : (xp - AGES[stage]!) / (next - AGES[stage]!) };
}

/** Which beast lives in which stat. */
export const LAIR: Record<RpgStat, "owl" | "salamander" | "gargoyle" | "wolf"> = { arcana: "owl", forge: "salamander", dominion: "gargoyle", vitality: "wolf" };
