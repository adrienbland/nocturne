import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { useBadges } from "../../../lib/badges";
import { sound } from "../../../lib/sound";
import { Dot } from "../../Dot";
import { Icon } from "../../Icon";
import { NAV, SPACES } from "../../nav";
import type { Engine } from "../../realm/sanctuary/engine";
import { calls, facts, shut } from "../../realm/sanctuary/facts";
import { RoomGlyph } from "../../realm/sanctuary/glyphs";
import { skyOf } from "../../realm/sanctuary/season";
import type { Citadel } from "../../realm/sanctuary/state";
import { ROOMS as CELLS, type RoomId } from "../../realm/sanctuary/world";
import { RoomOf, ROOMS as SCENES } from "../../rooms";
import { RoomFrame } from "../../rooms/Room";
import { SectionTitle } from "../../ui";
import { Drawing } from "../Drawing";
import { plan, PLAN_BOX } from "./plan";
import "./plan.css";

/** The pages behind each door. One that does not exist is simply not there. */
const PAGES: Record<RoomId, string[]> = {
  hall: ["/", "/timeline", "/contracts", "/deadlines"],
  library: ["/courses", "/exams", "/revision"],
  forge: ["/projects", "/git", "/github", "/code", "/journal"],
  tower: ["/server", "/server/containers", "/server/services", "/server/games", "/server/automations", "/lights", "/server/log"],
  treasury: ["/budget", "/budget/operations", "/budget/envelopes", "/budget/recurring", "/budget/sort", "/budget/savings", "/budget/reports", "/budget/year", "/budget/forecast", "/budget/shared", "/budget/accounts"],
  garden: ["/habits"],
  laboratory: ["/simulations", "/models"],
  scriptorium: ["/languages", "/typing"],
  crypt: ["/grimoire", "/bosses", "/relics", "/games"],
  roof: ["/constellation"],
  dungeon: ["/server/network", "/server/access"],
};
const [X, Y, W, H] = PLAN_BOX;
const place = (x0: number, y0: number, x1: number, y1: number): CSSProperties => ({ left: `${((x0 - X) / W) * 100}%`, top: `${((y0 - Y) / H) * 100}%`, width: `${((x1 - x0) / W) * 100}%`, height: `${((y1 - y0) / H) * 100}%` });

/** The real room of the space, opened in a window: the one its pages have, with its things and their state. */
function Window({ path, name }: { path: string; name: string }) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Drawn only once one has come down to it.
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => e!.isIntersecting && (setNear(true), o.disconnect()), { rootMargin: "120px" });
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const space = SPACES.find((s) => s.items.some((i) => i.path === path));
  const spot = space && SCENES[space.id]?.spots[path];
  if (!spot) return <div ref={box} hidden />;
  return (
    <div ref={box} className="plan-window">
      {near && (
        <RoomFrame spot={{ ...spot, h: "full" }} name={name} fold={null} page={null}>
          <RoomOf space={space.id} />
        </RoomFrame>
      )}
    </div>
  );
}

