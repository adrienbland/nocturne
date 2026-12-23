import type { DailyContract, FocusSession, RpgStat } from "@nocturne/shared";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { clock } from "../lib/date";
import { usePrefs } from "../lib/prefs";
import { actions, qk, queryClient, useAction, useActiveFocus, useContracts } from "../lib/queries";
import { sfx, sound } from "../lib/sound";
import { setUi, useUi } from "../lib/ui";
import { Sheet } from "./Overlay";
import { life } from "./realm/alive";
import { tell } from "./realm/moments";
import type { VigilState } from "./realm/spells/vigil/Vigil";
import { StatGlyph } from "./StatGlyph";
import { Meter, Segmented, StatPicker } from "./ui";
import { notify } from "../lib/notify";

const Vigil = lazy(() => import("./realm/spells/vigil/Vigil").then((m) => ({ default: m.Vigil })));

/** Remaining ms of the running session, ticking every second; auto-claims when it reaches zero. */
let notifiedFocus: string | null = null;
/** Several clocks run at once (the bar, the home page): only one asks for the reward, and asks again if it failed. */
let claiming: string | null = null;

export function useFocusClock() {
  const t = useT();
  const { data: session } = useActiveFocus();
  const [now, setNow] = useState(Date.now());
  const complete = useAction(actions.completeFocus);

  useEffect(() => {
    if (!session) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [session]);

  const remaining = session ? new Date(session.endsAt).getTime() - now : 0;
  const total = session ? session.minutes * 60_000 : 1;

  useEffect(() => {
    if (session && remaining <= 0 && claiming !== session.id) {
      const id = (claiming = session.id);
      complete.mutateAsync(id).catch(() =>
        setTimeout(() => {
          if (claiming === id) claiming = null;
          void queryClient.invalidateQueries({ queryKey: qk.focus });
        }, 5000),
      );
      // Several components run this clock: one notification per session.
      if (notifiedFocus !== session.id) {
        notifiedFocus = session.id;
        sfx.anvil();
        setTimeout(() => sound.play("snuff"), 260);
        tell({ kind: "focus", state: "done", stat: session.stat });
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

const Scene = ({ state, className }: { state: VigilState; className?: string }) => (
  <Suspense fallback={<div className={className} style={{ aspectRatio: "440 / 300" }} />}>
    <Vigil state={state} className={className} />
  </Suspense>
);

/** The focus panel: start form when idle, countdown when running. Used on the home screen and in the sheet (`compact`). */
export function FocusPanel({ compact = false, presetContractId }: { compact?: boolean; presetContractId?: string }) {
  const { session, remaining, progress } = useFocusClock();
  /** The one that has just run out here: its smoke is still in the air. */
  const [over, setOver] = useState<FocusSession | null>(null);
  const { focusMinutes } = usePrefs();
  const [minutes, setMinutes] = useState(focusMinutes);
  // Kept from the instant it runs out, before the server has taken it back: the drawing goes straight from one to the other.
  const done = !!session && remaining <= 0;
  useEffect(() => {
    if (session) setOver(done ? session : null);
  }, [session, done]);

  // One drawing through the three states, so that it is the same glass that is turned, runs and ends.
  const ended = over ?? (session && remaining <= 0 ? session : null);
  const state: VigilState = ended
    ? { kind: "over", id: ended.id, minutes: ended.minutes }
    : session
      ? { kind: "running", id: session.id, minutes: session.minutes, endsAt: session.endsAt }
      : { kind: "ready", minutes };
  const shown = compact || state.kind !== "ready";
  return (
    <div className={compact ? "pb-2" : ""}>
      {shown && <Scene state={state} className="vigil mx-auto max-w-[440px]" />}
      {ended ? (
        <Over session={ended} onAgain={() => setOver(null)} />
      ) : session ? (
        <RunningFocus session={session} remaining={remaining} progress={progress} />
      ) : (
        <div className={shown ? "mt-5" : ""}>
          <StartFocus inSheet={compact} presetContractId={presetContractId} minutes={minutes} setMinutes={setMinutes} />
        </div>
      )}
    </div>
  );
}

function Over({ session, onAgain }: { session: FocusSession; onAgain: () => void }) {
  const t = useT();
  return (
    <div className="mt-4 text-center" role="status">
      <p className="title text-2xl text-ivory-50">{t("focus.over")}</p>
      <p className="voice mt-1 text-[15px] text-ivory-300">{t("focus.overBody")}</p>
      <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-ivory-300">
        <StatGlyph stat={session.stat} className="size-3.5" />
        <span className="num">{session.minutes} min</span>
      </p>
      <button className="pill-line mt-4 h-10 px-5" onClick={onAgain}>
        {t("focus.again")}
      </button>
    </div>
  );
}

function RunningFocus({ session, remaining, progress }: { session: FocusSession; remaining: number; progress: number }) {
  const t = useT();
  const cancel = useAction(actions.cancelFocus);
  const { data: contracts } = useContracts();
  const contract = contracts?.find((c) => c.id === session.contractId);
  return (
    <div className="mt-4">
      <div className="flex items-end justify-between gap-4">
        <p className="figure text-[clamp(3.4rem,9vw,4.5rem)] text-ivory-50" aria-live="off">
          {clock(remaining)}
        </p>
        <button
          className="pill-ghost -mr-3 text-ivory-400"
          onClick={() => cancel.mutate(session.id, { onSuccess: () => tell({ kind: "focus", state: "cancel", stat: session.stat }) })}
          disabled={cancel.isPending}
        >
          {t("focus.cancel")}
        </button>
      </div>
      <p className="mt-2.5 flex items-center gap-1.5 text-sm text-ivory-300">
        <StatGlyph stat={session.stat} className="size-3.5 shrink-0" />
        <span className="truncate">{contract ? contract.title : t(`stat.${session.stat}`)}</span>
        {remaining < 60_000 && <span className="voice shrink-0 text-crimson-400">{t("focus.gutter")}</span>}
      </p>
      {/* By half percents: moved every second, its transition would never rest. */}
      <Meter className="mt-4 h-2" value={Math.floor(progress * 200) / 200} label={t("focus.running")} />
    </div>
  );
}

function StartFocus({ inSheet, presetContractId, minutes, setMinutes }: { inSheet: boolean; presetContractId?: string; minutes: number; setMinutes: (m: number) => void }) {
  const t = useT();
  const { focusMinutes } = usePrefs();
  const { data: contracts } = useContracts();
  const open = (contracts ?? []).filter((c) => !c.completed);
  const [contractId, setContractId] = useState<string>(presetContractId ?? "");
  const [stat, setStat] = useState<RpgStat>("arcana");
  const start = useAction(actions.startFocus);
  const chosen = open.find((c) => c.id === contractId);

  useEffect(() => setContractId(presetContractId ?? ""), [presetContractId]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start.mutate(chosen ? { minutes, contractId: chosen.id } : { minutes, stat }, {
          onSuccess: () => {
            sound.play("hourglass");
            tell({ kind: "focus", state: "start", stat: chosen?.stat ?? stat });
            // The time to see the glass turned over and the candle lit, then the sheet goes by itself.
            if (inSheet) setTimeout(() => setUi({ focus: false, focusContractId: undefined }), life() > 0 ? 2200 : 0);
          },
        });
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
