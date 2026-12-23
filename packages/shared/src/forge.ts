import type { XpChange } from "./index.js";

/** Projects, their tasks, the automatic journal, previews and workspaces. */

export type ForgeStatus = "active" | "paused" | "done";
export interface ForgeLink {
  label: string;
  url: string;
}
/** What the repository says, right now. */
export interface ForgeRepo {
  name: string;
  branch: string | null;
  main: string | null;
  dirty: number;
  /** Commits on local branches that no remote has. */
  ahead: number;
  behind: number;
  hasRemote: boolean;
  /** "owner/name" on GitHub. */
  slug: string | null;
  last: { hash: string; subject: string; date: string; branch: string } | null;
  /** Commits per local day, last 8 weeks. */
  activity: Record<string, number>;
}
export interface ForgeContainer {
  name: string;
  image: string;
  state: string;
  status: string;
  repo: string;
}
export interface ForgePreviewConfig {
  dockerfile: string;
  context: string;
  port: number;
  /** Megabytes. */
  memory: number;
  buildArgs: Record<string, string>;
  env: Record<string, string>;
  auto: boolean;
  /** Which branches build by themselves: "feat/*, !feat/draft-*". Empty: all but the main one. */
  pattern?: string;
  /** Lets the image start as root (nginx, postgres…). */
  root?: boolean;
  /** A Discord message when a build ends. */
  notify?: boolean;
  /** Outside the admin mode the variables are left out: not to be saved like this. */
  locked?: boolean;
}
export interface ForgeProject {
  name: string;
  title: string;
  goal: string;
  status: ForgeStatus;
  hidden: boolean;
  links: ForgeLink[];
  /** null: the agent no longer sees this repository (or does not answer). */
  repo: ForgeRepo | null;
  containers: ForgeContainer[];
  /** Previews online. */
  previews: number;
  workspace: boolean;
  openTasks: number;
  nextTasks: ForgeTask[];
}
export interface ForgeProjects {
  /** false: the agent does not answer, only what Nocturne knows is shown. */
  agent: boolean;
  projects: ForgeProject[];
}
/** 1 high, 2 normal, 3 low. */
export type ForgePriority = 1 | 2 | 3;
export type ForgeTaskState = "todo" | "doing" | "done";
export interface ForgeTask {
  id: string;
  title: string;
  priority: ForgePriority;
  state: ForgeTaskState;
  done: boolean;
  /** Local day. */
  due: string | null;
  notes: string;
  /** Id of a milestone of the same project. */
  milestone: string | null;
  doneAt: string | null;
  createdAt: string;
}
export interface ForgeTaskToggle {
  task: ForgeTask;
  rpg: XpChange | null;
}
export interface ForgeMilestone {
  id: string;
  title: string;
  due: string | null;
  doneAt: string | null;
  tasks: number;
  tasksDone: number;
}
export interface ForgeBranch {
  branch: string;
  hash: string;
  date: string;
  subject: string;
  main: boolean;
  /** Against the main branch. */
  ahead: number;
  behind: number;
  unpushed: number;
}
export interface ForgeCommit {
  hash: string;
  branch: string;
  date: string;
  author: string;
  subject: string;
}
/** What the repository is made of, and what is being worked on. */
export interface ForgeInsight {
  languages: { name: string; bytes: number }[];
  files: number;
  size: number;
  /** Changed since the last commit first, then the files of the last commits. */
  recent: { path: string; at: string; committed: boolean }[];
  packages: { dir: string; name: string; manager: "npm" | "pnpm" | "yarn"; scripts: { name: string; cmd: string }[] }[];
  stashes: number;
  remotes: { name: string; url: string }[];
  readme: boolean;
}
export type ForgeHealthId = "gone" | "down" | "late" | "dirty" | "unpushed" | "behind" | "noRemote" | "stale" | "merged" | "stash" | "outdated" | "noReadme";
/** One thing to look at; `bad` first. */
export interface ForgeHealth {
  id: ForgeHealthId;
  tone: "bad" | "warn" | "note";
  n: number;
  /** Names of what is concerned, three at most. */
  names: string[];
}
export interface ForgeOutdated {
  manager: string;
  at: string;
  items: { name: string; current: string | null; wanted: string | null; latest: string; dev: boolean }[];
}
/** A command added by hand: a known program and its arguments, in a folder of the repository. */
export interface ForgeCommand {
  label: string;
  dir: string;
  argv: string[];
}
export interface ForgeRun {
  id: string;
  repo: string;
  dir: string;
  label: string;
  argv: string[];
  state: "running" | "done" | "failed" | "stopped";
  code: number | null;
  startedAt: string;
  endedAt: string | null;
}
/** Minutes. `focus`: sessions tied to the project; `commits`: a guess from the times of its commits. */
export interface ForgeTime {
  week: { focus: number; commits: number };
  month: { focus: number; commits: number };
  total: number;
}
export interface ForgeNote {
  path: string;
  title: string;
  excerpt: string;
  /** Chosen by hand, or found by the name of the project. */
  pinned: boolean;
}
export interface ForgeFile {
  path: string;
  binary: boolean;
  text: string | null;
  sha: string | null;
}
export interface ForgejoStatus {
  url: string | null;
  /** Whether a token is kept; the token itself never leaves the server. */
  token: boolean;
  login: string | null;
}
export interface ForgejoRepo {
  slug: string;
  name: string;
  description: string;
  private: boolean;
  mirror: boolean;
  mirrorOf: string | null;
  mirroredAt: string | null;
  empty: boolean;
  size: number;
  branch: string | null;
  url: string;
  updatedAt: string;
  /** The project of the dev folder that is pushed there. */
  local: string | null;
}
/** One run of the playground, with the files as they were. */
export interface ForgeCodeRun {
  id: string;
  at: string;
  lang: string;
  entry: string;
  stdin: string;
  exitCode: number | null;
  ms: number;
  output: string;
}
export interface ForgeProjectDetail {
  agent: boolean;
  project: ForgeProject;
  tasks: ForgeTask[];
  milestones: ForgeMilestone[];
  insight: ForgeInsight | null;
  health: ForgeHealth[];
  time: ForgeTime;
  outdated: ForgeOutdated | null;
  commands: ForgeCommand[];
  branches: ForgeBranch[];
  branchCount: number;
  commits: ForgeCommit[];
  /** Dockerfiles found in the repository, to fill the preview's settings. */
  dockerfiles: string[];
  preview: ForgePreviewConfig | null;
  journal: ForgeJournalEntry[];
  /** Whether "Résumer" can answer. */
  canSummarize: boolean;
  summary: { text: string; at: string } | null;
}
export interface ForgeCi {
  status: string;
  conclusion: string | null;
  workflow: string;
  title: string;
  branch: string;
  url: string;
  at: string;
}
export type ForgePreviewState = "queued" | "building" | "running" | "failed" | "stopped";
export interface ForgePreview {
  id: string;
  repo: string;
  branch: string;
  commit: string;
  subject: string;
  state: ForgePreviewState;
  error: string | null;
  /** A failure the page can explain: BuildKit missing, root needed, wrong port. */
  hint?: "buildkit" | "root" | "port" | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** What is online now: the previous version while a new one builds, or after it failed. */
  live: {
    commit: string;
    port: number;
    startedAt: string;
    expiresAt: string;
    /** What its first page answers (0: nothing), in how long, and the weight of the image; null until known. */
    status?: number | null;
    ms?: number | null;
    size?: number | null;
  } | null;
}
export interface ForgePreviews {
  /** Address to open; null: the one Nocturne itself is opened with. */
  host: string | null;
  max: number;
  items: ForgePreview[];
}
export interface ForgeWorkspace {
  host: string | null;
  state: "stopped" | "starting" | "running" | "failed";
  port: number | null;
  /** Folder of the repository it opens on. */
  dir: string;
  startedAt: string | null;
  expiresAt: string | null;
  error: string | null;
  password: string | null;
}
export interface ForgeJournalProject {
  name: string;
  title: string;
  commits: { hash: string; branch: string; subject: string; date: string }[];
  summary: string | null;
  /** Tasks finished that day. */
  tasks?: string[];
  /** Minutes of focus. */
  focus?: number;
}
export interface ForgeJournalEntry {
  date: string;
  /** Where the note is, from the root. */
  path: string;
  commits: number;
  writtenAt: string;
  /** Changed by hand: Nocturne no longer rewrites it. */
  edited: boolean;
  projects: ForgeJournalProject[];
}
/** What would be written, to read and change first. */
export interface ForgeJournalDraft {
  /** A day, or a week ("2030-W01"). */
  key: string;
  path: string;
  /** new: no note yet; auto: as Nocturne wrote it; edited: changed by hand; foreign: somebody else's. */
  state: "new" | "auto" | "edited" | "foreign";
  /** The note as it is in the vault. */
  current: string | null;
  sha: string | null;
  /** The note as Nocturne would write it now. */
  text: string;
  projects: { name: string; title: string; commits: number; tasks: number; focus: number; summary: boolean }[];
}
export interface ForgeJournalWeek {
  /** "2030-W01", from Monday to Sunday. */
  week: string;
  from: string;
  to: string;
  /** null: no note for this week yet. */
  path: string | null;
  summary: string | null;
  edited: boolean;
  writtenAt: string | null;
}
export interface ForgeJournalSettings {
  enabled: boolean;
  root: string;
  folder: string;
  /** "23:30", local time. */
  time: string;
  excluded: string[];
  /** Whether the finished tasks and the focus time are told too. */
  tasks: boolean;
  focus: boolean;
  /** A note of the week, on Sunday. */
  weekly: boolean;
}
export interface ForgeJournal {
  agent: boolean;
  /** Whether a chat model can write the summaries. */
  chat: boolean;
  roots: string[];
  repos: string[];
  settings: ForgeJournalSettings;
  lastError: string | null;
  /** The day being written now, when the model takes its time. */
  writing: string | null;
  entries: ForgeJournalEntry[];
  weeks: ForgeJournalWeek[];
}
export interface ForgeSummary {
  /** The 5 most recent. */
  projects: { name: string; title: string; lastCommitAt: string | null; lastSubject: string | null; dirty: number; ahead: number; openTasks: number }[];
  openTasks: number;
}

