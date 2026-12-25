import type { Life } from "../alive";
import type { Dark } from "./light";
import { beam, bloom, flame, halo, LightMap } from "./light";
import type { Frame, Light, Named, RoomArt } from "./art";
import { PALE, WARM } from "./art";
import { drawBat, drawCat, drawGhost, drawRat, ghostAt, newBats, newCat, stepBats, stepCat } from "./beasts";
import { bodyOf, CLOAKS, drawFolk, heroLook, newCape, stepCape, tool, type Body, type CloakName } from "./folk";
import { Heaven, type View } from "./heaven";
import { Living, Sheets, type Sheet } from "./layers";
import { drawSoul, heed, newSouls, stepSouls, type Soul, type SoulId } from "./lives";
import { clamp, disc, fill, lerp, smooth, stroke, type G } from "./pen";
import { bell, cellSheet, drawDoor, HATCHES, wellSheets, massSheets, outsideGlow, outsideSheets, passageLights, passageSheet, sleeper } from "./shell";
import { ART } from "./rooms";
import { skyOf, type Sky } from "./season";
import type { Citadel } from "./state";
import { floorUnder, newWalker, NO_HANDS, onFloor, send, stepWalker, type Hands, type Map2 } from "./walk";
import { CELL, CITADEL, DOORS, floorsOf, room, ROOMS, THINGS, WAYS, whereIs, WORLD, type Box, type RoomId, type Thing } from "./world";

export type Hold = "none" | "lantern" | "book" | "staff" | "raven";
export interface Dress {
  cloak: CloakName;
  hold: Hold;
}
/** What the page is told: it draws the words, the engine draws the world. */
export interface Host {
  place(p: ReturnType<typeof whereIs>): void;
  thing(t: Thing | null): void;
  named(n: Named | null): void;
  /** Someone starts to speak, or is asked to. */
  speak(who: SoulId, to: SoulId | "hero"): void;
  /** Who may be spoken to, or stroked. */
  near(who: SoulId | "cat" | null): void;
  use(t: Thing): void;
  cat(pets: number): void;
  /** Walked long enough in front of the painting. */
  stared(): void;
  arrived(): void;
  /** It cannot draw any more: the page shows its list alone. */
  broke(e: unknown): void;
}
export interface Anchors {
  thing: HTMLElement | null;
  named: HTMLElement | null;
  /** What may be said to who is near. */
  who: HTMLElement | null;
  /** Bubbles, by who speaks. */
  speech: Map<string, HTMLElement>;
  labels: Map<RoomId, HTMLElement>;
}

const HERO = 74;
/** The light there is in a room without any lamp: by night, by day. */
const NIGHT = [0.215, 0.225, 0.29] as const;
const DAY = [0.56, 0.55, 0.55] as const;

export class Engine {
  readonly hero = newWalker({ floor: "ground", x: 706 }, 0);
  hands: Hands = { ...NO_HANDS };
  readonly anchors: Anchors = { thing: null, named: null, who: null, speech: new Map(), labels: new Map() };
  souls: Soul[];
  sky: Sky;
  dress: Dress = { cloak: "crimson", hold: "lantern" };
  life: Life = 2;
  open = { cell: false, ledger: false };
  awake = 0;
  /** The page has shown the word of a quiet thing: the key is now for it. */
  noticed = false;
  /** Development: a fixed hour, a fixed camera. */
  frozen: Date | null = null;
  shot: { x: number; y: number; z: number } | null = null;
  /** What the words must leave free at the top, for the bar of the page. */
  margin = 72;
  readonly cost = { ms: 0, max: 0, n: 0, parts: {} as Record<string, number> };

