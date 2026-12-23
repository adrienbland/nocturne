import type {
  BossFight,
  BudgetEnvelopes,
  BudgetSummary,
  Container,
  DailyContract,
  ExamItem,
  FocusSession,
  ForgeCi,
  ForgePreviews,
  ForgeProjects,
  HabitItem,
  Honeypot,
  LabRecords,
  LabSummary,
  LearnSummary,
  LibraryOverview,
  RpgProfile,
  RpgRank,
  RpgStat,
  ServerSummary,
} from "@nocturne/shared";
import type { RoomId } from "./world";

/**
 * What the citadel knows, taken from the app and never made up. A room is `open` when its area has
 * something to show, `bare` when it works but holds nothing yet, `sealed` when it is not set up,
 * `mute` when the answer has not come (or came back as an error): a mute room is drawn dark.
 */
export type RoomState = "open" | "bare" | "sealed" | "mute";

export interface Shelf {
  id: string;
  label: string;
  title: string;
  group: number | null;
  /** Files and notes. */
  weight: number;
  done: boolean;
  /** Best quiz score, 0 to 1. */
  score: number | null;
}
export interface Plant {
  id: string;
  name: string;
  stat: RpgStat;
  streak: number;
  today: boolean;
  /** Done days among the last seven. */
  week: number;
  /** 0 fresh, 1 dead: how long it has been left. */
  dry: number;
}
export interface Lamp {
  name: string;
  on: boolean;
  bad: boolean;
}
export interface Blade {
  name: string;
  dirty: number;
  ahead: number;
}
export interface Chest {
  name: string;
  /** Left over what was planned, 0 to 1. */
  part: number;
  over: boolean;
}
export interface Foe {
  id: string;
  title: string;
  /** 0 to 1. */
  hp: number;
  left: number;
  stat: RpgStat;
  enraged: boolean;
}

export interface Citadel {
  rank: RpgRank;
  level: number;
  streak: number;
  hall: { state: RoomState; open: number; done: number; focus: { ends: number; minutes: number } | null };
  library: { state: RoomState; shelves: Shelf[]; due: number; inbox: number; exam: { title: string; at: string; days: number } | null; exams: number };
  forge: { state: RoomState; blades: Blade[]; commits: number; busy: { what: "build" | "run"; name: string } | null; broken: string | null; tasks: number };
  tower: { state: RoomState; lamps: Lamp[]; temp: number | null; /** 0 to 1, like the memory. */ cpu: number | null; mem: number | null; alerts: number; down: string[] };
  treasury: { state: RoomState; chests: Chest[]; attention: number; days: number | null; purse: number | null; perDay: number | null };
  garden: { state: RoomState; plants: Plant[] };
  laboratory: { state: RoomState; brains: number; training: { name: string; progress: number } | null; records: number };
  scriptorium: { state: RoomState; languages: { name: string; due: number; done: boolean }[]; wpm: number | null; runs: number };
  crypt: { state: RoomState; foe: Foe | null; others: number; slain: { id: string; title: string; stat: RpgStat }[]; relics: string[] };
  dungeon: { state: RoomState; total: number; today: number; inside: number; last: string | null };
  roof: { state: RoomState };
}

/** An answer of the app: what came, or why nothing did. */
export interface Answer<T> {
  data?: T | null;
  /** The area is not set up on this server (503 "no agent", 404). */
  absent?: boolean;
  failed?: boolean;
}
export interface Answers {
  profile: Answer<RpgProfile>;
  contracts: Answer<DailyContract[]>;
  focus: Answer<FocusSession>;
  library: Answer<LibraryOverview>;
  mastery: Answer<{ units: Record<string, { bestScore?: number | null }> }>;
  due: Answer<{ totalDue: number }>;
  exams: Answer<ExamItem[]>;
  forge: Answer<ForgeProjects>;
  previews: Answer<ForgePreviews>;
  ci: Answer<Record<string, ForgeCi | null>>;
  server: Answer<ServerSummary>;
  containers: Answer<Container[]>;
  budget: Answer<BudgetSummary>;
  envelopes: Answer<BudgetEnvelopes>;
  categories: Answer<{ id: string; name: string }[]>;
  habits: Answer<HabitItem[]>;
  lab: Answer<LabSummary>;
  records: Answer<LabRecords>;
  learn: Answer<LearnSummary>;
  bosses: Answer<BossFight[]>;
  pot: Answer<{ honeypot: Honeypot | null }>;
  /** The relics found, the last one first. */
  relics: string[];
}

