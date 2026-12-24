/** The gates: small games made of what the app knows (page /games). Nothing here gives essence. */
export type GateId = "cards" | "lanterns" | "hammer" | "slips" | "knight" | "blade";

/** One game played, as the page sends it. */
export interface GateRun {
  gate: GateId;
  score: number;
  /** The harder version of the gate. */
  red?: boolean;
  /** Played as the gate of this day (`YYYY-MM-DD`). */
  day?: string;
  /** Score every five seconds, to race against it later. */
  pace?: number[];
}
export interface GateBest {
  score: number;
  at: string;
  pace: number[];
}
export interface GateState {
  id: GateId;
  plays: number;
  best: GateBest | null;
  redBest: GateBest | null;
  /** Last scores, the oldest first. */
  last: { score: number; red: boolean; at: string }[];
}
export interface ArcadeState {
  today: string;
  gates: GateState[];
  daily: {
    /** Best score at today's gate; null while it has not been played. */
    score: number | null;
    /** Days in a row, today or yesterday included. */
    streak: number;
    /** Days played among the last fourteen, the oldest first. */
    days: { day: string; score: number | null }[];
  };
}
export interface GateRunResult {
  /** Better than every run before it, on the same gate. */
  record: boolean;
  before: number | null;
  state: ArcadeState;
}

/** What the games are made of. Read only. */
export interface ArcadePack {
  /** Words of the cards, the contracts and the projects: those of the lantern run. */
  words: string[];
  /** Commits of the last seven days, the oldest first: the melody of the forge. */
  commits: { repo: string; subject: string; at: string }[];
  /** Operations already sorted, without their amount: a name and the group it belongs to. */
  slips: { label: string; group: string }[];
}