/* ── Git, beyond files and graph ── */

export type GitOperation = "merge" | "rebase" | "cherry-pick" | "revert";
export interface GitBranch {
  /** "main", or "origin/main" for a remote one. */
  name: string;
  remote: boolean;
  current: boolean;
  upstream: string | null;
  /** Its remote branch was deleted. */
  gone: boolean;
  ahead: number;
  behind: number;
  /** All its commits are in the main branch. */
  merged: boolean;
  hash: string;
  date: string;
  subject: string;
}
export interface GitStash {
  ref: string;
  hash: string;
  subject: string;
  date: string;
}
export interface GitState {
  main: string | null;
  operation: GitOperation | null;
  conflicts: string[];
  stashes: GitStash[];
  tags: { name: string; hash: string; date: string; subject: string }[];
  branches: GitBranch[];
  remotes: { name: string; url: string }[];
  last: { hash: string; message: string; pushed: boolean } | null;
}
export interface GitCommitDetail {
  hash: string;
  parents: string[];
  author: string;
  date: string;
  message: string;
  files: GitFileSize[];
  branches: string[];
}
export interface GitFileSize {
  path: string;
  /** Null for a binary file. */
  added: number | null;
  deleted: number | null;
}

/* ── GitHub ── */

export interface GhWorkflow {
  id: number;
  name: string;
  path: string;
  state: string;
  url: string;
}
export interface GhInput {
  name: string;
  description: string;
  required: boolean;
  default: string;
  type: string;
  options: string[];
}
export interface GhWorkflowDetail {
  id: number;
  name: string;
  path: string;
  state: string;
  /** Null: it cannot be launched by hand. */
  inputs: GhInput[] | null;
  /** The file is not on this branch. */
  missing: boolean;
}
export interface GhRun {
  id: number;
  number: number;
  attempt: number;
  title: string;
  workflow: string;
  workflowId: number;
  branch: string;
  commit: string;
  event: string;
  status: string;
  conclusion: string | null;
  actor: string | null;
  url: string;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
}
export interface GhStep {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
}
export interface GhJob {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  url: string;
  steps: GhStep[];
}
export interface GhRunDetail extends GhRun {
  jobs: GhJob[];
  artifacts: { id: number; name: string; size: number; expired: boolean }[];
}
/** The text of each step, by its number. GitHub gives it once the job has ended. */
export interface GhJobLog {
  ready: boolean;
  gone?: boolean;
  steps: Record<string, string>;
}
export interface GhComment {
  author: string | null;
  at: string;
  body: string;
  /** "APPROVED", "CHANGES_REQUESTED"… for a review. */
  review: string | null;
}
export interface GhIssue {
  number: number;
  title: string;
  body: string;
  state: string;
  author: string | null;
  url: string;
  createdAt: string;
  updatedAt: string;
  labels: string[];
  comments: GhComment[];
}
export interface GhPull extends GhIssue {
  draft: boolean;
  head: string;
  base: string;
  mergeable: string;
  mergeState: string;
  additions: number;
  deletions: number;
  commits: number;
  files: GitFileSize[];
  checks: { name: string; status: string; conclusion: string | null; url: string | null }[];
}
export interface GhRelease {
  id: number;
  tag: string;
  name: string;
  body: string;
  draft: boolean;
  prerelease: boolean;
  at: string;
  url: string;
  assets: { name: string; size: number; downloads: number; url: string }[];
}
export interface GhRefs {
  main: string;
  branches: string[];
  canPush: boolean;
  private: boolean;
}
