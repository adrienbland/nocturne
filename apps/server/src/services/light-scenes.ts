import type Database from "better-sqlite3";
import type { Job, LightEffect, LightMoment, LightPicture, LightScene } from "@nocturne/shared";
import type { Agent } from "./agent.js";
import type { EventBus, HubEvent } from "./events.js";
import { dim, EXPIRES_MS, type LightHub, mix, PLACES } from "./lights.js";

/** What the keyboard says: a focus session that fills a row, a build, an alert, a deadline, the realm. */

/** Colours for lamps: saturated, or they all look white. */
export const LED = { crimson: "#ff0018", ember: "#ff5000", gold: "#ffa800", sage: "#00ff50", ivory: "#fff0d0", blue: "#0050ff", ice: "#00c8ff" } as const;
const STAT: Record<string, string> = { arcana: LED.blue, forge: LED.ember, dominion: LED.gold, vitality: LED.sage };

const row = (r: number) => Object.entries(PLACES).filter(([c, [, y]]) => y === r && c !== "Fn").sort((a, b) => a[1][0] - b[1][0]).map(([c]) => c);
const FUNCTION = row(-1).slice(1, 13);
const NUMBERS = row(0).slice(0, 13);
const TOP = row(1).slice(1, 13);
const NIGHT = "#000000";

/** A row that fills from left to right: whole keys are done, the one under way is half lit, the rest is only guessed. */
export function gauge(keys: string[], share: number, colour: string): LightPicture {
  const full = Math.min(1, Math.max(0, share)) * keys.length;
  return { base: NIGHT, keys: Object.fromEntries(keys.map((k, i) => [k, i + 1 <= full ? colour : i < full ? dim(colour, 0.35) : dim(colour, 0.06)])) };
}
export const focusPicture = (share: number, stat?: string) => gauge(NUMBERS, share, (stat && STAT[stat]) || LED.ivory);
/** The last hour before a deadline: twelve keys of five minutes that go out one by one, warmer and warmer. */
export const deadlinePicture = (minutes: number) => gauge(FUNCTION, minutes / 60, minutes <= 15 ? LED.crimson : minutes <= 30 ? LED.ember : LED.gold);
export const buildPicture = (): LightPicture => ({ base: NIGHT, keys: Object.fromEntries(TOP.map((k) => [k, dim(LED.ember, 0.3)])) });
export const alertPicture = (): LightPicture => ({ base: dim(LED.crimson, 0.08), keys: Object.fromEntries([...FUNCTION, "Escape"].map((k) => [k, LED.crimson])) });

/** The light of the hour, as in the app: ember at dawn, ivory by day, crimson at dusk and at night. */
export function moodPicture(now: Date): LightPicture {
  const h = now.getHours() + now.getMinutes() / 60;
  const [top, low] = h >= 5 && h < 9 ? [LED.gold, LED.ember] : h >= 9 && h < 17 ? [LED.ivory, LED.gold] : h >= 17 && h < 21 ? [LED.ember, LED.crimson] : [LED.blue, LED.crimson];
  return {
    base: dim(low, 0.1),
    keys: Object.fromEntries(Object.entries(PLACES).map(([c, [, y]]) => [c, dim(mix(top, low, Math.min(1, (y + 1) / 5)), 0.28)])),
  };
}

const wave = (color: string, ms = 900, from?: string): LightEffect => ({ wave: { color, ms, ...(from ? { from } : {}) } });
const flash = (color: string, ms = 350, keys?: string[]): LightEffect => ({ flash: { color, ms, ...(keys ? { keys } : {}) } });

/** The show of the test button: the fingers' columns, a wave, an error, the end. */
export const DEMO: { at: number; m: LightPicture | LightEffect }[] = [
  { at: 0, m: { base: NIGHT, keys: Object.fromEntries(Object.entries(PLACES).map(([c, [x]]) => [c, [LED.crimson, LED.ember, LED.gold, LED.sage, LED.ice, LED.blue][Math.min(5, Math.floor((x / 15) * 6))]!])) } },
  { at: 1500, m: wave(LED.ivory, 1100, "KeyF") },
  { at: 2900, m: flash(LED.crimson, 400) },
  { at: 3500, m: wave(LED.gold, 1100, "KeyJ") },
];
export const DEMO_MS = 5000;

