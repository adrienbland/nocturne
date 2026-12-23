import type { LangVerb, LearnLanguage } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { LoadError, Skeleton } from "../../ui";
import { Choice } from "../Choice";
import { LEVELS, useLang } from "./api";
import type { Wanted } from "./Exercise";
import { SpeakButton } from "./Session";
import { useVoice } from "./speech";

/** What to conjugate, and the tables to look things up. */
export function Verbs({ language, onStart }: { language: LearnLanguage; onStart: (w: Wanted) => void }) {
  const t = useT();
  const voice = useVoice(language.code);
  const q = useLang<LangVerb[]>(language.id, "verbs");
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [count, setCount] = useState(12);
  const [find, setFind] = useState("");
  const [open, setOpen] = useState("");
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const tenses = [...new Map(q.data.flatMap((v) => v.tenses).map((x) => [x.id, x])).values()];
  // To begin with, the tenses of the student's level.
  const level = LEVELS.indexOf(language.level);
  const reached = tenses.filter((x) => LEVELS.indexOf(x.level) <= level);
  const on = picked ?? new Set((reached.length ? reached : tenses.slice(0, 1)).map((x) => x.id));
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const list = q.data.filter((v) => plain(`${v.infinitive} ${v.french} ${v.tenses.flatMap((x) => x.forms.map((f) => f.form)).join(" ")}`).includes(plain(find.trim())));
  return (
    <>
      <p className="voice max-w-[44ch] text-[19px] text-ivory-100">{t("lg.verbsLead")}</p>
      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label={t("lg.tenses")}>
        {tenses.map((x) => (
          <button
            key={x.id}
            aria-pressed={on.has(x.id)}
            onClick={() => {
              const n = new Set(on);
              if (!n.delete(x.id)) n.add(x.id);
              setPicked(n);
            }}
            className={`h-10 rounded-full px-4 text-sm font-medium transition-colors ${on.has(x.id) ? "bg-ivory-100 text-ink-950" : "text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] hover:text-ivory-50"}`}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Choice label={t("lg.howMany")} value={count} options={[8, 12, 20].map((n) => [n, t("lg.nQuestions", { n })] as const)} onChange={setCount} />
        <button className="pill-red h-11 px-6" disabled={!on.size} onClick={() => onStart({ kind: "verbs", tenses: [...on], count })}>
          {t("lang.start")}
        </button>
      </div>
      <div className="mt-14 flex flex-wrap items-center justify-between gap-3">
        <h2 className="title text-[19px] text-ivory-50">{t("lg.verbList", { n: q.data.length })}</h2>
        <input className="field w-full sm:w-64" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("lg.findVerb")} aria-label={t("lg.findVerb")} />
      </div>
      <ul className="mt-3">
        {list.map((v) => {
          const forms = v.tenses.flatMap((x) => x.forms);
          const short = forms.length <= 3;
          return (
            <li key={v.infinitive} className="row">
              {short ? (
                <div className="flex min-h-12 items-center gap-2 py-1.5">
                  <p className="grid min-w-0 flex-1 grid-cols-3 items-baseline gap-x-4 text-[15px] sm:grid-cols-4" lang={language.code}>
                    <span className="font-semibold text-ivory-50">{v.infinitive}</span>
                    {forms.map((f, i) => (
                      <span key={i} className="break-words text-ivory-200">
                        {f.form.replaceAll("/", ", ")}
                      </span>
                    ))}
                    <span className="col-span-3 text-[13px] text-ivory-400 sm:col-span-1" lang="fr">
                      {v.french}
                    </span>
                  </p>
                  <SpeakButton text={[v.infinitive, ...forms.map((f) => f.form.split("/")[0])].join(", ")} voice={voice} whole />
                </div>
              ) : (
                <>
                  <button className="flex min-h-12 w-full items-baseline gap-4 py-3 text-left hover:bg-ivory-100/[.03]" aria-expanded={open === v.infinitive} onClick={() => setOpen(open === v.infinitive ? "" : v.infinitive)}>
                    <span className="w-36 font-semibold text-ivory-50" lang={language.code}>
                      {v.infinitive}
                    </span>
                    <span className="flex-1 text-sm text-ivory-400">{v.french}</span>
                  </button>
                  {open === v.infinitive && (
                    <div className="grid gap-x-8 gap-y-6 pb-6 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                      {v.tenses.map((x) => (
                        <div key={x.id}>
                          <p className="mb-1.5 text-[13px] text-ivory-400">{x.name}</p>
                          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]" lang={language.code}>
                            {x.forms.map((f) => (
                              <div key={f.person} className="contents">
                                <dt className="text-ivory-500">{f.person}</dt>
                                <dd className="text-ivory-50">{f.form.replaceAll("/", ", ")}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="py-4 text-sm text-ivory-400">{t("lg.noVerb")}</p>}
    </>
  );
}
