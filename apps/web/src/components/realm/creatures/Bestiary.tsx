import type { RpgStat } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { moonIllumination, moonPhase } from "../../../lib/moon";
import { Etching } from "../../Etching";
import { StatGlyph } from "../../StatGlyph";
import { Meter, STATS } from "../../ui";
import { life, typing, useLife } from "../alive";
import { hear } from "../moments";
import { ageOf, LAIR } from "./beasts/ages";
import { gargoyle, owl, salamander, wolf } from "./beasts/all";
import type { Beast, Pose, Stage } from "./beasts/kit";
import { burin, cl, type Shelf } from "./ink";
import { breathe } from "./pulse";
import { expose } from "./try";
import "./creatures.css";

const BEASTS = { owl, salamander, gargoyle, wolf };

/**
 * One beast on its two sheets: what does not move, and the beast. It is drawn again only while it
 * does something; asleep, it is a picture that breathes.
 */
class Den {
  stage: Stage = 0;
  private light: number;
  private raf = 0;
  private started = 0;
  private kind: "act" | "stir" | null = null;
  private detail = 0.72;
  private late = 0;
  private lastDraw = 0;
  private k = 1;
  private shelf: Shelf = new Map();
  private shown = false;
  private breathing: (() => void) | null = null;
  private stirring = 0;
  private io: IntersectionObserver;
  private ro: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(
    private beast: Beast,
    private box: HTMLElement,
    private back: HTMLCanvasElement,
    private front: HTMLCanvasElement,
  ) {
    this.light = beast.light;
    this.io = new IntersectionObserver(([e]) => this.see(!!e?.isIntersecting), { rootMargin: "80px" });
    this.io.observe(box);
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(box);
    const wake = () => this.rhythm();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("nocturne:prefs", wake);
    this.off = [() => document.removeEventListener("visibilitychange", wake), () => window.removeEventListener("nocturne:prefs", wake)];
  }
  destroy() {
    this.io.disconnect();
    this.ro.disconnect();
    cancelAnimationFrame(this.raf);
    this.breathing?.();
    clearTimeout(this.stirring);
    this.off.forEach((f) => f());
  }
  grow(stage: Stage) {
    if (stage === this.stage && this.lastDraw) return;
    this.stage = stage;
    this.lastDraw = 0;
    if (this.shown) this.fit(true);
  }
  private see(on: boolean) {
    const first = on && !this.lastDraw;
    this.shown = on;
    if (first) this.fit(true);
    if (!on && this.kind) this.rest();
    if (!on) this.shelf.clear();
    this.rhythm();
  }
  /** The slow life of a sleeper: a breath, by a transform, and now and then something small. */
  private rhythm() {
    this.breathing?.();
    this.breathing = null;
    clearTimeout(this.stirring);
    this.stirring = 0;
    const on = this.shown && !document.hidden && life() === 2;
    this.front.style.transform = "";
    if (!on) return;
    const seed = this.beast.w + this.beast.light;
    this.breathing = breathe((s) => {
      if (this.kind) return;
      const f = Math.sin(s * 1.28 + seed);
      this.front.style.transform = `scale(${(1 + 0.0012 * f).toFixed(5)}, ${(1 + 0.0045 * (f + 1)).toFixed(5)})`;
    });
    // one at a time: the sleepers share one restlessness
    const wait = () => {
      this.stirring = window.setTimeout(
        () => {
          if (!typing() && !this.kind && performance.now() - Den.stirred > 45_000) {
            Den.stirred = performance.now();
            this.begin("stir");
          }
          wait();
        },
        16_000 + Math.random() * 40_000,
      );
    };
    wait();
  }
  private static stirred = 0;
  private fit(force = false) {
    const w = this.box.clientWidth;
    if (!w || !this.shown) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = (w / this.beast.w) * dpr;
    if (!force && Math.abs(k - this.k) < 0.002) return;
    this.k = k;
    for (const c of [this.back, this.front]) {
      c.width = Math.round(this.beast.w * k);
      c.height = Math.round(this.beast.h * k);
    }
    const g = this.back.getContext("2d")!;
    g.setTransform(k, 0, 0, k, 0, 0);
    this.beast.scene(burin(g, this.beast.light, k), this.stage);
    this.paint(this.beast.rest, 0, true);
  }
  private paint(p: Pose, t: number, fine: boolean) {
    const g = this.front.getContext("2d")!;
    // moving, it is drawn a little coarser: nobody counts the hairs of what moves
    const k = fine ? this.k : Math.min(this.k, 1.35 * (this.box.clientWidth / this.beast.w));
    const w = Math.round(this.beast.w * k);
    if (this.front.width !== w) {
      this.front.width = w;
      this.front.height = Math.round(this.beast.h * k);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.front.width, this.front.height);
    g.setTransform(k, 0, 0, k, 0, 0);
    // the light comes in sixteen directions: a pointer that moves does not cut everything again
    const light = (Math.round((this.light / Math.PI) * 8) / 8) * Math.PI;
    const b = burin(g, light, k, fine ? 1 : this.detail);
    b.shelf = this.shelf;
    b.tag = `${this.stage},${light},${k},${b.fine}`;
    this.beast.draw(b, p, this.stage, t);
    this.lastDraw = performance.now();
  }
  private frame = (now: number) => {
    this.raf = 0;
    const t = (now - this.started) / 1000;
    const act = this.kind === "act";
    if (!this.kind || t > (act ? this.beast.lasts : 1.6)) return this.rest();
    if (now - this.lastDraw > (act ? 26 : 44)) {
      // where the machine is slow, fewer and wider cuts
      this.late = this.late * 0.7 + 0.3 * Math.min(200, now - this.lastDraw);
      if (this.late > 46) this.detail = 0.5;
      this.paint({ ...this.beast.rest, ...(act ? this.beast.act(t, this.stage) : this.beast.stir(t / 1.6)) }, t, false);
    }
    this.raf = requestAnimationFrame(this.frame);
  };
  private rest() {
    this.kind = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.paint(this.beast.rest, 0, true);
  }
  begin(kind: "act" | "stir" = "act") {
    if (!this.shown || document.hidden) return;
    if (this.kind === "act" || (kind === "stir" && this.kind)) return;
    if (life() === 0) return kind === "act" ? this.pose(this.beast.peak) : undefined;
    this.front.style.transform = "";
    this.kind = kind;
    this.started = this.lastDraw = performance.now();
    this.late = 30;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }
  /** One still moment of the act: for whoever asked for no motion, and for screenshots. */
  pose(t: number | null) {
    this.kind = null;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (t === null) this.paint(this.beast.rest, 0, true);
    else this.paint({ ...this.beast.rest, ...this.beast.act(t, this.stage) }, t, true);
  }
  /** The light comes from the pointer; null gives it back to the moon. */
  shine(x: number | null, y = 0) {
    const was = Math.round((this.light / Math.PI) * 8);
    const light = x === null ? this.beast.light : Math.atan2(y - 0.6, x - 0.5);
    // not in the middle of an act: it would all have to be cut again
    if (this.kind || Math.round((light / Math.PI) * 8) === was) return;
    this.light = light;
    if (!this.kind && this.lastDraw && !this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (!this.kind) this.paint(this.beast.rest, 0, true);
        else this.raf = requestAnimationFrame(this.frame);
      });
  }
}

