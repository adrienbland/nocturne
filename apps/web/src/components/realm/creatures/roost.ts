import { life, typing } from "../alive";
import type { Spot } from "../moments";
import { clamp, easeInOut, easeOut, mix, play } from "../stage";
import { ASLEEP, AWAKE, drawBat, drawPerch, type BatLook, type BatPose } from "./bat";
import { breathe } from "./pulse";

/**
 * The life of the bat on its perch: every number of its pose is pulled by a spring towards what the
 * act of the moment asks. It draws only while something moves; asleep, its breath is a transform
 * of the common clock (pulse.ts).
 */
type Key = keyof BatPose;
const KEYS = Object.keys(AWAKE) as Key[];
/** Stiffness and damping; the ears bounce, the swing is a pendulum. */
const SPRING: Partial<Record<Key, [number, number]>> = {
  ears: [340, 13],
  swing: [70, 3.6],
  wrap: [110, 17],
  eye: [700, 46],
  mouth: [260, 26],
  joy: [900, 60],
  puff: [420, 20],
  open: [190, 17],
  flap: [420, 26],
  dy: [240, 17],
};
interface Act {
  d: number;
  run: (t: number, p: BatPose) => void;
  /** Pushes given once: [seconds, number, speed]. */
  push?: [number, Key, number][];
  /** Where the look goes for this act. */
  look?: (t: number) => BatLook;
}
const { sin, cos, PI, abs, max, min } = Math;
/** 0 → 1 → 0 between a and b, with ramps of r seconds. */
const between = (t: number, a: number, b: number, r = 0.18) => clamp(min((t - a) / r, (b - t) / r));

