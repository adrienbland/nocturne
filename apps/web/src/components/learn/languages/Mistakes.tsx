import type { LangMistakes, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Icon } from "../../Icon";
import { Empty, LoadError, SectionTitle, Skeleton } from "../../ui";
import { useLang } from "./api";
import type { Wanted } from "./Exercise";

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long" });

/** What was missed, until it has been right four times; and the words that will not stay. */
export function Mistakes({ language, onStart, onWords }: { language: LearnLanguage; onStart: (w: Wanted) => void; onWords: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useLang<LangMistakes>(language.id, "mistakes");
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/lang/mistakes/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["learn", "lang", language.id] }),
  });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { due, mistakes, words } = q.data;
  if (!mistakes.length && !words.length) return <Empty title={t("lg.noMistakes")}>{t("lg.noMistakesLead")}</Empty>;
  return (
    <div className="space-y-14">
      {mistakes.length > 0 && (
        <section>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <p className="voice max-w-[44ch] text-[19px] text-ivory-100">{t(due === 1 ? "lg.mistakeDue1" : due ? "lg.mistakesDue" : "lg.mistakesLater", { n: due, d: day(mistakes[0]!.due) })}</p>
            <button className={due ? "pill-red h-11 px-6" : "pill-line h-11"} onClick={() => onStart({ kind: "mistakes" })}>
              {t(due ? "lg.redo" : "lg.redoNow")}
            </button>
          </div>
          <ul>
            {mistakes.map((m) => (
              <li key={m.id} className="row flex items-start gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] leading-relaxed text-ivory-200" lang={language.code}>
                    {m.prompt.includes("___") ? (
                      <>
                        {m.prompt.split("___")[0]}
                        <strong className="font-semibold text-ivory-50 underline decoration-crimson-500 decoration-2 underline-offset-4">{m.expected}</strong>
                        {m.prompt.split("___")[1]}
                      </>
                    ) : (
                      m.expected
                    )}
                  </p>
                  {(m.why || m.hint) && <p className="mt-1 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">{m.why || m.hint}</p>}
                  <p className="num mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ivory-500">
                    {m.given && (
                      <span className="line-through" lang={language.code}>
                        {m.given}
                      </span>
                    )}
                    {m.from && <span>{m.from}</span>}
                    <Steps step={m.step} />
                    {m.times > 1 && <span>{t("lg.times", { n: m.times })}</span>}
                  </p>
                </div>
                <button className="pill-ghost size-10 shrink-0 px-0" onClick={() => remove.mutate(m.id)} aria-label={t("lg.forget")} title={t("lg.forget")}>
                  <Icon name="trash" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {words.length > 0 && (
        <section>
          <SectionTitle
            action={
              language.leeches > 0 && (
                <button className="link" onClick={onWords}>
                  {t("lg.fixLeeches")}
                </button>
              )
            }
          >
            {t("lg.hardWords")}
          </SectionTitle>
          <ul>
            {words.map((w) => (
              <li key={w.id} className="row flex min-h-12 flex-wrap items-baseline gap-x-6 gap-y-0.5 py-2.5">
                <span className="w-48 font-semibold text-ivory-50" lang={language.code}>
                  {w.term}
                </span>
                <span className="min-w-[10rem] flex-1 text-sm text-ivory-300">{w.translation}</span>
                <span className={`num text-[13px] ${w.leech ? "text-ember-400" : "text-ivory-500"}`}>{w.leech ? t("lang.state.leech") : t("lg.forgotten", { n: w.lapses })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Four right answers, a few days apart: solid when given, etched when to come. */
function Steps({ step }: { step: number }) {
  const t = useT();
  return (
    <span className="flex items-center gap-1" role="img" aria-label={t("lg.steps", { n: step })} title={t("lg.steps", { n: step })}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={`h-2 w-4 rounded-[1px] ${i < step ? "bg-sage-500" : "hatch text-ivory-600"}`} />
      ))}
    </span>
  );
}
