import type { Floor, Way } from "./world";

/**
 * Walking in the citadel: floors one stands on, ways (stairs, ladders) between them, a small body
 * with weight, and the shortest way from a place to another. Pure: no canvas, no clock of its own.
 */
export interface Place {
  floor: string;
  x: number;
}
export type Step = { to: number } | { way: string; up: boolean };

export interface Map2 {
  floors: Floor[];
  ways: Way[];
}

const LADDER = 1.9; // a ladder is slower than a walk, and less pleasant
const cost = (w: Way) => Math.hypot(w.x1 - w.x0, w.y1 - w.y0) * (w.kind === "ladder" ? LADDER : 1.25);

/** The steps from a place to another; null when there is no way. */
export function findPath(map: Map2, from: Place, to: Place): Step[] | null {
  if (from.floor === to.floor) return [{ to: to.x }];
  interface Node {
    way: Way;
    top: boolean;
  }
  const nodes: Node[] = map.ways.flatMap((way) => [
    { way, top: false },
    { way, top: true },
  ]);
  const floorOf = (n: Node) => (n.top ? n.way.high : n.way.low);
  const xOf = (n: Node) => (n.top ? n.way.x1 : n.way.x0);
  const best = new Map<Node, number>();
  const prev = new Map<Node, Node | null>();
  const open = new Set<Node>();
  for (const n of nodes)
    if (floorOf(n) === from.floor) {
      best.set(n, Math.abs(xOf(n) - from.x));
      prev.set(n, null);
      open.add(n);
    }
  let end: Node | null = null;
  let endCost = Infinity;
  while (open.size) {
    let n: Node | null = null;
    for (const o of open) if (!n || best.get(o)! < best.get(n)!) n = o;
    open.delete(n!);
    const c = best.get(n!)!;
    if (c >= endCost) break;
    if (floorOf(n!) === to.floor && c + Math.abs(xOf(n!) - to.x) < endCost) {
      end = n;
      endCost = c + Math.abs(xOf(n!) - to.x);
    }
    for (const m of nodes) {
      const same = m.way === n!.way && m.top !== n!.top;
      if (!same && (floorOf(m) !== floorOf(n!) || m === n)) continue;
      const d = c + (same ? cost(m.way) : Math.abs(xOf(m) - xOf(n!)));
      if (d < (best.get(m) ?? Infinity)) (best.set(m, d), prev.set(m, n), open.add(m));
    }
  }
  if (!end) return null;
  const chain: Node[] = [];
  for (let n: Node | null = end; n; n = prev.get(n) ?? null) chain.unshift(n);
  const steps: Step[] = [];
  chain.forEach((n, i) => {
    const before = chain[i - 1];
    if (before && before.way === n.way) steps.push({ way: n.way.id, up: n.top });
    else if (chain[i + 1]?.way === n.way) steps.push({ to: xOf(n) });
  });
  steps.push({ to: to.x });
  return steps;
}

/** The floor under a point (what a click means), the nearest one if there is none below. */
export function floorUnder(map: Map2, x: number, y: number): Place {
  let best: Floor | null = null;
  let score = Infinity;
  for (const f of map.floors) {
    const out = Math.max(0, f.x0 - x, x - f.x1);
    const below = f.y - y;
    const d = (below >= -14 ? below : -below * 3 + 60) + out * 2.2;
    if (d < score) ((score = d), (best = f));
  }
  return { floor: best!.id, x: Math.min(best!.x1, Math.max(best!.x0, x)) };
}

/* ── The body ── */

export interface Hands {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  run: boolean;
  jump: boolean;
}
export const NO_HANDS: Hands = { left: false, right: false, up: false, down: false, run: false, jump: false };

export interface Walker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 1 right, -1 left, in between while turning. */
  dir: number;
  face: 1 | -1;
  floor: string | null;
  /** In the air: the walls it stays between. */
  walls: [number, number] | null;
  way: string | null;
  /** Where on the way, 0 at the bottom, 1 at the top. */
  u: number;
  /** Radians of the step: it follows the ground covered, so feet never slide. */
  phase: number;
  plan: Step[] | null;
  walk: number;
  run: number;
  /** Ground covered in a whole cycle of two steps, walking. */
  stride: number;
  hurry: boolean;
  /** Seconds since the last landing, and how hard it was (0 to 1). */
  landed: number;
  hit: number;
}
export const newWalker = (p: Place, y: number, speed = 108, stride = 57): Walker => ({ x: p.x, y, vx: 0, vy: 0, dir: 1, face: 1, floor: p.floor, walls: null, way: null, u: 0, phase: 0, plan: null, walk: speed, run: speed * 1.85, stride, hurry: false, landed: 9, hit: 0 });