const ACTS = {
  blink: () => ({ d: 0.16, run: (_t, p) => void (p.eye = 0) }),
  glance: (x = 0, y = 0) => ({ d: 1.7, run: (t, p) => void ((p.lookX = x), (p.lookY = y), (p.tilt = x * 0.35), (p.ears = 0.8), t > 0.8 && t < 0.92 && (p.eye = 0)) }),
  ear: () => ({ d: 0.7, push: [[0, "ears", 11], [0.25, "ears", -9]], run: () => undefined }),
  peek: () => ({ d: 1.5, run: (t, p) => void ((p.eye = 0.45 * between(t, 0, 1.4, 0.2)), (p.ears = 0.1), (p.lookX = sin(t * 4) * 0.8)) }),
  yawn: () => ({
    d: 2,
    push: [[1.72, "ears", 9]],
    run: (t, p) => {
      const o = between(t, 0.15, 1.6, 0.45);
      p.mouth = 1.1 * o;
      p.eye = o > 0.2 ? 0 : 0.5;
      p.ears = -0.8 * o;
      p.tilt = 0.3 * o;
      p.open = 0.22 * o;
      if (t > 1.72) p.eye = t < 1.84 ? 0 : 1;
    },
  }),
  stretch: () => ({
    d: 2.1,
    run: (t, p) => {
      const o = between(t, 0.1, 1.75, 0.5);
      p.open = 1.05 * o;
      p.flap = -0.35 * o + (t > 0.9 && t < 1.6 ? 0.12 * sin(t * 42) : 0);
      p.eye = 1 - 0.75 * o;
      p.tuck = -0.25 * o;
      p.ears = -0.3 * o;
    },
  }),
  giggle: () => ({
    d: 1.5,
    push: [[0, "swing", 3.2], [0.45, "swing", -2.6]],
    run: (t, p) => void ((p.joy = 1), (p.mouth = 0.35 + 0.25 * sin(t * 26)), (p.open = 0.18 + 0.12 * sin(t * 26)), (p.ears = 0.4)),
  }),
  nuzzle: () => ({ d: 1.7, run: (t, p) => void ((p.joy = 1), (p.tilt = 0.9 * sin(t * 5)), (p.lookX = 0.7 * sin(t * 5)), (p.ears = -0.5), (p.dy = 2 * abs(sin(t * 5)))) }),
  hide: () => ({
    d: 2.6,
    run: (t, p) => {
      p.wrap = 1;
      p.tuck = t < 1.1 ? 1.2 : 0.55;
      p.eye = t < 1.1 ? 0 : t > 1.9 && t < 2 ? 0 : 1.2;
      p.ears = t < 1.1 ? -0.7 : 0.7;
      p.lookX = t < 1.5 ? -0.9 : 0.9;
    },
  }),
  sneeze: () => ({
    d: 1.7,
    push: [[0.75, "swing", 4], [0.75, "dy", 60], [0.75, "ears", -16]],
    run: (t, p) => {
      if (t < 0.75) ((p.eye = 0.2), (p.mouth = 0.5 * clamp(t / 0.6)), (p.tuck = -0.4 * clamp(t / 0.6)));
      else if (t < 0.95) ((p.eye = 0), (p.mouth = 0.7), (p.tuck = 1), (p.puff = 1), (p.open = 0.5));
      else p.eye = t < 1.3 ? 1.25 : 1;
    },
  }),
  flutter: () => ({
    d: 1.3,
    push: [[0, "dy", -30]],
    run: (t, p) => void ((p.open = 0.9 * between(t, 0, 1.15, 0.2)), (p.flap = 0.8 * sin(t * 30)), (p.joy = 1), (p.dy = -2)),
  }),
  bite: () => ({
    d: 1.3,
    push: [[0.32, "dy", 70]],
    run: (t, p) => {
      p.ears = t < 0.35 ? -0.9 : 0.6;
      p.mouth = t > 0.25 && t < 0.42 ? 1 : 0;
      p.eye = t < 0.45 ? 1.2 : 1;
      p.joy = t > 0.65 ? 1 : 0;
      p.tuck = t < 0.3 ? 0.8 : 0;
    },
  }),
  bristle: () => ({
    d: 2.4,
    push: [[0, "dy", -50], [0, "swing", 2]],
    run: (t, p) => {
      p.puff = between(t, 0, 2.1, 0.1);
      p.eye = 1.35;
      p.ears = 1;
      p.open = 0.55 + 0.05 * sin(t * 60);
      p.flap = 0.35;
      p.mouth = t > 0.15 && t < 1.2 ? 0.75 : 0.1;
      p.lookX = t > 1.3 ? sin((t - 1.3) * 7) : 0;
    },
  }),
  sad: () => ({
    d: 5,
    run: (t, p) => {
      p.joy = t < 4.6 ? -1 : 0;
      p.ears = -1;
      p.tuck = 0.45;
      p.eye = 0.95;
      p.point = between(t, 0.6, 4, 0.35);
      p.aim = 0.15 + (t > 1.2 && t < 2.4 ? 0.12 * sin(t * 14) : 0);
      p.lookX = t < 0.8 || (t > 2 && t < 2.8) ? 0 : -0.9;
      p.swing = 0.08;
    },
  }),
  cheer: () => ({
    d: 2.4,
    push: [[0, "swing", 4.5], [0.7, "swing", -5], [1.4, "swing", 4]],
    run: (t, p) => void ((p.joy = 1), (p.open = 0.85), (p.flap = 0.8 * sin(t * 19)), (p.mouth = 0.45), (p.ears = 0.7)),
  }),
  sulk: () => ({ d: 1.8, run: (t, p) => void ((p.ears = -0.9), (p.joy = -1), (p.lookX = t > 0.4 ? 0.9 : 0), (p.wrap = 0.35), (p.eye = 0.8)) }),
  swallow: () => ({
    d: 1.2,
    run: (t, p) => void ((p.mouth = t < 0.22 ? 0.9 : t < 0.7 ? 0.22 * abs(sin(t * 18)) : 0), (p.joy = t > 0.3 ? 1 : 0), (p.lookY = t < 0.3 ? -0.8 : 0), (p.ears = 0.5)),
  }),
  page: () => ({ d: 0.72, look: (t) => ({ t: max(0.001, t) }), run: (t, p) => void (p.lookX = 0.5 - 1.2 * t) }),
} satisfies Record<string, (x?: number, y?: number) => Act>;
export type ActName = keyof typeof ACTS;
export const ACT_NAMES = Object.keys(ACTS) as ActName[];
const PETS: ActName[] = ["giggle", "nuzzle", "hide", "sneeze", "flutter", "bite", "stretch"];

