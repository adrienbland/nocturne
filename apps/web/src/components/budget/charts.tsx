import type { BudgetForecastDay, BudgetOverview, BudgetReport } from "@nocturne/shared";
import { useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { euro, fmtDay, fmtDayFull, fmtDayShort, fmtMonth, thisMonth } from "./data";
import { useCategoryName, useWidth } from "./parts";

/*
 * Drawn like the rest of Nocturne: what has happened is solid, what has not is only hatched.
 * Each chart is one stop in the page's tab order; arrow keys move along it, and the value is read aloud.
 */
const v = (name: string) => `rgb(var(--${name}))`;
export const C = { ink: v("ink-950"), grid: v("ink-700"), axis: v("ink-550"), ivory: v("ivory-100"), pale: v("ivory-300"), soft: v("ivory-500"), faint: v("ivory-600"), sage: v("sage-500"), ember: v("ember-500"), crimson: v("crimson-500"), loss: v("loss-500") };

export function Hatch({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
      <line x1="0" x2="0" y1="0" y2="5" stroke={color} strokeWidth="1.4" />
    </pattern>
  );
}
/** 1, 2 or 5 × 10ⁿ euros, about `n` steps between the two. */
export function ticks(min: number, max: number, n: number): number[] {
  const raw = Math.max(1, (max - min) / 100 / n);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((k) => k * p >= raw) ?? 10) * p * 100;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v);
  return out;
}

