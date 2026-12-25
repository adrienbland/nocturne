import type { RpgRank } from "@nocturne/shared";
import { nf } from "../../../lib/intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { getPrefs } from "../../../lib/prefs";
import type { Dress, Hold } from "./engine";
import { facts } from "./facts";
import { CLOAKS, type CloakName } from "./folk";
import { HoldGlyph, RoomGlyph } from "./glyphs";
import type { Sky } from "./season";
import type { Citadel } from "./state";
import { room, ROOMS, type RoomId } from "./world";

/** What opens over the scene: the attire, the dial of the rooms, the ledger. */
const HOLDS: Hold[] = ["none", "lantern", "book", "staff", "raven"];

/** Closes on Escape and on a press outside; the keyboard goes back to where it was. */
function useLeave(close: () => void, take = true) {
  const box = useRef<HTMLDivElement>(null);
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (take) box.current?.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      shut.current();
    };
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !(e.target as Element).closest?.("[data-opens]") && shut.current();
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", out, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", out, true);
      if (take && (!document.activeElement || document.activeElement === document.body)) before?.focus?.({ preventScroll: true });
    };
  }, [take]);
  return box;
}

export function DressPlate({ dress, rank, onDress, onClose }: { dress: Dress; rank: RpgRank; onDress: (d: Dress) => void; onClose: () => void }) {
  const t = useT();
  const box = useLeave(onClose);
  return (
    <div ref={box} role="group" aria-label={t("sanctuary.dress")} className="sanct-plate absolute bottom-[4.4rem] right-3 z-[4] w-[min(20rem,calc(100%-1.5rem))] p-4 md:right-5">
      <Choice label={t("sanctuary.dress.cloak")}>
        {(Object.keys(CLOAKS) as CloakName[]).map((c, i) => (
          <button key={c} data-first={i === 0 || undefined} aria-pressed={dress.cloak === c} aria-label={t(`sanctuary.cloak.${c}`)} title={t(`sanctuary.cloak.${c}`)} onClick={() => onDress({ ...dress, cloak: c })} className="group grid size-11 place-items-center">
            <svg viewBox="0 0 24 30" className={`h-9 transition-transform duration-150 ease-night group-hover:-translate-y-0.5 ${dress.cloak === c ? "" : "opacity-60 group-hover:opacity-100"}`} aria-hidden="true">
              <path d="M12 2C7.500 2 6 6 6 9.500c0 2-3.500 7-4 17.500h20C21.500 16.500 18 11.500 18 9.500 18 6 16.500 2 12 2Z" fill={CLOAKS[c].fill} stroke={dress.cloak === c ? "#f2ede3" : CLOAKS[c].line} strokeWidth={dress.cloak === c ? 1.6 : 0.8} />
              <path d="M12 5.500c-2 0-3 2-3 4.200s1.200 3.800 3 3.800 3-1.600 3-3.800-1-4.200-3-4.200Z" fill="#0b0b0d" />
              <path d="M12 14v13M8.500 17 7 27M15.500 17 17 27" stroke={CLOAKS[c].shade} strokeWidth="1.300" fill="none" />
            </svg>
          </button>
        ))}
      </Choice>
      <Choice label={t("sanctuary.dress.hold")}>
        {HOLDS.map((h) => (
          <button key={h} aria-pressed={dress.hold === h} aria-label={t(`sanctuary.hold.${h}`)} title={t(`sanctuary.hold.${h}`)} onClick={() => onDress({ ...dress, hold: h })} className={`grid size-11 place-items-center rounded-full transition-colors ${dress.hold === h ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:text-ivory-50"}`}>
            <HoldGlyph id={h} />
          </button>
        ))}
      </Choice>
      <p className="mt-3 text-[13px] leading-snug text-ivory-400">{t("sanctuary.dress.rank", { rank: t(`rank.${rank}`) })}</p>
    </div>
  );
}
const Choice = ({ label, children }: { label: string; children: ReactNode }) => (
  <div role="group" aria-label={label} className="mb-2">
    <p className="text-[13px] text-ivory-400">{label}</p>
    <div className="-mx-1 mt-1 flex justify-between">{children}</div>
  </div>
);

/**
 * The dial: eleven rooms round a circle, the name of the chosen one in the middle. A mouse goes where
 * it presses; a finger chooses first, then presses the middle.
 */
