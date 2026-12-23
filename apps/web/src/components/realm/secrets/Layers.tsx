import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { life } from "../alive";
import { blow } from "./play";
import { useWhisper } from "./whisper";

/** What the house says, at the foot of the window: read aloud, never in the way of a click. */
export function Whisper() {
  const said = useWhisper();
  return (
    <div className="whisper-place" data-high={said?.high || undefined} role="status">
      {said && (
        <p key={said.id} className="whisper night">
          <span className="voice">{said.text}</span>
          {said.by && <cite>{said.by}</cite>}
        </p>
      )}
    </div>
  );
}

/** Dark everywhere but around the pointer, the finger, or what the keyboard is on. The page works as usual. */
export function Candle() {
  const t = useT();
  const light = useRef<HTMLDivElement>(null);
  const flame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const at = (x: number, y: number) => {
      light.current!.style.transform = `translate3d(${x}px,${y}px,0)`;
      flame.current!.style.transform = `translate3d(${x}px,${y}px,0)`;
    };
    at(innerWidth / 2, innerHeight * 0.4);
    const move = (e: PointerEvent) => at(e.clientX, e.clientY);
    const focus = (e: FocusEvent) => {
      const el = e.target as Element;
      if (!el.matches?.(":focus-visible")) return;
      const r = el.getBoundingClientRect();
      if (r.width) at(r.left + Math.min(r.width / 2, 200), r.top + r.height / 2);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", move, { passive: true });
    document.addEventListener("focusin", focus);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      document.removeEventListener("focusin", focus);
    };
  }, []);
  return (
    <div className="candle night">
      <div ref={light} className="candle-at" aria-hidden="true">
        <div className="candle-dark" />
      </div>
      <div ref={flame} className="candle-at candle-stick" aria-hidden="true">
        <svg viewBox="0 0 40 92">
          <path className="wax" d="M12 40C12 37 28 37 28 40L28.6 58C29 61 31 61 31 64C31 67 28.8 67 28.8 64V92H11.4V52C11.4 49 9 50 9 47C9 44 12 45 12 40Z" />
          <path className="cut" d="M15 46V90M18 43V90M21 43V90M24 44V90M26.5 50V90" />
          <path className="rim" d="M12 40C12 37 28 37 28 40C28 43 12 43 12 40ZM20 40V33" />
          <g className="flame">
            <path className="out" d="M20 4C24 13 28 19 28 26C28 32 24.5 36 20 36C15.5 36 12 32 12 26C12 19 17 14 20 4Z" />
            <path className="in" d="M20 18C22 23 24 25.5 24 29C24 32.5 22.3 34.5 20 34.500C17.7 34.5 16 32.5 16 29C16 25.5 18.5 23 20 18Z" />
          </g>
        </svg>
      </div>
      <button className="pill-line candle-out" onClick={blow}>
        {t("say.blow")}
      </button>
    </div>
  );
}

/** Two lids close over the window. Any movement opens them again. */
export function Coffin({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const [opening, setOpening] = useState(false);
  const done = useRef(onOpen);
  done.current = onOpen;
  useEffect(() => {
    const still = life() === 0;
    let from: [number, number] | null = null;
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    const open = () => {
      if (over) return;
      over = true;
      setOpening(true);
      timer = setTimeout(() => done.current(), still ? 0 : 520);
    };
    const move = (e: PointerEvent) => {
      from ??= [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) open();
    };
    const key = (e: Event) => (e.preventDefault(), e.stopImmediatePropagation(), open());
    // The hand that closed it is still moving: it listens once shut.
    const start = setTimeout(
      () => {
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerdown", open);
        window.addEventListener("wheel", open, { passive: true });
      },
      still ? 300 : 900,
    );
    // The keyboard always answers.
    window.addEventListener("keydown", key, true);
    return () => {
      clearTimeout(start);
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", open);
      window.removeEventListener("wheel", open);
      window.removeEventListener("keydown", key, true);
    };
  }, []);
  return (
    <div className="coffin night" data-opening={opening || undefined}>
      {["left", "right"].map((side) => (
        <div key={side} className={`coffin-lid is-${side}`} aria-hidden="true">
          <svg width="100%" height="100%">
            <defs>
              {/* The inside is padded: diamonds, a button at each crossing. */}
              <pattern id={`tuft-${side}`} width="84" height="124" patternUnits="userSpaceOnUse" patternTransform="scale(1.25)">
                <path className="silk" d="M42 0Q50 26 84 62Q50 98 42 124Q34 98 0 62Q34 26 42 0Z" />
                <path className="fold" d="M42 0Q50 26 84 62Q50 98 42 124Q34 98 0 62Q34 26 42 0Z" />
                {/* Each cushion takes the light on one side. */}
                <path className="sheen" d="M39 18Q31 40 10 61M39 28Q31 46 17 62M39 38Q33 52 24 63M39 48Q35 57 31 63M81 84Q74 102 56 122M82 94Q76 108 65 122M82 104Q78 113 73 121" />
                <path className="sheen is-low" d="M46 104Q54 84 72 65M46 94Q53 80 65 65M46 84Q51 75 58 66M2 40Q8 22 24 4M2 30Q7 17 16 5" />
                <g className="button">
                  <circle cx="42" cy="0" r="3.6" />
                  <circle cx="42" cy="124" r="3.6" />
                  <circle cx="0" cy="62" r="3.6" />
                  <circle cx="84" cy="62" r="3.6" />
                </g>
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#tuft-${side})`} />
          </svg>
        </div>
      ))}
      <p className="coffin-hush voice" role="status">
        {t("say.coffin")}
      </p>
    </div>
  );
}
