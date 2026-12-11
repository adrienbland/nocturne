import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { RpgProfile, RpgRank, RpgStat } from "@nocturne/shared";

interface RpgProfileRow {
  rank: RpgRank;
  level: number;
  essence: number;
  streak_days: number;
  arcana_xp: number;
  forge_xp: number;
  dominion_xp: number;
  vitality_xp: number;
}

const VALID_STATS: readonly RpgStat[] = ["arcana", "forge", "dominion", "vitality"];

export function isValidStat(value: string): value is RpgStat {
  return (VALID_STATS as readonly string[]).includes(value);
}

export function essenceForNextLevel(level: number): number {
  return Math.max(150, level * 150);
}

export function rankForLevel(level: number): RpgRank {
  if (level >= 50) return "Sovereign";
  if (level >= 25) return "Nightblade";
  if (level >= 12) return "Archivist";
  if (level >= 5) return "Watcher";
  return "Neophyte";
}

function rowToProfile(row: RpgProfileRow): RpgProfile {
  return {
    rank: row.rank,
    level: row.level,
    essence: row.essence,
    nextLevelEssence: essenceForNextLevel(row.level),
    streakDays: row.streak_days,
    stats: {
      arcana: row.arcana_xp,
      forge: row.forge_xp,
      dominion: row.dominion_xp,
      vitality: row.vitality_xp,
    },
  };
}

export function getRpgProfile(db: Database.Database): RpgProfile {
  const row = db
    .prepare(
      `SELECT rank, level, essence, streak_days, arcana_xp, forge_xp, dominion_xp, vitality_xp
       FROM rpg_profile WHERE id = 1`
    )
    .get() as RpgProfileRow;
  return rowToProfile(row);
}

export interface AwardXpInput {
  stat: RpgStat;
  deltaXp: number;
  source: string;
  label: string;
}

export interface AwardXpResult {
  profile: RpgProfile;
  leveledUp: boolean;
  previousRank: RpgRank;
  newRank: RpgRank;
}

export function awardXp(db: Database.Database, input: AwardXpInput): AwardXpResult {
  const tx = db.transaction(() => {
    const current = db
      .prepare(
        `SELECT rank, level, essence, streak_days, arcana_xp, forge_xp, dominion_xp, vitality_xp
         FROM rpg_profile WHERE id = 1`
      )
      .get() as RpgProfileRow;

    const previousRank = current.rank;
    let level = current.level;
    let essence = Math.max(0, current.essence + input.deltaXp);

    while (essence >= essenceForNextLevel(level)) {
      essence -= essenceForNextLevel(level);
      level += 1;
    }

    const newRank = rankForLevel(level);
    const statColumn = `${input.stat}_xp`;

    db.prepare(
      `UPDATE rpg_profile
       SET rank = ?, level = ?, essence = ?, ${statColumn} = MAX(0, ${statColumn} + ?), updated_at = datetime('now')
       WHERE id = 1`
    ).run(newRank, level, essence, input.deltaXp);

    db.prepare(
      `INSERT INTO rpg_events (id, stat, delta_xp, source, label)
       VALUES (?, ?, ?, ?, ?)`
    ).run(randomUUID(), input.stat, input.deltaXp, input.source, input.label);

    return {
      profile: getRpgProfile(db),
      leveledUp: level > current.level,
      previousRank,
      newRank,
    };
  });

  return tx();
}
