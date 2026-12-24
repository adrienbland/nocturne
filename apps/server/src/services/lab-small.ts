import type { LabClassReport, LabForecastReport, LabGuessReport, LabOddReport, LabPair, LabReport, LabSearchReport, LabSmall, LabSmallFull, LabSmallKind, LabSmallRival, LabSmallScore, LabSourceId, LabTried } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { getState } from "../lib/state.js";
import type { Agent } from "./agent.js";
import type { EventBus } from "./events.js";
import { RULE } from "./lab-made.js";
import { along, breathe, cool, dice, directions, dot, features, folds, forecast, guess, indexOf, layout, learnLabels, learnNumber, mean, median, quantile, regular, ridge, round, saveClassifier, telling, usual, vocabulary, weigh, reader, type Classifier, type Guesser, type Vocab } from "./lab-math.js";
import { mostFrequent, nearest } from "./lab-score.js";
import { Sets } from "./lab-sets.js";
import { containerNames, readNotes, SOURCES, taskTimes, type Ctx } from "./lab-sources.js";
import { LabError } from "./lab-loop.js";
import { readerOf } from "./lab-jobs.js";

/**
 * Models that learn in seconds on the processor: what comes next, which label, what is odd, which
 * note, how long. Each one sits the same kind of exam as the big ones, on what it never read, next
 * to a simple method; when the simple method wins, it says so and uses it.
 */

export interface Trained {
  model: unknown;
  report: LabReport;
  score: number;
  rival: { who: LabSmallRival; score: number } | null;
  rows: number;
}
export interface SmallDef {
  kind: LabSmallKind;
  /** For labels: the examples it reads. */
  source?: LabSourceId;
  need: number;
  /** Reads notes or logs. */
  admin?: boolean;
  /** Can look by itself, and tell. */
  watch?: boolean;
  options?(db: Database.Database): { id: string; label: string }[];
  /** How many points or examples are there; null when only the agent knows. */
  ready(db: Database.Database, option: string | null): number | null;
  learn(c: Ctx, option: string | null, rows: LabPair[]): Promise<Trained>;
}

const HOUR = 3600;
const DAY = 86_400;
const n1 = (db: Database.Database, sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as { n: number | null }).n ?? 0;
const few = (have: number, need: number) => {
  if (have < need) throw new LabError(`Il n'y a pas encore assez de données : ${have} sur ${need}.`, 409);
};

/* ── What comes next ── */

type Wave = { points: [number, number][]; step: number; ahead: number; unit: string; limit: number | null; floor?: number };
/** Ten minutes while there are only a few days to read, an hour afterwards. */
const pace = (points: [number, number][]) => (points.length && points.at(-1)![0] - points[0]![0] > 4 * DAY ? { step: HOUR, ahead: 48 } : { step: 600, ahead: 72 });
const minutes = (db: Database.Database, column: "cpu" | "mem" | "cpu_temp" | "gpu_temp", by = 1) =>
  (db.prepare(`SELECT at, ${column} v FROM host_minutes WHERE ${column} IS NOT NULL ORDER BY at`).all() as { at: number; v: number }[]).map((r) => [r.at * 60, r.v * by] as [number, number]);
type Disks = Record<string, { size: number; used: number }>;
const diskDays = (db: Database.Database) => (db.prepare("SELECT date, disks_json d FROM host_days ORDER BY date").all() as { date: string; d: string }[]).map((r) => ({ at: Date.parse(`${r.date}T12:00:00`) / 1000, disks: JSON.parse(r.d) as Disks }));
const container = (db: Database.Database, name: string | null) =>
  (db.prepare("SELECT s.at, s.mem FROM docker_samples s JOIN docker_names n ON n.id = s.name_id WHERE n.name = ? ORDER BY s.at").all(name) as { at: number; mem: number }[]).map((r) => [r.at * 60, r.mem / 1024] as [number, number]);
const weeksSpent = (db: Database.Database) =>
  (
    db
      .prepare("SELECT date(date, 'weekday 0', '-6 days') w, SUM(-amount_cents) v FROM budget_ops WHERE amount_cents < 0 AND deleted_at IS NULL AND transfer_id IS NULL AND kind = 'normal' AND date <= date('now', 'localtime') GROUP BY w ORDER BY w")
      .all() as { w: string; v: number }[]
  ).map((r) => [Date.parse(`${r.w}T12:00:00Z`) / 1000, r.v / 100] as [number, number]);

const wave = (read: (db: Database.Database, option: string | null) => Wave, o: Pick<SmallDef, "need" | "options" | "ready">): SmallDef => ({
  kind: "forecast",
  watch: true,
  ...o,
  async learn({ db }, option) {
    const w = read(db, option);
    const have = o.ready(db, option) ?? 0;
    few(have, Math.min(o.need, 8));
    const s = regular(w.points, w.step);
    if (s.values.length < 8) throw new LabError("Il n'y a pas encore assez de données.", 409);
    const r = await forecast(s, w);
    return { model: null, report: r.report, score: r.score, rival: r.rival, rows: s.values.length };
  },
});
const hoursOf = (db: Database.Database) => Math.round(n1(db, "SELECT COUNT(*) n FROM host_minutes") / 60);

/* ── Which label ── */