const G = 1150;
const JUMP = 372;
const toward = (v: number, to: number, by: number) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

export const wayAt = (w: Way, u: number) => ({ x: w.x0 + (w.x1 - w.x0) * u, y: w.y0 + (w.y1 - w.y0) * u });

/** Moves a body for dt seconds, by hand or along its plan. Tells what happened. */
export function stepWalker(w: Walker, map: Map2, hands: Hands | null, dt: number): "land" | "arrive" | null {
  let told: "land" | "arrive" | null = null;
  w.landed += dt;
  const byHand = hands && (hands.left || hands.right || hands.up || hands.down || hands.jump);
  if (byHand) w.plan = null;
  let want = 0; // -1, 0, 1
  let limit = Infinity; // distance left to where it goes
  let climb = 0;
  let fast = w.hurry;
  const step = w.plan?.[0];
  if (byHand) {
    want = (hands.right ? 1 : 0) - (hands.left ? 1 : 0);
    climb = (hands.up ? 1 : 0) - (hands.down ? 1 : 0);
    fast = hands.run;
  } else if (step) {
    if ("to" in step) {
      const d = step.to - w.x;
      limit = Math.abs(d);
      const last = w.plan!.length === 1;
      if (last ? limit < 1.5 && Math.abs(w.vx) < 60 : limit < 7) {
        if (last) w.x = step.to;
        w.plan!.shift();
        if (!w.plan!.length) ((w.plan = null), (w.hurry = false), (told = "arrive"));
        else limit = 0;
      } else want = Math.sign(d);
      // The next step is a way: no need to stop dead before it.
      if (w.plan && w.plan.length > 1) limit += 14;
    } else climb = step.up ? 1 : -1;
  }

  // On stairs or a ladder.
  if (w.way) {
    const way = map.ways.find((v) => v.id === w.way)!;
    const long = Math.hypot(way.x1 - way.x0, way.y1 - way.y0);
    const stair = way.kind === "stair";
    let go = climb;
    if (!go && stair && want) go = want * Math.sign(way.x1 - way.x0);
    const top = (stair ? (fast ? 190 : 100) : fast ? 140 : 82) * (w.walk / 108);
    w.vx = toward(w.vx, go * top, 900 * dt); // speed along the way
    w.u += (w.vx * dt) / long;
    if (stair && w.vx) w.face = (Math.sign(w.vx) * Math.sign(way.x1 - way.x0)) as 1 | -1;
    w.phase += ((Math.abs(w.vx) * dt) / (stair ? w.stride * 0.9 : w.stride * 0.62)) * Math.PI * 2;
    const out = w.u >= 1 ? "high" : w.u <= 0 ? "low" : null;
    if (out) {
      w.u = out === "high" ? 1 : 0;
      w.floor = way[out];
      w.way = null;
      w.vx = stair ? w.vx * Math.sign(way.x1 - way.x0) * 0.7 : 0;
      if (step && "way" in step) w.plan!.shift();
    }
    const p = wayAt(way, w.u);
    w.x = p.x;
    w.y = p.y;
    w.vy = 0;
  } else if (w.floor) {
    const f = map.floors.find((v) => v.id === w.floor)!;
    // Take a way?
    if (climb) {
      const wanted = step && "way" in step && !byHand ? step.way : null;
      const near = map.ways
        .filter((v) => (climb > 0 ? v.low : v.high) === w.floor && (!wanted || v.id === wanted))
        .map((v) => ({ v, d: Math.abs((climb > 0 ? v.x0 : v.x1) - w.x) }))
        .sort((a, b) => a.d - b.d)[0];
      if (near && (near.d < 24 || wanted)) {
        w.way = near.v.id;
        w.u = climb > 0 ? 0.001 : 0.999;
        w.floor = null;
        w.vx = near.v.kind === "stair" ? climb * Math.abs(w.vx) : 0;
        const p = wayAt(near.v, w.u);
        w.x = near.d < 24 ? w.x + (p.x - w.x) * 0.5 : p.x;
        turn(w, dt);
        return told;
      }
    }
    const top = fast ? w.run : w.walk;
    const slow = Math.sqrt(2 * 760 * Math.max(0, limit)); // brakes in time
    const target = want * Math.min(top, slow);
    const turning = want && Math.sign(w.vx) === -want;
    w.vx = toward(w.vx, target, (want ? (turning ? 1700 : 820) : 980) * dt);
    if (want) w.face = want as 1 | -1;
    w.x += w.vx * dt;
    if (w.x < f.x0) ((w.x = f.x0), (w.vx = 0));
    if (w.x > f.x1) ((w.x = f.x1), (w.vx = 0));
    w.phase += ((Math.abs(w.vx) * dt) / (fast && Math.abs(w.vx) > w.walk ? w.stride * 1.7 : w.stride)) * Math.PI * 2;
    if (hands?.jump) {
      w.vy = -JUMP;
      w.floor = null;
      w.walls = [f.open ?? f.x0, f.x1];
    } else w.y = f.y;
  } else {
    // In the air: less hold on the way it goes, all of its weight.
    w.vx = toward(w.vx, want * (fast ? w.run : w.walk), 520 * dt);
    if (want) w.face = want as 1 | -1;
    // Letting go of the key makes a small jump.
    w.vy += (w.vy < -90 && hands && !hands.jump && !w.plan ? G * 1.9 : G) * dt;
    const y0 = w.y;
    const ground = map.floors.find((f) => f.id === "ground")!;
    const [left, right] = w.walls ?? [ground.x0, ground.x1];
    w.x = Math.min(right, Math.max(left, w.x + w.vx * dt));
    w.y += w.vy * dt;
    if (w.vy >= 0)
      for (const f of map.floors)
        if (y0 <= f.y + 0.01 && w.y >= f.y && w.x >= f.x0 - 2 && w.x <= f.x1 + 2) {
          w.y = f.y;
          w.floor = f.id;
          w.hit = Math.min(1, w.vy / 700);
          w.vy = 0;
          w.landed = 0;
          told = "land";
          break;
        }
  }
  turn(w, dt);
  return told;
}
function turn(w: Walker, dt: number) {
  w.dir = toward(w.dir, w.face, dt * 9);
}

