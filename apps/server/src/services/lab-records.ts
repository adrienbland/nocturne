import type { LabChallenge, LabRecord, LabRecordResult, LabRecords, LabWorld } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { daysBetween, localDate } from "../lib/time.js";
import { awardXp } from "./rpg.service.js";

/** Records of the simulations, and the challenge of the day: the same place for everyone who has the date. */

const TURN: readonly LabWorld[] = ["circuit", "marcheurs", "labyrinthe", "chasse", "football", "equilibre", "cachecache"];
const GENERATIONS: Partial<Record<LabWorld, number>> = { circuit: 30, marcheurs: 40, labyrinthe: 120, chasse: 30, football: 30, equilibre: 25, cachecache: 30 };
const XP = 10;

export function challengeOf(day: string): Omit<LabChallenge, "best" | "past"> {
  const n = daysBetween("2026-01-01", day);
  const world = TURN[((n % TURN.length) + TURN.length) % TURN.length]!;
  // Two days in a row must not look alike.
  let h = (Number(day.replaceAll("-", "")) ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return { day, world, seed: (h ^ (h >>> 16)) >>> 0, generations: GENERATIONS[world] ?? 30 };
}

export function recordsOf(db: Database.Database, day = localDate()): LabRecords {
  // SQLite gives the other columns of the row that holds the maximum.
  const best = db.prepare("SELECT world, MAX(score) score, generation, seed, at FROM lab_records WHERE challenge IS NULL GROUP BY world").all() as LabRecord[];
  const past = db.prepare("SELECT challenge day, world, MAX(score) score, at FROM lab_records WHERE challenge IS NOT NULL GROUP BY challenge ORDER BY challenge DESC LIMIT 15").all() as { day: string; world: LabWorld; score: number; at: string }[];
  const now = past.find((p) => p.day === day);
  return { best, challenge: { ...challengeOf(day), best: now ? { score: now.score, at: now.at } : null, past: past.filter((p) => p.day !== day).slice(0, 14).map(({ day, world, score }) => ({ day, world, score })) } };
}

/** Keeps a result only when it beats the last one; the first of the day in each world pays a little. */
export function keepRecord(db: Database.Database, r: { world: LabWorld; score: number; generation: number; seed: number; challenge?: boolean }): LabRecordResult | null {
  const day = localDate();
  if (r.challenge) {
    const c = challengeOf(day);
    if (c.world !== r.world || c.seed !== r.seed) return null;
  }
  const key = r.challenge ? day : null;
  // The old one goes with the new one written, or not at all.
  return db.transaction((): LabRecordResult => {
    const old = (db.prepare("SELECT MAX(score) s FROM lab_records WHERE world = ? AND challenge IS ?").get(r.world, key) as { s: number | null }).s;
    if (old !== null && r.score <= old) return { best: false, previous: old, xp: 0 };
    db.prepare("DELETE FROM lab_records WHERE world = ? AND challenge IS ?").run(r.world, key);
    db.prepare("INSERT INTO lab_records (world, score, generation, seed, challenge, at) VALUES (?, ?, ?, ?, ?, ?)").run(r.world, r.score, r.generation, r.seed, key, new Date().toISOString());
    const paid = awardXp(db, { stat: "forge", deltaXp: XP, source: "lab", label: r.challenge ? `Défi du jour : ${r.world}` : `Record : ${r.world}`, ref: `lab:${r.world}:${day}` });
    return { best: true, previous: old, xp: paid ? XP : 0 };
  })();
}
