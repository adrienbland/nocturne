import type { BossFight } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
import { Icon } from "./Icon";
import { StatGlyph } from "./StatGlyph";
import { PlusIcon } from "./ui";
import { WaxSeal } from "./WaxSeal";
import { useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";

/** HP bar split into one segment per step, so you see exactly which blow is next. */
function HpBar({ boss }: { boss: BossFight }) {
  return (
    <div className="flex h-3 gap-[3px]" role="meter" aria-valuemin={0} aria-valuemax={boss.maxHp} aria-valuenow={boss.currentHp}>
      {boss.subtasks.length === 0 ? (
        <span className="flex-1 rounded-sm bg-crimson-500" />
      ) : (
        boss.subtasks.map((s) => (
          <span
            key={s.id}
            className={`rounded-sm transition-colors duration-500 ${s.done ? "bg-ink-700" : "bg-crimson-500"}`}
            style={{ flexGrow: s.damage }}
          />
        ))
      )}
    </div>
  );
}

export function BossCard({ boss, compact = false }: { boss: BossFight; compact?: boolean }) {
  const t = useT();
  const hit = useAction((subId: string) => actions.toggleSubtask(boss.id, subId));
  const addStep = useAction((title: string) => actions.addSubtask(boss.id, { title }));
  const del = useAction(actions.deleteBoss);
  const [step, setStep] = useState("");
  const days = boss.dueAt ? daysUntil(boss.dueAt) : null;
  const next = boss.subtasks.filter((s) => !s.done);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.boss(boss), boss.title);

  return (
    <article {...menu} className={`relative overflow-hidden rounded-xl border ${boss.enraged ? "border-crimson-700 bg-crimson-950/40" : "border-ink-700 bg-ink-900/80"} ${boss.defeated ? "opacity-60" : ""}`}>
      <div className="p-4 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="title truncate text-lg leading-tight">{boss.title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ivory-400">
              <StatGlyph stat={boss.stat} className="size-3.5" />
              <span className="num">{t("bosses.hp", { hp: boss.currentHp, max: boss.maxHp })}</span>
              {boss.dueAt && <span>{fmtShortDate(boss.dueAt)}</span>}
            </p>
          </div>
          {boss.defeated ? (
            <span className="shrink-0 rounded-full bg-ink-800 px-2.5 py-1 text-xs text-sage-400">{t("bosses.defeated")}</span>
          ) : boss.enraged ? (
            <span title={t("bosses.enragedHint")} className="shrink-0 rounded-full bg-crimson-500 px-2.5 py-1 text-xs font-semibold text-white">
              {t("bosses.enraged")}
              {days !== null && days >= 0 ? ` · ${days} ${t("deadlines.daysShort")}` : ""}
            </span>
          ) : null}
          {!compact && (
            <details className="relative -mr-2 -mt-1 shrink-0">
              <summary className="pill-ghost size-9 cursor-pointer list-none px-0 text-ivory-400 [&::-webkit-details-marker]:hidden" aria-label={t("bosses.menu")}>
                <Icon name="more" className="size-5" />
              </summary>
              <div className="absolute right-0 top-10 z-10 w-48 rounded-lg border border-ink-600 bg-ink-850 p-1 shadow-[0_16px_40px_-12px_#000]">
                <button
                  className="flex h-9 w-full items-center gap-2 rounded-md px-2.5 text-sm text-crimson-300 hover:bg-ink-800"
                  onClick={() => confirm(t("bosses.deleteConfirm", { title: boss.title })) && del.mutate(boss.id)}
                >
                  <Icon name="trash" className="size-4" /> {t("bosses.delete")}
                </button>
              </div>
            </details>
          )}
        </header>
        <div className="mt-4">
          <HpBar boss={boss} />
        </div>
        <ul className="mt-4 space-y-1">
          {(compact ? next.slice(0, 3) : boss.subtasks).map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-0.5">
              <WaxSeal size="sm" checked={s.done} onToggle={() => hit.mutate(s.id)} disabled={hit.isPending} label={s.title} />
              <span className={`flex-1 text-sm ${s.done ? "text-ivory-500 line-through decoration-ink-600" : "text-ivory-200"}`}>{s.title}</span>
              <span className="num text-[11px] text-ivory-500">−{s.damage}</span>
            </li>
          ))}
          {compact && next.length > 3 && <li className="pl-10 text-xs text-ivory-500">{t("bosses.moreSteps", { n: next.length - 3 })}</li>}
        </ul>
        {!compact && (
          <div className="mt-4 flex items-center gap-2 border-t border-ink-700 pt-4">
            <form
              className="flex flex-1 gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (step.trim()) addStep.mutate(step.trim(), { onSuccess: () => setStep("") });
              }}
            >
              <input className="field h-9" placeholder={t("bosses.addStep")} value={step} onChange={(e) => setStep(e.target.value)} maxLength={200} aria-label={t("bosses.addStep")} />
              <button className="pill-line h-9 px-3" disabled={!step.trim()} aria-label={t("bosses.addStep")}>
                <PlusIcon />
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
