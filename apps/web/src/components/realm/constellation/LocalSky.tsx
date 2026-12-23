import { useMemo } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { colorOf, type Sign } from "./glyphs";
import { useNote } from "./StarPanel";

const IVORY = "#F2EDE3";
/** Where the note stands, and the radius of the circle its neighbours are on. */
const [CX, R] = [34, 92];

/** Four rays, half of each in the shade. */
function Star({ x, y, r, color, ring }: { x: number; y: number; r: number; color: string; ring?: boolean }) {
  const q = r * 0.26;
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={`M0 ${-r}L${q} ${-q}L${r} 0L${q} ${q}L0 ${r}L${-q} ${q}L${-r} 0L${-q} ${-q}Z`} fill={color} />
      <path d={`M0 ${-r}L0 0L${q} ${-q}ZM${r} 0L0 0L${q} ${q}ZM0 ${r}L0 0L${-q} ${q}ZM${-r} 0L0 0L${-q} ${-q}Z`} fill="#0E0E10" fillOpacity=".38" />
      {ring && <circle r={r + 2.5} fill="none" stroke={color} strokeWidth=".9" />}
    </g>
  );
}

/**
 * The sky around one note, for the side of another page: a sector of the atlas, the note at its
 * centre and those it touches along the circle, the most linked first. A still drawing, every star
 * a link. Nothing at all when the note is unknown or touches nothing.
 *
 *   <LocalSky path="Cours/Arbre binaire.md" />
 *   <LocalSky path={path} onPick={(p) => open(p)} />     to stay on the page
 */
export function LocalSky({ path, onPick, limit = 8, room: W = 300, className = "" }: { path: string; onPick?: (path: string) => void; limit?: number; /** Width of the drawing: more of it, longer titles. */ room?: number; className?: string }) {
  const t = useT();
  const d = useNote(path).data;
  const all = useMemo(() => [...(d?.near.notes.slice(1) ?? [])].sort((a, b) => b.degree - a.degree || a.title.localeCompare(b.title)), [d]);
  // A finger needs more room than a pointer.
  const row = matchMedia("(pointer: coarse)").matches ? 40 : 30;
  if (!d || !all.length) return null;
  const near = all.slice(0, limit);
  const H = Math.max(120, near.length * row + 16);
  const cy = H / 2;
  const mark = (s: { hub: boolean; state: number }): Sign => (s.hub ? "hub" : s.state === 1 ? "revise" : s.state === 3 ? "mastered" : "plain");
  // Rows at equal heights, so that names never touch; the circle is stretched to hold them.
  const tall = Math.max(R, ((near.length - 1) / 2) * row * 1.16);
  const arc = (y: number, r = 1) => CX + R * r * Math.sqrt(Math.max(0, 1 - (y / (tall * r)) ** 2));
  const ticks = Array.from({ length: 61 }, (_, i) => (i / 60 - 0.5) * Math.PI);
  const cut = (s: string, room: number) => (s.length * 6.3 > room ? `${s.slice(0, Math.floor(room / 6.3) - 1).trimEnd()}…` : s);
  return (
    <nav aria-label={t("sky.local.title", { title: d.title })} className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxWidth: W * 1.23 }}>
        <g fill="none" stroke={IVORY} strokeWidth=".8" aria-hidden="true">
          <ellipse cx={CX} cy={cy} rx={R} ry={tall} strokeOpacity=".42" />
          <ellipse cx={CX} cy={cy} rx={R - 9} ry={tall - 9} strokeOpacity=".2" />
          <ellipse cx={CX} cy={cy} rx={R * 0.52} ry={tall * 0.52} strokeOpacity=".13" />
          <path strokeOpacity=".34" d={ticks.map((a, i) => `M${CX + Math.cos(a) * R} ${cy + Math.sin(a) * tall}L${CX + Math.cos(a) * (R - (i % 5 ? 5 : 9))} ${cy + Math.sin(a) * (tall - (i % 5 ? 5 : 9))}`).join("")} />
          <path strokeOpacity=".1" d={`M0 ${cy}H${CX + R}M${CX} 0V${H}`} />
        </g>
        {near.map((s, i) => {
          const y = (i - (near.length - 1) / 2) * row;
          const x = arc(y);
          const far = Math.hypot(x - CX, y);
          const sign = mark(s);
          const r = 4.5 + Math.min(4.5, Math.log2(1 + s.degree) * 0.9);
          const href = `/constellation?n=${encodeURIComponent(s.path)}`;
          const inside = (
            <>
              <rect x={CX + 24} y={cy + y - row / 2} width={W - CX - 24} height={row} fill="transparent" />
              <path d={`M${CX + ((x - CX) * 21) / far} ${cy + (y * 21) / far}L${x - ((x - CX) * (r + 4)) / far} ${cy + y - (y * (r + 4)) / far}`} stroke={sign === "plain" ? IVORY : colorOf[sign]} strokeOpacity=".5" className="group-hover:[stroke-opacity:1] group-focus-visible:[stroke-opacity:1]" />
              <Star x={x} y={cy + y} r={r} color={colorOf[sign]} ring={sign === "hub"} />
              <text x={x + 17} y={cy + y + 4.3} fontSize="12.5" fontWeight={s.hub ? 620 : 460} fill="#CFC9BE" className="group-hover:fill-ivory-50 group-focus-visible:fill-ivory-50">
                {cut(s.title, W - x - 18)}
              </text>
              <title>{s.title}</title>
            </>
          );
          return onPick ? (
            <a key={s.path} href={href} className="group" aria-label={s.title} onClick={(e) => (e.preventDefault(), onPick(s.path))}>
              {inside}
            </a>
          ) : (
            <Link key={s.path} href={href} className="group" aria-label={s.title}>
              {inside}
            </Link>
          );
        })}
        <circle cx={CX} cy={cy} r="17" fill="none" stroke={IVORY} strokeOpacity=".8" strokeWidth="1.1" strokeDasharray="18.7 8" strokeDashoffset="-4" aria-hidden="true" />
        <Star x={CX} y={cy} r={11} color={colorOf[mark(d)]} />
      </svg>
      <Link href={`/constellation?n=${encodeURIComponent(path)}`} className="link tap mt-1 inline-block">
        {all.length > near.length ? t("sky.local.more", { n: all.length - near.length }) : t("sky.local.see")}
      </Link>
    </nav>
  );
}
