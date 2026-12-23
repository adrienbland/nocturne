import type { RpgStat } from "./index.js";

/** Relics, secrets and the night's page (apps/server/src/services/relics.ts). Types only. */

/** From the most common to the rarest. */
export type RelicRarity = "pewter" | "silver" | "vermeil" | "blood";

export interface Relic {
  id: string;
  rarity: RelicRarity;
  /** What it rewards; null when it belongs to no stat (the night, the secrets). */
  stat: RpgStat | null;
  /** Its niche stays empty, without a riddle, until it is found. */
  secret: boolean;
  foundAt: string | null;
  /** "history": already deserved the day the reliquary opened. */
  how: "history" | "deed" | "secret" | null;
  /** Its scene was played. */
  seen: boolean;
  /** Its place next to the rank, 1 to 3. */
  worn: number | null;
  /** How far, when it can be counted. */
  progress: { at: number; of: number } | null;
}

export type ThemeId = "nocturne" | "bloodmoon" | "eclipse" | "ivory" | "verdigris" | "frost";
export interface ThemeState {
  id: ThemeId;
  open: boolean;
  /** What opens it. */
  relic: string | null;
  level: number | null;
}

export interface Reliquary {
  relics: Relic[];
  themes: ThemeState[];
  /** The secrets found, and how many there are. */
  secrets: { found: string[]; total: number };
}

/** Answer to a secret told by the page. */
export interface SecretTold {
  /** The first time. */
  first: boolean;
  times: number;
}

/** What the night's page counts, all from the essence log. */
export interface NightStats {
  firstDay: string | null;
  /** Days with at least one thing done. */
  days: number;
  bestStreak: { days: number; from: string; to: string } | null;
  /** Essence by local hour, 0 to 23. */
  hours: number[];
  /** Essence by phase, from the new moon, eight of them. */
  phases: number[];
  /** Nights (22:00 to 05:00) with something done. */
  nights: number;
  /** Things done between midnight and 04:00. */
  afterMidnight: number;
  bestDay: { date: string; essence: number } | null;
  total: number;
}
