import type { ReactNode } from "react";
import { Link } from "wouter";
import { Logo } from "../../Logo";
import { heatSince } from "./blade";

/** A repository as the sign of a workshop, on its iron arm: the board swings when one comes near. */
const seed = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export function Sign({ name, href, at, big = false, lock, fork, language, children }: { name: string; href: string; at: string; big?: boolean; lock: string | null; fork: string | null; language: string | null; children?: ReactNode }) {
  const heat = heatSince(at);
  const w = big ? 470 : 220;
  const iron = `M2 12H${w - 14}M4 38C34 38 52 30 60 14M${w - 14} 12c12 0 12-10 3-10-6 0-7 7-1 7`;
  return (
    <li className={`smith-sign arrive ${big ? "col-span-2" : ""}`} data-shape={seed(name) % 3} data-big={big || undefined}>
      <svg viewBox={`0 0 ${w} 40`} preserveAspectRatio="xMinYMin meet" className="smith-arm" aria-hidden="true">
        <g fill="none" stroke="#050506" strokeWidth="7" strokeLinecap="round">
          <path d={iron} />
        </g>
        <g fill="none" stroke="#6d6c74" strokeWidth="3.600" strokeLinecap="round">
          <path d={iron} />
        </g>
        <path d={`M3 10.600H${w - 16}`} stroke="#d9d2c3" strokeOpacity=".7" strokeWidth="1.100" />
        <rect x="-4" y="2" width="9" height="40" rx="2" fill="#35343b" stroke="#050506" strokeWidth="1.600" />
      </svg>
      <div className="smith-hang">
        <div className="smith-board">
          <span className="smith-lamp" style={{ opacity: heat }} aria-hidden="true" />
          <span className="smith-boss">
            <Logo kind="project" name={name} size={big ? 58 : 44} />
          </span>
          <h3 className={`title break-words text-ivory-50 ${big ? "text-[24px]" : "text-[17px]"}`}>
            <Link href={href} className="after:absolute after:inset-0 after:content-['']">
              {name}
            </Link>
          </h3>
          {children}
          <p className="mt-1 flex flex-wrap items-center justify-center gap-x-2.5 text-[13px] text-ivory-300">
            {language && <span>{language}</span>}
            {lock && (
              <svg viewBox="0 0 14 14" className="size-3.5" role="img" aria-label={lock} fill="none" stroke="currentColor" strokeWidth="1.500">
                <title>{lock}</title>
                <path d="M3 6.500h8v5.500H3zM4.800 6.500V4.400a2.200 2.200 0 0 1 4.400 0v2.100" />
              </svg>
            )}
            {fork && (
              <svg viewBox="0 0 14 14" className="size-3.5" role="img" aria-label={fork} fill="none" stroke="currentColor" strokeWidth="1.500" strokeLinecap="round">
                <title>{fork}</title>
                <path d="M7 12.500V8M3 2v2.500C3 7 7 6 7 8.500M11 2v2.500C11 7 7 6 7 8.500" />
              </svg>
            )}
          </p>
        </div>
      </div>
    </li>
  );
}
