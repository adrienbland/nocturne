/** The server area: containers, services in Git, power, network, automations, sharing. */

export interface Container {
  name: string;
  image: string;
  state: "running" | "exited" | "paused" | "created" | "restarting" | "dead" | "removing";
  health: "healthy" | "unhealthy" | "starting" | null;
  exitCode: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  restarts: number;
  policy: string;
  memLimit: number | null;
  ports: { host: number; container: string; address: string }[];
  project: string | null;
  service: string | null;
  owner: "portainer" | "compose" | "git" | "game" | "nocturne" | "manual";
  self: boolean;
  chaos: boolean;
}
export type ContainerStats = Record<string, { cpu: number; mem: number; rx: number; tx: number; pids: number }>;
export interface Stack {
  name: string;
  title: string;
  about: string;
  url: string | null;
  note: string | null;
  category: string;
  enabled: boolean;
  missing: string[];
  error: string | null;
  services: { name: string; container: string | null; state: string; health: string | null; sync: "ok" | "drift" | "absent" | "removed" }[];
  state: "synced" | "drift" | "extra" | "off" | "error";
}
export interface StacksState {
  root: string | null;
  repo: { commits: { hash: string; subject: string; date: string }[]; dirty: number; remote: boolean; ahead: number; behind: number } | null;
  stacks: Stack[];
  auto: boolean;
}
export interface Job {
  id: string;
  title: string;
  state: "waiting" | "running" | "done" | "failed";
  log: string;
  startedAt: string;
  endedAt: string | null;
}
export interface Power {
  battery: { level: number | null; status: string; cycles: number | null; health: number | null; limit: number | null; limitWritable: boolean } | null;
  onMains: boolean | null;
  profile: string | null;
  profiles: string[];
}
export interface ListeningPort {
  proto: string;
  port: number;
  reach: "local" | "docker" | "tailscale" | "lan" | "all";
  who: string | null;
  container: boolean;
}
export interface Count {
  name: string;
  count: number;
}
export interface Traffic {
  last: string | null;
  hosts: Count[];
  names: Count[];
  talkers: Count[];
  protocols: Count[];
  alerts: { at: string; title: string; category: string; severity: number; from: string | null; to: string | null; count: number }[];
  /** The last 24 hours; "alerts" counts the serious ones only. */
  hours: { at: string; events: number; alerts: number }[];
}
export interface Honeypot {
  total: number;
  /** Of all of them, not only of the last ones listed. */
  today?: number;
  inside?: number;
  sessions: { id: string; ip: string; at: string; tries: number; inside: boolean; commands: string[]; files: string[] }[];
  ips: Count[];
  users: Count[];
  passwords: Count[];
  commands: Count[];
}
export interface ServerSummary {
  cpu: number | null;
  mem: number;
  temp: number | null;
  containers: { running: number; stopped: number; unhealthy: number };
  disks: { label: string; use: number }[];
  alerts: number;
}
export interface KeyboardLights {
  available: boolean;
  perKey: boolean;
  zones: number;
  kind: "keys" | "zones" | "zones-basic" | null;
  /** The kind was confirmed by the user, not guessed. */
  chosen: boolean;
  reason?: string;
}
export interface SearchHit {
  kind: "contract" | "deadline" | "exam" | "class" | "card" | "mail" | "project" | "task" | "event" | "note" | "container";
  title: string;
  detail: string;
  /** An address in the app; for a note, its path in the vault. */
  link: string;
}

/** Nocturne's own Discord server, as Settings shows it. */
export interface DiscordBotState {
  token: boolean;
  /** False on a copy for development, which never speaks to Discord. */
  live: boolean;
  invite: string | null;
  name: string | null;
  guilds: { id: string; name: string }[];
  guild: string | null;
  line: "off" | "connecting" | "on" | "refused";
  error: string | null;
  channels: { key: string; name: string; topic: string; group: string; mode: "on" | "silent" | "off"; ready: boolean }[];
  commands: { name: string; description: string }[];
}
/** What one noted on the server's pages, the same on every device. */
export interface ServerMarks {
  /** A name given to an address of the network. */
  devices: Record<string, string>;
  /** The open ports one has seen, "tcp:80"; null as long as nothing was noted. */
  doors: string[] | null;
  /** The last event read in the log. */
  readTo: number | null;
  /** What was put aside, and until when. */
  hush: Record<string, number>;
}
