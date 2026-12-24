import { useMemo } from "react";
import { Curve as Engraved, type Point } from "../../charts";
import { lng } from "../engine/lng";

export interface Spot {
  at: number;
  v: number | null;
}
/** One quantity of a game server over time, on the engraved curve: a slot a step, empty where the server was off. */
export function Curve({ spots, from, to, label, fmt, top, height = 150, step }: { spots: Spot[]; from: number; to: number; label: string; fmt: (v: number) => string; top?: number; height?: number; step: number }) {
  const points = useMemo(() => {
    const far = to - from > 86_400_000 * 1.5;
    const when = (at: number) => new Date(at).toLocaleString(lng(), far ? { weekday: "short", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit", ...(to - from < 600_000 ? { second: "2-digit" } : {}) });
    const n = Math.min(400, Math.max(2, Math.floor((to - from) / step) + 1));
    const list: Point[] = Array.from({ length: n }, (_, i) => ({ at: when(from + ((to - from) * i) / (n - 1)), v: null }));
    for (const s of spots) if (s.v !== null) list[Math.min(n - 1, Math.max(0, Math.round(((s.at - from) / Math.max(1, to - from)) * (n - 1))))]!.v = s.v;
    // Two measures seldom fall on two neighbouring slots exactly: one empty slot is not a stop.
    for (let i = 1; i < n - 1; i++) if (list[i]!.v === null && list[i - 1]!.v !== null && list[i + 1]!.v !== null) list[i]!.v = (list[i - 1]!.v! + list[i + 1]!.v!) / 2;
    return list;
  }, [spots, from, to, step]);
  const now = spots.filter((s) => s.v !== null).at(-1)?.v ?? null;
  const max = Math.max(0, ...spots.map((s) => s.v ?? 0));
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-[14px] text-ivory-300">
        {label}
        <span className="figure text-xl text-ivory-50">{now === null ? "–" : fmt(now)}</span>
      </figcaption>
      <Engraved label={label} say={fmt} points={points} height={height} max={top && max <= top ? top : undefined} />
    </figure>
  );
}
