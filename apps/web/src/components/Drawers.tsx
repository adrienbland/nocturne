import type { DayBlock, DayBlockKind } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { todayLocal } from "../lib/date";
import { actions, useAction, useDay, useScratchpad } from "../lib/queries";
import { setUi, useUi } from "../lib/ui";
import { Icon } from "./Icon";
import { Drawer } from "./Overlay";
import { Empty, Field, PlusIcon, SwitchRow } from "./ui";
import { mergeBlocks, seanceBlocks, useTimetable } from "../lib/school";

const KINDS: DayBlockKind[] = ["school", "work", "focus", "personal"];
const kindInk: Record<DayBlockKind, string> = {
  school: "text-ivory-200",
  work: "text-ivory-500",
  focus: "text-crimson-500",
  personal: "text-ivory-600",
};

const nowHM = () => new Date().toTimeString().slice(0, 5);

/** Vertical list of today's blocks with a "now" marker. */
export function DayTimeline({ blocks, compact = false }: { blocks: DayBlock[]; compact?: boolean }) {
  const t = useT();
  const del = useAction(actions.deleteBlock);
  const now = nowHM();
  return (
    <ol className="relative">
      {blocks.map((b) => {
        const current = b.start <= now && now < b.end;
        const past = b.end <= now;
        return (
          <li key={b.id} className={`group flex items-stretch gap-4 py-2 ${past ? "opacity-50" : ""}`}>
            <span className="num w-11 shrink-0 text-right leading-tight">
              <span className={`block text-[15px] ${current ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{b.start}</span>
              <span className="block text-[13px] text-ivory-500">{b.end}</span>
            </span>
            <span className={`relative w-[5px] shrink-0 overflow-hidden rounded-[2px] ${current ? "bg-ivory-100" : `${kindInk[b.kind]} opacity-90`}`} aria-hidden="true">
              {!current && <span className="hatch absolute inset-0" />}
            </span>
            <span className="min-w-0 flex-1 py-px">
              <span className={`block text-[15px] leading-snug ${compact ? "truncate" : "[overflow-wrap:anywhere]"} ${current ? "font-semibold text-ivory-50" : "text-ivory-100"}`} title={b.title}>
                {b.title}
              </span>
              <span className="mt-0.5 block text-[13px] text-ivory-400">
                {[b.place, !compact && t(`day.kind.${b.kind}`), !compact && b.weekday !== undefined && t("day.repeat").toLowerCase()].filter(Boolean).join(", ")}
              </span>
            </span>
            {current && <span className="self-center text-[13px] font-semibold text-crimson-400">{t("day.now")}</span>}
            {!compact && !b.id.startsWith("tt:") && (
              <button
                className="pill-ghost size-9 self-center px-0 text-ivory-400 focus:opacity-100 group-hover:opacity-100 md:opacity-0"
                onClick={() => del.mutate(b.id)}
                aria-label={`${t("common.delete")} ${b.title}`}
              >
                <Icon name="trash" className="size-4" />
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function AddBlock() {
  const t = useT();
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:00");
  const [kind, setKind] = useState<DayBlockKind>("school");
  const [repeat, setRepeat] = useState(false);
  const create = useAction(actions.createBlock);
  return (
    <form
      className="panel-quiet space-y-4 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || end <= start) return;
        create.mutate(
          { title: title.trim(), start, end, kind, ...(repeat ? { weekday: new Date().getDay() } : { date: todayLocal() }) },
          { onSuccess: () => setTitle("") },
        );
      }}
    >
      <Field label={t("common.title")}>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <input type="time" className="field num" value={start} onChange={(e) => setStart(e.target.value)} aria-label={t("day.start")} />
        <input type="time" className="field num" value={end} onChange={(e) => setEnd(e.target.value)} aria-label={t("day.end")} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`h-10 rounded-full px-3.5 text-[13px] transition-colors md:h-9 ${kind === k ? "bg-ivory-100 font-semibold text-ink-950" : "text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] hover:text-ivory-50"}`}
          >
            {t(`day.kind.${k}`)}
          </button>
        ))}
      </div>
      <SwitchRow label={t("day.repeat")} checked={repeat} onChange={setRepeat} />
      {end <= start && (
        <p className="text-xs text-ember-400">
          {t("day.endBeforeStart")}
        </p>
      )}
      <button className="pill-ivory h-11 w-full" disabled={create.isPending || !title.trim() || end <= start}>
        <PlusIcon /> {t("day.add")}
      </button>
    </form>
  );
}

export function DayDrawer() {
  const t = useT();
  const ui = useUi();
  const { data } = useDay(todayLocal());
  const tt = useTimetable();
  if (!ui.day) return null;
  const blocks = mergeBlocks(data ?? [], seanceBlocks(tt.data?.seances, todayLocal()));
  return (
    <Drawer title={t("day.title")} onClose={() => setUi({ day: false })}>
      <div className="space-y-6">
        {blocks.length > 0 ? <DayTimeline blocks={blocks} /> : <Empty>{t("day.empty")}</Empty>}
        <AddBlock />
      </div>
    </Drawer>
  );
}

/** Autosaving scratchpad (debounced 700 ms). */
export function ScratchDrawer() {
  const t = useT();
  const ui = useUi();
  const { data } = useScratchpad();
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (ui.scratch) setTimeout(() => area.current?.focus(), 50);
  }, [ui.scratch]);
  if (!ui.scratch) return null;

  const value = text ?? data?.content ?? "";
  return (
    <Drawer title={t("scratch.title")} onClose={() => setUi({ scratch: false })}>
      <textarea
        ref={area}
        value={value}
        placeholder={t("scratch.placeholder")}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          setStatus("saving");
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void actions.saveScratchpad(v).then(() => setStatus("saved")), 700);
        }}
        className="ruled h-[calc(100dvh-9rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full resize-none bg-transparent text-[16px] text-ivory-100 placeholder:text-ivory-600 focus:outline-none"
        maxLength={100000}
      />
      <p className="mt-2 h-4 text-right text-[13px] text-ivory-400" aria-live="polite">
        {status === "saving" ? t("scratch.saving") : status === "saved" ? t("scratch.saved") : ""}
      </p>
    </Drawer>
  );
}
