import type { BudgetForecastDay, BudgetInsights, BudgetOverview, BudgetReport } from "@nocturne/shared";
import { useId, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { Said, useWalk, useWidth } from "../../charts";
import { addMonth, euro, fmtDay, fmtDayFull, fmtDayShort, fmtMonth, operationsLink, thisMonth } from "../data";
import { useCategoryName } from "../parts";
import { GOLD } from "./pieces";

/*
 * The drawings of the money that the common charts cannot say: a balance that goes under zero, a month
 * made of what stayed and what went. They walk and speak like the others (components/charts/walk.tsx):
 * solid gold is money that stays, hatched is gone or only expected, crimson is now or beyond the means.
 */
const v = (name: string) => `rgb(var(--${name}))`;
const INK = v("ink-950");
const SOFT = v("ivory-500");
const short = (cents: number) => euro(cents, { round: true });

/** 1, 2 or 5 × 10ⁿ euros, about `n` steps between the two. */
function ticks(min: number, max: number, n: number): number[] {
  const raw = Math.max(1, (max - min) / 100 / n);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((k) => k * p >= raw) ?? 10) * p * 100;
  const out: number[] = [];
  for (let c = Math.ceil(min / step) * step; c <= max; c += step) out.push(c);
  return out;
}
const Grid = ({ list, y, w }: { list: number[]; y: (c: number) => number; w: number }) => (
  <g className="chart-frame">
    {list.map((c) => (
      <line key={c} x1="0" x2={w} y1={y(c)} y2={y(c)} className={c ? "" : "chart-ground"} />
    ))}
  </g>
);
/** Written last, edged with the page: a line may pass behind them. */
const Marks = ({ list, y }: { list: number[]; y: (c: number) => number }) => (
  <g className="chart-frame">
    {list.map((c) => (
      <text key={c} x="0" y={y(c) - 5}>
        {short(c)}
      </text>
    ))}
  </g>
);
export const Row = ({ label, children, strong = false }: { label: ReactNode; children: ReactNode; strong?: boolean }) => (
  <span className="flex justify-between gap-5 whitespace-nowrap leading-6">
    <span className="max-w-[11rem] truncate text-ivory-400">{label}</span>
    <span className={`num ${strong ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{children}</span>
  </span>
);
export const Legend = ({ items }: { items: [mark: ReactNode, text: ReactNode][] }) => (
  <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
    {items.map(([mark, text], i) => (
      <li key={i} className="flex items-center gap-2 first-letter:uppercase">
        {mark}
        {text}
      </li>
    ))}
  </ul>
);
export const GoldMark = () => <span className="size-3 shrink-0 rounded-[2px]" style={{ background: GOLD.mid, boxShadow: `inset 0 2px 0 ${GOLD.lit}` }} />;
export const GoneMark = () => <span className="hatch size-3 shrink-0 text-ivory-400 ring-1 ring-inset ring-ivory-500/60" />;
export const RedMark = () => <span className="size-3 shrink-0 bg-crimson-500" />;
export const Stroke = ({ kind = "solid", className = "border-ivory-100" }: { kind?: "solid" | "dashed" | "dotted"; className?: string }) => <span className={`w-5 shrink-0 border-t-2 ${className}`} style={{ borderStyle: kind }} />;

/** The days to come: what is certain as a stair cut in gold, the usual spending hatched off it. */
export function Tide({ days, payday, without }: { days: BudgetForecastDay[]; payday: string; /** The same days without the changes being tried. */ without?: BudgetForecastDay[] }) {
  const t = useT();
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = width < 560 ? 230 : 300;
  const pad = { t: 24, b: 30 };
  const n = days.length;
  // The amounts have their own column, as on the months.
  const side = 54;
  const wide = Math.max(1, width - side - 2);
  const x = (i: number) => side + (i / Math.max(1, n - 1)) * wide + 1;
  const all = without ? [...days, ...without] : days;
  const lo = Math.min(0, ...all.map((d) => Math.min(d.likely, d.certain)));
  const hi = Math.max(10_000, ...all.map((d) => Math.max(d.likely, d.certain)));
  // Six months do not leave room for "1er janv." under each one.
  const long = n > 95;
  const y = (c: number) => pad.t + (1 - (c - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const say = (p: BudgetForecastDay) => `${fmtDayFull(p.date)} : ${short(p.likely)}${p.events.map((e) => `, ${e.label} ${euro(e.cents, { sign: true })}`).join("")}`;
  const { at, props } = useWalk({ n, label: t("budget.forecast"), say: (i) => say(days[i]!), find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * width - side) / wide) * (n - 1)))) });
  const d = at === null ? null : days[at]!;
  const certain = days.map((p, i) => `${i ? `H${x(i).toFixed(1)}V` : `M${x(0)} `}${y(p.certain).toFixed(1)}`).join("");
  // The usual spending slopes day after day; a known payment or the pay is a step, as on the certain line.
  const points = days.flatMap((p, i) => {
    const step = i ? p.events.reduce((s, e) => s + e.cents, 0) : 0;
    return [...(step ? [[x(i), y(p.likely - step)]] : []), [x(i), y(p.likely)]].map(([a, b]) => `${a!.toFixed(1)} ${b!.toFixed(1)}`);
  });
  const likely = `M${points.join("L")}`;
  const back = `L${[...points].reverse().join("L")}`;
  const under = `${likely}L${x(n - 1).toFixed(1)} ${y(0).toFixed(1)}L${x(0)} ${y(0).toFixed(1)}Z`;
  const before = without ? `M${without.map((p, i) => `${x(i).toFixed(1)} ${y(p.likely).toFixed(1)}`).join("L")}` : null;
  const pay = days.findIndex((p) => p.date === payday);
  // How far the usual spending may be off, up to the pay: after it, everything can change.
  const near = days.slice(0, (pay > 0 ? pay : Math.min(n - 1, 31)) + 1);
  const band = without ? null : `M${near.map((p, i) => `${x(i).toFixed(1)} ${y(Math.max(lo, p.low)).toFixed(1)}`).join("L")}L${near.map((p, i) => `${x(i).toFixed(1)} ${y(Math.min(hi, p.high)).toFixed(1)}`).reverse().join("L")}Z`;
  const marks = ticks(lo, hi, 4);
  return (
    <div>
      <div {...props} ref={ref} style={{ height: h }}>
        {width > 0 && (
          <svg width={width} height={h} aria-hidden="true">
            <defs>
              <clipPath id={`${id}up`}>
                <rect x="0" y="0" width={width} height={y(0)} />
              </clipPath>
              <clipPath id={`${id}neg`}>
                <rect x="0" y={y(0)} width={width} height={h} />
              </clipPath>
            </defs>
            <Grid list={marks} y={y} w={width} />
            {/* The gold that should still be there. */}
            <g clipPath={`url(#${id}up)`}>
              <path d={under} fill="url(#v-coin)" opacity=".34" />
            </g>
            <path d={`${certain}${back}Z`} fill="url(#v-gone)" />
            {band && <path d={band} fill={v("ivory-100")} fillOpacity=".12" />}
            {pay > 0 && (
              <g>
                <line x1={x(pay)} x2={x(pay)} y1={pad.t - 6} y2={h - pad.b} stroke={GOLD.mid} strokeDasharray="2 4" />
                <text x={x(pay) + (x(pay) > width - 60 ? -6 : 6)} textAnchor={x(pay) > width - 60 ? "end" : "start"} y={pad.t - 11} style={{ fill: v("ivory-200") }}>
                  {t("budget.payday")}
                </text>
              </g>
            )}
            {before && <path d={before} fill="none" stroke={v("ember-500")} strokeWidth="1.5" strokeDasharray="5 4" strokeLinejoin="round" />}
            <path d={likely} fill="none" stroke={GOLD.lit} strokeWidth="1.8" strokeLinejoin="round" className="v-tide-line" />
            <path d={certain} className="chart-line" />
            {/* Below zero: what the bank would refuse. */}
            {lo < 0 && (
              <g clipPath={`url(#${id}neg)`}>
                <path d={certain} className="chart-line chart-hot" />
                <path d={likely} className="chart-line chart-hot" />
              </g>
            )}
            <Marks list={marks} y={y} />
            {days.map((p, i) => {
              const sum = p.events.reduce((s, e) => s + e.cents, 0);
              return sum ? <line key={p.date} x1={x(i)} x2={x(i)} y1={h - pad.b} y2={h - pad.b + (sum > 0 ? 9 : 5)} stroke={sum > 0 ? GOLD.mid : v("ivory-100")} strokeWidth="2.200" /> : null;
            })}
            {days.map((p, i) =>
              p.date.endsWith("-01") || i === 0 ? (
                <text key={p.date} x={x(i)} y={h - 4} textAnchor={i === 0 ? "start" : i > n - 5 ? "end" : "middle"} opacity={i > 0 && x(i) < side + 96 ? 0 : 1}>
                  {i === 0 ? t("home.today") : long ? fmtDay(p.date, { month: "short" }).replace(".", "") : fmtDayShort(p.date)}
                </text>
              ) : null,
            )}
            {at === null && <circle cx={x(0)} cy={y(days[0]!.certain)} r="4.500" className="chart-now" />}
            {d && (
              <g>
                <line x1={x(at!)} x2={x(at!)} y1={pad.t} y2={h - pad.b} className="chart-here" />
                <circle cx={x(at!)} cy={y(d.certain)} r="4" className="chart-dot" />
                <circle cx={x(at!)} cy={y(d.likely)} r="4.500" fill={GOLD.lit} stroke={INK} strokeWidth="2" />
              </g>
            )}
          </svg>
        )}
        {d && (
          <Said x={x(at!)} w={width} title={fmtDayFull(d.date)}>
            <Row label={t("budget.likely")} strong>
              {short(d.likely)}
            </Row>
            {without?.[at!] && <Row label={t("budget.whatIfWithout")}>{short(without[at!]!.likely)}</Row>}
            {band && at! > 0 && at! < near.length && (
              <Row label={t("budget.between")}>
                {short(d.low)} / {short(d.high)}
              </Row>
            )}
            <Row label={t("budget.certain")}>{short(d.certain)}</Row>
            {d.events.slice(0, 5).map((e, k) => (
              <Row key={k} label={e.label}>
                {euro(e.cents, { sign: true })}
              </Row>
            ))}
          </Said>
        )}
      </div>
      <Legend
        items={[
          [<Stroke />, t("budget.certainLong")],
          [<GoneMark />, t("budget.likelyLong")],
          without ? [<Stroke kind="dashed" className="border-ember-500" />, t("budget.whatIfWithoutLong")] : [<span className="h-3 w-5 bg-ivory-100/[.14]" />, t("budget.bandLong")],
        ]}
      />
    </div>
  );
}

