import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { moonNow, phaseAt, shadowAt } from "./heavens";
import { useLife } from "../alive";
import { Etching } from "../../Etching";
import { about, clean, engine, face, STILL, times, type Mat, type Vec } from "./engine";

/**
 * The moon herself, `r` pixels of radius, lit as she is at `at`. She leans a little towards the
 * pointer, turns in the hand and goes on by herself for a while, then comes back to her true face.
 * Clouds pass as long as somebody is there: ten seconds after the last gesture she is still, and
 * costs nothing. At life 0, or drawn by the processor, she is one engraving; where nothing can
 * carve her, the old one stands in.
 */
export interface MoonProps {
  r: number;
  /** When (ms); now when it is not said. She goes from one to the other through every phase between. */
  at?: number;
  /** How the sky leans over the place (°). */
  lean?: number;
  /** Room for her light around the disc: top, right, bottom, left. */
  pad?: [number, number, number, number];
  clouds?: number;
  halo?: number;
  glow?: Vec;
  /** The red moon of the theme: the shadow comes over her, or leaves. */
  blood?: boolean;
  grab?: boolean;
  /** Turned by hand, she stays so until this changes. */
  hold?: number;
  onView?: (rot: Mat, t: number) => void;
  className?: string;
}

/** Whoever asked last has her; she goes back to the one before when it leaves. */
interface Host {
  take: () => void;
  drop: () => void;
}
const hosts: Host[] = [];
const claim = (h: Host) => (hosts.at(-1)?.drop(), hosts.push(h), h.take());
const leave = (h: Host) => {
  const top = hosts.at(-1) === h;
  hosts.splice(hosts.indexOf(h), 1);
  if (top) hosts.at(-1)?.take();
};

const IVORY: Vec = [0.955, 0.93, 0.89];
const INK: Vec = [0.052, 0.052, 0.062];
const GLOW: Vec = [0.95, 0.88, 0.78];
const REST = 10_000;
const PAD: [number, number, number, number] = [120, 120, 120, 120];

