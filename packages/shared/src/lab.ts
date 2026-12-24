// Simulations and fine-tuning of small models.

export type LabWorld = "circuit" | "marcheurs" | "labyrinthe" | "chasse" | "equilibre" | "ecosysteme" | "cachecache" | "village" | "football";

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

/** The best result of a world, and whether it paid its few points today. */
export interface LabRecord {
  world: LabWorld;
  score: number;
  generation: number;
  seed: number;
  at: string;
}
/** GET /api/lab/records */
export interface LabRecords {
  best: LabRecord[];
  /** The challenge of the day: a world, a seed, a number of generations. */
  challenge: LabChallenge;
}
export interface LabChallenge {
  day: string;
  world: LabWorld;
  seed: number;
  generations: number;
  best: { score: number; at: string } | null;
  /** The last sixty days played, newest first. */
  past: { day: string; world: LabWorld; score: number }[];
}
/** POST /api/lab/records: xp is 0 when the world already paid today. */
export interface LabRecordResult {
  best: boolean;
  previous: number | null;
  xp: number;
}

/** GET /api/lab/sim-runs: a run of a simulation kept to be compared, with its curves. */
export interface LabSimRun {
  id: string;
  /** The world or the system it was played in. */
  place: string;
  name: string;
  params: Record<string, number>;
  x: number[];
  y: Record<string, number[]>;
  createdAt: string;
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
  /** Where its examples come from, when the hub made it. */
  source: LabSourceId | null;
}
/** What the hub already holds and can turn into examples. */
export type LabSourceId = "budget" | "cards" | "commits" | "notes" | "events" | "files" | "folders" | "names" | "mails" | "sheets" | "quiz" | "fixes" | "commands" | "rules" | "receipts" | "english" | "replies" | "tasks";
export interface LabPair {
  prompt: string;
  answer: string;
}
export interface LabSourcePair extends LabPair {
  key: string;
}
export interface LabSource {
  id: LabSourceId;
  job: LabJobId;
  /** Examples found; null when they are counted only on demand (commits, notes). */
  count: number | null;
  /** The dataset already made from it. */
  dataset: { id: string; rows: number } | null;
}
export interface LabSourcePreview {
  id: LabSourceId;
  system: string;
  rows: LabSourcePair[];
  /** Not already in the dataset. */
  fresh: number;
  /** Left out, and why: written with an assistant, too short, seen twice. */
  skipped: { assistant: number; short: number; twice: number };
  /** How many different answers, and the most frequent one: a set with one answer teaches nothing. */
  answers: number;
  top: { answer: string; share: number } | null;
  enough: boolean;
  /** Where commits can come from. */
  repos: string[];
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
export type LabJobKind = "setup" | "train" | "install" | "export";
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
  /** Temperatures read during the training, oldest first. */
  heat: number[];
  /** Waiting for the card to cool down, or for the machine to be free. */
  paused: "heat" | "busy" | null;
  /** The held-out rows are being read right now. */
  exam: boolean;
  examDone: number;
  examTotal: number;
  /** Examples read so far. */
  seen: number;
  /** Tokens read per second. */
  speed: number | null;
  arch: LabArch | null;
  /** By layer, how much the adapters changed it: size of the change over size of the frozen weights, in percent. */
  change: { attention: number[]; memory: number[] } | null;
  /** One of the examples in the current step. */
  reading: LabPair | null;
  /** The step whose weights were kept: the best on the test, not always the last. */
  kept: number | null;
  /** Its instruction. */
  system: string;
  /** Name in Ollama once installed. */
  installed: string | null;
  installing: string | null;
  installError: string | null;
  /** Bytes on disk. */
  size: number;
  /** Measured along the way; missing in the trainings made before. */
  track?: LabTrack[];
  /** The examples it learned worst: often a mistake in the answer. */
  hard?: (LabPair & { loss: number })[];
  /** By held-out question: how sure it was of its answer, 0 to 1. */
  sure?: number[];
  /** Tokens per second on average, and seconds of real training. */
  pace?: { speed: number; seconds: number } | null;
  /** It was cut and can go on from this step. */
  resume?: number | null;
  /** Its file for llama.cpp or Ollama elsewhere. */
  exported?: { file: string; size: number } | null;
  exportError?: string | null;
}
/** One reading of the instruments. */
export interface LabTrack {
  step: number;
  lr: number;
  /** Size of the correction asked for. */
  grad: number;
  speed: number | null;
  temp: number | null;
  /** Watts. */
  power: number | null;
  /** Bytes. */
  memory: number | null;
}
export interface LabArch {
  layers: number;
  hidden: number;
  heads: number;
  words: number;
  /** Weights that do not move, and the ones added next to them. */
  frozen: number;
  added: number;
}
export interface LabHostState {
  env: { ready: boolean; installing: boolean; progress: number; line: string; error: string | null; size: number; download: number; disk: number };
  gpu: { name: string; temp: number; used: number; total: number; busy: number; watts?: number | null; by: { kind: "lab" | "ollama" | "other"; name: string; used: number }[] } | null;
  /** Load of the processor, 0 to 1. */
  load: number;
  /** The machine saves energy: its processor is slow, and so are trainings. */
  eco: boolean;
  diskFree: number;
  ollama: { up: boolean; loaded: { name: string; size: number; gpu: number; until: string | null }[] };
  bases: LabBase[];
  job: { kind: LabJobKind; id: string; name: string; progress: number } | null;
  runs: LabRun[];
}

