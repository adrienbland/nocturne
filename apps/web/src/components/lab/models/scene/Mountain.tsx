import type { LabRun } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../../i18n";
import { useStill } from "../../api";
import { useNear } from "../../near";
import { C, font, num } from "../../draw/base";
import { drawPerson, type Pose } from "../../people/draw";

const { min, max, sin, floor, abs } = Math;
interface Known {
  steps: number;
  step: number;
  /** The test when there is one: the only slope that counts. */
  ground: { step: number; loss: number }[];
  learned: { step: number; loss: number }[];
  best: number;
  kept: number | null;
  state: "walk" | "look" | "hot" | "rest" | "home" | "lost";
}

/** Between two measures, a smooth slope. */
function slope(pts: { step: number; loss: number }[], s: number) {
  let k = 0;
  while (k < pts.length - 2 && pts[k + 1]!.step < s) k++;
  const [a, b] = [pts[k]!, pts[k + 1] ?? pts[k]!];
  const f = a === b ? 0 : min(1, max(0, (s - a.step) / (b.step - a.step)));
  return a.loss + (b.loss - a.loss) * f * f * (3 - 2 * f);
}

/**
 * The error as a mountain: a small hiker comes down it, step after step. Its slope is the error on
 * the held-out examples. Where it climbs again while the learned ones keep falling, the model recites.
 */