const top = (list: { label: string; p: number }[]) => list[0]!;
async function learnClass(rows: LabPair[], job: string): Promise<Trained> {
  few(rows.length, 12);
  // Read by chunks of a reasonable size: past that, more examples change little.
  const used = rows.slice(-3000);
  const labels = [...new Set(used.map((r) => r.answer))].sort();
  if (labels.length < 2) throw new LabError("Tous les exemples ont la même réponse : il n'y a rien à apprendre.", 409);
  if (labels.length > 80) throw new LabError("Il y a trop de réponses différentes pour un petit modèle.", 409);
  const at = folds(used.map((r) => features(r.prompt).join(" ")));
  const said: { p: { label: string; p: number }[]; i: number }[] = [];
  let [near, often, rule] = [0, 0, 0];
  const byRule = RULE[job as keyof typeof RULE];
  for (let f = 0; f < 5; f++) {
    const train = used.filter((_, i) => at[i] !== f);
    if (!train.length || !at.includes(f)) continue;
    const m = reader(await learnLabels(train));
    const closest = nearest(train.slice(-1200));
    const common = mostFrequent(train);
    for (let i = 0; i < used.length; i++) {
      if (at[i] !== f) continue;
      const r = used[i]!;
      said.push({ p: m(r.prompt), i });
      near += Number(closest(r.prompt) === r.answer);
      often += Number(common === r.answer);
      rule += Number(byRule?.(r.prompt) === r.answer);
      await breathe();
    }
  }
  const total = said.length;
  const heat = cool(said.map((s) => ({ z: s.p.map((x) => Math.log(Math.max(1e-9, x.p))), right: s.p.findIndex((x) => x.label === used[s.i]!.answer) })));
  const softened = said.map((s) => {
    const e = s.p.map((x) => Math.max(1e-9, x.p) ** (1 / heat));
    const sum = e.reduce((a, b) => a + b, 0);
    return { i: s.i, p: s.p.map((x, j) => ({ label: x.label, p: e[j]! / sum })) };
  });
  const matrix = labels.map(() => labels.map(() => 0));
  const bins = Array.from({ length: 5 }, () => ({ sure: 0, right: 0, n: 0 }));
  const wrong: LabClassReport["wrong"] = [];
  let right = 0;
  for (const s of softened) {
    const best = top(s.p);
    const r = used[s.i]!;
    const ok = best.label === r.answer;
    right += Number(ok);
    matrix[labels.indexOf(r.answer)]![labels.indexOf(best.label)]!++;
    const b = bins[Math.min(4, Math.floor(best.p * 5))]!;
    ((b.sure += best.p), (b.right += Number(ok)), b.n++);
    if (!ok) wrong.push({ prompt: r.prompt.slice(0, 200), expected: r.answer, said: best.label, sure: round(best.p, 2) });
  }
  const curve: LabClassReport["curve"] = [];
  const [held, rest] = [used.filter((_, i) => at[i] === 0), used.filter((_, i) => at[i] !== 0)];
  if (held.length > 3 && rest.length >= 24) {
    const roll = dice(3);
    const mixed = rest.map((r) => [roll(), r] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const share of [0.15, 0.3, 0.5, 0.75, 1]) {
      const part = mixed.slice(0, Math.max(6, Math.round(mixed.length * share)));
      const m = reader(await learnLabels(part));
      curve.push({ rows: part.length, score: round(mean(held.map((r) => Number(top(m(r.prompt)).label === r.answer)))) });
    }
  }
  const model: Classifier = { ...(await learnLabels(used)), heat };
  const scores: LabSmallScore[] = [
    { who: "model", value: round(right / total) },
    { who: "nearest", value: round(near / total) },
    ...(byRule ? [{ who: "rule" as const, value: round(rule / total) }] : []),
    { who: "frequent", value: round(often / total) },
  ];
  const rival = scores.slice(1).sort((a, b) => b.value - a.value)[0]!;
  const report: LabClassReport = {
    kind: "class",
    labels,
    matrix,
    total,
    scores,
    bins: bins.filter((b) => b.n).map((b) => ({ sure: round(b.sure / b.n, 2), right: round(b.right / b.n, 2), n: b.n })),
    curve,
    words: telling(model),
    wrong: wrong.sort((a, b) => b.sure - a.sure).slice(0, 20),
  };
  return { model: saveClassifier(model), report, score: scores[0]!.value, rival: { who: rival.who, score: rival.value }, rows: used.length };
}
const labelled = (source: LabSourceId, need: number, count: (db: Database.Database) => number | null, admin = false): SmallDef => ({ kind: "class", source, need, admin, ready: count, learn: (_c, _o, rows) => learnClass(rows, SOURCES[source]) });

/* ── What is odd ── */

const thin = <T extends { flag: 0 | 1 }>(list: T[], most: number): T[] => {
  const gap = Math.ceil(list.length / most);
  return gap <= 1 ? list : list.filter((p, i) => p.flag || i % gap === 0);
};
const squash = (z: number) => round(1 - Math.exp(-Math.max(0, z) / 6));

type HostRow = { at: number; v: number[] };
/** Ten minutes of the machine: processor, memory, card, and both temperatures. */
function hostRows(db: Database.Database): HostRow[] {
  return (
    db
      .prepare("SELECT at / 10 * 10 t, AVG(cpu) * 100 a, AVG(mem) * 100 b, AVG(COALESCE(gpu, 0)) * 100 c, AVG(cpu_temp) d, AVG(COALESCE(gpu_temp, 0)) e FROM host_minutes WHERE cpu IS NOT NULL AND mem IS NOT NULL AND cpu_temp IS NOT NULL GROUP BY t ORDER BY t")
      .all() as { t: number; a: number; b: number; c: number; d: number; e: number }[]
  ).map((r) => ({ at: r.t * 60, v: [r.a, r.b, r.c, r.d, r.e].map((x) => round(x, 1)) }));
}
const HOST = [
  { id: "cpu", unit: "%" },
  { id: "mem", unit: "%" },
  { id: "gpu", unit: "%" },
  { id: "cpuTemp", unit: "°C" },
  { id: "gpuTemp", unit: "°C" },
] as const;
interface HostModel {
  /** For each instrument: its habit, and what it should read given the four others. */
  all: { mid: number; wide: number; by: number[]; off: number }[];
  line: number;
}
const others = (v: number[], j: number) => [1, ...v.filter((_, i) => i !== j).map((x) => x / 50)];
const should = (m: HostModel, v: number[], j: number) => others(v, j).reduce((s, x, i) => s + x * m.all[j]!.by[i]!, 0);
/** How far each instrument is from what the others announce, and from its habit: both must be odd. */
const gaps = (m: HostModel, v: number[]) => v.map((x, j) => Math.min(Math.abs(x - should(m, v, j)) / m.all[j]!.off, Math.abs(x - m.all[j]!.mid) / m.all[j]!.wide));
const strange = (m: HostModel, v: number[]) => squash(Math.max(...gaps(m, v)));
/** The reading that stands out the most: `cpu|96 %|12 %`, which the page puts into words. */
function hostWhy(m: HostModel, v: number[]): string {
  const g = gaps(m, v);
  const i = g.indexOf(Math.max(...g));
  return `${HOST[i]!.id}|${Math.round(v[i]!)} ${HOST[i]!.unit}|${Math.round(m.all[i]!.mid)} ${HOST[i]!.unit}`;
}
/** Breakdowns nobody waited for: a runaway program, a leak, a fan that stopped, a card at work for nothing. */
const BREAK: ((v: number[]) => number[])[] = [
  ([, b, c, d, e]) => [100, b!, c!, Math.min(100, d! + 22), e!],
  ([a, b, c, d, e]) => [a!, Math.min(99, b! + 40), c!, d!, e!],
  ([a, b, c, d, e]) => [a!, b!, c!, Math.min(100, d! + 25), e! + 12],
  ([a, b, , d, e]) => [a!, b!, 100, d! + 5, Math.min(92, e! + 26)],
];
const wild = (v: number[]) => v[0]! > 90 || v[1]! > 90 || v[3]! > 90 || v[4]! > 83;
async function learnMachine(db: Database.Database): Promise<Trained> {
  const rows = hostRows(db);
  few(rows.length, 36);
  const roll = dice(17);
  const out = rows.map(() => roll() < 0.2);
  const build = (list: HostRow[]): HostModel => {
    const all = HOST.map((_, j) => {
      const v = list.map((r) => r.v[j]!);
      const by = ridge(list.map((r) => others(r.v, j)), v, 0.01).map((x) => round(x, 4));
      const u = usual(v);
      const left = list.map((r) => r.v[j]! - others(r.v, j).reduce((s, x, i) => s + x * by[i]!, 0));
      return { mid: round(u.mid, 1), wide: round(Math.max(u.wide, 2), 2), by, off: round(Math.max(1.5, usual(left).wide), 2) };
    });
    const m = { all, line: 0 };
    // Its worst ordinary moments must not ring.
    return { ...m, line: round(Math.min(0.97, Math.max(0.5, quantile(list.map((r) => strange(m, r.v)), 0.98) + 0.02))) };
  };
  const half = build(rows.filter((_, i) => !out[i]));
  const held = rows.filter((_, i) => out[i]);
  const broken = held.flatMap((r, i) => [BREAK[i % 4]!(r.v), BREAK[(i + 1) % 4]!(r.v)]);
  const share = (list: number[][], f: (v: number[]) => boolean) => round(mean(list.map((v) => Number(f(v)))));
  const odd = (v: number[]) => strange(half, v) > half.line;
  const quiet = held.map((r) => r.v);
  const exam: LabOddReport["exam"] = [
    { who: "model", found: share(broken, odd), alarms: share(quiet, odd) },
    { who: "rule", found: share(broken, wild), alarms: share(quiet, wild) },
  ];
  const model = build(rows);
  const seen = rows.map((r) => {
    const s = strange(model, r.v);
    return { ...r, s, flag: (s > model.line ? 1 : 0) as 0 | 1 };
  });
  const pick = thin(seen, 220);
  const flatMap = await layout(pick.map((p) => p.v.map((x, i) => (x - model.all[i]!.mid) / model.all[i]!.wide)), (a, b) => -Array.from(a).reduce((s, x, i) => s + (x - b[i]!) ** 2, 0));
  return oddResult(model, exam, rows.length, {
    unit: "",
    points: thin(seen, 400).map((p) => [p.at, round(p.s), p.flag]),
    line: model.line,
    map: pick.map((p, i) => [...flatMap[i]!, p.flag] as [number, number, 0 | 1]),
    odd: seen.filter((p) => p.flag).sort((a, b) => b.s - a.s).slice(0, 12).map((p) => ({ at: p.at, title: "", why: hostWhy(model, p.v), score: round(p.s) })),
    groups: 4,
  });
}
/** Found minus wrongly shouted: an alarm that rings all day finds everything and is worth nothing. */
const worth = (e: { found: number; alarms: number }) => round(Math.max(0, e.found * (1 - Math.min(1, e.alarms * 3))));
function oddResult(model: unknown, exam: LabOddReport["exam"], total: number, r: Omit<LabOddReport, "kind" | "exam" | "total">): Trained {
  const rival = exam[1]!;
  return { model, report: { kind: "odd", exam, total, ...r }, score: worth(exam[0]!), rival: { who: rival.who, score: worth(rival) }, rows: total };
}

