import type Database from "better-sqlite3";
import type { KeyboardLights, LightEffect, LightMessage, LightOutput, LightPicture, LightScene, LightSettings, LightsState } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import type { Agent } from "./agent.js";
import { inWindow } from "./eco.js";

/**
 * The keyboard lights. Every part of the app gives its picture or its effect to the hub; the hub
 * decides which one is shown, and sends it to the keyboards that are there: a PC, through its small
 * relay (GET /api/v1/lights), and the server laptop, through the agent.
 */

export const SCENES = ["typing", "focus", "build", "alert", "deadline", "games", "realm", "mood"] as const satisfies readonly LightScene[];
/** Who wins when several want the keyboard. */
const RANK: Record<LightScene, number> = { typing: 100, alert: 80, build: 60, games: 50, focus: 40, realm: 30, deadline: 20, mood: 10 };
const DEFAULTS: LightSettings = {
  outputs: {},
  scenes: { typing: true, focus: false, build: false, alert: false, deadline: false, games: false, realm: false, mood: false },
  brightness: 1,
  quiet: { on: false, from: "23:00", to: "07:00" },
};
/** Without news, a picture goes: a page closed without saying so leaves no light behind. */
export const EXPIRES_MS = 5 * 60_000;
/** A picture that stays is said again: the relay gives up a keyboard nobody speaks about for 5 minutes. */
const REPEAT_MS = 60_000;
/** One writing takes a keyboard about 20 ms, and its maker asks for some rest between two. */
const PER_SECOND = 16;
const BURST = 4;

const HEX = /^#[0-9a-f]{6}$/i;
const CODE = /^[A-Za-z0-9]{1,20}$/;
const ms = (v: unknown, or: number) => Math.min(5000, Math.max(50, Math.round(Number(v) || or)));

/** What came from outside, made safe; null when it is not a message. */
export function cleanMessage(v: unknown): LightMessage | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, Record<string, unknown> | string | boolean | undefined>;
  if (m.off === true) return { off: true };
  if (m.flash && typeof m.flash === "object") {
    const { color, keys } = m.flash;
    if (typeof color !== "string" || !HEX.test(color)) return null;
    const list = Array.isArray(keys) ? keys.filter((k): k is string => typeof k === "string" && CODE.test(k)).slice(0, 120) : undefined;
    return { flash: { color, ms: ms(m.flash.ms, 250), ...(list ? { keys: list } : {}) } };
  }
  if (m.wave && typeof m.wave === "object") {
    const { color, from } = m.wave;
    if (typeof color !== "string" || !HEX.test(color)) return null;
    return { wave: { color, ms: ms(m.wave.ms, 900), ...(typeof from === "string" && CODE.test(from) ? { from } : {}) } };
  }
  if (typeof m.base === "string" && HEX.test(m.base) && m.keys && typeof m.keys === "object" && !Array.isArray(m.keys)) {
    const keys = Object.entries(m.keys).filter((e): e is [string, string] => CODE.test(e[0]) && typeof e[1] === "string" && HEX.test(e[1]));
    return keys.length > 130 ? null : { keys: Object.fromEntries(keys), base: m.base };
  }
  return null;
}

/* ── Colours and places ── */

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
export const dim = (h: string, k: number) => hex(rgb(h).map((v) => v * k));
export const mix = (a: string, b: string, k: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v + (y[i]! - v) * k));
};

/** Where each key is, in key widths: [middle, row]. The same places as the keyboard drawn on the typing page. */
export const PLACES: Record<string, [number, number]> = {};
{
  const rows: string[] = [
    "Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Delete:2",
    "Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace:2",
    "Tab:1.5 KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Enter:1.5",
    "CapsLock:1.75 KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Backslash",
    "ShiftLeft:1.25 IntlBackslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight:2.75",
    "ControlLeft:1.5 Fn MetaLeft:1.25 AltLeft:1.25 Space:6 AltRight:1.5 ControlRight:2.5",
  ];
  rows.forEach((row, r) => {
    let x = 0;
    for (const k of row.split(" ")) {
      const [code, w = "1"] = k.split(":");
      PLACES[code!] = [x + Number(w) / 2, r - 1];
      x += Number(w);
    }
  });
  Object.assign(PLACES, { ArrowUp: [14, 3.5], ArrowLeft: [13.4, 4.4], ArrowDown: [14, 4.4], ArrowRight: [14.7, 4.4] });
}
const CENTRE: [number, number] = [7.5, 2];

