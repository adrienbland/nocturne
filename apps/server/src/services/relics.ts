import type Database from "better-sqlite3";
import type { NightStats, Relic, RelicRarity, Reliquary, RpgStat, SecretTold, ThemeId, ThemeState } from "@nocturne/shared";
import { daysBetween, localDate } from "../lib/time.js";
import { Budget } from "./budget.js";
import type { EventBus, HubEvent } from "./events.js";
import { getRpgProfile } from "./rpg.service.js";
import { studyStats } from "./study.js";

/**
 * Relics: objects given once, for good, by what was really done. Each rule reads the data of its
 * area; a pass compares them all and gives what is due. A relic is never taken back.
 */

/* ── Secrets ─────────────────────────────────────────────────────── */

/** Secrets of the citadel (pages/Sanctuary.tsx). A new one is one more line here. */
const SANCTUARY: readonly string[] = ["passage", "painting", "bell", "sleeper", "cat", "grave", "moonwell"].map((x) => `sanctuary.${x}`);

/** Every secret a page may tell; any other id is refused. */
export const SECRETS: readonly string[] = [
  // Words said to the palette
  ...["bloodmoon", "dracula", "gambit", "bat", "coffin", "candle", "mirror", "ash", "howl", "eclipse"].map((x) => `cmd.${x}`),
  // Words typed outside any field
  ...["nosferatu", "garlic", "moon", "rose", "memento", "lanterns", "shadows", "mate"].map((x) => `word.${x}`),
  // What a hand draws, holds or shakes
  ...["enso", "breath", "shake"].map((x) => `gesture.${x}`),
  // An hour, the sky, the machine
  "hour.wolf",
  "hour.leet",
  "sky.moonrise",
  "state.heat",
  "gate.moonless",
  // Days that matter
  ...["christmas", "newyear", "halloween", "friday13", "fullmoon", "birthday", "leap", "solstice", "walpurgis", "dracula", "equinox", "perseids", "eclipse", "pi"].map((x) => `day.${x}`),
  "konami",
  "midnight",
  "lost",
  "console",
  ...SANCTUARY,
];
const KNOWN = new Set(SECRETS);

/* ── The moon ────────────────────────────────────────────────────── */

