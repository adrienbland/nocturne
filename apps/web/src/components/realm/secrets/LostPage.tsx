import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../../i18n";
import { moonPhase } from "../../../lib/moon";
import { usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { moonEngraving } from "../../Etching";
import { useLife } from "../alive";
import { tell } from "../moments";
import { dig, STEP, type Dir, type Find } from "./maze";
import "./secrets.css";

const C = 48;
const KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
const TURN: Record<Dir, number> = { up: 0, right: 90, down: 180, left: 270 };

/** An address that leads nowhere: the cellars, by lantern light. The way home is always there, in plain sight. */
export function LostPage() {
  const t = useT();
  const { lang } = usePrefs();
  const alive = useLife();
  const [path] = useLocation();
  const [again, setAgain] = useState(0);
  const [tall] = useState(() => innerWidth < 640);
  const maze = useMemo(() => dig(`${path}#${again}`, tall ? 7 : 11, tall ? 8 : 7), [path, again, tall]);
  const { w, h } = maze;
  const [trail, setTrail] = useState([maze.start]);
  const [says, setSays] = useState("");
  const [bump, setBump] = useState<{ d: Dir; n: number } | null>(null);
  const at = trail.at(-1)!;
  const out = at === maze.end;
  const steps = trail.length - 1;
  const best = maze.far[maze.start]!;
  const map = useRef<HTMLDivElement>(null);

  useEffect(() => tell({ kind: "secret", id: "lost" }), []);
  useEffect(() => {
    setTrail([maze.start]);
    setSays("");
  }, [maze]);

  const go = (d: Dir) => {
    if (out) return;
    if (!maze.open[at]!.includes(d)) {
      setSays(t("lost.wall"));
      return setBump((b) => ({ d, n: (b?.n ?? 0) + 1 }));
    }
    const to = at + STEP[d][0] + STEP[d][1] * w;
    const find = maze.finds.get(to);
    sound.play(to === maze.end ? "unseal" : "stone");
    setBump(null);
    setSays(find && !trail.includes(to) ? t(`lost.${find}`) : "");
    setTrail([...trail, to]);
  };
  const latest = useRef(go);
  latest.current = go;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const d = KEYS[e.key];
      if (!d || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      if ((e.target as Element | null)?.closest?.("input, textarea, select, [contenteditable=true]") || document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      latest.current(d);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  // A touch on the plate is a step towards it.
  const point = (e: React.MouseEvent) => {
    const b = map.current!.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * (w * C + 40) - 20 - cx(at);
    const y = ((e.clientY - b.top) / b.height) * (h * C + 40) - 20 - cy(at);
    go(Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : y > 0 ? "down" : "up");
  };
  const cx = (c: number) => (c % w) * C + C / 2;
  const cy = (c: number) => Math.floor(c / w) * C + C / 2;

  // The corridors, as wide strokes; the way out crosses the wall.
  const ways = useMemo(() => {
    let d = "";
    maze.open.forEach((dirs, c) => {
      for (const o of dirs) if (o === "right" || o === "down") d += `M${cx(c)} ${cy(c)}l${STEP[o][0] * C} ${STEP[o][1] * C}`;
    });
    const [ex, ey] = STEP[maze.door];
    return `${d}M${cx(maze.end)} ${cy(maze.end)}l${ex * 24} ${ey * 24}`;
  }, [maze]);
  // Flagstones, one joint here and there.
  const slabs = useMemo(() => {
    let d = "";
    for (let c = 0; c < w * h; c++) {
      const [x, y, k] = [cx(c), cy(c), (c * 7919) % 11];
      d += k % 2 ? `M${x - 9} ${y - 4 + (k % 5)}h${12 + (k % 7)}` : `M${x - 4 + (k % 6)} ${y - 9}v${10 + (k % 8)}`;
      if (k > 6) d += `M${x + 2} ${y + 7}h9`;
    }
    return d;
  }, [w, h]);
  const walked = trail.map((c, i) => `${i ? "L" : "M"}${cx(c)} ${cy(c)}`).join("");
  const [dx, dy] = STEP[maze.door];
  const door = { x: cx(maze.end) + dx * 22, y: cy(maze.end) + dy * 22 };
  const shown = decodeURIComponentSafe(path);

  return (
    <div className="lost">
      <header className="lost-words">
        <p className="lost-404 display" aria-hidden="true">
          404
        </p>
        <h1 className="display text-[clamp(3rem,9vw,6.5rem)] leading-[.9]">{t("lost.title")}</h1>
        <p className="voice mt-5 max-w-[36ch] text-[1.2rem] text-ivory-200">{t("lost.lead", { path: shown.length > 40 ? `${shown.slice(0, 39)}…` : shown })}</p>
        <p className="mt-3 max-w-[44ch] text-[15px] text-ivory-400">{t("lost.lead2")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link href="/" className="pill-ivory">
            {t("lost.home")}
          </Link>
          {out && (
            <button className="pill-line" onClick={() => setAgain(again + 1)}>
              {t("lost.again")}
            </button>
          )}
        </div>
        <div className="lost-says" role="status">
          {out ? (
            <>
              <p className="title text-xl text-ivory-50">{t("lost.out", { n: steps })}</p>
              <p className="mt-1 text-[15px] text-ivory-300">{t(steps <= best ? "lost.outPerfect" : "lost.outBest", { n: best })}</p>
            </>
          ) : (
            <p className="voice text-[1.1rem] text-ivory-100">{says}</p>
          )}
        </div>
      </header>

      <div className="lost-map night">
        <div ref={map} onClick={point} className="cursor-pointer">
          <svg viewBox={`-20 -20 ${w * C + 40} ${h * C + 40}`} role="img" aria-label={t("lost.map")}>
            <defs>
              <pattern id="lost-rock" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
                <path d="M0 1.5H7M0 5H7" stroke="#54545d" strokeWidth=".9" />
              </pattern>
              <radialGradient id="lost-glow">
                <stop offset="0" stopColor="#fff" />
                <stop offset=".45" stopColor="#fff" stopOpacity=".94" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="lost-warm">
                <stop offset="0" stopColor="#ee8a3b" stopOpacity=".3" />
                <stop offset="1" stopColor="#ee8a3b" stopOpacity="0" />
              </radialGradient>
              <mask id="lost-light" maskUnits="userSpaceOnUse" x="-20" y="-20" width={w * C + 40} height={h * C + 40}>
                <rect x="-20" y="-20" width="100%" height="100%" fill={out ? "#fff" : "#000"} />
                {/* Where one has been is remembered, dimly. */}
                <path d={walked} fill="none" stroke="#fff" strokeOpacity=".34" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
                <circle r={C * 2.35} fill="url(#lost-glow)" className="lost-moves" style={{ transform: `translate(${cx(at)}px,${cy(at)}px)` }} />
              </mask>
            </defs>
            <rect x="-20" y="-20" width={w * C + 40} height={h * C + 40} fill="#0b0b0d" />
            <g mask="url(#lost-light)">
              <rect x="-20" y="-20" width={w * C + 40} height={h * C + 40} fill="#17171b" />
              <rect x="-20" y="-20" width={w * C + 40} height={h * C + 40} fill="url(#lost-rock)" />
              <path d={ways} className="lost-edge" />
              <path d={ways} className="lost-floor" />
              <path d={slabs} className="lost-slab" />
              {[...maze.finds].map(([c, f]) => (
                <g key={c} transform={`translate(${cx(c)} ${cy(c)})`} className="lost-thing">
                  <Thing what={f} />
                </g>
              ))}
              {maze.raven && (
                <g transform={`translate(${cx(maze.raven.at)} ${cy(maze.raven.at) - 13}) scale(${maze.raven.to === "left" ? -1 : 1} 1)`}>
                  <Raven />
                </g>
              )}
              <path d={walked} className="lost-steps" />
            </g>
            {/* The way out lets the moon in: a thread of light, seen from anywhere. */}
            <g transform={`translate(${door.x} ${door.y})`}>
              <g transform={`rotate(${TURN[maze.door]})`}>
                <path d="M-11 20V-1C-11 -9 -5 -14 0 -16C5 -14 11 -9 11 -1V20" className="lost-door" />
              </g>
              <g transform="translate(-6.5 -6.5) scale(.065)">
                <circle cx="100" cy="100" r="99" fill="#0b0b0d" />
                <path d={moonEngraving(moonPhase(), 14)} fill="#f2ede4" />
              </g>
            </g>
            <g className="lost-moves" style={{ transform: `translate(${cx(at)}px,${cy(at)}px)`, transitionDuration: alive ? undefined : "0s" }}>
              <circle r={C} fill="url(#lost-warm)" />
              <g key={bump?.n} className={bump && alive ? `lost-bump is-${bump.d}` : undefined}>
                <Wanderer />
              </g>
            </g>
          </svg>
        </div>
        <div className="lost-pad">
          <p className="num text-sm text-ivory-300">{lang === "en" && steps === 1 ? "1 step" : t("lost.steps", { n: steps })}</p>
          <div role="group" aria-label={t("lost.keys")}>
            {(["left", "up", "down", "right"] as const).map((d) => (
              <button key={d} type="button" className="pill-line size-11 px-0" disabled={out} onClick={() => go(d)} aria-label={t(`lost.${d}`)}>
                <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ rotate: `${TURN[d]}deg` }} aria-hidden="true">
                  <path d="M3 10l5-5 5 5" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Seen from above the shoulder: a hood, a cloak, a lantern held out. */
const Wanderer = () => (
  <g strokeLinejoin="round" strokeLinecap="round">
    <path d="M-1 -13C5 -13 7 -8 6.5 -4C9 1 10 8 10.5 13H-10.500C-10 7 -9 1 -7 -4C-8 -9 -5 -13 -1 -13Z" fill="#0b0b0d" stroke="#f2ede4" strokeWidth="1.1" />
    <path d="M-1 -9.500C2.5 -9.5 3.6 -6.5 3 -3.500C1 -1.8 -3 -1.8 -4.5 -3.500C-5 -7 -3.5 -9.5 -1 -9.500Z" fill="#2c2c32" />
    <path d="M-6 1L-7.5 12M-3.5 1L-4.2 12M-1 1.500V12M1.5 1.500L2 12" stroke="#cfc9bf" strokeWidth=".7" fill="none" />
    <path d="M5 1L12 -1V1.5" stroke="#f2ede4" strokeWidth="1.1" fill="none" />
    <path d="M9.5 2H14.500L15.2 9H8.800Z" fill="#ee8a3b" stroke="#0b0b0d" strokeWidth=".9" />
    <path d="M12 3.500C13 5 13.3 5.8 13 7C12.6 8 11.4 8 11 7C10.7 5.8 11.2 5 12 3.500Z" fill="#fbf1d8" />
  </g>
);
/** It looks to its right. */
const Raven = () => (
  <g strokeLinejoin="round" strokeLinecap="round">
    <path d="M-13 9L-3 1C-1 -3 0 -8 4 -9.500C7 -10.5 9.5 -9 10 -6.500L16 -4.500L9.8 -3.800C9.5 1 7 5.5 2 7L-4 7.500Z" fill="#0b0b0d" stroke="#f2ede4" strokeWidth="1" />
    <path d="M-9 7L-1 2M-6 7L1.5 3M-3 7L3.5 3.5" stroke="#cfc9bf" strokeWidth=".6" fill="none" />
    <circle cx="6.5" cy="-6.5" r="1" fill="#d7263c" />
    <path d="M0 7.300V11M3 6.800V11M-2 11H5" stroke="#cfc9bf" strokeWidth=".9" fill="none" />
  </g>
);
const Thing = ({ what }: { what: Find }) =>
  what === "bones" ? (
    <>
      <path d="M-8 5C-10 3 -12 6 -10 7.500C-11 9.5 -8 10.5 -7 8.500L7 2.500C9 4 11.5 2 10 .5C11.5 -1.5 8.5 -3 7.5 -1Z" className="bone" />
      <path d="M-4.5 -8C-1 -10.5 5 -9 5 -4.500C5 -2.5 3.5 -2 3.5 0H-2.500C-2.5 -2 -5 -2.5 -5.5 -4C-6 -5.5 -5.5 -7 -4.5 -8Z" className="bone" />
      <path d="M-2.7 -5.200h1.800v1.800h-1.800zM1.3 -5.200h1.800v1.800h-1.800z" fill="#0b0b0d" />
    </>
  ) : what === "key" ? (
    <>
      <circle cx="-6" cy="0" r="4.5" fill="none" stroke="#a9843f" strokeWidth="2" />
      <path d="M-1.5 0H11M7 0V5M10.5 0V4" fill="none" stroke="#a9843f" strokeWidth="2" />
      <path d="M-9 -3.500A4.5 4.5 0 0 1 -4 -4M0 -1H10" fill="none" stroke="#f2ede4" strokeWidth=".6" />
    </>
  ) : what === "cup" ? (
    <>
      <path d="M-7 -9H7C7 -2 4 1.5 1.2 2.500V7L6 9.500H-6L-1.2 7V2.500C-4 1.5 -7 -2 -7 -9Z" className="bone" />
      <path d="M-6.2 -6.500H6.200C5.8 -3 4 .3 0 1C-4 .3 -5.8 -3 -6.2 -6.500Z" fill="#7c1424" />
      <path d="M-3 -12C-4.5 -14 -1.5 -15 -3 -17.500M2 -12C.5 -14 3.5 -15 2 -17.5" fill="none" stroke="#cfc9bf" strokeWidth=".7" />
    </>
  ) : (
    <>
      <path d="M0 -5C-3 -8 -8 -8 -11 -6.500V7C-8 5.5 -3 5.5 0 8C3 5.5 8 5.5 11 7V-6.500C8 -8 3 -8 0 -5Z" className="bone" />
      <path d="M0 -5V8M-9 -4C-6 -5 -3.5 -4.5 -2 -3M-9 -1C-6 -2 -3.5 -1.5 -2 0M-9 2C-6 1 -3.5 1.5 -2 3M9 -4C6 -5 3.5 -4.5 2 -3M9 -1C6 -2 3.5 -1.5 2 0" fill="none" stroke="#0b0b0d" strokeWidth=".8" />
    </>
  );
