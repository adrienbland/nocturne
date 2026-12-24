import type { TypingOverview, TypingProgress } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { usePrefs } from "../../../lib/prefs";
import { SectionTitle } from "../../ui";
import { LineChart } from "../charts";
import { Choice } from "../Choice";
import { COLOURS, FINGERS, type Finger } from "./keyboard";
import { fingerWeeks, iso, mondayOf, reach } from "./progress";

const DAY = 86_400_000;
const noon = (d: string) => Date.parse(`${d}T12:00:00`);
const plus = (d: string, n: number) => {
  const x = new Date(noon(d));
  x.setDate(x.getDate() + n);
  return iso(x.getTime());
};

/** The goal of the day over this week, and the speed one is heading for. */
export function Goals({ data, progress }: { data: TypingOverview; progress?: TypingProgress }) {
  const t = useT();
  const { lang } = usePrefs();
  const qc = useQueryClient();
  const g = data.goals;
  const save = useMutation({
    mutationFn: (b: { minutes?: number; wpm?: number }) => api("/api/learn/typing/goals", { method: "PUT", body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["learn", "typing"] }),
  });
  const today = iso(Date.now());
  const monday = mondayOf(Date.now());
  const minutes = new Map(data.days.map((d) => [d.date, d.minutes]));
  const week = Array.from({ length: 7 }, (_, i) => plus(monday, i));
  const met = week.filter((d) => (minutes.get(d) ?? 0) >= Math.max(0.1, g.minutes)).length;
  const r = progress && g.wpm ? reach(progress.weeks, g.wpm) : null;
  // "vers le 3 mars", but "vers avril 2027".
  const month = (d: string) => (noon(d) - Date.now() < 45 * DAY ? t("typing.reach.day", { d: new Date(noon(d)).toLocaleDateString(lang, { day: "numeric", month: "long" }) }) : new Date(noon(d)).toLocaleDateString(lang, { month: "long", year: "numeric" }));
  return (
    <section className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
      <div>
        <SectionTitle
          action={
            <select className="field w-auto pr-8" aria-label={t("typing.goalMinutes")} value={g.minutes} onChange={(e) => save.mutate({ minutes: Number(e.target.value) })}>
              {[...new Set([0, 5, 10, 15, 20, 30, 45, g.minutes])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n ? t("typing.goalMinutesN", { n }) : t("typing.goalNone")}
                  </option>
                ))}
            </select>
          }
        >
          {t("typing.thisWeek")}
        </SectionTitle>
        <ol className="grid grid-cols-7 gap-2">
          {week.map((d) => {
            const m = minutes.get(d) ?? 0;
            const share = Math.min(1, m / (g.minutes || Math.max(m, 0.1)));
            return (
              <li key={d} className="text-center" aria-label={`${new Date(noon(d)).toLocaleDateString(lang, { weekday: "long" })} : ${Math.round(m)} min`}>
                <span className={`relative mx-auto block h-16 overflow-hidden rounded-[4px] ${d === today ? "shadow-[0_0_0_1.5px_#D7263D]" : ""} ${d > today ? "" : "bg-ivory-100/[.06]"}`}>
                  {d > today && <span className="hatch absolute inset-0 text-ink-600" />}
                  <span className={`absolute inset-x-0 bottom-0 ${share >= 1 ? "bg-ivory-100" : "bg-ivory-100/45"}`} style={{ height: `${share * 100}%` }} />
                </span>
                <span className={`mt-1.5 block text-xs ${d === today ? "text-ivory-50" : "text-ivory-400"}`}>{new Date(noon(d)).toLocaleDateString(lang, { weekday: "short" }).replace(".", "")}</span>
                <span className="num block text-xs text-ivory-500">{m ? Math.round(m) || "<1" : ""}</span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-sm text-ivory-300">{g.minutes ? t("typing.goalDays", { n: met }) : t("typing.goalOff")}</p>
      </div>
      <div>
        <SectionTitle
          action={
            <select className="field w-auto pr-8" aria-label={t("typing.goalWpm")} value={g.wpm} onChange={(e) => save.mutate({ wpm: Number(e.target.value) })}>
              {[...new Set([0, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, g.wpm])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n ? t("typing.wpmN", { n }) : t("typing.goalNone")}
                  </option>
                ))}
            </select>
          }
        >
          {t("typing.goalWpm")}
        </SectionTitle>
        <p className="voice max-w-[34ch] text-[clamp(1.15rem,2vw,1.45rem)] leading-snug text-ivory-50">
          {!g.wpm
            ? t("typing.reach.none")
            : !r
              ? ""
              : r.state === "on"
                ? t("typing.reach.on", { n: g.wpm, d: month(r.date) })
                : t(`typing.reach.${r.state}`, { n: g.wpm })}
        </p>
        {r?.state === "on" && <p className="mt-2 text-sm text-ivory-400">{t("typing.reach.gain", { n: r.gain.toLocaleString(lang) })}</p>}
      </div>
    </section>
  );
}

