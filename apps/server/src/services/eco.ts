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
}
export const ECO_DEFAULT: EcoSettings = { night: { on: false, from: "01:00", to: "07:30" }, heat: { on: false, above: 85 }, containers: [] };
export type EcoWhy = "night" | "heat" | "manual";
interface EcoState {
  paused: string[];
  why: EcoWhy | null;
  since: string | null;
  /** Woken by hand during the night: left alone until the next one. */
  skipNight: string | null;
  coolSince: string | null;
}
const EMPTY: EcoState = { paused: [], why: null, since: null, skipNight: null, coolSince: null };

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

  async sleep(why: EcoWhy, now = new Date()) {
    const st = this.state();
    if (st.paused.length || !this.agent) return st;
    const all = await this.agent.get<{ name: string; state: string; self: boolean }[]>("/docker/containers");
    const paused: string[] = [];
    for (const name of this.settings().containers) {
      const c = all.find((x) => x.name === name);
      if (c?.state !== "running" || c.self) continue;
      try {
        await this.agent.post("/docker/action", { name, action: "pause" });
        paused.push(name);
        // Written after each one: a crash in the middle never forgets a frozen container.
        this.set({ paused, why, since: now.toISOString(), coolSince: null });
      } catch {
        /* the others still sleep */
      }
    }
    if (paused.length)
      this.bus.publish({
        type: "eco.sleep",
        title: `${why === "heat" ? "Trop chaud" : "Mode éco"} : ${paused.length} conteneur${paused.length > 1 ? "s" : ""} en pause.`,
        level: why === "heat" ? "warn" : "info",
        data: { why, containers: paused },
      });
    return this.state();
  }

  async wake(manual = false, now = new Date()) {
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
    this.set({ paused: left, why: left.length ? st.why : null, since: left.length ? st.since : null, coolSince: null, ...(manual && st.why === "night" ? { skipNight: now.toISOString() } : {}) });
    if (st.paused.length > left.length) this.bus.publish({ type: "eco.wake", title: "Les conteneurs en pause sont repartis.", data: { containers: st.paused } });
    return this.state();
  }

  async tick(now = new Date()) {
    if (!this.agent) return;
    const s = this.settings();
    const st = this.state();
    const night = s.night.on && inWindow(now, s.night.from, s.night.to);
    if (!night && st.skipNight) this.set({ skipNight: null });
    if (st.why === "night" && !night) return void (await this.wake(false, now));
    if (night && !st.paused.length && !st.skipNight) return void (await this.sleep("night", now));
    if (!s.heat.on) {
      if (st.why === "heat") await this.wake(false, now);
      return;
    }
    const m = await this.agent.get<{ cpu: { temp: number | null }; gpu: { temp: number } | null }>("/metrics");
    const t = Math.max(m.cpu.temp ?? 0, m.gpu?.temp ?? 0);
    if (!st.paused.length && t >= s.heat.above) await this.sleep("heat", now);
    else if (st.why === "heat") {
      // Back only after ten cool minutes, so it does not swing on and off.
      if (t > s.heat.above - 12) this.set({ coolSince: null });
      else if (!st.coolSince) this.set({ coolSince: now.toISOString() });
      else if (now.getTime() - Date.parse(st.coolSince) >= 10 * 60_000) await this.wake(false, now);
    }
  }
}
