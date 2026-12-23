import type { RpgStat } from "@nocturne/shared";

export type BeastId = "wyvern" | "hydra" | "wyrm" | "lich" | "knight" | "colossus" | "strigoi";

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
