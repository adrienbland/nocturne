import type { CSSProperties, ReactNode } from "react";
import { Link } from "wouter";
import { euro } from "../data";
import { Shop } from "../parts";
import { Pile } from "./pieces";

/** The shape of a row through the months: small columns, the highest one lit. */
export function Spark({ values, className = "" }: { values: number[]; className?: string }) {
  const max = Math.max(1, ...values);
  return (
    <span className={`flex h-9 items-end gap-[2px] ${className}`} aria-hidden="true">
      {values.map((v, i) => (
        <span key={i} className={`v-spark ${v === max ? "is-top" : ""}`} style={{ height: v > 0 ? `max(2px, ${(v / max) * 100}%)` : 1 }} />
      ))}
    </span>
  );
}

export interface Locker {
  id: string;
  name: string;
  href: string;
  cents: number;
  share: number;
  shareText: string;
  gap?: ReactNode;
  months?: number[];
}
/** A wall of lockers: the wider the door, the more it held. */
export function Lockers({ list }: { list: Locker[] }) {
  return (
    <ul className="v-lockers">
      {list.map((l) => (
        <li key={l.id} style={{ flexGrow: Math.max(4, Math.round(l.share * 100)), "--b": `${Math.round(150 + l.share * 520)}px` } as CSSProperties}>
          <Link href={l.href} className="v-locker group">
            <span className="v-locker-hinge" aria-hidden="true" />
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0 text-[15px] font-medium leading-tight text-ivory-100">{l.name}</span>
              <span className="num shrink-0 text-[13px] text-ivory-400">{l.shareText}</span>
            </span>
            <span className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5">
              <span className="figure text-[1.6rem] text-ivory-50">{euro(l.cents, { round: true })}</span>
              {l.gap}
            </span>
            {l.months && <Spark values={l.months} className="mt-auto pt-3" />}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export interface Stand {
  key: string;
  label: string;
  brand: string | null;
  value: number;
  big: string;
  small: string;
  href: string;
}
/** The first ones stand on their coins, as high as what they took; the others follow in a row. */
export function Podium({ list }: { list: Stand[] }) {
  const three = list.slice(0, 3);
  const most = Math.max(1, ...three.map((s) => s.value));
  // Second, first, third: as on a real one.
  const order = three.length === 3 ? [1, 0, 2] : three.map((_, i) => i);
  return (
    <div>
      <ol className="flex items-end">
        {order.map((i) => {
          const s = three[i]!;
          const h = Math.round(34 + 110 * (s.value / most));
          return (
            <li key={s.key} className="min-w-0 flex-1" style={{ order: 0 }}>
              <Link href={s.href} className="v-stand group block text-center" aria-label={`${i + 1}. ${s.label}, ${s.big}, ${s.small}`}>
                <span className="v-stand-shop mb-2.5 inline-block">
                  <Shop brand={s.brand} label={s.label} size={i ? 42 : 54} />
                </span>
                <span className="flex items-end justify-center" aria-hidden="true">
                  {[0, 1, 2].map((k) => (
                    <Pile key={k} level={1} h={h - (k === 1 ? 0 : 7)} seed={i * 3 + k} ghost={false} className="v-drop -mx-px w-[30%] max-w-9" />
                  ))}
                </span>
                <span className="v-ledge block" aria-hidden="true" />
                <span className="block px-1.5 pt-3">
                  <span className="flex h-9 items-start justify-center text-[14px] font-medium leading-tight text-ivory-100 group-hover:text-ivory-50"><span className="line-clamp-2">{s.label}</span></span>
                  <span className="figure mt-1 block text-[1.5rem] text-ivory-50">{s.big}</span>
                  <span className="mt-0.5 block text-[13px] text-ivory-400">{s.small}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {list.length > 3 && (
        <ol className="mt-7" start={4}>
          {list.slice(3).map((s) => (
            <li key={s.key}>
              <Link href={s.href} className="v-shop-row group flex min-h-14 items-center gap-3.5 rounded-[3px] px-1.5 py-2">
                <Shop brand={s.brand} label={s.label} size={30} />
                <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-200 group-hover:text-ivory-50">{s.label}</span>
                <span className="num text-right text-[15px] text-ivory-50">
                  {s.big}
                  <span className="block text-[13px] text-ivory-500">{s.small}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
