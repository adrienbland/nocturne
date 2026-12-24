import type { BudgetGoal } from "@nocturne/shared";
import { useRef, useState } from "react";
import { useT } from "../../../i18n";
import { calmMotion } from "../../../lib/transition";
import { sfx } from "../../../lib/sound";
import { euro, fmtDay, fmtMonth, send, useBudgetAction } from "../data";
import { fly } from "./carry";
import { Coins, Purse } from "./pieces";

/** A goal is a jar: gold up to what is saved, its neck closed with wax the day it is full. */
export function Jar({ level, done, seed = 1 }: { level: number; done: boolean; seed?: number }) {
  return (
    <svg viewBox="0 0 150 184" className="v-jar block w-full" aria-hidden="true" focusable="false">
      <ellipse cx="75" cy="179" rx="62" ry="4.500" fill="#000" opacity=".45" />
      <path d="M44 26C44 40 14 40 14 66V160C14 172 20 178 32 178H118C130 178 136 172 136 160V66C136 40 106 40 106 26Z" fill="rgb(var(--ivory-100) / .045)" />
      <svg x="18" y="52" width="114" height="122" viewBox="0 0 114 122" overflow="hidden">
        <rect width="114" height="122" fill="url(#v-gone)" />
        <Coins x={0} y={0} w={114} h={122} level={level} seed={seed} />
      </svg>
      <path d="M44 26C44 40 14 40 14 66V160C14 172 20 178 32 178H118C130 178 136 172 136 160V66C136 40 106 40 106 26" fill="none" stroke="rgb(var(--ivory-200))" strokeWidth="2.200" />
      <path d="M23 70V156M29 64V90" stroke="rgb(var(--ivory-50))" strokeWidth="2.600" strokeLinecap="round" opacity=".55" />
      <path d="M127 74V160M122 70V164M117 68V168" stroke="#0b0b0d" strokeWidth="1.100" opacity=".55" />
      <rect x="39" y="16" width="72" height="11" rx="3" fill="rgb(var(--ivory-100) / .12)" stroke="rgb(var(--ivory-200))" strokeWidth="2" />
      {done && (
        <g>
          <path d="M43 4H107V17H43Z" fill="#8a6a4c" stroke="#1b100a" strokeWidth="1.600" />
          <path d="M36 14C40 6 110 6 114 14 118 26 108 24 106 34 102 26 96 24 90 38 84 24 76 26 70 32 62 22 54 26 50 36 44 24 34 28 36 14Z" fill="rgb(var(--crimson-500))" stroke="#2a0710" strokeWidth="1.600" />
          <path d="M42 14C52 10 80 9 96 11" stroke="rgb(var(--crimson-300))" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

const STEP = [1000, 2000, 5000];
export function Jars({ goals, onEdit, onNew }: { goals: BudgetGoal[]; onEdit: (g: BudgetGoal) => void; onNew: () => void }) {
  const t = useT();
  const purse = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState(STEP[1]!);
  const [sealed, setSealed] = useState<string | null>(null);
  const add = useBudgetAction(
    (g: BudgetGoal) => send("PATCH", `/goals/${g.id}`, { saved: g.saved + step }),
    (_, g) => {
      void fly(purse.current, `[data-jar="${g.id}"]`, Math.min(12, 3 + step / 500));
      if (g.saved < g.target && g.saved + step >= g.target) {
        sfx.seal();
        if (!calmMotion()) setTimeout(() => (setSealed(g.id), setTimeout(() => setSealed(null), 1900)), 700);
      }
    },
  );
  if (!goals.length)
    return (
      <button type="button" className="v-host group flex w-full max-w-2xl items-center gap-8 rounded-lg p-2 text-left" onClick={onNew}>
        <span className="block w-32 shrink-0 opacity-60 transition-opacity group-hover:opacity-100">
          <Jar level={0.3} done={false} />
        </span>
        <span className="max-w-[40ch] text-[15px] leading-relaxed text-ivory-300">{t("budget.noGoals")}</span>
      </button>
    );
  const byHand = goals.some((g) => !g.accountId && g.saved < g.target);
  return (
    <div className="v-wall gap-y-9 !items-start">
      {goals.map((g, i) => {
        const done = g.saved >= g.target;
        const say = done
          ? t("budget.goalDone")
          : g.monthly && g.reach
            ? `${t("budget.goalReach", { amount: euro(g.monthly, { round: true }), month: fmtMonth(g.reach) })} ${g.perMonth && g.monthly < g.perMonth ? t("budget.goalShort", { amount: euro(g.perMonth, { round: true }), date: fmtDay(g.date!, { day: "numeric", month: "long", year: "numeric" }) }) : ""}`
            : g.perMonth
              ? t("budget.goalMonthly", { amount: euro(g.perMonth, { round: true }), date: fmtDay(g.date!, { day: "numeric", month: "long", year: "numeric" }) })
              : t("budget.goalNoDate", { amount: euro(g.target - g.saved, { round: true }) });
        return (
          <div key={g.id} className="v-seat" style={{ flexBasis: "clamp(150px, 40%, 230px)", maxWidth: 340 }}>
            <button type="button" data-jar={g.id} className={`v-host mx-auto block w-[9.4rem] max-w-[86%] ${sealed === g.id ? "v-sealed" : ""}`} onClick={() => onEdit(g)} aria-label={`${g.name}, ${euro(g.saved, { round: true })} / ${euro(g.target, { round: true })}`}>
              <Jar level={g.saved / g.target} done={done} seed={i + 2} />
            </button>
            <div className="v-ledge" aria-hidden="true" />
            <div className="min-h-[9.500rem] px-4 pt-3">
              <p className="title truncate text-[17px] text-ivory-50">{g.name}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className={`figure text-[1.75rem] ${done ? "text-sage-400" : "text-ivory-50"}`}>{euro(g.saved, { round: true })}</span>
                <span className="num text-[13px] text-ivory-500">/ {euro(g.target, { round: true })}</span>
              </p>
              <p className="mt-1.5 text-[13px] leading-snug text-ivory-400">{say}</p>
              {!g.accountId && !done && (
                <button className="pill-line mt-3 h-9 text-[13px]" disabled={add.isPending} onClick={() => add.mutate(g)}>
                  {t("vault.goalAdd", { amount: euro(step, { round: true }) })}
                </button>
              )}
            </div>
          </div>
        );
      })}
      <div className="v-seat max-sm:hidden" style={{ flexGrow: 40, flexBasis: 160 }}>
        <div className="flex h-[11.53rem] items-end">
        {byHand && (
          <button ref={purse} type="button" className="v-host ml-6 block w-[5.6rem]" onClick={() => setStep(STEP[(STEP.indexOf(step) + 1) % STEP.length]!)} aria-label={t("vault.goalStep", { amount: euro(step, { round: true }) })} title={t("vault.goalStep", { amount: euro(step, { round: true }) })}>
            <Purse />
          </button>
        )}
        </div>
        <div className="v-ledge" aria-hidden="true" />
        <div className="min-h-[9.500rem] px-6 pt-3 text-[13px] leading-snug text-ivory-400">{byHand && t("vault.goalPurse")}</div>
      </div>
    </div>
  );
}
