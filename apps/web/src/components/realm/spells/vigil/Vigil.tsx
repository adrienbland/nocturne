import { useEffect, useRef } from "react";
import { useT } from "../../../../i18n";
import { life, typing, useLife } from "../../alive";
import { easeInOut } from "../../stage";
import { rnd, type P } from "../ink";
import { back, CANDLE, flame, front, glass, H, smoke, stick, table, tallOf, W, wax } from "./draw";
import { bulb, CX, Heap, level, NECK, SAND, TALL, WIDE } from "./sand";

export type VigilState = { kind: "ready"; minutes: number } | { kind: "running"; id: string; minutes: number; endsAt: string } | { kind: "over"; id: string; minutes: number };

/** The sand, from its shadow to what the moon touches. */
const TINTS = ["#6E1220", "#A81C30", "#D7263D", "#D7263D", "#EE6A78"];
/** What moves has its own small canvases over the still one: the fall of the grains, and the air of the flame. */
const FALLING = { x: CX - WIDE, y: NECK, w: WIDE * 2, h: TALL };
const AIR = { w: 136, up: 78, h: 92 };
/** Grains a second, whatever the time asked: 25 minutes are 24 000 of them. */
const RATE = 16;
const FALL = 470;

interface Grain {
  /** When it left the neck. */
  at: number;
  /** Where it stops, known when it touches the heap. */
  rest: { i: number; y: number; n: number } | null;
  landed: number;
  side: number;
}
const layer = (k: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas");
  c.width = Math.round(W * k);
  c.height = Math.round(H * k);
  const g = c.getContext("2d")!;
  g.scale(k, k);
  draw(g);
  return c;
};

/**
 * The hourglass and the candle of a session. Every grain falls at its own moment, holds where it
 * can and stays; opened in the middle, the heap is made again from its first grain. The candle has
 * the height of the minutes asked, and burns with them. While it runs and is looked at: the whole is
 * drawn once a second, the grains and the flame twenty times. None otherwise.
 */