export interface Mood {
  /** Sent to bed by hand. */
  bed: boolean;
  focus?: { from: number; to: number; read: boolean } | null;
  /** A boss has waited too long. */
  uneasy: boolean;
}
export type Roost = ReturnType<typeof roost>;

export function roost(canvas: HTMLCanvasElement) {
  const g = canvas.getContext("2d")!;
  const pose: BatPose = { ...ASLEEP };
  const speed = Object.fromEntries(KEYS.map((k) => [k, 0])) as Record<Key, number>;
  let mood: Mood = { bed: false, uneasy: false };
  let act: (Act & { t: number }) | null = null;
  let queue: Act[] = [];
  let asleep = true;
  let away = false;
  let raf = 0;
  let last = 0;
  let drawn = 0;
  let timer = 0;
  let wait = 0;
  /** What it does for nobody in particular asks for fewer frames than an answer. */
  let calm = false;
  let idle = false;
  let breath: (() => void) | null = null;
  let active = performance.now();
  let pointer: Spot | null = null;
  let near = false;
  let w = 0;
  let h = 0;
  let k = 0.46;
  let gone = false;
  let stopFlight = () => {};

  const size = () => {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(3, devicePixelRatio || 1);
    w = canvas.clientWidth || r.width;
    h = canvas.clientHeight || r.height;
    k = h < 60 ? 0.43 : 0.48;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  /** Where its feet are, in the window. */
  const perch = (): Spot => {
    const r = canvas.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + 4 };
  };
  const midnight = () => {
    const d = new Date();
    return (d.getHours() === 23 && d.getMinutes() >= 30) || (d.getHours() === 0 && d.getMinutes() < 30);
  };
  const sand = () => (mood.focus ? clamp((Date.now() - mood.focus.from) / (mood.focus.to - mood.focus.from)) : 0);
  const look = (): BatLook => ({
    hold: mood.focus && !asleep ? (mood.focus.read ? "book" : "glass") : null,
    sand: sand(),
    cap: mood.bed,
    red: midnight(),
    t: 0,
    ...(act?.look?.(act.t) ?? {}),
  });
  const draw = () => {
    if (!w) size();
    const s = canvas.width / (w || 1);
    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, w, h);
    drawPerch(g, w / 2, 4, k);
    if (!away) drawBat(g, w / 2, 4, k, pose, look());
  };
  /** What it does when nothing asks for anything. */
  const rest = (): BatPose => {
    if (asleep) return { ...ASLEEP };
    const p = { ...AWAKE };
    if (mood.focus) p.lookY = -0.75;
    if (mood.uneasy) ((p.puff = 0.35), (p.ears = 0.9));
    if (near && pointer) {
      const c = perch();
      p.lookX = -clamp((pointer.x - c.x) / 24, -1, 1);
      p.lookY = clamp((pointer.y - c.y - 26) / 24, -1, 1);
      p.ears = 0.7;
    }
    return p;
  };
  const settle = () => {
    // with no movement allowed, the posture says the state
    const goal: BatPose = mood.uneasy && !asleep ? { ...rest(), puff: 0.8, ears: 1, eye: 1.2 } : rest();
    for (const key of KEYS) ((pose[key] = goal[key]), (speed[key] = 0));
    draw();
  };

  const step = (dt: number): boolean => {
    let goal = rest();
    if (act) {
      const before = act.t;
      act.t += dt;
      for (const [at, key, v] of act.push ?? []) if (at >= before && at < act.t) speed[key] += v;
      if (act.t < act.d) act.run(act.t, goal);
      else {
        act = null;
        const next = queue.shift();
        if (next) act = { ...next, t: 0 };
        goal = rest();
      }
    }
    let moving = Boolean(act);
    for (const key of KEYS) {
      const [stiff, damp] = SPRING[key] ?? [170, 19];
      speed[key] += ((goal[key] - pose[key]) * stiff - speed[key] * damp) * dt;
      pose[key] += speed[key] * dt;
      if (abs(goal[key] - pose[key]) > 0.004 || abs(speed[key]) > 0.03) moving = true;
      else ((pose[key] = goal[key]), (speed[key] = 0));
    }
    return moving;
  };
  const frame = (now: number) => {
    raf = 0;
    if (gone) return;
    let dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    let moving = true;
    for (; dt > 0; dt -= 0.008) moving = step(Math.min(dt, 0.008));
    // thirty drawings a second are enough for a beast of thirty pixels
    if (!moving || now - drawn > 28) ((drawn = now), draw());
    if (moving) raf = calm ? -1 : requestAnimationFrame(frame);
    else plan();
    if (raf < 0) wait = window.setTimeout(() => (raf = requestAnimationFrame(frame)), 50);
  };
  const halt = () => {
    cancelAnimationFrame(raf);
    clearTimeout(wait);
    raf = 0;
  };
  const go = () => {
    if (gone || raf || away) return;
    if (life() === 0) return settle();
    clearTimeout(timer);
    breath?.();
    breath = null;
    canvas.style.transform = "";
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const perform = (name: ActName, x?: number, y?: number, then = false) => {
    calm = idle;
    const a = (ACTS[name] as (x?: number, y?: number) => Act)(x, y);
    if (then && act) queue.push(a);
    else ((act = { ...a, t: 0 }), then || (queue = []));
    go();
  };
  const wake = () => {
    calm = false;
    active = performance.now();
    if (mood.bed) return;
    if (asleep) asleep = false;
    go();
  };
  /** The next thing it does by itself, and when. */
  const plan = () => {
    clearTimeout(timer);
    if (gone || life() < 2) return;
    if (asleep) {
      let was = 9;
      breath ??= breathe((s) => {
        // five heights of chest: between two of them there is nothing to show
        const f = Math.round(2 * sin(s * 1.25)) / 2;
        if (f !== was) canvas.style.transform = `scale(${1 - 0.012 * f},${1 + 0.022 * f})`;
        was = f;
      });
      return;
    }
    const pause = mood.focus ? 9000 + 12000 * Math.random() : midnight() ? 2500 + 5000 * Math.random() : 6000 + 13000 * Math.random();
    timer = window.setTimeout(() => {
      idle = true;
      byItself();
      idle = false;
    }, pause);
    const byItself = () => {
      if (document.hidden || typing()) return plan();
      const quiet = performance.now() - active;
      const night = new Date().getHours() >= 22 || new Date().getHours() < 5;
      if (!mood.focus && !midnight() && !near && quiet > (night ? 420_000 : 90_000)) {
        // it yawns, wraps itself up, and is gone
        perform("yawn");
        setTimeout(() => ((asleep = !gone), go()), 1900);
        return;
      }
      if (mood.focus?.read && Math.random() < 0.6) return perform("page");
      if (mood.focus) return Math.random() < 0.7 ? draw() ?? perform("blink") : glance();
      const r = Math.random();
      if (r < 0.42 && pointer) glance();
      else if (r < 0.62) perform("ear");
      else if (r < 0.88) perform("blink");
      else if (r < 0.95) perform("stretch");
      else perform("yawn");
    };
  };
  const glance = () => {
    const c = perch();
    const d = pointer ? { x: pointer.x - c.x, y: pointer.y - c.y - 26 } : { x: -1, y: 1 };
    const n = Math.hypot(d.x, d.y) || 1;
    perform("glance", -d.x / n, d.y / n);
  };

  /* ── In the air ── */

  /** Leaves the perch, passes through `spots`, comes back. `at(i)` when it reaches the i-th. */
  const fly = (spots: Spot[], o: { carry?: string; at?: (i: number, s: Spot) => void; back?: () => void; from?: Spot; hover?: number } = {}) => {
    if (away || life() < 1) return false;
    const home = perch();
    const start = o.from ?? home;
    const stops = [start, ...spots, home];
    // each leg takes the time of its length
    const legs = stops.slice(1).map((b, i) => {
      const a = stops[i]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const lift = min(120, 30 + d * 0.22) * (i % 2 ? -0.6 : 1);
      return { a, b, d: clamp(0.38 + d / 1500, 0.45, 0.95), c: { x: (a.x + b.x) / 2 - (b.y - a.y) * 0.25, y: (a.y + b.y) / 2 + lift + abs(b.x - a.x) * 0.06 } };
    });
    const hover = o.hover ?? 0.24;
    away = true;
    asleep = false;
    act = null;
    queue = [];
    halt();
    breath?.();
    breath = null;
    canvas.style.transform = "";
    draw();
    let leg = 0;
    let since = 0;
    let bank = 0;
    let before = start;
    let speck: string | null = null;
    let flash: (Spot & { t: number }) | null = null;
    const land = () => {
      away = false;
      Object.assign(pose, AWAKE, { open: 0.75, swing: bank * 0.8, eye: 1 });
      for (const key of KEYS) speed[key] = 0;
      speed.swing = -bank * 6;
      speed.dy = 40;
      go();
      o.back?.();
    };
    const stop = play((g, t, dt) => {
      since += dt;
      const l = legs[leg]!;
      const f = clamp(since / l.d);
      const e = leg === legs.length - 1 ? easeInOut(f) * 0.5 + easeOut(f) * 0.5 : easeInOut(f);
      const u = 1 - e;
      const pos = { x: u * u * l.a.x + 2 * u * e * l.c.x + e * e * l.b.x, y: u * u * l.a.y + 2 * u * e * l.c.y + e * e * l.b.y };
      const vx = (pos.x - before.x) / max(dt, 0.004);
      const vy = (pos.y - before.y) / max(dt, 0.004);
      before = pos;
      bank += (clamp(vx / 900, -0.75, 0.75) - bank) * min(1, dt * 9);
      const upside = leg === 0 && !o.from ? 1 - easeOut(t / 0.3) : leg === legs.length - 1 ? easeInOut((f - 0.72) / 0.28) : 0;
      const beat = t * (vy < -60 ? 62 : 46);
      const flap = sin(beat);
      const waiting = f >= 1;
      const p: BatPose = {
        ...AWAKE,
        roll: upside * PI + bank,
        open: clamp(0.35 + t * 5) * (1 - 0.35 * upside),
        flap: flap * (upside > 0.5 ? 0.4 : 0.95),
        dy: (-cos(beat) * 5) * (1 - upside),
        lookX: clamp(vx / 500, -1, 1) * (upside > 0.5 ? -1 : 1),
        lookY: clamp(-vy / 500, -1, 1),
        ears: vy < 0 ? -0.4 : 0.4,
        eye: 1.1,
        mouth: waiting ? 0.9 : 0,
        joy: speck && !waiting ? 1 : 0,
      };
      // smaller at the perch than in the middle of the page: it comes nearer
      const size = k * (1 + 0.28 * sin(PI * clamp((leg + f) / legs.length)));
      drawBat(g, pos.x, pos.y, size, p, { speck, t, red: midnight() });
      if (flash) {
        flash.t += dt;
        const q = flash.t / 0.35;
        if (q < 1 && o.carry) {
          g.strokeStyle = o.carry;
          g.globalAlpha = 1 - q;
          g.lineWidth = 1.6 * (1 - q) + 0.3;
          g.beginPath();
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * 2 * PI + 0.3;
            g.moveTo(flash.x + cos(a) * mix(5, 16, easeOut(q)), flash.y + sin(a) * mix(5, 16, easeOut(q)));
            g.lineTo(flash.x + cos(a) * mix(9, 24, easeOut(q)), flash.y + sin(a) * mix(9, 24, easeOut(q)));
          }
          g.stroke();
        } else flash = null;
      }
      if (f < 1) return true;
      if (leg === legs.length - 1) return land(), false;
      if (since < l.d + hover) return true;
      if (o.carry) ((speck = o.carry), (flash = { ...l.b, t: 0 }));
      o.at?.(leg, l.b);
      leg++;
      since = 0;
      return true;
    }, 1);
    if (document.hidden) return (away = false), settle(), false;
    stopFlight = () => (stop(), (away = false));
    return true;
  };

  /** Lets go, falls out of the page, comes back up as if nothing had happened. */
  const tumble = (then: () => void) => {
    if (away || life() < 1) return then();
    const home = perch();
    away = true;
    act = null;
    queue = [];
    halt();
    draw();
    const stop = play((g, t, _dt, size) => {
      const y = home.y + 900 * t * t * 0.9;
      const p: BatPose = { ...AWAKE, roll: PI + t * t * 9, open: 0.4 + 0.3 * sin(t * 30), flap: sin(t * 38), eye: 1.4, mouth: 0.9, ears: 1, puff: 0.6 };
      drawBat(g, home.x + 26 * t * sin(t * 3), y, k * 1.12, p, { red: midnight() });
      if (y < size.h + 60) return true;
      setTimeout(() => {
        away = false;
        if (gone) return;
        fly([{ x: home.x - 90, y: min(size.h * 0.42, 420) }], { from: { x: home.x - 30, y: size.h + 40 }, hover: 0.02, back: then });
      }, 420);
      return false;
    }, 1);
    stopFlight = () => (stop(), (away = false));
  };

  const seen = () => !document.hidden && plan();
  document.addEventListener("visibilitychange", seen);
  const follow = (e: PointerEvent) => void (pointer = { x: e.clientX, y: e.clientY });
  window.addEventListener("pointermove", follow, { passive: true });
  const resized = new ResizeObserver(() => (size(), draw()));
  resized.observe(canvas);
  // the sand goes down by itself
  const sands = window.setInterval(() => mood.focus && !raf && !away && !document.hidden && draw(), 10_000);
  size();
  settle();
  plan();

  return {
    perform,
    wake,
    fly,
    tumble,
    settle,
    perch,
    busy: () => away,
    asleep: () => asleep,
    sleep: () => ((asleep = true), (act = null), go()),
    pet(): ActName | null {
      active = performance.now();
      if (away) return null;
      if (mood.bed) return perform("peek"), "peek";
      const was = asleep;
      asleep = false;
      const name: ActName = was ? "yawn" : mood.focus ? (Math.random() < 0.5 ? "nuzzle" : "ear") : PETS[Math.floor(Math.random() * PETS.length)]!;
      if (life() === 0) return settle(), name;
      perform(name);
      return name;
    },
    hover(on: boolean) {
      near = on;
      if (life() < 1) return;
      if (asleep && on) perform("peek");
      else go();
    },
    look: () => near && !asleep && go(),
    set(m: Mood) {
      const up = mood.bed && !m.bed;
      mood = m;
      if (m.bed) asleep = true;
      else if (up || m.focus) asleep = false;
      if (life() === 0) asleep = m.bed || (!m.uneasy && !m.focus);
      go();
    },
    stop() {
      gone = true;
      stopFlight();
      halt();
      clearTimeout(timer);
      breath?.();
      clearInterval(sands);
      resized.disconnect();
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pointermove", follow);
    },
  };
}
