import type { RpgStat } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../i18n";
import { actions, useAction } from "../lib/queries";
import { readLine } from "./home/decree";
import { StatGlyph } from "./StatGlyph";
import { STATS } from "./ui";

/** Priority as strokes, five for the most pressing: read at a glance, no label to decode. */
export function PriorityMark({ p, done }: { p: number; done: boolean }) {
  return (
    <span className="flex h-4 w-6 shrink-0 items-end gap-[2px]" title={`P${p}`} role="img" aria-label={`P${p}`}>
      {[5, 4, 3, 2, 1].map((n, i) => (
        <span key={n} className={`w-[3px] rounded-[1px] ${done || p > n ? "bg-ink-600" : p === 1 ? "bg-crimson-500" : "bg-ivory-300"}`} style={{ height: `${6 + i * 2.5}px` }} />
      ))}
    </span>
  );
}

/** Inline add: type, pick priority with 1–5 keys or the chips, Enter. */
export function AddContract({ autoFocus }: { autoFocus?: boolean }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState(3);
  const [stat, setStat] = useState<RpgStat>("arcana");
  // Several lines pasted at once are as many contracts.
  const create = useAction(async (list: { title: string; priority: number }[]) => {
    for (const [i, c] of list.entries()) {
      await actions.createContract({ ...c, stat });
      // What is written leaves the field: a cut in the middle writes nothing twice.
      setTitle(list.slice(i + 1).map((l) => `${l.title} !${l.priority}`).join("\n"));
    }
    return null;
  });
  const list = title
    .split("\n")
    .map((l) => readLine(l, priority))
    .filter((c) => c !== null);
  const submit = () => {
    if (list.length && !create.isPending) create.mutate(list);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="paper desk-blank p-3"
    >
      <textarea
        value={title}
        rows={Math.min(8, title.split("\n").length)}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), submit());
        }}
        placeholder={t("contracts.placeholder")}
        aria-label={t("contracts.add")}
        title={t("today.linesHint")}
        autoFocus={autoFocus}
        maxLength={4000}
        className="block w-full resize-none bg-transparent px-2.5 py-2.5 text-[16px] leading-6 placeholder:text-ivory-600 focus:outline-none"
      />
      {list.length > 1 && <p className="px-2.5 pb-1.5 text-[13px] text-ivory-400">{t("today.lines", { n: list.length })}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
        <span className="flex" role="group" aria-label={t("contracts.priority")}>
          {[1, 2, 3, 4, 5].map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={priority === p}
              onClick={() => setPriority(p)}
              className={`num h-10 w-10 rounded-key text-[13px] transition-colors md:h-9 md:w-9 ${priority === p ? "bg-ivory-100 font-semibold text-ink-950" : "text-ivory-400 hover:text-ivory-50"}`}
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
              className={`flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-key px-2.5 text-[13px] transition-colors md:h-9 md:min-w-9 ${stat === s ? "bg-ivory-100/[.1] font-semibold text-ivory-50" : "text-ivory-400 hover:text-ivory-50"}`}
            >
              <StatGlyph stat={s} className="size-4" />
              {stat === s && <span>{t(`stat.${s}`)}</span>}
            </button>
          ))}
        </span>
        <button type="submit" className="pill-red ml-auto h-9 px-4" disabled={!list.length || create.isPending}>
          {t("common.add")}
        </button>
      </div>
    </form>
  );
}