/** The picture with an effect over it, `t` ms after it began: for keyboards that only take whole pictures. */
export function frame(p: LightPicture, e: LightEffect, t: number): LightPicture {
  const keys: Record<string, string> = {};
  const at = (code: string) => p.keys[code] ?? p.base;
  if ("flash" in e) {
    // Whole for a third of the time, then it goes.
    const k = Math.min(1, Math.max(0, 1.5 * (1 - t / e.flash.ms)));
    const over = e.flash.keys ?? Object.keys(PLACES);
    for (const code of Object.keys(p.keys)) keys[code] = p.keys[code]!;
    for (const code of over) keys[code] = mix(at(code), e.flash.color, k);
    return { keys, base: e.flash.keys ? p.base : mix(p.base, e.flash.color, k) };
  }
  const [x0, y0] = (e.wave.from && PLACES[e.wave.from]) || CENTRE;
  const reach = Math.max(x0, 15 - x0) + 2.5;
  const r = (t / e.wave.ms) * reach;
  for (const [code, [x, y]] of Object.entries(PLACES)) {
    const k = Math.max(0, 1 - Math.abs(Math.hypot(x - x0, y - y0) - r) / 2.2);
    keys[code] = k ? mix(at(code), e.wave.color, k) : at(code);
  }
  return { keys, base: p.base };
}

const scale = (m: LightMessage, k: number): LightMessage => {
  if (k >= 1 || "off" in m) return m;
  if ("flash" in m) return { flash: { ...m.flash, color: dim(m.flash.color, k) } };
  if ("wave" in m) return { wave: { ...m.wave, color: dim(m.wave.color, k) } };
  return { keys: Object.fromEntries(Object.entries(m.keys).map(([c, v]) => [c, dim(v, k)])), base: dim(m.base, k) };
};

/* ── One keyboard ── */

type Send = (m: LightMessage) => void;

/** At most 16 messages a second. Of the pictures that wait, only the last one matters. */
class Output {
  private tokens = BURST;
  private at = Date.now();
  private picture: LightMessage | null = null;
  private effects: LightEffect[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The last picture sent, as text; null: the keyboard is its own. */
  private sent: string | null = null;
  private sentAt = 0;
  /** A test holds the keyboard until then. */
  heldUntil = 0;

  constructor(private send: Send) {}

  show(p: LightPicture | null, force = false) {
    if (!force && Date.now() < this.heldUntil) return;
    const sig = p && JSON.stringify(p);
    const next = this.picture ? ("off" in this.picture ? null : JSON.stringify(this.picture)) : this.sent;
    if (sig === next && (sig === null || Date.now() - this.sentAt < REPEAT_MS)) return;
    this.picture = p ?? { off: true };
    this.flush();
  }
  play(e: LightEffect, force = false) {
    if (!force && Date.now() < this.heldUntil) return;
    // A third one waiting would come too late to mean anything.
    if (this.effects.length < 2) this.effects.push(e);
    this.flush();
  }
  /** Whatever it was told before, the keyboard is in an unknown state: say it again. */
  forget() {
    this.sent = null;
  }
  end() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.picture = null;
    this.effects = [];
  }

  private flush() {
    const now = Date.now();
    this.tokens = Math.min(BURST, this.tokens + ((now - this.at) * PER_SECOND) / 1000);
    this.at = now;
    // The keyboard is given back only after the effects that were waiting.
    while (this.tokens >= 1 && (this.picture || this.effects.length)) {
      const first = this.picture && !("off" in this.picture && this.effects.length) ? this.picture : null;
      const m: LightMessage = first ?? this.effects.shift()!;
      if (first) {
        this.picture = null;
        this.sent = "off" in m ? null : JSON.stringify(m);
        this.sentAt = now;
      }
      this.tokens--;
      this.send(m);
    }
    if ((this.picture || this.effects.length) && !this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.flush();
      }, 1000 / PER_SECOND);
      this.timer.unref();
    }
  }
}

