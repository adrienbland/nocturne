/** The vault as a sky (services/constellation.ts, pages/Constellation.tsx). */

/** Where a note stands: nothing said, to revise, under way, mastered (or finished). */
export type StarState = 0 | 1 | 2 | 3;

/**
 * One note, as a row (the graph is sent whole, so names of fields would weigh more than the notes):
 * [name, folder, title or 0 when it is the name, state, hub, status, type, born, modified, words, tags].
 * `folder`, `status`, `type` and `tags` are indexes in the tables of the graph (-1: none); dates are in seconds.
 */
export type StarRow = [name: string, folder: number, title: string | 0, state: StarState, hub: 0 | 1, status: number, type: number, born: number, modified: number, words: number, tags: number[]];

export interface ConstellationGraph {
  /** False: no vault is set on this server. */
  configured: boolean;
  /** For `obsidian://` addresses. */
  vaultName: string | null;
  /** Changes when a note does. */
  version: string;
  folders: string[];
  tags: string[];
  statuses: string[];
  types: string[];
  stars: StarRow[];
  /** from, to, from, to… (indexes in `stars`), each pair once per direction written. */
  links: number[];
  /** Links that lead nowhere: what was written, and the notes that wrote it. */
  broken: [target: string, from: number[]][];
  /** Hubs left behind: the hub, and how many of its notes changed since it did. */
  stale: [hub: number, changed: number][];
  /** Notes left out: too many of them. */
  skipped: number;
  /** What the last look at the folder took, in milliseconds, and how many notes were read again. */
  took: number;
  read: number;
}

export type LayerKind = "repo" | "boss" | "deadline" | "service";
export interface LayerItem {
  kind: LayerKind;
  id: string;
  name: string;
  detail: string;
  /** good: it runs, it is healthy; warn: close or failing; off: stopped, paused; done: over. */
  state: "good" | "warn" | "off" | "done";
  /** Bosses: hit points left, 0 to 1. */
  hp?: number;
  at?: string;
  /** Its page in the app. */
  link: string;
  /** Paths of the notes that name it, the closest first. */
  notes: string[];
}
export interface ConstellationLayers {
  items: LayerItem[];
  /** The host agent did not answer: no services. */
  noAgent: boolean;
}

export interface StarLink {
  path: string;
  title: string;
  state: StarState;
  hub: boolean;
}
export interface StarNear extends StarLink {
  /** Steps from the note asked for (0 is itself). */
  depth: number;
  degree: number;
  modified: number;
}
export interface StarDetail extends StarLink {
  name: string;
  excerpt: string;
  tags: string[];
  aliases: string[];
  headings: string[];
  status: string | null;
  type: string | null;
  born: string;
  modified: string;
  words: number;
  /** Links written in the note, links written elsewhere to it, links that lead nowhere. */
  out: StarLink[];
  in: StarLink[];
  broken: string[];
  /** The course unit it belongs to, with its revision. */
  unit: { id: string; label: string; title: string } | null;
  vaultName: string | null;
  /** The notes around it, up to `depth` steps, and their links (pairs of indexes in `notes`). */
  near: { notes: StarNear[]; links: number[]; more: number };
}