/** Pointer and arrow keys choose one of `n` places along the x axis. */
export function useCursor(n: number, at: (x: number) => number) {
  const [i, setI] = useState<number | null>(null);
  const clamp = (v: number) => Math.max(0, Math.min(n - 1, v));
  return {
    i: i === null ? null : clamp(i),
    props: {
      tabIndex: 0,
      role: "slider" as const,
      "aria-valuemin": 0,
      "aria-valuemax": n - 1,
      "aria-valuenow": i ?? 0,
      onPointerMove: (e: PointerEvent<HTMLElement>) => setI(clamp(at(e.clientX - e.currentTarget.getBoundingClientRect().left))),
      onPointerDown: (e: PointerEvent<HTMLElement>) => setI(clamp(at(e.clientX - e.currentTarget.getBoundingClientRect().left))),
      onPointerLeave: (e: PointerEvent<HTMLElement>) => e.pointerType === "mouse" && setI(null),
      onFocus: () => setI((v) => v ?? 0),
      onBlur: () => setI(null),
      onKeyDown: (e: KeyboardEvent) => {
        const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 7, PageDown: -7 }[e.key];
        if (d) setI(clamp((i ?? 0) + d));
        else if (e.key === "Home") setI(0);
        else if (e.key === "End") setI(n - 1);
        else if (e.key === "Escape" && i !== null) setI(null);
        else return;
        e.preventDefault();
      },
    },
  };
}
export function Tip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const w = 220;
  return (
    <div className="panel pointer-events-none absolute top-0 z-10 px-3 py-2.5 text-[13px] shadow-lift" style={{ width: w, left: x + w + 16 > width ? Math.max(0, x - w - 12) : x + 12 }}>
      {children}
    </div>
  );
}
export const TipLine = ({ label, children, strong = false }: { label: ReactNode; children: ReactNode; strong?: boolean }) => (
  <p className="flex justify-between gap-3 leading-6">
    <span className="min-w-0 truncate text-ivory-400">{label}</span>
    <span className={`num whitespace-nowrap ${strong ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{children}</span>
  </p>
);

/** The days to come: the certain balance as a stair, the usual spending hatched under it. */
export function ForecastChart({ days, payday, without }: { days: BudgetForecastDay[]; payday: string; /** The same days without the changes being tried. */ without?: BudgetForecastDay[] }) {
  const t = useT();
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = width < 560 ? 220 : 280;
  const pad = { t: 22, b: 30 };
  const n = days.length;
  const x = (i: number) => (i / (n - 1)) * (width - 2) + 1;
  const all = without ? [...days, ...without] : days;
  const lo = Math.min(0, ...all.map((d) => Math.min(d.likely, d.certain)));
  const hi = Math.max(10_000, ...all.map((d) => Math.max(d.likely, d.certain)));
  // Six months do not leave room for "1er janv." under each one.
  const long = n > 95;
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const cur = useCursor(n, (px) => Math.round((px / width) * (n - 1)));
  const d = cur.i === null ? null : days[cur.i]!;
  const certain = days.map((p, i) => `${i ? `H${x(i).toFixed(1)}V` : `M${x(0)} `}${y(p.certain).toFixed(1)}`).join("");
  // The usual spending slopes day after day; a known payment or the pay is a step, as on the certain line.
  const points = days.flatMap((p, i) => {
    const step = i ? p.events.reduce((s, e) => s + e.cents, 0) : 0;
    return [...(step ? [[x(i), y(p.likely - step)]] : []), [x(i), y(p.likely)]].map(([a, b]) => `${a!.toFixed(1)} ${b!.toFixed(1)}`);
  });
  const likely = `M${points.join("L")}`;
  const back = `L${[...points].reverse().join("L")}`;
  const before = without ? `M${without.map((p, i) => `${x(i).toFixed(1)} ${y(p.likely).toFixed(1)}`).join("L")}` : null;
  const pay = days.findIndex((p) => p.date === payday);
  // How far the usual spending may be off, up to the pay: after it, everything can change.
  const near = days.slice(0, (pay > 0 ? pay : Math.min(n - 1, 31)) + 1);
  const band = without ? null : `M${near.map((p, i) => `${x(i).toFixed(1)} ${y(Math.max(lo, p.low)).toFixed(1)}`).join("L")}L${near.map((p, i) => `${x(i).toFixed(1)} ${y(Math.min(hi, p.high)).toFixed(1)}`).reverse().join("L")}Z`;
  const say = (p: BudgetForecastDay) => `${fmtDayFull(p.date)} : ${euro(p.likely, { round: true })}${p.events.map((e) => `, ${e.label} ${euro(e.cents, { sign: true })}`).join("")}`;
  return (
    <div>
      <div ref={ref} className="relative touch-pan-y select-none" {...cur.props} aria-label={t("budget.forecast")} aria-valuetext={say(d ?? days[0]!)}>
        {width > 0 && (
          <svg width={width} height={h} className="block overflow-visible" aria-hidden="true">
            <defs>
              <Hatch id={id} color={C.axis} />
            </defs>
            {ticks(lo, hi, 4).map((v) => (
              <g key={v}>
                <line x1="0" x2={width} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.axis : C.grid} />
              </g>
            ))}
            <path d={`${certain}${back}Z`} fill={`url(#${id})`} />
            {band && <path d={band} fill={C.ivory} fillOpacity=".1" />}
            {pay > 0 && (
              <g>
                <line x1={x(pay)} x2={x(pay)} y1={pad.t - 6} y2={h - pad.b} stroke={C.soft} strokeDasharray="2 4" />
                <text x={x(pay) + (x(pay) > width - 60 ? -6 : 6)} textAnchor={x(pay) > width - 60 ? "end" : "start"} y={pad.t - 9} fontSize="12" fill={C.pale}>
                  {t("budget.payday")}
                </text>
              </g>
            )}
            {before && <path d={before} fill="none" stroke={C.ember} strokeWidth="1.5" strokeDasharray="5 4" strokeLinejoin="round" />}
            <path d={likely} fill="none" stroke={C.soft} strokeWidth="1.5" strokeLinejoin="round" />
            <path d={certain} fill="none" stroke={C.ivory} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {/* Below zero: what the bank would refuse. */}
            {lo < 0 && (
              <g>
                <clipPath id={`${id}neg`}>
                  <rect x="0" y={y(0)} width={width} height={h} />
                </clipPath>
                <path d={certain} fill="none" stroke={C.loss} strokeWidth="2.5" clipPath={`url(#${id}neg)`} />
              </g>
            )}
            {/* Over the curves, edged with the page's colour: a pay day close to the left would cross them. */}
            {ticks(lo, hi, 4).map((v) => (
              <text key={v} x="0" y={y(v) - 5} className="num" fontSize="12" fill={C.soft} stroke={C.ink} strokeWidth="4" paintOrder="stroke">
                {euro(v, { round: true })}
              </text>
            ))}
            {days.map((p, i) => {
              const sum = p.events.reduce((s, e) => s + e.cents, 0);
              return sum ? <line key={p.date} x1={x(i)} x2={x(i)} y1={h - pad.b} y2={h - pad.b + (sum > 0 ? 8 : 5)} stroke={sum > 0 ? C.sage : C.ivory} strokeWidth="2" /> : null;
            })}
            {days.map((p, i) =>
              p.date.endsWith("-01") || i === 0 ? (
                <text key={p.date} x={x(i)} y={h - 4} textAnchor={i === 0 ? "start" : i > n - 5 ? "end" : "middle"} fontSize="12" fill={C.soft} opacity={i > 0 && x(i) < 96 ? 0 : 1}>
                  {i === 0 ? t("home.today") : long ? fmtDay(p.date, { month: "short" }).replace(".", "") : fmtDayShort(p.date)}
                </text>
              ) : null,
            )}
            {d && cur.i !== null && (
              <g>
                <line x1={x(cur.i)} x2={x(cur.i)} y1={pad.t} y2={h - pad.b} stroke={C.ivory} strokeOpacity=".5" />
                <circle cx={x(cur.i)} cy={y(d.likely)} r="4.5" fill={C.soft} stroke={C.ink} strokeWidth="2" />
                <circle cx={x(cur.i)} cy={y(d.certain)} r="4.5" fill={C.ivory} stroke={C.ink} strokeWidth="2" />
              </g>
            )}
          </svg>
        )}
        {d && cur.i !== null && (
          <Tip x={x(cur.i)} width={width}>
            <p className="mb-1 text-ivory-100 first-letter:uppercase">{fmtDayFull(d.date)}</p>
            <TipLine label={t("budget.likely")} strong>
              {euro(d.likely, { round: true })}
            </TipLine>
            {without?.[cur.i] && <TipLine label={t("budget.whatIfWithout")}>{euro(without[cur.i]!.likely, { round: true })}</TipLine>}
            {band && cur.i > 0 && cur.i < near.length && (
              <TipLine label={t("budget.between")}>
                {euro(d.low, { round: true })} / {euro(d.high, { round: true })}
              </TipLine>
            )}
            <TipLine label={t("budget.certain")}>{euro(d.certain, { round: true })}</TipLine>
            {d.events.slice(0, 5).map((e, k) => (
              <TipLine key={k} label={e.label}>
                {euro(e.cents, { sign: true })}
              </TipLine>
            ))}
          </Tip>
        )}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-5 bg-ivory-100" /> {t("budget.certainLong")}
        </li>
        <li className="flex items-center gap-2">
          <span className="hatch h-3 w-5 border-b-2 border-ivory-500 text-ivory-600" /> {t("budget.likelyLong")}
        </li>
        {!without && (
          <li className="flex items-center gap-2">
            <span className="h-3 w-5 bg-ivory-100/[.12]" /> {t("budget.bandLong")}
          </li>
        )}
        {without && (
          <li className="flex items-center gap-2">
            <span className="w-5 border-t-2 border-dashed border-ember-500" /> {t("budget.whatIfWithoutLong")}
          </li>
        )}
      </ul>
    </div>
  );
}

