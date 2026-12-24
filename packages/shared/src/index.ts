// ============================================================================
// Nocturne Shared Domain Contracts (Server <-> Web <-> Desktop)
// ============================================================================

export type RpgStat = "arcana" | "forge" | "dominion" | "vitality";

export type RpgRank = "Neophyte" | "Watcher" | "Archivist" | "Nightblade" | "Sovereign";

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
  /** Course unit this deliverable belongs to ("b2-u7"). */
  unitId?: string;
}

export interface HabitItem {
  id: string;
  name: string;
  stat: RpgStat;
  /** Local dates (YYYY-MM-DD) completed within the last 7 days, oldest first. */
  completedDates: string[];
  /** Local day it was created. */
  createdOn: string;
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

/** What the essence was made of, day by day (GET /api/rpg/chronicle). */
export interface RpgChronicle {
  /** Oldest first; a day without any is not there. */
  days: { date: string; stats: Partial<Record<RpgStat, number>> }[];
  best: { date: string; total: number } | null;
  /** Days in a row: the longest ever, and the one under way. */
  longest: number;
  streak: number;
  /** The first day of all. */
  since: string | null;
  /** The last ninety days, the most generous first. */
  sources: { stat: RpgStat; source: string; label: string; n: number; total: number }[];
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
  /** Where it happens (a timetable room). */
  place?: string;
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

/** What the days before held, one entry a day that has something (GET /api/today/days). */
export interface DaysLog {
  /** First day asked, YYYY-MM-DD. */
  from: string;
  /** Contracts kept per day. */
  contracts: Record<string, number>;
  /** Days each active habit was kept, oldest first. */
  habits: Record<string, string[]>;
  /** Minutes of focus per day. */
  focus: Record<string, number>;
}

/** Result attached to any action that changed XP (null when nothing changed). */
export interface XpChange {
  profile: RpgProfile;
  deltaXp: number;
  leveledUp: boolean;
  previousRank: RpgRank;
  newRank: RpgRank;
  /** Which stat it went to. */
  stat?: RpgStat;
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

// ── Course library ──────────────────────────────────────────────
export type LibraryRoot = "courses" | "vault" | "inbox";
export type LibraryFileKind =
  "subject" | "aller" | "return" | "workshop" | "past_exam" | "slides" | "document" | "notebook" | "image" | "code" | "data" | "archive" | "other";
export type PreviewMode = "pdf" | "office" | "image" | "notebook" | "markdown" | "html" | "text" | "none";

export interface LibraryFile {
  root: LibraryRoot;
  path: string; // relative to its root, forward slashes
  name: string;
  ext: string;
  size: number;
  mtime: string;
  kind: LibraryFileKind;
  preview: PreviewMode;
}

export interface LibraryNote {
  path: string; // relative to the vault root
  title: string;
  type: string | null;
  status: string | null;
  mtime: string;
  created: string | null; // frontmatter date_creation / date
}

export interface LibraryLink {
  id: string;
  url: string;
  label: string;
  sourcePath: string | null;
  createdAt: string;
}

export interface LibrarySuggestion {
  group: number | null;
  unit: number | null;
  unitId: string | null;
  kind: LibraryFileKind;
  confidence: "high" | "medium" | "low";
  reason: "name" | "text" | "keywords" | "none";
}

export interface InboxItem {
  id: string;
  name: string;
  size: number;
  createdAt: string;
  preview: PreviewMode;
  excerpt: string;
  links: { url: string; label: string }[];
  suggestion: LibrarySuggestion | null;
}

export interface LibraryRecentFile {
  unitId: string;
  unitLabel: string;
  unitTitle: string;
  name: string;
  root: LibraryRoot;
  path: string;
  preview: PreviewMode;
  mtime: string;
}

export interface LibraryUnitSummary {
  id: string; // "b2-u7" ; "b2-general" ; "nogroup-general"
  group: number | null;
  number: number | null;
  label: string; // "Prosit 7"
  title: string; // "Automatisation PowerShell et Maintenance Linux"
  fileCount: number;
  noteCount: number;
  hasSubject: boolean;
  hasReturn: boolean;
  status: string | null;
  updatedAt: string | null;
  /** Aller / retour dates (overview only; the unit detail has `dates`). */
  startsOn?: string | null;
  endsOn?: string | null;
}

export interface LibraryUnit extends LibraryUnitSummary {
  groupTitle: string;
  notes: LibraryNote[];
  files: LibraryFile[];
  links: LibraryLink[];
  folder: string | null; // where new files for this unit are stored, relative to the courses root
  dates: UnitDates;
  deadlines: DeadlineItem[];
  exams: Pick<ExamItem, "id" | "title" | "kind" | "startsAt">[];
}

export interface UnitDates {
  startsOn: string | null; // YYYY-MM-DD, "aller"
  endsOn: string | null; // YYYY-MM-DD, "retour"
}

// ── Exams & timeline ────────────────────────────────────────────
export type ExamKind = "exam" | "cctl" | "oral" | "project" | "other";

export interface ExamItem {
  id: string;
  title: string;
  kind: ExamKind;
  startsAt: string; // ISO
  durationMin: number | null;
  room: string | null;
  notes: string | null;
  group: number | null;
  unitIds: string[];
  bossId: string | null;
  boss: { currentHp: number; maxHp: number; defeated: boolean } | null;
}

export interface ConvocationParse {
  title: string | null;
  kind: ExamKind;
  startsAt: string | null;
  durationMin: number | null;
  room: string | null;
  group: number | null;
  found: string[]; // which fields were recognised
  items?: string[]; // papers listed in the notice
}

export type MailItemStatus = "created" | "pending" | "duplicate" | "past" | "dismissed";

export interface MailItem {
  id: string;
  receivedAt: string;
  from: string;
  subject: string;
  excerpt: string;
  parsed: ConvocationParse;
  status: MailItemStatus;
  /** Why it was not created automatically: "incomplete", "change" (cancel / reschedule), "duplicate", "past". */
  reason: string | null;
  examId: string | null;
}

export interface MailStatus {
  configured: boolean;
  account: string | null; // masked
  folder: string;
  pollMinutes: number;
  lastRunAt: string | null;
  lastError: string | null;
  running: boolean;
  pending: number;
  notify: boolean; // a Discord webhook is set
}

export interface MailSyncResult {
  checked: number;
  created: number;
  pending: number;
  error: string | null;
}

export type TimelineKind = "exam" | "deadline" | "unit" | "boss";

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  title: string;
  subtitle: string | null;
  start: string; // ISO or YYYY-MM-DD
  end: string | null;
  done: boolean;
  group: number | null;
  unitId: string | null;
  href: string;
  meta: string | null; // room, category…
}

export interface LibraryGroup {
  number: number | null;
  label: string; // "Bloc 2"
  title: string;
  notes: LibraryNote[];
  units: LibraryUnitSummary[];
}

export interface LibraryOverview {
  configured: { courses: boolean; vault: boolean };
  vaultName: string | null; // for obsidian:// links
  groups: LibraryGroup[];
  scannedAt: string;
  fileCount: number;
  noteCount: number;
  recent: LibraryRecentFile[];
  inboxCount: number;
  unitWord: string; // most common unit word in the library ("Prosit")
}

export interface LibrarySearchHit {
  unitId: string;
  unitLabel: string;
  kind: "unit" | "file" | "note";
  title: string;
  root?: LibraryRoot;
  path?: string;
  preview?: PreviewMode;
}

// One file per area of the hub
export * from "./budget.js";
export * from "./forge.js";
export * from "./git-tree.js";
export * from "./learn.js";
export * from "./lang.js";
export * from "./lab.js";
export * from "./models.js";
export * from "./server.js";
export * from "./docker.js";
export * from "./watch.js";
export * from "./constellation.js";
export * from "./realm.js";
export * from "./lights.js";
export * from "./games.js";
export * from "./logos.js";
export * from "./arcade.js";
