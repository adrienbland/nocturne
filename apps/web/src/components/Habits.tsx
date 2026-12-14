import type { HabitItem } from "@nocturne/shared";
import { useT } from "../i18n";
import { todayLocal } from "../lib/date";
import { getPrefs } from "../lib/prefs";
import { actions, useAction } from "../lib/queries";
import { sfx } from "../lib/sound";
import { Icon } from "./Icon";
import { StatGlyph } from "./StatGlyph";
import { useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";

/** Last 7 local days, oldest first. */
export function lastSevenDays(): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    return d;
  });
}

/** Shared column template so the header lines up with the rows. */
export const habitGrid = (editable: boolean) =>
  `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 ${editable ? "sm:grid-cols-[minmax(0,1fr)_17rem_2.5rem_2rem]" : "sm:grid-cols-[minmax(0,1fr)_15rem_2.5rem]"}`;

const dayLabel = (d: Date) => {
  const loc = getPrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const s = new Intl.DateTimeFormat(loc, { weekday: "short" }).format(d).replace(".", "");
  return s.slice(0, 2);
};

export function WeekHeader({ editable = false }: { editable?: boolean }) {
  return (
    <div className={`${habitGrid(editable)} hidden sm:grid`} aria-hidden="true">
      <div className="col-start-2 grid grid-cols-7 gap-1.5">
        {lastSevenDays().map((d, i) => (
          <span key={i} className={`text-center text-[11px] capitalize ${i === 6 ? "text-ivory-100" : "text-ivory-500"}`}>
            {dayLabel(d)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Habit name + 7 day cells you can tick (past days too). Done cells are filled crimson. */
export function HabitRow({ h, editable = false }: { h: HabitItem; editable?: boolean }) {
  const t = useT();
  const log = useAction((date: string) => actions.logHabit(h.id, date));
  const archive = useAction(actions.archiveHabit);
  const done = new Set(h.completedDates);
  const loc = getPrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const menus = useItemMenus();
  const menu = useMenu(() => menus.habit(h), h.name);
  return (
    <li className={`group ${habitGrid(editable)} border-t border-ink-700/80 py-2.5 first:border-t-0`} {...menu}>
      <div className="flex min-w-0 items-center gap-2.5">
        <StatGlyph stat={h.stat} className="size-3.5 shrink-0 text-ivory-500" />
        <span className="truncate text-[15px] text-ivory-100">{h.name}</span>
      </div>
      <span className={`num order-2 text-right text-xs sm:order-3 ${h.streak >= 3 ? "text-crimson-400" : "text-ivory-500"}`}>
        {h.streak > 0 ? t("habits.streak", { n: h.streak }) : "–"}
      </span>
      <div className="order-3 col-span-2 grid grid-cols-7 gap-1.5 sm:order-2 sm:col-span-1">
        {lastSevenDays().map((d, i) => {
          const key = todayLocal(d);
          const on = done.has(key);
          const today = key === todayLocal();
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              aria-label={t("habits.toggle", { name: h.name, day: new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric" }).format(d) })}
              onClick={() => {
                if (!on) sfx.seal();
                log.mutate(key);
              }}
              disabled={log.isPending}
              className={`h-10 rounded-md transition-colors sm:h-8 ${
                on ? "bg-crimson-500 hover:bg-crimson-600" : today ? "border border-ivory-500 hover:border-crimson-500" : "border border-ink-700 hover:border-ink-600"
              }`}
            >
              <span className="text-[10px] text-ivory-100/70 sm:hidden">{i === 6 || i === 0 ? dayLabel(d) : ""}</span>
            </button>
          );
        })}
      </div>
      {editable && (
        <button className="pill-ghost order-4 size-8 px-0 text-ivory-500 opacity-0 focus:opacity-100 group-hover:opacity-100 max-sm:hidden" onClick={() => archive.mutate(h.id)} aria-label={`${t("habits.archive")} ${h.name}`}>
          <Icon name="trash" className="size-4" />
        </button>
      )}
    </li>
  );
}
