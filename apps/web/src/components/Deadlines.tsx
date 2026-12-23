import type { DeadlineItem } from "@nocturne/shared";
import { useMemo } from "react";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
import { splitTitle } from "../lib/titles";
import { useMinWidth } from "../lib/ui";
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
  safe: "bg-ivory-200",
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
        <span className="flex transition-opacity md:absolute md:top-1/2 md:-translate-y-1/2 md:rounded-full md:bg-ink-800 md:shadow-[0_0_0_1px_#2C2C31] md:right-10 md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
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

/**
 * The horizon: today at the left edge, the coming days as a graduated rule, each deadline a mast
 * standing at its date (days close by take more room than days far away). `tall` writes the names.
 */
export function Runway({ items, span = 21, tall = false }: { items: DeadlineItem[]; span?: number; tall?: boolean }) {
  const t = useT();
  const wide = useMinWidth(768);
  const open = items.filter((d) => !d.completed).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const furthest = open.length ? daysUntil(open[open.length - 1]!.dueAt) : 0;
  const reach = Math.max(span, Math.min(120, furthest + 4));
  // Square root: the first week is as wide as the following three.
  const x = (days: number) => Math.sqrt(Math.min(1, Math.max(0, days) / reach)) * 100;
  const beyond = open.filter((d) => daysUntil(d.dueAt) > reach).length;
  const masts = useMemo(() => {
    const byDay = new Map<number, DeadlineItem[]>();
    for (const d of open) {
      const days = Math.max(0, (Date.parse(d.dueAt) - Date.now()) / 86_400_000);
      if (days > reach) continue;
      const key = d.urgency === "overdue" ? -1 : Math.floor(days);
      byDay.set(key, [...(byDay.get(key) ?? []), d]);
    }
    return [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  }, [items, reach]);
  const names = tall && wide;
  // With names, each mast is one step lower than the one before: no two names share a line.
  const shown = Math.min(masts.length, 9);
  const today = new Date();
  const marks = [7, 14, 30, 60, 90].filter((n) => n < reach * 0.94);
  return (
    <div className="select-none" aria-hidden="true">
      <div className="relative" style={{ height: names ? shown * 27 + 62 : tall ? 112 : 80 }}>
        {/* the first three days */}
        <div className="hatch absolute bottom-7 left-0 h-4 text-crimson-500/70" style={{ width: `${x(3)}%` }} />
        <div className="absolute inset-x-0 bottom-7 h-px bg-ivory-500/70" />
        {Array.from({ length: Math.ceil(reach) }, (_, i) => {
          const d = new Date(today);
          d.setDate(d.getDate() + i);
          const monday = d.getDay() === 1;
          if (i > 31 && !monday) return null;
          return <span key={i} className={`absolute bottom-7 w-px ${monday ? "h-3 bg-ivory-500/70" : "h-1.5 bg-ink-600"}`} style={{ left: `${x(i)}%` }} />;
        })}
        {masts.map(([key, list], i) => {
          const d = list[0]!;
          const late = key < 0;
          const at = late ? 0 : x(key + 0.5);
          const u = d.urgency ?? "safe";
          const named = names && i < shown;
          const h = names ? (shown - Math.min(i, shown - 1)) * 27 + 10 : tall ? 62 - (i % 3) * 14 : 34 - (i % 2) * 10;
          const flip = at > 70;
          return (
            <div key={key} className="absolute bottom-7" style={{ left: `${at}%`, height: h }}>
              <span className={`absolute bottom-0 left-0 w-[2px] ${urgencyDot[u]}`} style={{ height: h }} />
              <span className={`absolute left-[1px] top-0 size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-ink-950 ${urgencyDot[u]}`} />
              {named && (
                <span className={`absolute -top-2.5 z-[1] flex w-max max-w-[24rem] gap-1.5 rounded-[2px] bg-ink-950/90 px-1.5 text-[13.5px] leading-5 ${flip ? "right-3" : "left-3"}`}>
                  <span className={`truncate font-semibold ${urgencyText[u]}`}>{splitTitle(d.title)[0]}</span>
                  {list.length > 1 && <span className="shrink-0 text-ivory-400">{t("home.moreItems", { n: list.length - 1 })}</span>}
                </span>
              )}
            </div>
          );
        })}
        <span className="absolute bottom-0 left-0 text-xs text-ivory-300">{t("home.today")}</span>
        {marks.map((n) => {
          const d = new Date(today);
          d.setDate(d.getDate() + n);
          if (x(n) < (wide ? 12 : 30) || (!wide && n === 14 && reach > 40)) return null;
          return (
            <span key={n} className="num absolute bottom-0 -translate-x-1/2 whitespace-nowrap text-xs text-ivory-500" style={{ left: `${x(n)}%` }}>
              {fmtShortDate(d.toISOString())}
            </span>
          );
        })}
        {beyond > 0 && <span className="absolute right-0 top-0 text-xs text-ivory-500">{t("deadlines.beyond", { n: beyond })}</span>}
      </div>
    </div>
  );
}
