import { acting, blend, bodyOf, drawFolk, HABITS, stand, type Act, type Body, type Look } from "./folk";
import { clamp, rng, smooth, type G } from "./pen";
import type { Sky } from "./season";
import type { Citadel } from "./state";
import { newWalker, send, stepWalker, type Map2, type Walker } from "./walk";
import { FLOORS, WAYS, type RoomId } from "./world";

/**
 * Those who live here: one trade a room. Each has places in its room and a gesture for each place;
 * it stays a while, walks to the next, visits a neighbour now and then, sleeps at night. What it
 * does follows what is true: the smith strikes when something builds, the watchman runs on an alert.
 */
export type SoulId = "steward" | "librarian" | "smith" | "watchman" | "treasurer" | "gardener" | "alchemist" | "scribe" | "keeper" | "jailer" | "stargazer";

interface Spot {
  x: number;
  floor: string;
  act: Act;
  dir: 1 | -1;
  /** Weight, by what is true. 0: not now. */
  w?: (s: Citadel, sky: Sky) => number;
  /** Seconds. */
  stay?: number;
  hurry?: boolean;
}
interface Trade {
  id: SoulId;
  room: RoomId;
  look: Look;
  size: number;
  spots: Spot[];
  /** Where it sleeps. */
  bed: { x: number; floor: string; dir: 1 | -1 };
}
const open = (r: RoomId) => (s: Citadel) => (s[r].state === "sealed" || s[r].state === "mute" ? 0 : 1);
const HOT = (s: Citadel) => s.tower.down.length > 0 || s.tower.alerts > 0;

