import type Database from "better-sqlite3";
import type { ArcadePack, ArcadeState, GateBest, GateId, GateRun, GateRunResult, GateState } from "@nocturne/shared";
import { countStreak, localDate, localDateMinus } from "../lib/time.js";

/**
 * The gates (page /games): records, the gate of the day, and what the games are made of. It reads the
 * other areas and never writes to them; a card answered in a duel goes through the cards' own route.
 */
export const GATES: readonly GateId[] = ["cards", "lanterns", "hammer", "slips", "knight", "blade"];

const LAST = 12;
/** Runs kept per gate, besides the records and the days: more would say nothing. */
const KEEP = 400;

interface Row {
  score: number;
  red: number;
  pace: string;
  at: string;
}
const bestOf = (r: Row | undefined): GateBest | null => (r ? { score: r.score, at: r.at, pace: JSON.parse(r.pace) as number[] } : null);

export function arcadeState(db: Database.Database, now = new Date()): ArcadeState {
  const top = db.prepare("SELECT score, red, pace, at FROM arcade_runs WHERE gate = ? AND red = ? ORDER BY score DESC, id LIMIT 1");
  const last = db.prepare("SELECT score, red, pace, at FROM arcade_runs WHERE gate = ? ORDER BY id DESC LIMIT ?");
  const count = db.prepare("SELECT COUNT(*) n FROM arcade_runs WHERE gate = ?");
  const gates = GATES.map((id): GateState => ({
    id,
    plays: (count.get(id) as { n: number }).n,
    best: bestOf(top.get(id, 0) as Row | undefined),
    redBest: bestOf(top.get(id, 1) as Row | undefined),
    last: (last.all(id, LAST) as Row[]).reverse().map((r) => ({ score: r.score, red: !!r.red, at: r.at })),
  }));
  const played = new Map((db.prepare("SELECT day, MAX(score) s FROM arcade_runs WHERE day IS NOT NULL GROUP BY day").all() as { day: string; s: number }[]).map((r) => [r.day, r.s]));
  const today = localDate(now);
  return {
    today,
    gates,
    daily: {
      score: played.get(today) ?? null,
      streak: countStreak(new Set(played.keys()), now),
      days: Array.from({ length: 14 }, (_, i) => localDateMinus(13 - i, now)).map((day) => ({ day, score: played.get(day) ?? null })),
    },
  };
}

export function keepRun(db: Database.Database, run: GateRun, now = new Date()): GateRunResult {
  const red = run.red ? 1 : 0;
  return db.transaction(() => {
    const before = (db.prepare("SELECT MAX(score) n FROM arcade_runs WHERE gate = ? AND red = ?").get(run.gate, red) as { n: number | null }).n;
    // Midnight may pass during a game: the day it was begun still counts, no other.
    const day = run.day && (run.day === localDate(now) || run.day === localDateMinus(1, now)) ? run.day : null;
    db.prepare("INSERT INTO arcade_runs (gate, score, red, day, pace, at) VALUES (?, ?, ?, ?, ?, ?)").run(run.gate, run.score, red, day, JSON.stringify(run.pace ?? []), now.toISOString());
    db.prepare(
      `DELETE FROM arcade_runs WHERE gate = @gate AND day IS NULL
         AND id NOT IN (SELECT id FROM arcade_runs WHERE gate = @gate ORDER BY id DESC LIMIT ${KEEP})
         AND id NOT IN (SELECT id FROM arcade_runs WHERE gate = @gate AND red = 0 ORDER BY score DESC, id LIMIT 1)
         AND id NOT IN (SELECT id FROM arcade_runs WHERE gate = @gate AND red = 1 ORDER BY score DESC, id LIMIT 1)`,
    ).run({ gate: run.gate });
    return { record: run.score > 0 && run.score > (before ?? 0), before, state: arcadeState(db, now) };
  })();
}

/* ── What they are made of ───────────────────────────────────────── */

const SMALL = new Set("avec dans pour sans sous plus moins entre vers chez cette cela celui leur leurs elle elles nous vous mais donc comme quand être avoir fait faire quel quelle quels dont this that with from into then than when what which have does they them their your".split(" "));
/** Words worth typing: letters only, four to thirteen of them, once each. */
export function wordsOf(texts: string[], max = 400): string[] {
  const out = new Map<string, string>();
  for (const text of texts)
    for (const raw of text.normalize("NFC").split(/[^\p{L}]+/u)) {
      // An acronym or a name written inside a word is not a word to type.
      if (raw.length < 4 || raw.length > 13 || (/\p{Ll}/u.test(raw) && /.\p{Lu}/u.test(raw)) || !/^[a-zà-öø-ÿœæ]+$/i.test(raw)) continue;
      const word = raw.toLowerCase();
      if (!SMALL.has(word)) out.set(word.normalize("NFD").replace(/\p{M}/gu, ""), word);
    }
  return [...out.values()].slice(0, max);
}

export function arcadePack(db: Database.Database, now = new Date()): ArcadePack {
  /** An area that is empty, or not there, gives nothing. */
  const all = <T>(sql: string, ...args: unknown[]): T[] => {
    try {
      return db.prepare(sql).all(...args) as T[];
    } catch {
      return [];
    }
  };
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const commits = all<{ at: string; data_json: string }>("SELECT at, data_json FROM hub_events WHERE type = 'git.commit' AND at >= ? ORDER BY at DESC LIMIT 160", since)
    .reverse()
    .map((r) => {
      const d = JSON.parse(r.data_json) as { repo?: string; subject?: string };
      return { repo: String(d.repo ?? ""), subject: String(d.subject ?? "").slice(0, 120), at: r.at };
    });
  const slips = all<{ label: string; grp: string }>(
    `SELECT o.label label, c.grp grp, MAX(o.date) d FROM budget_ops o JOIN budget_categories c ON c.id = o.category_id
     WHERE o.deleted_at IS NULL AND o.kind = 'normal' AND o.transfer_id IS NULL AND o.is_split = 0 AND o.amount_cents < 0 AND o.cat_source IN ('user', 'rule') AND length(o.label) BETWEEN 2 AND 60
     GROUP BY lower(o.label) HAVING COUNT(DISTINCT c.grp) = 1 ORDER BY d DESC LIMIT 240`,
  ).map((r) => ({ label: r.label, group: r.grp }));
  const texts = [
    ...all<{ t: string }>("SELECT front t FROM flashcards WHERE source_note IS NOT NULL ORDER BY random() LIMIT 300").map((r) => r.t),
    ...all<{ t: string }>("SELECT title t FROM daily_contracts ORDER BY rowid DESC LIMIT 40").map((r) => r.t),
    ...all<{ t: string }>("SELECT title t FROM boss_fights LIMIT 20").map((r) => r.t),
  ];
  return { words: wordsOf(texts), commits, slips };
}