  private g: G;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private cam = { x: 706, y: -150, z: 1 };
  private zoomed: "near" | "far" | "all" = "near";
  private pan = { x: 0, y: 0 };
  private sheets: Sheets;
  /** Rooms, flames and people, a dozen pictures a second each. */
  private living: Living;
  private heaven = new Heaven();
  private light = new LightMap();
  private cape = newCape(6, 9.4);
  private cat = newCat();
  private bats = newBats();
  private t = 40;
  private last = 0;
  /** The time of the last picture. */
  private shown = -1;
  private drawn = 0;
  private raf = 0;
  private quiet = 0;
  private visible = true;
  private place: ReturnType<typeof whereIs> = null;
  private thing: Thing | null = null;
  private named: Named | null = null;
  private close: SoulId | null = null;
  private by: SoulId | "cat" | null = null;
  private doors = new Map(DOORS.map((d) => [d.id, 0]));
  private dust: { x: number; y: number; vx: number; vy: number; life: number; all: number }[] = [];
  private swing = { a: 0, v: 0 };
  private rung = 99;
  private stare = 0;
  private outside: Sheet[] = [];
  private outsideKey = "";
  private mass: Sheet[] = massSheets(false);
  private wells = wellSheets;
  private passages = DOORS.map(passageSheet);
  private goal: { thing?: Thing; soul?: SoulId; cat?: boolean } | null = null;
  private ripple: { x: number; y: number; t: number } | null = null;
  private wasStep = 0;
  private skyAt = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private host: Host,
    private s: Citadel,
  ) {
    this.g = canvas.getContext("2d", { alpha: false })!;
    this.sky = skyOf(new Date());
    this.souls = newSouls(s, this.sky);
    const most = matchMedia("(max-width: 760px)").matches ? 2 : 2.5;
    this.sheets = new Sheets(most);
    this.living = new Living(most);
    this.settle(true);
  }

  /* ── From the page ── */

  set(s: Citadel) {
    this.s = s;
    this.sense(); // what is in reach may have another name, or another number
    this.redraw();
  }
  /** Something else than time has changed the picture. */
  redraw() {
    if (this.life === 0) this.still();
    else this.wake();
  }
  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return; // folded away: nothing to draw on
    const dpr = Math.min(w < 760 ? 2 : 2, window.devicePixelRatio || 1);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.settle(true);
    this.paint(0);
    this.wake();
  }
  setLife(l: Life) {
    this.life = l;
    if (l === 0) this.settle(true);
    this.wake();
    if (!this.raf) this.still();
  }
  seen(on: boolean) {
    this.visible = on;
    if (on) this.wake();
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.visible = false;
    this.w = 0; // no late caller draws again what has just been thrown away
    this.sheets.drop();
    this.living.drop();
    this.heaven.drop();
    this.light.canvas.width = this.light.canvas.height = 0;
  }
  get zoom() {
    return this.zoomed;
  }
  setZoom(z: "near" | "far" | "all") {
    this.zoomed = z;
    this.pan = { x: 0, y: 0 };
    this.quiet = 0;
    if (this.life === 0) (this.settle(true), this.still());
    this.wake();
  }
  look(dx: number, dy: number) {
    this.pan.x -= dx / this.cam.z;
    this.pan.y -= dy / this.cam.z;
    if (this.life === 0) (this.settle(true), this.still());
    this.wake();
  }
  setCell(open: boolean) {
    this.open.cell = open;
    this.mass = massSheets(open);
    this.wake();
    if (!this.raf) this.still();
  }
  /** Walks to a room; without movement, goes there at once. */
  go(id: RoomId, hurry = true) {
    const r = room(id);
    this.goal = null;
    this.walkTo({ floor: r.floor, x: r.stand }, hurry);
  }
  /** Is there, without walking. */
  jump(id: RoomId) {
    const r = room(id);
    this.goal = null;
    this.put(r.floor, r.stand);
    this.settle(true);
    this.wake();
    if (this.life === 0) this.still();
  }
  walkTo(p: { floor: string; x: number }, hurry = false) {
    this.pan = { x: 0, y: 0 };
    this.quiet = 0;
    if (this.life === 0) {
      this.put(p.floor, p.x);
      this.settle(true);
      this.arrive();
      return this.still();
    }
    send(this.hero, this.map(), p, hurry);
    this.wake();
  }
  put(floor: string, to: number) {
    const h = this.hero;
    const { x } = onFloor(this.map(), { floor, x: to });
    h.floor = floor;
    h.way = null;
    h.plan = null;
    h.x = x;
    h.y = floorsOf(this.open.cell).find((f) => f.id === floor)!.y;
    h.vx = h.vy = 0;
    this.sense();
  }
  /** What is under a point of the canvas, in CSS pixels. Fingers are larger than arrows: small things have room around them. */
  private under(px: number, py: number) {
    const x = (px - this.w / 2) / this.cam.z + this.cam.x;
    const y = (py - this.h / 2) / this.cam.z + this.cam.y;
    if (this.zoomed === "all") return { x, y };
    const reach = Math.max(0, 22 / this.cam.z - 14);
    if (Math.abs(this.hero.x - x) < 20 && y < this.hero.y + 4 && y > this.hero.y - 80) return { x, y, hero: true };
    const soul = this.souls.find((o) => Math.abs(o.w.x - x) < 18 + reach && y < o.w.y + 6 && y > o.w.y - 70 - reach);
    if (soul) return { x, y, soul };
    if (Math.abs(this.cat.w.x - x) < 20 + reach && Math.abs(this.cat.w.y - 12 - y) < 20 + reach) return { x, y, cat: true };
    const at = floorUnder(this.map(), x, y);
    const thing = THINGS.filter((q) => q.floor === at.floor && Math.abs(q.x - x) < Math.min(q.r, 44) + reach && this.floorY(q.floor) - y < q.h + 30 && (q.id !== "sleeper" || this.open.cell)).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    return { x, y, thing };
  }
  /** Something there answers a press (the pointer changes). Secrets say nothing. */
  answers(px: number, py: number) {
    const u = this.under(px, py);
    return !!(u.soul || u.cat || (u.thing && !u.thing.quiet));
  }
  /** A press on the scene: a person, the cat, a thing, or the ground. */
  press(px: number, py: number, twice = false) {
    const u = this.under(px, py);
    this.quiet = 0;
    if (this.life > 0) this.ripple = { x: u.x, y: u.y, t: 0 };
    const h = this.hero;
    if (u.hero && this.life > 0) {
      if (h.floor) this.hands.jump = true;
      setTimeout(() => (this.hands.jump = false), 220);
      return this.wake();
    }
    if (u.soul) {
      this.goal = { soul: u.soul.id };
      return this.walkTo({ floor: u.soul.w.floor ?? floorUnder(this.map(), u.soul.w.x, u.soul.w.y - 10).floor, x: u.soul.w.x + (h.x > u.soul.w.x ? 46 : -46) });
    }
    if (u.cat) {
      this.goal = { cat: true };
      return this.walkTo({ floor: this.cat.w.floor ?? "ground", x: this.cat.w.x + (h.x > this.cat.w.x ? 20 : -20) });
    }
    const at = floorUnder(this.map(), u.x, u.y);
    this.goal = u.thing ? { thing: u.thing } : null;
    this.walkTo({ floor: at.floor, x: u.thing ? u.thing.x : at.x }, twice || this.zoomed === "all");
  }
  /** The key that acts: what is near, else who is near, else the cat. */
  act() {
    this.quiet = 0;
    if (this.thing && (!this.thing.quiet || this.noticed)) return void this.host.use(this.thing);
    if (this.close) return void this.talkTo(this.close);
    if (this.thing) return void this.host.use(this.thing);
    if (this.nearCat()) this.pet();
  }
  /** Speaks to who is near, or strokes the cat. */
  greet() {
    this.quiet = 0;
    if (this.close) this.talkTo(this.close);
    else if (this.nearCat()) this.pet();
  }
  /** Without movement, the keys go step by step: along the floor, or to the other end of the stairs. */
  nudge(dx: number, dy: number) {
    const h = this.hero;
    if (!h.floor) return;
    if (dy) {
      const w = WAYS.filter((v) => (dy < 0 ? v.low : v.high) === h.floor).sort((a, b) => Math.abs((dy < 0 ? a.x0 : a.x1) - h.x) - Math.abs((dy < 0 ? b.x0 : b.x1) - h.x))[0];
      if (!w || Math.abs((dy < 0 ? w.x0 : w.x1) - h.x) > 70) return;
      this.put(dy < 0 ? w.high : w.low, dy < 0 ? w.x1 : w.x0);
    } else {
      const f = floorsOf(this.open.cell).find((q) => q.id === h.floor)!;
      h.dir = h.face = dx > 0 ? 1 : -1;
      this.put(h.floor, clamp(h.x + dx * 56, f.x0, f.x1));
    }
    this.pan = { x: 0, y: 0 };
    this.settle(true);
    this.still();
  }
  talkTo(id: SoulId) {
    const o = this.souls.find((q) => q.id === id)!;
    heed(o, this.hero.x);
    this.host.speak(id, "hero");
    if (this.life === 0) this.still();
    this.wake();
  }
  private nearCat = () => Math.abs(this.cat.w.x - this.hero.x) < 34 && Math.abs(this.cat.w.y - this.hero.y) < 8;
  pet() {
    this.cat.w.plan = null;
    this.cat.left = Math.max(this.cat.left, 12);
    this.cat.purr = 0;
    this.cat.pets++;
    this.host.cat(this.cat.pets);
  }
  ring() {
    this.swing.v += this.swing.v >= 0 ? 3.6 : -3.6;
    this.rung = 0;
    this.wake();
  }

  /* ── The loop ── */

  wake() {
    if (this.life === 1 || !this.raf) this.quiet = 0; // it stops by itself: whoever wakes it wants to see something move
    if (this.raf || !this.visible || this.life === 0 || !this.w || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }
  /** One picture, for those who asked for less movement. */
  still() {
    if (!this.w) return;
    this.sky = skyOf(this.frozen ?? new Date());
    // Everything is engraved at once: there will not be a second frame.
    for (let i = 0; i < 40; i++) {
      this.paint(1e9);
      if (!this.sheets.late) break;
    }
  }
  private tick = (now: number) => {
    this.raf = 0;
    if (!this.visible || this.life === 0 || document.hidden) return;
    const h = this.hero;
    const moving = !!h.plan || !!h.way || !h.floor || Math.abs(h.vx) > 2 || this.hands.left || this.hands.right || this.hands.up || this.hands.down || this.hands.jump;
    const drift = Math.abs(this.aim().x - this.cam.x) + Math.abs(this.aim().y - this.cam.y) + Math.abs(this.aim().z - this.cam.z) * 400 > 0.8;
    if (moving || drift || this.dust.length || this.swing.v || this.ripple) this.quiet = 0;
    // Sixty pictures a second while the player moves; fewer when only the house lives; few when nobody has touched it for a while.
    const gap = this.zoomed === "all" && !drift ? 31 : this.quiet === 0 || this.sheets.late ? 0 : this.quiet < 25 ? 31 : 62;
    // Nobody has touched it for a while: the picture is held until the next gesture, and costs nothing.
    const rest = this.life === 1 ? 0.6 : this.souls.some((o) => o.w.plan) ? 14 : 8;
    if (this.quiet > rest && !this.sheets.late) return;
    this.raf = requestAnimationFrame(this.tick);
    if (now - this.drawn < gap) return;
    const real = Math.max(0, (now - this.last) / 1000);
    const dt = Math.min(0.05, real); // the frame may have begun before we woke
    this.last = now;
    this.drawn = now;
    this.quiet += Math.min(0.5, real);
    const c0 = performance.now();
    try {
      this.step(dt);
      this.paint(this.sheets.late ? 14 : 5);
    } catch (e) {
      this.destroy();
      return this.host.broke(e);
    }
    const ms = performance.now() - c0;
    this.cost.ms = this.cost.n ? lerp(this.cost.ms, ms, 0.04) : ms;
    this.cost.max = Math.max(this.cost.max, ms);
    this.cost.n++;
  };

  private map = (): Map2 => ({ floors: floorsOf(this.open.cell), ways: WAYS });

  private step(dt: number) {
    this.t += dt;
    if (this.frozen ? this.skyAt !== +this.frozen : this.t - this.skyAt > 20 || !this.skyAt) {
      this.sky = skyOf(this.frozen ?? new Date());
      this.skyAt = this.frozen ? +this.frozen : this.t;
    }
    const h = this.hero;
    const told = stepWalker(h, this.map(), this.hands, dt);
    if (this.hands.left || this.hands.right || this.hands.up || this.hands.down) (this.goal = null), (this.pan = { x: lerp(this.pan.x, 0, dt * 6), y: lerp(this.pan.y, 0, dt * 6) });
    if (told === "land") this.puff(h.x, h.y, 5 + h.hit * 7, 46 * (0.5 + h.hit));
    if (told === "arrive") this.arrive();
    // A little dust under each step when it runs.
    const beat = Math.floor(h.phase / Math.PI);
    if (beat !== this.wasStep) {
      this.wasStep = beat;
      if (h.floor && Math.abs(h.vx) > h.walk * 1.15) this.puff(h.x - Math.sign(h.vx) * 12, h.y, 2, 22);
    }
    for (const p of this.dust) ((p.life -= dt), (p.x += p.vx * dt), (p.y += p.vy * dt), (p.vx *= 1 - 3 * dt), (p.vy = p.vy * (1 - 2.4 * dt) - 5 * dt));
    this.dust = this.dust.filter((p) => p.life > 0);
    if (this.ripple && (this.ripple.t += dt) > 0.5) this.ripple = null;

    const outdoor = this.place === "roof" || this.place === "west" || this.place === "east";
    const wind = outdoor ? -26 + Math.sin(this.t * 0.9) * 22 + Math.sin(this.t * 2.7) * 12 : Math.sin(this.t * 1.3) * 3;
    stepCape(this.cape, h.x - h.dir * 4, h.y - HERO * 0.71, Math.sign(h.dir) || 1, h.way ? h.y + 30 : h.y, wind, dt);

    if (this.life === 2) {
      stepSouls(this.souls, this.s, this.sky, dt, (a, b) => {
        heed(a, b.w.x, 7);
        heed(b, a.w.x, 9);
        this.host.speak(a.id, b.id);
      });
      stepCat(this.cat, dt);
      stepBats(this.bats, h, this.sky, this.rung, this.t, dt);
    } else this.cat.purr += dt;
    for (const d of DOORS) {
      const x = (d.x0 + d.x1) / 2;
      const by = (p: { x: number; y: number }, r: number) => Math.abs(p.x - x) < (d.x1 - d.x0) / 2 + r && Math.abs(p.y - d.y) < 30;
      const want = by(h, 46) || by(this.cat.w, 14) || this.souls.some((o) => by(o.w, 34)) ? 1 : 0;
      const v = this.doors.get(d.id)!;
      this.doors.set(d.id, v + (want - v) * Math.min(1, dt * (want ? 7 : 3.4)));
    }
    this.rung += dt;
    if (this.swing.v || this.swing.a) {
      this.swing.v += (-this.swing.a * 14 - this.swing.v * 0.42) * dt;
      this.swing.a += this.swing.v * dt;
      if (Math.abs(this.swing.a) < 0.004 && Math.abs(this.swing.v) < 0.02) this.swing = { a: 0, v: 0 };
    }
    // The eyes of the painting: they notice being looked at.
    const paint = THINGS.find((q) => q.id === "painting")!;
    if (h.floor === "ground" && Math.abs(h.x - paint.x) < 40 && Math.abs(h.vx) < 2) {
      const before = this.stare;
      this.stare += dt;
      if (before < 7 && this.stare >= 7) this.host.stared();
    } else this.stare = 0;

    const a = this.aim();
    const k = (r: number) => 1 - Math.exp(-dt * r);
    this.cam.x += (a.x - this.cam.x) * k(this.zoomed === "all" ? 3 : 4.2);
    this.cam.y += (a.y - this.cam.y) * k(this.zoomed === "all" ? 3 : 3.4);
    this.cam.z += (a.z - this.cam.z) * k(2.8);
    this.sense();
  }
  private arrive() {
    const g = this.goal;
    this.goal = null;
    if (g?.thing) this.hero.face = 1;
    if (g?.soul) {
      const o = this.souls.find((q) => q.id === g.soul)!;
      if (Math.abs(o.w.x - this.hero.x) < 90 && Math.abs(o.w.y - this.hero.y) < 20) {
        this.hero.face = o.w.x > this.hero.x ? 1 : -1;
        this.talkTo(o.id);
      } else if (o.w.floor) {
        // It has moved meanwhile.
        this.goal = g;
        send(this.hero, this.map(), { floor: o.w.floor, x: o.w.x + (this.hero.x > o.w.x ? 44 : -44) });
      }
    }
    if (g?.cat && this.nearCat()) ((this.hero.face = this.cat.w.x > this.hero.x ? 1 : -1), this.pet());
    this.host.arrived();
  }
  private puff(x: number, y: number, n: number, v: number) {
    if (this.dust.length > 60) return;
    for (let i = 0; i < n; i++) {
      const life = 0.35 + Math.random() * 0.4;
      this.dust.push({ x: x + (Math.random() - 0.5) * 14, y: y - 1, vx: (Math.random() - 0.5) * 2 * v, vy: -Math.random() * v * 0.5, life, all: life });
    }
  }

  /** What is within reach: told to the page when it changes. */
  private sense() {
    const h = this.hero;
    const p = whereIs(h.x, h.y);
    if (p && p !== this.place) ((this.place = p), this.host.place(p));
    const flr = h.floor;
    const th = (flr && THINGS.filter((q) => q.floor === flr && Math.abs(q.x - h.x) < q.r && (q.id !== "sleeper" || this.open.cell) && (q.id !== "book" || !this.open.cell)).sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x))[0]) || null;
    if (th !== this.thing) ((this.thing = th), this.host.thing(th));
    const soul = this.souls.filter((o) => Math.abs(o.w.x - h.x) < 58 && Math.abs(o.w.y - h.y) < 12).sort((a, b) => Math.abs(a.w.x - h.x) - Math.abs(b.w.x - h.x))[0]?.id ?? null;
    this.close = soul;
    const by = soul ?? (this.nearCat() ? "cat" : null);
    if (by !== this.by) ((this.by = by), this.host.near(by));
    const art = p && p !== "west" && p !== "east" && p !== "cell" ? ART[p] : null;
    const list = this.s && art?.named && this.s[p as RoomId].state === "open" ? art.named(this.s) : [];
    const n = list.filter((q) => Math.abs(q.x - h.x) < q.r && q.y > h.y - 190 && q.y <= h.y + 4).sort((a, b) => Math.hypot(a.x - h.x, (a.y - h.y + 60) * 0.6) - Math.hypot(b.x - h.x, (b.y - h.y + 60) * 0.6))[0] ?? null;
    if (n?.name !== this.named?.name || n?.x !== this.named?.x || n?.say !== this.named?.say || n?.n !== this.named?.n || n?.m !== this.named?.m) this.host.named(n);
    this.named = n;
  }

  /* ── The camera ── */
  private aim() {
    const { w, h } = this;
    const all = { w: CITADEL.x1 - CITADEL.x0, h: CITADEL.y1 - CITADEL.y0 };
    const near = clamp(h / 560, 0.86, 1.6);
    if (this.zoomed === "all") {
      // On a tall screen the height decides, and one slides from side to side.
      const z = w > h ? Math.min(w / all.w, h / all.h) : h / (all.h + 60);
      const half = w / 2 / z;
      const cx = (CITADEL.x0 + CITADEL.x1) / 2;
      const x = half * 2 >= all.w ? cx : clamp(this.hero.x + this.pan.x, CITADEL.x0 + half, CITADEL.x1 - half);
      return { x, y: (CITADEL.y0 + CITADEL.y1) / 2, z };
    }
    const z = this.zoomed === "far" ? near * 0.62 : near;
    const lead = clamp(this.hero.vx * 0.42, -90, 90);
    const hw = w / 2 / z;
    const hh = h / 2 / z;
    const up = this.place === "roof" ? 0.3 : this.place === "tower" ? 0.16 : 0.12;
    return {
      x: clamp(this.hero.x + lead + this.pan.x, WORLD.x0 + hw, WORLD.x1 - hw),
      y: clamp(this.hero.y - 74 - hh * up + this.pan.y, WORLD.y0 + hh, Math.max(WORLD.y0 + hh, WORLD.y1 - hh)),
      z,
    };
  }
  private settle(hard: boolean) {
    this.place = whereIs(this.hero.x, this.hero.y) ?? this.place;
    if (hard) this.cam = this.aim();
  }

  private at = (r: RoomId) => {
    const o = this.souls.find((q) => q.trade.room === r);
    return o && !o.w.plan && o.in > 0.8 && o.heed <= 0 ? o.act : null;
  };

  /* ── The picture ── */
  private paint(ms: number) {
    const { g, w, h, dpr, s, sky, t } = this;
    if (!w) return;
    const cam = this.shot ?? this.cam;
    const view: View = { w, h, dpr, x: cam.x, y: cam.y, z: cam.z };
    const settled = Math.abs(this.aim().z - this.cam.z) < 0.01 || !!this.shot || this.life === 0;
    this.sheets.begin(ms || 60);
    const px = cam.z * dpr;
    const to = (this.shot ?? this.aim()).z * dpr;
    const box: Box = { x0: cam.x - w / 2 / cam.z, x1: cam.x + w / 2 / cam.z, y0: cam.y - h / 2 / cam.z, y1: cam.y + h / 2 / cam.z };
    const inView = (b: Box) => b.x1 > box.x0 && b.x0 < box.x1 && b.y1 > box.y0 && b.y0 < box.y1;
    const world = () => g.setTransform(px, 0, 0, px, (w / 2 - cam.x * cam.z) * dpr, (h / 2 - cam.y * cam.z) * dpr);
    const screen = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mark = this.meter();

    g.globalCompositeOperation = "source-over";
    screen();
    this.heaven.paint(g, view, sky, t);
    mark("sky");

    world();
    // Earth and walls in plain ink first: until their engraving is ready, no sky shows through them.
    for (const [x0, y0, x1, y1] of PLAIN) if (inView({ x0, x1, y0, y1 })) (g.fillStyle = "#121215"), g.fillRect(x0, y0, x1 - x0, y1 - y0);
    const ok = `${sky.frost}${sky.season}${sky.feast}`;
    if (ok !== this.outsideKey) ((this.outsideKey = ok), (this.outside = outsideSheets(sky)));
    for (const q of this.outside) if (inView(q.box)) this.sheets.draw(g, q, to);
    for (const q of this.wells) if (inView(q.box)) this.sheets.draw(g, q, to);
    for (const q of this.passages) if (inView(q.box)) this.sheets.draw(g, q, to);
    const rooms = ROOMS.filter((r) => inView({ x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1 }));
    for (const r of rooms) {
      const art = ART[r.id];
      this.sheets.draw(g, { id: `room-${r.id}`, box: r, key: `${s[r.id].state}|${art.key?.(s, sky) ?? ""}|${sky.feast}`, paint: (q) => art.back(q, s, sky) }, to);
    }
    if (this.open.cell && inView(cellSheet.box)) this.sheets.draw(g, cellSheet, to);
    mark("still");

    this.living.begin(t, Math.max(0, t - this.shown), t === this.shown || this.life === 0);
    this.shown = t;
    const f: Frame = { t, dt: 0, sky, hero: { x: this.hero.x, y: this.hero.y, vx: this.hero.vx }, open: this.open, rung: this.rung, at: this.at, sees: (x, r) => x + r > box.x0 && x - r < box.x1, behind: (b, paint, q) => this.living.behind(q, b, px, paint) };
    // Doors stand behind those who pass.
    for (const d of DOORS) if (inView({ x0: d.x0, x1: d.x1, y0: d.y - d.h, y1: d.y })) drawDoor(g, d, smooth(0, 1, this.doors.get(d.id)!));
    const bellSeen = inView({ x0: 1460, x1: 1660, y0: -900, y1: -800 });
    if (bellSeen) bell(g, 1560, -878, this.swing.a);
    const far = this.zoomed === "all";
    const here = (r: (typeof ROOMS)[number]) => r.id === this.place;
    for (const r of rooms) {
      const art = ART[r.id];
      if (art.live) REACH[r.id].forEach((b, i) => inView(b) && this.living.draw(g, `live-${r.id}-${i}`, b, px, settled, far ? 4 : here(r) ? 12 : 7, s[r.id].state, (q) => art.live!(q, s, f), { pen: true }));
    }
    if (this.open.cell && inView(cellSheet.box)) sleeper(g, t, this.awake);
    if (this.life === 2) for (const [a, b, y, k] of RATS) if (inView({ x0: Math.min(a, b), x1: Math.max(a, b), y0: y - 20, y1: y })) drawRat(g, a, b, y, t, k);
    for (const o of this.souls) if (inView({ x0: o.w.x - 60, x1: o.w.x + 60, y0: o.w.y - 100, y1: o.w.y + 4 })) {
      const { x, y } = o.w;
      const going = !!o.w.plan || !!o.w.way || Math.abs(o.w.vx) > 4;
      this.living.draw(g, `soul-${o.id}`, { x0: x - 72, x1: x + 72, y0: y - 112, y1: y + 12 }, px, settled, far ? (going ? 10 : 3) : going ? 15 : 8, `${o.id === this.close}${o.w.dir > 0}`, (q) => drawSoul(q, o, t, o.id === this.close), { follow: true, pen: true });
    }
    if (inView({ x0: this.cat.w.x - 30, x1: this.cat.w.x + 30, y0: this.cat.w.y - 40, y1: this.cat.w.y + 4 })) {
      const { x, y } = this.cat.w;
      this.living.draw(g, "cat", { x0: x - 40, x1: x + 40, y0: y - 44, y1: y + 6 }, px, settled, this.cat.w.plan ? 18 : 9, this.cat.act, (q) => drawCat(q, this.cat, t), { follow: true, pen: true });
    }
    const me = this.hero;
    this.living.draw(g, "hero", { x0: me.x - 76, x1: me.x + 76, y0: me.y - 112, y1: me.y + 14 }, px, settled, this.quiet ? 12 : 30, `${me.dir > 0}${me.way}${this.dress.cloak}${this.dress.hold}${this.zoomed}${!!me.floor}`, (q) => this.drawHero(q, t), { follow: true, pen: true });
    for (const r of rooms) ART[r.id].front?.(g, s, f);
    for (const p of this.dust) {
      g.globalAlpha = (p.life / p.all) * 0.5;
      g.fillStyle = "#cfc9be";
      g.fill(disc(p.x, p.y, 1.4 + (1 - p.life / p.all) * 3.4));
    }
    g.globalAlpha = 1;
    mark("life");

    // The dark, and the lamps.
    const darks = this.darks(rooms, f, inView);
    this.light.paint(w, h, cam, darks, t);
    screen();
    g.globalCompositeOperation = "multiply";
    g.imageSmoothingEnabled = true;
    g.drawImage(this.light.canvas, 0, 0, Math.ceil(w / LightMap.DIV) * LightMap.DIV, Math.ceil(h / LightMap.DIV) * LightMap.DIV);
    g.globalCompositeOperation = "source-over";
    mark("light");

    world();
    g.globalCompositeOperation = "lighter";
    for (const r of rooms) {
      const lit = s[r.id].state !== "sealed" && s[r.id].state !== "mute";
      const art = ART[r.id];
      if (r.id !== "roof" && !lit) continue;
      if (r.id === "roof") {
        art.glow?.(g, s, f);
        continue;
      }
      g.save();
      g.beginPath();
      g.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      g.clip();
      bloom(g, darks.find((d) => d.box === r)!.lights, t);
      art.glow?.(g, s, f);
      g.restore();
    }
    for (const d of DOORS) if (d.x1 - d.x0 > 60 && inView({ x0: d.x0, x1: d.x1, y0: d.y - d.h, y1: d.y })) flame(g, (d.x0 + d.x1) / 2, d.y - 72, 5.4, t, d.x0);
    if (inView({ x0: -400, x1: 100, y0: -200, y1: 0 }) || inView({ x0: 2500, x1: 2800, y0: -200, y1: 0 }) || inView({ x0: 180, x1: 390, y0: -1240, y1: -1170 }) || sky.feast === "hallows") outsideGlow(g, f);
    if (this.open.cell && inView(cellSheet.box)) flame(g, 1240, -509, 4.4, t, 3);
    this.heroGlow(g, t);
    const gh = this.life === 2 ? ghostAt(t, sky) : null;
    if (gh && inView({ x0: gh.x - 60, x1: gh.x + 60, y0: gh.y - 80, y1: gh.y + 40 })) drawGhost(g, gh, t, smooth(150, 50, Math.hypot(gh.x - this.hero.x, gh.y - this.hero.y + 30)));
    g.globalCompositeOperation = "source-over";
    mark("glow");

    for (const q of this.mass) if (inView(q.box)) this.sheets.draw(g, q, to);
    if (box.y1 > WORLD.y1 - 6) {
      g.fillStyle = "#101013";
      g.fillRect(box.x0, WORLD.y1 - 6, box.x1 - box.x0, box.y1 - WORLD.y1 + 7);
    }
    for (const b of this.bats) if (inView({ x0: b.x - 20, x1: b.x + 20, y0: b.y - 20, y1: b.y + 20 })) drawBat(g, b, t);
    // Weather in front, only where there is no roof.
    const out = OUTDOORS.filter(inView);
    if (sky.weather !== "clear" && this.life > 0 && out.length) {
      g.save();
      g.beginPath();
      for (const o of out) g.rect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
      screen();
      g.clip();
      this.heaven.weather(g, view, sky, t, 1);
      g.restore();
      world();
    }
    if (this.ripple) {
      const k = this.ripple.t / 0.5;
      g.globalAlpha = (1 - k) * 0.8;
      g.strokeStyle = "#f2ede3";
      g.lineWidth = 1.4 / cam.z;
      g.stroke(disc(this.ripple.x, this.ripple.y, (5 + k * 16) / cam.z));
      g.globalAlpha = 1;
    }
    if (this.zoomed === "all") {
      // Where one is, on the map.
      const y = this.hero.y - 104 - Math.sin(t * 3) * 7;
      fill(g, new Path2D(`M${this.hero.x} ${y + 26} L${this.hero.x - 17} ${y - 4} Q${this.hero.x} ${y + 5} ${this.hero.x + 17} ${y - 4} Z`), "#d7263d", "#f2ede3", 3);
    }
    mark("walls");
    this.pin(cam);
  }
  private meter() {
    if (!import.meta.env.DEV) return () => undefined;
    let last = performance.now();
    return (name: string) => {
      const n = performance.now();
      this.cost.parts[name] = lerp(this.cost.parts[name] ?? n - last, n - last, 0.05);
      last = n;
    };
  }

  /** What the player lights. */
  private own(): Light[] {
    const h = this.hero;
    // The player always carries a little light: one must see where one goes.
    const own: Light[] = [{ x: h.x, y: h.y - 44, r: this.dress.hold === "lantern" ? 0 : 118, c: PALE, a: 0.4 }];
    if (this.dress.hold === "lantern") own.push({ x: h.x + h.dir * 15, y: h.y - 32, r: 178, c: WARM, a: 0.86, flame: 1 });
    if (this.dress.hold === "staff") own.push({ x: h.x + h.dir * 9, y: h.y - 74, r: 140, c: [1, 0.42, 0.46], a: 0.5 });
    return own;
  }
  private darks(rooms: typeof ROOMS, f: Frame, inView: (b: Box) => boolean): Dark[] {
    const { s, sky } = this;
    const day = sky.day * 0.8 + sky.dawn * 0.15;
    const mixed = (k = 1) => NIGHT.map((v, i) => clamp((lerp(v, DAY[i]!, day) + sky.moon * 0.035) * k)) as unknown as [number, number, number];
    const h = this.hero;
    const own = this.own();
    const list: Dark[] = [];
    for (const r of rooms) {
      if (r.id === "roof") continue;
      const shut = s[r.id].state === "sealed" || s[r.id].state === "mute";
      list.push({ box: r, shape: r.id === "garden" ? GLASS : undefined, c: mixed(shut ? 0.86 : ART[r.id].dim ?? 1), lights: [...(shut ? [] : ART[r.id].lights(s, f)), ...(inside(h, r) ? own : []), ...(shut ? [{ x: r.stand, y: r.y1 - 90, r: 210, c: PALE, a: 0.16 }] : [])] });
    }
    for (const d of DOORS) {
      const b = { x0: d.x0, x1: d.x1, y0: d.y - d.h - 6, y1: d.y };
      if (inView(b)) list.push({ box: b, c: mixed(), lights: [...passageLights(d), ...(inside(h, b) ? own : [])] });
    }
    for (const w of HATCHES) if (inView(w)) list.push({ box: w, c: mixed(), lights: inside(h, w) ? own : [] });
    if (this.open.cell) list.push({ box: { ...CELL, x0: 1214, y1: CELL.y1 + 1 }, c: mixed(0.9), lights: [{ x: 1240, y: -512, r: 120, c: WARM, a: 0.9, flame: 3 }, ...(h.y < -460 && h.x > 1190 ? own : [])] });
    return list;
  }

  /* ── The player ── */
  private body(t: number): Body {
    const h = this.hero;
    const way = h.way ? WAYS.find((v) => v.id === h.way)! : null;
    const b = bodyOf(h, way?.kind === "ladder", t);
    const hold = this.dress.hold;
    if (hold === "none" || hold === "raven" || b.back || !(h.floor || h.way)) return b;
    // What it carries goes with it, steadier than the arm.
    const sway = Math.sin(h.phase * 2) * Math.min(1, Math.abs(h.vx) / 90);
    if (hold === "lantern") ((b.hands[2] = 18 + b.lean * 20), (b.hands[3] = -55 + sway * 1.5), (b.tool = { kind: "lantern", a: -b.lean * 0.7 + Math.sin(t * 2.1) * 0.05 + sway * 0.12 }));
    if (hold === "book") ((b.hands[2] = 13), (b.hands[3] = -47 + sway), (b.tool = { kind: "book", a: 0.1 }));
    if (hold === "staff") ((b.hands[2] = 16 + b.lean * 14), (b.hands[3] = -50 + sway * 1.4), (b.tool = { kind: "staff", a: b.lean * 0.9 }));
    return b;
  }
  private drawHero(g: G, t: number) {
    const h = this.hero;
    drawFolk(g, h.x, h.y, HERO, h.dir, heroLook(this.s.rank, this.dress.cloak), this.body(t), { cape: this.life ? this.cape : undefined, lit: this.zoomed === "all" });
    if (this.dress.hold === "raven" && !h.way) raven(g, h.x - h.dir * 5, h.y - HERO * 0.79 + Math.sin(h.phase * 2) * Math.min(1.4, Math.abs(h.vx) / 80), Math.sign(h.dir) || 1, t);
  }
  private heroGlow(g: G, t: number) {
    const h = this.hero;
    if (h.way && WAYS.find((v) => v.id === h.way)!.kind === "ladder") return;
    if (this.dress.hold === "lantern" && (h.floor || h.way)) halo(g, h.x + h.dir * (14 + Math.abs(h.vx) * 0.02), h.y - 29, 40 + Math.sin(t * 9) * 1.5, [1, 0.62, 0.26], 0.75);
    if (this.dress.hold === "staff" && (h.floor || h.way)) halo(g, h.x + h.dir * 12, h.y - 71, 30, [0.95, 0.2, 0.28], 0.8);
  }

  /** Words follow what they belong to: the page made them, the engine puts them in their place. */
  private pin(cam: { x: number; y: number; z: number }) {
    const top = this.margin;
    /** `keep`: pushed back inside when it would leave the picture; the others vanish with their owner. */
    const at = (el: HTMLElement | null | undefined, x: number, y: number, keep = true) => {
      if (!el) return;
      let sx = (x - cam.x) * cam.z + this.w / 2;
      const sy = (y - cam.y) * cam.z + this.h / 2;
      const gone = keep && (sx < -30 || sx > this.w + 30 || sy < -20 || sy > this.h + 60);
      el.style.visibility = gone ? "hidden" : "";
      if (gone) return;
      const half = el.offsetWidth / 2 + 10;
      if (keep) sx = clamp(sx, half, Math.max(half, this.w - half));
      el.style.transform = `translate3d(${sx.toFixed(1)}px,${Math.max(keep ? el.offsetHeight + top : 0, sy).toFixed(1)}px,0) translate(-50%,-100%)`;
    };
    const th = this.thing;
    if (this.named) at(this.anchors.named, this.named.x, this.named.y);
    const head = (id: string): [number, number] | null => {
      if (id === "cat") return [this.cat.w.x, this.cat.w.y - 34];
      if (id === "hero") return [this.hero.x, this.hero.y - 88];
      const o = this.souls.find((q) => q.id === id);
      return o ? [o.w.x, o.w.y - o.trade.size - 9] : null;
    };
    const by = this.by && head(this.by);
    if (by) at(this.anchors.who, by[0], by[1]);
    // The prompt of the thing goes up a step when another word stands in its place.
    const a = this.anchors.thing;
    let up = th ? this.floorY(th.floor) - th.h : 0;
    const giveWay = (el: HTMLElement | null, x: number, y: number) => {
      if (th && a && el && Math.abs(th.x - x) * cam.z < (a.offsetWidth + el.offsetWidth) / 2 + 6 && up > y - (el.offsetHeight + 6) / cam.z && up - a.offsetHeight / cam.z < y) up = y - (el.offsetHeight + 6) / cam.z;
    };
    if (by) giveWay(this.anchors.who, by[0], by[1]);
    for (const [id, el] of this.anchors.speech) {
      const p = id !== "hero" && head(id);
      if (p) giveWay(el, p[0], p[1]);
    }
    if (th) at(a, th.x, up);
    for (const [id, el] of this.anchors.speech) {
      const p = head(id);
      if (!p) continue;
      // What the hero says goes over that prompt, never across it.
      const tall = (a?.offsetHeight ?? 0) / cam.z;
      if (id === "hero" && th && p[1] > up - tall && p[1] - el.offsetHeight / cam.z < up) p[1] = up - tall - 6 / cam.z;
      at(el, p[0], p[1]);
      // A name steps aside for a voice.
      const n = this.named;
      if (n && this.anchors.named && Math.abs(n.x - p[0]) < 190 / cam.z && Math.abs(n.y - p[1]) < 90 / cam.z) this.anchors.named.style.visibility = "hidden";
    }
    if (this.zoomed === "all") for (const [id, el] of this.anchors.labels) {
      const r = room(id);
      // High in the room, over the vault: what happens on the floor stays in sight.
      const roof = id === "roof";
      at(el, ((roof ? 700 : r.x0) + (roof ? 1240 : r.x1)) / 2, roof ? -776 : id === "garden" ? r.y0 + 170 : r.y0 + 34 + 30 / cam.z, false);
    }
  }
  private floorY = (id: string) => floorsOf(true).find((f) => f.id === id)!.y;
  /** Development only. */
  get debug() {
    return { cam: this.cam, sheets: this.sheets, cat: this.cat, light: this.light };
  }
}