export const TRADES: Trade[] = [
  {
    id: "steward",
    room: "hall",
    look: { cloth: HABITS.ash, hat: "cowl", mantle: 1, belt: "keys" },
    size: 63,
    bed: { x: 640, floor: "ground", dir: 1 },
    spots: [
      { x: 654, floor: "ground", act: "read", dir: -1 },
      { x: 760, floor: "ground", act: "sweep", dir: 1 },
      { x: 880, floor: "ground", act: "stand", dir: 1 },
      { x: 960, floor: "ground", act: "sweep", dir: -1 },
      { x: 730, floor: "ground", act: "stand", dir: -1 },
    ],
  },
  {
    id: "librarian",
    room: "library",
    look: { cloth: HABITS.dust, hat: "hood", mantle: 1, belt: "book" },
    size: 60,
    bed: { x: 902, floor: "first", dir: 1 },
    spots: [
      { x: 660, floor: "first", act: "dust", dir: 1, w: open("library") },
      { x: 748, floor: "first", act: "read", dir: 1 },
      { x: 836, floor: "first", act: "read", dir: 1, w: (s) => (s.library.due > 0 ? 2 : 0.6) },
      { x: 1000, floor: "first", act: "look", dir: -1 },
      { x: 1080, floor: "gallery", act: "dust", dir: 1, stay: 9, w: (s) => 0.6 * open("library")(s) },
    ],
  },
  {
    id: "smith",
    room: "forge",
    look: { cloth: HABITS.soot, hat: "coif", apron: "#6b4a34", beard: "#b5b0a8", girth: 1.24 },
    size: 63,
    bed: { x: 372, floor: "ground", dir: -1 },
    spots: [
      { x: 268, floor: "ground", act: "hammer", dir: 1, stay: 16, w: (s) => (s.forge.busy ? 7 : s.forge.blades.some((b) => b.dirty) ? 2 : 0) },
      { x: 208, floor: "ground", act: "bellows", dir: -1, stay: 8, w: (s) => (s.forge.busy ? 2 : s.forge.commits ? 1 : 0.2) * open("forge")(s) },
      { x: 384, floor: "ground", act: "look", dir: 1, w: open("forge") },
      { x: 346, floor: "ground", act: "stand", dir: -1 },
      { x: 236, floor: "ground", act: "wash", dir: 1, w: (s) => (s.forge.busy ? 0 : 0.8) },
    ],
  },
  {
    id: "watchman",
    room: "tower",
    look: { cloth: HABITS.coal, hat: "helm", collar: true },
    size: 61,
    bed: { x: 330, floor: "second", dir: 1 },
    spots: [
      { x: 338, floor: "second", act: "look", dir: 1, w: open("tower") },
      { x: 214, floor: "second", act: "guard", dir: 1 },
      { x: 300, floor: "landing", act: "look", dir: -1, stay: 7, w: open("tower") },
      { x: 250, floor: "top", act: "watch", dir: 1, stay: 12 },
      { x: 392, floor: "top", act: "ring", dir: 1, stay: 5, hurry: true, w: (s) => (HOT(s) ? 6 : 0) },
      { x: 252, floor: "second", act: "look", dir: -1, stay: 3, hurry: true, w: (s) => (HOT(s) ? 6 : 0) },
    ],
  },
  {
    id: "treasurer",
    room: "treasury",
    look: { cloth: HABITS.wine, hat: "coif", beard: "#e8dfcf", girth: 1.22, belt: "purse" },
    size: 57,
    bed: { x: 1484, floor: "ground", dir: 1 },
    spots: [
      { x: 1490, floor: "ground", act: "count", dir: 1, stay: 18, w: (s) => 2 * open("treasury")(s) },
      { x: 1640, floor: "ground", act: "look", dir: 1, w: open("treasury") },
      { x: 1746, floor: "ground", act: "count", dir: -1, w: open("treasury") },
      { x: 1440, floor: "ground", act: "stand", dir: 1 },
    ],
  },
  {
    id: "gardener",
    room: "garden",
    look: { cloth: HABITS.moss, hat: "wide", apron: "#7a6a50" },
    size: 60,
    bed: { x: 2300, floor: "ground", dir: -1 },
    spots: [
      { x: 1948, floor: "ground", act: "water", dir: 1, w: (s) => (s.garden.plants.length ? 2 : 0.3) },
      { x: 2064, floor: "ground", act: "water", dir: 1, w: (s) => (s.garden.plants.length > 2 ? 2 : 0) },
      { x: 2176, floor: "ground", act: "tend", dir: 1, w: (s) => (s.garden.plants.length > 3 ? 2 : 0) },
      { x: 2010, floor: "ground", act: "tend", dir: -1, w: (s) => (s.garden.plants.length ? 1.4 : 0) },
      { x: 2320, floor: "ground", act: "stand", dir: -1 },
      { x: 2350, floor: "ground", act: "wash", dir: 1, w: () => 0.6 },
    ],
  },
  {
    id: "alchemist",
    room: "laboratory",
    look: { cloth: HABITS.rust, hat: "hood", apron: "#3a3941", eyes: "#9adfc2" },
    size: 60,
    bed: { x: 262, floor: "first", dir: -1 },
    spots: [
      { x: 178, floor: "first", act: "stir", dir: 1, stay: 15, w: (s) => (s.laboratory.training ? 5 : 1.5) },
      { x: 254, floor: "first", act: "write", dir: -1 },
      { x: 330, floor: "first", act: "look", dir: 1 },
      { x: 280, floor: "first", act: "read", dir: 1 },
    ],
  },
  {
    id: "scribe",
    room: "scriptorium",
    look: { cloth: HABITS.night, hat: "coif", belt: "rope" },
    size: 58,
    bed: { x: 1430, floor: "first", dir: 1 },
    spots: [
      { x: 1430, floor: "first", act: "write", dir: 1, stay: 22, w: () => 2.4 },
      { x: 1560, floor: "first", act: "read", dir: 1 },
      { x: 1612, floor: "first", act: "look", dir: 1 },
      { x: 1712, floor: "first", act: "dust", dir: -1, w: () => 0.6 },
    ],
  },
  {
    id: "keeper",
    room: "crypt",
    look: { cloth: HABITS.coal, hat: "hood", mantle: 2, eyes: "#f0707f" },
    size: 66,
    bed: { x: 760, floor: "deep", dir: 1 },
    spots: [
      { x: 1230, floor: "deep", act: "dust", dir: 1 },
      { x: 1400, floor: "deep", act: "look", dir: 1 },
      { x: 1500, floor: "deep", act: "guard", dir: 1, stay: 16, w: (s) => (s.crypt.foe ? 3 : 0) },
      { x: 740, floor: "deep", act: "read", dir: -1 },
      { x: 1330, floor: "deep", act: "sweep", dir: -1 },
    ],
  },
  {
    id: "jailer",
    room: "dungeon",
    look: { cloth: HABITS.soot, hat: "cowl", belt: "keys", girth: 1.18 },
    size: 62,
    bed: { x: 146, floor: "deep", dir: 1 },
    spots: [
      { x: 214, floor: "deep", act: "guard", dir: 1, stay: 15, w: () => 2 },
      { x: 470, floor: "deep", act: "guard", dir: -1 },
      { x: 150, floor: "deep", act: "sit", dir: 1 },
      { x: 420, floor: "deep", act: "look", dir: -1, w: (s) => (s.dungeon.today ? 2 : 0.3) },
    ],
  },
  {
    id: "stargazer",
    room: "roof",
    look: { cloth: HABITS.night, hat: "hood", mantle: 1, eyes: "#b9c6ec" },
    size: 59,
    bed: { x: 1340, floor: "second", dir: -1 },
    spots: [
      { x: 700, floor: "second", act: "watch", dir: 1, stay: 18, w: (_, k) => (k.day < 0.4 ? 3 : 0.3) },
      { x: 860, floor: "second", act: "write", dir: -1, w: () => 0.8 },
      { x: 1010, floor: "second", act: "look", dir: 1 },
      { x: 1330, floor: "second", act: "stand", dir: 1 },
    ],
  },
];
export const tradeOf = (r: RoomId) => TRADES.find((t) => t.room === r);