/** A place one can stand on: beside someone at the end of a floor, there may be no floor left. */
export function onFloor(map: Map2, p: Place): Place {
  const f = map.floors.find((v) => v.id === p.floor);
  return f ? { floor: p.floor, x: Math.min(f.x1, Math.max(f.x0, p.x)) } : p;
}

/** Sends a body somewhere. False when it cannot be reached. */
export function send(w: Walker, map: Map2, goal: Place, hurry = false): boolean {
  const to = onFloor(map, goal);
  let from: Place | null = w.floor ? { floor: w.floor, x: w.x } : null;
  let first: Step[] = [];
  if (w.way) {
    // Already on a way: finish it on the side that is the shortest.
    const way = map.ways.find((v) => v.id === w.way)!;
    const long = Math.hypot(way.x1 - way.x0, way.y1 - way.y0);
    const tries = ([true, false] as const).map((up) => {
      const at: Place = up ? { floor: way.high, x: way.x1 } : { floor: way.low, x: way.x0 };
      const path = findPath(map, at, to);
      return { up, path, d: (path ? pathLength(map, at, path) : Infinity) + (up ? 1 - w.u : w.u) * long };
    });
    const best = tries.sort((a, b) => a.d - b.d)[0]!;
    if (!best.path) return false;
    first = [{ way: way.id, up: best.up }];
    w.plan = [...first, ...best.path];
    w.hurry = hurry;
    return true;
  }
  from ??= floorUnder(map, w.x, w.y);
  const path = findPath(map, from, to);
  if (!path) return false;
  w.plan = path;
  w.hurry = hurry;
  return true;
}

export function pathLength(map: Map2, from: Place, steps: Step[]): number {
  let x = from.x;
  let d = 0;
  for (const s of steps) {
    if ("to" in s) ((d += Math.abs(s.to - x)), (x = s.to));
    else {
      const w = map.ways.find((v) => v.id === s.way)!;
      d += cost(w);
      x = s.up ? w.x1 : w.x0;
    }
  }
  return d;
}