/** What each scene looks like, in a few seconds, for the page of the lights. */
export function sceneDemo(scene: LightScene, now = new Date()): { steps: { at: number; m: LightPicture | LightEffect }[]; ms: number } {
  const dark = (c: string): LightPicture => ({ base: dim(c, 0.05), keys: {} });
  switch (scene) {
    case "typing":
      return { steps: DEMO, ms: DEMO_MS };
    case "focus":
      return { steps: Array.from({ length: 27 }, (_, i) => ({ at: i * 110, m: focusPicture(i / 26) })), ms: 3800 };
    case "deadline":
      return { steps: Array.from({ length: 25 }, (_, i) => ({ at: i * 120, m: deadlinePicture(60 - i * 2.5) })), ms: 3800 };
    case "build":
      return { steps: [{ at: 0, m: buildPicture() }, { at: 200, m: wave(LED.ember, 1200) }, { at: 1900, m: wave(LED.sage, 1100) }], ms: 3400 };
    case "alert":
      return { steps: [{ at: 0, m: alertPicture() }, { at: 30, m: flash(LED.crimson, 500) }], ms: 2600 };
    case "games":
      return { steps: [{ at: 0, m: dark(LED.sage) }, { at: 50, m: wave(LED.sage, 1000, "KeyF") }, { at: 1500, m: wave(LED.blue, 1000, "KeyJ") }], ms: 2900 };
    case "realm":
      return { steps: [{ at: 0, m: dark(LED.gold) }, { at: 50, m: wave(LED.crimson, 600) }, { at: 1000, m: wave(LED.gold, 1000) }, { at: 2100, m: wave(LED.ivory, 1200) }], ms: 3600 };
    case "mood":
      return { steps: [{ at: 0, m: moodPicture(now) }], ms: 3000 };
  }
}

/** What an event of the hub looks like; null: it stays quiet. */
export function onEvent(e: Pick<HubEvent, "type" | "level">): { scene: LightScene; do: "running" | "over" | "alert" | "effects"; effects: LightEffect[] } | null {
  const [area = "", what = ""] = [e.type.split(".")[0], e.type.split(".").slice(1).join(".")];
  if (["build", "deploy", "release", "preview", "lab"].includes(area) || e.type === "docker.build") {
    if (/start|running|began/.test(what)) return { scene: "build", do: "running", effects: [wave(LED.ember, 1200)] };
    if (e.level === "error" || /fail|refused/.test(what)) return { scene: "build", do: "over", effects: [flash(LED.crimson, 500), flash(LED.crimson, 700)] };
    if (e.level === "success" || /done|ready|finish|publish|success|active/.test(what)) return { scene: "build", do: "over", effects: [wave(LED.sage, 1100)] };
    return null;
  }
  if (area === "game") {
    if (what === "joined") return { scene: "games", do: "effects", effects: [wave(LED.sage, 1000, "KeyF")] };
    if (what === "left") return { scene: "games", do: "effects", effects: [wave(LED.blue, 1000, "KeyJ")] };
    if (what === "started") return { scene: "games", do: "effects", effects: [wave(LED.ice, 1200)] };
    if (what === "crashed" || e.level === "error") return { scene: "games", do: "effects", effects: [flash(LED.crimson, 600)] };
    if (what === "stopped") return { scene: "games", do: "effects", effects: [wave(dim(LED.blue, 0.5), 1200)] };
    return null;
  }
  if (e.type === "learn.typing_record") return { scene: "realm", do: "effects", effects: [wave(LED.gold, 1100)] };
  if (e.type === "relic.found") return { scene: "realm", do: "effects", effects: [wave(LED.gold, 1200), wave(LED.blue, 1200)] };
  if (e.level === "error" || (e.level === "warn" && ["network", "honeypot", "container"].includes(area))) return { scene: "alert", do: "alert", effects: [flash(LED.crimson, 500)] };
  return null;
}

