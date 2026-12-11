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

export interface BossFight {
  id: string;
  title: string;
  maxHp: number;
  currentHp: number;
  stat: RpgStat;
  dueAt?: string;
  defeated: boolean;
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