interface Item {
  group: string;
  at: number;
  value: number;
  title: string;
}
interface GroupModel {
  groups: Record<string, { mid: number; wide: number }>;
  line: number;
}
/** Each group has its own habit: a slow page is not slow for everyone. */
const oddness = (m: GroupModel, i: Pick<Item, "group" | "value">) => {
  const u = m.groups[i.group];
  return u ? squash((Math.log(Math.max(1, i.value)) - u.mid) / u.wide) : 0;
};
async function learnGroups(items: Item[], o: { unit: string; times: number[]; rule: (v: number) => boolean; tight: number }): Promise<Trained> {
  const by = new Map<string, Item[]>();
  for (const i of items) (by.get(i.group) ?? by.set(i.group, []).get(i.group)!).push(i);
  const build = (part: (l: Item[]) => Item[]): GroupModel => ({
    groups: Object.fromEntries(
      [...by].filter(([, l]) => l.length >= 5).map(([g, l]) => {
        const u = usual(part(l).map((i) => Math.log(Math.max(1, i.value))));
        return [g, { mid: round(u.mid, 4), wide: round(Math.max(u.wide, o.tight), 4) }];
      }),
    ),
    line: squash(5.5),
  });
  const cut = (l: Item[]) => Math.floor(l.length * 0.8);
  const half = build((l) => l.slice(0, cut(l)));
  const held = [...by].filter(([g]) => half.groups[g]).flatMap(([, l]) => l.slice(cut(l)));
  if (!held.length) throw new LabError("Il n'y a pas encore assez de données.", 409);
  const roll = dice(29);
  const broken = held.map((i) => ({ ...i, value: i.value * o.times[Math.floor(roll() * o.times.length)]! }));
  const odd = (i: Item) => oddness(half, i) > half.line;
  const share = (l: Item[], f: (i: Item) => boolean) => round(mean(l.map((i) => Number(f(i)))));
  const exam: LabOddReport["exam"] = [
    { who: "model", found: share(broken, odd), alarms: share(held, odd) },
    { who: "rule", found: share(broken, (i) => o.rule(i.value)), alarms: share(held, (i) => o.rule(i.value)) },
  ];
  const model = build((l) => l);
  const seen = items.filter((i) => model.groups[i.group]).map((i) => {
    const s = oddness(model, i);
    return { ...i, s, flag: (s > model.line ? 1 : 0) as 0 | 1 };
  }).sort((a, b) => a.at - b.at);
  const logs = seen.flatMap((i) => [Math.log(Math.max(1, i.value)), model.groups[i.group]!.mid]);
  const [lo, hi] = [quantile(logs, 0), quantile(logs, 1)];
  const flat = (x: number) => round((x - lo) / (hi - lo || 1));
  return oddResult(model, exam, seen.length, {
    unit: o.unit,
    points: thin(seen, 400).map((p) => [p.at, p.s, p.flag]),
    line: model.line,
    map: thin(seen, 260).map((p) => [flat(model.groups[p.group]!.mid), flat(Math.log(Math.max(1, p.value))), p.flag]),
    odd: seen.filter((p) => p.flag).sort((a, b) => b.s - a.s).slice(0, 12).map((p) => ({ at: p.at, title: p.title, why: `${o.unit === "ms" ? "delay" : "amount"}|${Math.round(p.value)} ${o.unit}|${Math.round(Math.exp(model.groups[p.group]!.mid))} ${o.unit}`, score: p.s })),
    groups: Object.keys(model.groups).length,
  });
}
const portalItems = (db: Database.Database, since = 0): Item[] => {
  const names = new Map(getState<{ id: string; name: string }[]>(db, "portals", []).map((p) => [p.id, p.name]));
  return (db.prepare("SELECT portal, at, ms FROM portal_checks WHERE ok = 1 AND ms IS NOT NULL AND at > ? ORDER BY at").all(since) as { portal: string; at: number; ms: number }[]).filter((r) => names.has(r.portal)).map((r) => ({ group: r.portal, at: r.at * 60, value: r.ms, title: names.get(r.portal)! }));
};
const spendItems = (db: Database.Database, since = ""): (Item & { created: string })[] =>
  (
    db
      .prepare("SELECT date, label, category_id c, amount_cents a, created_at FROM budget_ops WHERE amount_cents < 0 AND deleted_at IS NULL AND transfer_id IS NULL AND kind = 'normal' AND is_split = 0 AND category_id IS NOT NULL AND created_at > ? ORDER BY date")
      .all(since) as { date: string; label: string; c: string; a: number; created_at: string }[]
  ).map((r) => ({ group: r.c, at: Date.parse(`${r.date}T12:00:00Z`) / 1000, value: -r.a / 100, title: r.label, created: r.created_at }));

