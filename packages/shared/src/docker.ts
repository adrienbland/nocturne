/** Containers in full, services written from the app, and what Docker keeps. */
import type { Container, Job } from "./server.js";

export interface ContainerDetails extends Container {
  id: string;
  created: string;
  imageId: string;
  digest: string | null;
  imageCreated: string | null;
  imageSize: number | null;
  /** Built on this machine: no registry holds it. */
  imageLocal: boolean;
  entrypoint: string[];
  /** Null while the admin mode is closed, like `env`. */
  command: string[] | null;
  user: string | null;
  workdir: string | null;
  healthcheck: string | null;
  healthLog: string | null;
  privileged: boolean;
  mounts: { type: string; source: string; target: string; rw: boolean }[];
  networks: { name: string; ip: string | null; aliases: string[] }[];
  networkMode: string;
  limits: { memory: number | null; cpus: number | null; pids: number | null };
  machine: { memory: number; cpus: number };
  /** `value` is null for what looks like a secret. */
  env: { key: string; value: string | null }[] | null;
  /** Where its definition lives. `stack`: the folder in the stacks repository. */
  home: { dir: string | null; files: string[]; stack: string | null };
  can: { limits: boolean; remove: boolean; update: boolean };
}
export type RestartPolicy = "no" | "always" | "unless-stopped" | "on-failure";
export interface LogLines {
  lines: { at: string; text: string }[];
}
export interface ContainerUsage {
  /** Seconds covered by each point. */
  step: number;
  from: number;
  to: number;
  /** `cpu` is a share of one core. */
  points: { at: number; cpu: number | null; mem: number }[];
}
/** For each container, those it needs. */
export type ContainerLinks = Record<string, { name: string; how: "tied" | "compose" | "settings" }[]>;

export interface BulkRun {
  action: "start" | "stop" | "restart";
  startedAt: string;
  endedAt: string | null;
  items: { name: string; state: "waiting" | "running" | "done" | "failed"; error: string | null }[];
}

export interface ImageUpdate {
  container: string;
  owner: Container["owner"];
  /** The folder of its service in Git. */
  stack: string | null;
  image: string;
  /** "new": the same tag holds a more recent image. Null: never asked. */
  state: "new" | "ok" | "local" | "fixed" | "unknown" | null;
  /** A higher version of the same tag. */
  newer: string | null;
  error: string | null;
  checkedAt: string | null;
  /** It can be updated from here. */
  can: boolean;
}
export interface ImageUpdates {
  items: ImageUpdate[];
  checking: { done: number; total: number } | null;
  checkedAt: string | null;
}

export interface DockerImage {
  id: string;
  repo: string | null;
  tags: string[];
  size: number;
  /** What removing it alone gives back; null while it is being measured. */
  own: number | null;
  created: string | null;
  local: boolean | null;
  usedBy: string[];
}
export interface DockerVolume {
  name: string;
  driver: string;
  created: string | null;
  project: string | null;
  anonymous: boolean;
  size: number | null;
  usedBy: string[];
}
export interface DockerNetwork {
  id: string;
  name: string;
  driver: string;
  created: string | null;
  project: string | null;
  builtin: boolean;
  usedBy: string[];
}
export interface DockerStorage {
  images: DockerImage[];
  volumes: DockerVolume[];
  networks: DockerNetwork[];
  sizesAt: string | null;
  measuring: boolean;
}
export interface StorageRemoval {
  removed: string[];
  failed: { id: string; error: string }[];
}

export interface ServiceMeta {
  title: string;
  category: string;
  about: string;
  url: string;
  note: string;
}
export interface ServiceFiles {
  name: string;
  compose: string;
  /** Mark of the version read: a save on another one is refused. */
  base: string;
  env: { key: string; set: boolean }[];
  meta: ServiceMeta;
  enabled: boolean;
  /** Other files of its folder, not edited here. */
  others: string[];
  volumes: string[];
}
export interface ServiceDraft {
  compose: string;
  /** Left out: .env does not change. */
  env?: string;
  meta?: ServiceMeta;
  base?: string;
  message?: string;
  apply?: boolean;
}
export type CheckCode =
  | "project" | "clash" | "empty" | "container" | "port" | "portHost"
  | "open" | "latest" | "privileged" | "hostnet" | "socket" | "bigmount" | "norestart" | "unset";
export interface ServiceCheck {
  ok: boolean;
  /** What Compose said of an invalid file. */
  error: string | null;
  problems: { code: CheckCode; vars: Record<string, string | number> }[];
  warnings: { code: CheckCode; vars: Record<string, string | number> }[];
  diff: string;
  /** Names only. */
  env: { added: string[]; changed: string[]; removed: string[] };
}
export interface ServiceSaved {
  name: string;
  commit: string | null;
  job: Job | null;
  /** Saved, but the launch asked for with it was refused. */
  launchError?: string;
}
export interface ServiceCommit {
  hash: string;
  subject: string;
  date: string;
  author: string;
}
export interface ServiceVersion {
  hash: string;
  compose: string | null;
  meta: Partial<ServiceMeta> | null;
  diff: string;
}
export interface ServiceTemplate {
  id: string;
  title: string;
  category: string;
  port: number;
  compose: string;
  env: string;
}