const inside = (p: { x: number; y: number }, b: Box) => p.x > b.x0 - 150 && p.x < b.x1 + 150 && p.y > b.y0 - 60 && p.y < b.y1 + 100;
const GLASS = new Path2D("M1836 0 L1836 -249 L2168 -399 L2500 -249 L2500 0 Z");
/** Where the moving parts of each room reach: a small picture costs little to draw again. Measured over a year of hours. */
const reach = (x0: number, x1: number, y0: number, y1: number): Box => ({ x0, x1, y0, y1 });
const REACH: Record<RoomId, Box[]> = {
  hall: [reach(668, 732, -116, -30)],
  library: [reach(930, 994, -460, -376), reach(1168, 1208, -536, -492)],
  forge: [reach(172, 324, -80, 4)],
  tower: [reach(188, 326, -728, -636), reach(354, 384, -760, -636), reach(386, 432, -1022, -976)],
  treasury: [reach(1372, 1412, -174, -150), reach(1490, 1546, -64, -34)],
  garden: [reach(1922, 2006, -232, -174), reach(2206, 2294, -232, -174)],
  laboratory: [reach(178, 470, -464, -360)],
  scriptorium: [reach(1606, 1714, -452, -362)],
  crypt: [reach(1508, 1704, 112, 331)],
  roof: [reach(500, 630, -864, -700), reach(705, 825, -762, -632), reach(930, 1014, -746, -632), reach(1122, 1254, -880, -726), reach(1284, 1384, -778, -706)],
  dungeon: [reach(244, 518, 40, 331)],
};
const RATS = [[1230, 1330, -0.5, 0.3], [530, 30, 329.5, 0.72], [700, 1100, 329.5, 0.05]] as const;
const PLAIN = [[-900, 2, 3160, 400], [-34, -638, 1834, 2], [66, -1124, 514, -638]] as const;
const OUTDOORS: Box[] = [
  { x0: -820, x1: -36, y0: -1480, y1: 0 },
  { x0: -36, x1: 64, y0: -1480, y1: -640 },
  { x0: 516, x1: 1836, y0: -1480, y1: -640 },
  { x0: 1836, x1: 2536, y0: -1480, y1: -430 },
  { x0: 2536, x1: 3080, y0: -1480, y1: 0 },
];

function raven(g: G, x: number, y: number, d: number, t: number) {
  g.save();
  g.translate(x, y);
  g.scale(d * 0.8, 0.8);
  const n = Math.sin(t * 0.9) > 0.86 ? 0.3 : Math.sin(t * 0.37) * 0.12;
  fill(g, new Path2D("M-5 0 C-9 -8 -3 -15 4 -14 C8 -13 8 -5 3 0 L-15 5 L-13 1 Z"), "#141418", "#b9c6ec", 1);
  for (let i = 0; i < 3; i++) stroke(g, [-1 - i, -9 + i * 3, -9 - i * 1.4, 1 + i], "#4a5470", 0.9);
  g.translate(4, -13);
  g.rotate(n);
  fill(g, new Path2D("M-4 2 C-5 -5 3 -8 6 -4 L14 -1.500 L6 1.500 C4 4 -2 4 -4 2 Z"), "#141418", "#b9c6ec", 1);
  g.fillStyle = "#d7263d";
  g.fill(disc(3.4, -2.6, 1));
  g.restore();
}
export { beam, CLOAKS, tool };
