import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { sound } from "../../../../lib/sound";
import { life, typing, useLife } from "../../alive";
import type { Spot } from "../../moments";
import { easeIn, easeInOut, easeOut } from "../../stage";
import { away, breathing } from "./breathing";
import { breathe, burnEdge, dissolve, flock } from "./breath";
import { trophy } from "./trophies";
import { BEASTS, H, W, mix, type BeastId, type Marks, type Mood } from "./index";

/** The plate has a little sky above and a little ground below what the beasts are drawn in. */
const SKY = 12;
const TALL = H + SKY + 8;
const off = { x: -99, y: -99 };
/** Seconds the spell takes from the seal to the beast. */
const FLIGHT = 0.86;

export interface ArenaHandle {
  /** It is in sight: otherwise its bar burns without it. */
  sees(): boolean;
  /** Where the next blow lands, in the window. */
  hurt(): Spot | null;
  /** The beast takes a blow and answers on its own bar. `edge(f)` is the end of the bar that burns, f from 0 to 1. */
  blow(o: { from: number; to: number; spell: boolean; edge: (f: number) => { x: number; y: number; h: number; left: number } | null; burnt: (f: number) => void }): Promise<void>;
  /** Its last one. */
  slay(o: { from: number; spell: boolean; burnt: (f: number) => void }): Promise<void>;
  /** Touched for nothing, it answers; `wild`: its bats leave it. */
  roar(wild?: boolean): void;
  /** Straight to the end of what is playing. */
  skip(): void;
}

/** The page feels it, by a hair. */
const tremble = (k: number) =>
  document.getElementById("main")?.animate?.([0, 1, -0.8, 0.6, -0.4, 0.2, 0].map((d) => ({ transform: `translate(${d * 1.6 * k}px, ${-d * 1.1 * k}px)` })), { duration: 300 });

/**
 * A boss, engraved. At rest it is one still picture that a style breathes through; it is only drawn
 * again while something happens to it, or when it stirs, now and then, if one is there to see it.
 */
