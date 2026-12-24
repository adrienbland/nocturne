import type { ArcadePack, GateId, GateRunResult } from "@nocturne/shared";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useT, type MessageKey } from "../../i18n";
import { setPrefs, usePrefs } from "../../lib/prefs";
import { sound } from "../../lib/sound";
import { calmMotion } from "../../lib/transition";
import { useOverlay } from "../Overlay";
import { lastPress } from "../realm/air/touch";
import { figures, Hud, nextOf, RANKS, rankOf, redOpen, type GameProps, type Outcome, type Trial } from "./gates";
import { marksOf } from "./marks";
import { keepRun, useArcade } from "./queries";
import "./frame.css";

const GAMES: Record<GateId, ComponentType<GameProps>> = {
  cards: lazy(() => import("./Cards")),
  lanterns: lazy(() => import("./Lanterns")),
  hammer: lazy(() => import("./Hammer")),
  slips: lazy(() => import("./Slips")),
  knight: lazy(() => import("./Knight")),
  blade: lazy(() => import("./Blade")),
};
const key = (s: string) => `arena.${s}` as MessageKey;

/**
 * What every game stands in: the threshold (rules, ranks), the figures above the play, the pause, and
 * the letter at the end. Escape pauses, then leaves. The tab hidden is a pause too.
 */
type Step = "door" | "opening" | "play" | "pause" | "over";
const PACE = 5;

export function Frame({ trial: first, pack, onClose }: { trial: Trial; pack: ArcadePack; onClose: () => void }) {
  const t = useT();
  const [trial, setTrial] = useState(first);
  const [round, setRound] = useState(0);
  const [step, setStep] = useState<Step>("door");
  const [out, setOut] = useState<{ o: Outcome; score: number; saved: GateRunResult | null; bad: boolean } | null>(null);
  const hud = useRef<Hud>(null as unknown as Hud);
  hud.current ??= new Hud();
  const pace = useRef<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const state = useArcade().data;
  const gate = state?.gates.find((g) => g.id === trial.gate);
  const best = trial.moonless ? null : trial.red ? gate?.redBest : gate?.best;
  // The record to race against is the one there was when the game began.
  const rival = useRef(best);

  useOverlay(box, () => {
    if (step === "play" || step === "opening") setStep("pause");
    else onClose();
  });
  // It opens like a gate, from what was pressed.
  useLayoutEffect(() => {
    if (calmMotion()) return;
    const at = lastPress() ?? { x: innerWidth / 2, y: innerHeight / 2 };
    const far = Math.hypot(Math.max(at.x, innerWidth - at.x), Math.max(at.y, innerHeight - at.y));
    box.current!.animate([{ clipPath: `ellipse(0px 0px at ${at.x}px ${at.y}px)` }, { clipPath: `ellipse(${far * 0.16}px ${far * 0.3}px at ${at.x}px ${at.y}px)`, offset: 0.4 }, { clipPath: `ellipse(${far * 1.05}px ${far * 1.05}px at ${at.x}px ${at.y}px)` }], { duration: 560, easing: "cubic-bezier(.5,0,.2,1)" });
  }, []);

  const start = useCallback(
    (red = trial.red) => {
      rival.current = red ? gate?.redBest : gate?.best;
      hud.current = new Hud();
      pace.current = [];
      setOut(null);
      // The gate of the day is the same game each time; the others never are.
      setTrial((x) => ({ ...x, red, seed: x.day ? x.seed : (Math.random() * 2 ** 32) >>> 0 }));
      setRound((n) => n + 1);
      setStep("opening");
      sound.play("stone");
    },
    [gate, trial.red],
  );
  useEffect(() => {
    if (step !== "opening") return;
    const id = setTimeout(() => setStep("play"), calmMotion() ? 350 : 900);
    return () => clearTimeout(id);
  }, [step, round]);
  useEffect(() => {
    if (step === "play") box.current?.focus({ preventScroll: true });
    const away = () => document.hidden && setStep((s) => (s === "play" || s === "opening" ? "pause" : s));
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [step]);
  // Where the score is, every five seconds.
  useEffect(() => {
    if (step !== "play") return;
    const id = setInterval(() => pace.current.length < 60 && pace.current.push(hud.current.now.score), PACE * 1000);
    return () => clearInterval(id);
  }, [step]);

  const end = useCallback(
    (o: Outcome) => {
      const score = hud.current.now.score;
      setStep("over");
      setOut({ o, score, saved: null, bad: false });
      if (trial.moonless) return;
      keepRun({ gate: trial.gate, score, red: trial.red, ...(trial.day ? { day: trial.day } : {}), pace: pace.current }).then(
        (saved) => setOut((x) => x && { ...x, saved }),
        () => setOut((x) => x && { ...x, bad: true }),
      );
    },
    [trial],
  );

  const Game = GAMES[trial.gate];
  const live = step === "play";
  const name = t(trial.moonless ? "arena.moonless" : key(trial.gate));
  return createPortal(
    <div ref={box} className="gate-frame night" data-gate={trial.gate} data-red={trial.red || undefined} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1}>
      <div className="gate-play" data-step={step} data-dark={trial.twist === "dark" || undefined}>
        <Suspense fallback={null}>
          <Game key={`g${round}`} trial={trial} pack={pack} hud={hud.current} live={live} end={end} />
        </Suspense>
      </div>
      {round > 0 && step !== "over" && <Figures key={`f${round}`} hud={hud.current} rival={rival.current?.pace ?? null} pace={pace.current} onPause={() => setStep(step === "pause" ? "play" : "pause")} paused={step === "pause"} />}
      {step === "opening" && <span key={`l${round}`} className="gate-leaves" aria-hidden="true" />}
      {step === "door" && <Door trial={trial} name={name} best={gate?.best?.score} redBest={gate?.redBest?.score} last={gate?.last ?? []} onStart={start} onClose={onClose} />}
      {step === "pause" && (
        <div className="gate-card gate-pause">
          <h2 className="display">{t("arena.paused")}</h2>
          <div className="gate-acts">
            <button className="pill-red" autoFocus onClick={() => setStep("play")}>
              {t("arena.resume")}
            </button>
            <button className="pill-line" onClick={() => start()}>
              {t("arena.again")}
            </button>
            <button className="pill-line" onClick={onClose}>
              {t("arena.quit")}
            </button>
          </div>
        </div>
      )}
      {step === "over" && out && <Verdict trial={trial} name={name} out={out} rival={rival.current?.score ?? null} redWas={redOpen(trial.gate, trial.red ? gate?.best?.score : (rival.current?.score ?? undefined))} onAgain={start} onClose={onClose} />}
    </div>,
    document.body,
  );
}

