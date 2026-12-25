import type { RpgStat, XpChange } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { drawHero, HERO_BOX, kitOf, PARTS, type Kit } from "../../hall/hero";
import { useOverlay } from "../../Overlay";
import { useLife } from "../alive";
import { clamp, disc, easel, fill, rect, stroke, within, type Easel, type G } from "../sanctuary/pen";
import { MAGIC } from "../palette";
import { Sigil } from "./Sigil";
import "./ascension.css";

/**
 * A new rank. The one of the grimoire stands before a moon that rises, in plain cloth; the four attributes
 * come from the corners and dress them, piece after piece; two banners fall with the sigil and the title is
 * cut letter after letter. Under three seconds, then nothing moves until one leaves.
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
    <div ref={box} role="dialog" aria-modal="true" aria-label={t("spells.rankSaid", { rank, n })} tabIndex={-1} className={`ascension asc ${alive ? "ascension-lives" : ""}`} onClick={() => performance.now() - born.current > 700 && onDone()}>
      <Rite stats={change.profile.stats} lives={alive > 0} />
      {[0, 1].map((i) => (
        <span key={i} className="asc-banner" data-right={i || undefined} aria-hidden="true">
          <Sigil rank={change.newRank} size={200} />
        </span>
      ))}
      {alive > 0 && <EmberRain />}
      <div className="asc-words">
        <p className="ascension-call title">{t("spells.ascend")}</p>
        <p className="ascension-name display-wide" aria-hidden="true" style={{ ["--n" as string]: rank.length }}>
          {[...rank].map((c, i) => (
            <span key={i} className="cut" style={{ ["--i" as string]: i }} data-c={c}>
              {c}
            </span>
          ))}
        </p>
        <p className="ascension-motto voice">{t(`spells.motto.${change.newRank}`)}</p>
        <div className="ascension-foot">
          <span className="num text-[16px] text-ivory-200">{t("spells.ascendLevel", { n })}</span>
          <button ref={go} type="button" className="pill-red h-11 px-6" onClick={onDone}>
            {t("spells.continue")}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── The rite: they stand before the moon in plain cloth, and the four attributes dress them ── */

const ORDER: RpgStat[] = ["vitality", "dominion", "forge", "arcana"];
const FROM = [[0, 0.75], [1, 0.75], [0, 0.1], [1, 0.1]] as const;
/** When each piece leaves its corner, how long it flies, and when all is done, in ms. */
const LEAVES = 520;
const EACH = 300;
const FLIES = 330;
const OVER = 2350;
const out = (u: number) => 1 - (1 - clamp(u)) ** 3;

function backdrop(g: G, w: number, h: number, x: number, y: number, r: number) {
  const l = g.createRadialGradient(x, y, r * 0.4, x, y, Math.hypot(w, h) * 0.62);
  l.addColorStop(0, "#a3283f");
  l.addColorStop(0.34, "#5b1426");
  l.addColorStop(0.72, "#1d0b18");
  l.addColorStop(1, "#0a080e");
  g.fillStyle = l;
  g.fillRect(0, 0, w, h);
  const far = Math.hypot(w, h);
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const from = r * (i % 4 ? (i % 2 ? 1.34 : 1.22) : 1.1);
    stroke(g, [x + Math.cos(a) * from, y + Math.sin(a) * from, x + Math.cos(a) * far, y + Math.sin(a) * far], i % 4 ? "rgba(255,176,150,.13)" : "rgba(255,206,150,.3)", i % 4 ? 1.2 : 2.4);
  }
  // The floor they stand on.
  const floor = rect(0, h * 0.8, w, h * 0.2);
  const f = g.createLinearGradient(0, h * 0.8, 0, h);
  f.addColorStop(0, "rgba(12,8,13,0)");
  f.addColorStop(0.4, "#0c080d");
  fill(g, floor, f as unknown as string);
}
function moon(g: G, x: number, y: number, r: number) {
  g.shadowColor = "#ffd9a0";
  g.shadowBlur = r * 0.35;
  fill(g, disc(x, y, r), "#f2e2b8");
  g.shadowBlur = 0;
  const face = disc(x, y, r);
  within(g, face, () => {
    for (const [dx, dy, s] of [[-0.42, -0.3, 0.2], [0.34, -0.46, 0.13], [0.5, 0.18, 0.22], [-0.56, 0.3, 0.12], [-0.12, -0.66, 0.1], [0.12, 0.6, 0.16]] as const) fill(g, disc(x + dx * r, y + dy * r, s * r, s * r * 0.9), "#dcc48a", "#b4965a", 1.4);
    for (let k = -r; k < r; k += Math.max(5, r / 42)) {
      const half = Math.sqrt(Math.max(0, r * r - k * k));
      stroke(g, [x + half * 0.18, y + k, x + half, y + k], "rgba(120,86,38,.5)", 1.3);
    }
  });
  g.strokeStyle = "#0a0a0c";
  g.lineWidth = 3;
  g.stroke(face);
}

