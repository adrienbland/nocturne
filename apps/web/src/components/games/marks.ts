import type { GateId } from "@nocturne/shared";

/** Scores that give D, C, B, A and S; E is for having come out. */
export const MARKS: Record<GateId, readonly [number, number, number, number, number]> = {
  cards: [500, 1100, 1700, 2300, 2900],
  lanterns: [900, 2000, 3400, 5000, 6800],
  hammer: [2500, 5000, 7500, 9500, 11500],
  slips: [600, 1400, 2400, 3600, 5000],
  knight: [600, 1300, 2100, 2900, 3700],
  blade: [800, 2200, 4200, 7000, 10500],
};
export const marksOf = (g: GateId) => MARKS[g];
