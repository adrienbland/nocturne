import type { BudgetEnvelopes } from "@nocturne/shared";
import { Link } from "wouter";
import { useT } from "../../../i18n";
import { SectionTitle } from "../../ui";
import { euro, monthEnd, operationsLink } from "../data";
import { useCategoryName } from "../parts";
import { Pile } from "./pieces";
import { breadth } from "./sums";

/** What was spent without a chest: bare piles on the floor, the usual month traced behind each. */
export function Outside({ items, month, onChest }: { items: BudgetEnvelopes["outside"]; month: string; onChest: (o: BudgetEnvelopes["outside"][number]) => void }) {
  const t = useT();
  const { name } = useCategoryName();
  const most = Math.max(...items.map((o) => Math.max(o.spent, o.average)));
  return (
    <section>
      <SectionTitle>{t("budget.outside")}</SectionTitle>
      <p className="voice -mt-1 mb-7 max-w-[52ch] text-[16px] text-ivory-300">{t("vault.outsideSay")}</p>
      <ul className="v-floor scrollbar-none max-md:fade-x -mx-4 flex items-end overflow-x-auto px-4 md:mx-0 md:px-0">
        {items.map((o, i) => {
          const usual = breadth(o.average, most, 14, 138);
          const now = breadth(o.spent, most, o.spent ? 14 : 0, 138);
          const more = o.average > 0 && o.spent > o.average * 1.15;
          return (
            <li key={o.categoryId ?? "none"} className="group relative flex min-w-[6.1rem] flex-1 max-md:min-w-[7.6rem] flex-col">
              <Link href={operationsLink({ category: o.categoryId ?? "none", from: `${month}-01`, to: monthEnd(month) })} className="v-lift relative flex h-[160px] items-end justify-center" aria-label={`${name(o.categoryId)}, ${euro(o.spent)}`}>
                {o.average > 0 && <span className="hatch absolute bottom-0 w-[2.9rem] rounded-t-[2px] text-ivory-600" style={{ height: usual }} aria-hidden="true" />}
                <span className="relative flex items-end">
                  {[0, 1].map((k) => (
                    <Pile key={k} level={1} h={Math.max(0, now - k * 6)} seed={i * 3 + k} ghost={false} className="-mx-px w-6" />
                  ))}
                </span>
              </Link>
              <span className="v-ledge" aria-hidden="true" />
              <span className="flex flex-col px-2 pt-3 text-center">
                <span className="flex h-10 items-start justify-center text-[14px] font-medium leading-tight text-ivory-200">{name(o.categoryId)}</span>
                <span className={`figure text-[1.4rem] ${more ? "text-ember-400" : "text-ivory-50"}`}>{euro(o.spent, { round: true })}</span>
                <span className="num mt-1 h-5 text-[12px] text-ivory-500">{o.average > 0 && t("budget.averageShort", { amount: euro(o.average, { round: true }) })}</span>
                {o.categoryId ? (
                  <button className="pill-ghost mx-auto h-9 px-3 text-[13px] text-ivory-400" onClick={() => onChest(o)} aria-label={t("budget.makeEnvelopeFor", { name: name(o.categoryId) })}>
                    {t("budget.makeEnvelope")}
                  </button>
                ) : (
                  <Link href="/budget/sort" className="pill-ghost mx-auto h-9 px-3 text-[13px] text-ivory-400">
                    {t("nav.sort")}
                  </Link>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
