import { useEffect, useRef } from "react";
import { lineageColor } from "./draw/base";

/** The families through the generations: a river where some branches swell and others dry up. */
export function Lineages({ rows, label }: { rows: number[][]; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || rows.length < 2) return;
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = c.clientWidth;
      const h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      const g = c.getContext("2d")!;
      g.scale(dpr, dpr);
      const total = rows.map((r) => r.reduce((s, v, i) => (i % 2 ? s + v : s), 0));
      const ids = [...new Set(rows.flatMap((r) => r.filter((_, i) => i % 2 === 0)))].sort((a, b) => a - b);
      const share = rows.map((r) => new Map(Array.from({ length: r.length / 2 }, (_, i) => [r[i * 2]!, r[i * 2 + 1]!])));
      const base = new Float64Array(rows.length);
      const X = (i: number) => (i / (rows.length - 1)) * w;
      for (const id of ids) {
        g.beginPath();
        for (let i = 0; i < rows.length; i++) g.lineTo(X(i), (base[i]! / total[i]!) * h);
        for (let i = rows.length - 1; i >= 0; i--) g.lineTo(X(i), ((base[i]! + (share[i]!.get(id) ?? 0)) / total[i]!) * h);
        g.closePath();
        g.fillStyle = lineageColor(id);
        g.globalAlpha = 0.82;
        g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = "#0E0E10";
        g.lineWidth = 1;
        g.stroke();
        for (let i = 0; i < rows.length; i++) base[i]! += share[i]!.get(id) ?? 0;
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [rows]);
  if (rows.length < 2) return null;
  return <canvas ref={ref} role="img" aria-label={label} className="block h-16 w-full rounded-[3px]" />;
}