export interface Soul {
  id: SoulId;
  trade: Trade;
  w: Walker;
  act: Act;
  dir: 1 | -1;
  /** Seconds left at this place. */
  left: number;
  hurry: boolean;
  /** 0 walking, 1 fully in its gesture. */
  in: number;
  /** Turned to someone: seconds left. */
  heed: number;
  heedX: number;
  talk: number;
  visiting: SoulId | null;
  seed: number;
  night: boolean;
}

const HOUSE: Map2 = { floors: FLOORS, ways: WAYS };
const floorY = (id: string) => FLOORS.find((f) => f.id === id)!.y;

export function newSouls(s: Citadel, sky: Sky, seed = 5): Soul[] {
  const r = rng(seed);
  return TRADES.map((trade, i) => {
    const spot = choose(trade, s, sky, r) ?? trade.spots[0]!;
    const bed = sleeps(trade, sky, s);
    const at = bed ? { x: trade.bed.x, floor: trade.bed.floor } : spot;
    const k = trade.size / 74;
    const w = newWalker(at, floorY(at.floor), 46 + r() * 8, 57 * k);
    w.face = bed ? trade.bed.dir : spot.dir;
    w.dir = w.face;
    return { id: trade.id, trade, w, act: bed ? "sleep" : spot.act, dir: bed ? trade.bed.dir : spot.dir, left: 2 + r() * 14, hurry: false, in: 1, heed: 0, heedX: 0, talk: 0, visiting: null, seed: i * 1.31 + 0.4, night: bed };
  });
}
/** Honest people sleep at night. The stargazer sleeps by day; the watchman, when nothing is wrong. */
export function sleeps(t: Trade, sky: Sky, s: Citadel): boolean {
  if (t.id === "stargazer") return sky.day > 0.85;
  if (t.id === "watchman" || t.id === "keeper" || t.id === "jailer") return false;
  if (t.id === "smith" && s.forge.busy) return false;
  if (t.id === "alchemist" && s.laboratory.training) return false;
  return sky.asleep;
}
function choose(t: Trade, s: Citadel, sky: Sky, r: () => number, not?: number): Spot | null {
  const list = t.spots.map((p) => ({ p, w: p.x === not ? 0 : p.w ? p.w(s, sky) : 1 }));
  let all = list.reduce((n, v) => n + v.w, 0);
  if (!all) return null;
  let k = r() * all;
  for (const v of list) if ((k -= v.w) < 0) return v.p;
  all = 0;
  return null;
}

