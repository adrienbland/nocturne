import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { SectionTitle } from "../ui";
import { scoreText } from "./Brains";
import { lineageColor } from "./draw/base";
import { useCurves } from "./Panels";
import type { WorldId } from "./sim/core";
import type { WorkerSource } from "./source";

const H = 300;
const TOP = 24;

/** One generation, best first: where each one stands, who its parent was, what it did. */
interface Row {
  /** Place (0 = best) of each individual, by its index. */
  place: number[];
  /** Index of the one at each place. */
  at: number[];
  from: number[];
  family: number[];
  score: number[];
}
function read(tree: number[][]): Row[] {
  return tree.map((r) => {
    const n = r.length / 3;
    const pick = (k: number) => Array.from({ length: n }, (_, i) => r[i * 3 + k]!);
    const score = pick(2).map((v) => v / 1000);
    const at = score.map((_, i) => i).sort((a, b) => score[b]! - score[a]! || a - b);
    const place: number[] = [];
    at.forEach((i, p) => (place[i] = p));
    return { place, at, from: pick(0), family: pick(1), score };
  });
}

/**
 * The family tree: one column per generation, the best on top, a thread from each parent to its child.
 * The bright thread climbs from the chosen one back to its first ancestor; touch another to follow it.
 */
export function Tree({ world, source }: { world: WorldId; source: WorkerSource | null }) {
  const t = useT();
  const { x, tree } = useCurves(source);
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0);
  const [chosen, setChosen] = useState<{ gen: number; i: number } | null>(null);
  const last = x.at(-1) ?? 0;
  const cols = Math.max(4, Math.min(60, Math.floor(w / (w < 500 ? 27 : 30))));
  const rows = useMemo(() => read(tree.slice(-cols)), [tree, cols]);
  const first = last - rows.length + 1;
  const col = chosen && chosen.gen >= first && chosen.gen <= last ? chosen.gen - first : rows.length - 1;
  const who = chosen && chosen.gen - first === col ? chosen.i : (rows[col]?.at[0] ?? 0);
  // The line of ancestors, from the chosen one to the oldest generation still remembered.
  const line = useMemo(() => {
    const out: number[] = [];
    let i = who;
    for (let c = col; c >= 0 && i >= 0; c--) {
      out[c] = i;
      i = rows[c]?.from[i] ?? -1;
    }
    return out;
  }, [rows, col, who]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setW(c.clientWidth));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  const gap = rows.length > 1 ? Math.min(46, (w - 24) / (rows.length - 1)) : 0;
  const X = (c: number) => 12 + c * gap;
  const Y = (c: number, i: number) => TOP + (rows[c]!.place[i]! / Math.max(1, rows[c]!.at.length - 1)) * (H - TOP - 10);

  useEffect(() => {
    const c = ref.current;
    if (!c || !w) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = w * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    const curve = (k: number, from: number, to: number) => {
      const [x1, y1, x2, y2] = [X(k - 1), Y(k - 1, from), X(k), Y(k, to)];
      g.beginPath();
      g.moveTo(x1, y1);
      g.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2);
      g.stroke();
    };
    g.lineCap = "round";
    rows.forEach((r, k) => {
      if (k)
        r.from.forEach((f, i) => {
          if (f < 0 || f >= rows[k - 1]!.at.length) return;
          g.strokeStyle = lineageColor(r.family[i]!);
          g.globalAlpha = 0.2;
          g.lineWidth = 1;
          curve(k, f, i);
        });
      const best = Math.max(1e-6, ...r.score);
      r.at.forEach((i) => {
        g.globalAlpha = 0.35 + 0.5 * Math.max(0, r.score[i]! / best);
        g.fillStyle = lineageColor(r.family[i]!);
        g.beginPath();
        g.arc(X(k), Y(k, i), 1.2 + 1.8 * Math.max(0, r.score[i]! / best), 0, 7);
        g.fill();
      });
    });
    g.globalAlpha = 1;
    g.font = "12px Archivo, sans-serif";
    g.textAlign = "center";
    g.fillStyle = "#9A958D";
    const every = gap < 24 ? 10 : 5;
    rows.forEach((_, k) => (first + k) % every === 0 && g.fillText(String(first + k), Math.max(10, X(k)), 12));
    for (const [color, width] of [
      ["#0E0E10", 6],
      ["#D7263D", 2.5],
    ] as const) {
      g.strokeStyle = color;
      g.lineWidth = width;
      for (let k = 1; k < rows.length; k++) if (line[k] !== undefined && line[k - 1] !== undefined) curve(k, line[k - 1]!, line[k]!);
    }
    line.forEach((i, k) => {
      g.fillStyle = "#0E0E10";
      g.beginPath();
      g.arc(X(k), Y(k, i), k === col ? 7 : 4.5, 0, 7);
      g.fill();
      g.fillStyle = k === col ? "#F2EDE3" : "#D7263D";
      g.beginPath();
      g.arc(X(k), Y(k, i), k === col ? 5 : 3, 0, 7);
      g.fill();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, line, w]);

  const row = rows[col];
  const roots = line.findIndex((v) => v !== undefined);
  return (
    <section>
      <SectionTitle>{t("lab.tree")}</SectionTitle>
      <p className="-mt-2 mb-4 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.treeLead")}</p>
      <canvas
        ref={ref}
        role="img"
        aria-label={t("lab.tree")}
        className={`block w-full cursor-pointer ${rows.length > 1 ? "" : "hidden"}`}
        style={{ height: H }}
        onPointerDown={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const c = Math.max(0, Math.min(rows.length - 1, Math.round((e.clientX - r.left - 12) / (gap || 1))));
          const n = rows[c]!.at.length;
          const p = Math.max(0, Math.min(n - 1, Math.round(((e.clientY - r.top - TOP) / (H - TOP - 10)) * (n - 1))));
          setChosen({ gen: first + c, i: rows[c]!.at[p]! });
        }}
      />
      {rows.length > 1 && row ? (
        <p className="mt-3 flex min-h-10 flex-wrap items-center gap-x-4 text-[15px] text-ivory-200" aria-live="off">
          <span>
            {t(row.place[who] === 0 ? "lab.treeBest" : "lab.treeOne", { g: first + col, p: row.place[who]! + 1, n: row.at.length, s: world === "football" ? t("lab.points", { n: scoreText(world, row.score[who]!) }) : scoreText(world, row.score[who]!) })} {t(roots > 0 ? "lab.treeRoot" : "lab.treeOld", { n: col - Math.max(0, roots), g: first + Math.max(0, roots) })}
          </span>
          {chosen && (
            <button className="link inline-flex min-h-10 items-center text-sm" onClick={() => setChosen(null)}>
              {t("lab.treeBack")}
            </button>
          )}
        </p>
      ) : (
        <p className="text-sm text-ivory-400">{t("lab.treeEmpty")}</p>
      )}
    </section>
  );
}
