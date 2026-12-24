import type { TodaySummary } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { todayLocal } from "../../lib/date";
import { actions, useAction } from "../../lib/queries";
import { splitTitle } from "../../lib/titles";
import { setUi } from "../../lib/ui";
import { Hourglass } from "../Focus";
import { center, tell } from "../realm/moments";
import { laterIds, pressing, putOff, type Task } from "./decree";

/** The sheet of the moment: one thing to do, the most pressing, and what one can answer to it. */
export function Decree({ d }: { d: TodaySummary }) {
  const t = useT();
  const [later, setLater] = useState(laterIds);
  const contract = useAction(actions.toggleContract);
  const deadline = useAction(actions.toggleDeadline);
  const habit = useAction((id: string) => actions.logHabit(id, todayLocal()));
  const busy = contract.isPending || deadline.isPending || habit.isPending;
  const all = pressing(d.contracts, d.deadlines, d.habits);
  const list = all.filter((x) => !later.includes(x.id));
  const now = list[0];
  const set = (ids: string[]) => (putOff(ids), setLater(ids));

  const why = (x: Task) =>
    x.kind === "deadline"
      ? x.days < 0
        ? t("today.late", { n: -x.days })
        : t(x.days === 0 ? "today.due0" : x.days === 1 ? "today.due1" : "today.dueN", { n: x.days })
      : x.kind === "contract"
        ? t(x.item.ageDays > 0 ? "today.keptOld" : "today.kept", { n: x.item.priority, d: x.item.ageDays })
        : t("today.habit");
  const done = (x: Task, el: HTMLElement) => {
    const at = center(el);
    if (x.kind === "contract") tell({ kind: "stamp", stat: x.item.stat, at });
    if (x.kind === "habit") tell({ kind: "stamp", stat: x.item.stat, at });
    ({ contract, deadline, habit })[x.kind].mutate(x.id);
  };

  if (!now)
    return (
      <section className="paper flex min-h-[13rem] flex-col justify-center p-6 sm:p-9" aria-label={t("today.now")}>
        <p className="display text-[clamp(1.7rem,3.4vw,2.7rem)] leading-none">{t(all.length ? "today.allLater" : "today.free")}</p>
        {!all.length && <p className="voice mt-3 max-w-[40ch] text-[17px] text-ivory-300">{t("today.freeLead")}</p>}
        <div className="mt-6 flex">
          {all.length ? (
            <button className="pill-ivory h-10" onClick={() => set([])}>
              {t("today.again")}
            </button>
          ) : (
            <Link href="/contracts" className="pill-ivory h-10">
              {t("today.freeAdd")}
            </Link>
          )}
        </div>
      </section>
    );

  const [title, where] = now.kind === "habit" ? [now.item.name, null] : now.kind === "deadline" ? splitTitle(now.item.title) : [now.item.title, null];
  const late = now.kind === "deadline" && now.days < 0;
  const url = now.kind === "deadline" ? now.item.url : undefined;
  return (
    <section className="paper flex min-h-[14.5rem] flex-col p-6 sm:p-9" aria-label={t("today.now")} aria-live="polite">
      <div className="flex items-baseline justify-between gap-4">
        <p className={`title text-[17px] ${late ? "text-crimson-500" : "text-ivory-300"}`}>{why(now)}</p>
        {list.length > 1 && <p className="num shrink-0 text-[13px] text-ivory-400">{t("today.left", { n: list.length - 1 })}</p>}
      </div>
      <p key={now.id} className={`decree display mt-3 break-words text-balance ${title.length > 44 ? "text-[clamp(1.5rem,2.7vw,2.2rem)] leading-[1.06]" : "text-[clamp(1.8rem,3.9vw,3.1rem)] leading-[1]"}`}>{title}</p>
      {where && <p className="mt-2.5 text-[14.5px] text-ivory-400">{where}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-6">
        <button className="pill-red h-11 px-5 text-[15px]" disabled={busy} onClick={(e) => done(now, e.currentTarget)}>
          {t("today.done")}
        </button>
        {now.kind !== "habit" && (
          <button className="pill-line h-11" onClick={() => setUi({ focus: true, ...(now.kind === "contract" ? { focusContractId: now.id } : {}) })}>
            <Hourglass progress={0.2} className="h-4 w-3.5" />
            {t("today.focus")}
          </button>
        )}
        {url && (
          <a className="pill-line h-11" href={url} target="_blank" rel="noreferrer noopener">
            {t("today.open")}
          </a>
        )}
        <button className="pill-ghost h-11 sm:ml-auto" onClick={() => set([...later, now.id])}>
          {t("today.later")}
        </button>
      </div>
    </section>
  );
}