const SYNODIC = 29.530588853;
/** 0 new, 4 full: one of the eight phases, like the page's own moon (web lib/moon.ts). */
export const phaseOf = (ms: number) => Math.round((((((ms - Date.UTC(2000, 0, 6, 18, 14)) / 86_400_000) % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC * 8) % 8;

/* ── What is true ────────────────────────────────────────────────── */

/** Longest run of days in a row. */
export function longestRun(days: string[]): { days: number; from: string; to: string } | null {
  const list = [...new Set(days)].sort();
  let best: { days: number; from: string; to: string } | null = null;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (i && daysBetween(list[i - 1]!, list[i]!) !== 1) from = i;
    if (!best || i - from + 1 > best.days) best = { days: i - from + 1, from: list[from]!, to: list[i]! };
  }
  return best;
}

/** Reads each fact once, and only if a rule asks for it. */
function facts(db: Database.Database, now: Date) {
  const kept = new Map<string, unknown>();
  const once = <T>(key: string, make: () => T): T => {
    if (!kept.has(key)) kept.set(key, make());
    return kept.get(key) as T;
  };
  /** A table of an area that is not there yet counts for nothing. */
  const n = (sql: string, ...args: unknown[]) =>
    once(`${sql}|${args.join()}`, () => {
      try {
        return Number((db.prepare(sql).get(...args) as { n: number | null } | undefined)?.n ?? 0);
      } catch {
        return 0;
      }
    });
  const tally = (key: string) => n("SELECT n FROM realm_tally WHERE key = ?", key);
  const HOUR = "CAST(strftime('%H', created_at, 'localtime') AS INTEGER)";
  const profile = () => once("profile", () => getRpgProfile(db));
  const secrets = () => once("secrets", () => new Set((db.prepare("SELECT id FROM realm_secrets").all() as { id: string }[]).map((r) => r.id)));
  return {
    n,
    tally,
    secrets,
    secret: (id: string) => Number(secrets().has(id)),
    level: () => profile().level,
    streak: () => once("streak", () => longestRun((db.prepare("SELECT DISTINCT local_date d FROM rpg_events WHERE delta_xp > 0 AND local_date IS NOT NULL").all() as { d: string }[]).map((r) => r.d))?.days ?? 0),
    habit: () =>
      once("habit", () => {
        const by = new Map<string, string[]>();
        for (const r of db.prepare("SELECT habit_id h, log_date d FROM habit_logs WHERE completed = 1").all() as { h: string; d: string }[]) by.set(r.h, [...(by.get(r.h) ?? []), r.d]);
        return Math.max(0, ...[...by.values()].map((d) => longestRun(d)?.days ?? 0));
      }),
    /** One line each time something was sealed, done or finished. */
    contracts: () => n("SELECT COUNT(*) n FROM rpg_events WHERE source = 'contract' AND delta_xp > 0"),
    contractsInADay: () => n("SELECT MAX(c) n FROM (SELECT COUNT(*) c FROM rpg_events WHERE source = 'contract' AND delta_xp > 0 GROUP BY local_date)"),
    early: () => n("SELECT COUNT(*) n FROM deadlines WHERE completed = 1 AND completed_local_date < date(due_at, 'localtime')"),
    bosses: () => n("SELECT COUNT(*) n FROM boss_fights WHERE defeated = 1"),
    focusHours: () => Math.floor(n("SELECT SUM(minutes) n FROM focus_sessions WHERE status = 'completed'") / 60),
    lateActs: () => n(`SELECT COUNT(*) n FROM rpg_events WHERE delta_xp > 0 AND ${HOUR} < 4`),
    dawns: () => n(`SELECT COUNT(DISTINCT local_date) n FROM rpg_events WHERE delta_xp > 0 AND ${HOUR} BETWEEN 4 AND 6`),
    age: () =>
      once("age", () => {
        const first = (db.prepare("SELECT MIN(local_date) d FROM rpg_events").get() as { d: string | null }).d;
        return first ? Math.max(0, daysBetween(first, localDate(now))) : 0;
      }),
    phases: () =>
      once("phases", () => new Set((db.prepare("SELECT DISTINCT substr(created_at, 1, 13) h FROM rpg_events WHERE delta_xp > 0").all() as { h: string }[]).map((r) => phaseOf(Date.parse(`${r.h.replace(" ", "T")}:30:00Z`)))).size),
    balanced: () => {
      const s = Object.values(profile().stats);
      const low = Math.min(...s);
      return Number(low >= 500 && low >= 0.8 * Math.max(...s));
    },
    cards: () => n("SELECT COUNT(*) n FROM card_reviews"),
    study: () => once("study", () => studyStats(db, now).best),
    language: () =>
      n("SELECT COUNT(*) n FROM learn_sessions WHERE finished_at IS NOT NULL") +
      n("SELECT COUNT(*) n FROM lang_runs WHERE finished_at IS NOT NULL") +
      n("SELECT COUNT(*) n FROM lang_days WHERE finished_at IS NOT NULL"),
    /** Best speed held with 95 % of accuracy, for half a minute at least. */
    speed: () => Math.floor(n("SELECT MAX(wpm) n FROM typing_runs WHERE accuracy >= 95 AND duration_ms >= 28000")),
    clean: () => n("SELECT COUNT(*) n FROM typing_runs WHERE accuracy >= 99.5 AND duration_ms >= 28000 AND wpm >= 30"),
    commits: () => Math.max(tally("git.commit"), n("SELECT COUNT(*) n FROM rpg_events WHERE source = 'git'")),
    tasks: () => n("SELECT COUNT(*) n FROM forge_tasks WHERE done = 1"),
    admin: () => n("SELECT COUNT(*) n FROM audit_log WHERE action = 'admin.open'"),
    restored: () => n("SELECT COUNT(*) n FROM audit_log WHERE action = 'backup.restore'"),
    revived: () => tally("container.start") + tally("container.started") + tally("container.healthy"),
    models: () => Math.max(tally("lab.training_done"), n("SELECT COUNT(*) n FROM lab_runs WHERE status = 'done'")),
    worlds: () => {
      const n2 = n("SELECT COUNT(*) n FROM (SELECT world FROM lab_records UNION SELECT world FROM lab_brains)");
      return n2 || n("SELECT COUNT(DISTINCT world) n FROM lab_brains");
    },
  };
}
export type Facts = ReturnType<typeof facts>;

/* ── The relics ──────────────────────────────────────────────────── */

interface Rule {
  id: string;
  /** For the message on the bus; the page has its own words, in both languages. */
  name: string;
  rarity: RelicRarity;
  stat: RpgStat | null;
  /** Given when `at` reaches `of`. */
  of: number;
  at: (f: Facts) => number;
  /** Given by a secret: nothing is said of it before. */
  secret?: boolean;
}
const deed = (id: string, name: string, rarity: RelicRarity, stat: RpgStat | null, of: number, at: Rule["at"]): Rule => ({ id, name, rarity, stat, of, at });
const hidden = (id: string, name: string, rarity: RelicRarity, at: Rule["at"], of = 1): Rule => ({ id, name, rarity, stat: null, of, at, secret: true });

export const RELICS: readonly Rule[] = [
  // Promises kept
  deed("seal", "La Matrice de sceau", "pewter", "vitality", 1, (f) => f.contracts()),
  deed("quill", "La Plume de corbeau", "silver", "vitality", 100, (f) => f.contracts()),
  deed("pact", "Le Pacte", "vermeil", "vitality", 500, (f) => f.contracts()),
  deed("gauntlet", "Le Gantelet", "silver", "vitality", 10, (f) => f.contractsInADay()),
  deed("sundial", "Le Cadran solaire", "silver", "vitality", 10, (f) => f.early()),
  deed("chain", "Les Sept Maillons", "pewter", "vitality", 7, (f) => f.habit()),
  deed("rosary", "Le Chapelet d'os", "vermeil", "vitality", 30, (f) => f.habit()),
  deed("chalice", "Le Calice", "pewter", "vitality", 7, (f) => f.streak()),
  deed("candelabra", "Le Chandelier", "vermeil", "vitality", 30, (f) => f.streak()),
  deed("monstrance", "L'Ostensoir noir", "blood", "vitality", 100, (f) => f.streak()),
  // Bosses
  deed("broken-crown", "La Couronne brisée", "pewter", null, 1, (f) => f.bosses()),
  deed("dragon-scale", "L'Écaille de dragon", "silver", null, 5, (f) => f.bosses()),
  deed("war-horn", "L'Olifant", "vermeil", null, 15, (f) => f.bosses()),
  // Time
  deed("hourglass", "Le Sablier", "pewter", null, 10, (f) => f.focusHours()),
  deed("vanitas", "La Vanité", "vermeil", null, 50, (f) => f.focusHours()),
  deed("lantern", "La Lanterne sourde", "pewter", null, 10, (f) => f.lateActs()),
  deed("weathercock", "Le Coq de girouette", "silver", null, 5, (f) => f.dawns()),
  deed("astrolabe", "L'Astrolabe", "silver", null, 8, (f) => f.phases()),
  deed("stopped-watch", "La Montre arrêtée", "blood", null, 365, (f) => f.age()),
  deed("scales", "La Balance", "vermeil", null, 1, (f) => f.balanced()),
  // Study
  deed("raven-skull", "Le Crâne de corbeau", "pewter", "arcana", 100, (f) => f.cards()),
  deed("clasped-book", "Le Livre au fermoir", "vermeil", "arcana", 1000, (f) => f.cards()),
  deed("owl", "La Chouette", "silver", "arcana", 7, (f) => f.study()),
  deed("laurel", "Le Laurier séché", "silver", "arcana", 1, (f) => f.n("SELECT COUNT(*) n FROM quiz_attempts WHERE total >= 10 AND score = total")),
  deed("mask", "Le Masque", "pewter", "arcana", 10, (f) => f.language()),
  deed("bell", "La Cloche fêlée", "vermeil", "arcana", 50, (f) => f.language()),
  deed("dagger", "La Dague", "silver", "arcana", 70, (f) => f.speed()),
  deed("metronome", "Le Métronome", "silver", "arcana", 1, (f) => f.clean()),
  // The forge
  deed("hammer", "Le Marteau", "pewter", "forge", 1, (f) => f.commits()),
  deed("anvil", "L'Enclume", "silver", "forge", 100, (f) => f.commits()),
  deed("crossbow", "L'Arbalète", "silver", "forge", 50, (f) => f.tally("git.push")),
  deed("horseshoe", "Le Fer à cheval", "pewter", "forge", 1, (f) => f.tally("repaired")),
  deed("stained-glass", "Le Vitrail", "vermeil", "forge", 50, (f) => f.tasks()),
  deed("brain-jar", "Le Cerveau en bocal", "silver", "forge", 1, (f) => f.models()),
  deed("clockwork-heart", "Le Cœur mécanique", "silver", "forge", 5, (f) => f.worlds()),
  // The house: machine and money
  deed("silver-key", "La Clé d'argent", "pewter", "dominion", 1, (f) => f.admin()),
  deed("honey-pot", "Le Pot de miel", "pewter", "dominion", 1, (f) => f.tally("honeypot.visit")),
  deed("spider", "L'Araignée d'argent", "vermeil", "dominion", 50, (f) => f.tally("honeypot.visit")),
  deed("phoenix-feather", "La Plume de phénix", "silver", "dominion", 5, (f) => f.revived()),
  deed("urn", "L'Urne", "silver", "dominion", 30, (f) => f.tally("backup.done")),
  deed("ouroboros", "L'Ouroboros", "vermeil", "dominion", 1, (f) => f.restored()),
  deed("storm-vial", "La Fiole d'orage", "silver", "dominion", 1, (f) => f.tally("chaos.recovered")),
  deed("hand-of-glory", "La Main de gloire", "pewter", "dominion", 1, (f) => f.tally("quiet.nights")),
  deed("pierced-coin", "Le Denier percé", "silver", "dominion", 1, (f) => f.tally("budget.kept")),
  deed("sword-guard", "La Garde de sabre", "silver", null, 6, (f) => f.n("SELECT COUNT(DISTINCT gate) n FROM arcade_runs")),
  // Ranks
  deed("medallion", "Le Médaillon du veilleur", "pewter", null, 5, (f) => f.level()),
  deed("signet", "La Chevalière", "silver", null, 12, (f) => f.level()),
  deed("nightblade", "La Lame de nuit", "vermeil", null, 25, (f) => f.level()),
  deed("crown", "La Couronne", "blood", null, 50, (f) => f.level()),
  // Secrets
  hidden("moonstone", "La Pierre de lune rouge", "silver", (f) => f.secret("cmd.bloodmoon")),
  hidden("fang", "Le Croc", "vermeil", (f) => f.secret("cmd.dracula")),
  hidden("chess-knight", "Le Cavalier cramoisi", "vermeil", (f) => f.secret("cmd.gambit")),
  hidden("bat", "La Chauve-souris sous verre", "silver", (f) => f.secret("cmd.bat")),
  hidden("coffin", "Le Cercueil de poche", "silver", (f) => f.secret("cmd.coffin")),
  hidden("snuffer", "L'Éteignoir", "silver", (f) => f.secret("cmd.candle")),
  hidden("hand-mirror", "Le Miroir sans reflet", "vermeil", (f) => f.secret("cmd.mirror")),
  hidden("brush", "Le Pinceau d'un seul trait", "vermeil", (f) => f.secret("gesture.enso")),
  hidden("paper-lantern", "La Lanterne de papier", "silver", (f) => f.secret("word.lanterns")),
  hidden("fallen-king", "Le Roi couché", "vermeil", (f) => f.secret("word.mate")),
  hidden("dice", "Les Dés pipés", "vermeil", (f) => f.secret("konami")),
  hidden("planchette", "La Planchette", "vermeil", (f) => [...f.secrets()].filter((s) => s.startsWith("word.")).length, 3),
  hidden("wild-compass", "La Boussole folle", "silver", (f) => f.secret("lost")),
  hidden("midnight-clock", "L'Horloge de minuit", "blood", (f) => f.secret("midnight")),
  hidden("calendar-leaf", "Le Feuillet arraché", "blood", (f) => [...f.secrets()].filter((s) => s.startsWith("day.")).length, 3),
];
const BY_ID = new Map(RELICS.map((r) => [r.id, r]));

/** What opens each theme of the app: a relic, or a level. */
export const THEMES: readonly { id: ThemeId; relic?: string; level?: number }[] = [
  { id: "nocturne" },
  { id: "bloodmoon", relic: "moonstone" },
  { id: "ivory", relic: "raven-skull" },
  { id: "verdigris", relic: "anvil" },
  { id: "eclipse", level: 12 },
  { id: "frost", relic: "candelabra" },
];

interface Row {
  id: string;
  found_at: string;
  how: "history" | "deed" | "secret";
  seen_at: string | null;
  worn: number | null;
}

export class Relics {
  private last = 0;
  private timer: NodeJS.Timeout | null = null;
  private budgetDay = "";
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private now: () => Date = () => new Date(),
  ) {}

  /** Something happened: looked at a moment later, once for a burst. */
  listen() {
    const off = this.bus.subscribe((e) => {
      if (e.type.startsWith("relic.") || this.timer) return;
      this.timer = setTimeout(() => ((this.timer = null), this.quietly()), 1500);
      this.timer.unref();
    });
    return () => (off(), this.timer && clearTimeout(this.timer));
  }
  private quietly() {
    try {
      this.pass();
    } catch {
      /* the database may be closing; the next pass will do */
    }
  }

  private rows = () => new Map((this.db.prepare("SELECT * FROM realm_relics").all() as Row[]).map((r) => [r.id, r]));
  private get = (key: string) => (this.db.prepare("SELECT n FROM realm_tally WHERE key = ?").get(key) as { n: number } | undefined)?.n ?? 0;
  private set = (key: string, n: number) => void this.db.prepare("INSERT OR REPLACE INTO realm_tally (key, n) VALUES (?, ?)").run(key, n);
  private add = (key: string, n = 1) => void this.db.prepare("INSERT INTO realm_tally (key, n) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET n = n + excluded.n").run(key, n);

  /** Adds up the events that came since the last pass: the log only keeps 60 days, these counts stay. */
  private count() {
    const from = this.get("cursor");
    const rows = this.db.prepare("SELECT id, at, type, data_json FROM hub_events WHERE id > ? ORDER BY id").all(from) as { id: number; at: string; type: string; data_json: string }[];
    const WANTED = new Set(["git.commit", "git.push", "honeypot.visit", "container.start", "container.started", "container.healthy", "backup.done", "chaos.recovered", "lab.training_done"]);
    for (const e of rows) {
      if (WANTED.has(e.type)) this.add(e.type);
      const data = () => JSON.parse(e.data_json) as HubEvent["data"];
      const at = Date.parse(e.at);
      if (/^(build|project)\.(failed|done)$/.test(e.type)) {
        // Broken, then repaired: the same thing, in that order.
        const d = data();
        const key = `broken.${e.type.split(".")[0]}.${String(d.repo ?? "")}.${String(d.workflow ?? "")}`.slice(0, 200);
        if (e.type.endsWith("failed")) this.set(key, 1);
        else if (this.get(key)) (this.set(key, 0), this.add("repaired"));
      } else if (e.type === "eco.sleep") {
        if (data().why !== "heat" && !this.get("quiet.since")) this.set("quiet.since", Math.floor(at / 60_000));
      } else if (e.type === "eco.wake") {
        const since = this.get("quiet.since") * 60_000;
        const h = new Date(since).getHours();
        // Three hours at least, begun in the evening or in the night: that was a night.
        if (since && at - since >= 3 * 3_600_000 && at - since < 20 * 3_600_000 && (h >= 20 || h < 5)) this.add("quiet.nights");
        this.set("quiet.since", 0);
      }
      this.set("cursor", e.id);
    }
  }

  /** Months over, with envelopes, spending, and none exceeded. Looked at once a day. */
  private budgets() {
    const today = localDate(this.now());
    if (this.budgetDay === today) return;
    this.budgetDay = today;
    const months = (this.db.prepare("SELECT DISTINCT substr(date, 1, 7) m FROM budget_ops WHERE deleted_at IS NULL AND amount_cents < 0 AND substr(date, 1, 7) >= (SELECT MIN(month) FROM budget_envelope_amounts) ORDER BY 1 DESC LIMIT 24").all() as { m: string }[]).map((r) => r.m);
    // The first days of a month still receive the last payments of the one before.
    const over = months.filter((m) => m < today.slice(0, 7) && (Number(today.slice(8)) >= 5 || m < localDate(new Date(this.now().getTime() - 6 * 86_400_000)).slice(0, 7)));
    if (!over.length) return;
    const budget = new Budget(this.db, null, this.now);
    const kept = over.filter((m) => {
      const { items } = budget.envelopes(m);
      return items.length > 0 && items.some((e) => e.spent > 0) && items.every((e) => e.left >= 0);
    });
    this.set("budget.kept", Math.max(this.get("budget.kept"), kept.length));
  }

  /** Gives what is due. The very first time, all that was already deserved comes in one message. */
  pass(): string[] {
    this.last = Date.now();
    const first = !this.get("opened");
    const at = this.now().toISOString();
    const given = this.db.transaction(() => {
      this.count();
      this.budgets();
      const have = this.rows();
      const f = facts(this.db, this.now());
      const due = RELICS.filter((r) => !have.has(r.id) && r.at(f) >= r.of);
      const ins = this.db.prepare("INSERT OR IGNORE INTO realm_relics (id, found_at, how) VALUES (?, ?, ?)");
      const now = due.filter((r) => ins.run(r.id, at, r.secret ? "secret" : first ? "history" : "deed").changes > 0);
      this.set("opened", 1);
      return now;
    })();
    if (given.length > 3)
      this.bus.publish({ type: "relic.found", source: "realm", level: "success", title: `${given.length} reliques attendent dans le reliquaire.`, data: { ids: given.map((r) => r.id), names: given.map((r) => r.name) } });
    else for (const r of given) this.bus.publish({ type: "relic.found", source: "realm", level: "success", title: `Relique trouvée : ${r.name}.`, data: { ids: [r.id], names: [r.name], rarity: r.rarity } });
    return given.map((r) => r.id);
  }
  /** What the pages read is at most a few seconds old. */
  private fresh() {
    if (Date.now() - this.last > 2000) this.pass();
  }

  private shape(r: Rule, row: Row | undefined, f: Facts | null): Relic {
    return {
      id: r.id,
      rarity: r.rarity,
      stat: r.stat,
      secret: !!r.secret,
      foundAt: row?.found_at ?? null,
      how: row?.how ?? null,
      seen: !!row?.seen_at,
      worn: row?.worn ?? null,
      progress: row || !f || r.secret || r.of < 2 ? null : { at: Math.min(r.of, Math.max(0, r.at(f))), of: r.of },
    };
  }

  view(): Reliquary {
    this.fresh();
    const have = this.rows();
    const f = facts(this.db, this.now());
    return {
      relics: RELICS.map((r) => this.shape(r, have.get(r.id), f)),
      themes: THEMES.map((t): ThemeState => ({ id: t.id, open: (!t.relic || have.has(t.relic)) && (!t.level || f.level() >= t.level), relic: t.relic ?? null, level: t.level ?? null })),
      secrets: { found: [...f.secrets()].filter((s) => KNOWN.has(s)), total: SECRETS.length },
    };
  }

  /** Found, and never shown: the page plays their scene, then says so. */
  unseen(): Relic[] {
    this.fresh();
    return (this.db.prepare("SELECT * FROM realm_relics WHERE seen_at IS NULL ORDER BY found_at, rowid").all() as Row[]).flatMap((row) => {
      const r = BY_ID.get(row.id);
      return r ? [this.shape(r, row, null)] : [];
    });
  }
  see(ids: string[]) {
    const up = this.db.prepare("UPDATE realm_relics SET seen_at = ? WHERE id = ? AND seen_at IS NULL");
    const at = this.now().toISOString();
    return this.db.transaction(() => ids.reduce((n, id) => n + up.run(at, id).changes, 0))();
  }

  /** The three shown next to the rank, in order. Only what was found. */
  wear(ids: string[]) {
    this.db.transaction(() => {
      this.db.prepare("UPDATE realm_relics SET worn = NULL WHERE worn IS NOT NULL").run();
      const up = this.db.prepare("UPDATE realm_relics SET worn = ? WHERE id = ?");
      [...new Set(ids)].filter((id) => BY_ID.has(id)).slice(0, 3).forEach((id, i) => up.run(i + 1, id));
    })();
  }

  /** A secret found by the page; null when there is no such secret. */
  tell(id: string): SecretTold | null {
    if (!KNOWN.has(id)) return null;
    this.db.prepare("INSERT INTO realm_secrets (id, first_at, times) VALUES (?, ?, 1) ON CONFLICT (id) DO UPDATE SET times = times + 1").run(id, this.now().toISOString());
    const { times } = this.db.prepare("SELECT times FROM realm_secrets WHERE id = ?").get(id) as { times: number };
    if (times === 1) this.pass();
    return { first: times === 1, times };
  }

  /** The night's page: what the essence log says about the hours, the days and the moon. */
  night(): NightStats {
    const rows = this.db
      .prepare(
        `SELECT COALESCE(local_date, date(created_at, 'localtime')) d, substr(created_at, 1, 13) h, CAST(strftime('%H', created_at, 'localtime') AS INTEGER) hour, SUM(delta_xp) xp, COUNT(*) n
           FROM rpg_events WHERE delta_xp > 0 GROUP BY d, h ORDER BY h`,
      )
      .all() as { d: string; h: string; hour: number; xp: number; n: number }[];
    const hours = Array<number>(24).fill(0);
    const phases = Array<number>(8).fill(0);
    const days = new Map<string, number>();
    const nights = new Set<string>();
    let afterMidnight = 0;
    let total = 0;
    for (const r of rows) {
      const at = Date.parse(`${r.h.replace(" ", "T")}:30:00Z`);
      hours[r.hour]! += r.xp;
      phases[phaseOf(at)]! += r.xp;
      days.set(r.d, (days.get(r.d) ?? 0) + r.xp);
      total += r.xp;
      if (r.hour < 4) afterMidnight += r.n;
      // 22:00 to 05:00 is one night, named after its evening.
      if (r.hour >= 22 || r.hour < 5) nights.add(localDate(new Date(at - 6 * 3_600_000)));
    }
    const best = [...days].sort((a, b) => b[1] - a[1])[0];
    return {
      firstDay: [...days.keys()].sort()[0] ?? null,
      days: days.size,
      bestStreak: longestRun([...days.keys()]),
      hours,
      phases,
      nights: nights.size,
      afterMidnight,
      bestDay: best ? { date: best[0], essence: best[1] } : null,
      total,
    };
  }
}
