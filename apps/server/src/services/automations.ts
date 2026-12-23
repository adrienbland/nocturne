import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { localDate } from "../lib/time.js";
import { type EventBus, EVENT_TYPE_RE, type HubEvent } from "./events.js";

/**
 * "When this happens, do that." A rule listens to one type of event (or a family, "container.*")
 * and runs one action. A rule on "manual" is a quick action: a button in the app or on the phone.
 * A rule on "schedule" runs at a given hour, on the chosen days.
 */

export const RULE_ACTIONS = ["notify", "container", "stack", "game", "eco", "webhook", "capture", "backup", "chaos"] as const;
export type RuleAction = (typeof RULE_ACTIONS)[number];
export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  onType: string;
  contains: string | null;
  action: RuleAction;
  params: Record<string, string>;
  cooldownS: number;
  /** Rules on "schedule": local time "HH:MM", and the days ("12345", Monday is 1). */
  at: string | null;
  days: string | null;
  lastRunAt: string | null;
  lastResult: string | null;
}
export type RuleInput = Pick<Rule, "name" | "enabled" | "onType" | "contains" | "action" | "params" | "cooldownS"> & Partial<Pick<Rule, "at" | "days">>;
export type Actions = Record<RuleAction, (params: Record<string, string>, e: HubEvent) => Promise<string | void>>;

/** "{title}", "{type}" and "{data.name}" replaced by what happened. */
export const fill = (s: string, e: HubEvent) =>
  s.replace(/\{(title|type|data\.([\w-]{1,40}))\}/g, (_m, k: string, d?: string) => (d ? String(e.data[d] ?? "") : k === "title" ? e.title : e.type));

export const okPattern = (s: string) => s === "manual" || s === "schedule" || s === "*" || EVENT_TYPE_RE.test(s) || /^[a-z0-9_-]{1,40}(\.[a-z0-9_-]{1,40})*\.\*$/.test(s);
export const matches = (pattern: string, type: string) => pattern === "*" || pattern === type || (pattern.endsWith(".*") && type.startsWith(pattern.slice(0, -1)));

interface Row {
  id: string;
  name: string;
  enabled: number;
  on_type: string;
  contains: string | null;
  action: RuleAction;
  params_json: string;
  cooldown_s: number;
  at_time: string | null;
  days: string | null;
  last_run_at: string | null;
  last_result: string | null;
}
const shape = (r: Row): Rule => ({
  id: r.id,
  name: r.name,
  enabled: !!r.enabled,
  onType: r.on_type,
  contains: r.contains,
  action: r.action,
  params: JSON.parse(r.params_json) as Record<string, string>,
  cooldownS: r.cooldown_s,
  at: r.at_time,
  days: r.days,
  lastRunAt: r.last_run_at,
  lastResult: r.last_result,
});

export class Automations {
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private actions: Actions,
  ) {
    bus.subscribe((e) => void this.on(e));
  }

  list = () => (this.db.prepare("SELECT * FROM hub_rules ORDER BY created_at").all() as Row[]).map(shape);
  get(id: string) {
    const r = this.db.prepare("SELECT * FROM hub_rules WHERE id = ?").get(id) as Row | undefined;
    return r ? shape(r) : null;
  }
  save(id: string | null, r: RuleInput) {
    const key = id ?? randomUUID();
    const v = [r.name, r.enabled ? 1 : 0, r.onType, r.contains || null, r.action, JSON.stringify(r.params), r.cooldownS, r.at ?? null, r.days ?? null];
    if (id) this.db.prepare("UPDATE hub_rules SET name = ?, enabled = ?, on_type = ?, contains = ?, action = ?, params_json = ?, cooldown_s = ?, at_time = ?, days = ? WHERE id = ?").run(...v, id);
    else
      this.db
        .prepare("INSERT INTO hub_rules (name, enabled, on_type, contains, action, params_json, cooldown_s, at_time, days, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(...v, key, new Date().toISOString());
    return this.get(key)!;
  }
  remove = (id: string) => this.db.prepare("DELETE FROM hub_rules WHERE id = ?").run(id).changes > 0;

  /** Runs one rule now, whatever triggered it; the outcome is kept on the rule. */
  async run(r: Rule, e: HubEvent): Promise<{ ok: boolean; result: string }> {
    this.db.prepare("UPDATE hub_rules SET last_run_at = ? WHERE id = ?").run(new Date().toISOString(), r.id);
    let ok = true;
    let result: string;
    try {
      result = (await this.actions[r.action](r.params, e)) || "Fait.";
    } catch (err) {
      ok = false;
      result = (err as Error).message.slice(0, 300);
    }
    this.db.prepare("UPDATE hub_rules SET last_result = ? WHERE id = ?").run(ok ? result : `Échec : ${result}`, r.id);
    // The source "automation" keeps rules from answering one another for ever.
    this.bus.publish({ type: ok ? "rule.done" : "rule.failed", source: "automation", level: ok ? "info" : "error", title: `${r.name} : ${result}`, data: { rule: r.name } });
    return { ok, result };
  }

  /** A quick action pressed in the app or on the phone. */
  press(r: Rule) {
    return this.run(r, { id: 0, at: new Date().toISOString(), type: "manual", source: "nocturne", title: r.name, level: "info", data: {} });
  }

  /** Every minute: the rules whose hour has come. Up to ten minutes late, in case the machine was busy; never twice the same day. */
  async tick(now = new Date()) {
    const day = String(((now.getDay() + 6) % 7) + 1);
    const minutes = now.getHours() * 60 + now.getMinutes();
    for (const r of this.list()) {
      if (!r.enabled || r.onType !== "schedule" || !r.at || !(r.days ?? "1234567").includes(day)) continue;
      const late = minutes - (Number(r.at.slice(0, 2)) * 60 + Number(r.at.slice(3, 5)));
      if (late < 0 || late > 10) continue;
      const start = new Date(`${localDate(now)}T${r.at}:00`).getTime();
      if (r.lastRunAt && Date.parse(r.lastRunAt) >= start) continue;
      await this.run(r, { id: 0, at: now.toISOString(), type: "schedule", source: "nocturne", title: r.name, level: "info", data: {} });
    }
  }

  private async on(e: HubEvent) {
    if (e.source === "automation") return;
    for (const r of this.list()) {
      if (!r.enabled || r.onType === "manual" || r.onType === "schedule" || !matches(r.onType, e.type)) continue;
      if (r.contains && !`${e.title} ${JSON.stringify(e.data)}`.toLowerCase().includes(r.contains.toLowerCase())) continue;
      if (r.cooldownS && r.lastRunAt && Date.now() - Date.parse(r.lastRunAt) < r.cooldownS * 1000) continue;
      await this.run(r, e);
    }
  }
}
