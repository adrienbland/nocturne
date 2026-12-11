// ============================================================================
// Nocturne Shared Domain Contracts (Server <-> Web <-> Desktop)
// ============================================================================

export type RpgStat = "arcana" | "forge" | "dominion" | "vitality";

export type RpgRank =
  | "Neophyte"
  | "Watcher"
  | "Archivist"
  | "Nightblade"
  | "Sovereign";

export interface RpgProfile {
  rank: RpgRank;
  level: number;
  essence: number;
  nextLevelEssence: number;
  streakDays: number;
  stats: Record<RpgStat, number>;
}

export interface DailyContract {
  id: string;
  priority: 1 | 2 | 3 | 4 | 5;
  title: string;
  stat: RpgStat;
  completed: boolean;
  linkedNote?: string;
  createdAt: string;
  completedAt?: string;
  /** Local days since creation (0 = created today). Shown as a "J+N" badge when > 0 and open. */
  ageDays: number;
}

export type DeadlineUrgency = "safe" | "warning" | "critical" | "overdue";

export interface DeadlineItem {
  id: string;
  title: string;
  category: "academic" | "project" | "renewal" | "personal";
  dueAt: string;
  urgency?: DeadlineUrgency;
  url?: string;
  linkedNote?: string;
  completed: boolean;
}

export interface HabitItem {
  id: string;
  name: string;
  stat: RpgStat;
  /** Local dates (YYYY-MM-DD) completed within the last 7 days, oldest first. */
  completedDates: string[];
  /** Consecutive local days completed, ending today (or yesterday if today is not done yet). */
  streak: number;
}

export interface RpgEvent {
  id: string;
  stat: RpgStat;
  deltaXp: number;
  source: string;
  label: string;
  localDate: string;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  minutes: number;
  stat: RpgStat;
  contractId?: string;
  startedAt: string;
  endsAt: string;
  status: "running" | "completed" | "cancelled";
}

export type DayBlockKind = "school" | "work" | "focus" | "personal";

export interface DayBlock {
  id: string;
  /** "HH:MM" local time */
  start: string;
  end: string;
  title: string;
  kind: DayBlockKind;
  /** 0 = Sunday … 6 = Saturday when the block repeats weekly; absent for a one-off block. */
  weekday?: number;
  /** YYYY-MM-DD for a one-off block. */
  date?: string;
}

export interface Scratchpad {
  content: string;
  updatedAt: string | null;
}

/** GET /api/today — everything the home screen needs in one call. */
export interface TodaySummary {
  date: string;
  profile: RpgProfile;
  contracts: DailyContract[];
  deadlines: DeadlineItem[];
  bosses: BossFight[];
  habits: HabitItem[];
  dayBlocks: DayBlock[];
  focus: { active: FocusSession | null; minutesToday: number; sessionsToday: number };
}

/** Result attached to any action that changed XP (null when nothing changed). */
export interface XpChange {
  profile: RpgProfile;
  deltaXp: number;
  leveledUp: boolean;
  previousRank: RpgRank;
  newRank: RpgRank;
}

export interface BossFight {
  id: string;
  title: string;
  maxHp: number;
  currentHp: number;
  stat: RpgStat;
  dueAt?: string;
  defeated: boolean;
  /** Not defeated and due within 3 days (or overdue). */
  enraged?: boolean;
  subtasks: Array<{ id: string; title: string; damage: number; done: boolean }>;
}

export interface VaultGraphNode {
  id: string;
  label: string;
  kind: "note" | "hub" | "repo" | "service" | "boss";
  status?: "active" | "review" | "mastered" | "orphan";
  folder?: string;
  tags: string[];
}

export interface VaultGraphEdge {
  source: string;
  target: string;
  kind: "wikilink" | "tag" | "project" | "service";
}

export interface GitRepoSummary {
  name: string;
  branch: string;
  dirtyCount: number;
  ahead: number;
  behind: number;
  lastCommitHash: string;
  lastCommitMessage: string;
  lastCommitDate: string;
}

export interface PortalApp {
  id: string;
  name: string;
  category: "creations" | "homelab" | "remote";
  url: string;
  embedMode: "iframe" | "webview" | "external";
  healthUrl?: string;
}