export function Mountain({ run }: { run: LabRun }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const known = useRef<Known>(null as never);
  const tested = run.evalLoss.length > 1;
  const ground = tested ? run.evalLoss : run.loss;
  const best = ground.reduce((a, b) => (b.loss < a.loss ? b : a), ground[0] ?? { step: 0, loss: 0 });
  const on = run.status === "running";
  known.current = { steps: run.steps, step: max(run.step, ground.at(-1)?.step ?? 0), ground, learned: run.loss, best: best.step, kept: run.kept, state: on ? (run.paused === "heat" ? "hot" : run.paused ? "rest" : run.exam || run.phase !== "training" ? "look" : "walk") : run.status === "done" ? "home" : "lost" };
  const text = useRef({ ahead: "", recites: "", kept: "" });
  text.current = { ahead: t("lab.w.ahead"), recites: t("lab.w.recites"), kept: t("lab.w.kept") };
  const marked = useRef<number | null>(null);
  marked.current = at;
  const redraw = useRef(() => {});
  useEffect(() => redraw.current());
  const quiet = useStill();
  const near = useNear(ref);
  const live = useRef(false);
  live.current = near;

  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d", { alpha: false })!;
    let raf = 0;
    let seen = false;
    let last = 0;
    let x = NaN;
    let walked = 0;
    let top = 0;
    const paint = (ms: number) => {
      raf = 0;
      const k = known.current;
      const dpr = min(2, window.devicePixelRatio || 1);
      const r = c.getBoundingClientRect();
      const [pw, ph] = [Math.round(r.width * dpr), Math.round(r.height * dpr)];
      if (c.width !== pw || c.height !== ph) ((c.width = pw), (c.height = ph));
      const [w, h] = [r.width, r.height];
      const dt = last && !quiet ? min(0.1, (ms - last) / 1000) : 0;
      last = ms;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#0a1222");
      sky.addColorStop(1, "#24406f");
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < w / 9; i++) {
        const [a, b, d] = [sin(i * 91.7) * 43758.5, sin(i * 47.3) * 24634.6, sin(i * 13.1) * 9631.2].map((v) => v - floor(v)) as [number, number, number];
        g.fillStyle = `rgba(223,232,255,${(0.25 + d * 0.6) * (1 - b * 0.7)})`;
        g.beginPath();
        g.arc(a * w, b * h * 0.75, 0.5 + d * 0.9, 0, 7);
        g.fill();
      }
      g.fillStyle = "#f2ede3";
      g.beginPath();
      g.arc(w * 0.82, h * 0.2, 15, 0, 7);
      g.fill();
      g.fillStyle = "#101c36";
      g.beginPath();
      g.arc(w * 0.82 - 7, h * 0.2 - 4, 13, 0, 7);
      g.fill();
      // Other ranges, far away: they say nothing, they give the scale.
      for (const [base, size, tint] of [[0.6, 0.2, "#1b3055"], [0.76, 0.16, "#15264a"]] as const) {
        g.fillStyle = tint;
        g.beginPath();
        g.moveTo(0, h);
        for (let px = 0; px <= w + 12; px += 12) g.lineTo(px, h * (base - size * (abs(sin(px * 0.0052 + base * 9)) * 0.7 + abs(sin(px * 0.0171 + base * 4)) * 0.3)));
        g.lineTo(w, h);
        g.fill();
      }
      if (k.ground.length) {
        const highest = max(...k.ground.map((p) => p.loss), ...k.learned.slice(0, 3).map((p) => p.loss), 1e-6);
        top = top && !quiet ? top + (highest - top) * min(1, dt * 3 || 1) : highest;
        const small = w < 560;
        const P = small ? 38 : 50;
        const [x0, x1, y0, y1] = [18, w - 18, h - 34, P + 26];
        const X = (s: number) => x0 + (s / max(1, k.steps)) * (x1 - x0);
        const S = (px: number) => ((px - x0) / (x1 - x0)) * k.steps;
        const Y = (l: number) => y0 - (l / top) * (y0 - y1);
        const here = k.step;
        const rock = (px: number) => (quiet ? 0 : 0) + sin(px * 0.31) * 1.1 + sin(px * 0.83 + 2) * 0.8;
        const line = (px: number) => Y(slope(k.ground, min(here, max(0, S(px))))) + rock(px);
        const edge = X(here);

        // What is known is solid, its flank engraved.
        g.beginPath();
        g.moveTo(0, h);
        g.lineTo(0, line(x0));
        for (let px = x0; px <= edge; px += 3) g.lineTo(px, line(px));
        g.lineTo(edge, line(edge));
        g.lineTo(edge, h);
        g.closePath();
        const flank = g.createLinearGradient(0, y1, 0, h);
        flank.addColorStop(0, "#33466e");
        flank.addColorStop(1, "#0d1424");
        g.fillStyle = flank;
        g.fill();
        g.save();
        g.clip();
        g.strokeStyle = "rgba(200,218,255,.2)";
        g.lineWidth = 1;
        for (let px = 0; px < edge + 60; px += 7) {
          const y = line(min(edge, px));
          g.beginPath();
          g.moveTo(px, y + 3);
          g.quadraticCurveTo(px - 10, y + 24, px - 26 - ((px * 13) % 17), y + 46 + ((px * 7) % 60));
          g.stroke();
        }
        // The seam of what it has learned by heart, below the ground.
        if (k.learned.length > 1 && k.ground !== k.learned) {
          const recites = k.ground.length > 4 && k.ground.at(-1)!.loss > slope(k.ground, k.best) * 1.08 && k.best < here * 0.9;
          if (recites) {
            // The ground climbs again while the seam goes on falling: the gap between them opens.
            const bx = X(k.best);
            g.beginPath();
            for (let px = bx; px <= edge; px += 3) g.lineTo(px, line(px) + 2);
            for (let px = edge; px >= bx; px -= 3) g.lineTo(px, min(h, Y(slope(k.learned, S(px)))));
            g.closePath();
            g.fillStyle = "#0B0B0D";
            g.fill();
            g.save();
            g.clip();
            g.strokeStyle = "rgba(215,38,61,.75)";
            g.lineWidth = 1.4;
            for (let px = bx - h; px < edge; px += 6) (g.beginPath(), g.moveTo(px, h), g.lineTo(px + h * 0.7, 0), g.stroke());
            g.restore();
            if (edge - bx > 90) {
              g.fillStyle = C.crimsonLight;
              g.font = font(13, 700);
              g.textAlign = "right";
              g.fillText(text.current.recites, min(edge, x1) - 6, min(h - 12, line(edge) + 40));
            }
          }
          g.strokeStyle = C.crimson;
          g.lineWidth = 1.8;
          g.beginPath();
          let soft = k.learned[0]!.loss;
          k.learned.forEach((p, i) => ((soft += (p.loss - soft) * 0.35), i ? g.lineTo(X(p.step), Y(soft)) : g.moveTo(X(p.step), Y(soft))));
          g.stroke();
        }
        g.restore();
        g.strokeStyle = C.ivory;
        g.lineWidth = 2.2;
        g.beginPath();
        for (let px = 0; px <= edge; px += 3) g.lineTo(px, line(max(x0, px)));
        g.stroke();

        // Ahead, nobody knows: only etched, and flat on purpose.
        if (here < k.steps) {
          const y = line(edge);
          g.strokeStyle = "rgba(181,176,168,.4)";
          g.lineWidth = 1;
          for (let px = edge + 8; px < w; px += 8) (g.beginPath(), g.moveTo(px, y + 6 + ((px * 5) % 9)), g.lineTo(px - 12, h), g.stroke());
          g.setLineDash([3, 6]);
          g.beginPath();
          g.moveTo(edge, y);
          g.lineTo(w, y);
          g.stroke();
          g.setLineDash([]);
          g.font = font(13, 500);
          if (x1 - edge > g.measureText(text.current.ahead).width + 40) {
            g.fillStyle = C.ivoryDim;
            g.textAlign = "right";
            g.fillText(text.current.ahead, x1, y - 12);
          }
        }
        // The flag, where it understood best.
        const flag = k.state === "home" ? (k.kept ?? k.best) : k.best;
        if (k.ground.length > 2 && flag > 0) {
          const fx = X(flag);
          const fy = line(fx);
          g.strokeStyle = C.ivory;
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(fx, fy);
          g.lineTo(fx, fy - P * 1.15);
          g.stroke();
          g.fillStyle = C.crimson;
          const wave = quiet ? 0 : sin(ms / 420) * 2;
          const side = fx > w - 60 ? -1 : 1;
          g.beginPath();
          g.moveTo(fx, fy - P * 1.15);
          g.quadraticCurveTo(fx + side * P * 0.25, fy - P * 1.12 + wave, fx + side * P * 0.5, fy - P * 0.95 + wave);
          g.lineTo(fx, fy - P * 0.78);
          g.fill();
        }
        // The hiker.
        const goal = k.state === "home" ? min(x1 - P * 0.2, X(flag) - P * 0.42) : edge;
        if (Number.isNaN(x) || quiet) x = max(x0, goal);
        const gone = goal - x;
        const v = min(abs(gone), dt * max(P * 0.7, abs(gone) * 0.9));
        x += Math.sign(gone) * v;
        const moving = abs(gone) > 1;
        walked += moving ? dt * min(1.6, max(0.7, v / (dt || 1) / (P * 0.6))) : dt;
        const pose: Pose = moving || k.state === "walk" ? "walk" : k.state === "look" ? "seek" : k.state === "hot" ? "hot" : k.state === "rest" ? "sleep" : k.state === "home" ? "cheer" : "sit";
        drawPerson(g, x, line(max(x0, min(edge, x))) + 2, P, { pose: pose === "cheer" && walked % 9 > 2.4 ? "idle" : pose, t: quiet ? 0 : walked, dir: moving && gone < 0 ? -1 : 1, cloak: "crimson", hold: pose === "walk" || pose === "seek" ? "lantern" : null, wise: 1 - slope(k.ground, min(here, S(x))) / top });

        if (marked.current !== null) {
          const m = min(here, max(0, marked.current));
          const mx = X(m);
          g.strokeStyle = "rgba(242,237,227,.55)";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(mx, 8);
          g.lineTo(mx, h);
          g.stroke();
          g.fillStyle = C.ivory;
          g.beginPath();
          g.arc(mx, line(mx), 4, 0, 7);
          g.fill();
        }
        g.fillStyle = C.ivoryDim;
        g.font = font(12, 500);
        g.textAlign = "left";
        g.fillText(num(top, 1), 6, line(x0) - 8);
      }
      if (!quiet && live.current && seen && !document.hidden) raf = requestAnimationFrame(paint);
    };
    const wake = () => {
      if (!raf && seen && !document.hidden) ((last = 0), (raf = requestAnimationFrame(paint)));
    };
    redraw.current = wake;
    const io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), wake()), { rootMargin: "240px" });
    io.observe(c);
    const ro = new ResizeObserver(wake);
    ro.observe(c);
    document.addEventListener("visibilitychange", wake);
    return () => (cancelAnimationFrame(raf), io.disconnect(), ro.disconnect(), document.removeEventListener("visibilitychange", wake));
  }, [quiet]);

  const point = (e: { clientX: number }) => {
    const r = ref.current!.getBoundingClientRect();
    setAt(max(0, min(known.current.step, Math.round(((e.clientX - r.left - 18) / (r.width - 36)) * run.steps))));
  };
  const f = (v: number) => num(v, v < 0.1 ? 3 : 2);
  const last = ground.at(-1);
  return (
    <figure>
      <canvas
        ref={ref}
        role="img"
        aria-label={last ? t("lab.w.mountainSum", { a: f(ground[0]!.loss), b: f(last.loss), n: best.step }) : t("lab.m.curveSoon")}
        className="mdl-scene block h-[250px] w-full touch-pan-y sm:h-[330px]"
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && point(e)}
        onPointerDown={point}
        onPointerLeave={() => setAt(null)}
      />
      <figcaption className="num mt-3 flex min-h-[1.5em] flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-ivory-300">
        {!last ? (
          t("lab.m.curveSoon")
        ) : at !== null ? (
          <>
            <span className="text-ivory-50">{t("lab.w.atStep", { n: at })}</span>
            {tested && <span>{t("lab.w.atTest", { v: f(slope(run.evalLoss, at)) })}</span>}
            {run.loss.length > 0 && <span className="text-crimson-300">{t("lab.w.atLearned", { v: f(slope(run.loss, at)) })}</span>}
          </>
        ) : (
          <>
            <span className="flex items-center gap-2">
              <span className="h-[3px] w-5 bg-ivory-100" aria-hidden="true" />
              {t(tested ? "lab.w.groundTest" : "lab.w.groundLearned")}
            </span>
            {tested && (
              <span className="flex items-center gap-2">
                <span className="h-[2px] w-5 bg-crimson-500" aria-hidden="true" />
                {t("lab.w.seam")}
              </span>
            )}
            <span className="flex items-center gap-2">
              <span className="h-3 w-3.5 bg-crimson-500 [clip-path:polygon(0_0,100%_40%,0_100%)]" aria-hidden="true" />
              {t("lab.w.flag")}
            </span>
          </>
        )}
      </figcaption>
    </figure>
  );
}