/** A line of a log without what changes each time: numbers, addresses, names between quotes. */
export function pattern(line: string): string {
  return line
    .replace(/https?:\/\/\S+/g, "‹url›")
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{20,}\b|\b(?=\w*\d)[0-9a-f]{8,}\b/gi, "#")
    .replace(/\b\d+(?:[.:,/-]\d+)*\w{0,3}\b/g, "#")
    .replace(/"[^"]{0,200}"|'[^']{0,200}'/g, "‹…›")
    .replace(/(?:\/[\w.@%-]+){2,}\/?/g, "‹path›")
    .replace(/(#[\s:,.TZ+-]*){2,}/g, "# ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}
interface LogModel {
  known: string[];
  line: number;
}
const bagOf = (p: string) => new Set(p.toLowerCase().match(/[\p{L}‹›…]{2,}/gu) ?? []);
/** 0 when this kind of line was already met, 1 when nothing in it was. */
function novelty(known: { set: Set<string>; bags: Set<string>[] }, p: string): number {
  if (known.set.has(p)) return 0;
  const b = bagOf(p);
  if (b.size < 2) return 0;
  let best = 0;
  for (const k of known.bags) {
    let hit = 0;
    for (const w of b) if (k.has(w)) hit++;
    best = Math.max(best, hit / (b.size + k.size - hit));
  }
  return round(1 - best);
}
const knownOf = (list: string[]) => ({ set: new Set(list), bags: list.map(bagOf) });
/** Lines of real breakdowns, as programs write them. */
const ALIEN = [
  "java.lang.OutOfMemoryError: Java heap space",
  "ENOSPC: no space left on device, write",
  "connect ECONNREFUSED: connection refused by upstream",
  "Traceback (most recent call last): KeyError in worker loop",
  "database disk image is malformed",
  "certificate has expired or is not yet valid",
  "too many authentication failures for root",
  "segfault at address, process killed by signal",
  "read-only file system, cannot open lock",
  "deadlock detected while waiting for ShareLock",
  "Permission denied while opening configuration",
  "unexpected end of JSON input in request body",
  "temporary failure in name resolution",
  "worker exited on signal, respawning too fast",
  "disk quota exceeded for user data",
  "checksum mismatch, block will be rebuilt",
];
const ALARM = /\b(error|erreur|fail|failed|fatal|exception|panic|critical|refused|denied)\b/i;
export interface LogLine {
  at: number;
  text: string;
}
export async function learnLog(lines: LogLine[]): Promise<Trained> {
  few(lines.length, 100);
  const all = lines.map((l) => ({ ...l, p: pattern(l.text) })).filter((l) => l.p.length > 3);
  const cut = Math.floor(all.length * 0.8);
  const line = 0.6;
  const half = knownOf([...new Set(all.slice(0, cut).map((l) => l.p))].slice(0, 1500));
  const held = all.slice(cut).slice(-600);
  const roll = dice(41);
  // Dressed as this program writes: with the start of one of its own lines.
  const broken = ALIEN.map((a) => {
    const like = held[Math.floor(roll() * held.length)]?.text ?? "";
    return `${like.slice(0, Math.min(24, like.indexOf(" ") + 1))}${a}`;
  });
  const odd = (t: string) => novelty(half, pattern(t)) > line;
  const share = (l: string[], f: (t: string) => boolean) => round(mean(l.map((t) => Number(f(t)))));
  const quiet = held.map((l) => l.text);
  const exam: LabOddReport["exam"] = [
    { who: "model", found: share(broken, odd), alarms: share(quiet, odd) },
    { who: "rule", found: share(broken, (t) => ALARM.test(t)), alarms: share(quiet, (t) => ALARM.test(t)) },
  ];
  // Read again from the start: how new was each line the day it came?
  const met = { set: new Set<string>(), bags: [] as Set<string>[] };
  const seen: { at: number; text: string; s: number; flag: 0 | 1 }[] = [];
  const count = new Map<string, number>();
  for (const [i, l] of all.entries()) {
    const s = i < 40 ? 0 : novelty(met, l.p);
    count.set(l.p, (count.get(l.p) ?? 0) + 1);
    if (!met.set.has(l.p) && met.bags.length < 1500) (met.set.add(l.p), met.bags.push(bagOf(l.p)));
    seen.push({ at: l.at, text: l.text, s, flag: s > line ? 1 : 0 });
    if (i % 50 === 0) await breathe();
  }
  const kinds = [...count].sort((a, b) => b[1] - a[1]);
  const shown = kinds.slice(0, 160).map(([p]) => p);
  const bags = shown.map(bagOf);
  const flat = await layout(bags.map((_, i) => [i]), (a, b) => {
    const [x, y] = [bags[a[0]!]!, bags[b[0]!]!];
    let hit = 0;
    for (const w of x) if (y.has(w)) hit++;
    return hit / (x.size + y.size - hit || 1);
  });
  const model: LogModel = { known: kinds.slice(0, 1500).map(([p]) => p), line };
  return oddResult(model, exam, all.length, {
    unit: "",
    points: thin(seen, 400).map((p) => [p.at, p.s, p.flag]),
    line,
    map: shown.map((p, i) => [...flat[i]!, count.get(p) === 1 ? 1 : 0] as [number, number, 0 | 1]),
    odd: seen.filter((p) => p.flag).sort((a, b) => b.s - a.s || b.at - a.at).slice(0, 12).map((p) => ({ at: p.at, title: p.text.slice(0, 220), why: "new||", score: p.s })),
    groups: kinds.length,
  });
}
export async function readLog(agent: Agent, name: string, since?: string): Promise<LogLine[]> {
  const r = await agent.get<{ lines: { at: string; text: string }[] }>("/docker/logs", { name, tail: "4000", since });
  return r.lines.map((l) => ({ at: Math.round(Date.parse(l.at) / 1000), text: l.text })).filter((l) => l.at > 0);
}

/* ── Which note ── */

interface SearchModel {
  notes: { t: string; f: string; x: string }[];
  vocab: Vocab;
  dirs: string[];
  vecs: string;
}
const pack = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
const unpack = (s: string) => new Float32Array(new Uint8Array(Buffer.from(s, "base64")).buffer);
interface Index {
  find(q: string, how: "mix" | "bm25" | "words" | "model"): { i: number; s: number }[];
}
function index(m: { texts: string[]; vocab: Vocab; dirs: Float32Array[]; vecs: Float32Array[] }): Index {
  const bags = m.texts.map((t) => features(t));
  const posts = new Map<string, [number, number][]>();
  bags.forEach((b, i) => {
    const n = new Map<string, number>();
    for (const w of b) n.set(w, (n.get(w) ?? 0) + 1);
    for (const [w, c] of n) (posts.get(w) ?? posts.set(w, []).get(w)!).push([i, c]);
  });
  const size = mean(bags.map((b) => b.length)) || 1;
  const at = indexOf(m.vocab);
  return {
    find(q, how) {
      const words = [...new Set(features(q))];
      const s = new Float32Array(bags.length);
      if (how !== "model")
        for (const w of words) {
          const list = posts.get(w) ?? [];
          const idf = Math.log(1 + (bags.length - list.length + 0.5) / (list.length + 0.5));
          for (const [i, c] of list) s[i]! += how === "words" ? 1 : (idf * c * 2.2) / (c + 1.2 * (0.25 + (0.75 * bags[i]!.length) / size));
        }
      if (how === "model" || how === "mix") {
        const peak = Math.max(...s) || 1;
        const v = along(m.dirs, weigh(words, m.vocab, at));
        for (let i = 0; i < s.length; i++) s[i] = (how === "mix" ? s[i]! / peak : 0) + 0.45 * Math.max(0, dot(v, m.vecs[i]!));
      }
      return Array.from(s, (v, i) => ({ i, s: v })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s);
    },
  };
}
async function learnSearch(notes: { title: string; folder: string; body: string }[]): Promise<Trained> {
  const list = notes.filter((n) => n.body.replace(/\s+/g, " ").length > 80);
  few(list.length, 20);
  const build = async (texts: string[]) => {
    const bags = texts.map((t) => features(t));
    const vocab = vocabulary(bags, 5000);
    const at = indexOf(vocab);
    const rows = bags.map((b) => weigh(b, vocab, at));
    await breathe();
    const dirs = await directions(rows, vocab.words.length, Math.min(80, Math.floor(texts.length / 3)));
    return { texts, vocab, dirs, vecs: rows.map((r) => Float32Array.from(along(dirs, r))) };
  };
  // The exam: the note is found from its title alone, and the title is not in what it reads. Only
  // titles that speak of their note: at least two real words, half of them in the text.
  const names = new Map<string, number>();
  const name = (t: string) => [...new Set(features(t).filter((w) => /^\p{L}{3,}$/u.test(w)))];
  for (const n of list) names.set(name(n.title).join(" "), (names.get(name(n.title).join(" ")) ?? 0) + 1);
  const blind = index(await build(list.map((n) => n.body)));
  const fair = list
    .map((n, i) => ({ i, q: n.title, w: name(n.title), body: n.body }))
    .filter((a) => a.w.length >= 2 && names.get(a.w.join(" ")) === 1 && ((b) => a.w.filter((w) => b.has(w)).length >= a.w.length / 2)(new Set(features(a.body))));
  const asked = fair.filter((_, i) => i % Math.ceil(fair.length / 200) === 0);
  const exam: LabSearchReport["exam"] = [];
  for (const [who, how] of [["mix", "mix"], ["bm25", "bm25"], ["model", "model"], ["words", "words"]] as const) {
    let [first, five] = [0, 0];
    for (const a of asked) {
      const r = blind.find(a.q, how).slice(0, 5).findIndex((x) => x.i === a.i);
      ((first += Number(r === 0)), (five += Number(r >= 0)));
      await breathe();
    }
    exam.push({ who, first: round(first / (asked.length || 1)), five: round(five / (asked.length || 1)) });
  }
  const m = await build(list.map((n) => `${n.title}\n${n.title}\n${n.body}`));
  const flat = await layout(m.vecs, dot);
  const groupOf = (f: string) => f.split("/")[0] || "/";
  const n = new Map<string, number>();
  for (const x of list) n.set(groupOf(x.folder), (n.get(groupOf(x.folder)) ?? 0) + 1);
  const groups = [...n].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g]) => g);
  const report: LabSearchReport = {
    kind: "search",
    notes: list.length,
    words: m.vocab.words.length,
    dims: m.dirs.length,
    exam,
    total: asked.length,
    map: list.map((x, i) => ({ x: flat[i]![0], y: flat[i]![1], title: x.title.slice(0, 80), group: groups.indexOf(groupOf(x.folder)) })),
    groups,
  };
  const model: SearchModel = {
    notes: list.map((x) => ({ t: x.title, f: x.folder, x: x.body.slice(0, 4000) })),
    vocab: m.vocab,
    dirs: m.dirs.map(pack),
    vecs: pack(Float32Array.from(m.vecs.flatMap((v) => Array.from(v)))),
  };
  const rival = exam.find((e) => e.who === "words")!;
  return { model, report, score: exam[0]!.five, rival: { who: "words", score: rival.five }, rows: list.length };
}

