// Simulations and fine-tuning of small models.

export type LabWorld = "circuit" | "marcheurs" | "labyrinthe" | "chasse" | "equilibre" | "ecosysteme";

/** A saved brain, without its data. */
export interface LabBrain {
  id: string;
  world: LabWorld;
  name: string;
  score: number;
  generation: number;
  /** Small picture (data URL), or null. */
  thumb: string | null;
  createdAt: string;
}
export interface LabBrainFull extends LabBrain {
  /** What the engine wrote: weights, place, settings. */
  data: unknown;
}

/** GET /api/lab/summary */
export interface LabSummary {
  brains: number;
  training: { name: string; progress: number } | null;
}

// ── Datasets ──

export interface LabDataset {
  id: string;
  name: string;
  /** Instruction given to the model before every question. */
  system: string;
  /** Part of the rows kept for the test, 0 to 0.5. */
  testShare: number;
  rows: number;
  train: number;
  test: number;
  updatedAt: string;
}
export type LabSplit = "train" | "test";
export interface LabRow {
  id: number;
  prompt: string;
  answer: string;
  split: LabSplit;
  /** What the checks found. */
  issues: LabIssue[];
}
export type LabIssue = "duplicate" | "long" | "empty";
export interface LabRowsPage {
  total: number;
  rows: LabRow[];
}
export interface LabChecks {
  duplicates: number;
  long: number;
  empty: number;
  /** Fewer rows than what gives a visible result. */
  few: boolean;
  train: number;
  test: number;
}

// ── Models ──

export interface LabBase {
  id: string;
  label: string;
  /** Millions of parameters. */
  params: number;
  /** Bytes to download the first time. */
  download: number;
  /** Bytes of video memory a training needs. */
  vram: number;
  cached: boolean;
  licence: string;
}
export type LabJobKind = "setup" | "train" | "install";
export type LabJobStatus = "running" | "done" | "failed" | "stopped";
export interface LabPoint {
  step: number;
  loss: number;
}
export interface LabAnswer {
  prompt: string;
  expected: string;
  before: string;
  after: string | null;
}
export interface LabRun {
  id: string;
  name: string;
  base: string;
  status: LabJobStatus;
  /** What it is doing: "downloading", "loading", "before", "training", "after", "saving"… */
  phase: string;
  step: number;
  steps: number;
  lr: number;
  rank: number;
  rows: { train: number; test: number };
  loss: LabPoint[];
  evalLoss: LabPoint[];
  /** Seconds left, or null. */
  eta: number | null;
  gpuTemp: number | null;
  error: string | null;
  answers: LabAnswer[];
  startedAt: string;
  endedAt: string | null;
  /** Name in Ollama once installed. */
  installed: string | null;
  installing: string | null;
  installError: string | null;
  /** Bytes on disk. */
  size: number;
}
export interface LabHostState {
  env: { ready: boolean; installing: boolean; progress: number; line: string; error: string | null; size: number; download: number; disk: number };
  gpu: { name: string; temp: number; used: number; total: number } | null;
  diskFree: number;
  ollama: { up: boolean; loaded: string[] };
  bases: LabBase[];
  job: { kind: LabJobKind; id: string; name: string; progress: number } | null;
  runs: LabRun[];
}
