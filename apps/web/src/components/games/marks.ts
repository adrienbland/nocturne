import type { GateId } from "@nocturne/shared";

/** Scores that give D, C, B, A and S; E is for having come out. */
export const MARKS: Record<GateId, readonly [number, number, number, number, number]> = {
  cards: [500, 1100, 1700, 2300, 2900],
  lanterns: [1000, 2400, 4000, 5600, 7200],
  hammer: [2500, 5000, 7500, 9500, 11500],
  slips: [600, 1400, 2400, 3700, 5200],
  knight: [600, 1300, 2100, 2900, 3700],
  blade: [900, 2600, 5000, 8500, 12000],
};
export const marksOf = (g: GateId) => MARKS[g];
