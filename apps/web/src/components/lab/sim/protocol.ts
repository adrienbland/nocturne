import type { BrainData, EngineOptions, Frame, SimInput, WorldId } from "./core";

/** Messages between the page and the worker that runs a world. */
export type ToWorker =
  | { t: "init"; world: WorldId; options: EngineOptions; until?: number }
  /** Times real time; 0 pauses, -1 is as fast as possible. */
  | { t: "speed"; value: number }
  | { t: "step"; ticks: number }
  | { t: "set"; id: string; value: number }
  | { t: "input"; input: SimInput }
  /** The page has drawn the last picture and can take another. */
  | { t: "ready" }
  | { t: "save"; key: number };

export type FromWorker =
  | { t: "frame"; frame: Frame; scene?: unknown }
  | { t: "curve"; x: number[]; y: Record<string, number[]>; lineages: number[][]; tree?: number[][] }
  /** The number of generations asked for is reached. */
  | { t: "end"; brain: BrainData }
  | { t: "rate"; value: number }
  | { t: "saved"; key: number; brain: BrainData }
  | { t: "error"; message: string };
