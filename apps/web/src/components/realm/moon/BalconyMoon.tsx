import { memo, useEffect, useLayoutEffect, useRef } from "react";
import { useLife } from "../alive";
import { whisper } from "../secrets/whisper";
import { translate } from "../../../i18n";
import { sparks } from "../air/touch";
import { Moon } from "./Moon";
import "./moon.css";

const TICKS = 96;
/** The way to the next level, over her like the path she takes: lit up to where one is. */
export const Path = memo(function Path({ r, level }: { r: number; level: number }) {
  const R = r + Math.max(9, r * 0.11);
  const box = R + 16;
  const from = -118;
  const done = Math.max(0, Math.min(1, level)) * (TICKS - 1);
  return (
    <svg className="moon-path" viewBox={`${-box} ${-box} ${box * 2} ${box * 2}`} style={{ width: box * 2, height: box * 2, left: r - box, top: r - box }}>
      {Array.from({ length: TICKS }, (_, i) => {
        const a = ((from + (i / (TICKS - 1)) * -from * 2) * Math.PI) / 180;
        const on = i <= done;
        const hand = on && i + 1 > done;
        const l = hand ? 15 : i % 12 === 0 ? 9 : 5;
        return <line key={i} x1={Math.sin(a) * R} y1={-Math.cos(a) * R} x2={Math.sin(a) * (R + l)} y2={-Math.cos(a) * (R + l)} className={hand ? "is-hand" : on ? "is-lit" : ""} />;
      })}
    </svg>
  );
});

/** The moon over the terrace, and what falls from her sky. She walks with the page: no jump from one place to the next. */
export function BalconyMoon({ r, x, y, level, blood, beat }: { r: number; x: number; y: number; level: number; blood: boolean; beat: number }) {
  const box = useRef<HTMLDivElement>(null);
  const was = useRef({ r, x, y });
  const life = useLife();
  useLayoutEffect(() => {
    const w = was.current;
    was.current = { r, x, y };
    if (!life || (w.r === r && w.x === x && w.y === y)) return;
    box.current?.animate([{ transform: `translate(${w.x - x}px, ${w.y - y}px) scale(${w.r / r})` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.3,.7,.2,1)" });
  }, [r, x, y, life]);
  return (
    <div ref={box} className="moon-stand">
      <Path r={r} level={level} />
      <Moon r={r} pad={[r * 0.75, r * 1.15, r * 0.5, r * 1.15]} clouds={1} blood={blood} grab />
      {life === 2 && beat > 0 && beat % 11 === 4 && <Falling key={beat} seed={beat} r={r} />}
    </div>
  );
}

/** A star that falls, once in a while. Quick hands may catch it. */
function Falling({ seed, r }: { seed: number; r: number }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const e = el.current!;
    const k = (n: number) => Math.abs(Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1;
    const [x, y] = [-r * (1.4 + k(1) * 2.2), -r * (0.55 + k(2) * 0.4)];
    const [dx, dy] = [230 + k(3) * 160, 74 + k(4) * 60];
    const tilt = (Math.atan2(dy, dx) * 180) / Math.PI;
    const run = e.animate(
      [
        { transform: `translate(${x}px, ${y}px) rotate(${tilt}deg) scaleX(.1)`, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: `translate(${x + dx * 0.8}px, ${y + dy * 0.8}px) rotate(${tilt}deg) scaleX(1)`, opacity: 1, offset: 0.75 },
        { transform: `translate(${x + dx}px, ${y + dy}px) rotate(${tilt}deg) scaleX(.2)`, opacity: 0 },
      ],
      { duration: 1250, easing: "cubic-bezier(.3,.1,.6,1)", fill: "both" },
    );
    const grab = (ev: PointerEvent) => {
      const b = e.getBoundingClientRect();
      if (run.playState !== "running" || ev.clientX < b.left - 34 || ev.clientX > b.right + 34 || ev.clientY < b.top - 34 || ev.clientY > b.bottom + 34) return;
      run.cancel();
      sparks(ev.clientX, ev.clientY, ["#F2EDE3", "#C4CEE8", "#F7D9A8"], 34);
      whisper(translate("sky.caught"));
    };
    addEventListener("pointerdown", grab, { capture: true });
    return () => (removeEventListener("pointerdown", grab, { capture: true }), run.cancel());
  }, [seed, r]);
  return <span ref={el} className="moon-falling" />;
}
