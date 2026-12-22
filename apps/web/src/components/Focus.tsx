import type { DailyContract, FocusSession, RpgStat } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { clock } from "../lib/date";
import { usePrefs } from "../lib/prefs";
import { actions, useAction, useActiveFocus, useContracts } from "../lib/queries";
import { sfx } from "../lib/sound";
import { setUi, useUi } from "../lib/ui";
import { Sheet } from "./Overlay";
import { StatGlyph } from "./StatGlyph";
import { Meter, Segmented, StatPicker } from "./ui";
import { notify } from "../lib/notify";

/** Remaining ms of the running session, ticking every second; auto-claims when it reaches zero. */
let notifiedFocus: string | null = null;

export function useFocusClock() {
  const t = useT();
  const { data: session } = useActiveFocus();
  const [now, setNow] = useState(Date.now());
  const complete = useAction(actions.completeFocus);
  const claimed = useRef<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session]);

  const remaining = session ? new Date(session.endsAt).getTime() - now : 0;
  const total = session ? session.minutes * 60_000 : 1;

  useEffect(() => {
    if (session && remaining <= 0 && claimed.current !== session.id && !complete.isPending) {
      claimed.current = session.id;
      sfx.anvil();
      complete.mutate(session.id);
      // Several components run this clock: one notification per session.
      if (notifiedFocus !== session.id) {
        notifiedFocus = session.id;
        notify(t("notify.focusDone"), t("notify.focusDoneBody"));
      }
    }
  }, [session, remaining, complete]);

  useEffect(() => {
    document.title = session && remaining > 0 ? `${clock(remaining)} · Nocturne` : "Nocturne";
  }, [session, remaining]);

  return { session: session ?? null, remaining, progress: session ? 1 - remaining / total : 0 };
}

/** Hourglass drawn from two triangles; sand level follows progress. */
export function Hourglass({ progress, className = "size-5" }: { progress: number; className?: string }) {
  const p = Math.min(1, Math.max(0, progress));
  return (
    <svg viewBox="0 0 20 24" className={className} aria-hidden="true">
      <path d="M4 2h12M4 22h12M5 2c0 6 10 6 10 10S5 16 5 22M15 2c0 6-10 6-10 10s10 4 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d={`M${6 + p * 3.2} ${4 + p * 6} L${14 - p * 3.2} ${4 + p * 6} L10 11.5 Z`} fill="#D7263D" opacity={1 - p * 0.9} />
      <path d={`M10 ${21 - p * 7} L${10 + p * 4.5} 21 L${10 - p * 4.5} 21 Z`} fill="#D7263D" />
    </svg>
  );
}

/** The focus panel: start form when idle, countdown when running. Used on the home screen and in the sheet. */
export function FocusPanel({ compact = false, presetContractId }: { compact?: boolean; presetContractId?: string }) {
  const t = useT();
  const { session, remaining, progress } = useFocusClock();
  return session ? (
    <RunningFocus session={session} remaining={remaining} progress={progress} compact={compact} />
  ) : (
    <StartFocus presetContractId={presetContractId} />
  );

  function RunningFocus({ session, remaining, progress, compact }: { session: FocusSession; remaining: number; progress: number; compact: boolean }) {
    const cancel = useAction(actions.cancelFocus);
    const { data: contracts } = useContracts();
    const contract = contracts?.find((c) => c.id === session.contractId);
    return (
      <div className={compact ? "py-2" : ""}>
        <div className="flex items-center gap-5">
          <Hourglass progress={progress} className="h-20 w-16 shrink-0 text-ivory-400" />
          <div className="min-w-0 flex-1">
            <p className="figure text-[clamp(3.6rem,9vw,4.75rem)] text-ivory-50" aria-live="off">
              {clock(remaining)}
            </p>
            <p className="mt-2.5 flex items-center gap-1.5 text-sm text-ivory-300">
              <StatGlyph stat={session.stat} className="size-3.5 shrink-0" />
              <span className="truncate">{contract ? contract.title : t(`stat.${session.stat}`)}</span>
            </p>
          </div>
        </div>
        <Meter className="mt-5 h-2" value={progress} label={t("focus.running")} />
        <button className="pill-ghost -ml-3 mt-3 text-ivory-400" onClick={() => cancel.mutate(session.id)} disabled={cancel.isPending}>
          {t("focus.cancel")}
        </button>
      </div>
    );
  }
}

function StartFocus({ presetContractId }: { presetContractId?: string }) {
  const t = useT();
  const { focusMinutes } = usePrefs();
  const { data: contracts } = useContracts();
  const open = (contracts ?? []).filter((c) => !c.completed);
  const [contractId, setContractId] = useState<string>(presetContractId ?? "");
  const [stat, setStat] = useState<RpgStat>("arcana");
  const [minutes, setMinutes] = useState(focusMinutes);
  const start = useAction(actions.startFocus);
  const chosen = open.find((c) => c.id === contractId);

  useEffect(() => setContractId(presetContractId ?? ""), [presetContractId]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start.mutate(chosen ? { minutes, contractId: chosen.id } : { minutes, stat }, { onSuccess: () => setUi({ focus: false }) });
      }}
    >
      <label className="block">
        <span className="mb-2 block text-sm font-medium text-ivory-200">{t("focus.on")}</span>
        <select className="field" value={contractId} onChange={(e) => setContractId(e.target.value)}>
          <option value="">{t("focus.free")}</option>
          {open.map((c: DailyContract) => (
            <option key={c.id} value={c.id}>
              P{c.priority}, {c.title}
            </option>
          ))}
        </select>
      </label>
      {!chosen && <StatPicker value={stat} onChange={setStat} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label={t("settings.focus")} value={minutes} options={[...new Set([15, 25, 50, focusMinutes])].sort((a, b) => a - b).map((m) => [m, m] as const)} onChange={setMinutes} />
        <button type="submit" className="pill-red h-10 px-5" disabled={start.isPending}>
          {t("focus.start", { n: minutes })}
        </button>
      </div>
    </form>
  );
}

export function FocusSheet() {
  const t = useT();
  const ui = useUi();
  if (!ui.focus) return null;
  return (
    <Sheet title={t("focus.title")} onClose={() => setUi({ focus: false, focusContractId: undefined })}>
      <FocusPanel presetContractId={ui.focusContractId} compact />
    </Sheet>
  );
}

/** Topbar chip: shows the countdown while running, opens the focus sheet. */
export function FocusChip() {
  const t = useT();
  const { session, remaining, progress } = useFocusClock();
  return (
    <button
      onClick={() => setUi({ focus: true })}
      className={session ? "pill h-10 gap-2 bg-crimson-950 px-3 text-ivory-100 ring-1 ring-crimson-700 hover:bg-crimson-900" : "pill-ghost hidden h-10 gap-2 px-3 md:inline-flex"}
      aria-label={t("focus.title")}
    >
      <Hourglass progress={progress} className="h-5 w-4 text-ivory-400" />
      {session ? <span className="num text-sm">{clock(remaining)}</span> : <span className="hidden text-sm lg:inline">{t("focus.title")}</span>}
    </button>
  );
}
