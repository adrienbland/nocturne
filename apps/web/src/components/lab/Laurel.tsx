import { useEffect, useRef, useState } from "react";
import { sparks } from "../realm/air/touch";
import { useStill } from "./api";

export interface Win {
  title: string;
  value: string;
  /** What it beats, when there was something to beat. */
  than?: string;
}

/** A record is beaten: a ring of brass closes on the glass, the figure is struck in it. Less than three seconds, any press ends it. */
export function Laurel({ win, onEnd }: { win: Win; onEnd: () => void }) {
  const still = useStill();
  const box = useRef<HTMLButtonElement>(null);
  const [out, setOut] = useState(false);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const hit = setTimeout(() => {
      const r = box.current?.getBoundingClientRect();
      if (r && !still) sparks(r.left + r.width / 2, r.top + r.height / 2, ["#f0ddb1", "#d7263d", "#f2ede3"], 26);
    }, 620);
    const a = setTimeout(() => setOut(true), 2500);
    const b = setTimeout(() => end.current(), 2850);
    return () => (clearTimeout(hit), clearTimeout(a), clearTimeout(b));
  }, [still]);
  return (
    <button ref={box} type="button" className="laurel" data-out={out || undefined} onClick={onEnd} role="status">
      <svg viewBox="-120 -120 240 240" aria-hidden="true">
        <circle r="112" className="laurel-ring" pathLength="100" />
        <circle r="101" className="laurel-marks" pathLength="360" />
        <circle r="93" className="laurel-plate" />
      </svg>
      <span className="laurel-words">
        <span className="block text-sm font-semibold">{win.title}</span>
        <span className="figure my-2 block text-[clamp(1.9rem,4vw,3rem)]">{win.value}</span>
        {win.than && <span className="block text-[13px] opacity-80">{win.than}</span>}
      </span>
    </button>
  );
}
