import type { LabWorld } from "@nocturne/shared";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RP } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { WorldSign } from "../rooms/signs";
import { useRecords, useStill } from "./api";
import { lapse, scoreText } from "./Brains";
import { champion } from "./brains";
import { useNear } from "./near";
import { lastRun } from "./session";
import { SimCanvas } from "./SimCanvas";
import { isWorld, type WorldId } from "./sim/core";
import { LocalSource } from "./source";
import { useW } from "./words";

/** The nine worlds in their order on the ring, and the seconds already played when one enters the lens. */
const RING: { world: WorldId; skip: number }[] = [
  { world: "circuit", skip: 7 },
  { world: "village", skip: 18 },
  { world: "football", skip: 4 },
  { world: "cachecache", skip: 9 },
  { world: "marcheurs", skip: 6 },
  { world: "labyrinthe", skip: 3 },
  { world: "chasse", skip: 5 },
  { world: "equilibre", skip: 2 },
  { world: "ecosysteme", skip: 8 },
];
/** How much closer the lens looks at the wide places: it is round, they are not. */
const ZOOM: Partial<Record<WorldId, number>> = { circuit: 1.12, football: 1.3, cachecache: 1.36, labyrinthe: 1.42, chasse: 1.45, ecosysteme: 1.2 };
const N = RING.length;
const STEP = 360 / N;
const mod = (n: number) => ((n % N) + N) % N;
const KEPT = "nocturne.lab.world";
const start = () => {
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(KEPT);
  } catch {
    /* no storage: the first of the ring */
  }
  return Math.max(0, RING.findIndex((r) => r.world === (kept ?? lastRun()?.place)));
};

/** A trained agent at work in the lens: it opens like an iris on each new world. */
function Lens({ at, near, label }: { at: number; near: boolean; label: string }) {
  const still = useStill();
  const kept = useRef(new Map<WorldId, LocalSource>());
  const [seen, setSeen] = useState<{ world: WorldId; source: LocalSource } | null>(null);
  const { world, skip } = RING[at]!;
  useEffect(() => {
    let on = true;
    const have = kept.current.get(world);
    if (have) return setSeen({ world, source: have });
    // While the ring still turns, nothing is computed.
    const wait = setTimeout(
      () =>
        void champion(world).then(async (brain) => {
          if (!on) return;
          const source = new LocalSource(world, { seed: 7, brain, replay: true });
          if (!(await source.ahead(skip, () => on))) return;
          kept.current.set(world, source);
          setSeen({ world, source });
        }),
      kept.current.size ? 260 : 0,
    );
    return () => ((on = false), clearTimeout(wait));
  }, [world, skip]);
  const open = seen?.world === world;
  return (
    <span className="orr-glass">
      <span className="orr-iris" data-open={open || undefined}>
        {seen && (
          <span key={seen.world} className="orr-view" style={{ "--z": ZOOM[seen.world] ?? 1 } as CSSProperties}>
            <SimCanvas world={seen.world} source={seen.source} mini still={still || !near || !open} label={label} />
          </span>
        )}
      </span>
      <span className="orr-shine" />
    </span>
  );
}

/**
 * The orrery: one world in the lens, the eight others in small globes on the ring around it.
 * A globe pressed, the ring pulled or an arrow key bring another one to the front.
 */
