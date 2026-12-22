import type { RpgStat } from "@nocturne/shared";
import { useT } from "../i18n";

const ORDER: RpgStat[] = ["arcana", "forge", "vitality", "dominion"]; // top, right, bottom, left

/**
 * Four-axis sigil: a star whose points stretch toward the stats you feed most, over a dial of
 * etched diamonds. `labels` writes the names and values around it.
 */
export function Radar({ stats, className = "size-64", labels = true }: { stats: Record<RpgStat, number>; className?: string; labels?: boolean }) {
  const t = useT();
  const max = Math.max(100, ...Object.values(stats));
  const R = 100;
  const pt = (i: number, r: number) => {
    const a = (i / ORDER.length) * 2 * Math.PI;
    return [r * Math.sin(a), -r * Math.cos(a)] as const;
  };
  const reach = (s: RpgStat) => R * Math.max(0.16, stats[s] / max);
  // Between two axes the star comes back towards its heart.
  const star = ORDER.flatMap((s, i) => {
    const waist = Math.max(11, 0.24 * Math.sqrt(reach(s) * reach(ORDER[(i + 1) % 4]!)));
    return [pt(i, reach(s)), pt(i + 0.5, waist)];
  });
  const poly = (pts: (readonly [number, number])[]) => pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" ");
  const label = ORDER.map((s) => `${t(`stat.${s}`)} ${stats[s]}`).join(", ");
  const rings = labels ? 16 : 5;
  return (
    <svg viewBox={labels ? "-196 -152 392 304" : "-108 -108 216 216"} className={className} role="img" aria-label={label}>
      {Array.from({ length: rings }, (_, k) => {
        const f = (k + 1) / rings;
        const strong = (k + 1) % (rings / 4) === 0;
        return <polygon key={k} points={poly(ORDER.map((_, i) => pt(i, R * f)))} fill="none" stroke={strong ? "#54545C" : "#2C2C31"} strokeWidth={labels ? (strong ? 1 : 0.8) : 4} />;
      })}
      <polygon points={poly(star)} fill="#D7263D" stroke="#0E0E10" strokeWidth={labels ? 2 : 0} strokeLinejoin="round" />
      {/* one face of each point is in the shade, as on an engraved compass rose */}
      {ORDER.map((s, i) => (
        <polygon key={s} points={poly([pt(i, reach(s)), star[i * 2 + 1]!, [0, 0]])} fill="#F2EDE3" />
      ))}
      {labels &&
        ORDER.map((s, i) => {
          const [x, y] = pt(i, R + 14);
          const side = i % 2 === 1;
          const anchor = side ? (i === 1 ? "start" : "end") : "middle";
          const dy = i === 0 ? -16 : i === 2 ? 14 : 0;
          return (
            <text key={s} x={x} y={y + dy} textAnchor={anchor} className="fill-ivory-50" style={{ fontFamily: "Archivo" }}>
              <tspan style={{ fontSize: 22, fontWeight: 820, fontStretch: "74%" }}>{stats[s]}</tspan>
              <tspan x={x} dy={15} className="fill-ivory-400" style={{ fontSize: 12.5 }}>
                {t(`stat.${s}`)}
              </tspan>
            </text>
          );
        })}
    </svg>
  );
}