/* ── How long ── */

async function learnTime(rows: { prompt: string; value: number }[]): Promise<Trained> {
  few(rows.length, 15);
  const at = folds(rows.map((r) => features(r.prompt).join(" ")));
  const said: { real: number; told: number }[] = [];
  const plain: number[] = [];
  const close: number[] = [];
  for (let f = 0; f < 5; f++) {
    const train = rows.filter((_, i) => at[i] !== f);
    const test = rows.filter((_, i) => at[i] === f);
    if (!train.length || !test.length) continue;
    const m = await learnNumber(train);
    const mid = median(train.map((r) => r.value));
    const near = nearest(train.map((r) => ({ prompt: r.prompt, answer: String(r.value) })));
    for (const r of test) {
      said.push({ real: r.value, told: guess(m, r.prompt).value });
      plain.push(Math.abs(mid - r.value));
      close.push(Math.abs(Number(near(r.prompt)) - r.value));
    }
  }
  const wrong = said.map((s) => Math.abs(s.told - s.real));
  const model = await learnNumber(rows);
  model.spread = round(Math.max(0.15, quantile(said.map((s) => Math.abs(Math.log(Math.max(0.5, s.told) / Math.max(0.5, s.real)))), 0.8)));
  const scores: LabSmallScore[] = [
    { who: "model", value: round(mean(wrong), 1) },
    { who: "nearest", value: round(mean(close), 1) },
    { who: "median", value: round(mean(plain), 1) },
  ];
  const spread = mean(plain) || 1;
  const good = (e: number) => round(Math.max(0, 1 - e / (spread + e)));
  const rival = scores.slice(1).sort((a, b) => a.value - b.value)[0]!;
  const report: LabGuessReport = {
    kind: "guess",
    unit: "min",
    scores,
    points: said.map((s) => [round(s.real, 1), round(s.told, 1)]),
    words: model.vocab.words.map((w, i) => [w, model.weights[i]!] as [string, number]).filter(([w]) => !w.endsWith("~") && w !== "#").sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 14).map(([w, v]) => [w, round(v, 2)]),
    total: rows.length,
  };
  return { model, report, score: good(scores[0]!.value), rival: { who: rival.who, score: good(rival.value) }, rows: rows.length };
}

