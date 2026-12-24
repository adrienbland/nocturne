import type { BudgetSavings, BudgetSavingsAccount } from "@nocturne/shared";
import { useMemo, useState, type CSSProperties } from "react";
import { useT } from "../../../i18n";
import { Areas } from "../../charts";
import { SectionTitle, Segmented } from "../../ui";
import { addMonth, euro, fmtDay, fmtMonth, fmtRate, thisMonth } from "../data";
import { Bar } from "./Things";
import { Pile } from "./pieces";
import { bars, grow, months as lasting } from "./sums";
import { useTally } from "./tally";

const ROW = 4;
/** A niche in the wall: bars stacked as high as the savings, the place left up to the ceiling traced over them. */
function Niche({ a, onEdit }: { a: BudgetSavingsAccount; onEdit: () => void }) {
  const t = useT();
  const b = bars(a.balance, a.ceiling);
  const rows = Math.max(3, Math.ceil(b.total / ROW));
  const whole = Math.floor(b.full);
  const part = b.full - whole;
  const [W, H] = [272, 206];
  const lie = Math.min(18, 112 / rows);
  return (
    <li className="min-w-0">
      <button className="v-niche group block w-full text-left" onClick={onEdit} aria-label={`${a.name}, ${euro(a.balance)}, ${t("common.edit")}`}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" aria-hidden="true">
          <path d={`M14 ${H - 12}V88C14 34 74 8 ${W / 2} 8S${W - 14} 34 ${W - 14} 88V${H - 12}Z`} fill="#0b090a" stroke="#4b4a52" strokeWidth="9" />
          <path d={`M9 ${H - 12}V88C9 30 70 3 ${W / 2} 3S${W - 9} 30 ${W - 9} 88V${H - 12}`} fill="none" stroke="#a5a4ab" strokeOpacity=".55" strokeWidth="1.200" />
          <path className="v-niche-light" d={`M${W / 2} 14 34 ${H - 14}H${W - 34}Z`} fill="url(#v-glow)" />
          {/* its small lamp */}
          <path d={`M${W / 2} 8v13`} stroke="#a58a5c" strokeWidth="1.800" />
          <path className="v-niche-flame" d={`M${W / 2 - 7} 28q7-15 14 0-7 7-14 0Z`} fill="#ffdf9a" stroke="#8b6f3c" strokeWidth="1.200" />
          <g transform={`translate(${W / 2} ${H - 14})`}>
            {Array.from({ length: b.total }, (_, k) => {
              const r = Math.floor(k / ROW);
              const x = ((k % ROW) - (ROW - 1) / 2) * 53 + (r % 2 ? 4 : -4);
              const y = -r * lie;
              const s = Math.min(1, lie / 17.5);
              return (
                <g key={k} transform={`translate(${x} ${y}) scale(.96 ${(0.96 * s).toFixed(3)})`}>
                  {k < whole ? (
                    <g className="v-niche-bar" style={{ "--k": k } as CSSProperties}>
                      <Bar />
                    </g>
                  ) : (
                    <>
                      <Bar ghost />
                      {k === whole && part > 0.05 && (
                        <svg x="-27" y="-20" width={57 * part} height="22" viewBox={`-27 -20 ${57 * part} 22`} overflow="hidden">
                          <Bar />
                        </svg>
                      )}
                    </>
                  )}
                </g>
              );
            })}
          </g>
          <path d={`M0 ${H - 13}H${W}V${H}H0Z`} fill="url(#v-iron)" stroke="#111" strokeWidth="1.200" />
          <path d={`M1 ${H - 12}H${W - 1}`} stroke="#a5a4ab" strokeWidth="1.200" />
        </svg>
        <span className="mt-4 flex items-baseline justify-between gap-4">
          <span className="title min-w-0 truncate text-[18px] text-ivory-100 group-hover:text-ivory-50">{a.name}</span>
          {a.percent !== null && (
            <span className="num shrink-0 text-[14px] text-ivory-300">
              {fmtRate(a.percent)}
              {a.net !== null && a.net !== a.percent && ` ${t("budget.netRate", { rate: fmtRate(a.net) })}`}
            </span>
          )}
        </span>
        <span className="figure mt-1 block text-[2.3rem] text-ivory-50">{euro(a.balance)}</span>
        <span className="mt-2 block space-y-1 text-[13px] leading-snug text-ivory-400">
          {!a.kind && <span className="block text-ember-400">{t("budget.whichLivretLead")}</span>}
          {a.expected > 0 && (
            <span className="block text-ivory-200">
              {t("budget.interestShort", { earned: euro(a.earned), year: euro(a.expected) })} {a.rough && t("budget.rough")}
            </span>
          )}
          {a.room !== null && <span className="block">{a.room > 0 ? t("budget.room", { amount: euro(a.room, { round: true }) }) : t("budget.roomNone")}</span>}
          <span className="block text-ivory-500">
            {t("vault.barWorth", { amount: euro(b.worth, { round: true }) })} {t(`budget.source.${a.source}`)} {a.last && t(a.last.cents > 0 ? "budget.lastIn" : "budget.lastOut", { amount: euro(Math.abs(a.last.cents)), date: fmtDay(a.last.date) })}
          </span>
        </span>
        {!a.kind && <span className="pill-line mt-3">{t("budget.whichLivret")}</span>}
      </button>
    </li>
  );
}
export function Niches({ s, onEdit }: { s: BudgetSavings; onEdit: (a: BudgetSavingsAccount) => void }) {
  return (
    <ul className="grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(15rem,19.5rem))]">
      {s.accounts.map((a) => (
        <Niche key={a.accountId} a={a} onEdit={() => onEdit(a)} />
      ))}
    </ul>
  );
}