export const Arena = forwardRef<ArenaHandle, { kind: BeastId; hp: number; rage: boolean; label: string; lead?: boolean; className?: string }>(function Arena({ kind, hp, rage, label, lead = false, className = "" }, handle) {
  const ref = useRef<HTMLCanvasElement>(null);
  const alive = useLife();
  const [seen, setSeen] = useState(false);
  const beast = BEASTS[kind];
  const mood = useRef<Mood>({ t: 0.6, hp, rage: rage ? 1 : 0, recoil: 0, strike: 0 });
  const marks = useRef<Marks>({ mouth: [700, 300], aim: 0.8, hurt: [450, 330] });
  const scene = useRef<{ stop: () => void } | null>(null);
  const cost = useRef(0);
  const gone = useRef(false);

  const paint = () => {
    const c = ref.current;
    if (!c || !c.width || gone.current) return;
    const t0 = performance.now();
    const g = c.getContext("2d")!;
    const k = c.width / W;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    // Drawn looking right, shown looking left: towards the words, and the moon.
    g.setTransform(-k, 0, 0, k, c.width, SKY * k);
    marks.current = beast.draw(g, mood.current);
    cost.current = performance.now() - t0;
  };
  const spot = (p: [number, number]): Spot | null => {
    const c = ref.current;
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return r.width ? { x: r.right - (p[0] / W) * r.width, y: r.top + ((p[1] + SKY) / TALL) * r.height } : null;
  };

  /** Runs `step` every frame until `dur` seconds have gone; the drawing itself is halved when it is dear. */
  const run = (dur: number, step: (t: number) => void, fps = 60) =>
    new Promise<void>((done) => {
      scene.current?.stop();
      let raf = 0;
      let last = performance.now();
      let drawn = 0;
      const start = last;
      const end = () => {
        cancelAnimationFrame(raf);
        if (scene.current === me) scene.current = null;
        done();
      };
      const me = { stop: end };
      scene.current = me;
      const tick = (now: number) => {
        const t = (now - start) / 1000;
        mood.current.t += Math.min(0.05, (now - last) / 1000);
        last = now;
        step(Math.min(t, dur));
        if (now - drawn >= Math.max(1000 / fps, cost.current > 11 ? 32 : 0) - 2 || t >= dur) {
          drawn = now;
          paint();
        }
        if (t >= dur || !ref.current) return end();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });

  // The size it is shown at, and whether it is in sight.
  useLayoutEffect(() => {
    const c = ref.current!;
    const fit = () => {
      const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!w || w === c.width) return;
      c.width = w;
      c.height = Math.round((w * TALL) / W);
      paint();
    };
    const size = new ResizeObserver(fit);
    const sight = new IntersectionObserver(([e]) => {
      setSeen(e!.isIntersecting);
      if (e!.isIntersecting) (size.observe(c), fit());
    }, { rootMargin: "120px" });
    sight.observe(c);
    return () => {
      size.disconnect();
      sight.disconnect();
      scene.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (scene.current) return;
    if (hp > 0) ((gone.current = false), (mood.current.recoil = mood.current.strike = 0));
    mood.current.hp = hp;
    mood.current.rage = rage ? 1 : 0;
    paint();
  }, [hp, rage, kind]);

  // It breathes while it is seen; now and then the first one stirs, truly drawn: a head that turns.
  const lives = alive === 2 && seen && hp > 0;
  useEffect(() => (lives ? breathing(ref.current!, rage) : undefined), [lives, rage]);
  useEffect(() => {
    if (!lead || !lives) return;
    let id = 0;
    let mine: { stop: () => void } | null = null;
    const stir = () => {
      if (!document.hidden && !typing() && !scene.current && !away(30_000)) {
        const turn = 0.05 + Math.random() * 0.08;
        const snarl = rage && Math.random() < 0.5 ? 0.28 : 0;
        void run(2.2, (t) => {
          const f = Math.sin((t / 2.2) * Math.PI) ** 2;
          mood.current.recoil = f * turn;
          mood.current.strike = f * snarl;
        }, 15);
        mine = scene.current;
      }
      id = window.setTimeout(stir, 40_000 + Math.random() * 30_000);
    };
    id = window.setTimeout(stir, 6000);
    return () => {
      clearTimeout(id);
      if (!mine || scene.current !== mine) return;
      mine.stop();
      mood.current.recoil = mood.current.strike = 0;
      paint();
    };
  }, [lead, lives, rage]);

  useImperativeHandle(handle, () => {
    const size = () => (ref.current?.clientWidth ?? 600) / W;
    const visible = () => {
      const r = ref.current?.getBoundingClientRect();
      // Its head must show under the top bar, or its fire would cross it.
      const roof = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
      return !!r && r.top + r.height * 0.3 > roof && r.top + r.height * 0.6 < innerHeight;
    };
    return {
      sees: visible,
      hurt: () => (visible() ? spot(marks.current.hurt) : null),
      skip: () => scene.current?.stop(),
      roar(wild) {
        const m = mood.current;
        if (life() < 1 || scene.current || gone.current) return;
        sound.play("breath");
        tremble(0.7);
        if (wild) flock(() => spot(marks.current.mouth) ?? off, (f) => ({ x: innerWidth * (0.9 - f * 0.8), y: innerHeight * 0.1 + Math.sin(f * 9) * 60 }), 1.6, size());
        void run(1.3, (t) => {
          m.strike = t < 0.3 ? easeOut(t / 0.3) : 1 - easeInOut((t - 0.75) / 0.55);
          m.recoil = Math.sin((t / 1.3) * Math.PI) * 0.12;
        }).then(() => {
          m.recoil = m.strike = 0;
          paint();
        });
      },
      async blow({ from, to, spell, edge, burnt }) {
        const m = mood.current;
        if (life() < 1 || document.hidden || !visible()) {
          m.hp = to;
          burnt(1);
          return paint();
        }
        const hit = spell ? FLIGHT : 0.05;
        const draw = hit + 0.5;
        const fire = draw + 0.4;
        const long = 0.85;
        const end = fire + long + 0.5;
        let struck = false;
        let blown = false;
        let lit = 0;
        await run(end, (t) => {
          if (t >= hit && !struck) ((struck = true), tremble(1));
          m.hp = mix(from, to, easeOut((t - hit) / 0.16));
          const u = t - hit;
          m.recoil = u < 0 ? 0 : u < 0.1 ? easeOut(u / 0.1) : 1 - easeInOut((u - 0.16) / 0.48);
          m.strike = t < draw ? 0 : t < fire + long ? easeInOut((t - draw) / 0.42) : 1 - easeInOut((t - fire - long) / 0.5);
          if (t >= fire && !blown) {
            blown = true;
            lit = performance.now();
            sound.play("breath");
            const eaten = (f: number) => easeIn(Math.min(1, f * 1.04)) * 0.35 + 0.65 * Math.min(1, f * 1.04);
            const now = () => Math.min(1, (performance.now() - lit) / 1000 / long);
            const mouth = () => spot(marks.current.mouth);
            if (beast.breath === "bats") flock(() => mouth() ?? off, (f) => edge(eaten(f)) ?? off, long, size());
            else
              breathe(beast.breath, mouth, () => {
                const m = mouth();
                const [x1, x, x2] = [edge(0), edge(eaten(now())), edge(1)];
                if (!m || !x1 || !x || !x2) return null;
                // It falls in front of the snout, never back under the belly.
                const down = Math.max(20, x.y - m.y);
                const ahead = Math.min(1.1, Math.max(0.35, 1 / Math.tan(Math.max(0.3, Math.min(1.4, marks.current.aim)))));
                return { x0: Math.max(x1.left + 14, m.x - down * ahead), x1: x1.x, x: x.x, x2: x2.x, y: x.y, h: x.h };
              }, long, size());
            burnEdge(beast.breath, () => (scene.current && m.strike > 0.5 ? edge(eaten((performance.now() - lit) / 1000 / long)) : null));
          }
          if (blown) burnt(easeIn(Math.min(1, (t - fire) / long)) * 0.35 + 0.65 * Math.min(1, (t - fire) / long));
        });
        m.hp = to;
        m.recoil = m.strike = 0;
        burnt(1);
        paint();
      },
      async slay({ from, spell, burnt }) {
        const m = mood.current;
        if (life() < 1 || document.hidden || !visible()) return burnt(1);
        const hit = spell ? FLIGHT : 0.05;
        let struck = false;
        let cut = false;
        await run(hit + 0.42, (t) => {
          if (t >= hit && !struck) ((struck = true), tremble(1.8), sound.play("slain"));
          m.hp = mix(from, 0, easeOut((t - hit) / 0.2));
          m.recoil = t < hit ? 0 : easeOut((t - hit) / 0.16);
          burnt(Math.max(0, (t - hit) / 0.42));
        });
        const c = ref.current;
        if (!c) return;
        // The picture is handed to the embers; the plate under it is empty.
        await new Promise<void>((done) => {
          const at = marks.current.hurt;
          const pic = document.createElement("canvas");
          pic.width = c.width;
          pic.height = c.height;
          pic.getContext("2d")!.drawImage(c, 0, 0);
          gone.current = true;
          const end = () => {
            if (cut) return;
            cut = true;
            scene.current = null;
            stop();
            done();
          };
          const stop = dissolve(pic, () => (cut ? null : (c.isConnected ? c.getBoundingClientRect() : null)), { x: 1 - at[0] / W, y: (at[1] + SKY) / TALL }, 1.5, beast.breath, () => undefined);
          c.getContext("2d")!.setTransform(1, 0, 0, 1, 0, 0);
          c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
          scene.current = { stop: end };
          // What is left of it falls where it stood.
          const g = c.getContext("2d")!;
          const k = c.width / W;
          const t0 = performance.now() + 1050;
          const fall = (now: number) => {
            if (cut || !c.isConnected) return end();
            const f = (now - t0) / 1000;
            if (f >= 0) {
              const drop = f < 0.3 ? 1 - (f / 0.3) ** 2 : f < 0.46 ? Math.sin(((f - 0.3) / 0.16) * Math.PI) * 0.05 : 0;
              g.setTransform(1, 0, 0, 1, 0, 0);
              g.clearRect(0, 0, c.width, c.height);
              g.globalAlpha = Math.min(1, f / 0.16);
              g.setTransform(k * 1.7, 0, 0, k * 1.7, (W / 2 - 170) * k, (H + SKY - 370 - drop * 200) * k);
              trophy(g, beast.trophy);
              g.globalAlpha = 1;
            }
            if (f > 0.7) end();
            else if (f > 0.5) setTimeout(() => fall(performance.now()), 120);
            else requestAnimationFrame(fall);
          };
          requestAnimationFrame(fall);
        });
      },
    };
  }, [kind]);

  return (
    <div className={`beast ${className}`}>
      <canvas ref={ref} role="img" aria-label={label} style={{ aspectRatio: `${W} / ${TALL}` }} />
    </div>
  );
});
