import type { DeadlineItem } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtDayMonth, todayLocal } from "../../lib/date";
import { usePrefs } from "../../lib/prefs";
import { splitTitle } from "../../lib/titles";
import { Icon } from "../Icon";
import { useItemMenus } from "../ItemMenus";
import { SectionTitle } from "../ui";

/**
 * The month cut in the wall: a niche a day, a mark for each thing due. A day opens a new deadline;
 * a day that holds something can be carried to another one, over the arrows to change month.
 */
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
  const { run } = useItemMenus();
  const [held, setHeld] = useState<{ from: string; list: DeadlineItem[]; over: string | null } | null>(null);
  const paper = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const justHeld = useRef(-1e9);
  useEffect(() => () => stop.current?.(), []);
  const move = (list: DeadlineItem[], to: string) => {
    const at = (d: DeadlineItem) => {
      const [y, m, n] = to.split("-").map(Number) as [number, number, number];
      const x = new Date(d.dueAt);
      x.setFullYear(y, m - 1, n);
      return x.toISOString();
    };
    const all = (when: (d: DeadlineItem) => string) => Promise.all(list.map((d) => api(`/api/deadlines/${d.id}`, { method: "PATCH", body: { dueAt: when(d) } }))).then(() => ({}));
    void run(() => all(at), t("sky.moved", { d: fmtDayMonth(new Date(`${to}T12:00`)) }), () => all((d) => d.dueAt));
  };
  const lift = (e0: React.PointerEvent, from: string, list: DeadlineItem[]) => {
    if (e0.button || e0.pointerType === "touch" || !list.length) return;
    const { pointerId: id, clientX: x0, clientY: y0 } = e0;
    let far = false;
    let over: string | null = null;
    let turn = 0;
    const put = (e: PointerEvent) => paper.current && (paper.current.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 10}px) rotate(-2.5deg)`);
    const go = (e: PointerEvent) => {
      if (e.pointerId !== id || (!far && Math.hypot(e.clientX - x0, e.clientY - y0) < 6)) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const next = el?.closest<HTMLElement>("[data-day]")?.dataset.day ?? null;
      const arrow = el?.closest<HTMLElement>("[data-turn]")?.dataset.turn;
      if (!arrow) (clearInterval(turn), (turn = 0));
      else if (!turn) turn = window.setInterval(() => setOff((o) => o + Number(arrow)), 600);
      if (!far || next !== over) setHeld({ from, list, over: next });
      far = true;
      over = next;
      requestAnimationFrame(() => put(e));
    };
    const end = (e?: Event) => {
      stop.current?.();
      if (!far) return;
      justHeld.current = performance.now();
      setHeld(null);
      if (e?.type === "pointerup" && over && over !== from) move(list, over);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && end();
    stop.current = () => {
      clearInterval(turn);
      removeEventListener("pointermove", go);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      removeEventListener("keydown", key);
      stop.current = null;
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
    addEventListener("keydown", key);
  };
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
            <button className="pill-ghost size-10 px-0" data-turn="-1" onClick={() => setOff(off - 1)} aria-label={t("today.prev")}>
              <Icon name="next" className="size-4 rotate-180" />
            </button>
            <button className="pill-ghost size-10 px-0" data-turn="1" onClick={() => setOff(off + 1)} aria-label={t("today.next")}>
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
              data-day={key}
              data-over={(held && held.over === key && key !== held.from) || undefined}
              data-from={held?.from === key || undefined}
              onPointerDown={(e) => lift(e, key, open)}
              onClick={() => performance.now() - justHeld.current > 80 && onPick(key)}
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
      {held &&
        createPortal(
          <div ref={paper} className="month-held">
            {held.list.map((d) => (
              <span key={d.id} className="block">
                {splitTitle(d.title)[0]}
              </span>
            ))}
            {held.over && <b>{fmtDayMonth(new Date(`${held.over}T12:00`))}</b>}
          </div>,
          document.body,
        )}
    </section>
  );
}
