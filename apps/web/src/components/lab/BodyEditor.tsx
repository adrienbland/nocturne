import { useRef, useState, type PointerEvent } from "react";
import { useT, type MessageKey } from "../../i18n";
import { Dialog, Segmented } from "../ui";
import { bodyProblem, LIMITS, type Body } from "./sim/body";

type Tool = "point" | "bone" | "muscle" | "head" | "erase";
const TOOLS: Tool[] = ["point", "bone", "muscle", "head", "erase"];
const W = 400; // 4 metres
const H = 280;
const GROUND = 262;
const toX = (x: number) => W / 2 + x * 100;
const toY = (y: number) => GROUND - y * 100;

/** A workbench: points, bones, muscles, and which point carries the head. */
export function BodyEditor({ body, onClose, onDone }: { body: Body; onClose: () => void; onDone: (b: Body) => void }) {
  const t = useT();
  const [b, setB] = useState<Body>(body);
  const [tool, setTool] = useState<Tool>("point");
  const [drag, setDrag] = useState<{ from: number; x: number; y: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const problem = bodyProblem(b);

  const where = (e: PointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const hit = (x: number, y: number, r = 17) => {
    let best = -1;
    let d = r * r;
    b.nodes.forEach(([nx, ny], i) => {
      const q = (toX(nx) - x) ** 2 + (toY(ny) - y) ** 2;
      if (q < d) ((d = q), (best = i));
    });
    return best;
  };
  const hitLink = (list: [number, number][], x: number, y: number) =>
    list.findIndex(([p, q]) => {
      const [ax, ay, bx, by] = [toX(b.nodes[p]![0]), toY(b.nodes[p]![1]), toX(b.nodes[q]![0]), toY(b.nodes[q]![1])];
      const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      return Math.hypot(ax + (bx - ax) * k - x, ay + (by - ay) * k - y) < 9;
    });
  const metres = (x: number, y: number): [number, number] => [Math.max(-1.9, Math.min(1.9, (x - W / 2) / 100)), Math.max(0.02, Math.min(2.5, (GROUND - y) / 100))];

  const down = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = where(e);
    const n = hit(x, y);
    if (tool === "head") return void (n >= 0 && setB({ ...b, head: n }));
    if (tool === "erase") {
      if (n >= 0) {
        const keep = (l: [number, number][]) => l.filter((q) => !q.includes(n)).map(([p, q]) => [p - (p > n ? 1 : 0), q - (q > n ? 1 : 0)] as [number, number]);
        return setB({ nodes: b.nodes.filter((_, i) => i !== n), bones: keep(b.bones), muscles: keep(b.muscles), head: b.head === n ? 0 : b.head - (b.head > n ? 1 : 0) });
      }
      const m = hitLink(b.muscles, x, y);
      if (m >= 0) return setB({ ...b, muscles: b.muscles.filter((_, i) => i !== m) });
      const o = hitLink(b.bones, x, y);
      if (o >= 0) setB({ ...b, bones: b.bones.filter((_, i) => i !== o) });
      return;
    }
    if (tool === "point" && n < 0) {
      if (b.nodes.length >= LIMITS.nodes) return;
      setB({ ...b, nodes: [...b.nodes, metres(x, y)] });
      return setDrag({ from: b.nodes.length, x, y });
    }
    if (n >= 0) setDrag({ from: n, x, y });
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const [x, y] = where(e);
    if (tool === "point") setB({ ...b, nodes: b.nodes.map((n, i) => (i === drag.from ? metres(x, y) : n)) });
    setDrag({ ...drag, x, y });
  };
  const up = () => {
    if (!drag) return;
    if (tool === "bone" || tool === "muscle") {
      const to = hit(drag.x, drag.y, 24);
      const key = tool === "bone" ? "bones" : "muscles";
      const there = [...b.bones, ...b.muscles].some(([p, q]) => (p === drag.from && q === to) || (q === drag.from && p === to));
      if (to >= 0 && to !== drag.from && !there && b[key].length < LIMITS[key]) setB({ ...b, [key]: [...b[key], [drag.from, to]] });
    }
    setDrag(null);
  };
  const line = ([p, q]: [number, number]) => ({ x1: toX(b.nodes[p]![0]), y1: toY(b.nodes[p]![1]), x2: toX(b.nodes[q]![0]), y2: toY(b.nodes[q]![1]) });

  return (
    <Dialog
      title={t("lab.body.make")}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="pill-ghost" onClick={() => setB({ nodes: [], bones: [], muscles: [], head: 0 })}>
            {t("lab.body.clear")}
          </button>
          <button className="pill-red" disabled={!!problem} onClick={() => onDone(b)}>
            {t("lab.body.start")}
          </button>
        </>
      }
    >
      <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
        <Segmented label={t("lab.body.tools")} value={tool} options={TOOLS.map((k) => [k, t(`lab.body.tool.${k}` as MessageKey)] as const)} onChange={setTool} />
      </div>
      <p className="mt-3 min-h-10 text-sm leading-relaxed text-ivory-400">{t(`lab.body.help.${tool}` as MessageKey)}</p>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full touch-none select-none rounded-lg bg-ink-950 shadow-[inset_0_0_0_1px_#2C2C31]" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label={t("lab.body.make")}>
        {[-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((m) => (
          <line key={m} x1={toX(m)} x2={toX(m)} y1={6} y2={GROUND} stroke="#1D1D21" />
        ))}
        {[0.5, 1, 1.5, 2].map((m) => (
          <line key={m} x1={6} x2={W - 6} y1={toY(m)} y2={toY(m)} stroke="#1D1D21" />
        ))}
        <rect x="0" y={GROUND} width={W} height={H - GROUND} fill="#1D1D21" />
        <line x1="0" x2={W} y1={GROUND} y2={GROUND} stroke="#8E8A84" />
        {b.muscles.map((l, i) => (
          <line key={`m${i}`} {...line(l)} stroke="#D7263D" strokeWidth="6" strokeLinecap="round" opacity=".85" />
        ))}
        {b.bones.map((l, i) => (
          <line key={`b${i}`} {...line(l)} stroke="#F2EDE3" strokeWidth="4.500" strokeLinecap="round" />
        ))}
        {drag && (tool === "bone" || tool === "muscle") && b.nodes[drag.from] && (
          <line x1={toX(b.nodes[drag.from]![0])} y1={toY(b.nodes[drag.from]![1])} x2={drag.x} y2={drag.y} stroke={tool === "bone" ? "#F2EDE3" : "#D7263D"} strokeWidth="3" strokeDasharray="5 5" />
        )}
        {b.nodes.map(([x, y], i) =>
          i === b.head ? (
            <g key={i}>
              <circle cx={toX(x)} cy={toY(y)} r="13" fill="#F2EDE3" />
              <circle cx={toX(x) + 5} cy={toY(y) - 1.5} r="3" fill="#0E0E10" />
            </g>
          ) : (
            <circle key={i} cx={toX(x)} cy={toY(y)} r="6" fill="#0E0E10" stroke="#F2EDE3" strokeWidth="2.500" />
          ),
        )}
      </svg>
      <p className="mt-3 text-sm text-ivory-400" role="status">
        {problem ? <span className="text-crimson-400">{t(`lab.body.${problem}` as MessageKey)}</span> : t("lab.body.count", { n: b.nodes.length, N: LIMITS.nodes, m: b.muscles.length, M: LIMITS.muscles })}
      </p>
    </Dialog>
  );
}