/** How long it would last with nothing coming in: a pile a month, at the usual spending. */
export function Cushion({ total, monthly }: { total: number; monthly: number }) {
  const t = useT();
  if (monthly <= 0 || total <= 0) return null;
  const n = lasting(total, monthly);
  const shown = Math.min(12, Math.max(6, Math.ceil(n)));
  const whole = Math.floor(n);
  return (
    <div>
      <ul className="flex items-end gap-1.5" aria-label={t("vault.cushion", { n: whole })}>
        {Array.from({ length: shown }, (_, i) => {
          const m = addMonth(thisMonth(), i + 1);
          return (
            <li key={m} className="min-w-0 flex-1 text-center" title={fmtMonth(m)}>
              <Pile level={Math.max(0, Math.min(1, n - i))} h={86} seed={i} className="mx-auto w-full max-w-9" />
              <span className="mt-2 block text-[12px] text-ivory-500">{fmtDay(m, { month: "narrow" })}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 max-w-[46ch] text-[15px] leading-snug text-ivory-200">{n < 1 ? t("vault.cushionLess", { amount: euro(monthly, { round: true }) }) : t(n >= 12 ? "vault.cushionLong" : "vault.cushionSay", { amount: euro(monthly, { round: true }), month: fmtMonth(addMonth(thisMonth(), whole)), n: whole })}</p>
    </div>
  );
}

/** What a sum a month becomes: the same rate all along, the deposits stopped by the ceiling. */
export function Grow({ s }: { s: BudgetSavings }) {
  const t = useT();
  const list = s.accounts.filter((a) => a.kind && a.percent);
  const [id, setId] = useState(list[0]?.accountId ?? "");
  const [years, setYears] = useState(5);
  const a = list.find((x) => x.accountId === id) ?? list[0];
  const usual = a ? Math.max(0, Math.round(((a.history.at(-1)?.cents ?? 0) - (a.history[0]?.cents ?? 0)) / Math.max(1, a.history.length - 1) / 1000) * 1000) : 0;
  const [typed, setTyped] = useState<number | null>(null);
  const monthly = typed ?? (usual || 5000);
  const points = useMemo(() => (a ? grow(a.balance, monthly, a.net ?? a.percent!, years * 12, a.ceiling) : []), [a, monthly, years]);
  const end = points.at(-1);
  const total = useTally(end?.cents ?? 0, 300);
  const interest = useTally(end?.interest ?? 0, 300);
  if (!a || !end) return null;
  const step = years > 5 ? 6 : years > 1 ? 3 : 1;
  const drawn = points.filter((_, i) => i % step === 0);
  const full = a.ceiling === null ? -1 : points.findIndex((p, i) => i > 0 && monthly > 0 && p.put - points[i - 1]!.put < monthly);
  const most = 50_000;
  return (
    <section>
      <SectionTitle>{t("vault.grow")}</SectionTitle>
      <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div className="space-y-6">
          {list.length > 1 && (
            <select className="field" value={a.accountId} onChange={(e) => (setId(e.target.value), setTyped(null))} aria-label={t("vault.growWhich")}>
              {list.map((x) => (
                <option key={x.accountId} value={x.accountId}>
                  {x.name}, {fmtRate(x.net ?? x.percent!)}
                </option>
              ))}
            </select>
          )}
          <label className="block">
            <span className="flex items-baseline justify-between gap-4 text-[15px] text-ivory-200">
              {t("vault.growEach")}
              <span className="figure text-[1.9rem] text-ivory-50">{euro(monthly, { round: true })}</span>
            </span>
            <input type="range" min={0} max={most} step={1000} value={Math.min(most, monthly)} onChange={(e) => setTyped(Number(e.target.value))} className="v-range mt-2 w-full" style={{ "--f": Math.min(1, monthly / most) } as CSSProperties} aria-valuetext={euro(monthly, { round: true })} />
          </label>
          <Segmented label={t("vault.growYears")} value={years} options={[1, 5, 10, 20].map((n) => [n, t(n === 1 ? "vault.year1" : "vault.yearN", { n })] as const)} onChange={setYears} className="flex w-full" />
          <div aria-live="polite">
            <p className="figure text-[3.2rem] text-ivory-50">{euro(total, { round: true })}</p>
            <p className="mt-1 text-[15px] leading-snug text-ivory-200">{t("vault.growSay", { date: fmtMonth(addMonth(thisMonth(), years * 12)), interest: euro(interest, { round: true }) })}</p>
            {full > 0 && <p className="mt-2 text-[14px] leading-snug text-ember-400">{t("vault.growFull", { date: fmtMonth(addMonth(thisMonth(), full)) })}</p>}
          </div>
        </div>
        <div>
          <Areas
            keys={[t("vault.growHave"), t("vault.growPut"), t("vault.growInterest")]}
            points={drawn.map((p, i) => ({ at: fmtDay(addMonth(thisMonth(), i * step), { month: "short", year: "numeric" }), v: [a.balance, p.put, p.interest] }))}
            say={(c) => euro(c, { round: true })}
            label={t("vault.grow")}
            height={270}
          />
          <p className="mt-3 text-[13px] text-ivory-500">{t("vault.growNote")}</p>
        </div>
      </div>
    </section>
  );
}