function Rite({ stats, lives }: { stats: XpChange["profile"]["stats"]; lives: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const kit = kitOf(stats);
    const [bx, by, bw, bh] = HERO_BOX;
    let raf = 0;
    let made: { w: number; h: number; dpr: number; back: Easel; moon: Easel; mr: number; mx: number; my: number; k: number; fx: number; fy: number; hero: Easel[] } | null = null;
    const make = () => {
      const [w, h] = [c.clientWidth, c.clientHeight];
      const dpr = Math.min(2, devicePixelRatio || 1);
      c.width = w * dpr;
      c.height = h * dpr;
      const tall = Math.min(h * 0.57, w * 0.98);
      const k = tall / 548;
      const [fx, fy] = [w / 2, h * 0.685];
      const mr = tall * 0.44;
      const [mx, my] = [fx, fy - tall * 0.58];
      const back = easel(w * dpr, h * dpr);
      back.g.scale(dpr, dpr);
      backdrop(back.g, w, h, mx, my, mr);
      const m = easel(mr * 3 * dpr, mr * 3 * dpr);
      m.g.scale(dpr, dpr);
      moon(m.g, mr * 1.5, mr * 1.5, mr);
      // Plain cloth first, then one more piece on each plate.
      const worn: Kit = { arcana: 0, forge: 0, dominion: 0, vitality: 0 };
      const hero = [null, ...ORDER].map((s) => {
        if (s) worn[s] = kit[s];
        const e = easel(bw * k * dpr, bh * k * dpr);
        e.g.setTransform(k * dpr, 0, 0, k * dpr, -bx * k * dpr, -by * k * dpr);
        drawHero(e.g, worn);
        return e.c;
      });
      made = { w, h, dpr, back: back.c, moon: m.c, mr, mx, my, k, fx, fy, hero };
    };
    const start = performance.now();
    const paint = (ms: number) => {
      const { w, h, dpr, back, moon, mr, mx, my, k, fx, fy, hero } = made!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.drawImage(back, 0, 0, w, h);
      const up = out(ms / 700);
      g.drawImage(moon, mx - mr * 1.5, my - mr * 1.5 + (1 - up) * h * 0.5, mr * 3, mr * 3);
      const on = (e: Easel) => g.drawImage(e, fx + bx * k, fy + by * k, bw * k, bh * k);
      g.globalAlpha = clamp((ms - 220) / 260);
      on(hero[0]!);
      g.globalAlpha = 1;
      ORDER.forEach((s, i) => {
        const u = ms - LEAVES - i * EACH;
        if (u < 0) return;
        const [px, py] = PARTS[s];
        const [x, y] = [fx + px * k, fy + py * k];
        const colour = MAGIC[s][0];
        const hit = u - FLIES;
        if (hit < 0) {
          // The piece on its way: a comet of its colour.
          const [sx, sy] = [FROM[i]![0] * w, FROM[i]![1] * h];
          const f = (u / FLIES) ** 1.6;
          const [cx, cy] = [sx + (x - sx) * f, sy + (y - sy) * f];
          const b = Math.max(0, f - 0.32);
          const tail = g.createLinearGradient(sx + (x - sx) * b, sy + (y - sy) * b, cx, cy);
          tail.addColorStop(0, "transparent");
          tail.addColorStop(1, colour);
          g.strokeStyle = tail;
          g.lineCap = "round";
          for (const [lw, off] of [[14, 0], [5, 16], [4, -20]] as const) {
            g.lineWidth = lw;
            g.beginPath();
            g.moveTo(sx + (x - sx) * b, sy + (y - sy) * b + off);
            g.lineTo(cx, cy + off * 0.4);
            g.stroke();
          }
          fill(g, disc(cx, cy, 13), "#fff", colour, 5);
          return;
        }
        // It lands: a circle of light opens from there, and what it uncovers is dressed.
        const r = out(hit / 420) * bh * k * 1.05;
        g.save();
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.clip();
        on(hero[i + 1]!);
        g.restore();
        const fade = 1 - clamp(hit / 460);
        if (fade <= 0) return;
        g.globalAlpha = fade;
        g.strokeStyle = colour;
        g.lineWidth = 3 + 13 * fade;
        g.beginPath();
        g.arc(x, y, r * 0.62, 0, Math.PI * 2);
        g.stroke();
        for (let n = 0; n < 16; n++) {
          const a = (n / 16) * Math.PI * 2 + i;
          stroke(g, [x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, x + Math.cos(a) * r * (0.62 + (n % 3) * 0.13), y + Math.sin(a) * r * (0.62 + (n % 3) * 0.13)], n % 2 ? "#fff3cf" : colour, 4);
        }
        const flash = g.createRadialGradient(x, y, 2, x, y, 120 * k + 40);
        flash.addColorStop(0, "#fff");
        flash.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = flash;
        g.globalAlpha = fade ** 2;
        g.fillRect(x - 200, y - 200, 400, 400);
        g.globalAlpha = 1;
      });
    };
    const tick = () => {
      const ms = performance.now() - start;
      paint(ms);
      raf = ms < OVER ? requestAnimationFrame(tick) : 0;
    };
    make();
    if (lives) raf = requestAnimationFrame(tick);
    else paint(9999);
    const o = new ResizeObserver(() => {
      if (made && c.clientWidth === made.w && c.clientHeight === made.h) return;
      make();
      if (!raf) paint(9999);
    });
    o.observe(c);
    return () => (cancelAnimationFrame(raf), o.disconnect());
  }, []);
  return <canvas ref={ref} className="asc-rite" aria-hidden="true" />;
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
