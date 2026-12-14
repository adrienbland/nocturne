import type { DeadlineItem } from "@nocturne/shared";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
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
const urgencyDot: Record<string, string> = {
  overdue: "bg-loss-500",
  critical: "bg-crimson-500",
  warning: "bg-ember-400",
  safe: "bg-ivory-400",
};

/** Days-left in big type on the left: the number is the information. */
export function DeadlineRow({ d }: { d: DeadlineItem }) {
  const t = useT();
  const toggle = useAction(actions.toggleDeadline);
  const del = useAction(actions.deleteDeadline);
  const days = daysUntil(d.dueAt);
  const u = d.completed ? "safe" : d.urgency ?? "safe";
  const menus = useItemMenus();
  const menu = useMenu(() => menus.deadline(d), d.title);
  return (
    <li className={`group flex items-center gap-3 border-t border-ink-700/80 py-3 first:border-t-0 sm:gap-4 ${d.completed ? "opacity-50" : ""}`} {...menu}>
      <WaxSeal checked={d.completed} onToggle={() => toggle.mutate(d.id)} label={t(d.completed ? "deadlines.markOpen" : "deadlines.markDone")} />
      <div className={`w-14 shrink-0 text-right ${urgencyText[u]}`}>
        {d.completed ? (
          <span className="text-xs">{t("deadlines.done")}</span>
        ) : days < 0 ? (
          <span className="text-xs font-semibold">{t("deadlines.overdue")}</span>
        ) : (
          <span className="display text-[1.9rem] leading-none">
            {days}
            <span className="ml-0.5 font-sans text-xs font-normal">{t("deadlines.daysShort")}</span>
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] text-ivory-100">{d.title}</p>
        <p className="mt-0.5 text-xs text-ivory-500">
          {t(`deadlines.cat.${d.category}`)} <span aria-hidden="true">/</span> {fmtShortDate(d.dueAt)}
        </p>
      </div>
      {d.url && (
        <a href={d.url} target="_blank" rel="noreferrer noopener" className="pill-ghost size-8 px-0 text-ivory-400" aria-label={d.url}>
          <Icon name="link" className="size-4" />
        </a>
      )}
      <button className="pill-ghost hidden size-8 px-0 text-ivory-500 opacity-0 focus:opacity-100 group-hover:opacity-100 md:inline-flex" onClick={() => del.mutate(d.id)} aria-label={`${t("common.delete")} ${d.title}`}>
        <Icon name="trash" className="size-4" />
      </button>
      <MenuButton build={() => menus.deadline(d)} label={t("menu.more")} className="md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100" />
    </li>
  );
}

/**
 * The runway: the next `span` days as a ruled strip, today at the left edge, each deadline a dot
 * at its day. Weeks are marked; the first 3 days are tinted as the danger zone.
 */
export function Runway({ items, span = 21 }: { items: DeadlineItem[]; span?: number }) {
  const t = useT();
  const open = items.filter((d) => !d.completed);
  const later = open.filter((d) => daysUntil(d.dueAt) > span).length;
  const today = new Date();
  return (
    <div className="select-none" aria-hidden="true">
      <div className="relative h-14">
        <div className="absolute inset-y-3 left-0 rounded-l bg-crimson-950/70" style={{ width: `${(3 / span) * 100}%` }} />
        {Array.from({ length: span + 1 }, (_, i) => {
          const d = new Date(today);
          d.setDate(d.getDate() + i);
          const week = d.getDay() === 1;
          return <span key={i} className={`absolute bottom-3 w-px ${week ? "h-5 bg-ink-600" : "h-2 bg-ink-700"}`} style={{ left: `${(i / span) * 100}%` }} />;
        })}
        <span className="absolute bottom-3 left-0 right-0 h-px bg-ink-600" />
        {open
          .filter((d) => daysUntil(d.dueAt) <= span)
          .map((d) => {
            const x = Math.max(0, Math.min(span, (new Date(d.dueAt).getTime() - Date.now()) / 86_400_000));
            return (
              <span key={d.id} title={d.title} className={`absolute bottom-[9px] size-[9px] -translate-x-1/2 rounded-full ring-2 ring-ink-900 ${urgencyDot[d.urgency ?? "safe"]}`} style={{ left: `${(x / span) * 100}%` }} />
            );
          })}
        <span className="absolute left-0 top-0 text-[11px] text-ivory-400">{t("home.today")}</span>
        <span className="num absolute right-0 top-0 text-[11px] text-ivory-500">
          +{span} {t("deadlines.daysShort")}
          {later > 0 && ` · ${t("deadlines.beyond", { n: later })}`}
        </span>
      </div>
    </div>
  );
}
