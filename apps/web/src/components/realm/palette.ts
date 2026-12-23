import type { RpgStat } from "@nocturne/shared";

/** The colours of the realm: those of the app, and moonlight. Never purple. */
export const INK = "#0E0E10";
export const COAL = "#17171A";
export const STONE = "#2C2C31";
export const ASH = "#9A958D";
export const IVORY = "#F2EDE3";
export const CRIMSON = "#D7263D";
export const BLOOD = "#7C1423";
export const ROSE = "#F0707F";
export const EMBER = "#EE8A3A";
export const GLOW = "#F7B27C";
export const SAGE = "#4FA884";
export const MOON = "#B9C6EC";

/** What a stat's magic is made of: [body, light]. */
export const MAGIC: Record<RpgStat, [string, string]> = {
  arcana: [MOON, "#EAF0FF"],
  forge: [EMBER, "#FFE2BF"],
  dominion: ["#CFC6B4", IVORY],
  vitality: [CRIMSON, ROSE],
};
