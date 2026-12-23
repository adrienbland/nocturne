import type { XpChange } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { Etching } from "./Etching";
import { useT } from "../i18n";
import { usePrefs } from "../lib/prefs";
import { sfx } from "../lib/sound";
import { onXp } from "../lib/xp";

interface Floater {
  id: number;
  delta: number;
}

/**
 * Feedback for every XP change: a floating "+25 essence" near the bottom of the screen,
 * and, on level-up, the one orchestrated moment of the app: a banner with falling embers.
 */
export function XpLayer() {
  const t = useT();
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [ascend, setAscend] = useState<XpChange | null>(null);
  const seq = useRef(0);

  useEffect(
    () =>
      onXp((c) => {
        const id = ++seq.current;
        setFloaters((f) => [...f, { id, delta: c.deltaXp }]);
        setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1500);
        if (c.leveledUp) {
          setAscend(c);
          sfx.ascend();
        }
      }),
    []
  );

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center md:bottom-10" aria-live="polite">
        {floaters.map((f) => (
          <span
            key={f.id}
            className={`display absolute animate-rise-fade text-2xl ${f.delta > 0 ? "text-crimson-400" : "text-ivory-500"}`}
            style={{ fontStretch: "125%" }}
          >
            {f.delta > 0 ? t("xp.gain", { n: f.delta }) : t("xp.loss", { n: f.delta })}
          </span>
        ))}
      </div>
      {ascend && <Ascension change={ascend} onDone={() => setAscend(null)} />}
    </>
  );
}

function Ascension({ change, onDone }: { change: XpChange; onDone: () => void }) {
  const t = useT();
  const { ambient } = usePrefs();
  const rankChanged = change.newRank !== change.previousRank;

  useEffect(() => {
    const id = setTimeout(onDone, 4200);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onDone();
    window.addEventListener("keydown", esc);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", esc);
    };
  }, [onDone]);

  return (
    <div role="alert" className="fixed inset-0 z-[60] grid place-items-center veil !bg-ink-950/95" onClick={onDone}>
      {ambient && <Embers />}
      <div className="relative px-6 text-center">
        <div className="over-moon [--fs:clamp(8rem,30vmin,17rem)] [--m:min(64vmin,34rem)] [--up:1.3]">
          <Etching phase={0.5} className="moon" />
          <p className="word display-wide text-ivory-50" data-text={change.profile.level}>
            <span>{change.profile.level}</span>
          </p>
        </div>
        <p className="title mt-7 text-xl text-crimson-400">{t("xp.levelUp")}</p>
        <p className="voice mt-1.5 text-xl text-ivory-200">{rankChanged ? t("xp.newRank", { rank: t(`rank.${change.newRank}`) }) : t("xp.levelUpBody", { n: change.profile.level })}</p>
      </div>
    </div>
  );
}

/** Crimson embers drifting down, canvas-drawn; skipped entirely with reduced motion. */
function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    };
    resize();
    const parts = Array.from({ length: 90 }, () => ({
      x: Math.random() * innerWidth,
      y: -Math.random() * innerHeight,
      r: 0.8 + Math.random() * 2.2,
      vy: 0.6 + Math.random() * 1.6,
      vx: -0.4 + Math.random() * 0.8,
      a: 0.4 + Math.random() * 0.6,
    }));
    let raf = 0;
    const tick = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of parts) {
        p.y += p.vy;
        p.x += p.vx + Math.sin(p.y / 40) * 0.3;
        ctx.globalAlpha = p.a * Math.max(0, 1 - p.y / innerHeight);
        ctx.fillStyle = p.r > 2 ? "#F0707F" : "#D7263D";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true" />;
}
