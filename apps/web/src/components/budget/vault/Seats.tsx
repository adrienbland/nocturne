import type { BudgetPerson } from "@nocturne/shared";
import { useT } from "../../../i18n";
import { Monogram } from "../../Monogram";
import { euro } from "../data";
import { Coin } from "./pieces";

const seat = (id: string) => `[data-seat="${id}"]`;
export const seatOf = (id: string) => document.querySelector<HTMLElement>(seat(id));

/**
 * The table where one counts among friends: a place each, their coins between them and me. Gold comes to me;
 * traced only, it is what I have to give.
 */
export function Seats({ people, who, onPick }: { people: BudgetPerson[]; who: string | null; onPick: (id: string) => void }) {
  const t = useT();
  const most = Math.max(1, ...people.map((p) => Math.abs(p.balance)));
  const mid = (people.length - 1) / 2;
  return (
    <div className="v-table">
      <ul className="scrollbar-none -mx-4 flex justify-start overflow-x-auto px-4 pt-4 sm:justify-center">
        {people.map((p, i) => {
          const n = p.balance ? Math.max(1, Math.round(1 + 4 * Math.sqrt(Math.abs(p.balance) / most))) : 0;
          const off = mid ? (Math.abs(i - mid) / mid) ** 2 : 0;
          return (
            <li key={p.id} className="min-w-[7.2rem] max-w-[13rem] flex-1" style={{ paddingTop: Math.round(off * 34) }}>
              <button data-seat={p.id} aria-pressed={who === p.id} onClick={() => onPick(p.id)} className={`v-place group ${who === p.id ? "is-on" : ""}`}>
                <span className="v-face">
                  <Monogram name={p.name} size={68} />
                </span>
                <span className="mt-2.5 max-w-full truncate text-[16px] font-medium text-ivory-100">{p.name}</span>
                <span className={`figure text-[1.6rem] ${p.balance < 0 ? "text-ember-400" : p.balance ? "text-ivory-50" : "text-ivory-500"}`}>{p.balance ? euro(Math.abs(p.balance)) : t("budget.even")}</span>
                {p.balance !== 0 && <span className="text-[13px] text-ivory-300">{t(p.balance > 0 ? "budget.owesMe" : "budget.iOwe")}</span>}
              </button>
              <span className={`v-track ${p.balance < 0 ? "is-mine" : ""}`} style={{ "--lean": `${((mid - i) * 9).toFixed(0)}deg` } as React.CSSProperties} aria-hidden="true">
                {Array.from({ length: n }, (_, k) => (
                  <Coin key={k} size={26} className="v-track-coin" style={{ animationDelay: `${k * 60}ms` }} />
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="v-table-top" aria-hidden="true">
        <span data-seat="me" className="v-me">
          {t("budget.me")}
        </span>
      </div>
    </div>
  );
}
