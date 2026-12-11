import type { RpgStat } from "@nocturne/shared";
import { useT } from "../i18n";

const ORDER: RpgStat[] = ["arcana", "forge", "vitality", "dominion"]; // top, right, bottom, left
// Same glyph paths as StatGlyph, drawn inside the SVG so labels never collide with the shape.
const GLYPH: Record<RpgStat, string> = {
  arcana: "M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4Z",
  forge: "M2 4.5h9.5c0 1.6 1.2 2.5 2.5 2.5v1H10.5L9.5 10v1.5h2V13h-7v-1.5h2V10L5.5 8H4c-1.2 0-2-1-2-2.2Z",
  dominion: "M3.5 2h2v1.6h1.5V2h2v1.6h1.5V2h2v4l-1.2 1.2V13h1.2v1.5h-9V13h1.2V7.2L3.5 6Zm3.8 7.5V13h1.4V9.5a.7.7 0 0 0-1.4 0Z",
  vitality: "M8 1.5C8 1.5 3.5 7 3.5 10a4.5 4.5 0 0 0 9 0C12.5 7 8 1.5 8 1.5Z",
};

/** Four-axis sigil: a diamond whose points stretch toward the stats you feed most. */
export function Radar({ stats, className = "size-64" }: { stats: Record<RpgStat, number>; className?: string }) {
  const t = useT();
  const max = Math.max(100, ...Object.values(stats));
  const R = 78;
  const pt = (i: number, v: number) => {
    const a = (i / 4) * 2 * Math.PI;
    const r = R * Math.max(0.06, v / max);
    return [100 + r * Math.sin(a), 100 - r * Math.cos(a)] as const;
  };
  const shape = ORDER.map((s, i) => pt(i, stats[s]).join(",")).join(" ");
  const ring = (f: number) => ORDER.map((_, i) => pt(i, max * f).join(",")).join(" ");
  const label = ORDER.map((s) => `${t(`stat.${s}`)} ${stats[s]}`).join(", ");
  // Label anchor just outside the outer ring on each axis.
  const anchors = [
    { x: 100, y: 6, ta: "middle" as const },
    { x: 196, y: 104, ta: "end" as const },
    { x: 100, y: 200, ta: "middle" as const },
    { x: 4, y: 104, ta: "start" as const },
  ];

  return (
    <svg viewBox="-24 -14 248 228" className={className} role="img" aria-label={label}>
      {[0.33, 0.66, 1].map((f) => (
        <polygon key={f} points={ring(f)} fill="none" stroke="#2C2C31" strokeWidth="1" />
      ))}
      <line x1="100" y1="22" x2="100" y2="178" stroke="#26262B" />
      <line x1="22" y1="100" x2="178" y2="100" stroke="#26262B" />
      <polygon points={shape} fill="#D7263D" fillOpacity=".2" stroke="#D7263D" strokeWidth="1.6" strokeLinejoin="round" style={{ transition: "all .6s" }} />
      {ORDER.map((s, i) => {
        const [x, y] = pt(i, stats[s]);
        return <circle key={s} cx={x} cy={y} r="2.6" fill="#F2EDE3" />;
      })}
      {ORDER.map((s, i) => {
        const a = anchors[i];
        const gx = a.ta === "middle" ? a.x - 17 : a.ta === "end" ? a.x - 11 : a.x - 20;
        const tx = a.ta === "middle" ? a.x + 4 : a.ta === "end" ? a.x - 14 : a.x - 6;
        return (
          <g key={s} className="fill-ivory-200">
            <path d={GLYPH[s]} transform={`translate(${a.ta === "start" ? a.x - 22 : gx} ${a.y - 9}) scale(.68)`} />
            <text x={a.ta === "start" ? a.x - 10 : tx} y={a.y} textAnchor={a.ta === "middle" ? "start" : a.ta} className="fill-ivory-200" style={{ font: "500 10px 'JetBrains Mono Variable', monospace" }}>
              {stats[s]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
