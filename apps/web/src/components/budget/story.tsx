import type { BudgetFlowMap, BudgetInsights } from "@nocturne/shared";
import { useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../i18n";
import { C, Hatch, ticks, Tip, TipLine, useCursor } from "./charts";
import { addMonth, euro, fmtDay, fmtDayFull, fmtMonth, monthEnd, operationsLink } from "./data";
import { useCategoryName, useWidth } from "./parts";

/* Where the money goes and what changed. Same rules as charts.tsx: solid is done, hatched is what is not spent. */

// ── The flow, from what came in to what it became ──
interface Node {
  key: string;
  label: string;
  cents: number;
  tone?: "saved" | "left";
  parts?: { id: string | null; cents: number }[];
}
const SLOT = 25;
/** One bar per node, each with room for its name whatever its size. */
function place(nodes: Node[], scale: number, height: number) {
  const slots = nodes.map((n) => Math.max(SLOT, n.cents * scale + 5));
  let y = Math.max(0, (height - slots.reduce((a, b) => a + b, 0)) / 2);
  return nodes.map((n, i) => {
    const h = Math.max(2, n.cents * scale);
    const at = { ...n, y: y + (slots[i]! - h) / 2, h, mid: y + slots[i]! / 2 };
    y += slots[i]!;
    return at;
  });
}
export function MoneyFlow({ f }: { f: BudgetFlowMap }) {
  const t = useT();
  const id = useId();
  const { name } = useCategoryName();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [open, setOpen] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const ins: Node[] = f.incomes.slice(0, 6).map((i) => ({ key: `i${i.id}`, label: name(i.id), cents: i.cents }));
  const more = f.incomes.slice(6).reduce((n, i) => n + i.cents, 0);
  if (more) ins.push({ key: "imore", label: t("budget.others"), cents: more });
  if (f.left < 0) ins.push({ key: "ileft", label: t("budget.fromAccount"), cents: -f.left, tone: "left" });
  if (f.saved < 0) ins.push({ key: "isaved", label: t("budget.fromSavings"), cents: -f.saved, tone: "saved" });
  const outs: Node[] = f.groups.slice(0, 9).map((g) => ({ key: `g${g.group}`, label: g.group || t("budget.none"), cents: g.cents, parts: g.categories }));
  const rest = f.groups.slice(9);
  if (rest.length) outs.push({ key: "gmore", label: t("budget.others"), cents: rest.reduce((n, g) => n + g.cents, 0), parts: rest.flatMap((g) => g.categories) });
  if (f.saved > 0) outs.push({ key: "saved", label: t("budget.putAside"), cents: f.saved, tone: "saved" });
  if (f.left > 0) outs.push({ key: "left", label: t("budget.stayed"), cents: f.left, tone: "left" });
  const total = Math.max(1, outs.reduce((n, o) => n + o.cents, 0));
  const height = Math.max(300, outs.length * 40);
  // The longest side decides: its bars and the least room of each name must fit.
  const fit = (nodes: Node[]) => {
    let k = height / total;
    for (let i = 0; i < 12; i++) {
      const need = nodes.reduce((n, x) => n + Math.max(SLOT, x.cents * k + 5), 0);
      if (need <= height) break;
      k *= height / need;
    }
    return k;
  };
  const scale = Math.min(fit(ins), fit(outs));
  const [left, right] = [place(ins, scale, height), place(outs, scale, height)];
  const bar = 7;
  const mid = Math.round(width * (width < 560 ? 0.4 : 0.42));
  const trunk = total * scale;
  const top = (height - trunk) / 2;
  const ribbon = (x1: number, a: number, x2: number, b: number, h1: number, h2: number) => {
    const m = (x1 + x2) / 2;
    return `M${x1} ${a}C${m} ${a} ${m} ${b} ${x2} ${b}V${b + h2}C${m} ${b + h2} ${m} ${a + h1} ${x1} ${a + h1}Z`;
  };
  const dim = (k: string) => (over && over !== k ? 0.35 : 1);
  const shown = right.find((r) => r.key === open);
  let a = top;
  let b = top;
  const color = (n: Node) => (n.tone === "saved" ? C.sage : n.tone === "left" ? `url(#${id})` : C.ivory);
  return (
    <div>
      <div ref={ref} className="relative select-none">
        {width > 0 && (
          <svg width={width} height={height} className="block" role="img" aria-label={`${t("budget.flow")} : ${outs.map((o) => `${o.label} ${euro(o.cents, { round: true })}`).join(", ")}`}>
            <defs>
              <Hatch id={id} color={C.faint} />
            </defs>
            {left.map((n) => {
              const h = n.cents * scale;
              const d = ribbon(bar, n.y, mid, a, n.h, h);
              a += h;
              return <path key={n.key} d={d} fill={color(n)} fillOpacity={n.tone === "left" ? 0.6 : 0.16} opacity={over ? 0.5 : 1} />;
            })}
            {right.map((n) => {
              const h = n.cents * scale;
              const d = ribbon(mid + bar, b, width - bar, n.y, h, n.h);
              b += h;
              return <path key={n.key} d={d} fill={color(n)} fillOpacity={n.tone === "left" ? 0.7 : n.tone ? 0.34 : over === n.key || open === n.key ? 0.34 : 0.15} opacity={dim(n.key)} className="transition-opacity duration-150" />;
            })}
            <rect x={mid} y={top} width={bar} height={trunk} fill={C.ivory} />
            {left.map((n) => (
              <rect key={n.key} x="0" y={n.y} width={bar} height={n.h} fill={n.tone === "saved" ? C.sage : n.tone === "left" ? C.faint : C.ivory} />
            ))}
            {right.map((n) => (
              <rect key={n.key} x={width - bar} y={n.y} width={bar} height={n.h} fill={n.tone === "saved" ? C.sage : n.tone === "left" ? C.faint : C.ivory} opacity={dim(n.key)} />
            ))}
            {left.map((n) => (
              <Name key={n.key} x={bar + 8} y={n.mid} label={n.label} cents={n.cents} room={mid - bar - 14} />
            ))}
          </svg>
        )}
        {width > 0 &&
          right.map((n) => (
            <button
              key={n.key}
              type="button"
              disabled={!n.parts}
              aria-expanded={n.parts ? open === n.key : undefined}
              onClick={() => setOpen(open === n.key ? null : n.key)}
              onPointerEnter={(e) => e.pointerType === "mouse" && setOver(n.key)}
              onPointerLeave={() => setOver(null)}
              onFocus={() => setOver(n.key)}
              onBlur={() => setOver(null)}
              className="absolute right-[7px] flex items-center justify-end gap-2 rounded-[3px] pl-2 pr-2 text-right text-[13px]"
              style={{ top: n.mid - Math.max(SLOT, Math.min(40, n.h)) / 2, height: Math.max(SLOT, Math.min(40, n.h)), maxWidth: width - mid - bar - 8 }}
            >
              <span className={`min-w-0 truncate [text-shadow:0_0_4px_rgb(var(--ink-950)),0_0_2px_rgb(var(--ink-950))] ${open === n.key ? "text-ivory-50 underline decoration-crimson-500 underline-offset-4" : "text-ivory-200"}`}>{n.label}</span>
              <span className="num shrink-0 text-ivory-50 [text-shadow:0_0_4px_rgb(var(--ink-950)),0_0_2px_rgb(var(--ink-950))]">{euro(n.cents, { round: true })}</span>
            </button>
          ))}
      </div>
      {shown?.parts ? (
        <ul className="mt-5 flex flex-wrap gap-1.5" aria-label={shown.label}>
          {shown.parts.map((c) => (
            <li key={c.id ?? "none"}>
              <Link href={operationsLink({ category: c.id ?? "none", from: f.from, to: f.to })} className="flex min-h-10 items-center gap-2 rounded-full bg-ivory-100/[.06] px-4 text-sm text-ivory-200 hover:bg-ivory-100/[.13]">
                {name(c.id)} <span className="num text-ivory-50">{euro(c.cents, { round: true })}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-[13px] text-ivory-500">{t("budget.flowHint")}</p>
      )}
    </div>
  );
}
function Name({ x, y, label, cents, room }: { x: number; y: number; label: string; cents: number; room: number }) {
  const max = Math.floor((room - 58) / 6.6);
  return (
    <text x={x} y={y + 4} fontSize="13" stroke={C.ink} strokeWidth="4" strokeLinejoin="round" paintOrder="stroke" fill={C.pale}>
      {label.length > max ? `${label.slice(0, Math.max(3, max - 1)).trim()}…` : label}
      <tspan dx="7" className="num" fill={C.ivory}>
        {euro(cents, { round: true })}
      </tspan>
    </text>
  );
}

// ── This month against the others, day by day ──
export function PaceChart({ i }: { i: BudgetInsights }) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const { now, before, usual } = i.pace;
  const n = Math.max(usual.length, before.length, now.length, 28);
  const h = 220;
  const pad = { t: 14, b: 26 };
  const hi = Math.max(10_000, ...now, ...before, ...usual);
  const x = (k: number) => 2 + (k / (n - 1)) * (width - 4);
  const y = (c: number) => pad.t + (1 - c / hi) * (h - pad.t - pad.b);
  const cur = useCursor(n, (px) => Math.round((px / width) * (n - 1)));
  const line = (l: number[]) => `M${l.map((c, k) => `${x(k).toFixed(1)} ${y(c).toFixed(1)}`).join("L")}`;
  const k = cur.i;
  const say = (d: number) => `${d + 1} : ${now[d] === undefined ? "" : `${t("budget.thisMonth")} ${euro(now[d]!, { round: true })}, `}${usual[d] === undefined ? "" : `${t("budget.usual")} ${euro(usual[d]!, { round: true })}`}`;
  return (
    <div>
      <div ref={ref} className="relative touch-pan-y select-none" {...cur.props} aria-label={t("budget.pace")} aria-valuetext={say(k ?? now.length - 1)}>
        {width > 0 && (
          <svg width={width} height={h} className="block overflow-visible" aria-hidden="true">
            {ticks(0, hi, 3).map((c) => (
              <g key={c}>
                <line x1="0" x2={width} y1={y(c)} y2={y(c)} stroke={c === 0 ? C.axis : C.grid} />
                {c > 0 && (
                  <text x="0" y={y(c) - 5} className="num" fontSize="12" fill={C.soft}>
                    {euro(c, { round: true })}
                  </text>
                )}
              </g>
            ))}
            {before.length > 1 && <path d={line(before)} fill="none" stroke={C.axis} strokeWidth="1.5" strokeLinejoin="round" />}
            {usual.length > 1 && <path d={line(usual)} fill="none" stroke={C.soft} strokeWidth="1.5" strokeDasharray="1 4" strokeLinecap="round" />}
            <path d={now.length > 1 ? line(now) : ""} fill="none" stroke={C.ivory} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={x(now.length - 1)} cy={y(now.at(-1) ?? 0)} r="4.5" fill={C.ivory} stroke={C.ink} strokeWidth="2" />
            {[1, 10, 20, n].map((d) => (
              <text key={d} x={x(d - 1)} y={h - 5} fontSize="12" className="num" fill={C.soft} textAnchor={d === 1 ? "start" : d === n ? "end" : "middle"}>
                {d === 1 ? fmtDay(`${i.month}-01`, { day: "numeric", month: "short" }) : d}
              </text>
            ))}
            {k !== null && <line x1={x(k)} x2={x(k)} y1={pad.t} y2={h - pad.b} stroke={C.ivory} strokeOpacity=".5" />}
          </svg>
        )}
        {k !== null && (
          <Tip x={x(k)} width={width}>
            <p className="mb-1 text-ivory-100">{t("budget.upTo", { n: k + 1 })}</p>
            {now[k] !== undefined && (
              <TipLine label={t("budget.thisMonth")} strong>
                {euro(now[k]!, { round: true })}
              </TipLine>
            )}
            {usual[k] !== undefined && <TipLine label={t("budget.usual")}>{euro(usual[k]!, { round: true })}</TipLine>}
            {before.length > 0 && <TipLine label={fmtMonth(addMonth(i.month, -1))}>{euro(before[Math.min(k, before.length - 1)]!, { round: true })}</TipLine>}
          </Tip>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
        <Key swatch={<span className="h-0.5 w-5 bg-ivory-100" />}>{t("budget.thisMonth")}</Key>
        {usual.length > 0 && <Key swatch={<span className="w-5 border-t-2 border-dotted border-ivory-500" />}>{t("budget.usualLong")}</Key>}
        {before.length > 0 && <Key swatch={<span className="h-0.5 w-5 bg-ink-550" />}>{fmtMonth(addMonth(i.month, -1))}</Key>}
      </ul>
    </div>
  );
}
const Key = ({ swatch, children }: { swatch: ReactNode; children: ReactNode }) => (
  <li className="flex items-center gap-2 first-letter:uppercase">
    {swatch} {children}
  </li>
);

/** What moved most, one sentence each, with the shop behind it. */
export function useChange() {
  const t = useT();
  const { name } = useCategoryName();
  return (c: BudgetInsights["changes"][number]) => {
    const up = c.now > c.before;
    const main = t(up ? "budget.changeUp" : "budget.changeDown", { name: name(c.categoryId), amount: euro(Math.abs(c.now - c.before), { round: true }) });
    const s = c.shop;
    if (!s) return main;
    const why =
      up && s.before < 100
        ? t("budget.changeNew", { shop: s.label, amount: euro(s.now, { round: true }) })
        : up && s.times > s.timesBefore
          ? t("budget.changeOften", { shop: s.label, n: s.times, m: s.timesBefore })
          : !up && s.now < 100
            ? t("budget.changeNone", { shop: s.label })
            : t("budget.changeShop", { shop: s.label, now: euro(s.now, { round: true }), before: euro(s.before, { round: true }) });
    return `${main} ${why}`;
  };
}

// ── A year of days ──
export function HeatMap({ i }: { i: BudgetInsights }) {
  const t = useT();
  const [, go] = useLocation();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<[row: number, day: number] | null>(null);
  const months = useMemo(() => Array.from({ length: 12 }, (_, k) => addMonth(i.month, k - 11)), [i.month]);
  const by = useMemo(() => new Map(i.days.map((d) => [d.date, d])), [i.days]);
  // Its rank among the others, not its size: the rent would leave all the rest in the dark.
  const rank = useMemo(() => {
    const all = i.days.map((d) => d.cents).sort((a, b) => a - b);
    return new Map(i.days.map((d) => [d.date, (all.lastIndexOf(d.cents) + 1) / all.length]));
  }, [i.days]);
  const side = width < 560 ? 26 : 44;
  const cell = Math.max(1, (width - side) / 31);
  const tall = Math.max(16, Math.min(24, cell));
  const h = tall * 12 + 20;
  const date = (row: number, day: number) => `${months[row]}-${String(day).padStart(2, "0")}`;
  const today = `${i.month}-${String(i.day).padStart(2, "0")}`;
  const first = i.days[0]?.date ?? today;
  const real = (row: number, day: number) => row >= 0 && row < 12 && day >= 1 && day <= Number(monthEnd(months[row]!).slice(8)) && date(row, day) <= today;
  const point = (e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [row, day] = [Math.floor((e.clientY - box.top) / tall), Math.floor((e.clientX - box.left - side) / cell) + 1];
    setAt(real(row, day) ? [row, day] : null);
  };
  const day = at && date(...at);
  const d = day ? by.get(day) : undefined;
  const key = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 31, ArrowUp: -31 }[e.key];
    if (e.key === "Enter" && day) return go(operationsLink({ from: day, to: day }));
    if (!step) return;
    e.preventDefault();
    const [row, dd] = at ?? [11, i.day];
    let next: [number, number] = Math.abs(step) > 1 ? [row + Math.sign(step), dd] : [row, dd + step];
    if (next[1] < 1) next = [row - 1, row > 0 ? Number(monthEnd(months[row - 1]!).slice(8)) : 1];
    if (Math.abs(step) === 1 && next[1] > Number(monthEnd(months[row]!).slice(8))) next = [row + 1, 1];
    if (real(...next)) setAt(next);
  };
  return (
    <div>
      <div
        ref={ref}
        className="relative touch-pan-y select-none"
        tabIndex={0}
        role="slider"
        aria-label={t("budget.heat")}
        aria-valuemin={0}
        aria-valuemax={365}
        aria-valuenow={at ? at[0] * 31 + at[1] : 0}
        aria-valuetext={day ? `${fmtDayFull(day)} : ${euro(d?.cents ?? 0)}${d ? `, ${d.top}` : ""}` : t("budget.heatHint")}
        onPointerMove={(e) => e.pointerType === "mouse" && point(e)}
        onPointerDown={(e) => e.pointerType !== "mouse" && point(e)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
        onClick={() => day && d && matchMedia("(pointer: fine)").matches && go(operationsLink({ from: day, to: day }))}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setAt((v) => v ?? [11, i.day])}
        onBlur={() => setAt(null)}
        onKeyDown={key}
      >
        {width > 0 && (
          <svg width={width} height={h} className="block" aria-hidden="true">
            {months.map((m, row) => (
              <g key={m}>
                <text x="0" y={row * tall + tall / 2 + 4} fontSize="12" fill={C.soft}>
                  {fmtDay(m, { month: width < 560 ? "narrow" : "short" }).replace(".", "")}
                </text>
                {Array.from({ length: Number(monthEnd(m).slice(8)) }, (_, k) => {
                  const dd = date(row, k + 1);
                  if (dd > today || dd < first) return null;
                  const r = rank.get(dd);
                  const on = at?.[0] === row && at[1] === k + 1;
                  const [cx, cy] = [side + k * cell, row * tall];
                  return r === undefined ? (
                    <circle key={k} cx={cx + cell / 2} cy={cy + tall / 2} r={on ? 2.5 : 1} fill={on ? C.ivory : C.axis} />
                  ) : (
                    <rect key={k} x={cx + 1} y={cy + 1} width={Math.max(1, cell - 2)} height={tall - 2} rx="2" fill={C.ivory} fillOpacity={0.1 + r ** 1.6 * 0.86} stroke={on ? C.crimson : "none"} strokeWidth="2" />
                  );
                })}
              </g>
            ))}
            {[1, 5, 10, 15, 20, 25, 31].map((k) => (
              <text key={k} x={side + (k - 0.5) * cell} y={h - 4} textAnchor="middle" className="num" fontSize="12" fill={C.soft}>
                {k}
              </text>
            ))}
          </svg>
        )}
        {at && day && (
          <div className="pointer-events-none absolute inset-x-0" style={{ top: Math.min(at[0] * tall + tall + 4, h - 84) }}>
            <Tip x={side + at[1] * cell} width={width}>
              <p className="mb-1 text-ivory-100 first-letter:uppercase">{fmtDayFull(day)}</p>
              <TipLine label={d ? d.top : t("budget.heatNothing")} strong>
                {d ? euro(d.cents) : ""}
              </TipLine>
            </Tip>
          </div>
        )}
      </div>
      <p className="mt-3 text-[13px] text-ivory-500">{t("budget.heatHint")}</p>
    </div>
  );
}

// ── What a month costs whatever one does, and the rest ──
export function LivingChart({ months, now }: { months: BudgetInsights["living"]; now: string }) {
  const t = useT();
  const id = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const h = 230;
  const pad = { t: 14, b: 26 };
  const left = 48;
  const slot = Math.max(1, width - left) / months.length;
  const bar = Math.min(30, slot * 0.62);
  const pos = (n: number) => Math.max(0, n);
  const hi = Math.max(10_000, ...months.map((m) => Math.max(pos(m.fixed) + pos(m.variable) + pos(m.saved), m.income)));
  const y = (c: number) => pad.t + (1 - c / hi) * (h - pad.t - pad.b);
  const cur = useCursor(months.length, (px) => Math.floor((px - left) / slot));
  const m = cur.i === null ? null : months[cur.i]!;
  const said = m ?? months.at(-1)!;
  return (
    <div>
      <div ref={ref} className="relative touch-pan-y select-none" {...cur.props} aria-label={t("budget.living")} aria-valuetext={`${fmtMonth(said.month)} : ${t("budget.fixed")} ${euro(said.fixed, { round: true })}, ${t("budget.variable")} ${euro(said.variable, { round: true })}`}>
        {width > 0 && (
          <svg width={width} height={h} className="block" aria-hidden="true">
            <defs>
              <Hatch id={id} color={C.sage} />
            </defs>
            {ticks(0, hi, 3).map((c) => (
              <g key={c}>
                <line x1={left} x2={width} y1={y(c)} y2={y(c)} stroke={c === 0 ? C.axis : C.grid} />
                {c > 0 && (
                  <text x="0" y={y(c) + 4} className="num" fontSize="12" fill={C.soft}>
                    {euro(c, { round: true })}
                  </text>
                )}
              </g>
            ))}
            {months.map((p, i) => {
              const x = left + i * slot + (slot - bar) / 2;
              const [f, v, s] = [pos(p.fixed), pos(p.variable), pos(p.saved)];
              return (
                <g key={p.month} opacity={cur.i === null || cur.i === i ? 1 : 0.45} style={{ transition: "opacity .15s" }}>
                  <rect x={x} y={y(f)} width={bar} height={y(0) - y(f)} fill={C.ivory} />
                  <rect x={x} y={y(f + v)} width={bar} height={Math.max(0, y(f) - y(f + v) - 2)} fill={C.soft} />
                  {s > 0 && <rect x={x + 0.5} y={y(f + v + s)} width={bar - 1} height={Math.max(0, y(f + v) - y(f + v + s) - 2)} fill={`url(#${id})`} stroke={C.sage} />}
                  {p.income > 0 && <line x1={x - 4} x2={x + bar + 4} y1={y(p.income)} y2={y(p.income)} stroke={C.ink} strokeWidth="4" />}
                  {p.income > 0 && <line x1={x - 4} x2={x + bar + 4} y1={y(p.income)} y2={y(p.income)} stroke={C.pale} strokeWidth="1.5" />}
                  <text x={x + bar / 2} y={h - 6} textAnchor="middle" fontSize="12" fill={p.month === now ? C.ivory : C.soft}>
                    {fmtDay(p.month, { month: slot < 38 ? "narrow" : "short" }).replace(".", "")}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
        {m && cur.i !== null && (
          <Tip x={left + (cur.i + 0.5) * slot} width={width}>
            <p className="mb-1 text-ivory-100 first-letter:uppercase">{fmtMonth(m.month)}</p>
            <TipLine label={t("budget.fixed")}>{euro(m.fixed, { round: true })}</TipLine>
            <TipLine label={t("budget.variable")}>{euro(m.variable, { round: true })}</TipLine>
            {m.saved !== 0 && <TipLine label={t("budget.putAside")}>{euro(m.saved, { round: true })}</TipLine>}
            <TipLine label={t("budget.income")}>{euro(m.income, { round: true })}</TipLine>
          </Tip>
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-ivory-400">
        <Key swatch={<span className="size-3 bg-ivory-100" />}>{t("budget.fixedLong")}</Key>
        <Key swatch={<span className="size-3 bg-ivory-500" />}>{t("budget.variableLong")}</Key>
        <Key swatch={<span className="hatch size-3 text-sage-500 ring-1 ring-inset ring-sage-500" />}>{t("budget.putAside")}</Key>
        <Key swatch={<span className="h-0.5 w-5 bg-ivory-300" />}>{t("budget.income")}</Key>
      </ul>
    </div>
  );
}