/* ── The list ── */

const namesOf = (db: Database.Database) => containerNames(db).map((n) => ({ id: n, label: n }));
export const SMALL: Record<string, SmallDef> = {
  "disk-full": wave(
    (db, option) => {
      const days = diskDays(db);
      const at = option ?? Object.keys(days.at(-1)?.disks ?? {})[0] ?? "";
      const size = days.at(-1)?.disks[at]?.size ?? 0;
      return { points: days.filter((d) => d.disks[at]).map((d) => [d.at, d.disks[at]!.used / 1e9]), step: DAY, ahead: 45, unit: "Go", limit: round((size * 0.95) / 1e9, 1), floor: 0 };
    },
    { need: 14, ready: (db) => n1(db, "SELECT COUNT(*) n FROM host_days"), options: (db) => Object.keys(diskDays(db).at(-1)?.disks ?? {}).map((d) => ({ id: d, label: d })) },
  ),
  "memory-ahead": wave(
    (db) => {
      const points = minutes(db, "mem", 100);
      return { points, ...pace(points), unit: "%", limit: 95, floor: 0 };
    },
    { need: 48, ready: hoursOf },
  ),
  "heat-ahead": wave(
    (db, option) => {
      const points = minutes(db, option === "gpu" ? "gpu_temp" : "cpu_temp");
      return { points, ...pace(points), unit: "°C", limit: option === "gpu" ? 85 : 95, floor: 0 };
    },
    { need: 48, ready: hoursOf, options: () => [{ id: "cpu", label: "cpu" }, { id: "gpu", label: "gpu" }] },
  ),
  "container-memory": wave(
    (db, option) => {
      const points = container(db, option ?? containerNames(db)[0] ?? null);
      return { points, ...pace(points), unit: "Mo", limit: null, floor: 0 };
    },
    { need: 48, ready: (db) => Math.round(n1(db, "SELECT MAX(at) - MIN(at) n FROM docker_samples") / 60), options: namesOf },
  ),
  "spending-ahead": wave((db) => ({ points: weeksSpent(db), step: 7 * DAY, ahead: 6, unit: "€", limit: null, floor: 0 }), { need: 12, ready: (db) => weeksSpent(db).length }),
  "machine-odd": { kind: "odd", need: 144, watch: true, ready: (db) => n1(db, "SELECT COUNT(DISTINCT at / 10) n FROM host_minutes"), learn: ({ db }) => learnMachine(db) },
  "portal-odd": { kind: "odd", need: 500, watch: true, ready: (db) => n1(db, "SELECT COUNT(*) n FROM portal_checks WHERE ok = 1 AND ms IS NOT NULL"), learn: ({ db }) => learnGroups(portalItems(db), { unit: "ms", times: [3, 5, 8, 12], rule: (v) => v > 1000, tight: 0.12 }) },
  "spending-odd": { kind: "odd", need: 60, watch: true, ready: (db) => n1(db, "SELECT COUNT(*) n FROM budget_ops WHERE amount_cents < 0 AND category_id IS NOT NULL AND deleted_at IS NULL AND is_split = 0"), learn: ({ db }) => learnGroups(spendItems(db), { unit: "€", times: [4, 6, 10], rule: (v) => v > 200, tight: 0.25 }) },
  "log-odd": {
    kind: "odd",
    need: 500,
    admin: true,
    watch: true,
    ready: () => null,
    options: namesOf,
    async learn({ agent }, option) {
      if (!agent || !option) throw new LabError("Choisis d'abord un conteneur.");
      return learnLog(await readLog(agent, option));
    },
  },
  "notes-search": { kind: "search", need: 40, admin: true, ready: () => null, learn: async (c) => learnSearch(await readNotes(c, 6000)) },
  "mail-sort": labelled("mails", 60, (db) => n1(db, "SELECT (SELECT COUNT(*) FROM mail_items) + (SELECT COUNT(*) FROM activity WHERE kind IN ('deadline', 'exam', 'file', 'grade', 'prosit', 'timetable')) n")),
  "alert-sort": labelled("events", 60, (db) => n1(db, "SELECT COUNT(*) n FROM hub_events")),
  "spending-sort": labelled("budget", 60, (db) => n1(db, "SELECT COUNT(*) n FROM budget_ops WHERE category_id IS NOT NULL AND cat_source IN ('user', 'rule') AND deleted_at IS NULL AND kind = 'normal' AND is_split = 0")),
  "file-sort": labelled("files", 40, (db) => n1(db, "SELECT COUNT(*) n FROM moodle_items WHERE path IS NOT NULL AND kind IN ('file', 'parcours')")),
  "folder-sort": labelled("folders", 60, () => null, true),
  "task-time": { kind: "guess", need: 30, ready: (db) => taskTimes(db).length, learn: ({ db }) => learnTime(taskTimes(db)) },
};

/* ── Kept, tried, and looking by themselves ── */

interface Row {
  id: string;
  recipe: string;
  kind: LabSmallKind;
  name: string;
  dataset_id: string | null;
  option: string | null;
  rows: number;
  changes: number;
  score: number;
  rival: LabSmallRival | null;
  rival_score: number | null;
  ms: number;
  trained_at: string;
  watch: number;
  job: LabSmall["job"];
  seen_json: string;
}
const COLUMNS = "id, recipe, kind, name, dataset_id, option, rows, changes, score, rival, rival_score, ms, trained_at, watch, job, seen_json";
/** Told at most once in this time about one same thing. */
const HUSH = 12 * HOUR;

