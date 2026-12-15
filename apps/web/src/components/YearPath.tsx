import type { LibraryUnitSummary } from "@nocturne/shared";
import { Link } from "wouter";
import { useT, type MessageKey } from "../i18n";
import { getPrefs } from "../lib/prefs";
import { useLibrary, useTimeline } from "../lib/queries";
import { useMasteries } from "./Revision";
import { readiness } from "./Study";
import { Skeleton } from "./ui";

/**
 * The year as a path: each block is a track of its prosits, in order, ending on its exam. Where
 * you are is obvious (done, in progress, next), and every step opens the prosit.
 */

const DAY = 86_400_000;
const day = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00` : s).setHours(0, 0, 0, 0);
const today = () => new Date().setHours(0, 0, 0, 0);
const fmt = (s: string) => new Intl.DateTimeFormat(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" }).format(day(s));

interface Step {
  unit: LibraryUnitSummary;
  start: string | null;
  end: string | null;
  state: "done" | "now" | "next";
}

export function YearPath() {
  const t = useT();
  const lib = useLibrary();
  const tl = useTimeline();
  const mast = useMasteries();
  if (!lib.data || !tl.data) return <Skeleton className="h-72" />;
  const now = today();
  const items = tl.data;
  const blocks = lib.data.groups
    .filter((g) => g.number !== null && g.units.some((u) => u.number !== null))
    .map((g) => {
      const steps: Step[] = g.units
        .filter((u) => u.number !== null)
        .sort((a, b) => a.number! - b.number!)
        .map((u) => {
          const it = items.find((i) => i.kind === "unit" && i.unitId === u.id);
          const start = it?.start ?? u.startsOn ?? null;
          const end = it?.end ?? u.endsOn ?? start;
          const state = end && day(end) < now ? "done" : start && day(start) <= now ? "now" : "next";
          return { unit: u, start, end, state };
        });
      const exams = items.filter((i) => i.kind === "exam" && i.group === g.number).sort((a, b) => day(a.start) - day(b.start));
      const exam = exams.find((e) => day(e.start) >= now) ?? exams[exams.length - 1] ?? null;
      const over = exam ? day(exam.start) < now : steps.every((s) => s.state === "done");
      const started = steps.some((s) => s.state !== "next");
      return { g, steps, exam, exams, phase: over ? "past" : started ? "current" : "future" } as const;
    });
  const order = { current: 0, future: 1, past: 2 } as const;
  blocks.sort((a, b) => order[a.phase] - order[b.phase] || (a.g.number ?? 0) - (b.g.number ?? 0));

  return (
    <div className="space-y-5">
      {blocks.map(({ g, steps, exam, phase }) => {
        const ready = steps.map((s) => readiness(mast.data?.units[s.unit.id]));
        const done = steps.filter((s) => s.state === "done").length;
        const daysToExam = exam ? Math.round((day(exam.start) - now) / DAY) : null;
        const body = (
          <ol className="scrollbar-thin flex overflow-x-auto px-5 pb-5 pt-2 sm:px-6">
            {steps.map((s, i) => (
              <li key={s.unit.id} className="relative min-w-[112px] flex-1 pr-3">
                {/* the track */}
                <span className={`absolute left-4 right-0 top-[17px] h-0.5 ${s.state === "done" ? "bg-sage-600" : "bg-ink-700"}`} aria-hidden />
                <Link href={`/courses/${s.unit.id}`} className="group relative block rounded-lg pb-1 pr-1 outline-offset-4">
                  <span
                    className={`relative grid size-9 place-items-center rounded-full border-2 text-sm font-medium ${
                      s.state === "done"
                        ? "border-sage-500 bg-sage-600/90 text-ink-950"
                        : s.state === "now"
                          ? "border-crimson-400 bg-crimson-600 text-white ring-4 ring-crimson-500/25"
                          : "border-ink-600 bg-ink-900 text-ivory-400"
                    }`}
                  >
                    {s.unit.number}
                  </span>
                  <span
                    className={`mt-2.5 line-clamp-2 text-[13px] leading-snug group-hover:underline ${s.state === "next" ? "text-ivory-300" : "text-ivory-50"}`}
                  >
                    {s.unit.title || s.unit.label}
                  </span>
                  <span className="num mt-1 block text-[11px] text-ivory-500">
                    {s.start ? (s.end && s.end.slice(0, 10) !== s.start.slice(0, 10) ? `${fmt(s.start)} → ${fmt(s.end)}` : fmt(s.start)) : t("path.noDate")}
                  </span>
                  {s.state === "now" && (
                    <span className="mt-1 inline-block rounded-full bg-crimson-500/20 px-2 py-0.5 text-[11px] text-crimson-200">{t("path.now")}</span>
                  )}
                  {ready[i] !== null && s.state !== "now" && (
                    <span className="mt-1.5 block h-1 w-16 overflow-hidden rounded-full bg-ink-800" title={t("path.ready", { p: Math.round(ready[i]! * 100) })}>
                      <span
                        className={`block h-full ${ready[i]! >= 0.75 ? "bg-sage-500" : ready[i]! >= 0.4 ? "bg-ember-400" : "bg-crimson-500"}`}
                        style={{ width: `${ready[i]! * 100}%` }}
                      />
                    </span>
                  )}
                </Link>
              </li>
            ))}
            {exam && (
              <li className="relative w-[150px] flex-none">
                <Link href={`/revision?exam=${exam.id}`} className="group block">
                  <span
                    className={`grid size-9 rotate-45 place-items-center border-2 ${
                      phase === "past"
                        ? "border-sage-500 bg-sage-600/90"
                        : daysToExam !== null && daysToExam <= 7
                          ? "border-crimson-400 bg-crimson-950"
                          : "border-ivory-300 bg-ink-900"
                    }`}
                  >
                    <span className="-rotate-45 text-[11px] font-semibold text-ivory-50">CCTL</span>
                  </span>
                  <span className="mt-2.5 line-clamp-2 text-[13px] leading-snug text-ivory-50 group-hover:underline">{exam.title}</span>
                  <span className="num mt-1 block text-[11px] text-ivory-500">{fmt(exam.start)}</span>
                  {phase !== "past" && daysToExam !== null && (
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] ${daysToExam <= 7 ? "bg-crimson-500/20 text-crimson-200" : "bg-ink-800 text-ivory-300"}`}
                    >
                      {daysToExam <= 0 ? t("path.examToday") : t("path.examIn", { n: daysToExam })}
                    </span>
                  )}
                </Link>
              </li>
            )}
          </ol>
        );
        const head = (
          <>
            <div className="min-w-0 flex-1">
              <p className="title truncate text-lg text-ivory-50">
                {g.label}
                {g.title && <span className="text-ivory-400"> · {g.title}</span>}
              </p>
              <p className="text-xs text-ivory-500">
                {t(`path.phase.${phase === "current" && done === steps.length ? "revising" : phase}` as MessageKey)} —{" "}
                {t("path.progress", { d: done, n: steps.length })}
              </p>
            </div>
            <span className="h-1.5 w-24 overflow-hidden rounded-full bg-ink-800" aria-hidden>
              <span className="block h-full bg-sage-500" style={{ width: `${(done / Math.max(1, steps.length)) * 100}%` }} />
            </span>
          </>
        );
        return phase === "past" ? (
          <details key={g.label} className="group rounded-2xl border border-ink-800 bg-ink-900/40">
            <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 sm:px-6">{head}</summary>
            {body}
          </details>
        ) : (
          <section key={g.label} className={`rounded-2xl border ${phase === "current" ? "border-ink-600 bg-ink-900/70" : "border-ink-800 bg-ink-900/40"}`}>
            <header className="flex items-center gap-4 px-5 pb-2 pt-4 sm:px-6">{head}</header>
            {body}
          </section>
        );
      })}
    </div>
  );
}
