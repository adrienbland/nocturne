import type Database from "better-sqlite3";
import { getState, setState } from "../lib/state.js";
import type { Agent } from "./agent.js";
import type { EventBus } from "./events.js";

/**
 * The quiet mode: at night, or when the machine is too hot, the chosen containers are paused
 * (frozen in memory, back in a second). Only what it paused itself is ever woken up.
 */

export interface EcoSettings {
  night: { on: boolean; from: string; to: string };
  heat: { on: boolean; above: number };
  containers: string[];
  /** While it sleeps, the machine itself saves power; its profile comes back with the containers. */
  saver?: boolean;
}
export const ECO_DEFAULT: EcoSettings = { night: { on: false, from: "01:00", to: "07:30" }, heat: { on: false, above: 85 }, containers: [], saver: true };
/** Above this share of a core a container is working for someone: left alone, looked at again later. */
const BUSY = 0.25;
export type EcoWhy = "night" | "heat" | "manual";
interface EcoState {
  paused: string[];
  why: EcoWhy | null;
  since: string | null;
  /** Woken by hand during the night: left alone until the next one. */
  skipNight: string | null;
  coolSince: string | null;
  /** Still at work when the night began. */
  waiting: string[];
  /** The power profile to give back. */
  profile: string | null;
  /** Woken, but the agent did not answer for all of it: tried again every minute. */
  waking: boolean;
}
const EMPTY: EcoState = { paused: [], why: null, since: null, skipNight: null, coolSince: null, waiting: [], profile: null, waking: false };

const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
/** Is `now` between the two hours, midnight included? */
export function inWindow(now: Date, from: string, to: string) {
  const m = now.getHours() * 60 + now.getMinutes();
  const [a, b] = [mins(from), mins(to)];
  return a === b ? false : a < b ? m >= a && m < b : m >= a || m < b;
}

