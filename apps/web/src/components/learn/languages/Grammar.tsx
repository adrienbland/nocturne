import type { LangLesson, LangLessonInfo, LearnLanguage } from "@nocturne/shared";
import { Fragment, useRef, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { Icon } from "../../Icon";
import { LoadError, Skeleton } from "../../ui";
import { LEVELS, PASSED, useLang } from "./api";
import { SpeakButton } from "./Session";
import { useVoice } from "./speech";

export function Lessons({ language, onOpen }: { language: LearnLanguage; onOpen: (id: string) => void }) {
  const t = useT();
  const q = useLang<LangLessonInfo[]>(language.id, "lessons");
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  return (
    <>
      <p className="voice mb-8 max-w-[44ch] text-[19px] text-ivory-100">{t("lg.grammarLead")}</p>
      {LEVELS.map((level) => {
        const list = q.data.filter((x) => x.level === level);
        return (
          list.length > 0 && (
            <section key={level} className="mb-8 grid gap-x-8 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
              <h2 className={`figure py-3 text-[1.75rem] ${level === language.level ? "text-ivory-50" : "text-ivory-500"}`}>{level}</h2>
              <ul>
                {list.map((x) => (
                  <li key={x.id} className="row">
                    <button className="flex min-h-14 w-full items-center gap-4 py-2.5 text-left hover:bg-ivory-100/[.03]" onClick={() => onOpen(x.id)}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ivory-50">{x.title}</span>
                        <span className="block text-[13px] text-ivory-400">{x.lead}</span>
                      </span>
                      {x.best !== null && (
                        <span className={`num flex shrink-0 items-center gap-1.5 text-[13px] ${x.best >= PASSED ? "text-sage-400" : "text-ivory-400"}`}>
                          {x.best >= PASSED && <Icon name="check" className="size-4" />}
                          {Math.round(x.best * 100)} %
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </>
  );
}

/** Words of the language stand between stars. */
const rich = (s: string, code: string): ReactNode =>
  s.split("*").map((x, i) =>
    i % 2 ? (
      <strong key={i} className="font-semibold text-ivory-50" lang={code}>
        {x}
      </strong>
    ) : (
      <Fragment key={i}>{x}</Fragment>
    ),
  );

export function Lesson({ language, id, onPractise, extra }: { language: LearnLanguage; id: string; onPractise: (seconds: number) => void; extra?: ReactNode }) {
  const t = useT();
  const voice = useVoice(language.code);
  const q = useLang<LangLesson>(language.id, `lessons/${id}`);
  const since = useRef(Date.now());
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const x = q.data;
  return (
    <article className="max-w-3xl">
      <p className="figure text-[1.75rem] text-ivory-500">{x.level}</p>
      <h2 className="display mt-1 text-[clamp(2rem,5vw,3.4rem)] leading-[1.04] text-ivory-50">{x.title}</h2>
      <p className="voice mt-3 text-[19px] text-ivory-300">{x.lead}</p>
      <div className="mt-8 space-y-4">
        {x.body.map((b, i) =>
          "p" in b ? (
            <p key={i} className="max-w-[64ch] pt-2 text-[16px] leading-relaxed text-ivory-200">
              {rich(b.p, language.code)}
            </p>
          ) : "table" in b ? (
            <div key={i} className="scrollbar-thin max-w-full overflow-x-auto">
              <table className="text-left text-[15px]">
                <thead>
                  <tr>
                    {b.table[0]!.map((c, j) => (
                      <th key={j} className="border-b border-ink-600 py-2 pr-7 text-[13px] font-medium text-ivory-400">
                        {rich(c, language.code)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.table.slice(1).map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (
                        <td key={k} className={`border-b border-ink-800 py-2 pr-7 align-top ${k ? "text-ivory-100" : "text-ivory-400"}`}>
                          {rich(c, language.code)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div key={i} className="flex items-start gap-2 border-l-2 border-ink-600 pl-4">
              <div className="min-w-0 flex-1">
                <p className="text-[17px] leading-relaxed text-ivory-50" lang={language.code}>
                  {b.example.replaceAll("*", "")}
                </p>
                <p className="text-[14px] text-ivory-400">{b.french}</p>
              </div>
              <SpeakButton text={b.example.replaceAll("*", "")} voice={voice} whole />
            </div>
          ),
        )}
      </div>
      <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-ink-700 pt-6">
        <button className="pill-red h-11 px-6" onClick={() => onPractise(Math.round((Date.now() - since.current) / 1000))}>
          {t("lg.practise", { n: x.exercises })}
        </button>
        {extra}
      </div>
    </article>
  );
}
