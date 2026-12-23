/** The machine over time, availability of the apps, S3 storage, backups. */

export interface HostHistory {
  points: { at: string; cpu: number | null; mem: number | null; gpu: number | null; cpuTemp: number | null; gpuTemp: number | null }[];
  /** One value a day; `fullIn`: days until it is full at this pace, null when it is not filling up. */
  disks: { label: string; days: { date: string; use: number }[]; fullIn: number | null }[];
  battery: { date: string; health: number; cycles: number | null }[];
}
export interface PortalUptime {
  id: string;
  /** Share of the checks that got an answer, over thirty days. */
  share: number | null;
  /** Usual answer time, in ms. */
  median: number | null;
  days: { date: string; ok: number | null }[];
}
export interface Bucket {
  id: string;
  name: string;
  createdAt: string;
  objects: number;
  bytes: number;
  maxBytes: number | null;
  keys: { id: string; name: string; write: boolean }[];
  /** Holds Nocturne's own backups: not removable here. */
  backups: boolean;
}
export interface Storage {
  up: boolean;
  endpoint: { address: string; port: number; region: string } | null;
  buckets: Bucket[];
}
export interface NewBucket {
  name: string;
  accessKeyId: string;
  /** Shown once. */
  secretAccessKey: string;
}
export interface BackupItem {
  id: string;
  kind: "volume" | "folder";
  name: string;
  /** Where it is inside a snapshot. */
  path: string;
  containers: string[];
}
export interface Snapshot {
  id: string;
  at: string;
  path: string;
  bytes: number | null;
  /** What this copy really added to the storage. */
  added: number | null;
  files: number | null;
}
export interface BackupSettings {
  on: boolean;
  at: string;
  items: { id: string; pause: boolean }[];
  keep: { daily: number; weekly: number; monthly: number };
}
export interface BackupsState {
  ready: boolean;
  items: BackupItem[];
  restoreDir: string;
  settings: BackupSettings;
  running: string | null;
  last: { at: string; ok: boolean; log: string } | null;
}
export interface SnapshotFolder {
  path: string;
  root: string;
  entries: { name: string; path: string; dir: boolean; size: number | null; at: string }[];
}