/** Months as columns of coins: what stayed stands at the foot, what was spent is hatched over it, crimson what went beyond. */
export function Months({ months, onPick, picked, height = 240 }: { months: BudgetOverview["months"]; onPick?: (month: string) => void; /** The one that is open. */ picked?: string; height?: number }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = height;
  const pad = { t: 20, b: 26 };
  const n = months.length;
  // The amounts have their own column: they no longer sit on the first bar.
  const side = 58;
  const slot = Math.max(1, (width - side) / Math.max(1, n));
  const bar = Math.min(44, slot * 0.7);
  const k = bar / 19;
  const hi = Math.max(10_000, ...months.map((m) => Math.max(m.income, m.spent)));
  const y = (c: number) => pad.t + (1 - Math.max(0, c) / hi) * (h - pad.t - pad.b);
  const { at, props } = useWalk({
    n,
    label: t("budget.months"),
    onPick: onPick && ((i) => onPick(months[i]!.month)),
    say: (i) => `${fmtMonth(months[i]!.month)} : ${t("budget.income")} ${short(months[i]!.income)}, ${t("budget.spent")} ${short(months[i]!.spent)}`,
    find: (f) => Math.min(n - 1, Math.max(0, Math.floor((f * width - side) / slot))),
  });
  const m = at === null ? null : months[at]!;
  const marks = ticks(0, hi, 3);
  return (
    <div>
      <div {...props} ref={ref} style={{ height: h }}>
        {width > 0 && (
          <svg width={width} height={h} aria-hidden="true">
            <Grid list={marks} y={y} w={width} />
            {months.map((p, i) => {
              const x = side + i * slot + (slot - bar) / 2;
              const now = p.month === thisMonth();
              // The month under way still waits for its pay: nothing to flag yet.
              const over = p.spent > p.income && p.income > 0 && !now;
              const kept = Math.max(0, p.income - Math.max(0, p.spent));
              const top = over ? p.income : Math.max(p.spent + kept, 0);
              return (
                <g key={p.month} className="v-month" style={{ animationDelay: `${i * 28}ms` }} opacity={at === null || at === i ? 1 : 0.45}>
                  {p.month === picked && <rect x={x - 5} y={4} width={bar + 10} height={h - 4} rx="3" fill={v("ivory-100")} fillOpacity=".1" />}
                  <g opacity={p.month > thisMonth() && p.month !== picked ? 0.6 : 1}>
                  {top > kept && <rect x={x} y={y(top)} width={bar} height={Math.max(0, y(kept) - y(top))} fill="url(#v-gone)" stroke={v("ivory-500")} strokeOpacity=".8" />}
                  {over && <rect x={x} y={y(p.spent)} width={bar} height={Math.max(2, y(p.income) - y(p.spent) - 1)} fill={v("crimson-500")} />}
                  {kept > 0 && (
                    <g transform={`translate(${x} ${y(kept)}) scale(${k})`}>
                      <rect width="19" height={(y(0) - y(kept)) / k} fill="url(#v-coin)" />
                      <ellipse cx="9.500" cy=".4" rx="8.800" ry="2.200" fill={GOLD.lit} stroke={GOLD.line} strokeWidth=".9" />
                    </g>
                  )}
                  </g>
                  <text x={x + bar / 2} y={h - 6} textAnchor="middle" style={now || p.month === picked ? { fill: v("ivory-50"), fontWeight: 650 } : undefined}>
                    {slot >= 13 ? fmtDay(p.month, { month: slot < 38 ? "narrow" : "short" }).replace(".", "") : p.month.endsWith("-01") ? p.month.slice(0, 4) : ""}
                  </text>
                  {now && <rect x={x} y={h - 2} width={bar} height="2" fill={v("crimson-500")} />}
                </g>
              );
            })}
            <Marks list={marks.filter(Boolean)} y={y} />
          </svg>
        )}
        {m && (
          <Said x={side + (at! + 0.5) * slot} w={width} title={fmtMonth(m.month)}>
            <Row label={t("budget.income")}>{short(m.income)}</Row>
            <Row label={t("budget.spent")}>{short(m.spent)}</Row>
            {(m.income >= m.spent || m.month !== thisMonth()) && (
              <Row label={m.income >= m.spent ? t("budget.kept") : t("budget.beyond")} strong>
                {short(Math.abs(m.income - m.spent))}
              </Row>
            )}
          </Said>
        )}
      </div>
      <Legend
        items={[
          [<GoldMark />, t("budget.kept")],
          [<GoneMark />, t("budget.spent")],
          [<RedMark />, t("budget.beyond")],
        ]}
      />
    </div>
  );
}

