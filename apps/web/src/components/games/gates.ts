import type { ArcadePack, GateId, GateState } from "@nocturne/shared";
import { getPrefs } from "../../lib/prefs";
import { MARKS } from "./marks";

export const figures = (n: number) => n.toLocaleString(getPrefs().lang === "fr" ? "fr-FR" : "en-GB");

/**
 * The rules common to the six gates (page /games). A gate is a game of less than two minutes; how
 * well it was played is a letter, from E to S, and never essence: the real figures of the app are not for sale.
 */
export const RANKS = ["E", "D", "C", "B", "A", "S"] as const;
export type Rank = (typeof RANKS)[number];

export const GATE_IDS = Object.keys(MARKS) as GateId[];

export const rankOf = (gate: GateId, score: number): Rank => RANKS[MARKS[gate].filter((m) => score >= m).length]!;
/** Its place in RANKS, or null while the gate has never been opened. */
export const letters = (g: GateState | undefined) => (g?.best ? RANKS.indexOf(rankOf(g.id, g.best.score)) : null);
/** The letter of all six. A gate never opened counts for nothing; null when none is open. */
export function wholeOf(gates: readonly GateState[]): Rank | null {
  const all = gates.map(letters);
  if (all.every((n) => n === null)) return null;
  const mean = all.reduce<number>((n, g) => n + (g ?? -1) + 1, 0) / all.length;
  return RANKS[Math.max(0, Math.floor(mean + 1e-6) - 1)]!;
}
/** What is missing for the next letter; null at S. */
export function nextOf(gate: GateId, score: number): { rank: Rank; at: number } | null {
  const i = MARKS[gate].findIndex((m) => score < m);
  return i < 0 ? null : { rank: RANKS[i + 1]!, at: MARKS[gate][i]! };
}
/** 0 to 1 along the six letters, for what fills up with them. */
export function heightOf(gate: GateId, score: number): number {
  const m = [0, ...MARKS[gate]];
  const i = m.filter((x) => score >= x).length - 1;
  return i >= 5 ? 1 : (i + (score - m[i]!) / (m[i + 1]! - m[i]!)) / 5;
}
/** The red gate opens with this letter on the plain one. */
export const RED_AT: Rank = "B";
export const redOpen = (gate: GateId, best: number | undefined) => best !== undefined && RANKS.indexOf(rankOf(gate, best)) >= RANKS.indexOf(RED_AT);

/* ── The gate of the day ── */

/** One life; everything a sixth faster; hardly any light. */
export type Twist = "life" | "swift" | "dark";
export interface Trial {
  gate: GateId;
  seed: number;
  red: boolean;
  twist: Twist | null;
  /** The day it is played for. */
  day: string | null;
  /** Nights without a moon: the shadow holds your own guard, and there is no end. */
  moonless?: boolean;
}
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** What can be asked of each: a melody has no lives, a chessboard is not read in the dark. */
const RULES: Record<GateId, readonly Twist[]> = {
  cards: ["life", "swift"],
  lanterns: ["swift", "dark"],
  hammer: ["swift", "dark"],
  slips: ["life", "swift"],
  knight: ["life", "swift"],
  blade: ["life", "swift", "dark"],
};
/** The same one on every device; never two days running. */
export function dailyOf(day: string): Trial {
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  // Each round of six days goes through the six gates, in an order of its own.
  const order = (round: number) => {
    const r = rng(round * 97 + 13);
    return [...GATE_IDS].map((g) => [r(), g] as const).sort((a, b) => a[0] - b[0]).map(([, g]) => g);
  };
  const round = Math.floor(n / 6);
  const list = order(round);
  // The last one of a round is not the first one of the next.
  if (list[0] === order(round - 1)[5]) [list[0], list[1]] = [list[1]!, list[0]!];
  const gate = list[n % 6]!;
  return { gate, seed: hash(`gate ${day}`), red: false, twist: RULES[gate][hash(day) % RULES[gate].length]!, day };
}

/* ── Chance that can be played again ── */

export type Rand = () => number;
export function rng(seed: number): Rand {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length)]!;
export function shuffle<T>(r: Rand, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/* ── What a game is given, and what it says ── */

export interface HudState {
  score: number;
  /** What is left, 0 to 1; null when the game has no clock. */
  left: number | null;
  hearts: number | null;
  /** Things done in a row. */
  combo: number;
  /** One line under the score: the rank of the opponent, the board. */
  line: string;
  /** For a screen reader only. */
  say: string;
}
export class Hud {
  now: HudState = { score: 0, left: null, hearts: null, combo: 0, line: "", say: "" };
  best = 0;
  private all = new Set<() => void>();
  set(p: Partial<HudState>) {
    let changed = false;
    for (const k of Object.keys(p) as (keyof HudState)[]) if (this.now[k] !== p[k]) changed = true;
    if (!changed) return;
    this.now = { ...this.now, ...p };
    this.best = Math.max(this.best, this.now.combo);
    this.all.forEach((l) => l());
  }
  add(points: number, combo?: number) {
    this.set({ score: this.now.score + Math.round(points), ...(combo === undefined ? {} : { combo }) });
  }
  listen = (l: () => void) => (this.all.add(l), () => void this.all.delete(l));
}
/** What a game tells about itself once over: a figure and its words, or something to read again. */
export interface Outcome {
  won: boolean;
  facts: { label: string; value: string }[];
  /** Cards missed: what was asked, and what it was. */
  read?: { ask: string; answer: string }[];
}
export interface GameProps {
  trial: Trial;
  pack: ArcadePack;
  hud: Hud;
  /** The clock runs: false before the start, in a pause and once over. */
  live: boolean;
  end: (o: Outcome) => void;
}
