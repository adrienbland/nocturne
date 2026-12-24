import type { DeadlineItem } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { usePrefs } from "../../lib/prefs";
import { splitTitle } from "../../lib/titles";
import { Icon } from "../Icon";
import { SectionTitle } from "../ui";

/** The month cut in the wall: a niche a day, a mark for each thing due. A day opens a new deadline. */
export function MonthWall({ items, onPick }: { items: DeadlineItem[]; onPick: (day: string) => void }) {
  const t = useT();
  const loc = usePrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const [off, setOff] = useState(0);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + off, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const size = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const today = todayLocal();
  const by = new Map<string, DeadlineItem[]>();
  for (const d of items) {
    const k = todayLocal(new Date(d.dueAt));
    by.set(k, [...(by.get(k) ?? []), d]);
  }
  return (
    <section aria-label={t("today.month")}>
      <SectionTitle
        action={
          <span className="flex items-center gap-1">
            {off !== 0 && (
              <button className="link mr-2" onClick={() => setOff(0)}>
                {t("today.back")}
              </button>
            )}
            <button className="pill-ghost size-10 px-0" onClick={() => setOff(off - 1)} aria-label={t("today.prev")}>
              <Icon name="next" className="size-4 rotate-180" />
            </button>
            <button className="pill-ghost size-10 px-0" onClick={() => setOff(off + 1)} aria-label={t("today.next")}>
              <Icon name="next" className="size-4" />
            </button>
          </span>
        }
      >
        <span className="capitalize-first inline-block" aria-live="polite">
          {first.toLocaleDateString(loc, { month: "long", year: "numeric" })}
        </span>
      </SectionTitle>
      <div className="month-wall">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pb-1.5 text-center text-xs text-ivory-500" aria-hidden="true">
            {new Date(2024, 0, 1 + i).toLocaleDateString(loc, { weekday: "short" }).slice(0, 2)}
          </span>
        ))}
        {Array.from({ length: size }, (_, i) => {
          const d = new Date(first);
          d.setDate(i + 1);
          const key = todayLocal(d);
          const due = by.get(key) ?? [];
          const open = due.filter((x) => !x.completed);
          const past = key < today;
          const say = d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
          return (
            <button
              key={key}
              type="button"
              className="month-day"
              data-due={open.length ? (past ? "late" : "yes") : undefined}
              data-past={past || undefined}
              aria-current={key === today ? "date" : undefined}
              style={i ? undefined : { gridColumnStart: lead + 1 }}
              onClick={() => onPick(key)}
              title={due.map((x) => splitTitle(x.title)[0]).join("\n") || undefined}
              aria-label={due.length ? `${t("today.dayN", { d: say, n: due.length })}, ${due.map((x) => splitTitle(x.title)[0]).join(", ")}` : t("today.day0", { d: say })}
            >
              <span className="num">{i + 1}</span>
              <span className="flex h-2 gap-[3px]" aria-hidden="true">
                {due.slice(0, 4).map((x) => (
                  <i key={x.id} className={x.completed ? "month-kept" : ""} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
