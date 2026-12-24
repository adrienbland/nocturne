import type { CSSProperties, ReactNode } from "react";
import { Drawing } from "../Drawing";
import { drawBehind, drawGrate, drawWall, GATE_BOX, GRATE_BOX } from "./gate";
import { BODY_BOX, drawBody, drawFlap, drawRoom, drawSeal, ENVELOPE, FLAP_BOX, ROOM_BOX, SEAL_BOX } from "./letter";
import "./porch.css";

const put = ([x, y, w, h]: readonly [number, number, number, number]): CSSProperties => ({ left: `${x / 16}%`, top: `${y / 9}%`, width: `${w / 16}%`, height: `${h / 9}%` });

/** The gate of the citadel: shut and dark, waking, or open on a lit court with as many guests as there are players. */
export function Gate({ state, players, children }: { state: "shut" | "waking" | "open"; players: number; children: ReactNode }) {
  return (
    <main className="porch">
      <div className="porch-scene" aria-hidden="true">
        <Drawing id={`behind-${state === "open"}-${players}`} box={GATE_BOX} draw={(g) => drawBehind(g, state === "open", players)} />
        <div className="porch-hole" style={put(GRATE_BOX)}>
          <div className="porch-grate" style={{ transform: `translateY(${state === "open" ? -90 : state === "waking" ? -26 : 0}%)` }}>
            <Drawing id="grate" box={GRATE_BOX} draw={drawGrate} />
          </div>
        </div>
        <Drawing id={`wall-${state}`} box={GATE_BOX} draw={(g) => drawWall(g, state)} />
      </div>
      <div className="porch-words">{children}</div>
    </main>
  );
}

/** A sealed letter on a table; the seal breaks and the flap opens, or there is nothing left but ashes. */
export function Letter({ state, children }: { state: "sealed" | "busy" | "open" | "gone" | "badKey"; children: ReactNode }) {
  const room = state === "gone" || state === "badKey" ? state : "here";
  return (
    <main className="porch">
      <div className="porch-scene" style={{ "--at": "-70%" } as CSSProperties} aria-hidden="true">
        <Drawing id={`room-${room}`} box={ROOM_BOX} draw={(g) => drawRoom(g, room)} />
        {state !== "gone" && (
          <div className="porch-letter" style={put(ENVELOPE)} data-open={state === "open" || undefined} data-busy={state === "busy" || undefined}>
            <Drawing id="body" box={BODY_BOX} draw={drawBody} />
            <div className="porch-flap">
              <Drawing id="flap" box={FLAP_BOX} draw={drawFlap} />
            </div>
            {([-1, 1] as const).map((s) => (
              <div key={s} className="porch-half">
                <Drawing id={`seal-${s}`} box={SEAL_BOX} draw={(g) => drawSeal(g, s)} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="porch-words">{children}</div>
    </main>
  );
}
