import type { HabitItem } from "@nocturne/shared";
import { useT } from "../i18n";
import { todayLocal } from "../lib/date";
import { getPrefs } from "../lib/prefs";
import { actions, useAction } from "../lib/queries";
import { sfx } from "../lib/sound";
import { Icon } from "./Icon";
import { center, tell } from "./realm/moments";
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
  `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2.5 ${editable ? "sm:grid-cols-[minmax(0,1fr)_minmax(17rem,1.5fr)_3.5rem_2.5rem]" : "sm:grid-cols-[minmax(0,1fr)_13rem_2.75rem]"}`;

const dayLabel = (d: Date) => {
  const loc = getPrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const s = new Intl.DateTimeFormat(loc, { weekday: "short" }).format(d).replace(".", "");
  return s.slice(0, 2);
};

export function WeekHeader({ editable = false }: { editable?: boolean }) {
  return (
    <div className={`${habitGrid(editable)} mb-1`} aria-hidden="true">
      <div className="col-span-2 grid grid-cols-7 sm:col-span-1 sm:col-start-2">
        {lastSevenDays().map((d, i) => (
          <span key={i} className={`text-center text-xs capitalize ${i === 6 ? "font-semibold text-ivory-50" : "text-ivory-500"}`}>
            {dayLabel(d)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Habit name + 7 days you can tick (past days too). Days held in a row join up: the chain is what one keeps. */
export function HabitRow({ h, editable = false }: { h: HabitItem; editable?: boolean }) {
  const t = useT();
  const log = useAction((date: string) => actions.logHabit(h.id, date));
  const archive = useAction(actions.archiveHabit);
  const done = new Set(h.completedDates);
  const loc = getPrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const menus = useItemMenus();
  const menu = useMenu(() => menus.habit(h), h.name);
  const days = lastSevenDays();
  const on = days.map((d) => done.has(todayLocal(d)));
  return (
    <li className={`row group ${habitGrid(editable)} ${editable ? "py-4" : "py-3"}`} {...menu}>
      <div className="flex min-w-0 items-center gap-2.5">
        <StatGlyph stat={h.stat} className="size-3.5 shrink-0 text-ivory-500" />
        <span className={`leading-snug text-ivory-50 [overflow-wrap:anywhere] ${editable ? "title text-[18px]" : "text-[15px]"}`}>{h.name}</span>
      </div>
      <span className="order-2 flex items-baseline justify-end gap-1 sm:order-3" title={t("habits.title")}>
        {h.streak > 0 ? (
          <>
            <span className={`figure ${editable ? "text-[2.1rem]" : "text-[1.55rem]"} ${h.streak >= 3 ? "text-crimson-400" : "text-ivory-200"}`}>{h.streak}</span>
            <span className="text-xs text-ivory-400">{t("deadlines.daysShort")}</span>
          </>
        ) : (
          <span className="figure etched text-[1.55rem]">0</span>
        )}
      </span>
      <div className="order-3 col-span-2 grid grid-cols-7 sm:order-2 sm:col-span-1">
        {days.map((d, i) => {
          const key = todayLocal(d);
          const today = i === 6;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on[i]}
              aria-label={t("habits.toggle", { name: h.name, day: new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric" }).format(d) })}
              onClick={(e) => {
                if (!on[i]) (navigator.vibrate?.(8), sfx.seal());
                tell({ kind: "stamp", stat: h.stat, at: center(e.currentTarget), undone: on[i] });
                log.mutate(key);
              }}
              disabled={log.isPending}
              className={`group/day relative ${editable ? "h-12" : "h-10"}`}
            >
              {on[i] ? (
                <span
                  className={`absolute inset-y-1.5 bg-crimson-500 transition-colors group-hover/day:bg-[#e02f46] ${on[i - 1] ? "left-0" : "left-[3px] rounded-l-full"} ${on[i + 1] ? "right-0 shadow-[inset_-1px_0_0_#8C1828]" : "right-[3px] rounded-r-full"}`}
                />
              ) : (
                <span
                  className={`absolute inset-x-[3px] inset-y-1.5 overflow-hidden rounded-full transition-shadow ${today ? "shadow-[inset_0_0_0_1.5px_#CFC9BE] group-hover/day:shadow-[inset_0_0_0_1.5px_#D7263D]" : "shadow-[inset_0_0_0_1px_#2C2C31] group-hover/day:shadow-[inset_0_0_0_1px_#858078]"}`}
                >
                  {!today && <span className="hatch absolute inset-0 text-ink-700" />}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {editable && (
        <button className="pill-ghost order-4 size-9 px-0 text-ivory-400 opacity-0 focus:opacity-100 group-hover:opacity-100 max-sm:hidden" onClick={() => archive.mutate(h.id)} aria-label={`${t("habits.archive")} ${h.name}`}>
          <Icon name="trash" className="size-4" />
        </button>
      )}
    </li>
  );
}
