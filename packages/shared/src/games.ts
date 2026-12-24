/** Game servers (Pterodactyl): what the "Jeux" page shows. */

export type GameKind = "minecraft" | "palworld" | "ark" | "valheim" | "terraria" | "rust" | "satisfactory" | "other";
export interface GameRule {
  /** Minutes without anybody before it stops; 0: never. */
  autoStop: number;
  /** Keep a copy of the world each time it stops by itself. */
  backup?: boolean;
  /** Keep a copy of the world before a restart asked here. */
  copyRestart?: boolean;
}
export interface GameServer {
  id: string;
  name: string;
  description: string;
  kind: GameKind;
  state: string;
  /** Milliseconds. */
  uptime: number | null;
  /** Percent of one core. */
  cpu: number | null;
  memory: number | null;
  disk: number | null;
  /** MiB and percent, 0 for no limit. */
  limits: { memory: number; disk: number; cpu: number };
  /** What to type in the game. */
  address: string | null;
  /** null: this game cannot be counted. */
  players: number | null;
  max: number | null;
  names: string[];
  emptySince: string | null;
  rule: GameRule;
  /** What Nocturne is doing with it now. */
  busy: "copying" | "restarting" | null;
  /** Bytes it may take once started: its limit, or its highest so far. */
  needs: number | null;
  /** The link given to friends. */
  link: string | null;
}
export interface GamesState {
  servers: GameServer[];
  host: { total: number; available: number } | null;
  /** The name friends reach this house by, instead of the panel's address. */
  publicHost: string | null;
}
export interface GameBackup {
  id: string;
  name: string;
  bytes: number;
  locked: boolean;
  /** null: being made. */
  ok: boolean | null;
  at: string;
}
export interface GameSample {
  at: string;
  cpu: number;
  /** Bytes. */
  mem: number;
  players: number | null;
}
export interface GameHistory {
  samples: GameSample[];
  /** Minutes with somebody, one entry a day, oldest first. */
  days: { day: string; minutes: number }[];
  people: { name: string; minutes: number; last: string }[];
  /** Mean number of players: 7 days (Monday first) by 24 hours. */
  week: number[][];
  record: { players: number; at: string } | null;
}
export interface GameSetting {
  section: string;
  key: string;
  /** null for a password: whether there is one is all that is said. */
  value: string | null;
  filled: boolean;
}
export interface GameFile {
  path: string;
  settings: GameSetting[];
  /** Changing it makes no sense while the game runs: it writes it again when it stops. */
  stopFirst: boolean;
}
export interface GameLists {
  ops: string[];
  whitelist: string[];
  banned: string[];
  whitelistOn: boolean;
}
export type GameTask = "restart" | "stop" | "start" | "backup" | "command";
export interface GameSchedule {
  id: number;
  name: string;
  active: boolean;
  /** "05:00", or null when the panel's rhythm is not once a day. */
  at: string | null;
  /** "12345", Monday is 1. */
  days: string;
  cron: string;
  tasks: { action: string; payload: string }[];
  next: string | null;
}
/** What a friend sees. */
export interface GamePublic {
  name: string;
  kind: GameKind;
  state: string;
  players: number | null;
  max: number | null;
  address: string | null;
  /** Why it cannot be started now. */
  no: "memory" | "wait" | null;
}