export function Orrery() {
  const t = useT();
  const { w, any } = useW();
  const best = useRecords().data?.best;
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box);
  // How far the ring has turned, in worlds: it never jumps back, 9 is the same place as 0.
  const [turn, setTurn] = useState(start);
  const [pull, setPull] = useState<number | null>(null);
  const from = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const at = mod(turn);
  const world = RING[at]!.world;
  const name = (id: LabWorld) => t(`lab.w.${id}` as MessageKey);
  const last = lastRun();

  const go = (to: number) => {
    setTurn(to);
    try {
      sessionStorage.setItem(KEPT, RING[mod(to)]!.world);
    } catch {
      /* the choice only lasts for this visit anyway */
    }
  };
  const down = (e: RP<HTMLDivElement>) => {
    if (e.button || e.pointerType === "touch") return;
    from.current = { x: e.clientX, id: e.pointerId, moved: false };
  };
  const move = (e: RP<HTMLDivElement>) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x;
    if (!f.moved && Math.abs(dx) < 6) return;
    if (!f.moved) ((f.moved = true), e.currentTarget.setPointerCapture(e.pointerId));
    setPull(-dx / 120);
  };
  const up = () => {
    if (from.current?.moved) go(Math.round(turn + (pull ?? 0)));
    setPull(null);
    // The click that ends a pull is not a choice.
    setTimeout(() => (from.current = null), 0);
  };
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) (e.preventDefault(), go(turn + d));
  };
  const record = best?.find((b) => b.world === world);

  return (
    <section ref={box} className="orr night" data-near={near || undefined} aria-label={w("minds.title")} onKeyDown={keys}>
      <div
        className="orr-stage"
        data-pull={pull !== null || undefined}
        style={{ "--turn": `${(turn + (pull ?? 0)) * STEP}deg` } as CSSProperties}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => from.current?.moved && (e.preventDefault(), e.stopPropagation())}
        onDragStart={(e) => e.preventDefault()}
      >
        <svg className="orr-brass" viewBox="-400 -290 800 580" aria-hidden="true">
          <defs>
            <linearGradient id="orr-b" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e2cd9f" />
              <stop offset=".5" stopColor="#8d6d2c" />
              <stop offset="1" stopColor="#d3b67c" />
            </linearGradient>
          </defs>
          <ellipse rx="330" ry="215" stroke="url(#orr-b)" strokeWidth="2.500" />
          <ellipse rx="342" ry="226" stroke="#a58a5c" strokeWidth="1" opacity=".5" />
          <ellipse className="orr-ticks" rx="336" ry="220.500" pathLength="360" strokeDasharray=".5 4.5" stroke="#e2cd9f" strokeWidth="9" opacity=".55" />
          <path d="M-330 0H-206M206 0h124M0-215v18M0 215v-18" stroke="url(#orr-b)" strokeWidth="3" />
          <path d="M-14 226h28l10 40h-48Z" fill="#8d6d2c" stroke="#e2cd9f" strokeWidth="1.500" />
        </svg>
        <Link href={`/simulations/${world}`} className="orr-lens lab-lens" aria-label={t("lab.open", { name: name(world) })}>
          <Lens at={at} near={near && pull === null} label={t("lab.canvas", { name: name(world) })} />
        </Link>
        <ul className="orr-ring">
          {RING.map((r, i) => {
            // Its place counted from the lens, the short way round: -4 to 4.
            const k = mod(i - at + 4) - 4;
            return (
              <li key={r.world} style={{ "--k": `${90 - i * STEP}deg` } as CSSProperties} data-in={k === 0 || undefined} data-up={Math.abs(k) > 2 || undefined}>
                <button type="button" onClick={() => go(turn + k)} aria-pressed={k === 0} tabIndex={k === 0 ? -1 : 0} aria-label={name(r.world)}>
                  <span className="orr-globe">
                    <WorldSign world={r.world} />
                  </span>
                  <span className="orr-name" aria-hidden="true">
                    {name(r.world)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="orr-say">
        <div key={world} className="orr-text" aria-live="polite">
          <p className="text-sm text-[#9fb8e6]">{t(`lab.by.${world}` as MessageKey)}</p>
          <h2 className="title mt-2 text-[clamp(1.9rem,3.1vw,2.9rem)] leading-[1.02] text-ivory-50">{name(world)}</h2>
          <p className="voice mt-3.5 max-w-[34ch] text-[1.08rem] text-ivory-200">{t(`lab.lead.${world}` as MessageKey)}</p>
          <p className="mt-4 text-sm text-ivory-400">{record ? t("lab.record.yours", { s: scoreText(world, record.score) }) : w("orr.none")}</p>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href={`/simulations/${world}`} className="pill-red h-11 px-6 text-[15px]">
            {w("orr.enter")}
          </Link>
          <span className="flex gap-1.5">
            <button type="button" className="orr-key" onClick={() => go(turn - 1)} aria-label={w("orr.prev")}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.500 4 6.500 10l6 6" />
              </svg>
            </button>
            <button type="button" className="orr-key" onClick={() => go(turn + 1)} aria-label={w("orr.next")}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="m7.500 4 6 6-6 6" />
              </svg>
            </button>
          </span>
        </div>
        {last && (
          <Link href={`/simulations/${last.place}?partie=${encodeURIComponent(last.code)}&suite=1`} className="orr-last">
            <span className="orr-hourglass" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-ivory-100">{w("orr.last")}</span>
              <span className="block truncate text-[13px] text-ivory-400">
                {isWorld(last.place) ? `${name(last.place)}, ${t(lapse(last.place), { n: last.reached })}` : `${any(`${last.place}.name`)}, ${last.reached} s`}
              </span>
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}