/**
 * The laptop only takes whole pictures: the effects are drawn here, frame by frame. One request at
 * a time; what comes meanwhile replaces what waits.
 */
export class LaptopDriver {
  private picture: LightPicture | null = null;
  private effect: { e: LightEffect; from: number; ms: number } | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private again = false;

  constructor(
    private agent: Pick<Agent, "post">,
    private failed: (e: unknown) => void,
    private every = 45,
  ) {}

  take = (m: LightMessage) => {
    if ("off" in m) {
      this.picture = null;
      this.stop();
    } else if ("flash" in m || "wave" in m) {
      if (!this.picture) return;
      this.effect = { e: m, from: Date.now(), ms: "flash" in m ? m.flash.ms : m.wave.ms };
      this.clock ??= setInterval(() => this.tick(), this.every);
      this.clock.unref();
    } else this.picture = m;
    void this.put();
  };
  private stop() {
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
    this.effect = null;
  }
  private tick() {
    if (!this.effect || Date.now() - this.effect.from >= this.effect.ms) this.stop();
    void this.put();
  }
  private async put(): Promise<void> {
    if (this.busy) return void (this.again = true);
    this.busy = true;
    const p = this.picture && this.effect ? frame(this.picture, this.effect.e, Date.now() - this.effect.from) : this.picture;
    try {
      await (p ? this.agent.post("/keyboard/lights", p) : this.agent.post("/keyboard/restore", {}));
    } catch (e) {
      this.stop();
      this.failed(e);
    }
    this.busy = false;
    if (this.again) {
      this.again = false;
      await this.put();
    }
  }
}

/* ── The hub ── */

interface Layer {
  scene: LightScene;
  picture: LightPicture;
  at: number;
  /** An instant after which it goes by itself. */
  until: number;
  /** Among pictures of the same rank, the last one. */
  order: number;
}
interface Relay {
  key: string;
  since: string;
  out: Output;
  close: () => void;
}
const RELAYS_PER_KEY = 3;
const NONE: KeyboardLights = { available: false, perKey: false, zones: 0, kind: null, chosen: false, reason: "no-agent" };

export class LightHub {
  private layers = new Map<string, Layer>();
  private relays = new Set<Relay>();
  /** Pages that draw the keyboard on screen: they see what is sent. */
  private viewers = new Set<Send>();
  private laptop: Output | null = null;
  private laptopInfo: KeyboardLights = NONE;
  private laptopAt = -Infinity;
  private expiry: ReturnType<typeof setTimeout> | null = null;
  private order = 0;
  private shown: LightPicture | null = null;
  private cache: LightSettings | null = null;
  private lastSeen = new Map<string, string>();
  /** The scenes are told when someone starts or stops looking, and when a choice changes. */
  onChange: () => void = () => undefined;

  constructor(
    private db: Database.Database,
    private agent: Agent | null,
    private warn: (e: unknown) => void = () => undefined,
  ) {}

  /* Settings */

  settings(): LightSettings {
    if (!this.cache) {
      const s = getState<Partial<LightSettings>>(this.db, "lights", {});
      this.cache = { ...DEFAULTS, ...s, scenes: { ...DEFAULTS.scenes, ...s.scenes }, quiet: { ...DEFAULTS.quiet, ...s.quiet }, outputs: s.outputs ?? {} };
    }
    return this.cache;
  }
  save(s: Partial<LightSettings>) {
    const now = this.settings();
    this.cache = { ...now, ...s, scenes: { ...now.scenes, ...s.scenes }, outputs: { ...now.outputs, ...s.outputs }, quiet: { ...now.quiet, ...s.quiet } };
    setState(this.db, "lights", this.cache);
    for (const [id, l] of this.layers) if (!this.may(l.scene)) this.layers.delete(id);
    this.render();
    this.onChange();
  }
  /** May this light the keyboard now? Typing is something one starts: the quiet hours leave it alone. */
  may(scene: LightScene, now = new Date()): boolean {
    const s = this.settings();
    return s.scenes[scene] && (scene === "typing" || !(s.quiet.on && inWindow(now, s.quiet.from, s.quiet.to)));
  }