const DAY = 86_400_000;
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** A day without an hour is a day here, not in Greenwich. */
const local = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
const daysTo = (iso: string, now: number) => Math.round((local(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY);

/** One is still in an exam that has begun; without an hour, it lasts the day. */
const over = (e: ExamItem, now: number) => (e.startsAt.length === 10 ? daysTo(e.startsAt, now) < 0 : Date.parse(e.startsAt) + (e.durationMin ?? 240) * 60_000 < now);

/** `open` with something inside, `bare` without; sealed and mute as the answer says. */
function stateOf(a: Answer<unknown>, full: boolean, ready = true): RoomState {
  if (a.absent) return "sealed";
  if (a.data === undefined) return "mute";
  if (!ready) return "sealed";
  return full ? "open" : "bare";
}

/** Game servers are named after their identifier and are off most of the time, by design. */
const GAME = /^[0-9a-f]{8}-[0-9a-f]{4}-/;

export function plantOf(h: HabitItem, now: number): Plant {
  const today = h.completedDates.includes(dayOf(new Date(now)));
  const week = new Set(h.completedDates).size;
  // Nothing for two days and it bends; a week without water and it is dead.
  // Never watered: it counts from the day it was sown.
  const last = [...h.completedDates].sort().at(-1) ?? h.createdOn;
  const since = last ? Math.max(0, daysTo(`${last}T12:00:00`, now) * -1) : 8;
  return { id: h.id, name: h.name, stat: h.stat, streak: h.streak, today, week, dry: h.streak > 0 ? 0 : Math.min(1, Math.max(0, (since - 1) / 6)) };
}

export function citadelOf(a: Answers, now = Date.now()): Citadel {
  const today = dayOf(new Date(now));
  const contracts = a.contracts.data ?? [];
  const lib = a.library.data;
  const units = lib?.groups.flatMap((g) => g.units).filter((u) => u.fileCount + u.noteCount > 0 || u.number !== null) ?? [];
  const next = (a.exams.data ?? []).filter((e) => !over(e, now)).sort((x, y) => x.startsAt.localeCompare(y.startsAt));
  const due = a.due.data?.totalDue ?? 0;
  const libFull = units.length > 0 || due > 0 || next.length > 0;

  const projects = (a.forge.data?.projects ?? []).filter((p) => !p.hidden && p.repo);
  const building = a.previews.data?.items.find((p) => p.state === "building" || p.state === "queued");
  const running = Object.entries(a.ci.data ?? {}).find(([, c]) => c && ["in_progress", "queued", "waiting", "pending"].includes(c.status));
  const failed = Object.entries(a.ci.data ?? {}).find(([, c]) => c?.conclusion === "failure");

  const lamps = (a.containers.data ?? []).filter((c) => !GAME.test(c.name)).map((c) => ({ name: c.name, on: c.state === "running", bad: c.health === "unhealthy" || c.state === "restarting" || c.state === "dead" || (c.state === "exited" && !!c.exitCode && c.exitCode !== 143 && c.exitCode !== 137 && c.policy !== "no") }));
  const down = lamps.filter((l) => l.bad).map((l) => l.name);

  const names = new Map((a.categories.data ?? []).map((c) => [c.id, c.name]));
  const chests = (a.envelopes.data?.items ?? []).map((e) => {
    const all = Math.max(1, e.amount + e.carried + e.moved);
    return { name: names.get(e.categoryId) ?? "", part: Math.min(1, Math.max(0, e.left / all)), over: e.left < 0 };
  });
  const purse = a.budget.data ?? null;

  const learn = a.learn.data;
  const typed = learn?.typing.bestWpm ?? null;

  const bosses = a.bosses.data ?? [];
  const foes = bosses.filter((b) => !b.defeated).sort((x, y) => Number(!!y.enraged) - Number(!!x.enraged) || (x.dueAt ?? "9").localeCompare(y.dueAt ?? "9"));
  const foe = foes[0];
  const slain = bosses.filter((b) => b.defeated).map((b) => ({ id: b.id, title: b.title, stat: b.stat }));

  const pot = a.pot.data?.honeypot;
  const records = a.records.data?.best.length ?? 0;
  const lab = a.lab.data;
  return {
    rank: a.profile.data?.rank ?? "Neophyte",
    level: a.profile.data?.level ?? 1,
    streak: a.profile.data?.streakDays ?? 0,
    hall: {
      state: stateOf(a.contracts, contracts.length > 0),
      open: contracts.filter((c) => !c.completed).length,
      done: contracts.filter((c) => c.completed).length,
      focus: a.focus.data && Date.parse(a.focus.data.endsAt) > now ? { ends: Date.parse(a.focus.data.endsAt), minutes: a.focus.data.minutes } : null,
    },
    library: {
      state: stateOf(a.library, libFull, libFull || !!lib?.configured.courses || !!lib?.configured.vault),
      shelves: units.map((u) => ({ id: u.id, label: u.label, title: u.title, group: u.group, weight: u.fileCount + u.noteCount, done: !!u.status && /termin|done|fini|ma[iî]tris/i.test(u.status), score: a.mastery.data?.units[u.id]?.bestScore ?? null })),
      due,
      inbox: lib?.inboxCount ?? 0,
      exam: next[0] ? { title: next[0].title, at: next[0].startsAt, days: daysTo(next[0].startsAt, now) } : null,
      exams: next.length,
    },
    forge: {
      state: stateOf(a.forge, projects.length > 0, a.forge.data?.agent !== false || projects.length > 0),
      blades: projects.map((p) => ({ name: p.title || p.name, dirty: p.repo!.dirty, ahead: p.repo!.ahead })).sort((x, y) => y.dirty - x.dirty),
      commits: projects.reduce((n, p) => n + (p.repo!.activity[today] ?? 0), 0),
      busy: building ? { what: "build", name: building.repo } : running ? { what: "run", name: running[0] } : null,
      broken: failed?.[0] ?? null,
      tasks: projects.reduce((n, p) => n + p.openTasks, 0),
    },
    tower: {
      state: stateOf(a.server.data ? a.server : a.containers.data ? a.containers : a.server, lamps.length > 0 || !!a.server.data),
      lamps,
      temp: a.server.data?.temp ?? null,
      cpu: a.server.data?.cpu ?? null,
      mem: a.server.data?.mem ?? null,
      alerts: a.server.data?.alerts ?? 0,
      down,
    },
    treasury: {
      state: a.budget.data === null && !chests.length ? "sealed" : stateOf(a.budget, true),
      chests,
      attention: purse?.attention.length ?? 0,
      days: purse?.daysLeft ?? null,
      purse: purse?.remaining ?? null,
      perDay: purse?.perDay ?? null,
    },
    garden: { state: stateOf(a.habits, !!a.habits.data?.length), plants: (a.habits.data ?? []).map((h) => plantOf(h, now)) },
    laboratory: { state: stateOf(a.lab, !!lab?.brains || !!lab?.training || records > 0), brains: lab?.brains ?? 0, training: lab?.training ?? null, records },
    scriptorium: { state: stateOf(a.learn, !!learn?.languages.length || typed !== null), languages: (learn?.languages ?? []).map((l) => ({ name: l.name, due: l.due, done: l.doneToday })), wpm: typed, runs: learn?.typing.runsToday ?? 0 },
    crypt: {
      state: stateOf(a.bosses, bosses.length > 0 || a.relics.length > 0),
      foe: foe ? { id: foe.id, title: foe.title, hp: foe.maxHp ? foe.currentHp / foe.maxHp : 1, left: foe.subtasks.filter((s) => !s.done).length, stat: foe.stat, enraged: !!foe.enraged } : null,
      others: Math.max(0, foes.length - 1),
      slain,
      relics: a.relics,
    },
    dungeon: {
      state: a.pot.absent || a.pot.data?.honeypot === null ? "sealed" : stateOf(a.pot, !!pot?.total),
      total: pot?.total ?? 0,
      today: pot?.today ?? pot?.sessions.filter((s) => dayOf(new Date(s.at)) === today).length ?? 0,
      inside: pot?.inside ?? pot?.sessions.filter((s) => s.inside).length ?? 0,
      last: pot?.sessions[0]?.ip ?? null,
    },
    roof: { state: "open" },
  };
}

export const roomState = (c: Citadel, id: RoomId): RoomState => c[id].state;
