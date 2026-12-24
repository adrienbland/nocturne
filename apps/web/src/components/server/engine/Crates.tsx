import type { ReactNode } from "react";
import { useWidth } from "../../charts";
import { Logo } from "../../Logo";
import { bytes } from "../admin";

/** What arrived and waits to be opened. The lid lifts under the hand; a strap holds what needs a decision. */
export function Crate({ name, image, strapped, fragile, children }: { name: string; image: string; strapped?: boolean; fragile?: string; children: ReactNode }) {
  return (
    <li className="e-crate">
      <span className="e-crate-box night" data-strapped={strapped || undefined} aria-hidden="true">
        <svg viewBox="0 0 160 128">
          <path d="M10 30H150V122H10Z" fill="#4a2f1c" />
          <path d="M10 34H150V120H10Z" fill="#1c1009" />
          <path className="e-crate-in" d="M22 44 40 24 62 40 84 20 104 40 126 26 140 46V70H22Z" fill="#d9b36a" />
          <path d="M10 48H150V122H10Z" fill="#7b5433" stroke="#140c06" strokeWidth="3" />
          <path d="M10 73H150M10 98H150" stroke="#140c06" strokeWidth="2.200" />
          <path d="M14 53H146M14 78H146M14 103H146" stroke="#a57a4e" strokeWidth="1.400" opacity=".8" />
          <path d="M10 48H28V122H10ZM132 48H150V122H132Z" fill="#8f6440" stroke="#140c06" strokeWidth="2.600" />
          <g className="e-crate-lid">
            <path d="M4 32H156V50H4Z" fill="#96693f" stroke="#140c06" strokeWidth="3" />
            <path d="M8 36H152" stroke="#c79a68" strokeWidth="1.600" />
          </g>
          {strapped && (
            <g>
              <path d="M60 30V122M100 30V122" stroke="#0c0b0d" strokeWidth="13" />
              <path d="M60 30V122M100 30V122" stroke="#5e5c65" strokeWidth="8" />
            </g>
          )}
        </svg>
        <span className="e-crate-logo">
          <Logo kind="app" name={name} hint={image} size={38} />
        </span>
        {fragile && <span className="e-crate-care">{fragile}</span>}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

/* ── The hold: everything that is kept, at its true size ── */

export interface Cargo {
  id: string;
  name: string;
  size: number;
  free: boolean;
}
interface Placed extends Cargo {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Squarified: row after row along the short side, each piece as square as it can be. */
function stow(list: Cargo[], W: number, H: number): Placed[] {
  const total = list.reduce((n, c) => n + c.size, 0);
  if (!total || W < 10) return [];
  const area = (c: Cargo) => (c.size / total) * W * H;
  const out: Placed[] = [];
  let [x, y, w, h] = [0, 0, W, H];
  let left = [...list].sort((a, b) => b.size - a.size);
  const worst = (row: Cargo[], side: number) => {
    const s = row.reduce((n, c) => n + area(c), 0);
    return Math.max(...row.map((c) => Math.max((side * side * area(c)) / (s * s), (s * s) / (side * side * area(c)))));
  };
  while (left.length) {
    const side = Math.min(w, h);
    const row = [left[0]!];
    let i = 1;
    while (i < left.length && worst([...row, left[i]!], side) <= worst(row, side)) row.push(left[i++]!);
    const deep = row.reduce((n, c) => n + area(c), 0) / side;
    let at = 0;
    for (const c of row) {
      const long = area(c) / deep;
      out.push(w >= h ? { ...c, x, y: y + at, w: deep, h: long } : { ...c, x: x + at, y, w: long, h: deep });
      at += long;
    }
    if (w >= h) (x += deep, w -= deep);
    else (y += deep, h -= deep);
    left = left.slice(row.length);
  }
  return out;
}

/** Used pieces are solid; those nobody uses are only outlined, and can be taken. */
export function Hold({ list, picked, kind, label, onPress }: { list: Cargo[]; picked: Set<string>; kind: "image" | "volume"; label: string; onPress: (c: Cargo) => void }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const H = W < 560 ? 340 : 300;
  const main = list.filter((c) => c.size > 0);
  return (
    <div ref={ref} className="e-hold night" data-kind={kind} role="group" aria-label={label} style={{ height: H }}>
      {stow(main, W - 4, H - 4).map((c) => {
        const big = c.w > 70 && c.h > 38;
        return (
          <button
            key={c.id}
            type="button"
            className="e-cargo"
            data-free={c.free || undefined}
            aria-pressed={c.free ? picked.has(c.id) : undefined}
            aria-label={`${c.name}, ${bytes(c.size)}`}
            title={`${c.name}, ${bytes(c.size)}`}
            tabIndex={c.w * c.h < 900 ? -1 : 0}
            style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
            onClick={() => onPress(c)}
          >
            {big && (
              <span>
                <b>{c.name.replace(/^.*\//, "").replace(/@sha256.*/, "")}</b>
                {c.h > 58 && <i className="num">{bytes(c.size)}</i>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
