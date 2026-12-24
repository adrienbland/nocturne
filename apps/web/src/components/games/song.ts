import type { ArcadePack } from "@nocturne/shared";
import { hash, rng, type Trial } from "./gates";

/**
 * A week of commits made into a tune. One commit, one bar, in the order they were made: its words give
 * the figure and the way it climbs, its project the note under it, its hour how quiet it is.
 */
export interface Note {
  /** Seconds from the first beat. */
  at: number;
  lane: 0 | 1;
  step: number;
  /** Both hands at once. */
  both: boolean;
  bar: number;
}
export interface Song {
  notes: Note[];
  bars: { root: number; line: string; quiet: boolean }[];
  beat: number;
  long: number;
  own: boolean;
}
// Eighths of a bar, from the plainest figures to the busiest ones.
const FIGURES: number[][][] = [
  [[0, 4], [0, 2, 4], [0, 4, 6]],
  [[0, 2, 4, 6], [0, 3, 4], [0, 2, 3, 4], [0, 4, 5, 6]],
  [[0, 2, 3, 4, 6], [0, 1, 2, 4, 6], [0, 3, 4, 6, 7], [0, 2, 4, 5, 6]],
  [[0, 1, 2, 3, 4, 6], [0, 2, 3, 4, 6, 7], [0, 1, 3, 4, 6, 7], [0, 2, 3, 5, 6, 7]],
  [[0, 1, 2, 3, 4, 5, 6], [0, 0.5, 1, 2, 4, 5, 6], [0, 2, 3, 4, 4.5, 5, 6], [0, 1, 2, 3, 4, 6, 6.5, 7]],
];

export function songOf(all: ArcadePack["commits"], trial: Trial): Song {
  const own = all.length >= 8;
  const r = rng(trial.seed);
  const list = own ? all : Array.from({ length: 24 }, (_, i) => ({ repo: ["a", "b", "c"][Math.floor(r() * 3)]!, subject: `${i} ${r()}`, at: "" }));
  const bpm = (own ? 104 + Math.min(20, all.length / 7) : 108) * (trial.red ? 1.14 : 1) * (trial.twist === "swift" ? 1.13 : 1);
  const beat = 60 / bpm;
  const count = Math.round(62 / (beat * 4) / 4) * 4;
  const bars: Song["bars"] = [];
  const notes: Note[] = [];
  let step = 4;
  let same = 0;
  for (let b = 0; b < count; b++) {
    const c = list[Math.floor((b * list.length) / count)]!;
    const h = hash(c.subject);
    const hour = c.at ? new Date(c.at).getHours() : 12;
    const quiet = hour < 7 || hour >= 23;
    bars.push({ root: [0, 0, 3, 2, 4][hash(c.repo) % 5]! - (b % 4 === 3 ? 0 : 0), line: own ? `${c.repo} : ${c.subject}`.slice(0, 64) : "", quiet });
    const f = b / count;
    // It starts slowly, takes a breath every eight bars, and gives everything at the end.
    let level = b < 2 ? 0 : f < 0.22 ? 1 : f < 0.8 ? 2 : 3;
    if (b % 8 === 7 && f < 0.85) level = Math.max(0, level - 2);
    if (quiet && level === 2) level = 1;
    if (trial.red) level = Math.min(4, level + 1);
    const figure = FIGURES[level]![h % FIGURES[level]!.length]!;
    figure.forEach((e, i) => {
      const move = [1, -1, 2, -2, 1, -3, 3, -1][(h >>> (i * 3 + 2)) & 7]!;
      step += move;
      if (step > 9) step -= 4;
      if (step < 0) step += 4;
      // Each phrase comes home.
      if (b % 4 === 3 && i === figure.length - 1) step = step > 4 ? 5 : 0;
      let lane: 0 | 1 = step >= 5 ? 0 : step <= 3 ? 1 : ((h >>> i) & 1) as 0 | 1;
      const last = notes.at(-1);
      const fast = last && (b * 8 + e) * (beat / 2) - last.at < beat * 0.3;
      same = last?.lane === lane ? same + 1 : 0;
      if (same > 3 || (fast && same)) ((lane = (1 - lane) as 0 | 1), (same = 0));
      notes.push({ at: (b * 8 + e) * (beat / 2), lane, step, both: e === 0 && b >= 4 && b % 2 === 0 && level > 0, bar: b });
    });
  }
  return { notes, bars, beat, long: count * beat * 4, own };
}
