import type { LibraryUnitSummary } from "@nocturne/shared";
import { Link } from "wouter";
import { useT, type MessageKey } from "../i18n";
import { getPrefs } from "../lib/prefs";
import { useLibrary, useTimeline } from "../lib/queries";
import { plain } from "../lib/titles";
import { useMasteries } from "./Revision";
import { readiness } from "./Study";
import { Empty, Meter, Skeleton } from "./ui";

/**
 * The year as a path: each block is a track of its prosits, in order, ending on its exam. What is
 * behind you is cast, where you stand is lit, what is ahead is only etched. Every step opens the prosit.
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

const DISC = {
  done: "bg-ivory-200 text-ink-950",
  now: "bg-crimson-500 text-white shadow-[0_0_0_4px_#0E0E10,0_0_0_5.5px_#D7263D]",
  next: "bg-ink-950 text-ivory-300 shadow-[inset_0_0_0_1px_#54545C]",
} as const;

function StepItem({ s, ready }: { s: Step; ready: number | null }) {
  const t = useT();
  const span = s.start && s.end && s.end.slice(0, 10) !== s.start.slice(0, 10) ? `${fmt(s.start)} – ${fmt(s.end)}` : s.start ? fmt(s.start) : t("path.noDate");
  return (
    <li className="relative max-sm:pb-5 sm:pr-4">
      <span
        aria-hidden="true"
        className={`absolute max-sm:bottom-0 max-sm:left-[19px] max-sm:top-10 max-sm:w-[2px] sm:left-10 sm:right-0 sm:top-[19px] sm:h-[2px] ${s.state === "done" ? "bg-ivory-300/70" : "bg-ink-700"}`}
      />
      <Link href={`/courses/${s.unit.id}`} className="group relative flex min-h-10 gap-4 rounded-md sm:block">
        <span className={`relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full transition-transform duration-200 group-hover:scale-105 group-active:scale-95 ${DISC[s.state]} ${s.state === "now" ? "overflow-visible" : ""}`}>
          {s.state === "next" && <span className="hatch absolute inset-0 text-ink-700" />}
          <span className="figure relative text-[1.15rem]">{s.unit.number}</span>
        </span>
        <span className="min-w-0 flex-1 sm:mt-3 sm:block">
          <span className={`line-clamp-3 break-words text-[14.5px] leading-snug group-hover:text-white ${s.state === "next" ? "text-ivory-300" : "font-semibold text-ivory-50"}`}>{s.unit.title || s.unit.label}</span>
          <span className={`num mt-1 block text-[12.5px] ${s.state === "now" ? "font-semibold text-crimson-400" : "text-ivory-400"}`}>{s.state === "now" ? `${t("path.now")}, ${span}` : span}</span>
          {ready !== null && s.state !== "next" && (
            <span className="mt-2 block w-20" title={t("path.ready", { p: Math.round(ready * 100) })}>
              <Meter value={ready} label={t("path.ready", { p: Math.round(ready * 100) })} tone={ready >= 0.75 ? "sage" : ready >= 0.4 ? "ember" : "crimson"} className="h-1" />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

export function YearPath() {
  const t = useT();
  const lib = useLibrary();
  const tl = useTimeline();
  const mast = useMasteries();
  if (!lib.data || !tl.data)
    return (
      <div className="space-y-6">
        <Skeleton className="h-60" />
        <Skeleton className="h-40" />
      </div>
    );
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
      return { g, steps, exam, phase: over ? "past" : started ? "current" : "future" } as const;
    });
  const order = { current: 0, future: 1, past: 2 } as const;
  blocks.sort((a, b) => order[a.phase] - order[b.phase] || (a.g.number ?? 0) - (b.g.number ?? 0));

  if (!blocks.length)
    return (
      <Empty
        title={t("path.empty")}
        action={
          <Link href="/courses" className="pill-ivory">
            {t("nav.courses")}
          </Link>
        }
      >
        {t("path.emptyLead")}
      </Empty>
    );

  return (
    <div>
      {blocks.map(({ g, steps, exam, phase }, at) => {
        // The block you are in, or else the next one, opens the page.
        const lead = at === 0 && phase !== "past";
        const done = steps.filter((s) => s.state === "done").length;
        const n = exam ? Math.round((day(exam.start) - now) / DAY) : null;
        const head = (
          <div className="flex min-w-0 items-end gap-5">
            <span
              aria-hidden="true"
              className={`figure shrink-0 pb-[.05em] ${lead ? "text-[clamp(5.5rem,13vw,9.5rem)]" : "text-[4.5rem]"} ${phase === "current" ? "text-ivory-50" : phase === "future" ? "etched" : "text-ivory-600"}`}
            >
              {g.number}
            </span>
            <div className="min-w-0 pb-1.5">
              <h2 className={`title break-words leading-tight ${lead ? "text-[clamp(1.35rem,3vw,2.1rem)] text-ivory-50" : "text-xl text-ivory-200"}`}>{g.title || g.label}</h2>
              <p className="mt-1.5 text-sm text-ivory-400">
                {t(`path.phase.${phase === "current" && done === steps.length ? "revising" : phase}` as MessageKey)}, {t("path.progress", { d: done, n: steps.length })}
              </p>
            </div>
          </div>
        );
        const body = (
          <ol className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-y-0 sm:grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] sm:gap-y-8">
            {steps.map((s) => (
              <StepItem key={s.unit.id} s={s} ready={readiness(mast.data?.units[s.unit.id])} />
            ))}
            {exam && n !== null && (
              <li>
                <Link href={phase === "past" ? "/exams" : `/revision?exam=${exam.id}`} className="group flex gap-4 rounded-md sm:block">
                  {phase === "past" ? (
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-crimson-700 text-white" aria-hidden="true">
                      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3.5 8.500l3 3 6-7" />
                      </svg>
                    </span>
                  ) : (
                    <span className="flex h-10 shrink-0 items-end gap-1.5 max-sm:min-w-10">
                      <span className={`figure text-[2.9rem] ${n <= 7 ? "text-crimson-400" : n <= 14 ? "text-ivory-50" : "etched"}`}>{Math.max(0, n)}</span>
                      <span className="text-[13px] text-ivory-400">{t("path.days")}</span>
                    </span>
                  )}
                  <span className="min-w-0 flex-1 sm:mt-3 sm:block">
                    <span className="line-clamp-3 break-words text-[14.5px] font-semibold leading-snug text-ivory-50 group-hover:text-white">{plain(exam.title)}</span>
                    <span className="num mt-1 block text-[12.5px] text-ivory-400">{fmt(exam.start)}</span>
                  </span>
                </Link>
              </li>
            )}
          </ol>
        );
        return phase === "past" ? (
          <details key={g.label} className="group/past border-t border-ivory-100/[.09] py-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md [&::-webkit-details-marker]:hidden">
              {head}
              <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-ivory-400 transition-transform group-open/past:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 6l4.5 4.500L12.5 6" />
              </svg>
            </summary>
            {body}
          </details>
        ) : (
          <section key={g.label} className="border-t border-ivory-100/[.09] py-8 first:border-t-0 first:pt-2">
            {head}
            {body}
          </section>
        );
      })}
    </div>
  );
}
