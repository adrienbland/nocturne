import type { BrainData, EngineOptions, Frame, Part, PlaceId, Share, SimInput } from "./core";
import type { Happening, Row } from "./journal";

/** Messages between the page and the worker that runs a world. */
export type ToWorker =
  | { t: "init"; world: PlaceId; options: EngineOptions; until?: number }
  /** Times real time; 0 pauses, -1 is as fast as possible. `direct`: show the learning itself, however fast. */
  | { t: "speed"; value: number; direct?: boolean }
  | { t: "step"; ticks: number }
  | { t: "set"; id: string; value: number }
  | { t: "input"; input: SimInput }
  /** The page has taken `n` pictures. */
  | { t: "ack"; n: number }
  /** Watch what was known at a past generation; null comes back to today. */
  | { t: "recall"; x: number | null }
  | { t: "save"; key: number };

export interface Heat {
  seen: Float32Array;
  fall: Float32Array;
  seenNow: Float32Array;
  fallNow: Float32Array;
}

export type FromWorker =
  /** `c`: the clock of the picture, in simulated seconds. `cut`: nothing links it to the one before. */
  | { t: "frame"; frame: Frame; scene?: unknown; c: number; cut?: boolean; pace: number; lead: number }
  | { t: "curve"; x: number[]; y: Record<string, number[]>; lineages: number[][]; tree?: number[][] }
  /** Lines of the journal from the place `at`; the older ones have not changed. */
  | { t: "journal"; at: number; acts: readonly string[]; rows: Row[]; minds: number[]; events: Happening[]; heat?: Heat }
  /** The number of generations asked for is reached. */
  | { t: "end"; brain: BrainData }
  | { t: "rate"; value: number }
  | { t: "saved"; key: number; brain: BrainData }
  | { t: "error"; message: string };

/** What is asked of a helper: a piece of a generation, or a whole run without a picture. */
export type ToHelper =
  | { t: "open"; world: PlaceId; options: EngineOptions }
  | { t: "run"; key: number; share: Share }
  | { t: "bench"; key: number; world: PlaceId; options: EngineOptions; /** Stops at this value of the curve's x… */ until: number; /** …or after this many simulated seconds. */ seconds: number };
export interface BenchResult {
  x: number[];
  y: Record<string, number[]>;
  hud: Record<string, number>;
}
export type FromHelper = { t: "part"; key: number; part: Part } | ({ t: "bench"; key: number } & BenchResult) | { t: "error"; key: number; message: string };
