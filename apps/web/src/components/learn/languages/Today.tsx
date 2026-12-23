import type { LangDay, LangDayBlock, LangOverview, LangPlanBlock, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Dialog, LoadError, Skeleton, Stat } from "../../ui";
import { Choice } from "../Choice";
import { said, useOverview } from "./api";
import { blockName } from "./Day";

/** What to do now: a length, what it holds, and one button. */
export function Today({ language: l, go }: { language: LearnLanguage; go: (sub: string) => void }) {
  const t = useT();
  const o = useOverview(l.id);
  const [picked, setPicked] = useState<number | null>(null);
  const [goal, setGoal] = useState(false);
  const begin = useMutation({ mutationFn: (minutes: number) => api<LangDay>(`/api/lang/${l.id}/day`, { body: { minutes } }) });
  const qc = useQueryClient();
  if (o.isError) return <LoadError onRetry={() => void o.refetch()} />;
  if (!o.data) return <Skeleton className="h-96" />;
  const { day, plans, content, placed, mistakesDue } = o.data;
  const open = day && !day.finished && day.blocks.some((b) => b.state !== "todo") ? day : null;
  const usual = plans.reduce((a, b) => (Math.abs(b.minutes - l.minutes) < Math.abs(a.minutes - l.minutes) ? b : a)).minutes;
  const minutes = picked ?? usual;
  const blocks = open ? open.blocks : plans.find((p) => p.minutes === minutes)!.blocks;
  const done = !!day?.finished || (l.doneToday && !open);
  const start = () =>
    open
      ? go("day")
      : begin.mutate(minutes, {
          onSuccess: async (d) => {
            // The session page starts from what is known here.
            qc.setQueryData<LangOverview>(["learn", "lang", l.id, "overview"], (x) => x && { ...x, day: d });
            go("day");
          },
        });
  return (
    <>
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0">
          <p className="voice max-w-[26ch] text-[clamp(1.5rem,3.6vw,2.5rem)] leading-[1.18] text-ivory-50">
            {t(open ? "lang.todayOpen" : !blocks.length ? "lang.todayEmpty" : done ? "lg.todayDone" : "lg.todayAsk")}
          </p>
          {blocks.length > 0 && (
            <>
              {!open && (
                <div className="scrollbar-none -mx-1 mt-7 max-w-full overflow-x-auto px-1">
                  <Choice label={t("lg.length")} value={minutes} options={plans.map((p) => [p.minutes, `${p.minutes} min`] as const)} onChange={setPicked} />
                </div>
              )}
              <ol className="mt-6 max-w-2xl">
                {blocks.map((b: LangPlanBlock & Partial<LangDayBlock>, i) => {
                  const state = b.state ?? "todo";
                  const over = state === "done" || state === "skipped";
                  return (
                    <li key={`${b.kind}${b.ref}`} className="row flex min-h-14 items-center gap-5 py-2.5">
                      <span className={`figure w-9 shrink-0 text-right text-[1.6rem] ${over ? "text-ivory-500" : "text-ivory-200"}`}>{b.minutes}</span>
                      <span className="min-w-0 flex-1">
                        <span className={`block ${over ? "text-ivory-400" : "text-ivory-50"} ${i || over ? "" : "font-semibold"}`}>{blockName(b, t)}</span>
                        {b.kind === "cards" && <span className="num block text-[13px] text-ivory-400">{t("lang.stateDue", { n: l.due, f: l.fresh })}</span>}
                        {b.kind === "mistakes" && <span className="num block text-[13px] text-ivory-400">{t(mistakesDue === 1 ? "lg.toRedo1" : "lg.toRedo", { n: mistakesDue })}</span>}
                      </span>
                      {over && <span className="num text-[13px] text-ivory-400">{state === "done" ? `${b.right}/${b.total}` : t("lg.skipped")}</span>}
                    </li>
                  );
                })}
              </ol>
            </>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {blocks.length ? (
              <button className={`${done ? "pill-line" : "pill-red"} h-12 px-7 text-[15px]`} disabled={begin.isPending} onClick={start}>
                {t(open ? "lang.resumeSession" : done ? "lg.oneMore" : "lang.startSession")}
              </button>
            ) : (
              <button className="pill-red h-12 px-7" onClick={() => go("words")}>
                {t("lang.addWords")}
              </button>
            )}
            {(l.due > 0 || l.fresh > 0 || l.openSession) && (
              <button className="pill-ghost h-12" onClick={() => go("session")}>
                {t("lg.cardsOnly")}
              </button>
            )}
          </div>
          {begin.isError && (
            <p role="alert" className="mt-4 text-sm text-crimson-400">
              {said(begin.error, t("common.error"))}
            </p>
          )}
          {content.placement && !placed && (
            <p className="mt-10 max-w-[60ch] text-sm leading-relaxed text-ivory-400">
              {t("lg.placeAsk", { l: l.level })}{" "}
              <button className="link" onClick={() => go("placement")}>
                {t("lg.placeGo")}
              </button>
            </p>
          )}
        </section>
        <Week overview={o.data} onGoal={() => setGoal(true)} />
      </div>
      {l.why && <p className="mt-12 max-w-[60ch] border-t border-ink-700 pt-5 text-sm text-ivory-400">{t("lang.whyLine", { w: l.why })}</p>}
      {goal && <Goal language={l} goal={o.data.goal} onClose={() => setGoal(false)} />}
    </>
  );
}

/** Seven days against the goal: solid when practised, etched when not yet. */
export function Week({ overview: { week, goal, streak }, onGoal }: { overview: Pick<LangOverview, "week" | "goal" | "streak">; onGoal: () => void }) {
  const t = useT();
  const today = new Date().toLocaleDateString("sv");
  const top = Math.max(goal.minutes / goal.days, ...week.days.map((d) => d.minutes));
  const reached = week.practised >= goal.days && week.minutes >= goal.minutes;
  return (
    <aside className="min-w-0">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="title text-[19px] text-ivory-50">{t("lg.week")}</h2>
        <button className="link" onClick={onGoal}>
          {t("lg.changeGoal")}
        </button>
      </div>
      <ol className="mt-5 grid h-28 grid-cols-7 items-end gap-1.5">
        {week.days.map((d) => (
          <li key={d.date} className="flex h-full flex-col justify-end gap-2 text-center" title={t("lg.dayMinutes", { d: new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" }), n: d.minutes })}>
            <span className={`w-full rounded-[2px] ${d.minutes ? "bg-ivory-200" : "hatch text-ink-600"}`} style={{ height: d.minutes ? `${Math.max(8, (d.minutes / top) * 80)}%` : "1.25rem" }} />
            <span className={`text-xs ${d.date === today ? "font-semibold text-crimson-400" : "text-ivory-500"}`} aria-current={d.date === today ? "date" : undefined}>
              {new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "narrow" })}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-5 flex gap-10">
        <Stat size="sm" value={week.practised} unit={`/ ${goal.days}`} label={t("lg.days")} tone={week.practised >= goal.days ? "good" : undefined} />
        <Stat size="sm" value={week.minutes} unit={`/ ${goal.minutes}`} label={t("lg.minutes")} tone={week.minutes >= goal.minutes ? "good" : undefined} />
      </div>
      <p className="mt-4 text-sm text-ivory-400">{t(reached ? "lg.goalReached" : streak > 1 ? "lg.streak" : "lg.goalLead", { n: streak })}</p>
    </aside>
  );
}

export function Goal({ language, goal, onClose }: { language: LearnLanguage; goal: LangOverview["goal"]; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [days, setDays] = useState(goal.days);
  const [minutes, setMinutes] = useState(goal.minutes);
  const save = useMutation({
    mutationFn: () => api(`/api/lang/${language.id}/goal`, { method: "PUT", body: { days, minutes } }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ["learn", "lang", language.id] }), onClose()),
  });
  return (
    <Dialog title={t("lg.goalTitle")} onClose={onClose}>
      <form className="space-y-6" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("lg.goalDays")}</p>
          <Choice label={t("lg.goalDays")} value={days} options={[2, 3, 4, 5, 6, 7].map((n) => [n, String(n)] as const)} onChange={setDays} />
        </div>
        <label className="block">
          <span className="mb-2 block text-sm font-medium text-ivory-200">{t("lg.goalMinutes")}</span>
          <input type="number" className="field w-28" min={5} max={1200} step={5} required value={minutes} onChange={(e) => setMinutes(Math.round(Number(e.target.value)))} />
          <span className="mt-2 block text-[13px] text-ivory-400">{t("lg.goalEach", { n: Math.max(1, Math.round(minutes / days)) })}</span>
        </label>
        {save.isError && (
          <p role="alert" className="text-sm text-crimson-400">
            {t("common.error")}
          </p>
        )}
        <button className="pill-red" disabled={save.isPending}>
          {t("lang.save")}
        </button>
      </form>
    </Dialog>
  );
}