/** The plan of the citadel: every room, its state, the window on the real one, and two ways in. */
export function Plan({ citadel, engine, here, onGo }: { citadel: Citadel; engine: MutableRefObject<Engine | null>; here: RoomId | null; onGo: ((id: RoomId) => void) | null }) {
  const t = useT();
  const { nav } = useBadges(t as never);
  const sky = engine.current?.sky ?? skyOf(new Date());
  const [picked, setPicked] = useState<RoomId | null>(null);
  const at = picked ?? here ?? "hall";
  const cell = CELLS.find((r) => r.id === at)!;
  const off = shut(citadel, at);
  const list = facts(citadel, at, sky, t).filter(Boolean);
  const name = t(`sanctuary.room.${at}`);
  const rail = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = rail.current!;
    if (r.scrollWidth <= r.clientWidth) return;
    r.scrollTo({ left: (((cell.x0 + cell.x1) / 2 - X) / W) * r.scrollWidth - r.clientWidth / 2, behavior: "smooth" });
  }, [cell]);
  const stand = here && CELLS.find((r) => r.id === here);

  return (
    <section aria-labelledby="sanct-rooms" className="pt-4">
      <SectionTitle>
        <span id="sanct-rooms">{t("plan.title")}</span>
      </SectionTitle>
      <p className="-mt-2 mb-5 max-w-[60ch] text-[15px] text-ivory-400">{t("plan.lead")}</p>
      <div ref={rail} className="plan-rail">
        <div className="plan-sheet">
          <Drawing id="plan" box={PLAN_BOX} draw={plan} />
          {CELLS.map((r) => (
            <button
              key={r.id}
              type="button"
              className="plan-cell"
              data-room={r.id}
              data-off={shut(citadel, r.id) || undefined}
              aria-pressed={at === r.id}
              style={place(r.x0, r.y0, r.x1, r.y1)}
              onClick={() => {
                sound.play("stone");
                setPicked(r.id);
                const b = board.current!.getBoundingClientRect();
                if (b.top > innerHeight - 160) board.current!.scrollIntoView({ behavior: engine.current?.life === 0 ? "auto" : "smooth", block: "center" });
              }}
              onDoubleClick={() => onGo?.(r.id)}
            >
              <span className="plan-name">
                {t(`sanctuary.room.${r.id}`)}
                {calls(citadel, r.id) && <span className="plan-call" title={facts(citadel, r.id, sky, t)[0]} />}
              </span>
            </button>
          ))}
          {stand && (
            <span className="plan-you" style={{ left: `${((stand.x0 + (stand.x1 - stand.x0) * 0.16 - X) / W) * 100}%`, top: `${((stand.y1 - Y) / H) * 100}%` }}>
              <svg viewBox="0 0 40 62" aria-hidden="true">
                <path d="M20 2C30 2 33 13 31 21C36 32 38 46 39 60H1C2 46 4 32 9 21C7 13 10 2 20 2Z" fill="#d7263d" stroke="#0a0a0c" strokeWidth="2.500" />
                <path d="M20 8C26 8 27 16 25 21C22 24 18 24 15 21C13 16 14 8 20 8Z" fill="#0a0a0c" />
                <path d="M20 26V58M12 30C9 40 8 50 7 58" stroke="#7c1628" strokeWidth="2.500" fill="none" />
              </svg>
              <span className="sr-only">{t("plan.here", { room: t(`sanctuary.room.${stand.id}`) })}</span>
            </span>
          )}
        </div>
      </div>

      <div ref={board} className="plan-board" key={at}>
        <Window path={cell.path} name={name} />
        <div className="grid gap-x-12 gap-y-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          <div>
            <h3 className="flex items-center gap-3">
              <RoomGlyph id={at} className="size-8 text-crimson-400" />
              <span className="display text-[clamp(1.6rem,3vw,2.3rem)] !leading-[1.05]">{name}</span>
            </h3>
            <ul className={`mt-4 space-y-1.5 text-[15.5px] leading-snug ${off ? "text-ivory-400" : "text-ivory-100"}`} aria-live="polite">
              {list.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href={cell.path} className="pill-red">
                {t("plan.enter")}
              </Link>
              {onGo && at !== here && (
                <button type="button" className="pill-line" onClick={() => (setPicked(null), onGo(at))}>
                  {t("plan.walk")}
                </button>
              )}
            </div>
          </div>
          <ul className="plan-doors" aria-label={t("plan.doors", { room: name })}>
            {PAGES[at].map((p) => {
              const n = NAV.find((i) => i.path === p);
              return (
                n && (
                  <li key={p}>
                    <Link href={p}>
                      <span className="plan-leaf">
                        <Icon name={n.icon} className="size-6" />
                        <Dot badge={nav[p]} />
                      </span>
                      <span>{t(n.label)}</span>
                    </Link>
                  </li>
                )
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