function Plate({ stat, xp }: { stat: RpgStat; xp: number }) {
  const t = useT();
  const alive = useLife();
  const kind = LAIR[stat];
  const beast = BEASTS[kind];
  const age = ageOf(xp);
  const plate = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const den = useRef<Den | null>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const d = new Den(beast, picture.current!, back.current!, front.current!);
    den.current = d;
    const deaf = hear((m) => m.kind === "essence" && m.stat === stat && m.delta > 0 && life() > 0 && d.begin());
    return () => (deaf(), d.destroy(), void (den.current = null));
  }, [beast, stat]);
  useEffect(() => den.current?.grow(age.stage), [age.stage]);
  useEffect(() => {
    const off = expose(`beast_${stat}`, ((s?: number, at?: number | null) => {
      if (s !== undefined) den.current?.grow(s as Stage);
      return at === undefined ? den.current?.begin() : den.current?.pose(at);
    }) as never);
    return off;
  }, [stat]);

  const name = t(`beast.${kind}.${age.stage}` as MessageKey);
  const next = age.next === null ? null : t(`beast.${kind}.${age.stage + 1}` as MessageKey);
  /** Tilt and light, straight on the element: no render for a pointer that moves. */
  const lean = (e: React.PointerEvent) => {
    const el = plate.current;
    if (!el || alive === 0 || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = cl((e.clientX - r.left) / r.width);
    const y = cl((e.clientY - r.top) / r.height);
    el.style.setProperty("--rx", `${((0.5 - y) * 5).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 6).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    den.current?.shine(x, y);
  };
  const leave = () => {
    const el = plate.current;
    el?.style.setProperty("--rx", "0deg");
    el?.style.setProperty("--ry", "0deg");
    den.current?.shine(null);
    if (alive === 0) den.current?.pose(null);
  };
  return (
    <article className={`beast beast-${kind}`} style={{ "--ratio": `${beast.w} / ${beast.h}` } as React.CSSProperties}>
      <div ref={plate} className="beast-plate" onPointerEnter={(e) => e.pointerType === "mouse" && (lean(e), den.current?.begin())} onPointerMove={lean} onPointerLeave={(e) => e.pointerType === "mouse" && leave()}>
        <div ref={picture} className="beast-picture">
          <canvas ref={back} aria-hidden="true" />
          <span className="beast-light" aria-hidden="true" />
          <canvas ref={front} aria-hidden="true" />
          <button
            type="button"
            className="beast-touch"
            aria-label={t("beast.wake", { name, stat: t(`stat.${stat}`) })}
            aria-pressed={alive === 0 ? still : undefined}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && den.current?.begin()}
            onClick={() => {
              if (alive === 0) {
                den.current?.pose(still ? null : beast.peak);
                setStill(!still);
              } else den.current?.begin();
            }}
          />
        </div>
        <div className="beast-words">
          <h3 className="title flex items-center gap-2 text-[15px] text-ivory-300">
            <StatGlyph stat={stat} className="size-3.5 shrink-0" />
            {t(`stat.${stat}`)}
          </h3>
          <p className="display mt-2 text-[clamp(1.45rem,2.1vw,1.9rem)] text-ivory-50">{name}</p>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="figure text-[2.1rem] text-ivory-50">{xp.toLocaleString("fr-FR")}</span>
            <span className="text-[13px] text-ivory-400">{t("beast.essence")}</span>
          </p>
          <Meter className="mt-3 h-1.5 max-w-[15rem]" tone="ivory" value={age.way} label={next ? t("beast.nextAge", { name: next, n: age.next! }) : t("beast.last")} />
          <p className="mt-2 text-[13px] leading-snug text-ivory-400">{next ? t("beast.nextAge", { name: next, n: age.next!.toLocaleString("fr-FR") }) : t("beast.last")}</p>
        </div>
      </div>
    </article>
  );
}

/** Which of them changes first, under tonight's moon: the hub the four plates turn round. */
function Hub({ stats }: { stats: Record<RpgStat, number> }) {
  const t = useT();
  const soon = STATS.map((s) => ({ s, age: ageOf(stats[s]) }))
    .filter((x) => x.age.next !== null)
    .sort((a, b) => a.age.next! - stats[a.s] - (b.age.next! - stats[b.s]))[0];
  return (
    <div className="beast-hub">
      <Etching className="beast-moon" lines={46} phase={moonPhase()} />
      <p className="sr-only">{t("beast.moon", { n: Math.round(moonIllumination(moonPhase()) * 100) })}</p>
      {soon ? (
        <p className="text-[13.5px] leading-snug text-ivory-300">
          {t("beast.soon")}
          <span className="title mt-1 block text-[17px] text-ivory-50">{t(`beast.${LAIR[soon.s]}.${soon.age.stage + 1}` as MessageKey)}</span>
          <span className="mt-1 block text-ivory-400">{t("beast.left", { n: (soon.age.next! - stats[soon.s]).toLocaleString("fr-FR") })}</span>
        </p>
      ) : (
        <p className="text-[13.5px] leading-snug text-ivory-300">{t("beast.all")}</p>
      )}
    </div>
  );
}

export function Bestiary({ stats }: { stats: Record<RpgStat, number> }) {
  return (
    <div className="bestiary">
      <div className="beast-wheel">
        {STATS.map((s) => (
          <Plate key={s} stat={s} xp={stats[s]} />
        ))}
        <Hub stats={stats} />
      </div>
    </div>
  );
}
