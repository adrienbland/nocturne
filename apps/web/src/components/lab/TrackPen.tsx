import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useT, type MessageKey } from "../../i18n";
import { trackFromStroke } from "./sim/track";
import type { CanvasHandle } from "./SimCanvas";

/** Over the picture: one stroke of the pen becomes a road. */
export function TrackPen({ handle, onCancel, onDone }: { handle: RefObject<CanvasHandle | null>; onCancel: () => void; onDone: (stroke: [number, number][]) => void }) {
  const t = useT();
  const [pts, setPts] = useState<[number, number][]>([]);
  const [error, setError] = useState<string>("");
  const on = useRef(false);
  const at = (e: ReactPointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const end = () => {
    if (!on.current) return;
    on.current = false;
    const stroke = pts.map(([x, y]) => handle.current!.drawer!.world(x, y));
    const r = trackFromStroke(stroke);
    if ("problem" in r) return (setError(t(`lab.track.${r.problem}` as MessageKey)), setPts([]));
    onDone(stroke);
  };
  return (
    <div
      className="absolute inset-0 cursor-crosshair touch-none bg-ink-950/80"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        on.current = true;
        setError("");
        setPts([at(e)]);
      }}
      onPointerMove={(e) => {
        if (!on.current) return;
        const p = at(e);
        setPts((l) => (l.length && Math.hypot(p[0] - l.at(-1)![0], p[1] - l.at(-1)![1]) < 4 ? l : [...l, p]));
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#3F3F46" strokeWidth="38" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#F2EDE3" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {pts.length > 8 && <line x1={pts[0]![0]} y1={pts[0]![1]} x2={pts.at(-1)![0]} y2={pts.at(-1)![1]} stroke="#D7263D" strokeWidth="2" strokeDasharray="4 7" />}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className={`voice text-[17px] ${error ? "text-crimson-300" : "text-ivory-100"}`} role="status">
          {error || (pts.length ? "" : t("lab.track.help"))}
        </p>
        <button className="pill-line pointer-events-auto bg-ink-950" onClick={onCancel}>
          {t("lab.track.cancel")}
        </button>
      </div>
    </div>
  );
}
