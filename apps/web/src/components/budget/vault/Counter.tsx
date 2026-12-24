import type { BudgetInsights, BudgetOverview } from "@nocturne/shared";
import { useMemo } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../../i18n";
import { sound } from "../../../lib/sound";
import { useWalk, useWidth, Said } from "../../charts";
import { addMonth, euro, fmtDay, fmtDayFull, operationsLink, typedCents } from "../data";
import { MoneyInput } from "../parts";
import { Coin, GOLD } from "./pieces";
import { afford } from "./sums";
import { useTally } from "./tally";

const DAY = 86_400_000;
const shift = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

/**
 * The counting table: one stack a day, from the last pay to the next. The days gone are only traced, as high
 * as what they cost; each day to come stands on its share, in coins. A price typed under it takes its coins at once.
 */
export function Counter({ o, days, price, className = "" }: { o: BudgetOverview; days: BudgetInsights["days"]; price: number; className?: string }) {
  const t = useT();
  const [, go] = useLocation();
  const [ref, width] = useWidth<HTMLDivElement>();
  const s = o.summary;
  const today = o.forecast[0]!.date;
  const left = Math.max(1, s.daysLeft);
  const phone = width > 0 && width < 560;
  const tried = afford(s.remaining, left, price);
  const list = useMemo(() => {
    const spent = new Map(days.map((d) => [d.date, d.cents]));
    const from = shift(`${addMonth(s.nextPayday.slice(0, 7), -1)}-${s.nextPayday.slice(8, 10)}`.replace(/-(29|30|31)$/, "-28"), 0);
    const gone = Math.min(phone ? Math.max(5, 17 - left) : 31, Math.max(3, Math.round((Date.parse(today) - Date.parse(from)) / DAY)));
    return [...Array.from({ length: gone }, (_, i) => shift(today, i - gone)), ...Array.from({ length: left }, (_, i) => shift(today, i))].map((date) => ({ date, spent: spent.get(date) ?? 0, past: date < today }));
  }, [days, left, phone, today, s.nextPayday]);
  const share = Math.max(0, s.perDay);
  // One rent must not flatten all the other days: the highest are cut.
  const usual = list.filter((d) => d.past && d.spent > 0).map((d) => d.spent).sort((a, b) => a - b);
  const top = Math.max(1000, share * 1.2, (usual[Math.floor(usual.length * 0.8)] ?? 0) * 1.1);
  const n = list.length;
  const each = width / Math.max(1, n);
  const cw = Math.min(52, each * 0.84);
  const k = cw / 19;
  const H = phone ? 132 : 188;
  const wood = 34;
  const room = H - 14;
  const say = (i: number) => {
    const d = list[i]!;
    return `${fmtDayFull(d.date)} : ${d.past ? t("vault.daySpent", { amount: euro(d.spent) }) : t("vault.dayShare", { amount: euro(d.date === today ? Math.max(0, s.today) : tried.after) })}`;
  };
  const { at, props } = useWalk({ n, label: t("vault.counter"), say, onPick: (i) => (list[i]!.past || list[i]!.date === today) && go(operationsLink({ from: list[i]!.date, to: list[i]!.date })), find: (f) => Math.min(n - 1, Math.max(0, Math.floor(f * n))) });
  const labels = Math.max(1, Math.ceil(27 / Math.max(1, each)));
  const here = list.findIndex((d) => d.date === today);
  return (
    <div {...props} ref={ref} className={`${props.className} v-counter ${className}`} style={{ height: H + wood + 8 }}>
      {width > 0 && (
        <svg width={width} height={H + wood + 8} aria-hidden="true">
          <defs>
            <clipPath id="v-counter-top">
              <rect x="-20" y="-20" width={width + 40} height={H + 20} />
            </clipPath>
          </defs>
          {/* what falls from the lamp */}
          <rect x="-6" y={H + wood} width={width + 12} height="8" fill="#000" opacity=".4" rx="4" />
          <rect x="-6" y={H - 5} width={width + 12} height="6" fill="#9a7a62" />
          <rect x="-6" y={H} width={width + 12} height={wood} fill="url(#v-grain)" stroke="#17100d" strokeWidth="1.500" />
          <rect x="-6" y={H + wood * 0.55} width={width + 12} height={wood * 0.45} fill="url(#v-shade)" />
          <g clipPath="url(#v-counter-top)">
            {list.map((d, i) => {
              const now = d.date === today;
              const x = i * each + (each - cw) / 2;
              const full = d.past ? Math.min(1, d.spent / top) : Math.min(1, share / top);
              const mine = d.past ? 0 : now ? Math.min(share, Math.max(0, s.today)) * (s.perDay > 0 ? tried.after / Math.max(1, tried.before) : 0) : tried.after;
              const solid = Math.min(1, mine / top) * room;
              const cut = d.past && d.spent > top;
              return (
                <g key={d.date} className="v-day" transform={at === i ? "translate(0 -5)" : undefined}>
                  {full > 0 && (
                    <>
                      <rect x={x} y={H - 4 - full * room} width={cw} height={full * room + 4} fill="url(#v-gone)" stroke="#8f887b" strokeOpacity={at === i ? 0.9 : 0.4} strokeWidth="1" />
                      {cut && <path d={`M${x - 2} ${H - 4 - full * room + 9}l${cw / 4 + 1} -6 ${cw / 4} 6 ${cw / 4} -6 ${cw / 4 + 3} 6`} fill="none" stroke="rgb(var(--ink-950))" strokeWidth="4" />}
                    </>
                  )}
                  {!d.past && (
                    <g className="v-col" style={{ transform: `translateY(${solid > 0 ? (H - 4 - solid).toFixed(1) : H + 6}px)`, transitionDelay: `${Math.min(i - here, 20) * 16}ms` }}>
                      <g transform={`translate(${x} 0) scale(${k})`}>
                        <rect width="19" height={(H + 10) / k} fill="url(#v-coin)" />
                        <ellipse cx="9.500" cy=".5" rx="8.800" ry="2.500" fill={GOLD.lit} stroke={GOLD.line} strokeWidth=".9" />
                        <ellipse cx="9.500" cy=".5" rx="5.200" ry="1.300" fill="none" stroke={GOLD.deep} strokeWidth=".7" />
                      </g>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
          {list.map((d, i) => {
            const now = i === here;
            if (!now && (Math.abs(i - here) % labels !== 0 || Math.abs(i - here) * each < 31)) return null;
            const x = (i + 0.5) * each;
            return (
              <g key={d.date}>
                {now && <path d={`M${x - 15} ${H + 6}h30v22h-30z`} fill="rgb(var(--crimson-500))" stroke="#2a0710" />}
                <text x={x} y={H + 21.500} textAnchor="middle" className={now ? "v-counter-now" : "v-counter-day"}>
                  {Number(d.date.slice(8))}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      {at !== null && (
        <Said x={(at + 0.5) * each} w={width} top={-14} title={fmtDayFull(list[at]!.date)}>
          <span className="figure block text-[1.35rem] text-ivory-50">{euro(list[at]!.past ? list[at]!.spent : list[at]!.date === today ? s.today : tried.after)}</span>
          <span className="block text-ivory-400">{t(list[at]!.past ? "vault.spentThen" : list[at]!.date === today ? "vault.leftToday" : "vault.shareThen")}</span>
        </Said>
      )}
    </div>
  );
}

/** "Can I afford it?": a price against the days that are left. Nothing is written until asked. */
export function Afford({ o, price, onPrice, onNote }: { o: BudgetOverview; price: string; onPrice: (v: string) => void; onNote: (cents: number) => void }) {
  const t = useT();
  const s = o.summary;
  const cents = Math.max(0, typedCents(price) ?? 0);
  const r = afford(s.remaining, s.daysLeft, cents);
  const after = useTally(r.after);
  const rest = useTally(r.left);
  const days = r.gone === null ? null : Math.round(r.gone * 10) / 10;
  const add = (euros: number) => {
    sound.play("drop");
    onPrice(String((cents + euros * 100) / 100).replace(".", ","));
  };
  return (
    <div className="v-afford">
      <div>
        <label htmlFor="v-price" className="title text-[19px] text-ivory-50">
          {t("vault.afford")}
        </label>
        <div className="mt-3 flex items-center gap-2">
          <MoneyInput id="v-price" value={price} onChange={onPrice} className="!h-12 !w-36 !text-[1.25rem]" />
          {cents > 0 && (
            <button className="pill-ghost size-11 justify-center !px-0" onClick={() => onPrice("")} aria-label={t("vault.affordClear")}>
              <span className="text-lg leading-none">×</span>
            </button>
          )}
        </div>
        <div className="mt-2 flex gap-1" role="group" aria-label={t("vault.affordAdd")}>
          {[5, 10, 20, 50].map((c) => (
            <button key={c} className="v-coin-btn" onClick={() => add(c)} aria-label={t("vault.addCoin", { n: c })}>
              <Coin size={42} face={String(c)} />
            </button>
          ))}
        </div>
      </div>
      <div className="min-w-0" aria-live="polite">
        {cents === 0 ? (
          <p className="voice max-w-[36ch] text-[17px] leading-snug text-ivory-300">{t(s.remaining > 0 ? "vault.affordHint" : "vault.affordNothing")}</p>
        ) : !r.ok ? (
          <>
            <p className="figure text-[2.1rem] text-loss-500">{euro(rest)}</p>
            <p className="mt-1.5 max-w-[42ch] text-[15px] leading-snug text-ivory-200">{t("vault.affordNo", { amount: euro(-r.left), date: fmtDay(s.nextPayday) })}</p>
          </>
        ) : (
          <>
            <p className="figure text-[2.1rem] text-ivory-50">{t("vault.perDay", { amount: euro(after) })}</p>
            <p className="mt-1.5 max-w-[42ch] text-[15px] leading-snug text-ivory-200">
              {t("vault.affordYes", { before: euro(r.before), left: euro(rest) })} {days !== null && days >= 0.1 && t(days === 1 ? "vault.affordDay" : days < 2 ? "vault.affordPart" : "vault.affordDays", { n: String(days).replace(".", t("vault.comma")) })}
            </p>
          </>
        )}
        {cents > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button className="pill-line" onClick={() => onNote(cents)}>
              {t("vault.affordNote")}
            </button>
            <Link href="/budget/forecast?new=purchase" className="link text-sm">
              {t("vault.affordLater")}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
