/** The commit tree of a repository, wherever it lives. */

export type GitTreeKind = "local" | "github" | "forgejo";

/** Short keys: there are thousands of them. */
export interface GitTreeCommit {
  /** Hash, 12 characters or more. */
  h: string;
  /** Parents, the first one is the branch it was made on. */
  p: string[];
  /** Index in `authors`. */
  a: number;
  /** Seconds. */
  t: number;
  /** Subject. */
  s: string;
}
export interface GitTreeRef {
  /** "dev", "origin/dev", "v1.2". */
  name: string;
  kind: "branch" | "remote" | "tag";
  h: string;
  /** When only a file is followed: the first commit below `h` that touches it. */
  near?: string;
  /** Its own date, in seconds. */
  t: number;
  /** The remote branch it follows. */
  up?: string;
}
export interface GitTreeStash {
  ref: string;
  h: string;
  /** Whole hash: what an action must name. */
  hash: string;
  subject: string;
}
/** GET /api/forge/tree: the first page also carries what is named. */
export interface GitTreePage {
  /** Changes when anything moves. */
  key: string;
  main: string | null;
  /** Where the work goes on; null for a repository that is not on this machine. */
  head: { branch: string | null; h: string; near?: string } | null;
  refs: GitTreeRef[];
  stashes: GitTreeStash[];
  authors: string[];
  commits: GitTreeCommit[];
  /** Where the next page starts. */
  next: number | null;
  /** Commits in all, on the first page. */
  total: number;
}
export type GitTreeAnswer = GitTreePage | { key: string; same: true } | { key: string; moved: true };

export interface GitTreeCommitDetail {
  hash: string;
  parents: string[];
  author: string;
  date: string;
  /** When somebody else wrote it down. */
  committer?: string;
  committed?: string;
  message: string;
  files: { path: string; added: number | null; deleted: number | null }[];
  count: number;
  branches: string[];
  /** The first tag that holds it. */
  tag: string | null;
}

/** GET /api/git/heatmap: one's own commits of the year, by repository then by day ("2026-02-28"). */
export interface GitCalendar {
  repos: Record<string, Record<string, number>>;
}
/** GET /api/forge/day: one commit of a day of the calendar. */
export interface GitDayCommit {
  repo: string;
  h: string;
  at: string;
  s: string;
}
