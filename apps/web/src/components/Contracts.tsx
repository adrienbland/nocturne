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

/** One contract: seal, priority, title, carry-over badge, stat glyph; actions on hover/focus. */
export function ContractRow({ c }: { c: DailyContract }) {
  const t = useT();
  const toggle = useAction(actions.toggleContract);
  const del = useAction(actions.deleteContract);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.contract(c), c.title);
  return (
    <li
      className="group flex min-h-[3.25rem] items-center gap-3 border-t border-ink-700/80 py-2 outline-none first:border-t-0 focus-visible:bg-ink-900"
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
      <WaxSeal checked={c.completed} onToggle={() => toggle.mutate(c.id)} disabled={toggle.isPending} label={t(c.completed ? "contracts.reopen" : "contracts.complete", { title: c.title })} />
      <span className={`num w-7 shrink-0 text-xs ${c.priority === 1 && !c.completed ? "text-crimson-400" : "text-ivory-500"}`}>P{c.priority}</span>
      <span className={`min-w-0 flex-1 text-[15px] leading-snug ${c.completed ? "text-ivory-500 line-through decoration-ink-600" : "text-ivory-100"}`}>{c.title}</span>
      {!c.completed && c.ageDays > 0 && (
        <span title={t("contracts.lateHint", { n: c.ageDays })} className={`num shrink-0 rounded px-1.5 py-0.5 text-[11px] ${c.ageDays >= 3 ? "bg-crimson-950 text-crimson-300" : "bg-ink-800 text-ivory-400"}`}>
          {t("contracts.late", { n: c.ageDays })}
        </span>
      )}
      <span className="flex shrink-0 gap-0.5 opacity-100 transition-opacity md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
        {!c.completed && (
          <button className="pill-ghost size-8 px-0 text-ivory-400" onClick={() => setUi({ focus: true, focusContractId: c.id })} aria-label={t("contracts.focus")} title={t("contracts.focus")}>
            <Hourglass progress={0} className="h-4 w-3.5" />
          </button>
        )}
        <button className="pill-ghost hidden size-8 px-0 text-ivory-500 md:inline-flex" onClick={() => del.mutate(c.id)} aria-label={`${t("common.delete")} ${c.title}`}>
          <Icon name="trash" className="size-4" />
        </button>
        <MenuButton build={() => menus.contract(c)} label={t("menu.more")} />
      </span>
      <span className="w-4 shrink-0 text-ivory-500" title={t(`stat.${c.stat}`)}>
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
      className="rounded-xl border border-ink-700 bg-ink-950/60 p-2 focus-within:border-ink-600"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t("contracts.placeholder")}
        aria-label={t("contracts.add")}
        autoFocus={autoFocus}
        maxLength={200}
        className="h-10 w-full bg-transparent px-2 text-[15px] placeholder:text-ivory-600 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 px-1 pt-1">
        <span className="flex">
        {[1, 2, 3, 4, 5].map((p) => (
          <button key={p} type="button" aria-pressed={priority === p} onClick={() => setPriority(p)} className={`num h-8 w-9 rounded text-xs ${priority === p ? "bg-ivory-100 text-ink-950" : "text-ivory-500 hover:text-ivory-100"}`}>
            P{p}
          </button>
        ))}
        </span>
        <span className="mx-1 hidden h-4 w-px bg-ink-700 sm:block" aria-hidden="true" />
        <span className="flex">
        {STATS.map((s) => (
          <button key={s} type="button" aria-pressed={stat === s} onClick={() => setStat(s)} title={t(`stat.${s}.hint`)} aria-label={t(`stat.${s}`)} className={`flex h-8 items-center gap-1.5 rounded px-2 text-xs ${stat === s ? "bg-ink-700 text-ivory-100" : "text-ivory-500 hover:text-ivory-100"}`}>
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