/** What the page saw; null when it asks for something else than an effect. */
export function onMoment(m: LightMoment): LightEffect[] | null {
  const own = (m.stat && STAT[m.stat]) || LED.ivory;
  switch (m.kind) {
    case "stamp":
      return [wave(own, 700, "Space")];
    case "level":
      return [wave(LED.gold, 1000), wave(LED.ivory, 1200)];
    case "blow":
      return [wave(LED.crimson, 600)];
    case "slain":
      return [flash(LED.crimson, 500), wave(LED.gold, 1300)];
    case "relic":
      return [wave(LED.gold, 1200), wave(LED.blue, 1200)];
    case "secret":
      return [wave(LED.ice, 1300)];
    default:
      return null;
  }
}

const ALERT_MS = 12_000;
/** A build nobody hears of any more is not under way. */
const BUILD_MS = 20 * 60_000;

/** Listens to the app and draws. Does nothing while no keyboard is there to be lit. */
export class LightScenes {
  private builds = new Map<string, number>();
  private jobs = new Set<string>();

  constructor(
    private db: Database.Database,
    private hub: LightHub,
    bus: EventBus,
    private agent: Agent | null,
  ) {
    bus.subscribe((e) => this.hear(e));
    hub.onChange = () => this.tick();
  }

  hear(e: Pick<HubEvent, "type" | "level">) {
    const r = onEvent(e);
    if (!r || !this.hub.may(r.scene) || !this.hub.watched()) return;
    if (r.do === "running" || r.do === "over") {
      const area = e.type.split(".")[0]!;
      if (r.do === "running") this.builds.set(area, Date.now());
      else this.builds.delete(area);
      this.build();
    }
    if (r.do === "alert") this.hub.show("alert", "event", alertPicture(), ALERT_MS);
    for (const x of r.effects) this.hub.play(r.scene, x);
  }

  moment(m: LightMoment, now = new Date()) {
    if (m.kind === "focus") return this.focus(now);
    if (m.kind === "gone") return this.hub.show("mood", "page", null);
    if (m.kind === "page") return this.hub.show("mood", "page", moodPicture(now));
    for (const e of onMoment(m) ?? []) this.hub.play("realm", e);
  }

  private build() {
    const now = Date.now();
    for (const [k, at] of this.builds) if (now - at > BUILD_MS) this.builds.delete(k);
    const on = this.builds.size + this.jobs.size > 0;
    this.hub.show("build", "work", on ? buildPicture() : null);
    return on;
  }
  private focus(now: Date) {
    const s = this.db.prepare("SELECT stat, started_at, ends_at FROM focus_sessions WHERE status = 'running' AND ends_at > ? LIMIT 1").get(now.toISOString()) as
      { stat: string; started_at: string; ends_at: string } | undefined;
    const [from, to] = s ? [Date.parse(s.started_at), Date.parse(s.ends_at)] : [0, 1];
    this.hub.show("focus", "session", s ? focusPicture((now.getTime() - from) / (to - from), s.stat) : null, s ? Math.min(EXPIRES_MS, to - now.getTime()) : undefined);
  }
  private deadline(now: Date) {
    const d = this.db.prepare("SELECT due_at FROM deadlines WHERE completed = 0 AND due_at > ? AND due_at <= ? ORDER BY due_at LIMIT 1").get(now.toISOString(), new Date(now.getTime() + 3_600_000).toISOString()) as
      { due_at: string } | undefined;
    this.hub.show("deadline", "next", d ? deadlinePicture((Date.parse(d.due_at) - now.getTime()) / 60_000) : null);
  }

  /** Once a minute, and when a keyboard comes or a choice changes. */
  tick(now = new Date()) {
    if (!this.hub.watched()) return;
    if (this.hub.may("focus", now)) this.focus(now);
    if (this.hub.may("deadline", now)) this.deadline(now);
    if (this.hub.may("build", now) && this.build()) this.hub.play("build", wave(LED.ember, 1500));
    this.hub.render();
  }

  /** The work of the server's agent (images downloaded, services started). */
  async look() {
    if (!this.agent || !this.hub.may("build") || !this.hub.watched()) return;
    const list = await this.agent.get<Job[]>("/docker/jobs");
    const busy = new Set(list.filter((j) => j.state === "running").map((j) => j.id));
    for (const id of this.jobs)
      if (!busy.has(id)) {
        const failed = list.find((j) => j.id === id)?.state === "failed";
        this.hear({ type: failed ? "build.failed" : "build.done", level: failed ? "error" : "success" });
      }
    this.jobs = busy;
    this.build();
  }
}
