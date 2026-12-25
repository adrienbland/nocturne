import type { LibraryUnitSummary } from "@nocturne/shared";
import { dtf } from "../lib/intl";
import type { CSSProperties } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../i18n";
import { getPrefs } from "../lib/prefs";
import { useLibrary, useTimeline } from "../lib/queries";
import { plain } from "../lib/titles";
import { useMasteries } from "./Mastery";
import { readiness } from "./Study";
import { Empty, Meter, Skeleton } from "./ui";
import "./school/stair.css";

/**
 * The year as stairs: each block is a flight of its prosits, in order, climbing to the gate of its exam.
 * What is behind you is cast, where you stand is lit, what is ahead is only etched. Every step opens the prosit.
 * On a phone the same steps go down, one under the other, to the gate.
 */

const DAY = 86_400_000;
const day = (s: string) => new Date(s.length === 10 ? `${s}T00:00:00` : s).setHours(0, 0, 0, 0);
const today = () => new Date().setHours(0, 0, 0, 0);
const fmt = (s: string) => dtf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" }).format(day(s));

interface Step {
  unit: LibraryUnitSummary;
  start: string | null;
  end: string | null;
  state: "done" | "now" | "next";
}

/** Who climbs: on the step of the moment, or waiting at the foot of the stairs. */
function Climber() {
  return (
    <svg viewBox="0 0 34 46" className="stair-climber" aria-hidden="true">
      <circle cx="27.500" cy="30" r="13" fill="#EE8A3A" opacity=".2" />
      <path d="M14 3C8 3 5.500 8 6 14 3 24 2 36 1 45H26C25 36 23.500 24 21 14 22 8 19.500 3 14 3Z" fill="#B01E32" stroke="#0A0A0C" strokeWidth="1.600" strokeLinejoin="round" />
      <path d="M10 8.500C12 6 17 6.500 18.500 10 19.500 13 18 16 14.500 16S9 12 10 8.500Z" fill="#0A0A0C" />
      <path d="M8 21C7 30 6 37 5 43M12.500 20C12 30 12 37 11.500 43M17.500 21C18.500 30 19 37 19.500 43" stroke="#5E0F1E" strokeWidth="1.300" fill="none" />
      <path d="M19 21 27.500 24.500" stroke="#0A0A0C" strokeWidth="2.400" strokeLinecap="round" />
      <path d="M24.500 26H30.500V34H24.500Z" fill="#FFC877" stroke="#0A0A0C" strokeWidth="1.500" />
    </svg>
  );
}

function StepItem({ s, k, ready, here }: { s: Step; k: number; ready: number | null; here: boolean }) {
  const t = useT();
  const span = s.start && s.end && s.end.slice(0, 10) !== s.start.slice(0, 10) ? `${fmt(s.start)} – ${fmt(s.end)}` : s.start ? fmt(s.start) : t("path.noDate");
  return (
    <li style={{ "--k": k } as CSSProperties} data-state={s.state}>
      <Link href={`/courses/${s.unit.id}`} className="stair-link">
        <span className="stair-words">
          <span className="stair-name">{s.unit.title || s.unit.label}</span>
          <span className={`num mt-1 block text-[13px] ${s.state === "now" ? "font-semibold text-crimson-400" : "text-ivory-400"}`}>{s.state === "now" ? `${t("path.now")}, ${span}` : span}</span>
          {ready !== null && s.state !== "next" && (
            <span className="mt-2 block w-20" title={t("path.ready", { p: Math.round(ready * 100) })}>
              <Meter value={ready} label={t("path.ready", { p: Math.round(ready * 100) })} tone={ready >= 0.75 ? "sage" : ready >= 0.4 ? "ember" : "crimson"} className="h-1" />
            </span>
          )}
        </span>
        {here && <Climber />}
        <span className="stair-stone" aria-hidden="true">
          <span className="figure">{s.unit.number}</span>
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
        // The step one stands on: the one under way, else the last one climbed, else none yet.
        const at0 = steps.map((s) => s.state).includes("now") ? steps.findIndex((s) => s.state === "now") : steps.map((s) => s.state).lastIndexOf("done");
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
          <ol className="stair" style={{ "--n": steps.length } as CSSProperties}>
            <li className="stair-foot" aria-hidden="true">
              {lead && at0 < 0 && <Climber />}
              <span className="stair-stone" />
            </li>
            {steps.map((s, k) => (
              <StepItem key={s.unit.id} s={s} k={k + 1} here={lead && k === at0} ready={readiness(mast.data?.units[s.unit.id])} />
            ))}
            {exam && n !== null && (
              <li className="stair-gate" style={{ "--k": steps.length + 1 } as CSSProperties} data-past={phase === "past" || undefined}>
                <Link href={phase === "past" ? "/exams" : `/revision?exam=${exam.id}`} className="stair-link">
                  <span className="stair-words">
                    <span className="stair-name">{plain(exam.title)}</span>
                    <span className="num mt-1 block text-[13px] text-ivory-400">{fmt(exam.start)}</span>
                  </span>
                  <span className="stair-tower">
                    <span className="stair-arch">
                      {phase === "past" ? (
                        <svg viewBox="0 0 16 16" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3.5 8.500l3 3 6-7" />
                        </svg>
                      ) : (
                        <>
                          <span className="figure text-[2.3rem] !leading-none">{Math.max(0, n)}</span>
                          <span className="text-[13px] leading-none">{t("path.days")}</span>
                        </>
                      )}
                    </span>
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