export class Eco {
  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private agent: Agent | null,
  ) {}
  settings = () => ({ ...ECO_DEFAULT, ...getState<Partial<EcoSettings>>(this.db, "eco.settings", {}) });
  state = () => ({ ...EMPTY, ...getState<Partial<EcoState>>(this.db, "eco.state", {}) });
  save(s: EcoSettings) {
    setState(this.db, "eco.settings", s);
  }
  private set(p: Partial<EcoState>) {
    setState(this.db, "eco.state", { ...this.state(), ...p });
  }

  /** One change at a time: a press during the minute's round waits for it to end. */
  private turn: Promise<unknown> = Promise.resolve();
  private alone<T>(f: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(f);
    this.turn = mine.catch(() => undefined);
    return mine;
  }
  sleep = (why: EcoWhy, now = new Date()) => this.alone(() => this.doSleep(why, now));
  wake = (manual = false, now = new Date()) => this.alone(() => this.doWake(manual, now));
  tick = (now = new Date()) => this.alone(() => this.doTick(now));

  private async doSleep(asked: EcoWhy, now: Date) {
    const st = this.state();
    // Already asleep for a reason: that reason decides when it wakes, not the last hand to press.
    const why = st.why ?? asked;
    const hot = asked === "heat";
    if (!this.agent || (st.why && !st.waiting.length && !hot)) return st;
    if (st.waking) this.set({ waking: false });
    const s = this.settings();
    const all = await this.agent.get<{ name: string; state: string; self: boolean }[]>("/docker/containers");
    // The heat does not wait, nor does a hand: only the night is polite.
    // What it froze and someone woke by hand since is left alone.
    const list = st.why ? (hot ? s.containers.filter((n) => !st.paused.includes(n)) : st.waiting) : s.containers;
    const awake = list.some((n) => all.some((x) => x.name === n && x.state === "running" && !x.self));
    const use = asked === "night" && awake ? await this.agent.get<Record<string, { cpu: number }>>("/docker/stats").catch(() => ({}) as Record<string, { cpu: number }>) : {};
    const paused = [...st.paused];
    const waiting: string[] = [];
    const fresh: string[] = [];
    for (const name of list) {
      const c = all.find((x) => x.name === name);
      if (c?.state !== "running" || c.self) continue;
      if ((use[name]?.cpu ?? 0) > BUSY) {
        waiting.push(name);
        continue;
      }
      try {
        await this.agent.post("/docker/action", { name, action: "pause" });
        paused.push(name);
        fresh.push(name);
        // Written after each one: a crash in the middle never forgets a frozen container.
        this.set({ paused, why, since: st.since ?? now.toISOString(), coolSince: null });
      } catch {
        /* the others still sleep */
      }
    }
    if (!st.why && s.saver && (paused.length || waiting.length || why !== "manual")) {
      const p = await this.agent.get<{ profile: string | null; profiles: string[] }>("/power").catch(() => null);
      if (p?.profile && p.profile !== "power-saver" && p.profiles.includes("power-saver")) {
        this.set({ profile: p.profile, why, since: st.since ?? now.toISOString() });
        await this.agent.post("/power", { profile: "power-saver" }).catch(() => this.set({ profile: null }));
      }
    }
    if (paused.length || waiting.length) this.set({ why, waiting, since: st.since ?? now.toISOString() });
    // The last one still at work stopped by itself: nothing sleeps, unless the machine saves power.
    else if (st.waiting.length) this.set({ waiting, ...(st.profile ? {} : { why: null, since: null }) });
    if (fresh.length)
      this.bus.publish({
        type: "eco.sleep",
        title: `${hot ? "Trop chaud" : "Mode éco"} : ${fresh.length} conteneur${fresh.length > 1 ? "s" : ""} en pause${waiting.length ? `, ${waiting.length} encore au travail` : ""}.`,
        level: hot ? "warn" : "info",
        data: { why, containers: fresh, waiting },
      });
    return this.state();
  }

  private async doWake(manual: boolean, now: Date) {
    const st = this.state();
    const left: string[] = [];
    if (this.agent)
      for (const name of st.paused)
        try {
          await this.agent.post("/docker/action", { name, action: "unpause" });
        } catch {
          const c = await this.agent.get<{ name: string; state: string }[]>("/docker/containers").catch(() => null);
          // Gone, or already running again: nothing to wake. Still paused, or unknown: tried again.
          if (!c || c.some((x) => x.name === name && x.state === "paused")) left.push(name);
        }
    let profile = st.profile;
    if (profile && this.agent)
      try {
        // Changed by hand meanwhile: that choice stays.
        if ((await this.agent.get<{ profile: string | null }>("/power")).profile === "power-saver") await this.agent.post("/power", { profile });
        profile = null;
      } catch {
        /* kept, and given back at the next round */
      }
    const done = !left.length && !profile;
    this.set({ paused: left, why: done ? null : st.why, since: done ? null : st.since, coolSince: null, waiting: [], profile, waking: !done, ...(manual && st.why === "night" ? { skipNight: now.toISOString() } : {}) });
    if (st.paused.length > left.length) this.bus.publish({ type: "eco.wake", title: "Les conteneurs en pause sont repartis.", data: { containers: st.paused } });
    return this.state();
  }

  private async doTick(now: Date) {
    if (!this.agent) return;
    if (this.state().waking) return void (await this.doWake(false, now));
    const s = this.settings();
    const st = this.state();
    const night = s.night.on && inWindow(now, s.night.from, s.night.to);
    if (!night && st.skipNight) this.set({ skipNight: null });
    if (st.why === "night" && !night) return void (await this.doWake(false, now));
    // Before the night's round, which waits for busy containers: the heat does not.
    const m = s.heat.on ? await this.agent.get<{ cpu: { temp: number | null }; gpu: { temp: number } | null }>("/metrics").catch(() => null) : null;
    const t = m && Math.max(m.cpu.temp ?? 0, m.gpu?.temp ?? 0);
    if (t !== null && t >= s.heat.above && st.why !== "heat") return void (await this.doSleep("heat", now));
    if (night && !st.skipNight && (!st.why || (st.why === "night" && st.waiting.length))) return void (await this.doSleep("night", now));
    if (!s.heat.on) {
      if (st.why === "heat") await this.doWake(false, now);
      return;
    }
    if (st.why === "heat" && t !== null) {
      // Back only after ten cool minutes, so it does not swing on and off.
      if (t > s.heat.above - 12) this.set({ coolSince: null });
      else if (!st.coolSince) this.set({ coolSince: now.toISOString() });
      else if (now.getTime() - Date.parse(st.coolSince) >= 10 * 60_000) await this.doWake(false, now);
    }
  }
}