/** What each month costs whatever one does, the rest, what was put aside; the line over it is what came in. */
export function Living({ months }: { months: BudgetInsights["living"] }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = 250;
  const pad = { t: 20, b: 26 };
  const n = months.length;
  const slot = Math.max(1, width / Math.max(1, n));
  const bar = Math.min(46, slot * 0.7);
  const pos = (c: number) => Math.max(0, c);
  const hi = Math.max(10_000, ...months.map((m) => Math.max(pos(m.fixed) + pos(m.variable) + pos(m.saved), m.income)));
  const y = (c: number) => pad.t + (1 - c / hi) * (h - pad.t - pad.b);
  const { at, props } = useWalk({
    n,
    label: t("budget.living"),
    say: (i) => `${fmtMonth(months[i]!.month)} : ${t("budget.fixed")} ${short(months[i]!.fixed)}, ${t("budget.variable")} ${short(months[i]!.variable)}`,
    find: (f) => Math.min(n - 1, Math.max(0, Math.floor(f * n))),
  });
  const m = at === null ? null : months[at]!;
  const marks = ticks(0, hi, 3);
  return (
    <div>
      <div {...props} ref={ref} style={{ height: h }}>
        {width > 0 && (
          <svg width={width} height={h} aria-hidden="true">
            <Grid list={marks} y={y} w={width} />
            {months.map((p, i) => {
              const x = i * slot + (slot - bar) / 2;
              const [f, r, s] = [pos(p.fixed), pos(p.variable), pos(p.saved)];
              return (
                <g key={p.month} className="v-month" style={{ animationDelay: `${i * 28}ms` }} opacity={at === null || at === i ? 1 : 0.45}>
                  <rect x={x} y={y(f)} width={bar} height={y(0) - y(f)} fill="url(#v-iron)" stroke="#111" strokeWidth=".8" />
                  <rect x={x} y={y(f + r)} width={bar} height={Math.max(0, y(f) - y(f + r) - 2)} fill="url(#v-gone)" stroke={v("ivory-500")} strokeOpacity=".8" />
                  {s > 0 && (
                    <g transform={`translate(${x} ${y(f + r + s)}) scale(${bar / 19})`}>
                      <rect width="19" height={Math.max(0, (y(f + r) - y(f + r + s) - 2) / (bar / 19))} fill="url(#v-coin)" />
                    </g>
                  )}
                  {p.income > 0 && <path d={`M${x - 4} ${y(p.income)}h${bar + 8}`} stroke={INK} strokeWidth="5" />}
                  {p.income > 0 && <path d={`M${x - 4} ${y(p.income)}h${bar + 8}`} stroke={v("ivory-50")} strokeWidth="2" />}
                  <text x={x + bar / 2} y={h - 6} textAnchor="middle">
                    {fmtDay(p.month, { month: slot < 38 ? "narrow" : "short" }).replace(".", "")}
                  </text>
                </g>
              );
            })}
            <Marks list={marks.filter(Boolean)} y={y} />
          </svg>
        )}
        {m && (
          <Said x={(at! + 0.5) * slot} w={width} title={fmtMonth(m.month)}>
            <Row label={t("budget.fixed")}>{short(m.fixed)}</Row>
            <Row label={t("budget.variable")}>{short(m.variable)}</Row>
            {m.saved !== 0 && <Row label={t("budget.putAside")}>{short(m.saved)}</Row>}
            <Row label={t("budget.income")} strong>
              {short(m.income)}
            </Row>
          </Said>
        )}
      </div>
      <Legend
        items={[
          [<span className="size-3 bg-[#4b4a52] ring-1 ring-inset ring-[#a5a4ab]/60" />, t("budget.fixedLong")],
          [<GoneMark />, t("budget.variableLong")],
          [<GoldMark />, t("budget.putAside")],
          [<Stroke className="border-ivory-50" />, t("budget.income")],
        ]}
      />
    </div>
  );
}

