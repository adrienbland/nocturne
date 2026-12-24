import type { BudgetFlowMap, BudgetInsights } from "@nocturne/shared";
import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../../i18n";
import { Heat, useWidth } from "../../charts";
import { euro, locale, operationsLink } from "../data";
import { useCategoryName } from "../parts";
import { GOLD } from "./pieces";

const IVORY = "rgb(var(--ivory-100))";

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
  const bar = 9;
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
  const color = (n: Node) => (n.tone ? "url(#v-coin)" : IVORY);
  return (
    <div>
      <div ref={ref} className="relative select-none">
        {width > 0 && (
          <svg width={width} height={height} className="block" role="img" aria-label={`${t("budget.flow")} : ${outs.map((o) => `${o.label} ${euro(o.cents, { round: true })}`).join(", ")}`}>
            {left.map((n) => {
              const h = n.cents * scale;
              const d = ribbon(bar, n.y, mid, a, n.h, h);
              a += h;
              return <path key={n.key} d={d} fill="url(#v-coin)" fillOpacity={0.42} opacity={over ? 0.5 : 1} />;
            })}
            {right.map((n) => {
              const h = n.cents * scale;
              const d = ribbon(mid + bar, b, width - bar, n.y, h, n.h);
              b += h;
              return <path key={n.key} d={d} fill={color(n)} fillOpacity={n.tone ? 0.62 : over === n.key || open === n.key ? 0.34 : 0.15} opacity={dim(n.key)} className="transition-opacity duration-150" onPointerEnter={(e) => e.pointerType === "mouse" && setOver(n.key)} onPointerLeave={() => setOver(null)} onClick={() => n.parts && setOpen(open === n.key ? null : n.key)} />;
            })}
            <rect x={mid} y={top} width={bar} height={trunk} fill={GOLD.lit} />
            {left.map((n) => (
              <rect key={n.key} x="0" y={n.y} width={bar} height={n.h} fill={GOLD.mid} />
            ))}
            {right.map((n) => (
              <rect key={n.key} x={width - bar} y={n.y} width={bar} height={n.h} fill={n.tone ? GOLD.mid : IVORY} opacity={dim(n.key)} />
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
        <ul className="mt-5 flex animate-sheet-in flex-wrap gap-1.5" aria-label={shown.label}>
          {shown.parts.map((c) => (
            <li key={c.id ?? "none"}>
              <Link href={operationsLink({ category: c.id ?? "none", from: f.from, to: f.to })} className="flex min-h-10 items-center gap-2 rounded-key bg-ivory-100/[.06] px-4 text-sm text-ivory-200 hover:bg-ivory-100/[.13]">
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
    <text x={x} y={y + 4} fontSize="13" stroke="rgb(var(--ink-950))" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke" fill="rgb(var(--ivory-300))">
      {label.length > max ? `${label.slice(0, Math.max(3, max - 1)).trim()}…` : label}
      <tspan dx="7" className="num" fill={IVORY}>
        {euro(cents, { round: true })}
      </tspan>
    </text>
  );
}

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

/** A year of days, weeks in columns. The lighter the stone, the higher the day stands among the others. */
export function Days({ i }: { i: BudgetInsights }) {
  const t = useT();
  const [, go] = useLocation();
  const { days, by } = useMemo(() => {
    const by = new Map(i.days.map((d) => [d.date, d]));
    // Its rank, not its size: the rent would leave all the rest in the dark.
    const all = i.days.map((d) => d.cents).sort((a, b) => a - b);
    const today = Date.parse(`${i.month}-${String(i.day).padStart(2, "0")}`);
    const first = i.days[0]?.date ?? "";
    const days = Array.from({ length: 364 }, (_, k) => {
      const day = new Date(today - (363 - k) * 86_400_000).toISOString().slice(0, 10);
      const d = by.get(day);
      return { day, v: day < first ? null : d ? 0.06 + 0.94 * ((all.lastIndexOf(d.cents) + 1) / all.length) ** 1.6 : 0 };
    });
    return { days, by };
  }, [i]);
  return (
    <div>
      <Heat days={days} max={1} label={t("budget.heat")} locale={locale()} say={(_, day) => (by.has(day) ? `${euro(by.get(day)!.cents)}, ${by.get(day)!.top}` : t("budget.heatNothing"))} onPick={(day) => by.has(day) && go(operationsLink({ from: day, to: day }))} />
      <p className="mt-4 text-[13px] text-ivory-500">{t("vault.daysHint")}</p>
    </div>
  );
}
