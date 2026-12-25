import { Link } from "wouter";
import { useT } from "../../i18n";
import { SectionTitle } from "../ui";
import { euro, operationsLink, thisMonth, useInsights } from "./data";
import { Shop } from "./parts";
import { Pace } from "./vault/Drawn";
import { useChange } from "./vault/Flow";
import { Coin } from "./vault/pieces";

/** The month against the usual one, in a sentence. */
function usePaceLine() {
  const t = useT();
  const i = useInsights().data;
  if (!i || (!i.pace.usual.length && !i.pace.before.length)) return null;
  const at = i.pace.now.length - 1;
  const gap = (i.pace.now[at] ?? 0) - (i.pace.usual[Math.min(at, i.pace.usual.length - 1)] ?? i.pace.before[at] ?? 0);
  return { i, text: t(Math.abs(gap) < 1000 ? "budget.paceSame" : gap > 0 ? "budget.paceMore" : "budget.paceLess", { amount: euro(Math.abs(gap), { round: true }) }) };
}

/** What explains the gap, a sentence each. */
export function Changes() {
  const t = useT();
  const say = useChange();
  const p = usePaceLine();
  if (!p?.i.changes.length) return null;
  return (
    <section>
      <SectionTitle>{t("budget.changes")}</SectionTitle>
      <p className="voice -mt-1 mb-6 max-w-[48ch] text-[17px] text-ivory-200">{p.text}</p>
      <ul className="space-y-5">
        {p.i.changes.slice(0, 4).map((c) => {
          const up = c.now > c.before;
          return (
            <li key={c.categoryId ?? "none"}>
              <Link href={operationsLink({ category: c.categoryId ?? "none", month: thisMonth() })} className="group flex items-center gap-4">
                <Coin size={38} face={up ? "+" : "−"} className={`v-lift shrink-0 ${up ? "" : "opacity-60 saturate-[.35]"}`} />
                <span className="min-w-0 flex-1 text-[16px] leading-snug text-ivory-100 group-hover:text-ivory-50">{say(c)}</span>
                {c.shop && <Shop brand={c.shop.brand} label={c.shop.label} size={28} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The month under way, day after day. */
export function MonthPace() {
  const t = useT();
  const p = usePaceLine();
  if (!p) return null;
  return (
    <section>
      <SectionTitle>{t("budget.pace")}</SectionTitle>
      <p className="voice -mt-1 mb-6 max-w-[48ch] text-[17px] text-ivory-300">{p.text}</p>
      <Pace i={p.i} />
    </section>
  );
}
