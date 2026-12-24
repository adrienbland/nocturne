import type { ReactNode, RefObject } from "react";
import { useT } from "../../i18n";
import { calm } from "./api";
import { BrassKey, Lever } from "./Desk";
import { Laurel, type Win } from "./Laurel";
import "./lab.css";
import { useW } from "./words";

/** The glass on a place, its desk under it, its settings beside it: the same station for the nine worlds and the eight systems. */
export function Station({
  box,
  full,
  cinema = false,
  aspect,
  side,
  open,
  win,
  onWin,
  view,
  desk,
}: {
  box: RefObject<HTMLDivElement | null>;
  full: boolean;
  cinema?: boolean;
  aspect: string;
  side: ReactNode;
  open: boolean;
  win?: Win | null;
  onWin?: () => void;
  view: ReactNode;
  desk: ReactNode;
}) {
  const beside = open && !full;
  return (
    <div ref={box} className="sim night" data-full={full || undefined} data-cinema={cinema || undefined} data-side={open || undefined}>
      <div className={`sim-view lab-stage ${full || beside ? "" : `${aspect} max-h-[72vh]`}`} data-tall={beside || undefined}>
        {view}
        {win && <Laurel win={win} onEnd={() => onWin?.()} />}
      </div>
      <div className="sim-side" data-open={open || undefined}>
        <div className="sim-side-in">{side}</div>
      </div>
      <div className="sim-desk">{desk}</div>
    </div>
  );
}

/** Play, one step, start again, how fast. */
export function Drive({ playing, onPlay, onStep, onAgain, again, speed, speeds, onSpeed, children }: { playing: boolean; onPlay: () => void; onStep: () => void; onAgain?: () => void; again: string; speed: number; speeds: readonly number[]; onSpeed: (s: number) => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="sim-keys">
      <BrassKey big icon={playing ? "pause" : "play"} label={t(playing ? "lab.pause" : "lab.play")} onClick={onPlay} />
      <BrassKey icon="step" label={t("lab.step")} onClick={onStep} />
      {onAgain && <BrassKey icon="zero" label={again} onClick={onAgain} />}
      <Lever value={speed} options={speeds} onChange={onSpeed} />
      {children}
    </div>
  );
}
/** Under 1180 px the settings unfold below the desk, often out of sight: the page goes to them. */
function bring(from: HTMLElement) {
  const side = from.closest(".sim:not([data-full])")?.querySelector(".sim-side");
  if (side && matchMedia("(max-width: 1179px)").matches) setTimeout(() => side.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }), 120);
}

/** The settings and the whole screen: always at the right end of the desk. */
export function Reach({ open, onOpen, full, onFull }: { open: boolean; onOpen: () => void; full: boolean; onFull: () => void }) {
  const t = useT();
  const { w } = useW();
  return (
    <>
      <button type="button" className={open ? "pill-ivory" : "pill-line"} aria-expanded={open} onClick={(e) => (onOpen(), open || bring(e.currentTarget))}>
        {w("desk.settings")}
      </button>
      <BrassKey icon={full ? "small" : "full"} label={t(full ? "lab.fullExit" : "lab.full")} onClick={onFull} />
    </>
  );
}