export function Dial({ here, citadel, sky, onGo, onClose }: { here: RoomId; citadel: Citadel; sky: Sky; onGo: (id: RoomId) => void; onClose: () => void }) {
  const t = useT();
  const box = useLeave(onClose, false);
  const [at, setAt] = useState(here);
  const list = useRef(new Map<RoomId, HTMLButtonElement>());
  const i = ROOMS.findIndex((r) => r.id === at);
  useEffect(() => list.current.get(here)?.focus({ preventScroll: true }), []);
  const turn = (d: number) => {
    const next = ROOMS[(i + d + ROOMS.length) % ROOMS.length]!.id;
    setAt(next);
    list.current.get(next)?.focus({ preventScroll: true });
  };
  const angle = (k: number) => (k / ROOMS.length) * Math.PI * 2 - Math.PI / 2;
  const R = 41;
  return (
    <div className="absolute inset-0 z-[4] grid place-items-center bg-[radial-gradient(closest-side,rgb(8_8_10/.9)_40%,rgb(8_8_10/.62)_74%,rgb(8_8_10/.45))] animate-veil-in motion-reduce:animate-none">
      <div
        ref={box}
        role="menu"
        aria-label={t("sanctuary.rooms")}
        className="relative aspect-square w-[min(23rem,92%)]"
        onKeyDown={(e) => {
          // The dial covers the scene: Tab goes round it, like the arrows.
          const d = e.key === "ArrowRight" || e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey) ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "Tab" ? -1 : 0;
          if (d) (e.preventDefault(), e.stopPropagation(), turn(d));
        }}
      >
        <svg viewBox="-100 -100 200 200" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <circle r="99" fill="#101013" stroke="#f2ede3" strokeOpacity=".7" strokeWidth=".7" />
          <circle r="64" fill="none" stroke="#f2ede3" strokeOpacity=".28" strokeWidth=".5" />
          {Array.from({ length: 121 }, (_, k) => {
            const a = ((k / 121) * 360 - 90) * (Math.PI / 180);
            const long = k % 11 === 0;
            // Between two rooms the tick is long: the dial is cut in eleven.
            const mid = a + Math.PI / ROOMS.length;
            const [c, s] = [Math.cos(mid), Math.sin(mid)];
            return <path key={k} d={`M${c * 97} ${s * 97}L${c * (long ? 64 : 94)} ${s * (long ? 64 : 94)}`} stroke="#f2ede3" strokeOpacity={long ? 0.28 : 0.5} strokeWidth=".5" />;
          })}
          {/* the needle */}
          <g style={{ transform: `rotate(${(i / ROOMS.length) * 360}deg)` }} className="transition-transform duration-200 ease-night motion-reduce:transition-none">
            <path d="M0 -63 L4.500 -54 H-4.500 Z" fill="#d7263d" />
          </g>
        </svg>
        {ROOMS.map((r, k) => (
          <button
            key={r.id}
            ref={(el) => void (el ? list.current.set(r.id, el) : list.current.delete(r.id))}
            role="menuitem"
            tabIndex={r.id === at ? 0 : -1}
            aria-label={t(`sanctuary.room.${r.id}`)}
            onPointerEnter={(e) => e.pointerType === "mouse" && setAt(r.id)}
            onFocus={() => setAt(r.id)}
            onPointerUp={(e) => e.pointerType === "mouse" && onGo(r.id)}
            onClick={(e) => e.detail === 0 && onGo(r.id)}
            onPointerDown={() => setAt(r.id)}
            className={`absolute grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full outline-none transition-colors ${r.id === at ? "text-ivory-50" : citadel[r.id].state === "sealed" ? "text-ivory-600" : "text-ivory-400"}`}
            style={{ left: `${50 + Math.cos(angle(k)) * R}%`, top: `${50 + Math.sin(angle(k)) * R}%` }}
          >
            {r.id === at && <span className="absolute inset-1 rounded-full bg-ivory-100" aria-hidden="true" />}
            <RoomGlyph id={r.id} className={`relative size-6 ${r.id === at ? "text-ink-950" : ""}`} />
          </button>
        ))}
        <button onClick={() => onGo(at)} tabIndex={-1} className="absolute left-1/2 top-1/2 grid size-[56%] -translate-x-1/2 -translate-y-1/2 content-center justify-items-center rounded-full px-3 text-center">
          <span className="title text-balance text-[19px] leading-tight text-ivory-50">{t(`sanctuary.room.${at}`)}</span>
          <span className="mt-1.5 line-clamp-3 text-[12.5px] leading-snug text-ivory-400">{facts(citadel, at, sky, t)[0]}</span>
          <span className="kbd mt-2 max-md:hidden">{room(at).key}</span>
          <span className="mt-2 text-[13px] font-semibold text-ivory-100 md:hidden">{t("sanctuary.go")}</span>
        </button>
      </div>
    </div>
  );
}

/** The only place where amounts are said, and only while the book is open. */
export function Ledger({ s, onPage, onClose }: { s: Citadel["treasury"]; onPage: () => void; onClose: () => void }) {
  const t = useT();
  const box = useLeave(onClose);
  const euros = (c: number | null) => (c === null ? "–" : nf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Math.trunc(c / 100) || 0));
  const rows: [string, string][] = [
    [t("sanctuary.ledger.left"), euros(s.purse)],
    [t("sanctuary.ledger.day"), euros(s.perDay)],
    [t("sanctuary.ledger.days"), String(s.days ?? "–")],
  ];
  return (
    <div ref={box} role="group" aria-label={t("sanctuary.ledger")} className="sanct-page absolute bottom-4 left-1/2 z-[4] grid w-[min(35rem,calc(100%-1.5rem))] -translate-x-1/2 px-6 py-4 max-md:bottom-[4.4rem] sm:grid-cols-[1fr_1.15fr] sm:gap-x-12">
      <div className="flex flex-col justify-between">
        <p className="title text-[21px]">{t("sanctuary.ledger")}</p>
        <div className="flex gap-1 max-sm:order-last max-sm:col-span-full max-sm:mt-1">
          <button className="sanct-ink h-10 rounded-key px-4 text-sm font-semibold max-md:h-11" onClick={onPage}>
            {t("sanctuary.ledger.page")}
          </button>
          <button data-first className="h-10 rounded-key px-3 text-sm font-semibold underline-offset-4 hover:underline max-md:h-11" onClick={onClose}>
            {t("sanctuary.ledger.shut")}
          </button>
        </div>
      </div>
      <dl className="max-sm:order-first max-sm:mb-3">
        {rows.map(([k, v]) => (
          <div key={k} className="sanct-rule flex items-baseline justify-between gap-4 py-[0.32rem]">
            <dt className="text-[14px]">{k}</dt>
            <dd className="figure text-[25px] leading-none">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
