import type { XpChange } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { Etching } from "../../Etching";
import { useOverlay } from "../../Overlay";
import { useLife } from "../alive";
import { Sigil } from "./Sigil";

/**
 * A new rank. The moon is engraved line by line, the sigil comes to stand before it, the title is
 * cut letter after letter, embers rain; under three seconds, then nothing moves until one leaves.
 */
export function Ascension({ change, onDone }: { change: XpChange; onDone: () => void }) {
  const t = useT();
  const alive = useLife();
  const box = useRef<HTMLDivElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  useOverlay(box, onDone);
  // Whoever was typing or clicking when it came must not dismiss it unseen: the button waits until it shows.
  const born = useRef(performance.now());
  useEffect(() => {
    const id = setTimeout(() => go.current?.focus({ preventScroll: true }), alive ? 2450 : 400);
    return () => clearTimeout(id);
  }, []);
  const rank = t(`rank.${change.newRank}`);
  const n = change.profile.level;
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={t("spells.rankSaid", { rank, n })} tabIndex={-1} className={`ascension ${alive ? "ascension-lives" : ""}`} onClick={() => performance.now() - born.current > 700 && onDone()}>
      {alive > 0 && <EmberRain />}
      <div className="ascension-scene">
        <p className="ascension-call title">{t("spells.ascend")}</p>
        <div className="ascension-sky">
          <Etching phase={0.5} className="ascension-moon" />
          <Sigil rank={change.newRank} size={320} className="ascension-sigil" />
        </div>
        <p className="ascension-name display-wide" aria-hidden="true" style={{ ["--n" as string]: rank.length }}>
          {[...rank].map((c, i) => (
            <span key={i} className="cut" style={{ ["--i" as string]: i }} data-c={c}>
              {c}
            </span>
          ))}
        </p>
        <p className="ascension-motto voice">{t(`spells.motto.${change.newRank}`)}</p>
        <div className="ascension-foot">
          <span className="num text-[15px] text-ivory-400">{t("spells.ascendLevel", { n })}</span>
          <button ref={go} type="button" className="pill-line h-11 px-6" onClick={onDone}>
            {t("spells.continue")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Crimson embers: they come down for two seconds, the last ones die, and the canvas is left alone. */
function EmberRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = innerWidth;
    const h = innerHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const n = Math.round(Math.min(210, 70 + w / 9));
    const list = Array.from({ length: n }, (_, i) => {
      const near = Math.random() ** 2;
      return { x: Math.random() * w * 1.1, y: -20 - Math.random() * 60, at: (i / n) * 1.5, vy: h * (0.42 + 0.5 * near) * (0.8 + 0.4 * Math.random()), r: 0.8 + 2.6 * near, s: Math.random() * 9, end: 0.55 + 0.5 * Math.random() };
    });
    const start = performance.now();
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      g.lineCap = "round";
      let any = false;
      for (const p of list) {
        const u = t - p.at;
        if (u < 0) {
          any = true;
          continue;
        }
        const y = p.y + p.vy * u;
        const f = y / (h * p.end);
        if (f >= 1) continue;
        any = true;
        const x = p.x - u * 60 + Math.sin(u * 3 + p.s) * 14;
        const tail = p.vy * 0.03;
        g.globalAlpha = f < 0.75 ? 1 : (1 - f) / 0.25;
        g.strokeStyle = f < 0.3 ? "#F7B27C" : f < 0.62 ? "#F0707F" : "#D7263D";
        g.lineWidth = p.r;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 60 * 0.03 - Math.cos(u * 3 + p.s) * 1.2, y - tail);
        g.stroke();
      }
      raf = any ? requestAnimationFrame(tick) : 0;
      if (!any) g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true" />;
}
