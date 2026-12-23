import type { BossFight } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
import { StatGlyph } from "./StatGlyph";
import { PlusIcon } from "./ui";
import { WaxSeal } from "./WaxSeal";
import { MenuButton, useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";

/** HP bar split into one segment per step, so you see exactly which blow is next. */
function HpBar({ boss, big }: { boss: BossFight; big: boolean }) {
  return (
    <div className={`flex gap-[3px] ${big ? "h-4" : "h-3"}`} role="meter" aria-label={boss.title} aria-valuemin={0} aria-valuemax={boss.maxHp} aria-valuenow={boss.currentHp}>
      {boss.subtasks.length === 0 ? (
        <span className="flex-1 rounded-[2px] bg-crimson-500" />
      ) : (
        [...boss.subtasks]
          .sort((a, b) => Number(a.done) - Number(b.done))
          .map((s, i, all) => (
            <span key={i} title={s.title} className={`relative overflow-hidden ${i === 0 ? "rounded-l-[3px]" : ""} ${i === all.length - 1 ? "rounded-r-[3px]" : ""} ${s.done ? "text-ink-600" : "bg-crimson-500 shadow-[inset_0_1px_0_rgb(255_255_255/.25)]"}`} style={{ flexGrow: s.damage }}>
              {s.done && <span className="hatch absolute inset-0" />}
            </span>
          ))
      )}
    </div>
  );
}

/** A boss: its name loses its substance as the blows land. `lead` gives it the whole width. */
export function BossCard({ boss, compact = false, lead = false }: { boss: BossFight; compact?: boolean; lead?: boolean }) {
  const t = useT();
  const hit = useAction((subId: string) => actions.toggleSubtask(boss.id, subId));
  const addStep = useAction((title: string) => actions.addSubtask(boss.id, { title }));
  const [step, setStep] = useState("");
  const days = boss.dueAt ? daysUntil(boss.dueAt) : null;
  const next = boss.subtasks.filter((s) => !s.done);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.boss(boss), boss.title);
  const hp = boss.maxHp ? boss.currentHp / boss.maxHp : 0;
  // The name is cut from its end, letter by letter: solid while it lives, etched where it was hit.
  const cut = boss.defeated ? 0 : hp >= 1 ? boss.title.length : Math.max(1, Math.round(boss.title.length * hp));
  const size = lead ? "text-[clamp(2rem,6vw,4rem)]" : compact ? "text-[1.35rem]" : "text-2xl md:text-[1.35rem] xl:text-[1.8rem]";

  const steps = (
    <ul className={lead ? "grid gap-x-10 sm:grid-cols-2" : ""}>
      {(compact ? next.slice(0, 3) : boss.subtasks).map((s) => (
        <li key={s.id} className="flex min-h-11 items-center gap-3">
          <WaxSeal size="sm" checked={s.done} onToggle={() => hit.mutate(s.id)} disabled={hit.isPending} label={s.title} />
          <span className={`min-w-0 flex-1 text-[15px] leading-snug [overflow-wrap:anywhere] ${s.done ? "text-ivory-500 line-through decoration-crimson-700 decoration-2" : "text-ivory-100"}`}>{s.title}</span>
          <span className="num text-[13px] text-ivory-500">−{s.damage}</span>
        </li>
      ))}
      {compact && next.length > 3 && <li className="pl-9 pt-1 text-[13px] text-ivory-400">{t("bosses.moreSteps", { n: next.length - 3 })}</li>}
    </ul>
  );

  return (
    <article {...menu} className={`panel ${boss.enraged && !boss.defeated ? "!shadow-[inset_0_2px_0_#D7263D,inset_0_0_0_1px_rgb(215_38_61/.25)]" : ""} ${lead ? "p-5 sm:p-9" : "p-4 sm:p-6"} ${compact ? "sm:!p-5" : ""}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 aria-label={boss.title} className={`display !leading-[1.04] [overflow-wrap:anywhere] ${boss.enraged && !boss.defeated ? "text-crimson-400" : "text-ivory-50"} ${size}`}>
            {boss.title.slice(0, cut)}
            <span className="etched box-decoration-clone pb-[.12em]">{boss.title.slice(cut)}</span>
          </h3>
          <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-ivory-400 ${lead ? "mt-3 text-[15px]" : "mt-1.5 text-[13px]"}`}>
            <span className="inline-flex items-center gap-1.5 text-ivory-200">
              <StatGlyph stat={boss.stat} className="size-3.5" />
              <span className="num">{t("bosses.hp", { hp: boss.currentHp, max: boss.maxHp })}</span>
            </span>
            {boss.dueAt && <span>{fmtShortDate(boss.dueAt)}</span>}
            {boss.defeated ? (
              <span className="text-sage-400">{t("bosses.defeated")}</span>
            ) : (
              boss.enraged && (
                <span title={t("bosses.enragedHint")} className="font-semibold text-crimson-400">
                  {t("bosses.enraged")}
                </span>
              )
            )}
          </p>
        </div>
        {lead && days !== null && days >= 0 && !boss.defeated && (
          <p className="shrink-0 text-right max-sm:hidden">
            <span className={`figure text-[6rem] ${days > 14 ? "etched" : "text-ivory-50"}`}>{days}</span>
            <span className="voice mt-1 block text-[15px] text-ivory-300">{t(days === 1 ? "home.day" : "home.days")}</span>
          </p>
        )}
        {!compact && <MenuButton build={() => menus.boss(boss)} label={t("bosses.menu")} className="-mr-2 -mt-1" />}
      </header>
      <div className={lead ? "mt-7" : "mt-4"}>
        <HpBar boss={boss} big={lead} />
      </div>
      <div className={lead ? "mt-6" : "mt-3"}>{steps}</div>
      {!compact && !boss.defeated && (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (step.trim()) addStep.mutate(step.trim(), { onSuccess: () => setStep("") });
          }}
        >
          <input className="field max-w-md" placeholder={t("bosses.addStep")} value={step} onChange={(e) => setStep(e.target.value)} maxLength={200} aria-label={t("bosses.addStep")} />
          <button className="pill-line size-10 shrink-0 px-0" disabled={!step.trim()} aria-label={t("bosses.addStep")}>
            <PlusIcon />
          </button>
        </form>
      )}
    </article>
  );
}
