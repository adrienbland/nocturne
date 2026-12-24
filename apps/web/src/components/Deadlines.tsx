import type { DeadlineItem } from "@nocturne/shared";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
import { splitTitle } from "../lib/titles";
import { Icon } from "./Icon";
import { WaxSeal } from "./WaxSeal";
import { MenuButton, useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";

export const urgencyText: Record<string, string> = {
  overdue: "text-loss-500",
  critical: "text-crimson-400",
  warning: "text-ember-400",
  safe: "text-ivory-200",
};

/** The number of days is the information: solid when it is close, only etched when it is far. */
export function DeadlineRow({ d }: { d: DeadlineItem }) {
  const t = useT();
  const toggle = useAction(actions.toggleDeadline);
  const del = useAction(actions.deleteDeadline);
  const days = daysUntil(d.dueAt);
  const u = d.completed ? "safe" : (d.urgency ?? "safe");
  const menus = useItemMenus();
  const menu = useMenu(() => menus.deadline(d), d.title);
  const [title, where] = splitTitle(d.title);
  return (
    <li className="row group relative flex items-center gap-3 py-3 sm:gap-4" {...menu}>
      <WaxSeal checked={d.completed} onToggle={() => toggle.mutate(d.id)} label={t(d.completed ? "deadlines.markOpen" : "deadlines.markDone")} />
      {!d.completed && (
        <div className={`flex w-[3.7rem] shrink-0 items-baseline ${urgencyText[u]}`}>
          <span className={`figure text-[2.35rem] ${days > 14 ? "etched" : ""}`}>{Math.abs(days)}</span>
          <span className="ml-1 text-[13px]">{t("deadlines.daysShort")}</span>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-[15.5px] leading-snug [overflow-wrap:anywhere] ${d.completed ? "text-ivory-400 line-through decoration-crimson-700 decoration-2" : "text-ivory-50"}`}>{title}</p>
        <p className="mt-1 text-[13px] leading-snug text-ivory-400">
          {!d.completed && days < 0 && <span className="text-loss-500">{t("deadlines.overdue")}, </span>}
          {fmtShortDate(d.dueAt)}, {where ?? t(`deadlines.cat.${d.category}`)}
        </p>
      </div>
      <div className="-mr-2 flex shrink-0 items-center">
        {d.url && (
          <a href={d.url} target="_blank" rel="noreferrer noopener" className="pill-ghost size-10 px-0 text-ivory-400 max-sm:hidden" aria-label={d.url}>
            <Icon name="link" className="size-[18px]" />
          </a>
        )}
        <span className="flex transition-opacity md:absolute md:top-1/2 md:-translate-y-1/2 md:rounded-key md:bg-ink-800 md:shadow-[0_0_0_1px_#2C2C31] md:right-10 md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
        <button
          className="pill-ghost hidden size-9 px-0 text-ivory-400 md:inline-flex"
          onClick={() => del.mutate(d.id)}
          aria-label={`${t("common.delete")} ${d.title}`}
        >
          <Icon name="trash" className="size-4" />
        </button>
        <MenuButton build={() => menus.deadline(d)} label={t("menu.more")} />
        </span>
      </div>
    </li>
  );
}