  /* Outputs */

  private keys() {
    return (this.db.prepare("SELECT id, name, scopes_json, last_used_at FROM api_keys ORDER BY created_at").all() as { id: string; name: string; scopes_json: string; last_used_at: string | null }[]).filter((k) =>
      (JSON.parse(k.scopes_json) as string[]).includes("lights"),
    );
  }
  /** With a PC of one's own, the server's keyboard, out of sight, only lights up when asked to. */
  private enabled(id: string) {
    return this.settings().outputs[id] ?? (id !== "laptop" || !this.keys().length);
  }
  async laptopStatus(): Promise<KeyboardLights> {
    if (!this.agent) return NONE;
    if (Date.now() - this.laptopAt > 60_000) {
      this.laptopAt = Date.now();
      this.laptopInfo = await this.agent.get<KeyboardLights>("/keyboard").catch(() => NONE);
      if (!this.laptopInfo.available) this.dropLaptop();
      else if (!this.laptop) {
        const driver = new LaptopDriver(
          this.agent,
          (e) => {
            // Not writable, or the agent is away: looked at again in a minute.
            this.warn(e);
            this.dropLaptop();
          },
          // Four zones say less, and take several orders each time.
          this.laptopInfo.perKey ? 45 : 90,
        );
        this.laptop = new Output((m) => driver.take(m));
        this.render();
      }
    }
    return this.laptopInfo;
  }
  private dropLaptop() {
    this.laptop?.end();
    this.laptop = null;
  }
  /** The laptop was set by hand (its kind, a test picture): look again, and say the picture again. */
  async laptopChanged() {
    this.laptopAt = -Infinity;
    this.laptop?.forget();
    await this.laptopStatus();
    this.render();
  }

  /** A relay is there; gives what ends it. */
  connect(key: string, send: Send, close: () => void): () => void {
    const mine = [...this.relays].filter((r) => r.key === key);
    // A PC that lost the network comes back before its old line is known to be dead.
    if (mine.length >= RELAYS_PER_KEY) mine[0]!.close();
    const relay: Relay = { key, since: new Date().toISOString(), out: new Output(send), close };
    this.relays.add(relay);
    if (this.shown && this.enabled(`pc:${key}`)) relay.out.show(this.level(this.shown));
    this.onChange();
    return () => {
      if (!this.relays.delete(relay)) return;
      relay.out.end();
      this.lastSeen.set(key, new Date().toISOString());
      this.onChange();
    };
  }
  /** The key was removed. */
  drop(key: string) {
    for (const r of [...this.relays]) if (r.key === key) r.close();
  }
  closeAll() {
    for (const r of [...this.relays]) r.close();
    this.layers.clear();
    if (this.expiry) clearTimeout(this.expiry);
  }
  view(send: Send): () => void {
    this.viewers.add(send);
    send(this.shown ?? { off: true });
    this.onChange();
    return () => {
      this.viewers.delete(send);
      this.onChange();
    };
  }
  /** Someone would see it: no use reading the clock or the database for nobody. */
  watched() {
    return this.relays.size > 0 || this.viewers.size > 0 || (!!this.laptop && this.enabled("laptop"));
  }
  private outputs(): { id: string; out: Output }[] {
    return [...[...this.relays].map((r) => ({ id: `pc:${r.key}`, out: r.out })), ...(this.laptop ? [{ id: "laptop", out: this.laptop }] : [])];
  }

  async state(): Promise<LightsState> {
    const laptop = await this.laptopStatus();
    const pcs: LightOutput[] = this.keys().map((k) => {
      const r = [...this.relays].find((x) => x.key === k.id);
      return { id: `pc:${k.id}`, kind: "pc", name: k.name, enabled: this.enabled(`pc:${k.id}`), connected: !!r, at: r?.since ?? this.lastSeen.get(k.id) ?? k.last_used_at };
    });
    const own: LightOutput = {
      id: "laptop",
      kind: "laptop",
      name: "",
      enabled: this.enabled("laptop"),
      connected: laptop.available,
      at: null,
      detail: laptop.available ? (laptop.perKey ? "keys" : "zones") : (laptop.reason ?? "no-device"),
    };
    return { settings: this.settings(), outputs: [...pcs, own], scene: this.top()?.scene ?? null };
  }

