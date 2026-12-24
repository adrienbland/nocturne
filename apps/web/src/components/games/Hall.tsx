import type { ArcadePack, ArcadeState, GateId, GateState } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { moonPhase } from "../../lib/moon";
import { usePrefs } from "../../lib/prefs";
import { found } from "../realm/secrets/play";
import { PageHeader } from "../ui";
import { Frame } from "./Frame";
import { dailyOf, figures, GATE_IDS, RANKS, rankOf, redOpen, type Trial } from "./gates";
import { drawPortal, keeperOf } from "./portal";
import { useArcade, usePack } from "./queries";
import { useTable } from "./table";
import "./hall.css";

const NOTHING: ArcadePack = { words: [], commits: [], slips: [] };
const key = (s: string) => `arena.${s}` as MessageKey;
const fresh = (gate: GateId): Trial => ({ gate, seed: (Math.random() * 2 ** 32) >>> 0, red: false, twist: null, day: null });
const letters = (g: GateState | undefined) => (g?.best ? RANKS.indexOf(rankOf(g.id, g.best.score)) : null);
/** A night, and no moon in it. */
const moonless = (now = new Date()) => {
  const p = moonPhase(now);
  return (p < 0.034 || p > 0.966) && (now.getHours() >= 20 || now.getHours() < 6);
};

/** Page /games: the gate of the day, the letter of all six, and the wall they stand in. */
export function Hall() {
  const t = useT();
  const { data } = useArcade();
  const pack = usePack().data;
  const [trial, setTrial] = useState<Trial | null>(null);
  const [dark] = useState(moonless);
  // Once inside, the hall behind is not drawn: the game has the whole machine.
  const enter = (x: Trial) => {
    if (x.moonless) found("gate.moonless");
    setTrial(x);
  };
  return (
    <>
      <PageHeader title={t("nav.arena")} lead={t("arena.lead")} />
      <div className="hall-top">
        <Day state={data} onGo={enter} />
        <Whole state={data} />
      </div>
      <section aria-label={t("arena.wall")} className="hall-wall night">
        <ul>
          {GATE_IDS.map((id) => (
            <Gate key={id} id={id} state={data?.gates.find((g) => g.id === id)} onGo={() => enter(fresh(id))} still={!!trial} />
          ))}
          {dark && <Gate id="blade" state={undefined} blank onGo={() => enter({ ...fresh("blade"), moonless: true })} still={!!trial} />}
        </ul>
      </section>
      {trial && <Frame trial={trial} pack={pack ?? NOTHING} onClose={() => setTrial(null)} />}
    </>
  );
}

/* ── One gate ── */