export const Moon = memo(function Moon(props: MoonProps) {
  const { r, pad = PAD, blood = false, at, className = "" } = props;
  const life = useLife();
  const host = useRef<HTMLDivElement>(null);
  const [bare, setBare] = useState(() => !engine()?.ready);
  const live = useRef(props);
  live.current = props;
  const kick = useRef<() => void>(() => undefined);

  useEffect(() => {
    const en = engine();
    const el = host.current;
    if (!en || !el) return;
    const calm = life === 0 || en.slow;
    const me = { t: live.current.at ?? Date.now(), lean: live.current.lean ?? 0, spin: STILL, vx: 0, vy: 0, px: 0, py: 0, tx: 0, ty: 0, wind: (Date.now() / 90_000) % 1, gust: 0, veil: live.current.blood ? 1 : 0, back: 0, hold: live.current.hold };
    let raf = 0;
    let last = 0;
    let drawn = 0;
    let awake = 0;
    let shown = true;
    let mine = false;
    let held: { id: number; x: number; y: number; far: boolean } | null = null;

    const paint = () => {
      const k = live.current;
      const m = moonNow(me.t);
      const blood = me.veil > 0 && me.veil < 2;
      const real = m.lit > 0.97 ? shadowAt(me.t) : null;
      // The red moon: in the shadow of the Earth, whatever the night. `veil` 0 before, 1 inside, 2 gone.
      const shade = blood ? { x: (me.veil - 1) * 4.4 + 0.42, y: 0.55 + (me.veil - 1) * 1.1, r: 2.66, soft: 4.3 } : real && Math.hypot(real.x, real.y) < real.soft + 1 ? real : null;
      const full = blood ? Math.min(1, me.veil < 1 ? me.veil * 3 : (2 - me.veil) * 3) : 0;
      const sun: Vec = [m.sun[0] * (1 - full), m.sun[1] * (1 - full), m.sun[2] * (1 - full) + full];
      const n = Math.hypot(...sun) || 1;
      const up = (me.lean * Math.PI) / 180;
      const [c, s] = [Math.cos(up), Math.sin(up)];
      const rot = clean(times(times(face(m.look, m.roll + me.lean), me.spin), times(about(1, -me.px * 0.16), about(0, -me.py * 0.13))));
      const [t, rt, b, l] = k.pad ?? PAD;
      en.fit(k.r * 2 + l + rt, k.r * 2 + t + b);
      const lit = Math.max(m.lit, full);
      en.draw({
        x: (l - rt) / 2,
        y: (t - b) / 2,
        r: k.r,
        rot,
        sun: [(sun[0] * c - sun[1] * s) / n, (sun[0] * s + sun[1] * c) / n, sun[2] / n],
        shade: shade && { ...shade, x: shade.x * c - shade.y * s, y: shade.x * s + shade.y * c },
        lines: Math.max(44, Math.min(190, (k.r * 2) / (k.r < 90 ? 3 : 3.7))),
        lean: 0.07 + me.px * 0.03,
        earth: 0.35 + 0.65 * (1 - m.lit),
        halo: (k.halo ?? 1) * (0.32 + 0.68 * lit),
        glow: blood && me.veil > 0.5 && me.veil < 1.5 ? [0.86, 0.24, 0.2] : (k.glow ?? GLOW),
        ink: INK,
        ivory: IVORY,
        cloud: k.clouds ?? 0,
        wind: [me.wind, 0.31 + me.wind * 0.13],
        relief: 0.8,
      });
      k.onView?.(rot, me.t);
    };

    const step = (now: number) => {
      raf = 0;
      if (!mine || !en.ready) return;
      const dt = Math.min(0.05, (now - (last || now - 16)) / 1000);
      last = now;
      const k = live.current;
      const to = k.at ?? Date.now();
      const near = 1 - Math.exp(-dt * 7);
      let fast = !!held?.far;
      const gap = to - me.t;
      if (Math.abs(gap) > 1000) {
        me.t += Math.abs(gap) < 60_000 ? gap : gap * near;
        fast = true;
      }
      const tilt = (k.lean ?? 0) - me.lean;
      if (Math.abs(tilt) > 0.05) (me.lean += tilt * near), (fast = true);
      // The shadow crosses in about two seconds and a half.
      if (k.blood && me.veil < 1) (me.veil = Math.min(1, me.veil + dt / (1.6 + 1.6 * me.veil))), (fast = true);
      else if (!k.blood && me.veil > 0) {
        me.veil = me.veil + dt / 1.6;
        if (me.veil >= 2) me.veil = 0;
        fast = true;
      }
      const lean = 1 - Math.exp(-dt * 5);
      me.px += (me.tx - me.px) * lean;
      me.py += (me.ty - me.py) * lean;
      if (Math.abs(me.tx - me.px) + Math.abs(me.ty - me.py) > 0.004) fast = true;
      if (!held?.far) {
        if (Math.abs(me.vx) + Math.abs(me.vy) > 0.02) {
          me.spin = clean(times(me.spin, times(about(1, -me.vx * dt), about(0, -me.vy * dt))));
          const drag = Math.exp(-dt * 1.35);
          me.vx *= drag;
          me.vy *= drag;
          me.back = now;
          fast = true;
        } else if (me.spin !== STILL && (me.hold !== k.hold || (k.hold === undefined && now - me.back > 2600))) {
          // Back to the face she always shows.
          const w = 1 - Math.exp(-dt * 2.6);
          const m = me.spin;
          me.spin = clean(m.map((v, i) => v + (STILL[i]! - v) * w) as Mat);
          // From behind, a straight way home does not exist: push her round first.
          if (m[8] < -0.6) me.spin = clean(times(me.spin, about(1, dt * 2.4)));
          if (me.spin[0] > 0.99999 && me.spin[4] > 0.99999) (me.spin = STILL), (me.hold = k.hold);
          fast = true;
        } else if (me.spin !== STILL && k.hold === undefined) fast = true;
      }
      const wind = !calm && now < awake && (k.clouds ?? 0) > 0 ? 1 : 0;
      me.gust += (wind - me.gust) * (1 - Math.exp(-dt * 1.4));
      if (me.gust > 0.004) me.wind += dt * me.gust * 0.0042;
      else me.gust = 0;
      if (fast || now - drawn > 32) (paint(), (drawn = now));
      if (fast || me.gust || wind) raf = requestAnimationFrame(step);
      else last = 0;
    };
    const go = () => {
      if (!raf && mine && shown) raf = requestAnimationFrame(step);
    };
    /** At once and once: the still moon, or a new size. */
    const still = () => {
      if (!mine || !en.ready) return;
      if (calm) {
        me.t = live.current.at ?? Date.now();
        me.lean = live.current.lean ?? 0;
        me.veil = live.current.blood ? 1 : 0;
      }
      paint();
      if (!calm) go();
    };
    kick.current = still;

    const me_: Host = {
      take: () => {
        mine = true;
        const [t, , , l] = live.current.pad ?? PAD;
        en.canvas.style.cssText += `;position:absolute;max-width:none;pointer-events:none;left:${-l}px;top:${-t}px`;
        el.append(en.canvas);
        still();
      },
      drop: () => {
        mine = false;
        cancelAnimationFrame(raf);
        raf = last = 0;
      },
    };
    claim(me_);
    const ready = () => (setBare(false), still());
    if (!en.ready) en.waiting.add(ready);
    else setBare(false);

    /* Who is there */
    const wake = () => {
      if (life < 2 || calm || document.hidden) return;
      awake = performance.now() + REST;
      go();
    };
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const move = (e: PointerEvent) => {
      wake();
      if (calm || !fine || held) return;
      const b = el.getBoundingClientRect();
      me.tx = Math.max(-1, Math.min(1, (e.clientX - b.left - b.width / 2) / (innerWidth * 0.5)));
      me.ty = Math.max(-1, Math.min(1, (e.clientY - b.top - b.height / 2) / (innerHeight * 0.6)));
      go();
    };
    const look = new IntersectionObserver(([e]) => {
      shown = !!e?.isIntersecting;
      if (shown) go();
      else cancelAnimationFrame(raf), (raf = 0);
    });
    look.observe(el);
    addEventListener("pointermove", move, { passive: true });
    addEventListener("scroll", wake, { passive: true });
    addEventListener("keydown", wake, { passive: true });
    addEventListener("pointerdown", wake, { passive: true });
    wake();
    const hourly = setInterval(() => live.current.at === undefined && still(), 600_000);

    /* In the hand. The key she may be in is listened to, not what is inside it. */
    const key = (el.closest("button, a") as HTMLElement | null) ?? el;
    let stamp = 0;
    let dragged = false;
    const down = (e: PointerEvent) => {
      if (!live.current.grab || e.button) return;
      const b = el.getBoundingClientRect();
      if (Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) > b.width / 2) return;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, far: false };
      dragged = false;
      me.vx = me.vy = 0;
    };
    const drag = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
      if (!held.far) {
        if (Math.hypot(dx, dy) < 6) return;
        held.far = dragged = true;
        key.setPointerCapture(e.pointerId);
        key.style.cursor = "grabbing";
        stamp = e.timeStamp;
      }
      const k = 1 / live.current.r;
      me.spin = clean(times(me.spin, times(about(1, -dx * k), about(0, -dy * k))));
      const s = Math.max(4, e.timeStamp - stamp) / 1000;
      me.vx = me.vx * 0.6 + ((dx * k) / s) * 0.4;
      me.vy = me.vy * 0.6 + ((dy * k) / s) * 0.4;
      stamp = e.timeStamp;
      [held.x, held.y] = [e.clientX, e.clientY];
      me.back = performance.now();
      if (calm) paint();
      else go();
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      if (e.timeStamp - stamp > 90 || calm) me.vx = me.vy = 0;
      const top = 9;
      me.vx = Math.max(-top, Math.min(top, me.vx));
      me.vy = Math.max(-top, Math.min(top, me.vy));
      held = null;
      key.style.cursor = "";
      go();
    };
    const click = (e: MouseEvent) => {
      if (!dragged) return;
      dragged = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const no = (e: Event) => e.preventDefault();
    key.addEventListener("pointerdown", down);
    key.addEventListener("pointermove", drag);
    key.addEventListener("pointerup", up);
    key.addEventListener("pointercancel", up);
    key.addEventListener("click", click, true);
    key.addEventListener("dragstart", no);
    if (props.grab) key.style.touchAction = "pan-y";

    return () => {
      cancelAnimationFrame(raf);
      mine = false;
      en.waiting.delete(ready);
      clearInterval(hourly);
      look.disconnect();
      removeEventListener("pointermove", move);
      removeEventListener("scroll", wake);
      removeEventListener("keydown", wake);
      removeEventListener("pointerdown", wake);
      key.removeEventListener("pointerdown", down);
      key.removeEventListener("pointermove", drag);
      key.removeEventListener("pointerup", up);
      key.removeEventListener("pointercancel", up);
      key.removeEventListener("click", click, true);
      key.removeEventListener("dragstart", no);
      leave(me_);
    };
  }, [life]);

  // New orders: she goes there by herself, or is cut again.
  useLayoutEffect(() => {
    const el = host.current;
    const en = engine();
    if (en && el && en.canvas.parentElement === el) ((en.canvas.style.left = `${-pad[3]}px`), (en.canvas.style.top = `${-pad[0]}px`));
    kick.current();
  });

  return (
    <div ref={host} className={`moon-host ${className}`} style={{ position: "relative", width: r * 2, height: r * 2 }} aria-hidden="true">
      {bare && <Etching phase={blood ? 0.5 : phaseAt(at ?? Date.now())} lines={Math.round(Math.min(104, Math.max(46, r * 0.62)))} color={blood ? "#E0485A" : undefined} className="moon-plate absolute inset-0 size-full" />}
    </div>
  );
});