  /* What is shown */

  /** `id` tells apart two pages of the same scene; null takes the picture away. Said again, it stays 5 more minutes. */
  show(scene: LightScene, id: string, picture: LightPicture | null, forMs = EXPIRES_MS) {
    const key = `${scene}:${id}`;
    if (!picture || !this.may(scene)) {
      if (this.layers.delete(key)) this.render();
      return;
    }
    // The laptop is only looked for once something wants to light it.
    if (!this.laptop && this.enabled("laptop")) void this.laptopStatus();
    const before = this.layers.get(key);
    const at = Date.now();
    this.layers.set(key, { scene, picture, at, until: at + Math.min(forMs, EXPIRES_MS), order: before?.order ?? ++this.order });
    this.render();
  }

  /** A flash or a wave. On a keyboard that shows nothing, it brings its own night, and leaves with it. */
  play(scene: LightScene, e: LightEffect) {
    if (!this.may(scene)) return;
    const top = this.top();
    if (!top) {
      const f = "flash" in e ? e.flash : e.wave;
      this.show(scene, "effect", { keys: {}, base: dim(f.color, 0.05) }, f.ms + 120);
    }
    this.tell(e);
  }

  private tell(e: LightEffect) {
    const m = this.level(e) as LightEffect;
    for (const { id, out } of this.outputs()) if (this.enabled(id)) out.play(m);
    for (const v of this.viewers) v(e);
  }
  private level<T extends LightMessage>(m: T): T {
    return scale(m, this.settings().brightness) as T;
  }
  private top(): Layer | null {
    const now = Date.now();
    let best: Layer | null = null;
    for (const [id, l] of this.layers) {
      if (l.until <= now) this.layers.delete(id);
      else if (!best || RANK[l.scene] > RANK[best.scene] || (RANK[l.scene] === RANK[best.scene] && l.order > best.order)) best = l;
    }
    return best;
  }

  render() {
    const top = this.top();
    const before = this.shown;
    this.shown = top?.picture ?? null;
    const p = this.shown && this.level(this.shown);
    for (const { id, out } of this.outputs()) out.show(this.enabled(id) ? p : null);
    if (JSON.stringify(before) !== JSON.stringify(this.shown)) for (const v of this.viewers) v(this.shown ?? { off: true });
    if (this.expiry) clearTimeout(this.expiry);
    this.expiry = null;
    const next = Math.min(...[...this.layers.values()].map((l) => l.until));
    if (Number.isFinite(next)) {
      this.expiry = setTimeout(() => this.render(), Math.max(1, next - Date.now()));
      this.expiry.unref();
    }
  }

  /**
   * A few seconds of colours: on one keyboard, chosen or not, or ("*") on the chosen ones and on the
   * screen. False when nothing is there to show them.
   */
  test(id: string, steps: { at: number; m: LightPicture | LightEffect }[], total: number): boolean {
    const all = id === "*";
    const mine = this.outputs().filter((o) => (all ? this.enabled(o.id) : o.id === id));
    const seen = all ? [...this.viewers] : [];
    const until = Date.now() + total;
    for (const { out } of mine) out.heldUntil = until;
    for (const { at, m } of steps)
      setTimeout(() => {
        const x = this.level(m);
        for (const { out } of mine) {
          // Another test began meanwhile.
          if (out.heldUntil !== until) continue;
          if ("flash" in x || "wave" in x) out.play(x, true);
          else out.show(x as LightPicture, true);
        }
        for (const v of seen) if (this.viewers.has(v)) v(m);
      }, at).unref();
    setTimeout(() => {
      for (const o of mine) {
        if (o.out.heldUntil !== until) continue;
        o.out.heldUntil = 0;
        o.out.show(this.shown && this.enabled(o.id) ? this.level(this.shown) : null);
      }
      for (const v of seen) if (this.viewers.has(v)) v(this.shown ?? { off: true });
    }, total).unref();
    return mine.length + seen.length > 0;
  }
}