function Gate({ id, state, blank, still, onGo }: { id: GateId; state?: GateState; blank?: boolean; still: boolean; onGo: () => void }) {
  const t = useT();
  const [over, setOver] = useState(false);
  const won = blank ? 0 : letters(state);
  const red = !!state?.redBest;
  const name = t(blank ? "arena.moonless" : key(id));
  const top = Math.max(1, ...(state?.last ?? []).map((l) => l.score));
  return (
    <li className="hall-gate" data-blank={blank || undefined}>
      <button type="button" onClick={onGo} onPointerEnter={(e) => e.pointerType === "mouse" && setOver(true)} onPointerLeave={() => setOver(false)} onFocus={(e) => e.target.matches(":focus-visible") && setOver(true)} onBlur={() => setOver(false)}>
        <Arch id={id} won={won} red={red} blank={blank} live={over && !still} />
        <span className="hall-words">
          <span className="title hall-name">{name}</span>
          <span className="hall-short">{t(blank ? "arena.moonless.short" : key(`${id}.short`))}</span>
          {!blank && (
            <span className="hall-row">
              <b className="display-wide" data-none={won === null || undefined} aria-label={won === null ? t("arena.noRank") : t("arena.rank", { r: RANKS[won]! })}>
                {won === null ? "E" : RANKS[won]}
              </b>
              <span className="hall-figures">
                <span className="figure">{state?.best ? figures(state.best.score) : ""}</span>
                <span>{state?.best ? t("arena.plays", { n: state.plays }) : t("arena.noRank")}</span>
              </span>
              {state && state.last.length > 1 && (
                <svg viewBox="0 0 72 30" className="hall-last" aria-hidden="true">
                  {state.last.map((l, i) => (
                    <rect key={i} x={72 - (state.last.length - i) * 6} width="4" y={29 - (l.score / top) * 27} height={1 + (l.score / top) * 27} data-red={l.red || undefined} />
                  ))}
                </svg>
              )}
            </span>
          )}
          {!blank && redOpen(id, state?.best?.score) && (
            <span className="hall-red">
              <i aria-hidden="true" />
              {state?.redBest ? t("arena.bestRed", { n: figures(state.redBest.score) }) : t("arena.enterRed")}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
function Arch({ id, won, red, blank, live }: { id: GateId; won: number | null; red: boolean; blank?: boolean; live: boolean }) {
  const { life } = usePrefs();
  const keeper = useMemo(() => keeperOf(id, won, blank), [id, won, blank]);
  const hot = useRef(0);
  const [run, setRun] = useState(false);
  const moves = life !== 0;
  // It goes on turning for an instant once left, then stops for good.
  useEffect(() => {
    if (!moves) return setRun(false);
    if (live) return setRun(true);
    const h = setTimeout(() => setRun(false), 600);
    return () => clearTimeout(h);
  }, [live, moves]);
  const { ref, paint } = useTable((g, f) => {
    hot.current += ((live ? 1 : 0) - hot.current) * Math.min(1, f.dt * 7);
    if (f.dt) keeper?.step(f.dt, f.t, 0.35);
    drawPortal(g, f.w, f.h, { id, won, red, hot: hot.current, t: f.t, keeper, void: blank });
  }, run);
  useEffect(paint, [won, red, keeper]);
  return <canvas ref={ref} className="hall-arch" aria-hidden="true" />;
}

/* ── The gate of the day ── */

function Day({ state, onGo }: { state?: ArcadeState; onGo: (t: Trial) => void }) {
  const t = useT();
  if (!state) return <div className="hall-day paper" aria-busy="true" />;
  const trial = dailyOf(state.today);
  const { score, streak, days } = state.daily;
  const done = score !== null;
  return (
    <section className="hall-day paper" aria-label={t("arena.day")}>
      <div>
        <p className="hall-day-what">{t("arena.day")}</p>
        <h2 className="display">{t(key(trial.gate))}</h2>
        {trial.twist && <p className="hall-stamp title">{t(key(`twist.${trial.twist}`))}</p>}
      </div>
      <p className="voice">{done ? t("arena.day.done", { n: figures(score) }) : t("arena.day.none")}</p>
      <div className="hall-day-low">
        <button className={done ? "pill-line" : "pill-red"} onClick={() => onGo(trial)}>
          {t(done ? "arena.day.again" : "arena.day.go")}
        </button>
        <ol className="hall-days" aria-label={t("arena.day.log")}>
          {days.map((d, i) => (
            <li key={d.day} data-done={d.score !== null || undefined} data-now={i === days.length - 1 || undefined} title={`${d.day}, ${d.score === null ? t("arena.day.missed") : figures(d.score)}`}>
              <span className="sr-only">{`${d.day}, ${d.score === null ? t("arena.day.missed") : figures(d.score)}`}</span>
            </li>
          ))}
        </ol>
        {streak > 0 && <span className="title">{t("arena.day.streak", { n: streak })}</span>}
      </div>
    </section>
  );
}

/* ── The letter of all six ── */

function Whole({ state }: { state?: ArcadeState }) {
  const t = useT();
  if (!state) return <div className="hall-whole" aria-busy="true" />;
  const all = state.gates.map((g) => ({ id: g.id, n: letters(g) }));
  const open = all.filter((g) => g.n !== null);
  // A gate never opened counts for nothing: the letter is that of all six.
  const mean = all.reduce((n, g) => n + (g.n ?? -1) + 1, 0) / all.length;
  const rank = open.length ? RANKS[Math.max(0, Math.floor(mean + 1e-6) - 1)]! : null;
  return (
    <section className="hall-whole" aria-label={t("arena.whole")}>
      <b className="display-wide" data-none={!rank || undefined} role="img" aria-label={rank ? t("arena.rank", { r: rank }) : t("arena.noRank")}>
        {rank ?? "E"}
      </b>
      <div>
        <h2 className="title">{t("arena.whole")}</h2>
        <p>{!open.length ? t("arena.whole.none") : open.length < 6 ? t("arena.whole.left", { n: 6 - open.length }) : t("arena.whole.all")}</p>
        <p>{t("arena.shadow.how")}</p>
      </div>
    </section>
  );
}