// ── Jobs, versions, scores ──

/** What a model can be plugged into. */
export type LabJobId = "category" | "commit" | "capture" | "alert" | "ask" | "command" | "rule" | "receipt" | "english" | "sheet" | "quiz" | "name" | "review" | "reply" | "mail" | "file";
export type LabVerdict = "kept" | "corrected" | "dismissed";
export interface LabSuggestion {
  id: string;
  text: string;
  /** Name in Ollama. */
  model: string;
  ms: number;
}
/** What each job is given. */
export interface LabJobInput {
  category: { label: string; cents: number };
  commit: { diff: string };
  capture: { text: string };
  alert: { type: string; title: string };
  ask: { prompt: string };
  command: { text: string };
  rule: { text: string };
  receipt: { text: string };
  english: { text: string };
  sheet: { text: string };
  quiz: { text: string };
  name: { text: string };
  review: { diff: string };
  reply: { text: string };
  mail: { text: string };
  file: { text: string };
}
export interface LabJobState {
  job: LabJobId;
  /** The model at work, or null. `small`: one of those that run on the processor. */
  line: { id: string; name: string; model: string | null; version: number | null; small?: boolean } | null;
  asked: number;
  kept: number;
  corrected: number;
  dismissed: number;
  /** Half of the answers came faster than this. */
  ms: number | null;
  /** The last ones, newest first. */
  recent: { id: string; at: string; input: string; output: string; verdict: LabVerdict | null; correction: string | null; ms: number }[];
}
/** One subject learned again and again: its versions side by side. */
export interface LabLine {
  id: string;
  name: string;
  datasetId: string | null;
  base: string;
  steps: number;
  lr: number;
  rank: number;
  /** Retrain at night when `minNew` examples have arrived. */
  nightly: boolean;
  minNew: number;
  /** Examples added or corrected since the last version. */
  fresh: number;
  /** The version that answers. */
  active: string | null;
  jobs: LabJobId[];
  versions: LabVersion[];
}
/** GET /api/lab/lines */
export interface LabLines {
  lines: LabLine[];
  /** The exam going on in Ollama. */
  exam: { run: string; who: LabRival } | null;
  examError: string | null;
}
export interface LabVersion {
  runId: string;
  n: number;
  name: string;
  at: string;
  status: LabJobStatus;
  rows: number;
  installed: string | null;
  auto: boolean;
  scores: LabScore[];
}
/** Who takes the exam: the base model, the trained one, the version before, a big local one, the most frequent answer, the nearest example. */
export type LabRival = "base" | "lora" | "previous" | "big" | "frequent" | "nearest" | "small" | "rule";
export interface LabScore {
  who: LabRival;
  model: string;
  /** "exact": share of right answers; "close": words in common, 0 to 1. */
  metric: "exact" | "close";
  score: number;
  total: number;
  /** Rows answered so far, for the big one still at work. */
  done: number;
  /** Milliseconds per answer, when it means something. */
  ms: number | null;
}
export interface LabExamRow {
  prompt: string;
  expected: string;
  /** By rival: what it said and how good it is (0 to 1). */
  said: Partial<Record<LabRival, { text: string; score: number }>>;
}
export interface LabOllamaModel {
  name: string;
  size: number;
  params: string;
  quant: string;
}
/** One piece of an answer being written, with the other words it hesitated between. */
export interface LabWord {
  t: string;
  p?: number;
  alt?: [string, number][];
}
export interface LabPlayStats {
  tokens: number;
  evalMs: number;
  loadMs: number;
  promptMs: number;
  cut: boolean;
}
/** POST /api/lab/play: one JSON object per line. */
export interface LabPlayPart {
  words?: LabWord[];
  error?: string | null;
  stats?: LabPlayStats | null;
}
