import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n";
import { calmMotion } from "../../lib/transition";
import "./ceremony.css";

/** Two moments of the library: the day's candle lit, a book bound. Under three seconds, once, skipped by any key or press. */
export type Rite = { kind: "candle"; streak: number } | { kind: "book"; title: string; number: string };

export function Ceremony({ rite, onEnd }: { rite: Rite; onEnd: () => void }) {
  const t = useT();
  const end = useRef(onEnd);
  end.current = onEnd;
  const [going, setGoing] = useState(false);
  useEffect(() => {
    const away = window.setTimeout(() => setGoing(true), calmMotion() ? 1700 : 2500);
    const off = window.setTimeout(() => end.current(), calmMotion() ? 1800 : 2800);
    const skip = (e: Event) => {
      if (e instanceof KeyboardEvent && (e.key === "Shift" || e.key === "Control")) return;
      e.stopPropagation();
      e.preventDefault();
      end.current();
    };
    window.addEventListener("keydown", skip, true);
    window.addEventListener("pointerdown", skip, true);
    return () => (clearTimeout(away), clearTimeout(off), window.removeEventListener("keydown", skip, true), window.removeEventListener("pointerdown", skip, true));
  }, []);
  const flames = rite.kind === "candle" ? Math.min(7, Math.max(1, rite.streak)) : 0;
  return createPortal(
    <div className="rite night" data-going={going || undefined} role="status">
      {rite.kind === "candle" ? (
        <>
          <div className="rite-row" aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <span key={i} className="rite-candle" data-lit={i < flames || undefined} style={{ "--i": i, "--h": `${7.5 - Math.abs(i - 3) * 1.1}rem` } as CSSProperties}>
                <i />
              </span>
            ))}
          </div>
          <p className="display text-center text-[clamp(2.2rem,6vw,4.4rem)] !leading-none">{t("rite.goal")}</p>
          <p className="voice text-center text-xl text-ivory-300">{t(rite.streak === 1 ? "rite.streak1" : "rite.streakN", { n: rite.streak })}</p>
        </>
      ) : (
        <>
          <div className="rite-book" aria-hidden="true">
            <span className="rite-etched figure">{rite.number}</span>
            <span className="rite-cast figure">{rite.number}</span>
          </div>
          <p className="display text-center text-[clamp(1.9rem,5vw,3.6rem)] !leading-none">{t("rite.bound")}</p>
          <p className="voice max-w-[40ch] text-center text-xl text-ivory-300">{rite.title}</p>
        </>
      )}
    </div>,
    document.body,
  );
}