/** Everything owned at the end of each month; the savings alone stand under it in gold. */
export function Worth({ points, name, height = 240 }: { points: BudgetReport["worth"]; name?: string; height?: number }) {
  const t = useT();
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = height;
  const pad = { t: 20, b: 26 };
  const n = points.length;
  const some = points.some((p) => p.savings !== 0);
  const side = 56;
  const x = (i: number) => side + (n < 2 ? 0 : (i / (n - 1)) * (width - side - 8));
  const lo = Math.min(0, ...points.map((p) => Math.min(p.cents, p.savings)));
  const hi = Math.max(10_000, ...points.map((p) => Math.max(p.cents, p.savings)));
  const y = (c: number) => pad.t + (1 - (c - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const { at, props } = useWalk({
    n,
    label: name ?? t("budget.worth"),
    say: (i) => `${fmtMonth(points[i]!.month)} : ${short(points[i]!.cents)}${some ? `, ${t("budget.worthSavings")} ${short(points[i]!.savings)}` : ""}`,
    find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * width - side) / Math.max(1, width - side)) * (n - 1)))),
  });
  const p = at === null ? null : points[at]!;
  const line = (k: "cents" | "savings") => `M${points.map((q, i) => `${x(i).toFixed(1)} ${y(q[k]).toFixed(1)}`).join("L")}`;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(width / 64))));
  const marks = ticks(lo, hi, 3);
  const base = some ? "savings" : "cents";
  return (
    <div>
      <div {...props} ref={ref} style={{ height: h }}>
        {width > 0 && n > 0 && (
          <svg width={width} height={h} aria-hidden="true">
            <clipPath id={id}>
              <path d={`${line(base)}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} />
            </clipPath>
            <Grid list={marks} y={y} w={width} />
            <rect x="0" y="0" width={width} height={h - pad.b} fill="url(#v-coin)" opacity=".55" clipPath={`url(#${id})`} />
            {some && <path d={line("savings")} fill="none" stroke={GOLD.lit} strokeWidth="1.800" strokeLinejoin="round" />}
            <path d={line("cents")} className="chart-line" />
            <Marks list={marks} y={y} />
            {at === null && <circle cx={x(n - 1)} cy={y(points[n - 1]!.cents)} r="4.500" className="chart-now" />}
            {points.map((q, i) =>
              (n - 1 - i) % every === 0 ? (
                <text key={q.month} x={x(i)} y={h - 5} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
                  {fmtDay(q.month, { month: "short" }).replace(".", "")}
                  {q.month.endsWith("-01") || n > 18 ? ` ${q.month.slice(2, 4)}` : ""}
                </text>
              ) : null,
            )}
            {p && (
              <g>
                <line x1={x(at!)} x2={x(at!)} y1={pad.t} y2={h - pad.b} className="chart-here" />
                <circle cx={x(at!)} cy={y(p.cents)} r="4.500" className="chart-dot" />
              </g>
            )}
          </svg>
        )}
        {p && (
          <Said x={x(at!)} w={width} title={fmtMonth(p.month)}>
            <Row label={name ?? t("budget.worthAll")} strong>
              {short(p.cents)}
            </Row>
            {some && <Row label={t("budget.worthSavings")}>{short(p.savings)}</Row>}
          </Said>
        )}
      </div>
      {some && (
        <Legend
          items={[
            [<Stroke />, name ?? t("budget.worthAll")],
            [<GoldMark />, t("budget.worthSavings")],
          ]}
        />
      )}
    </div>
  );
}

/** This month against the others, day by day: hatched, the room between today and the usual month. */
export function Pace({ i: d }: { i: BudgetInsights }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const { now, before, usual } = d.pace;
  const n = Math.max(usual.length, before.length, now.length, 28);
  const h = 240;
  const pad = { t: 14, b: 26 };
  const hi = Math.max(10_000, ...now, ...before, ...usual);
  const side = 56;
  const x = (k: number) => side + (k / (n - 1)) * (width - side - 6);
  const y = (c: number) => pad.t + (1 - c / hi) * (h - pad.t - pad.b);
  const line = (l: number[]) => `M${l.map((c, k) => `${x(k).toFixed(1)} ${y(c).toFixed(1)}`).join("L")}`;
  const say = (k: number) => `${k + 1} : ${now[k] === undefined ? "" : `${t("budget.thisMonth")} ${short(now[k]!)}, `}${usual[k] === undefined ? "" : `${t("budget.usual")} ${short(usual[k]!)}`}`;
  const { at: k, props } = useWalk({ n, label: t("budget.pace"), say, find: (f) => Math.min(n - 1, Math.max(0, Math.round(((f * width - side) / Math.max(1, width - side)) * (n - 1)))) });
  const marks = ticks(0, hi, 3);
  const other = usual.length ? usual : before;
  const both = other.slice(0, now.length);
  const more = (now.at(-1) ?? 0) > (both.at(-1) ?? 0);
  return (
    <div>
      <div {...props} ref={ref} style={{ height: h }}>
        {width > 0 && (
          <svg width={width} height={h} aria-hidden="true">
            <Grid list={marks} y={y} w={width} />
            {both.length > 1 && <path d={`${line(now.slice(0, both.length))}L${both.map((c, i) => `${x(i).toFixed(1)} ${y(c).toFixed(1)}`).reverse().join("L")}Z`} fill={more ? v("ember-500") : GOLD.mid} fillOpacity=".2" />}
            {before.length > 1 && <path d={line(before)} fill="none" stroke={v("ink-500")} strokeWidth="1.500" strokeLinejoin="round" />}
            {usual.length > 1 && <path d={line(usual)} className="chart-line chart-expected" />}
            {now.length > 1 && <path d={line(now)} className="chart-line" style={{ strokeWidth: 2.6 }} />}
            <circle cx={x(now.length - 1)} cy={y(now.at(-1) ?? 0)} r="4.500" className="chart-now" />
            <Marks list={marks.filter(Boolean)} y={y} />
            {[1, 10, 20, n].map((day) => (
              <text key={day} x={x(day - 1)} y={h - 5} textAnchor={day === 1 ? "start" : day === n ? "end" : "middle"}>
                {day === 1 ? fmtDay(`${d.month}-01`, { day: "numeric", month: "short" }) : day}
              </text>
            ))}
            {k !== null && <line x1={x(k)} x2={x(k)} y1={pad.t} y2={h - pad.b} className="chart-here" />}
            {k !== null && now[k] !== undefined && <circle cx={x(k)} cy={y(now[k]!)} r="4.500" className="chart-dot" />}
          </svg>
        )}
        {k !== null && (
          <Said x={x(k)} w={width} title={t("budget.upTo", { n: k + 1 })}>
            {now[k] !== undefined && (
              <Row label={t("budget.thisMonth")} strong>
                {short(now[k]!)}
              </Row>
            )}
            {usual[k] !== undefined && <Row label={t("budget.usual")}>{short(usual[k]!)}</Row>}
            {before.length > 0 && <Row label={fmtMonth(addMonth(d.month, -1))}>{short(before[Math.min(k, before.length - 1)]!)}</Row>}
          </Said>
        )}
      </div>
      <Legend
        items={[
          [<Stroke />, t("budget.thisMonth")],
          ...(usual.length ? [[<Stroke kind="dotted" className="border-ivory-300" />, t("budget.usualLong")] as [ReactNode, string]] : []),
          ...(before.length ? [[<Stroke className="border-ink-500" />, fmtMonth(addMonth(d.month, -1))] as [ReactNode, string]] : []),
        ]}
      />
    </div>
  );
}

/** A bar that is an ingot: solid gold up to the amount, the usual month traced behind it. */
export function Ingots({ rows }: { rows: BudgetOverview["categories"] }) {
  const t = useT();
  const { name } = useCategoryName();
  const max = Math.max(1, ...rows.map((r) => Math.max(r.spent, r.average)));
  const pct = (c: number) => `${Math.max(0, (Math.max(0, c) / max) * 100)}%`;
  return (
    <ul className="space-y-1">
      {rows.map((r, i) => {
        const gap = r.spent - r.average;
        // Only a real gap is worth a number: 10 % and 10 €.
        const more = r.average > 0 && gap > Math.max(1000, r.average / 10);
        return (
          <li key={r.categoryId ?? "none"}>
            <Link href={operationsLink({ category: r.categoryId ?? "none", month: thisMonth() })} className="v-ingot group block rounded-[3px] py-2" aria-label={`${name(r.categoryId)} : ${euro(r.spent)}, ${t("budget.average")} ${euro(r.average)}`}>
              <span className="flex items-baseline justify-between gap-4 text-[15px]">
                <span className="min-w-0 truncate text-ivory-200 group-hover:text-ivory-50">{name(r.categoryId)}</span>
                <span className="flex shrink-0 items-baseline gap-3">
                  {more && <span className="num text-[13px] text-ember-400">{euro(gap, { round: true, sign: true })}</span>}
                  <span className="num w-24 text-right font-medium text-ivory-50">{euro(r.spent)}</span>
                </span>
              </span>
              <span className="relative mt-1.5 block h-[15px]">
                <span className="hatch absolute inset-y-[3px] left-0 text-ivory-500/70" style={{ width: pct(r.average) }} />
                {r.spent > 0 && <span className="v-ingot-bar" style={{ width: `max(9px, ${pct(r.spent)})`, animationDelay: `${i * 40}ms` }} />}
                {r.average > 0 && <span className="absolute -inset-y-0.5 w-[2px] bg-ivory-50 shadow-[0_0_0_2px_rgb(var(--ink-950))]" style={{ left: `calc(${pct(r.average)} - 1px)` }} />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