/* ── Above the play ── */

function Figures({ hud, rival, pace, paused, onPause }: { hud: Hud; rival: number[] | null; pace: number[]; paused: boolean; onPause: () => void }) {
  const t = useT();
  const s = useSyncExternalStore(hud.listen, () => hud.now);
  const { sound: on } = usePrefs();
  const last = pace.length - 1;
  const gap = rival && last >= 0 && rival[last] !== undefined ? pace[last]! - rival[last]! : null;
  const row = useRef<HTMLElement>(null);
  const was = useRef(s.score);
  useEffect(() => {
    if (s.score > was.current && !calmMotion()) row.current?.animate([{ transform: "scale(1.09)" }, { transform: "none" }], { duration: 170, easing: "ease-out" });
    was.current = s.score;
  }, [s.score]);
  return (
    <header className="gate-hud">
      {s.left !== null && (
        <span className="gate-fuse" data-low={s.left < 0.2 || undefined} aria-hidden="true">
          <i style={{ transform: `scaleX(${s.left})` }} />
        </span>
      )}
      <div className="gate-hud-side">
        <button className="gate-key" onClick={onPause} aria-label={t(paused ? "arena.resume" : "arena.pause")} title={t(paused ? "arena.resume" : "arena.pause")}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            {paused ? <path d="M5 3l8 5-8 5z" /> : <path d="M4 3h3v10H4zM9 3h3v10H9z" />}
          </svg>
        </button>
        <button className="gate-key" onClick={() => setPrefs({ sound: !on })} aria-pressed={on} aria-label={t("arena.sound")} title={t("arena.sound")}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 6h3l4-3v10l-4-3H2z" />
            {on ? <path d="M11 5.500q2.200 2.500 0 5M12.800 3.500q4 4.500 0 9" fill="none" stroke="currentColor" strokeWidth="1.300" /> : <path d="M11.500 6l3 4M14.500 6l-3 4" stroke="currentColor" strokeWidth="1.300" />}
          </svg>
        </button>
        {s.hearts !== null && (
          <span className="gate-hearts" role="img" aria-label={t("arena.hearts", { n: s.hearts })}>
            {Array.from({ length: Math.max(3, s.hearts) }, (_, i) => (
              <i key={i} data-out={i >= s.hearts! || undefined} />
            ))}
          </span>
        )}
      </div>
      <p className="gate-hud-line">{s.line}</p>
      <div className="gate-hud-score">
        <b ref={row} className="figure">
          {figures(s.score)}
        </b>
        <span className="gate-combo" data-on={s.combo > 1 || undefined}>
          {s.combo > 1 ? `×${s.combo}` : ""}
        </span>
        {gap !== null && (
          <span className="gate-gap" data-behind={gap < 0 || undefined} title={t(gap < 0 ? "arena.behind" : "arena.ahead", { n: Math.abs(gap) })}>
            {gap < 0 ? "−" : "+"}
            {Math.abs(gap)}
          </span>
        )}
      </div>
      <p className="sr-only" role="status">
        {s.say}
      </p>
    </header>
  );
}

