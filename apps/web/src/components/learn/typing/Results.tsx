import type { TypingRunResult } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Choice } from "../Choice";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Stat } from "../../ui";
import { Curve } from "../../charts";
import { advise } from "./advice";
import { tiredness } from "./rest";
import { Pause } from "./Comfort";
import type { Run } from "./engine";
import { weaknesses } from "./lessons";

export interface Finished {
  run: Run;
  wpm: number;
  raw: number;
  accuracy: number;
  consistency: number;
  curve: number[];
  /** Right characters, and how long it took. */
  chars: number;
  ms: number;
}
export const keyName = (k: string, t: ReturnType<typeof useT>) => [...k].map((c) => (c === " " ? t("typing.space") : c === "\n" ? t("typing.enter") : c)).join("");

/** After a run: the figures, the curve, one question, one piece of advice, one thing to do next. */
export function Results({
  result,
  saved,
  saveFailed,
  onRetrySave,
  course,
  headline,
  ask,
  next,
  onAgain,
}: {
  result: Finished;
  saved: TypingRunResult | null;
  saveFailed: boolean;
  onRetrySave: () => void;
  course: boolean;
  /** Says how it went, instead of the usual comparison with the record. */
  headline?: string;
  /** Whether to ask about the fingers. */
  ask: boolean;
  /** What comes after this exercise. */
  next: { label: string; run: () => void } | null;
  onAgain: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const main = useRef<HTMLButtonElement>(null);
  const kept = saved?.run.fingers ?? null;
  const answer = useMutation({
    mutationFn: (fingers: 0 | 1 | 2) => api(`/api/learn/typing/runs/${saved!.run.id}`, { method: "PATCH", body: { fingers } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["learn", "typing"] }),
  });
  const fingers = answer.variables ?? kept;
  const keys = [...result.run.keys.values()];
  const [tired] = useState(tiredness);
  const [pause, setPause] = useState(false);
  const missed = weaknesses(keys, 1)
    .filter((k) => k.missRate > 0)
    .slice(0, 6);
  const advice = advise(result.accuracy, fingers, keys);
  // The last letters may still be on their way: the button only takes the focus once the hands stop.
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(id);
      id = setTimeout(() => {
        window.removeEventListener("keydown", wait);
        main.current?.focus({ preventScroll: true });
      }, 900);
    };
    wait();
    window.addEventListener("keydown", wait);
    return () => {
      clearTimeout(id);
      window.removeEventListener("keydown", wait);
    };
  }, []);
  const pass = course && result.accuracy >= 95;
  const before = saved?.previousBest;
  return (
    <section aria-label={t("typing.result")} className="animate-sheet-in">
      <p className="voice text-[clamp(1.2rem,2vw,1.6rem)] text-ivory-100">
        {headline
          ? headline
          : saved?.record
          ? t("typing.recordLine", { n: Math.round(result.wpm - before!) || 1 })
          : course
            ? t(pass ? (saved?.passed ? "typing.passedNew" : "typing.passedAgain") : "typing.notPassed", { n: Math.floor(result.accuracy) })
            : before
              ? t("typing.bestIs", { n: Math.round(before) })
              : t("typing.firstOfKind")}
      </p>
      <div className="mt-6 grid gap-8 md:grid-cols-[auto_1fr] md:gap-12">
        <div className="grid grid-cols-2 content-start gap-x-8 gap-y-6">
          <Stat size="lg" className="col-span-2" value={Math.round(result.wpm)} unit={t("typing.wpm")} />
          <Stat size="sm" value={`${Math.floor(result.accuracy)} %`} label={t("typing.accuracy")} />
          <Stat size="sm" value={Math.round(result.raw)} label={t("typing.raw")} />
          <Stat size="sm" value={`${result.consistency} %`} label={t("typing.consistency")} />
          <Stat size="sm" value={result.run.strokes} label={t("typing.strokes")} />
        </div>
        <div className="min-w-0">
          {result.curve.length > 2 && (
            <Curve points={result.curve.map((v, i) => ({ at: `${i + 1} s`, v }))} say={(v) => t("typing.wpmN", { n: Math.round(v) })} label={t("typing.curveLabel")} />
          )}
          {missed.length > 0 && (
            <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ivory-400">
              {t("typing.missed")}
              {missed.map((k) => (
                <span key={k.key} className="kbd !text-[13px] text-ivory-100">
                  {keyName(k.key, t)}
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-ink-700 pt-6">
        <div className="min-w-0 flex-1 basis-80">
          {ask && <p className="mb-2.5 text-[15px] text-ivory-100">{t("typing.fingersAsk")}</p>}
          {ask && <Choice
            label={t("typing.fingersAsk")}
            value={fingers ?? -1}
            options={[
              [2, t("typing.fingersYes")],
              [1, t("typing.fingersAlmost")],
              [0, t("typing.fingersNo")],
            ]}
            onChange={(v) => saved && v >= 0 && answer.mutate(v as 0 | 1 | 2)}
          />}
          <p className="mt-3 max-w-[60ch] first:mt-0 text-sm leading-relaxed text-ivory-300" role="status">
            {t(`typing.advice.${advice.key}`, { finger: advice.finger ? t(`typing.finger.${advice.finger}`) : "" })}
          </p>
          {tired && (
            <p className="mt-2 max-w-[60ch] text-sm leading-relaxed text-ivory-300">
              {t(tired.why === "tired" ? "typing.rest.tired" : "typing.rest.long", { n: tired.minutes })}{" "}
              <button className="link" onClick={() => setPause(true)}>
                {t("typing.rest.go")}
              </button>
            </p>
          )}
          {pause && <Pause onClose={() => setPause(false)} />}
        </div>
        <div className="flex gap-2">
          {next && (
            <button ref={main} className="pill-red" onClick={next.run}>
              {next.label}
            </button>
          )}
          <button ref={next ? undefined : main} className={next ? "pill-line" : "pill-red"} onClick={onAgain}>
            {t("typing.again")}
          </button>
        </div>
      </div>
      {saveFailed && (
        <p role="alert" className="mt-4 text-sm text-crimson-400">
          {t("typing.saveFailed")}{" "}
          <button className="link" onClick={onRetrySave}>
            {t("common.retry")}
          </button>
        </p>
      )}
    </section>
  );
}
