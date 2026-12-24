import type { Honeypot } from "@nocturne/shared";
import { useMemo, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { useMinWidth } from "../../../lib/ui";
import { useWalk } from "../../charts";
import { calmMotion } from "../../../lib/transition";
import { dayClock } from "../kit";

/*
 * The trap as a web: a thread for each address, and each visit caught on it, the last ones near the
 * middle. The bigger the catch, the more it insisted; red, it came in.
 */
type Session = Honeypot["sessions"][number];
const TAU = Math.PI * 2;
const [IN, OUT] = [58, 192];

export function Web({ sessions, open, onOpen }: { sessions: Session[]; open: string | null; onOpen: (id: string) => void }) {
  const t = useT();
  const wide = useMinWidth(640);
  const spider = useRef<SVGGElement>(null);
  const [home, setHome] = useState(true);
  const { ips, spots, rings } = useMemo(() => {
    const ips = [...new Set(sessions.map((s) => s.ip))].slice(0, 14);
    const n = Math.max(ips.length, 7);
    const ang = (i: number) => (i / n) * TAU - Math.PI / 2 + 0.12;
    const times = sessions.map((s) => Date.parse(s.at));
    const [from, to] = [Math.min(...times), Math.max(...times)];
    const spots = sessions
      .filter((s) => ips.includes(s.ip))
      .map((s) => {
        const a = ang(ips.indexOf(s.ip));
        // Roots, so that the last hours have room.
        const r = IN + Math.sqrt((to - Date.parse(s.at)) / Math.max(1, to - from)) * (OUT - IN);
        return { s, x: Math.cos(a) * r, y: Math.sin(a) * r, size: Math.min(15, 5.5 + Math.sqrt(s.tries + s.commands.length) * 1.7), a };
      });
    let rings = "";
    for (let k = 0; k < 8; k++) {
      const r = 34 + k * 30;
      for (let i = 0; i < n; i++) {
        const [a, b] = [ang(i), ang(i + 1)];
        const m = (a + b) / 2;
        const q = r * (0.8 + (i % 3) * 0.02);
        rings += `${i ? "" : `M${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`}Q${(Math.cos(m) * q).toFixed(1)} ${(Math.sin(m) * q).toFixed(1)} ${(Math.cos(b) * r).toFixed(1)} ${(Math.sin(b) * r).toFixed(1)}`;
      }
    }
    let spokes = "";
    for (let i = 0; i < n; i++) spokes += `M0 0L${(Math.cos(ang(i)) * 268).toFixed(1)} ${(Math.sin(ang(i)) * 268).toFixed(1)}`;
    return { ips: ips.map((ip, i) => ({ ip, a: ang(i) })), spots, rings: rings + spokes };
  }, [sessions]);
  const walk = useWalk({
    n: spots.length,
    label: t("eng.web"),
    say: (i) => `${spots[i]!.s.ip}, ${dayClock(spots[i]!.s.at)}, ${t(spots[i]!.s.inside ? "watch.p.in" : "watch.p.out")}`,
    find: (x, y) => {
      let best: number | null = null;
      let gap = 26;
      spots.forEach((s, i) => {
        const d = Math.hypot(s.x - (x - 0.5) * 600, s.y - (y - 0.5) * 600);
        if (d < gap) [gap, best] = [d, i];
      });
      return best;
    },
    onPick: (i) => onOpen(spots[i]!.s.id),
  });
  // Touched, the spider runs to its last catch, and comes back when asked again.
  const run = () => {
    const last = spots[0];
    if (!last) return;
    setHome(!home);
    onOpen(last.s.id);
    const there = `translate(${last.x}px, ${last.y - 18}px)`;
    if (spider.current) spider.current.style.transform = home ? there : "";
    if (spider.current && !calmMotion()) spider.current.animate([{ transform: home ? "none" : there }, { transform: home ? there : "none" }], { duration: 620, easing: "steps(14)" });
  };
  const seen = walk.at === null ? null : spots[walk.at]!;
  return (
    <div {...walk.props} className="e-web night" data-on={seen ? "" : undefined}>
      <svg viewBox="-300 -300 600 600" className="block w-full" aria-hidden="true">
        <circle r="296" fill="#121114" stroke="#0c0b0d" strokeWidth="4" />
        <circle r="291" fill="none" stroke="#4a4950" strokeWidth="5" />
        <path d={rings} fill="none" stroke="#d8d3ca" strokeOpacity=".42" strokeWidth="1.200" />
        {ips.map(({ ip, a }) => {
          const on = (seen ?? spots.find((x) => x.s.id === open))?.s.ip === ip;
          const flip = Math.cos(a) < -0.01;
          return (
            <g key={ip}>
              {on && <path d={`M0 0L${(Math.cos(a) * 288).toFixed(1)} ${(Math.sin(a) * 288).toFixed(1)}`} stroke="#fff6dc" strokeWidth="2.400" />}
              {(wide || on) && (
                <text transform={`rotate(${((a * 180) / Math.PI + (flip ? 180 : 0)).toFixed(1)})`} x={flip ? -282 : 282} y={-5} textAnchor={flip ? "start" : "end"} fontSize={wide ? 12.500 : 22} className="num" fill={on ? "#fff6dc" : "#a39d93"}>
                  {ip}
                </text>
              )}
            </g>
          );
        })}
        {spots.map(({ s, x, y, size, a }, i) => (
          <g key={s.id} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((a * 180) / Math.PI).toFixed(0)})`}>
            <g className="e-catch" data-on={walk.at === i || open === s.id || undefined}>
              <ellipse rx={size * 1.25} ry={size * 0.85} fill={s.inside ? "#d8273f" : "#cfc8bc"} stroke="#0c0b0d" strokeWidth="1.600" />
              <path d={`M${-size * 0.6} ${-size * 0.7}L${-size * 0.2} ${size * 0.8}M0 ${-size * 0.8}L${size * 0.4} ${size * 0.75}M${size * 0.6} ${-size * 0.65}L${size * 0.9} ${size * 0.4}`} stroke={s.inside ? "#ffc4cb" : "#77726a"} strokeWidth="1.300" />
            </g>
          </g>
        ))}
      </svg>
      <svg viewBox="-300 -300 600 600" className="pointer-events-none absolute inset-0 w-full" aria-hidden="true">
        <g ref={spider}>
          <g className="e-spider pointer-events-auto cursor-pointer" onClick={(e) => (e.stopPropagation(), run())}>
            <circle r="30" fill="transparent" />
            <path d="M-8-4-24-16-30-4M-8 0-28-2-34 10M-7 4-24 10-26 24M-5 7-14 20-12 32M8-4 24-16 30-4M8 0 28-2 34 10M7 4 24 10 26 24M5 7 14 20 12 32" fill="none" stroke="#0c0b0d" strokeWidth="5" strokeLinejoin="round" />
            <path d="M-8-4-24-16-30-4M-8 0-28-2-34 10M-7 4-24 10-26 24M-5 7-14 20-12 32M8-4 24-16 30-4M8 0 28-2 34 10M7 4 24 10 26 24M5 7 14 20 12 32" fill="none" stroke="#8b858e" strokeWidth="2.400" strokeLinejoin="round" />
            <ellipse cy="10" rx="12" ry="15" fill="#27232b" stroke="#8b858e" strokeWidth="1.800" />
            <path d="M-5 3 0 9 5 3M-5 18 0 12 5 18" fill="none" stroke="#d8273f" strokeWidth="2.400" />
            <circle cy="-8" r="8" fill="#27232b" stroke="#8b858e" strokeWidth="1.800" />
            <circle cx="-3" cy="-10" r="1.800" fill="#f6b75c" />
            <circle cx="3" cy="-10" r="1.800" fill="#f6b75c" />
          </g>
        </g>
      </svg>
      {seen && (
        <p className="e-web-said" aria-hidden="true">
          <span className="num">{seen.s.ip}</span>, {dayClock(seen.s.at)}, {t(seen.s.inside ? "watch.p.in" : "watch.p.out")}
        </p>
      )}
    </div>
  );
}
