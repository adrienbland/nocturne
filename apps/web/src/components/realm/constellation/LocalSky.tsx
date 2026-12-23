import { useMemo } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { colorOf, type Sign as SignName } from "./glyphs";
import { seedOf } from "./model";
import { useNote } from "./StarPanel";

/**
 * The sky around one note, for the side of another page: the note in the middle, those it touches
 * on a graduated circle. A still drawing, every star a link.
 *
 *   <LocalSky path="Cours/Arbre binaire.md" />
 *   <LocalSky path={path} onPick={(p) => open(p)} />     to stay on the page
 */
export function LocalSky({ path, onPick, limit = 14, className = "" }: { path: string; onPick?: (path: string) => void; limit?: number; className?: string }) {
  const t = useT();
  const q = useNote(path);
  const d = q.data;
  const near = useMemo(() => (d?.near.notes.slice(1) ?? []).slice(0, limit).sort((a, b) => seedOf(a.path) - seedOf(b.path)), [d, limit]);
  if (!d || !near.length) return null;
  const W = 320;
  const H = 250;
  const [cx, cy, rx, ry] = [W / 2, H / 2, 98, 84];
  const color = (s: { hub: boolean; state: number }) => colorOf[(s.hub ? "hub" : s.state === 1 ? "revise" : s.state === 3 ? "mastered" : "plain") as SignName];
  const at = near.map((s, i) => {
    const a = (i / near.length) * 2 * Math.PI - Math.PI / 2 + 0.2;
    return { s, a, x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  /** Four rays, two of them in the shade. */
  const star = (x: number, y: number, r: number) => `M${x} ${y - r}L${x + r * 0.24} ${y - r * 0.24}L${x + r} ${y}L${x + r * 0.24} ${y + r * 0.24}L${x} ${y + r}L${x - r * 0.24} ${y + r * 0.24}L${x - r} ${y}L${x - r * 0.24} ${y - r * 0.24}Z`;
  return (
    <nav aria-label={t("sky.local.title", { title: d.title })} className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <g fill="none" stroke="#F2EDE3" aria-hidden="true">
          <ellipse cx={cx} cy={cy} rx={rx} ry={ry} strokeOpacity=".3" />
          {Array.from({ length: 72 }, (_, i) => {
            const a = (i / 72) * 2 * Math.PI;
            const l = i % 6 === 0 ? 0.92 : 0.96;
            return <path key={i} d={`M${cx + Math.cos(a) * rx * l} ${cy + Math.sin(a) * ry * l}L${cx + Math.cos(a) * rx} ${cy + Math.sin(a) * ry}`} strokeOpacity=".25" strokeWidth=".8" />;
          })}
          {at.map(({ s, x, y }) => (
            <path key={s.path} d={`M${cx} ${cy}L${x} ${y}`} strokeOpacity=".28" strokeWidth=".9" />
          ))}
        </g>
        {at.map(({ s, a, x, y }) => {
          const side = Math.cos(a);
          const middle = Math.abs(side) < 0.35;
          const inside = (
            <>
              <circle cx={x} cy={y} r="17" fill="transparent" />
              <path d={star(x, y, 4 + Math.min(5, Math.log2(1 + s.degree)))} fill={color(s)} />
              <text x={middle ? x : x + (side > 0 ? 10 : -10)} y={middle ? y + (y > cy ? 20 : -13) : y + 4} textAnchor={middle ? "middle" : side > 0 ? "start" : "end"} fontSize="10.5" fontWeight="480" fill="#CFC9BE" stroke="#0E0E10" strokeWidth="3" paintOrder="stroke" className="group-hover:fill-ivory-50">
                {cut(s.title, middle ? 24 : 15)}
              </text>
              <title>{s.title}</title>
            </>
          );
          return onPick ? (
            <a key={s.path} href={`/constellation?n=${encodeURIComponent(s.path)}`} className="group" aria-label={s.title} onClick={(e) => (e.preventDefault(), onPick(s.path))}>
              {inside}
            </a>
          ) : (
            <Link key={s.path} href={`/constellation?n=${encodeURIComponent(s.path)}`} className="group" aria-label={s.title}>
              {inside}
            </Link>
          );
        })}
        <circle cx={cx} cy={cy} r="15" fill="#0E0E10" stroke="#F2EDE3" strokeOpacity=".7" strokeDasharray="17 6.560" strokeDashoffset="-3.300" />
        <path d={star(cx, cy, 10)} fill={color(d)} />
      </svg>
      <Link href={`/constellation?n=${encodeURIComponent(path)}`} className="link tap block text-center">
        {t("sky.local.see")}
      </Link>
    </nav>
  );
}
