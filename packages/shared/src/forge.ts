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
export interface ForgeTask {
  id: string;
  title: string;
  priority: ForgePriority;
  done: boolean;
  doneAt: string | null;
  createdAt: string;
}
export interface ForgeTaskToggle {
  task: ForgeTask;
  rpg: XpChange | null;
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
export interface ForgeProjectDetail {
  agent: boolean;
  project: ForgeProject;
  tasks: ForgeTask[];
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
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  /** What is online now: the previous version while a new one builds, or after it failed. */
  live: { commit: string; port: number; startedAt: string; expiresAt: string } | null;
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
  startedAt: string | null;
  expiresAt: string | null;
  error: string | null;
  password: string | null;
}
export interface ForgeJournalEntry {
  date: string;
  /** Where the note is, from the root. */
  path: string;
  commits: number;
  writtenAt: string;
  projects: { name: string; title: string; commits: { hash: string; branch: string; subject: string; date: string }[]; summary: string | null }[];
}
export interface ForgeJournalSettings {
  enabled: boolean;
  root: string;
  folder: string;
  /** "23:30", local time. */
  time: string;
  excluded: string[];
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
}
export interface ForgeSummary {
  /** The 5 most recent. */
  projects: { name: string; title: string; lastCommitAt: string | null; lastSubject: string | null; dirty: number; ahead: number; openTasks: number }[];
  openTasks: number;
}
