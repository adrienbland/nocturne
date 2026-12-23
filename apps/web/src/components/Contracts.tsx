import type { DailyContract, RpgStat } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../i18n";
import { actions, useAction } from "../lib/queries";
import { setUi } from "../lib/ui";
import { Hourglass } from "./Focus";
import { Icon } from "./Icon";
import { StatGlyph } from "./StatGlyph";
import { STATS } from "./ui";
import { WaxSeal } from "./WaxSeal";
import { MenuButton, useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";

/** Priority as strokes, five for the most pressing: read at a glance, no label to decode. */
function PriorityMark({ p, done }: { p: number; done: boolean }) {
  return (
    <span className="flex h-4 w-6 shrink-0 items-end gap-[2px]" title={`P${p}`} role="img" aria-label={`P${p}`}>
      {[5, 4, 3, 2, 1].map((n, i) => (
        <span key={n} className={`w-[3px] rounded-[1px] ${done || p > n ? "bg-ink-600" : p === 1 ? "bg-crimson-500" : "bg-ivory-300"}`} style={{ height: `${6 + i * 2.5}px` }} />
      ))}
    </span>
  );
}

/** One contract: seal, priority, title, carry-over badge, stat glyph; actions on hover/focus. */
export function ContractRow({ c }: { c: DailyContract }) {
  const t = useT();
  const toggle = useAction(actions.toggleContract);
  const del = useAction(actions.deleteContract);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.contract(c), c.title);
  return (
    <li
      className="row group relative flex min-h-[3.5rem] items-center gap-3 rounded-[3px] py-2 outline-none focus-visible:bg-ivory-100/[.05]"
      tabIndex={0}
      {...menu}
      onKeyDown={(e) => {
        menu.onKeyDown(e);
        if (e.defaultPrevented || e.target !== e.currentTarget) return;
        const run = menus.run;
        if (e.key === " " || e.key === "Enter") (e.preventDefault(), void run(() => actions.toggleContract(c.id)));
        else if (/^[1-5]$/.test(e.key)) (e.preventDefault(), void run(() => actions.updateContract(c.id, { priority: Number(e.key) as 1 | 2 | 3 | 4 | 5 })));
        else if (e.key.toLowerCase() === "f" && !c.completed) (e.preventDefault(), setUi({ focus: true, focusContractId: c.id }));
        else if (e.key === "F2") (e.preventDefault(), (menus.contract(c).find((m) => m && m !== "sep" && m.hint === "F2") as { run: () => void }).run());
        else if (e.key === "Delete") (e.preventDefault(), (menus.contract(c).find((m) => m && m !== "sep" && m.hint === "Suppr") as { run: () => void }).run());
      }}
    >
      <WaxSeal stat={c.stat} checked={c.completed} onToggle={() => toggle.mutate(c.id)} disabled={toggle.isPending} label={t(c.completed ? "contracts.reopen" : "contracts.complete", { title: c.title })} />
      <PriorityMark p={c.priority} done={c.completed} />
      <span className={`min-w-0 flex-1 text-[15.5px] leading-snug transition-colors duration-300 [overflow-wrap:anywhere] ${c.completed ? "text-ivory-500 line-through decoration-crimson-700 decoration-2" : c.priority === 1 ? "font-semibold text-ivory-50" : "text-ivory-100"}`}>{c.title}</span>
      {!c.completed && c.ageDays > 0 && (
        <span title={t("contracts.lateHint", { n: c.ageDays })} className={`num shrink-0 text-[13px] ${c.ageDays >= 3 ? "text-crimson-400" : "text-ivory-400"}`}>
          {t("contracts.late", { n: c.ageDays })}
        </span>
      )}
      <span className="flex shrink-0 gap-0.5 opacity-100 transition-opacity md:absolute md:top-1/2 md:-translate-y-1/2 md:rounded-full md:bg-ink-800 md:shadow-[0_0_0_1px_#2C2C31] md:right-6 md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
        {!c.completed && (
          <button className="pill-ghost hidden size-9 px-0 text-ivory-400 sm:inline-flex" onClick={() => setUi({ focus: true, focusContractId: c.id })} aria-label={t("contracts.focus")} title={t("contracts.focus")}>
            <Hourglass progress={0} className="h-4 w-3.5" />
          </button>
        )}
        <button className="pill-ghost hidden size-9 px-0 text-ivory-400 md:inline-flex" onClick={() => del.mutate(c.id)} aria-label={`${t("common.delete")} ${c.title}`}>
          <Icon name="trash" className="size-4" />
        </button>
        <MenuButton build={() => menus.contract(c)} label={t("menu.more")} />
      </span>
      <span className="hidden w-4 shrink-0 text-ivory-500 sm:block" title={t(`stat.${c.stat}`)}>
        <StatGlyph stat={c.stat} className="size-4" />
      </span>
    </li>
  );
}

/** Inline add: type, pick priority with 1–5 keys or the chips, Enter. */
export function AddContract({ autoFocus }: { autoFocus?: boolean }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState(3);
  const [stat, setStat] = useState<RpgStat>("arcana");
  const create = useAction(actions.createContract);
  const submit = () => {
    if (!title.trim()) return;
    create.mutate({ title: title.trim(), priority, stat }, { onSuccess: () => setTitle("") });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="panel-quiet p-2 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_#858078]"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t("contracts.placeholder")}
        aria-label={t("contracts.add")}
        autoFocus={autoFocus}
        maxLength={200}
        className="h-11 w-full bg-transparent px-2.5 text-[16px] placeholder:text-ivory-600 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
        <span className="flex" role="group" aria-label={t("contracts.priority")}>
          {[1, 2, 3, 4, 5].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={priority === p}
              onClick={() => setPriority(p)}
              className={`num h-10 w-10 rounded-full text-[13px] transition-colors md:h-9 md:w-9 ${priority === p ? "bg-ivory-100 font-semibold text-ink-950" : "text-ivory-400 hover:text-ivory-50"}`}
            >
              P{p}
            </button>
          ))}
        </span>
        <span className="flex" role="group" aria-label={t("focus.chooseStat")}>
          {STATS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={stat === s}
              onClick={() => setStat(s)}
              title={t(`stat.${s}.hint`)}
              aria-label={t(`stat.${s}`)}
              className={`flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] transition-colors md:h-9 md:min-w-9 ${stat === s ? "bg-ivory-100/[.1] font-semibold text-ivory-50" : "text-ivory-400 hover:text-ivory-50"}`}
            >
              <StatGlyph stat={s} className="size-4" />
              {stat === s && <span>{t(`stat.${s}`)}</span>}
            </button>
          ))}
        </span>
        <button type="submit" className="pill-red ml-auto h-9 px-4" disabled={!title.trim() || create.isPending}>
          {t("common.add")}
        </button>
      </div>
    </form>
  );
}