/** Week after week: everything, or one finger. */
export function Weeks({ progress }: { progress: TypingProgress }) {
  const t = useT();
  const { lang } = usePrefs();
  const [who, setWho] = useState<"all" | Finger>("all");
  const [all, setAll] = useState<"wpm" | "accuracy" | "minutes">("wpm");
  const [one, setOne] = useState<"ms" | "misses">("ms");
  const name = (d: string) => new Date(noon(d)).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const points =
    who === "all"
      ? progress.weeks.flatMap((w) => (w[all] === null ? [] : [{ label: t("typing.weekOf", { d: name(w.week) }), value: w[all]! }]))
      : fingerWeeks(progress.keys, who).flatMap((w) => (w[one] === null ? [] : [{ label: t("typing.weekOf", { d: name(w.week) }), value: w[one]! }]));
  const unit = who === "all" ? (all === "wpm" ? t("typing.wpm") : all === "accuracy" ? "%" : "min") : one === "ms" ? "ms" : "%";
  return (
    <section>
      <SectionTitle>{t("typing.weeks")}</SectionTitle>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2.5">
          {who !== "all" && <span className="size-3 rounded-full" style={{ background: COLOURS[who].screen }} aria-hidden="true" />}
          <select className="field w-auto pr-8" aria-label={t("typing.byFinger")} value={who} onChange={(e) => setWho(e.target.value as typeof who)}>
            <option value="all">{t("typing.allFingers")}</option>
            {FINGERS.filter((f) => f[1] !== "t").map((f) => (
              <option key={f} value={f}>
                {t(`typing.finger.${f}`)}
              </option>
            ))}
          </select>
        </span>
        {who === "all" ? (
          <Choice
            label={t("typing.measure")}
            value={all}
            options={[
              ["wpm", t("typing.speed")],
              ["accuracy", t("typing.accuracy")],
              ["minutes", t("typing.time")],
            ]}
            onChange={setAll}
          />
        ) : (
          <Choice
            label={t("typing.measure")}
            value={one}
            options={[
              ["ms", t("typing.latency")],
              ["misses", t("typing.errors")],
            ]}
            onChange={setOne}
          />
        )}
      </div>
      {points.length > 1 ? <LineChart key={`${who}${all}${one}`} points={points} unit={unit} label={t("typing.weeks")} height={200} dots /> : <p className="text-sm text-ivory-400">{t("typing.weeksSoon")}</p>}
      {who === "all" && all !== "minutes" && <p className="mt-1 max-w-[62ch] text-[13px] leading-relaxed text-ivory-500">{t("typing.weeksNote")}</p>}
    </section>
  );
}

/** Half a year of days: the brighter, the longer. */
export function Calendar({ progress, goal }: { progress: TypingProgress; goal: number }) {
  const t = useT();
  const { lang } = usePrefs();
  const [at, setAt] = useState<string | null>(null);
  const today = iso(Date.now());
  const first = plus(mondayOf(Date.now()), -25 * 7);
  const minutes = new Map(progress.days.map((d) => [d.date, d.minutes]));
  const full = Math.max(goal, 5);
  const days = Array.from({ length: 26 * 7 }, (_, i) => plus(first, i));
  const word = (d: string) => `${new Date(noon(d)).toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" })} : ${Math.round(minutes.get(d) ?? 0)} min`;
  const hours = Math.floor(progress.total.minutes / 60);
  return (
    <section>
      <SectionTitle>{t("typing.calendar")}</SectionTitle>
      <div className="grid max-w-3xl grid-flow-col grid-rows-7 gap-[3px]" style={{ gridTemplateColumns: "repeat(26, minmax(0, 1fr))" }} role="img" aria-label={t("typing.calendarLabel", { n: progress.days.length })} onPointerLeave={() => setAt(null)}>
        {days.map((d) => {
          const m = minutes.get(d) ?? 0;
          return (
            <span
              key={d}
              onPointerEnter={() => d <= today && setAt(d)}
              className={`aspect-square rounded-[2px] ${d === today ? "shadow-[0_0_0_1.5px_#D7263D]" : ""}`}
              style={{ background: d > today ? "transparent" : `rgb(230 223 209 / ${m ? 0.2 + 0.8 * Math.min(1, m / full) : 0.05})` }}
            />
          );
        })}
      </div>
      <p className="num mt-3 text-[13px] text-ivory-300">
        {at ? word(at) : t("typing.total", { n: progress.total.chars.toLocaleString(lang), t: hours ? `${hours} h ${String(progress.total.minutes % 60).padStart(2, "0")}` : `${progress.total.minutes} min` })}
      </p>
    </section>
  );
}