export function stepSouls(souls: Soul[], s: Citadel, sky: Sky, dt: number, met: (a: Soul, b: Soul) => void) {
  for (const o of souls) {
    o.talk = Math.max(0, o.talk - dt);
    if (o.heed > 0) {
      // Someone speaks to it: it stops, and turns.
      o.heed -= dt;
      if (!o.w.plan && o.act !== "sleep") {
        o.w.face = o.heedX > o.w.x ? 1 : -1;
        stepWalker(o.w, HOUSE, null, dt);
        o.in = Math.min(1, o.in + dt * 3);
        continue;
      }
    }
    if (o.w.plan) {
      o.in = Math.max(0, o.in - dt * 5);
      const told = stepWalker(o.w, HOUSE, null, dt);
      if (told === "arrive") {
        o.w.face = o.dir;
        const v = o.visiting && souls.find((q) => q.id === o.visiting);
        if (v && Math.abs(v.w.x - o.w.x) < 90 && Math.abs(v.w.y - o.w.y) < 5 && v.act !== "sleep") met(o, v);
      }
      continue;
    }
    stepWalker(o.w, HOUSE, null, dt);
    if (Math.abs(o.w.vx) < 4) o.w.face = o.dir;
    o.in = Math.min(1, o.in + dt * 2.6);
    o.left -= dt;
    const bed = sleeps(o.trade, sky, s);
    if (bed !== o.night) o.left = Math.min(o.left, 3 * Math.random());
    const alarm = o.id === "watchman" && HOT(s) && !o.hurry;
    if (alarm) o.left = 0;
    if (o.left > 0) continue;
    o.night = bed;
    o.visiting = null;
    if (bed) {
      o.act = "sleep";
      o.dir = o.trade.bed.dir;
      o.left = 60;
      if (Math.abs(o.w.x - o.trade.bed.x) > 3 || o.w.floor !== o.trade.bed.floor) send(o.w, HOUSE, { floor: o.trade.bed.floor, x: o.trade.bed.x });
      continue;
    }
    // Sometimes, news from the room next door.
    if (Math.random() < 0.09 && !HOT(s)) {
      const near = souls.filter((q) => q !== o && q.act !== "sleep" && !q.w.plan && q.w.floor && Math.abs(q.w.x - o.w.x) < 800 && q.w.floor === o.w.floor);
      const v = near[Math.floor(Math.random() * near.length)];
      if (v) {
        const side = v.w.x > o.w.x ? -1 : 1;
        o.visiting = v.id;
        o.act = "talk";
        o.dir = -side as 1 | -1;
        o.left = 9;
        v.left = Math.max(v.left, 18);
        send(o.w, HOUSE, { floor: v.w.floor!, x: v.w.x + side * 44 });
        continue;
      }
    }
    const spot = choose(o.trade, s, sky, Math.random, o.w.x);
    if (!spot) {
      o.left = 6;
      continue;
    }
    o.act = spot.act;
    o.dir = spot.dir;
    o.hurry = !!spot.hurry;
    o.left = (spot.stay ?? 11) * (0.7 + Math.random() * 0.7);
    send(o.w, HOUSE, { floor: spot.floor, x: spot.x }, o.hurry);
  }
}
export function heed(o: Soul, x: number, time = 6) {
  o.heed = time;
  o.heedX = x;
  o.talk = Math.max(o.talk, 2.6);
  if (o.w.plan && o.w.floor) {
    o.w.plan = null;
    o.act = "stand";
    o.left = Math.max(o.left, 5);
  }
}

export function soulBody(o: Soul, t: number): Body {
  const ladder = !!o.w.way && WAYS.find((v) => v.id === o.w.way)!.kind === "ladder";
  const go = bodyOf(o.w, ladder, t, o.seed);
  if (o.w.plan || o.w.way || Math.abs(o.w.vx) > 6) return go;
  const act: Act = o.act === "sleep" ? "sleep" : o.talk > 0 ? "talk" : o.heed > 0 ? "stand" : o.act;
  const b = act === "stand" ? stand(t, o.seed) : acting(act, t, o.seed);
  return o.in < 1 ? blend(stand(t, o.seed), b, smooth(0, 1, clamp(o.in))) : b;
}
export function drawSoul(g: G, o: Soul, t: number, lit = false) {
  drawFolk(g, o.w.x, o.w.y, o.trade.size, o.w.dir, o.trade.look, soulBody(o, t), { lit });
}
