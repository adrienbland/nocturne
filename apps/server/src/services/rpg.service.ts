import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { RpgProfile, RpgRank, RpgStat } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";

/**
 * XP model: each stat stores its total XP; level, rank and essence are derived
 * from the sum, so awarding and revoking are exact inverses.
 * Every award carries a `ref` (e.g. `contract:<id>`): the same action never pays twice,
 * and undoing an action revokes exactly what it paid.
 */

interface StatsRow {
  arcana_xp: number;
  forge_xp: number;
  dominion_xp: number;
  vitality_xp: number;
}

export const RPG_STATS: readonly RpgStat[] = ["arcana", "forge", "dominion", "vitality"];

export function isValidStat(value: unknown): value is RpgStat {
  return typeof value === "string" && (RPG_STATS as readonly string[]).includes(value);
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

export function levelFromTotal(totalXp: number): { level: number; essence: number } {
  let level = 1;
  let rest = Math.max(0, totalXp);
  while (rest >= essenceForNextLevel(level)) {
    rest -= essenceForNextLevel(level);
    level += 1;
  }
  return { level, essence: rest };
}

/** Consecutive local days (ending today, or yesterday if today is still empty) with XP gained. */
export function computeStreak(db: Database.Database, now: Date = new Date()): number {
  const days = new Set(
    (db
      .prepare("SELECT DISTINCT local_date AS d FROM rpg_events WHERE delta_xp > 0 AND local_date IS NOT NULL")
      .all() as Array<{ d: string }>).map((r) => r.d)
  );
  let offset = days.has(localDate(now)) ? 0 : 1;
  let streak = 0;
  while (days.has(localDateMinus(offset, now))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

function readStats(db: Database.Database): StatsRow {
  return db
    .prepare("SELECT arcana_xp, forge_xp, dominion_xp, vitality_xp FROM rpg_profile WHERE id = 1")
    .get() as StatsRow;
}

export function getRpgProfile(db: Database.Database): RpgProfile {
  const s = readStats(db);
  const total = s.arcana_xp + s.forge_xp + s.dominion_xp + s.vitality_xp;
  const { level, essence } = levelFromTotal(total);
  return {
    rank: rankForLevel(level),
    level,
    essence,
    nextLevelEssence: essenceForNextLevel(level),
    streakDays: computeStreak(db),
    stats: { arcana: s.arcana_xp, forge: s.forge_xp, dominion: s.dominion_xp, vitality: s.vitality_xp },
  };
}

export interface AwardXpInput {
  stat: RpgStat;
  deltaXp: number;
  source: string;
  label: string;
  /** Idempotency key: a second award with the same ref is ignored. */
  ref?: string;
}

export interface AwardXpResult {
  profile: RpgProfile;
  deltaXp: number;
  leveledUp: boolean;
  previousRank: RpgRank;
  newRank: RpgRank;
}

function applyDelta(db: Database.Database, stat: RpgStat, delta: number, mutate: () => void): AwardXpResult {
  return db.transaction(() => {
    const before = getRpgProfile(db);
    mutate();
    // stat is validated against RPG_STATS, so interpolating the column name is safe.
    const col = `${stat}_xp`;
    db.prepare(`UPDATE rpg_profile SET ${col} = MAX(0, ${col} + ?), updated_at = datetime('now') WHERE id = 1`).run(delta);
    const after = getRpgProfile(db);
    db.prepare("UPDATE rpg_profile SET level = ?, rank = ?, essence = ? WHERE id = 1").run(after.level, after.rank, after.essence);
    return {
      profile: after,
      deltaXp: delta,
      leveledUp: after.level > before.level,
      previousRank: before.rank,
      newRank: after.rank,
    };
  })();
}

/** Awards XP. Returns null when `ref` was already awarded (no double pay). */
export function awardXp(db: Database.Database, input: AwardXpInput): AwardXpResult | null {
  if (!isValidStat(input.stat)) throw new Error(`Invalid stat: ${String(input.stat)}`);
  const ref = input.ref ?? `manual:${randomUUID()}`;
  if (db.prepare("SELECT 1 FROM rpg_events WHERE ref = ?").get(ref)) return null;
  return applyDelta(db, input.stat, input.deltaXp, () => {
    db.prepare(
      "INSERT INTO rpg_events (id, stat, delta_xp, source, label, ref, local_date) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(randomUUID(), input.stat, input.deltaXp, input.source, input.label, ref, localDate());
  });
}

/** Revokes the XP paid for `ref` (e.g. a contract unchecked). Returns null if nothing was paid. */
export function revokeXp(db: Database.Database, ref: string): AwardXpResult | null {
  const ev = db.prepare("SELECT id, stat, delta_xp FROM rpg_events WHERE ref = ?").get(ref) as
    | { id: string; stat: string; delta_xp: number }
    | undefined;
  if (!ev || !isValidStat(ev.stat)) return null;
  return applyDelta(db, ev.stat, -ev.delta_xp, () => {
    db.prepare("DELETE FROM rpg_events WHERE id = ?").run(ev.id);
  });
}