export class Smalls {
  readonly sets: Sets;
  private indexes = new Map<string, { at: string; notes: SearchModel["notes"]; index: Index }>();
  private busy = false;
  constructor(
    private db: Database.Database,
    private context: () => Ctx,
    private bus: EventBus,
  ) {
    this.sets = new Sets(db);
  }
  private row(id: string) {
    return this.db.prepare(`SELECT ${COLUMNS} FROM lab_small WHERE id = ?`).get(id) as Row | undefined;
  }
  private json(id: string, what: "model_json" | "report_json") {
    return JSON.parse((this.db.prepare(`SELECT ${what} j FROM lab_small WHERE id = ?`).get(id) as { j: string }).j) as unknown;
  }
  private describe(r: Row): LabSmall {
    const history = this.db.prepare("SELECT at, rows, score, rival FROM lab_small_past WHERE small_id = ? ORDER BY at DESC LIMIT 60").all(r.id) as LabSmall["history"];
    return {
      id: r.id,
      recipe: r.recipe,
      kind: r.kind,
      name: r.name,
      datasetId: r.dataset_id,
      option: r.option,
      at: r.trained_at,
      rows: r.rows,
      score: r.score,
      rival: r.rival ? { who: r.rival, score: r.rival_score ?? 0 } : null,
      watch: !!r.watch,
      ms: r.ms,
      job: r.job,
      fresh: r.dataset_id ? Math.max(0, this.sets.changes(r.dataset_id) - r.changes) : 0,
      history: history.reverse(),
    };
  }
  list(): LabSmall[] {
    return (this.db.prepare(`SELECT ${COLUMNS} FROM lab_small ORDER BY trained_at DESC`).all() as Row[]).map((r) => this.describe(r));
  }
  one(id: string): LabSmallFull | null {
    const r = this.row(id);
    return r ? { ...this.describe(r), report: this.json(id, "report_json") as LabReport } : null;
  }
  /** Learns now. The same idea with the same choice is one model, which gets better: never a second one. */
  async learn(o: { recipe: string; name: string; option?: string | null; dataset?: string | null }): Promise<string> {
    const def = SMALL[o.recipe];
    if (!def) throw new LabError("Introuvable.", 404);
    if (this.busy) throw new LabError("Un petit modèle est déjà en train d'apprendre : quelques secondes.", 409);
    this.busy = true;
    try {
      const option = def.options ? (o.option ?? def.options(this.db)[0]?.id ?? null) : null;
      const old = this.db.prepare(`SELECT ${COLUMNS} FROM lab_small WHERE recipe = ? AND option IS ?`).get(o.recipe, option) as Row | undefined;
      const set = o.dataset ?? old?.dataset_id ?? null;
      if (def.source && !set) throw new LabError("Ses exemples ont été supprimés.", 409);
      const rows = def.source ? (({ train, test }) => [...train, ...test])(this.sets.usable(set!)) : [];
      const changes = set ? this.sets.changes(set) : 0;
      const from = performance.now();
      const t = await def.learn(this.context(), option, rows);
      const ms = Math.round(performance.now() - from);
      const id = old?.id ?? randomUUID();
      const at = new Date().toISOString();
      this.db.transaction(() => {
        this.db
          .prepare(
            `INSERT INTO lab_small (id, recipe, kind, name, dataset_id, option, model_json, report_json, rows, changes, score, rival, rival_score, ms, trained_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET name = excluded.name, dataset_id = excluded.dataset_id, model_json = excluded.model_json, report_json = excluded.report_json, rows = excluded.rows, changes = excluded.changes, score = excluded.score, rival = excluded.rival, rival_score = excluded.rival_score, ms = excluded.ms, trained_at = excluded.trained_at`,
          )
          .run(id, o.recipe, def.kind, o.name || old?.name || o.recipe, set, option, JSON.stringify(t.model), JSON.stringify(t.report), t.rows, changes, t.score, t.rival?.who ?? null, t.rival?.score ?? null, ms, at);
        const last = this.db.prepare("SELECT at, rows FROM lab_small_past WHERE small_id = ? ORDER BY at DESC LIMIT 1").get(id) as { at: string; rows: number } | undefined;
        // One mark a day is enough for those that learn again every hour.
        if (!last || last.at.slice(0, 10) !== at.slice(0, 10) || def.source) this.db.prepare("INSERT INTO lab_small_past (small_id, at, rows, score, rival) VALUES (?, ?, ?, ?, ?)").run(id, at, t.rows, t.score, t.rival?.score ?? null);
        this.db.prepare("DELETE FROM lab_small_past WHERE small_id = ? AND rowid NOT IN (SELECT rowid FROM lab_small_past WHERE small_id = ? ORDER BY at DESC LIMIT 200)").run(id, id);
      })();
      return id;
    } finally {
      this.busy = false;
    }
  }
  again(id: string): Promise<string> {
    const r = this.row(id);
    if (!r) throw new LabError("Introuvable.", 404);
    return this.learn({ recipe: r.recipe, name: r.name, option: r.option, dataset: r.dataset_id });
  }
  /** Closed like what it was made from. */
  admin(id: string): boolean {
    const r = this.row(id);
    return !!r && !!SMALL[r.recipe]?.admin;
  }
  watch(id: string, on: boolean) {
    const r = this.row(id);
    if (!r || !SMALL[r.recipe]?.watch) throw new LabError("Ce modèle ne surveille rien.", 409);
    this.db.prepare("UPDATE lab_small SET watch = ?, seen_json = ? WHERE id = ?").run(on ? 1 : 0, JSON.stringify({ at: Math.round(Date.now() / 1000), told: {} }), id);
  }
  remove(id: string) {
    this.indexes.delete(id);
    return this.db.prepare("DELETE FROM lab_small WHERE id = ?").run(id).changes > 0;
  }
  private search(r: Row) {
    const old = this.indexes.get(r.id);
    if (old?.at === r.trained_at) return old;
    const m = this.json(r.id, "model_json") as SearchModel;
    const vecs = unpack(m.vecs);
    const k = m.dirs.length;
    const made = { at: r.trained_at, notes: m.notes, index: index({ texts: m.notes.map((n) => `${n.t}\n${n.t}\n${n.x}`), vocab: m.vocab, dirs: m.dirs.map(unpack), vecs: m.notes.map((_, i) => vecs.subarray(i * k, (i + 1) * k)) }) };
    this.indexes.set(r.id, made);
    return made;
  }
  try(id: string, text: string, most = 6): LabTried {
    const r = this.row(id);
    if (!r) throw new LabError("Introuvable.", 404);
    if (r.kind === "class") {
      const read = readerOf(this.db, r);
      const labels = read(text).slice(0, 5).map((l) => ({ label: l.label, p: round(l.p) }));
      return { labels, because: read.why(text, labels[0]!.label) };
    }
    if (r.kind === "guess") {
      const g = guess(this.json(id, "model_json") as Guesser, text);
      return { value: round(g.value, 1), low: round(g.low, 1), high: round(g.high, 1), because: g.because };
    }
    if (r.kind === "search") {
      const m = this.search(r);
      const words = new Set(features(text));
      const hits = m.index.find(text, "mix").slice(0, most);
      return {
        found: hits.map(({ i, s }) => {
          const n = m.notes[i]!;
          return { title: n.t, folder: n.f, text: passage(n.x, words), score: round(s) };
        }),
      };
    }
    if (r.recipe === "log-odd") {
      const m = this.json(id, "model_json") as LogModel;
      return { value: novelty(knownOf(m.known), pattern(text)) };
    }
    throw new LabError("Ce modèle ne répond pas à une question.", 409);
  }

