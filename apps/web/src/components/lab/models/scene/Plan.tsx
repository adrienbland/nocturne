import type { LabRun } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../../i18n";
import { calm } from "../../api";
import { num } from "../../draw/base";

type Part = { kind: "in" | "out" | "frozen" | "added" } | { kind: "layer"; i: number };

/**
 * The network, seen from the side: every layer is two blocks that never move (ink) and, on their
 * edge, the small matrices that learn (crimson). Their height is how much they changed the layer.
 */
export function Plan({ run }: { run: LabRun }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(900);
  const [part, setPart] = useState<Part | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e!.contentRect.width)));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const go = useRef<SVGCircleElement>(null);
  const back = useRef<SVGCircleElement>(null);
  const training = run.status === "running" && run.phase === "training" && !run.exam && !run.paused;
  useEffect(() => {
    if (!training || calm()) return;
    const [x0, x1] = [w < 560 ? 42 : 96, w - (w < 560 ? 42 : 96)];
    const cross = (from: number, to: number) => [
      { transform: `translateX(${from}px)`, opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: 0.85 },
      { transform: `translateX(${to}px)`, opacity: 0 },
    ];
    go.current?.animate(cross(x0, x1), { duration: 620 });
    back.current?.animate(cross(x1, x0), { duration: 620, delay: 640 });
  }, [run.step, training, w]);
  const a = run.arch;
  if (!a) return <div ref={box} className="text-[15px] text-ivory-400">{t("lab.w.planSoon")}</div>;
  const n = a.layers;
  const small = w < 560;
  const H = small ? 210 : 250;
  const side = small ? 50 : 104;
  const pitch = (w - side * 2) / n;
  const bw = pitch * 0.72;
  const att = run.change?.attention ?? [];
  const mem = run.change?.memory ?? [];
  const most = Math.max(0.02, ...att, ...mem);
  const [top, gap] = [58, 10];
  const bh = (H - top * 2 - gap) / 2;
  const reach = 44;
  const words = (s: string, k: number) => s.split(/\s+/).filter(Boolean).slice(0, k);
  const read = run.reading ?? (run.answers[0] ? { prompt: run.answers[0].prompt, answer: run.answers[0].after ?? run.answers[0].expected } : null);
  const layerAt = (px: number): Part => (px < side ? { kind: "in" } : px > w - side ? { kind: "out" } : { kind: "layer", i: Math.min(n - 1, Math.max(0, Math.floor((px - side) / pitch))) });
  const point = (e: { clientX: number }) => {
    const r = box.current!.getBoundingClientRect();
    setPart(layerAt(e.clientX - r.left));
  };
  const big = (v: number) => (v >= 1e9 ? t("lab.w.billions", { n: num(v / 1e9, 1) }) : t("lab.w.millions", { n: num(v / 1e6, v < 1e7 ? 1 : 0) }));
  const share = a.added / (a.added + a.frozen);
  const say = !part
    ? t("lab.w.planHint")
    : part.kind === "layer"
      ? t("lab.w.layer", { i: part.i + 1, n, a: num(att[part.i] ?? 0, 2), m: num(mem[part.i] ?? 0, 2) })
      : part.kind === "in"
        ? t("lab.w.in", { n: a.words.toLocaleString("fr-FR"), h: a.hidden })
        : part.kind === "out"
          ? t("lab.w.out")
          : t(part.kind === "frozen" ? "lab.w.frozen" : "lab.w.added", { n: big(part.kind === "frozen" ? a.frozen : a.added) });
  const token = (text: string, x: number, y: number, anchor: "start" | "end", strong = false) => (
    <text key={`${x}${y}${text}`} x={x} y={y} textAnchor={anchor} className="font-sans" fontSize={small ? 9.5 : 12.5} fontWeight={strong ? 750 : 500} fill={strong ? "#F2EDE3" : "#B5B0A8"}>
      {text.length > (small ? 7 : 13) ? `${text.slice(0, small ? 6 : 12)}…` : text}
    </text>
  );
  return (
    <figure>
      <div
        ref={box}
        className="mdl-scene touch-pan-y overflow-hidden bg-[#080d17]"
        role="group"
        tabIndex={0}
        aria-label={t("lab.w.plan")}
        onKeyDown={(e) => {
          const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          // The question on the left, the layers, the answer on the right.
          const at = part?.kind === "layer" ? part.i : part?.kind === "out" ? n : -1;
          const to = Math.max(-1, Math.min(n, at + d));
          setPart(to < 0 ? { kind: "in" } : to >= n ? { kind: "out" } : { kind: "layer", i: to });
        }}
        onPointerMove={(e) => e.pointerType === "mouse" && point(e)} onPointerDown={point} onPointerLeave={(e) => e.pointerType === "mouse" && setPart(null)}>
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} className="block" role="img" aria-label={t("lab.w.planAlt", { n })}>
          {read && words(read.prompt, 5).map((x, i) => token(x, 6, H / 2 - 30 + i * 16, "start"))}
          {read && words(read.answer, 3).map((x, i) => token(x, w - 6, H / 2 - 10 + i * 16, "end", true))}
          <line x1={side - 8} x2={w - side + 8} y1={H / 2} y2={H / 2} stroke="#a58a5c" strokeWidth={2} />
          {Array.from({ length: n }, (_, i) => {
            const x = side + i * pitch + (pitch - bw) / 2;
            const here = part?.kind === "layer" && part.i === i;
            const [fa, fm] = [(att[i] ?? 0) / most, (mem[i] ?? 0) / most];
            return (
              <g key={i}>
                <rect x={x} y={top} width={bw} height={bh} rx={1.5} fill={here ? "#3b5488" : "#1d2c4e"} stroke={here ? "#F2EDE3" : "#7f93bd"} strokeWidth={here ? 1.6 : 0.8} />
                <rect x={x} y={H - top - bh} width={bw} height={bh} rx={1.5} fill={here ? "#3b5488" : "#14203a"} stroke={here ? "#F2EDE3" : "#7f93bd"} strokeWidth={here ? 1.6 : 0.8} />
                <rect x={x} y={top - 3 - fa * reach} width={bw} height={Math.max(1, fa * reach)} fill="#D7263D" opacity={0.35 + fa * 0.65} style={{ transition: "y .9s, height .9s, opacity .9s" }} />
                <rect x={x} y={H - top + 3} width={bw} height={Math.max(1, fm * reach)} fill="#D7263D" opacity={0.35 + fm * 0.65} style={{ transition: "height .9s, opacity .9s" }} />
              </g>
            );
          })}
          {/* One reading: the question crosses the layers, the correction comes back. */}
          <circle ref={go} r={5} cx={0} cy={H / 2} fill="#F2EDE3" opacity={0} />
          <circle ref={back} r={5} cx={0} cy={H / 2} fill="#D7263D" opacity={0} />
        </svg>
      </div>
      <figcaption>
        <p className="mt-3 min-h-[4.6em] max-w-[78ch] text-[14.5px] leading-relaxed text-ivory-300 sm:min-h-[3.2em]" aria-live="polite">
          {say}
        </p>
        <div className="mt-3">
          <button type="button" className="flex h-10 w-full items-center" onClick={() => setPart({ kind: "frozen" })} aria-label={t("lab.w.scale")}>
            <span className="flex h-3.5 w-full overflow-hidden rounded-sm">
              <span className="h-full flex-1 border border-[#7f93bd] bg-[#1d2c4e]" />
              <span className="h-full bg-crimson-500" style={{ width: `${share * 100}%` }} />
            </span>
          </button>
          <p className="num flex flex-wrap justify-between gap-x-5 text-[13px] text-ivory-400">
            <button type="button" className="tap hover:text-ivory-100" onClick={() => setPart({ kind: "frozen" })}>
              {t("lab.w.frozenShort", { n: big(a.frozen) })}
            </button>
            <button type="button" className="tap text-crimson-300 hover:text-crimson-200" onClick={() => setPart({ kind: "added" })}>
              {t("lab.w.addedShort", { n: big(a.added), p: num(share * 100, 1) })}
            </button>
          </p>
        </div>
      </figcaption>
    </figure>
  );
}