/** Twelve months: solid is spent, hatched is what stayed, ember what went beyond the income. */
export function MonthsChart({ months, onPick }: { months: BudgetOverview["months"]; onPick?: (month: string) => void }) {
  const t = useT();
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = 230;
  const pad = { t: 16, b: 26 };
  const left = 48;
  const slot = Math.max(1, width - left) / months.length;
  const bar = Math.min(24, slot * 0.62);
  const hi = Math.max(10_000, ...months.map((m) => Math.max(m.income, m.spent)));
  const y = (v: number) => pad.t + (1 - Math.max(0, v) / hi) * (h - pad.t - pad.b);
  const cur = useCursor(months.length, (px) => Math.floor((px - left) / slot));
  const m = cur.i === null ? null : months[cur.i]!;
  /** Square on its base, rounded where the value ends. */
  const col = (x: number, from: number, to: number) => {
    const [a, b] = [y(from), y(to)];
    const r = Math.min(3, a - b);
    return `M${x} ${a}V${b + r}Q${x} ${b} ${x + r} ${b}H${x + bar - r}Q${x + bar} ${b} ${x + bar} ${b + r}V${a}Z`;
  };
  return (
    <div>
      <div
        ref={ref}
        className="relative touch-pan-y select-none"
        {...cur.props}
        onClick={onPick && (() => m && matchMedia("(pointer: fine)").matches && onPick(m.month))}
        aria-label={t("budget.months")}
        aria-valuetext={((p) => `${fmtMonth(p.month)} : ${t("budget.income")} ${euro(p.income, { round: true })}, ${t("budget.spent")} ${euro(p.spent, { round: true })}`)(m ?? months[0]!)}
      >
        {width > 0 && (
          <svg width={width} height={h} className="block" aria-hidden="true">
            <defs>
              <Hatch id={id} color={C.faint} />
            </defs>
            {ticks(0, hi, 3).map((v) => (
              <g key={v}>
                <line x1={left} x2={width} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.axis : C.grid} />
                {v > 0 && (
                  <text x="0" y={y(v) + 4} className="num" fontSize="12" fill={C.soft}>
                    {euro(v, { round: true })}
                  </text>
                )}
              </g>
            ))}
            {months.map((p, i) => {
              const x = left + i * slot + (slot - bar) / 2;
              // The month under way still waits for its pay: nothing to flag yet.
              const over = p.spent > p.income && p.income > 0 && p.month !== thisMonth();
              const inside = over ? p.income : p.spent;
              return (
                <g key={p.month} opacity={cur.i === null || cur.i === i ? 1 : 0.45} style={{ transition: "opacity .15s" }}>
                  {p.income > p.spent && <path d={col(x, Math.max(0, p.spent), p.income)} fill={`url(#${id})`} stroke={C.faint} strokeWidth="1" />}
                  {over && <path d={col(x, inside, p.spent)} fill={C.ember} />}
                  {p.spent > 0 && <path d={col(x, 0, inside)} fill={C.ivory} />}
                  {over && <rect x={x} y={y(inside) - 1} width={bar} height="2" fill={C.ink} />}
                  <text x={x + bar / 2} y={h - 6} textAnchor="middle" fontSize="12" fill={p.month === thisMonth() ? C.ivory : C.soft}>
                    {slot >= 13 ? fmtDay(p.month, { month: slot < 38 ? "narrow" : "short" }).replace(".", "") : p.month.endsWith("-01") ? p.month.slice(0, 4) : ""}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
        {m && cur.i !== null && (
          <Tip x={left + (cur.i + 0.5) * slot} width={width}>
            <p className="mb-1 text-ivory-100 first-letter:uppercase">{fmtMonth(m.month)}</p>
            <TipLine label={t("budget.income")}>{euro(m.income, { round: true })}</TipLine>
            <TipLine label={t("budget.spent")}>{euro(m.spent, { round: true })}</TipLine>
            {(m.income >= m.spent || m.month !== thisMonth()) && (
              <TipLine label={m.income >= m.spent ? t("budget.kept") : t("budget.beyond")} strong>
                {euro(Math.abs(m.income - m.spent), { round: true })}
              </TipLine>
            )}
          </Tip>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-[2px] bg-ivory-100" /> {t("budget.spent")}
        </li>
        <li className="flex items-center gap-2">
          <span className="hatch size-3 rounded-[2px] text-ivory-600 ring-1 ring-inset ring-ivory-600" /> {t("budget.kept")}
        </li>
        <li className="flex items-center gap-2">
          <span className="size-3 rounded-[2px] bg-ember-500" /> {t("budget.beyond")}
        </li>
      </ul>
    </div>
  );
}

/** This month by category; the notch is the average of the last three months, hatched until reached. */
export function CategoryBars({ rows, limit }: { rows: BudgetOverview["categories"]; limit?: number }) {
  const t = useT();
  const { name } = useCategoryName();
  const shown = limit ? rows.slice(0, limit) : rows;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.average)));
  const pct = (v: number) => `${(Math.max(0, v) / max) * 100}%`;
  return (
    <ul>
      {shown.map((r) => {
        const gap = r.spent - r.average;
        return (
          <li key={r.categoryId ?? "none"} className="row">
            <Link
              href={`/budget/operations?category=${r.categoryId ?? "none"}&month=${thisMonth()}`}
              className="group block py-3"
              aria-label={`${name(r.categoryId)} : ${euro(r.spent)}, ${t("budget.average")} ${euro(r.average)}`}
            >
              <span className="flex items-baseline justify-between gap-4 text-[15px]">
                <span className="min-w-0 truncate text-ivory-200 group-hover:text-ivory-50">{name(r.categoryId)}</span>
                <span className="flex shrink-0 items-baseline gap-3">
                  {/* Only a real gap is worth a number: 10 % and 10 €. */}
                  {r.average > 0 && gap > Math.max(1000, r.average / 10) && <span className="num text-[13px] text-ember-400">{euro(gap, { round: true, sign: true })}</span>}
                  <span className="num w-24 text-right text-ivory-50">{euro(r.spent)}</span>
                </span>
              </span>
              <span className="relative mt-2 block h-2">
                <span className="hatch absolute inset-y-0 left-0 rounded-r-[2px] text-ivory-600/70" style={{ width: pct(r.average) }} />
                <span className="absolute inset-y-0 left-0 rounded-r-[2px] bg-ivory-200 transition-colors group-hover:bg-ivory-50" style={{ width: pct(r.spent) }} />
                {r.average > 0 && <span className="absolute -inset-y-1 w-0.5 bg-ivory-500 ring-2 ring-ink-950" style={{ left: `calc(${pct(r.average)} - 1px)` }} />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** One small bar per month, on the scale of the row: the shape of a category through the year. */
export function MonthBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const [ref, width] = useWidth<HTMLSpanElement>();
  const slot = width / values.length;
  const bar = Math.max(1, Math.min(14, slot - 2));
  return (
    <span ref={ref} className="block h-7 w-full" aria-hidden="true">
      {width > 0 && (
        <svg width={width} height="28" className="block">
          <line x1="0" x2={width} y1="27.5" y2="27.5" stroke={C.grid} />
          {values.map((v, i) => {
            const h = v > 0 ? Math.max(1.5, (v / max) * 26) : 0;
            return h ? <rect key={i} x={i * slot + (slot - bar) / 2} y={27 - h} width={bar} height={h} rx={Math.min(1.5, bar / 3)} className="fill-ivory-300 transition-colors group-hover:fill-ivory-50" /> : null;
          })}
        </svg>
      )}
    </span>
  );
}

/** Everything owned at the end of each month; the savings alone under it. */
export function WorthChart({ points, name }: { points: BudgetReport["worth"]; name?: string }) {
  const t = useT();
  const all = name ?? t("budget.worthAll");
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = 230;
  const pad = { t: 18, b: 26, r: width < 560 ? 6 : 112 };
  const n = points.length;
  const x = (i: number) => 2 + (n < 2 ? 0 : (i / (n - 1)) * (width - pad.r - 4));
  const some = points.some((p) => p.savings !== 0);
  const lo = Math.min(0, ...points.map((p) => Math.min(p.cents, p.savings)));
  const hi = Math.max(10_000, ...points.map((p) => Math.max(p.cents, p.savings)));
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const cur = useCursor(n, (px) => Math.round(((px - 2) / Math.max(1, width - pad.r - 4)) * (n - 1)));
  const p = cur.i === null ? null : points[cur.i]!;
  const line = (k: "cents" | "savings") => `M${points.map((q, i) => `${x(i).toFixed(1)} ${y(q[k]).toFixed(1)}`).join("L")}`;
  const last = points[n - 1]!;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(width / 64))));
  // The two names at the end of the lines, kept apart.
  const [ya, yb] = [y(last.cents), y(last.savings)];
  const close = Math.abs(ya - yb) < 16;
  return (
    <div>
      <div ref={ref} className="relative touch-pan-y select-none" {...cur.props} aria-label={name ?? t("budget.worth")} aria-valuetext={((q) => `${fmtMonth(q.month)} : ${euro(q.cents, { round: true })}${some ? `, ${t("budget.worthSavings")} ${euro(q.savings, { round: true })}` : ""}`)(p ?? last)}>
        {width > 0 && (
          <svg width={width} height={h} className="block overflow-visible" aria-hidden="true">
            {ticks(lo, hi, 3).map((v) => (
              <g key={v}>
                <line x1="0" x2={width - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? C.axis : C.grid} />
              </g>
            ))}
            {some && <path d={line("savings")} fill="none" stroke={C.soft} strokeWidth="1.5" strokeDasharray="1 4" strokeLinecap="round" />}
            <path d={line("cents")} fill="none" stroke={C.ivory} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {ticks(lo, hi, 3).map((v) => (
              <text key={v} x="0" y={y(v) - 5} className="num" fontSize="12" fill={C.soft} stroke={C.ink} strokeWidth="4" strokeLinejoin="round" paintOrder="stroke">
                {euro(v, { round: true })}
              </text>
            ))}
            <circle cx={x(n - 1)} cy={ya} r="4" fill={C.ivory} stroke={C.ink} strokeWidth="2" />
            {width >= 560 && (
              <>
                <text x={x(n - 1) + 10} y={ya + (close ? -4 : 4)} fontSize="12" fill={C.ivory}>
                  {all}
                </text>
                {some && (
                  <text x={x(n - 1) + 10} y={yb + (close ? 12 : 4)} fontSize="12" fill={C.soft}>
                    {t("budget.worthSavings")}
                  </text>
                )}
              </>
            )}
            {points.map((q, i) =>
              (n - 1 - i) % every === 0 ? (
                <text key={q.month} x={x(i)} y={h - 5} textAnchor={i === 0 ? "start" : i === n - 1 && width < 560 ? "end" : "middle"} fontSize="12" fill={C.soft}>
                  {fmtDay(q.month, { month: "short" }).replace(".", "")}
                  {q.month.endsWith("-01") || n > 18 ? ` ${q.month.slice(2, 4)}` : ""}
                </text>
              ) : null,
            )}
            {p && cur.i !== null && (
              <g>
                <line x1={x(cur.i)} x2={x(cur.i)} y1={pad.t} y2={h - pad.b} stroke={C.ivory} strokeOpacity=".5" />
                <circle cx={x(cur.i)} cy={y(p.cents)} r="4.5" fill={C.ivory} stroke={C.ink} strokeWidth="2" />
              </g>
            )}
          </svg>
        )}
        {p && cur.i !== null && (
          <Tip x={x(cur.i)} width={width}>
            <p className="mb-1 text-ivory-100 first-letter:uppercase">{fmtMonth(p.month)}</p>
            <TipLine label={all} strong>
              {euro(p.cents, { round: true })}
            </TipLine>
            {some && <TipLine label={t("budget.worthSavings")}>{euro(p.savings, { round: true })}</TipLine>}
          </Tip>
        )}
      </div>
      {some && width > 0 && width < 560 && (
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
          <li className="flex items-center gap-2">
            <span className="h-0.5 w-5 bg-ivory-100" /> {t("budget.worthAll")}
          </li>
          <li className="flex items-center gap-2">
            <span className="w-5 border-t-2 border-dotted border-ivory-500" /> {t("budget.worthSavings")}
          </li>
        </ul>
      )}
    </div>
  );
}