  /** Every quarter of an hour: those that look by themselves, and those whose examples changed. */
  async tick(at = Math.round(Date.now() / 1000)): Promise<void> {
    for (const r of this.db.prepare(`SELECT ${COLUMNS} FROM lab_small ORDER BY trained_at`).all() as Row[]) {
      const age = at - Date.parse(r.trained_at) / 1000;
      const def = SMALL[r.recipe];
      if (!def || this.busy) continue;
      try {
        if (r.watch) await this.look(r, at);
        const fresh = r.dataset_id ? this.sets.changes(r.dataset_id) - r.changes : 0;
        if ((r.kind === "forecast" && r.watch && age > HOUR) || (r.kind === "odd" && r.watch && age > DAY) || (r.kind === "class" && ((fresh > 0 && age > HOUR) || fresh >= 10)) || ((r.kind === "search" || r.kind === "guess") && age > DAY)) await this.again(r.id);
      } catch {
        /* the agent is away, or there is not enough yet: next time */
      }
    }
  }
  private async look(r: Row, at: number): Promise<void> {
    const seen = { at: at - HOUR, told: {} as Record<string, number>, ...(JSON.parse(r.seen_json) as { at?: number; told?: Record<string, number> }) };
    const found: { key: string; title: string; data: Record<string, unknown> }[] = [];
    let upTo = at;
    if (r.kind === "forecast") {
      const f = this.json(r.id, "report_json") as LabForecastReport;
      const soon = r.recipe === "disk-full" ? 21 * DAY : 12 * HOUR;
      const day = (t: number) => new Date(t * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
      const hour = (t: number) => new Date(t * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      const last = f.ahead.at(-1);
      const now = f.points.at(-1)?.[1] ?? 0;
      if (f.reach && f.reach - at < soon) found.push({ key: "reach", title: r.recipe === "disk-full" ? `Le disque « ${r.option} » sera presque plein vers le ${day(f.reach)}, à ce rythme.` : `${r.name} : la limite pourrait être atteinte vers ${hour(f.reach)}.`, data: { reach: f.reach, limit: f.limit } });
      // Without a ceiling, what matters is a memory that only grows.
      if (r.recipe === "container-memory" && last && f.chosen !== "last" && last[2] > now * 1.5) found.push({ key: "grow", title: `« ${r.option} » prend de plus en plus de mémoire : ${Math.round(now)} Mo, et sans doute ${Math.round(last[1])} Mo dans ${Math.round((last[0] - at) / HOUR)} heures.`, data: { now, then: last[1] } });
    } else if (r.recipe === "machine-odd") {
      const m = this.json(r.id, "model_json") as HostModel;
      const rows = hostRows(this.db).filter((x) => x.at > seen.at && x.at + 600 <= at);
      upTo = rows.at(-1)?.at ?? seen.at;
      const odd = rows.map((x) => ({ x, s: strange(m, x.v) })).filter((o) => o.s > m.line + 0.03).sort((a, b) => b.s - a.s)[0];
      if (odd) {
        const [what, now, before] = hostWhy(m, odd.x.v).split("|") as [string, string, string];
        const word = { cpu: "processeur", mem: "mémoire", gpu: "carte graphique", cpuTemp: "température du processeur", gpuTemp: "température de la carte" }[what];
        found.push({ key: what, title: `Le serveur ne se comporte pas comme d'habitude : ${word} à ${now}, d'ordinaire ${before}.`, data: { what, now, before, score: round(odd.s) } });
      }
    } else if (r.recipe === "portal-odd") {
      const m = this.json(r.id, "model_json") as GroupModel;
      const items = portalItems(this.db, Math.floor(seen.at / 60));
      const slow = new Map<string, Item[]>();
      for (const i of items) if (oddness(m, i) > m.line) (slow.get(i.group) ?? slow.set(i.group, []).get(i.group)!).push(i);
      // One slow answer is nothing: two in the same quarter of an hour is a sign.
      for (const [g, l] of slow) if (l.length >= 2) found.push({ key: g, title: `« ${l[0]!.title} » répond beaucoup plus lentement que d'habitude : ${Math.round(median(l.map((i) => i.value)))} ms au lieu de ${Math.round(Math.exp(m.groups[g]!.mid))}.`, data: { portal: g } });
    } else if (r.recipe === "spending-odd") {
      const m = this.json(r.id, "model_json") as GroupModel;
      for (const i of spendItems(this.db, new Date(seen.at * 1000).toISOString())) if (oddness(m, i) > m.line) found.push({ key: `${i.group}:${i.title}`, title: `Dépense inhabituelle : ${i.title}, ${Math.round(i.value)} €, d'ordinaire autour de ${Math.round(Math.exp(m.groups[i.group]!.mid))} € dans cette catégorie.`, data: { label: i.title } });
    } else if (r.recipe === "log-odd" && r.option) {
      const agent = this.context().agent;
      if (!agent) return;
      const m = this.json(r.id, "model_json") as LogModel;
      const known = knownOf(m.known);
      const lines = await readLog(agent, r.option, new Date(seen.at * 1000).toISOString());
      const odd = new Map<string, string>();
      for (const l of lines) {
        const p = pattern(l.text);
        if (novelty(known, p) > m.line) odd.set(p, l.text);
      }
      if (odd.size) found.push({ key: "new", title: `« ${r.option} » écrit ${odd.size === 1 ? "une chose jamais vue" : `${odd.size} choses jamais vues`} : ${[...odd.values()][0]!.slice(0, 160)}`, data: { container: r.option, lines: [...odd.values()].slice(0, 5).map((l) => l.slice(0, 300)) } });
    }
    for (const f of found.slice(0, 3)) {
      if (at - (seen.told[f.key] ?? 0) < HUSH) continue;
      seen.told[f.key] = at;
      this.bus.publish({ type: r.kind === "forecast" ? "lab.forecast" : "lab.odd", title: f.title, level: "warn", source: "lab", data: { small: r.id, recipe: r.recipe, ...f.data } });
    }
    for (const [k, t] of Object.entries(seen.told)) if (at - t > 7 * DAY) delete seen.told[k];
    this.db.prepare("UPDATE lab_small SET seen_json = ? WHERE id = ?").run(JSON.stringify({ at: upTo, told: seen.told }), r.id);
  }
}
/** The part of a note that speaks the most of what was asked. */
export function passage(text: string, words: Set<string>, size = 420): string {
  const parts = text.split(/\n{2,}|\n(?=#)/).map((p) => p.trim()).filter(Boolean);
  let [best, topScore] = [0, -1];
  parts.forEach((p, i) => {
    const s = new Set(features(p).filter((w) => words.has(w))).size;
    if (s > topScore) ((topScore = s), (best = i));
  });
  let out = parts[best] ?? "";
  for (let i = best + 1; i < parts.length && out.length < size * 0.6; i++) out += `\n${parts[i]}`;
  return out.slice(0, size);
}