/* ── Before ── */

function Door({ trial, name, best, redBest, last, onStart, onClose }: { trial: Trial; name: string; best?: number; redBest?: number; last: { score: number; red: boolean }[]; onStart: (red?: boolean) => void; onClose: () => void }) {
  const t = useT();
  const open = redOpen(trial.gate, best);
  const marks = marksOf(trial.gate);
  const mine = best === undefined ? null : rankOf(trial.gate, best);
  const top = Math.max(marks[4]!, best ?? 0, ...last.map((l) => l.score));
  return (
    <div className="gate-card gate-door">
      <button className="gate-key gate-shut" onClick={onClose} aria-label={t("arena.quit")}>
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
      <h2 className="display">{name}</h2>
      <p className="voice">{t(trial.moonless ? "arena.moonless.how" : key(`${trial.gate}.how`))}</p>
      {trial.twist && <p className="gate-twist title">{t(key(`twist.${trial.twist}`))}</p>}
      <p className="gate-hand">{t(key(`${trial.gate}.hand`))}</p>
      {!trial.moonless && (
        <ol className="gate-marks" aria-label={t("arena.ranks")}>
          {RANKS.map((r, i) => (
            <li key={r} data-mine={mine === r || undefined} data-had={(mine && RANKS.indexOf(mine) >= i) || undefined}>
              <b className="display-wide">{r}</b>
              <span className="num">{i ? figures(marks[i - 1]!) : ""}</span>
            </li>
          ))}
        </ol>
      )}
      {last.length > 1 && !trial.moonless && (
        <svg className="gate-last" viewBox={`0 0 ${last.length * 16} 44`} preserveAspectRatio="none" aria-hidden="true">
          {last.map((l, i) => (
            <rect key={i} x={i * 16 + 3} width="10" y={42 - (l.score / top) * 40} height={(l.score / top) * 40 + 2} data-red={l.red || undefined} />
          ))}
        </svg>
      )}
      <div className="gate-acts">
        <button className="pill-red" autoFocus onClick={() => onStart(false)}>
          {t(trial.day ? "arena.day.go" : "arena.enter")}
        </button>
        {!trial.day && !trial.moonless && open && (
          <button className="pill-line gate-redkey" onClick={() => onStart(true)} title={t("arena.redWhy")}>
            {t("arena.enterRed")}
            {redBest !== undefined && <span className="num">{figures(redBest)}</span>}
          </button>
        )}
      </div>
      {!trial.day && !trial.moonless && <p className="gate-small">{t(open ? "arena.redWhy" : "arena.redLocked")}</p>}
    </div>
  );
}

/* ── After ── */

