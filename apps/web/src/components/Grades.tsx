import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { toast } from "../lib/menu";
import { useGrades, type GradeItem, type GradeUnit } from "../lib/school";

/** A–D as the school writes them; C, D and "Cna" are not passed yet. */
export function GradeBadge({ grade, note }: { grade: string | null; note?: number | null }) {
  if (!grade && (note === null || note === undefined)) return <span className="hatch h-6 w-9 shrink-0 rounded-md text-ink-600" aria-hidden="true" />;
  const failed = !!grade && /^(C|D|Cna)$/i.test(grade);
  return (
    <span
      className={`num inline-flex h-6 min-w-9 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-[13px] font-bold ${failed ? "bg-crimson-500/25 text-crimson-200" : "bg-ivory-100 text-ink-950"}`}
    >
      {grade}
      {note !== null && note !== undefined && <span className="font-medium opacity-75">{note}</span>}
    </span>
  );
}

/** "Génie logiciel - Programmation système (CCTL)" under the unit "Génie logiciel": the repeated prefix goes. */
function shortTitle(it: GradeItem, unit: GradeUnit) {
  const prefixes = new Set(unit.items.map((i) => /^(.+?) - /.exec(i.title)?.[1]).filter(Boolean));
  let t = it.title;
  if (prefixes.size === 1) t = t.replace(/^.+? - /, "");
  return it.kind ? t.replace(new RegExp(`\\s*\\(${it.kind.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)$`), "") : t;
}

export function GradesSection() {
  const t = useT();
  const qc = useQueryClient();
  const { data } = useGrades();
  const [busy, setBusy] = useState(false);
  if (!data?.available || (!data.units.length && !data.lastError && !data.lastRun)) return null;
  const semesters = [...new Set(data.units.map((u) => u.semester))].sort((a, b) => a - b);
  return (
    <section className="mt-14" aria-labelledby="h-grades">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="h-grades" className="title text-[19px] text-ivory-50">
          {t("grades.title")}
        </h2>
        <span className="text-[13px] text-ivory-400">
          {data.lastError ? (
            <span className="text-crimson-300">{t("tt.error")}</span>
          ) : data.lastRun ? (
            t("tt.updated", { ago: fmtAgo(data.lastRun) })
          ) : (
            t("tt.never")
          )}
        </span>
        <button
          className="link ml-auto inline-flex min-h-10 items-center disabled:opacity-50"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void api("/api/grades/sync", { method: "POST" })
              .then(
                () => toast(t("grades.synced")),
                () => toast(t("common.error"), { tone: "err" }),
              )
              .finally(() => (setBusy(false), void qc.invalidateQueries({ queryKey: ["grades"] }), void qc.invalidateQueries({ queryKey: ["activity"] })));
          }}
        >
          {busy ? t("moodle.syncing") : t("tt.sync")}
        </button>
      </div>
      {semesters.map((s) => {
        const units = data.units.filter((u) => u.semester === s);
        const items = units.flatMap((u) => u.items);
        const graded = items.filter((i) => i.grade || i.note !== null).length;
        const ects = units.reduce((n, u) => n + (u.grade && !/^(C|D|Cna)$/i.test(u.grade) ? (u.ects ?? 0) : 0), 0);
        return (
          <div key={s} className="mb-8">
            <p className="mb-3 text-sm text-ivory-400">
              <span className="title text-[15px] text-ivory-100">{t("grades.semester", { n: s })}</span>, {t("grades.progress", { graded, total: items.length })}
              {ects > 0 && `, ${t("grades.ects", { n: ects })}`}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              {units.map((u) => (
                <article key={u.code} className="panel p-4 sm:p-5">
                  <header className="mb-2 flex items-start gap-3">
                    <h3 className="min-w-0 flex-1 title text-[15px] leading-snug text-ivory-50">
                      <span className="num mr-1.5 font-normal text-ivory-400">UE {u.code}</span>
                      {u.title}
                    </h3>
                    {u.ects !== null && <span className="num shrink-0 pt-0.5 text-xs text-ivory-500">{t("grades.ects", { n: u.ects })}</span>}
                    <GradeBadge grade={u.grade} />
                  </header>
                  <ul>
                    {u.items.map((it, i) => (
                      <li key={i} className="row flex items-center gap-3 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className={it.grade || it.note !== null ? "text-ivory-200" : "text-ivory-400"}>{shortTitle(it, u)}</span>
                          {(it.kind || it.coeff !== null) && (
                            <span className="block text-xs text-ivory-500">
                              {[it.kind, it.coeff !== null ? t("grades.coeff", { n: it.coeff }) : null].filter(Boolean).join(", ")}
                            </span>
                          )}
                        </span>
                        <GradeBadge grade={it.grade} note={it.note} />
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
