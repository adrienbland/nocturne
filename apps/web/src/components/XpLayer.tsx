import type { RpgStat, XpChange } from "@nocturne/shared";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { sound } from "../lib/sound";
import { onXp } from "../lib/xp";
import { Etching } from "./Etching";
import { hear, type Spot } from "./realm/moments";
import { MAGIC } from "./realm/palette";
import { afterwards } from "./realm/spells/hold";
import { lastPlace } from "./realm/spells/place";
import { StatGlyph } from "./StatGlyph";

const Ascension = lazy(() => import("./realm/spells/Ascension").then((m) => ({ default: m.Ascension })));

interface Floater {
  id: number;
  delta: number;
  stat?: RpgStat;
  x: number;
  y: number;
  /** Changes when it takes in another gain: it starts its rise again. */
  bump: number;
  born: number;
}
const LIVES = 1500;
/** One step of the pile, and how many it holds before they add up. */
const STEP = 37;
const PILE = 3;

/** The highest level and the ranks already told on this device: undone and done again, they are not staged twice. */
const told = {
  level: () => Number(localStorage.getItem("nocturne.told.level") ?? 0),
  rank: (r: string) => (localStorage.getItem("nocturne.told.ranks") ?? "").split(",").includes(r),
  keep(level: number, rank: string) {
    localStorage.setItem("nocturne.told.level", String(Math.max(level, told.level())));
    if (!told.rank(rank)) localStorage.setItem("nocturne.told.ranks", `${localStorage.getItem("nocturne.told.ranks") ?? ""},${rank}`);
  },
};

/**
 * Feedback for every XP change: "+25 essence" rises from where it was earned; a new level is a word
 * under the moon for two seconds; a new rank is the one staged moment of the app.
 */
export function XpLayer() {
  const t = useT();
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [level, setLevel] = useState<number | null>(null);
  const [ascend, setAscend] = useState<XpChange | null>(null);
  const [said, setSaid] = useState("");
  const seq = useRef(0);
  const stamped = useRef<{ at: Spot; when: number } | null>(null);

  useEffect(() => void (import.meta.env.DEV && import("./realm/spells/dev").then((m) => m.expose())), []);
  useEffect(() => hear((m) => m.kind === "stamp" && m.at && (stamped.current = { at: m.at, when: performance.now() })), []);
  useEffect(
    () =>
      onXp((c) => {
        const now = performance.now();
        const at = stamped.current && now - stamped.current.when < 2500 ? stamped.current.at : lastPlace();
        // Kept inside the window, whatever was touched.
        const x = Math.min(innerWidth - 74, Math.max(74, at.x));
        const y = Math.min(innerHeight - 60, Math.max(120, at.y - 26));
        const id = ++seq.current;
        setFloaters((all) => {
          const alive = all.filter((f) => now - f.born < LIVES);
          const near = alive.filter((f) => Math.abs(f.x - x) < 130 && Math.abs(f.y - y) < STEP * (PILE + 1) && f.delta > 0 === c.deltaXp > 0);
          const last = near[near.length - 1];
          if (last && near.length >= PILE) return alive.map((f) => (f === last ? { ...f, delta: f.delta + c.deltaXp, stat: f.stat === c.stat ? f.stat : undefined, bump: f.bump + 1, born: now } : f));
          return [...alive, { id, delta: c.deltaXp, stat: c.stat, x: last ? last.x : x, y: last ? last.y - STEP : y, bump: 0, born: now }];
        });
        setTimeout(() => setFloaters((f) => f.filter((q) => performance.now() - q.born < LIVES)), LIVES + 40);
        setSaid(t(c.deltaXp > 0 ? "xp.gain" : "xp.loss", { n: c.deltaXp }));
        if (!c.leveledUp) return;
        const n = c.profile.level;
        const rank = c.newRank !== c.previousRank && !told.rank(c.newRank);
        const fresh = n > told.level();
        told.keep(n, c.newRank);
        if (rank || fresh)
          afterwards(() => {
            if (rank) setAscend(c);
            else setLevel(n);
            sound.play(rank ? "rank" : "level");
          });
      }),
    [t],
  );
  useEffect(() => {
    if (level === null) return;
    const id = setTimeout(() => setLevel(null), 2600);
    return () => clearTimeout(id);
  }, [level]);

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {said}
        {level !== null && ` ${t("spells.level", { n: level })}.`}
      </p>
      <div className="pointer-events-none fixed inset-0 z-[56] overflow-hidden" aria-hidden="true">
        {floaters.map((f) => (
          <span key={`${f.id}/${f.bump}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: f.x, top: f.y }}>
            <span className={`essence ${f.delta > 0 ? "" : "essence-lost"} ${f.bump ? "essence-again" : ""}`} style={{ ["--magic" as string]: f.delta > 0 ? (f.stat ? MAGIC[f.stat][0] : "#F0707F") : "#9A958D" }}>
              {f.stat && <StatGlyph stat={f.stat} className="essence-glyph size-3.5" />}
              <span className="figure text-[1.9rem]">
                {f.delta > 0 ? "+" : "−"}
                {Math.abs(f.delta)}
              </span>
              <span className="voice text-[15px]">{t("spells.essence")}</span>
            </span>
          </span>
        ))}
        {level !== null && (
          <div key={level} className="new-level">
            <Etching phase={0.5} lines={46} className="new-level-moon" />
            <p>
              <span className="figure block text-[4.6rem] text-ivory-50">{level}</span>
              <span className="title mt-2 block text-[17px] text-crimson-400">{t("spells.newLevel")}</span>
              <span className="voice mt-0.5 block max-w-[8.5rem] text-[13px] text-ivory-300">{t("spells.levelBody")}</span>
            </p>
          </div>
        )}
      </div>
      {ascend && (
        <Suspense fallback={null}>
          <Ascension change={ascend} onDone={() => setAscend(null)} />
        </Suspense>
      )}
    </>
  );
}