function Verdict({ trial, name, out, rival, redWas, onAgain, onClose }: { trial: Trial; name: string; out: { o: Outcome; score: number; saved: GateRunResult | null; bad: boolean }; rival: number | null; redWas: boolean; onAgain: (red?: boolean) => void; onClose: () => void }) {
  const t = useT();
  const { o, score, saved, bad } = out;
  const rank = rankOf(trial.gate, score);
  const next = nextOf(trial.gate, score);
  const [shown, setShown] = useState(calmMotion() ? score : 0);
  const [cast, setCast] = useState(calmMotion());
  const seal = useRef<HTMLDivElement>(null);
  // The figure runs up, then the letter falls.
  useEffect(() => {
    if (calmMotion()) return;
    const t0 = performance.now();
    let raf = requestAnimationFrame(function run(now) {
      const f = Math.min(1, (now - t0) / 700);
      setShown(Math.round(score * (1 - (1 - f) ** 3)));
      if (f < 1) raf = requestAnimationFrame(run);
      else setCast(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [score]);
  useEffect(() => {
    if (!cast) return;
    sound.play(rank === "S" ? "rank" : "seal");
    if (calmMotion()) return;
    seal.current?.closest(".gate-frame")?.animate([0, 7, -5, 3, -1, 0].map((d) => ({ transform: `translate(${d}px, ${-d * 0.7}px)` })), { duration: 260, delay: 150 });
  }, [cast, rank]);
  const record = saved?.record ?? score > (rival ?? 0);
  const redNow = !trial.red && !trial.moonless && !redWas && redOpen(trial.gate, score);
  return (
    <div className="gate-card gate-verdict" data-rank={rank}>
      <div ref={seal} className="gate-rank" data-cast={cast || undefined}>
        {!trial.moonless && (
          <>
            <Rays rank={rank} />
            <b className="display-wide" role="img" aria-label={t("arena.rank", { r: rank })}>
              {rank}
            </b>
          </>
        )}
      </div>
      <div className="gate-told">
        <p className="gate-name title">{name}</p>
        <p className="gate-total figure" aria-label={`${t("arena.score")} ${score}`}>
          {figures(shown)}
        </p>
        <p className="voice" role="status">
          {bad ? t("arena.lost") : record && score > 0 && !trial.moonless ? t("arena.newBest") : rival !== null ? t("arena.toBest", { n: figures(rival) }) : ""}
        </p>
        {!trial.moonless && <p className="gate-small">{redNow ? t("arena.redNow") : next ? t("arena.toNext", { n: figures(next.at - score), r: next.rank }) : t("arena.top")}</p>}
        <dl className="gate-facts">
          {o.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd className="figure">{f.value}</dd>
            </div>
          ))}
        </dl>
        {!!o.read?.length && (
          <details className="gate-read" open>
            <summary className="title">{t("arena.read")}</summary>
            <ul>
              {o.read.map((r, i) => (
                <li key={i}>
                  <b>{r.ask}</b>
                  <span>{r.answer}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="gate-acts">
          <button className="pill-red" autoFocus onClick={() => onAgain()}>
            {t("arena.again")}
          </button>
          {redNow && (
            <button className="pill-line gate-redkey" onClick={() => onAgain(true)}>
              {t("arena.enterRed")}
            </button>
          )}
          <button className="pill-line" onClick={onClose}>
            {t("arena.leave")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Cracks around the letter: the higher it is, the further they run. */
function Rays({ rank }: { rank: (typeof RANKS)[number] }) {
  const n = RANKS.indexOf(rank);
  return (
    <svg viewBox="-200 -200 400 400" aria-hidden="true" style={{ "--n": n } as CSSProperties}>
      {Array.from({ length: 10 + n * 6 }, (_, i, ) => {
        const a = (i / (10 + n * 6)) * Math.PI * 2 + Math.sin(i * 7) * 0.09;
        const long = 128 + (n + 1) * 11 * (0.35 + Math.abs(Math.sin(i * 12.9)));
        const p = [112, (112 + long) / 2, long].map((r, k) => `${(Math.cos(a + (k === 1 ? 0.07 * Math.sin(i * 3) : 0)) * r).toFixed(1)} ${(Math.sin(a + (k === 1 ? 0.07 * Math.sin(i * 3) : 0)) * r).toFixed(1)}`);
        return <path key={i} d={`M${p.join("L")}`} />;
      })}
    </svg>
  );
}