export function Vigil({ state, className = "" }: { state: VigilState; className?: string }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const sandRef = useRef<HTMLCanvasElement>(null);
  const airRef = useRef<HTMLCanvasElement>(null);
  const alive = useLife();
  const was = useRef<VigilState | null>(null);
  const key = state.kind === "ready" ? `r${state.minutes}` : `${state.kind}${state.id}`;

  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const [sand, air] = [sandRef.current!, airRef.current!];
    const [sg, ag] = [sand.getContext("2d")!, air.getContext("2d")!];
    const total = state.minutes * 60;
    const end = state.kind === "running" ? Date.parse(state.endsAt) : 0;
    const gone = () => (state.kind === "running" ? Math.min(total, Math.max(0, total - (end - Date.now()) / 1000)) : total);
    const N = Math.min(70_000, Math.round(total * RATE));
    const tall = tallOf(state.minutes);
    const before = was.current;
    was.current = state;
    const moving = life() > 0;
    // It has just been turned over, or has just run out, under the eyes of the one who asked.
    const turned = moving && state.kind === "running" && before?.kind === "ready" && gone() < 4 ? performance.now() : -1;
    const snuffed = moving && state.kind === "over" && before?.kind === "running" ? performance.now() : -1;

    let k = 0;
    let still: { table: HTMLCanvasElement; back: HTMLCanvasElement; front: HTMLCanvasElement; upper: HTMLCanvasElement; heap: HTMLCanvasElement; candle: HTMLCanvasElement };
    let heap = new Heap(N);
    let foot: P = [0, 0];
    let burnt = -1;
    let flying: Grain[] = [];
    let released = 0;
    const inside = glass(1.6);
    /** Landed since the whole was last drawn. */
    let fresh: { i: number; y: number; n: number }[] = [];
    let whole = 0;
    let tilted = false;

    const dot = (h: CanvasRenderingContext2D, r: { i: number; y: number; n: number }) => {
      const s = rnd(r.n * 3.3);
      // The slope that looks at the moon is the lighter one.
      const tint = Math.min(4, Math.floor(s * 3.2 + (r.i > WIDE ? 1.5 : 0)));
      h.fillStyle = TINTS[tint]!;
      const q = 1.1 + 0.6 * rnd(r.n);
      h.fillRect(CX - WIDE + r.i - q / 2 + (s - 0.5), NECK + TALL - r.y - 0.2, q, q);
    };
    const settle = (n: number) => {
      const h = still.heap.getContext("2d")!;
      while (heap.n < n) dot(h, heap.drop());
    };
    const candle = (p: number, out: boolean) => {
      // Redrawn when it has gone down by a third of a pixel, no sooner.
      const step = out ? 2 : Math.floor(p * tall * k * 3) / (tall * k * 3);
      if (step === burnt) return;
      burnt = step;
      const h = still.candle.getContext("2d")!;
      h.clearRect(0, 0, W, H);
      stick(h);
      foot = wax(h, tall, Math.min(1, p), out);
    };
    const build = () => {
      const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!w || (k && w === c.width)) return false;
      c.width = w;
      c.height = Math.round((w * H) / W);
      k = w / W;
      burnt = -1;
      [sand.width, sand.height, air.width, air.height] = [FALLING.w, FALLING.h, AIR.w, AIR.h].map((v) => Math.round(v * k)) as [number, number, number, number];
      still = {
        table: layer(k, table),
        back: layer(k, back),
        front: layer(k, front),
        heap: layer(k, () => undefined),
        candle: layer(k, () => undefined),
        upper: layer(k, (h) => {
          h.clip(glass(1.6, "up"));
          h.fillStyle = TINTS[1]!;
          h.fillRect(0, 0, W, NECK);
          for (let i = 0; i < 5200; i++) {
            const x = CX - WIDE + rnd(i * 1.7) * WIDE * 2;
            h.fillStyle = TINTS[Math.min(4, Math.floor(rnd(i * 3.9) * 3.4 + (x > CX + 14 ? 1 : 0)))]!;
            const q = 0.9 + 0.8 * rnd(i * 2.9);
            h.fillRect(x, NECK - TALL + rnd(i * 0.77) * TALL, q, q);
          }
        }),
      };
      // The heap is made again, grain after grain, up to now.
      heap = new Heap(N);
      released = Math.floor((gone() / total) * N);
      flying = [];
      settle(released);
      return true;
    };
    const paste = (l: HTMLCanvasElement) => g.drawImage(l, 0, 0, W, H);

    /** The upper sand: it goes down flat, hollowed over the neck. */
    const above = (left: number, flows: boolean) => {
      if (left < SAND * 0.0008) return;
      const d = level(left);
      const w = bulb(d) - 1.6;
      const dip = Math.min(d * 0.75, w * 0.42) * (flows ? Math.min(1, (SAND - left) / (SAND * 0.02)) : 0);
      const y = NECK - d - dip * 0.22;
      g.save();
      g.beginPath();
      g.moveTo(CX - w - 3, y);
      g.quadraticCurveTo(CX - w * 0.35, y + dip * 0.35, CX, y + dip);
      g.quadraticCurveTo(CX + w * 0.35, y + dip * 0.35, CX + w + 3, y);
      g.lineTo(CX + 60, NECK + 2);
      g.lineTo(CX - 60, NECK + 2);
      g.closePath();
      g.clip();
      paste(still.upper);
      g.restore();
      g.strokeStyle = "#F0707F";
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(CX - w, y);
      g.quadraticCurveTo(CX - w * 0.35, y + dip * 0.35, CX, y + dip);
      g.quadraticCurveTo(CX + w * 0.35, y + dip * 0.35, CX + w, y);
      g.stroke();
    };

    /* What the air does to the flame: a spring, pushed by the pointer that passes. */
    let lean = 0;
    let push = 0;
    let last = performance.now();
    let hand = { x: 0, y: 0, t: 0 };

    /** The grains that are due leave the neck; after a sleep, they are all there at once. */
    const release = (p: number, now: number, flows: boolean) => {
      const due = Math.floor(p * N);
      if (!flows || due - released > RATE) {
        for (const f of flying) if (f.rest) dot(still.heap.getContext("2d")!, f.rest);
        flying = [];
        settle(due);
      } else for (let i = released; i < due; i++) flying.push({ at: now - ((due - i) / RATE) * 1000, rest: null, landed: 0, side: (rnd(i * 1.9) - 0.5) * 2.2 });
      released = due;
    };

    const paint = () => {
      if (!k) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = gone();
      const p = total ? s / total : 0;
      const runs = state.kind === "running" && s < total;
      const flows = runs && life() > 0;
      const turn = turned < 0 ? 1 : Math.min(1, (now - turned) / 900);
      if (runs) release(p, now, flows);
      const smoking = snuffed > 0 && now - snuffed < 7200;
      if (turn < 1 || tilted || smoking || !runs || !flows || now - whole > 980) {
        whole = now;
        tilted = turn < 1;
        fresh = [];
        paintWhole(p, runs, flows, turn, now);
      }
      sg.setTransform(1, 0, 0, 1, 0, 0);
      sg.clearRect(0, 0, sand.width, sand.height);
      ag.setTransform(1, 0, 0, 1, 0, 0);
      ag.clearRect(0, 0, air.width, air.height);
      if (!runs) return;
      if (flows && turn >= 1) grains(now);

      ag.setTransform(k, 0, 0, k, (AIR.w / 2 - CANDLE) * k, (AIR.up - foot[1]) * k);
      const time = now / 1000;
      const left = total - s;
      // In its last minute it gutters: it drops, holds on, drops again.
      const weak = left < 60 ? 1 - left / 60 : 0;
      const beat = Math.sin(time * 2.1) + Math.sin(time * 3.7 + 1) + Math.sin(time * 9.3) * 0.5;
      const k1 = Math.min(1, s / 0.6) * (1 - weak * 0.34 - (weak && flows ? weak * 0.4 * Math.max(0, beat - 0.4) : 0));
      push += (-lean * 95 - push * 7.5) * dt;
      lean += push * dt;
      flame(ag, foot, Math.max(0.16, k1), flows ? lean + 0.05 * Math.sin(time * 1.3) + weak * 0.12 * Math.sin(time * 6.1) : 0, flows ? time : 0);
    };

    const grains = (now: number) => {
      sg.setTransform(k, 0, 0, k, -FALLING.x * k, -FALLING.y * k);
      sg.save();
      sg.clip(inside);
      for (const r of fresh) dot(sg, r);
      flying = flying.filter((f) => {
        const a = (now - f.at) / 1000;
        const y = NECK + 4 + 26 * a + (FALL * a * a) / 2;
        const crest = NECK + TALL - heap.top(WIDE);
        if (!f.rest && y < crest) {
          sg.fillStyle = f.side > 0 ? "#F0707F" : "#D7263D";
          // Fast, a grain is a stroke.
          const long = Math.min(6, 1.5 + a * 9);
          sg.fillRect(CX + f.side * Math.min(1, a * 2.4) - 0.7, y - long, 1.4, long);
          return true;
        }
        if (!f.rest) ((f.rest = heap.drop()), (f.landed = now));
        // It rolls down the slope to the place where it holds.
        const far = Math.abs(f.rest.i - WIDE);
        const r = Math.min(1, (now - f.landed) / 1000 / (0.08 + far / 85));
        if (r >= 1) {
          dot(still.heap.getContext("2d")!, f.rest);
          fresh.push(f.rest);
          return false;
        }
        const x = WIDE + (f.rest.i - WIDE) * r;
        sg.fillStyle = "#F7B2B9";
        sg.fillRect(CX - WIDE + x - 0.8, NECK + TALL - heap.top(Math.round(x)) - 1.8 - Math.abs(Math.sin(r * 9)) * 1.6 * (1 - r), 1.6, 1.6);
        return true;
      });
      sg.restore();
    };

    const paintWhole = (p: number, runs: boolean, flows: boolean, turn: number, now: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(k, 0, 0, k, 0, 0);
      paste(still.table);
      g.save();
      if (turn < 1) {
        // Turned over by hand: lifted a little, half a turn, put down.
        g.translate(CX, NECK - Math.sin(turn * Math.PI) * 12);
        g.rotate((easeInOut(turn) - 1) * Math.PI);
        g.translate(-CX, -NECK);
      }
      paste(still.back);
      g.save();
      g.clip(inside);
      above(state.kind === "running" ? SAND * (1 - p) : 0, flows && turn >= 1);
      if (heap.n) {
        // The body of the heap, then the grains that made it.
        g.fillStyle = TINTS[1]!;
        g.beginPath();
        g.moveTo(CX - WIDE - 2, NECK + TALL + 2);
        for (let i = 0; i <= WIDE * 2; i++) g.lineTo(CX - WIDE + i, NECK + TALL - (heap.h[i]! > 0.3 ? heap.top(i) : -2));
        g.lineTo(CX + WIDE + 2, NECK + TALL + 2);
        g.fill();
        paste(still.heap);
      }
      g.restore();
      paste(still.front);
      g.restore();
      candle(state.kind === "ready" ? 0 : p, !runs);
      paste(still.candle);
      // The air follows the wick down.
      air.style.top = `${((foot[1] - AIR.up) / H) * 100}%`;
      if (snuffed > 0) smoke(g, foot, (now - snuffed) / 1000);
    };

    let id = 0;
    let raf = 0;
    let seen = false;
    const schedule = () => {
      clearTimeout(id);
      cancelAnimationFrame(raf);
      if (!seen || document.hidden) return;
      const now = performance.now();
      const smoking = snuffed > 0 && now - snuffed < 7200;
      if (turned > 0 && now - turned < 950) raf = requestAnimationFrame(loop);
      else if (state.kind === "running" && gone() < total) {
        // A hand near the flame is answered at once; otherwise a calm pace, and hardly any while someone writes.
        if (life() > 0 && Math.abs(lean) + Math.abs(push) * 0.1 > 0.03) raf = requestAnimationFrame(loop);
        else id = window.setTimeout(loop, life() === 0 ? 5000 : typing() ? 1000 : 50);
      } else if (smoking) id = window.setTimeout(loop, 33);
    };
    const loop = () => {
      paint();
      schedule();
    };
    const size = new ResizeObserver(() => seen && !document.hidden && build() && loop());
    const sight = new IntersectionObserver(([e]) => {
      seen = e!.isIntersecting;
      last = performance.now();
      if (seen) (build(), loop());
      else schedule();
    });
    size.observe(c);
    sight.observe(c);
    const wake = () => void (seen && !document.hidden && (build(), loop()));
    const pass = (e: PointerEvent) => {
      if (!seen || state.kind !== "running" || !k) return;
      const now = performance.now();
      const vx = ((e.clientX - hand.x) / Math.max(8, now - hand.t)) * 1000;
      hand = { x: e.clientX, y: e.clientY, t: now };
      const r = c.getBoundingClientRect();
      const u = r.width / W;
      const d = Math.hypot(e.clientX - r.left - foot[0] * u, e.clientY - r.top - (foot[1] - 18) * u) / u;
      if (d > 95 || Math.abs(vx) < 20) return;
      push += Math.max(-9, Math.min(9, vx / 130)) * (1 - d / 95);
      schedule();
    };
    document.addEventListener("visibilitychange", wake);
    if (moving) addEventListener("pointermove", pass, { passive: true });
    return () => {
      clearTimeout(id);
      cancelAnimationFrame(raf);
      size.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", wake);
      removeEventListener("pointermove", pass);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, alive]);

  const p = state.kind === "running" ? Math.min(100, Math.max(0, Math.round(100 - (Date.parse(state.endsAt) - Date.now()) / 600 / state.minutes))) : 100;
  return (
    <div className={`relative ${className}`}>
      <canvas ref={ref} role="img" aria-label={state.kind === "ready" ? t("focus.ready", { n: state.minutes }) : t("focus.glass", { p })} className="block w-full" style={{ aspectRatio: `${W} / ${H}` }} />
      <canvas ref={sandRef} aria-hidden="true" className="pointer-events-none absolute will-change-transform" style={{ left: `${(FALLING.x / W) * 100}%`, top: `${(FALLING.y / H) * 100}%`, width: `${(FALLING.w / W) * 100}%`, height: `${(FALLING.h / H) * 100}%` }} />
      <canvas ref={airRef} aria-hidden="true" className="pointer-events-none absolute will-change-transform" style={{ left: `${((CANDLE - AIR.w / 2) / W) * 100}%`, width: `${(AIR.w / W) * 100}%`, height: `${(AIR.h / H) * 100}%` }} />
    </div>
  );
}
