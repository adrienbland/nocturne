import type { DayBlock, DayBlockKind } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { todayLocal } from "../lib/date";
import { actions, useAction, useDay, useScratchpad } from "../lib/queries";
import { setUi, useUi } from "../lib/ui";
import { Icon } from "./Icon";
import { Drawer } from "./Overlay";
import { Empty, Field, PlusIcon } from "./ui";
import { mergeBlocks, seanceBlocks, useTimetable } from "../lib/school";

const KINDS: DayBlockKind[] = ["school", "work", "focus", "personal"];
const kindBar: Record<DayBlockKind, string> = {
  school: "bg-ivory-200",
  work: "bg-ivory-500",
  focus: "bg-crimson-500",
  personal: "bg-ink-600",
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
          <li key={b.id} className={`group flex items-stretch gap-3 py-1.5 ${past ? "opacity-45" : ""}`}>
            <span className="num w-[5.5rem] shrink-0 pt-0.5 text-xs text-ivory-400">
              {b.start}–{b.end}
            </span>
            <span className={`w-[3px] shrink-0 rounded ${kindBar[b.kind]}`} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className={`block text-sm ${compact ? "truncate" : "break-words"} ${current ? "text-ivory-100" : "text-ivory-200"}`} title={b.title}>
                {b.title}
              </span>
              {b.place && <span className="block text-xs text-ivory-400">{b.place}</span>}
              {!compact && (
                <span className="text-xs text-ivory-500">
                  {t(`day.kind.${b.kind}`)}
                  {b.weekday !== undefined ? ` · ${t("day.repeat").toLowerCase()}` : ""}
                </span>
              )}
            </span>
            {current && <span className="self-center rounded-full bg-crimson-500 px-2 py-0.5 text-[11px] font-semibold text-white">{t("day.now")}</span>}
            {!compact && !b.id.startsWith("tt:") && (
              <button
                className="pill-ghost size-8 self-center px-0 text-ivory-500 opacity-0 focus:opacity-100 group-hover:opacity-100"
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
      className="space-y-3 rounded-xl border border-ink-700 p-4"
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
        <input type="time" className="field num" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start" />
        <input type="time" className="field num" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="End" />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`h-8 rounded-full border px-3 text-xs ${kind === k ? "border-ivory-200 text-ivory-100" : "border-ink-600 text-ivory-400"}`}
          >
            {t(`day.kind.${k}`)}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm text-ivory-200">
        <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="size-4 accent-crimson-500" />
        {t("day.repeat")}
      </label>
      {end <= start && (
        <p className="text-xs text-ember-400">
          {start} → {end}
        </p>
      )}
      <button className="pill-ivory w-full" disabled={create.isPending || !title.trim() || end <= start}>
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
        className="h-[calc(100dvh-11rem)] w-full resize-none rounded-xl border border-ink-700 bg-ink-950 p-4 text-[15px] leading-relaxed placeholder:text-ivory-600 focus:border-ink-600 focus:outline-none"
        maxLength={100000}
      />
      <p className="mt-2 h-4 text-right text-xs text-ivory-500" aria-live="polite">
        {status === "saving" ? t("scratch.saving") : status === "saved" ? t("scratch.saved") : ""}
      </p>
    </Drawer>
  );
}
